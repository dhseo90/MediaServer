// 파일 용도: 새 검증 저장소에 30fps 원본 한 개와 1초·2초의 관측을 제품 writer로 기록한다.
#include "../../scripts/internal/recording_media_test_fixture.h"
#include "recording/recording_frame_proof.h"
#include "recording/recording_runtime_composition.h"
#include <iomanip>

namespace {
void require(bool ok, const std::string& message) {
    if (!ok) throw std::runtime_error(message);
}

void observe(recording::RecordingCatalog& catalog, const media::Packet& packet, int frame) {
    const auto& sample = packet.observation.value();
    require(packet.pts == frame * 1000000000LL / 30, "unexpected source frame time");
    recording::AnalysisObservationV2 observation;
    observation.observation_id = "search-frame-" + std::to_string(frame);
    observation.source_id = observation.channel_id = "9001";
    observation.analysis_namespace = "search-detail";
    observation.track_id = "track-ui";
    observation.pts = observation.first_seen_pts = observation.last_seen_pts = packet.pts;
    observation.class_label = "ball";
    observation.confidence = 1;
    observation.bbox = {0, 0, 1, 1};
    observation.selection_reasons = {"event"};
    recording::RecordingConsumerReferenceV1 reference;
    reference.reference_id = "reference-" + observation.observation_id;
    reference.kind = "observation";
    reference.owner_id = observation.observation_id;
    reference.source_id = reference.channel_id = observation.channel_id;
    reference.analysis_namespace = observation.analysis_namespace;
    reference.analysis_track_id = observation.track_id;
    reference.analysis_pts = packet.pts;
    reference.association_quality = "timestamp-match";
    reference.original = recording::RecordingConsumerOriginalV1{
        sample.source_generation, sample.generation_order, sample.ordinal, packet.track_id, sample.pts_ns.value()};
    std::string error;
    if (!catalog.PutReferencedObservation(observation, reference, &error)) throw std::runtime_error(error);
}
} // namespace

int main(int argc, char** argv) try {
    if (argc != 3) return 2;
    const std::filesystem::path root(argv[1]);
    const auto parent = std::filesystem::canonical(root.parent_path());
    require(root == parent / "recordings" && parent.filename().string().rfind("media_server_v390_ui-", 0) == 0 &&
            !std::filesystem::exists(root) && !std::filesystem::is_symlink(root), "expected fresh owned storage");
    const auto anchor = std::stoll(argv[2]);
    require(anchor >= 946684800000LL && anchor <= 4102444800000LL, "invalid fixture clock");
    gst_init(nullptr, nullptr);
    auto input = Encode(120, false, false, 640, 360, 30, 30);
    for (auto& packet : input.packets) packet.observation->observed_utc_ns = anchor * 1000000 + packet.pts;
    recording::RecordingRuntimeStorage store(root);
    std::string error;
    if (!store.Open(&error)) throw std::runtime_error(error);
    {
        recording::GStreamerSegmentWriter writer(store.WriterOptions(10000));
        if (!writer.Start("9001", "unused", input.descriptor, [](auto, auto, auto*) { return false; }, &error))
            throw std::runtime_error(error);
        for (const auto& packet : input.packets) writer.Push(packet, 0);
        writer.Stop();
    }
    auto& catalog = store.catalog();
    recording::RecordingLocationCatalogSnapshot snapshot;
    if (!catalog.SnapshotLocationsV2("9001", &snapshot, &error)) throw std::runtime_error(error);
    require(snapshot.segments.size() == 1, "expected one finalized recording");
    const auto& segment = snapshot.segments.front();
    const auto binding = catalog.FindSourceBinding(segment.segment_id);
    require(binding && recording::HasFrameProof(*binding) && binding->samples.size() == 120, "missing source frame proof");
    for (int frame : {30, 60}) observe(catalog, input.packets.at(frame), frame);
    if (!store.Finish(&error)) throw std::runtime_error(error);
    std::cout << "{\"segment\":" << std::quoted(segment.segment_id)
              << ",\"sha256\":" << std::quoted(segment.checksum_sha256) << "}\n";
    return 0;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
