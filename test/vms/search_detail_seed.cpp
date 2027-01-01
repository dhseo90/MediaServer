// 파일 용도: 격리 저장소에 검색 관측과 원본을 기록하고 pages의 실제 파생 녹화와 events의 별도 증거를 준비한다.
#include "../../scripts/internal/recording_media_test_fixture.h"
#include "recording/recording_frame_proof.h"
#include "recording/recording_runtime_composition.h"
#include "ingress/recording_application_service.h"
#include "ingress/event_storage_application_service.h"
#include "recording/recording_derived_job_service.h"
#include "recording/recording_derived_selection.h"
#include "recording/recording_search_reader.h"
#include <iomanip>
#include <sstream>

namespace {
void require(bool ok, const std::string& message) {
    if (!ok) throw std::runtime_error(message);
}

void observe(recording::RecordingCatalog& catalog, const media::Packet& packet, int frame, const char* track = "track-ui") {
    const auto& sample = packet.observation.value();
    require(packet.pts == frame * 1000000000LL / 30, "unexpected source frame time");
    recording::AnalysisObservationV2 observation;
    observation.observation_id = "search-frame-" + std::to_string(frame);
    observation.source_id = observation.channel_id = "9001";
    observation.analysis_namespace = "search-detail";
    observation.track_id = track;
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

// 기존 fixture와 같은 SDK로 JPEG와 WebM을 합성하고 EOS까지 기다린다.
void encodeEvidence(const std::filesystem::path& file, const char* description) {
    require(!std::filesystem::exists(file), "expected fresh evidence file");
    std::ostringstream launch;
    launch << description << " ! filesink name=out location=" << std::quoted(file.string());
    Pipeline pipeline(launch.str());
    auto* bus = gst_element_get_bus(pipeline.pipeline);
    auto* message = gst_bus_timed_pop_filtered(bus, 15 * GST_SECOND,
        static_cast<GstMessageType>(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));
    const bool complete = message && GST_MESSAGE_TYPE(message) == GST_MESSAGE_EOS;
    if (message) gst_message_unref(message);
    gst_object_unref(bus);
    require(complete && std::filesystem::file_size(file) > 0, "evidence encoding failed");
}

recording::RecordingConsumerReferenceV1 eventReference(const media::Packet& packet) {
    const auto& sample = packet.observation.value();
    recording::RecordingConsumerReferenceV1 reference;
    reference.reference_id = "event-reference-desk";
    reference.kind = "event";
    reference.owner_id = "desk-both";
    reference.source_id = reference.channel_id = "9001";
    reference.analysis_namespace = "events";
    reference.analysis_track_id = "track-1";
    reference.analysis_pts = packet.pts;
    reference.association_quality = "timestamp-match";
    reference.original = recording::RecordingConsumerOriginalV1{
        sample.source_generation, sample.generation_order, sample.ordinal, packet.track_id, sample.pts_ns.value()};
    return reference;
}

// 파일명만 닮은 WebM은 검색 후보가 아니다. 원본 프레임과 연결한 완료 job을 쓴다.
void seedDerived(recording::RecordingRuntimeStorage& store, const std::filesystem::path& root,
                 const std::vector<media::Packet>& packets, const recording::DerivedSourceEvidence& source, bool separate_event = false, int index = -1) {
    auto& catalog = store.catalog();
    auto ref = eventReference(packets.at(index < 0 ? 30 : 1));
    if (separate_event) {
        ref.reference_id = "event-reference-search";
        ref.owner_id = "search-derived";
    }
    // 30개 독립 파일이 실제 조회 한 페이지에 들어가도록 각 요청 구간을 짧게 둔다.
    if (index >= 0) {
        ref.owner_id = "scene-" + std::to_string(index);
        ref.reference_id = "ref-" + ref.owner_id;
    }
    ref.request = recording::RecordingConsumerRequestV1{"media-pts-ms", 0, index < 0 ? 2500 : 100, 0, 0};
    analysis::DecodedIntervalCollector collector;
    for (const auto& packet : packets) {
        const auto& frame = *packet.observation;
        analysis::DecodedIntervalEvidence sample;
        sample.analysis_pts_ns = packet.pts;
        sample.duration_ns = frame.duration_ns;
        sample.association = {analysis::SourceAssociationQuality::TimestampMatch,
            analysis::OriginalSampleIdentity{frame.source_generation, frame.generation_order,
                                             frame.ordinal, packet.track_id, *frame.pts_ns}};
        collector.Append(std::move(sample));
    }
    std::string error;
    recording::DerivedRecordingSelection selection;
    recording::DerivedJobIntentV1 intent;
    const std::vector<recording::DerivedSourceEvidence> sources{source};
    if (!recording::SelectDerivedRecording(ref, *collector.Snapshot(ref.analysis_namespace),
                                            sources, nullptr, &selection, &error) ||
        !recording::BuildDerivedJobIntent(selection, sources, 8 * 1024 * 1024, 10, &intent, &error))
        throw std::runtime_error(error);
    constexpr std::uint64_t capacity = 1024ULL * 1024 * 1024;
    recording::RetentionCoordinator retention(catalog, [&]{ return catalog.RetentionSnapshot(); },
        [](auto* bytes, auto*){ *bytes = capacity; return true; }, [](const auto&, auto*){ return false; },
        {0, 1, root});
    if (!retention.UpdateChannelPolicy("9001", {capacity, 0, capacity, 0}, &error))
        throw std::runtime_error(error);
    require(retention.AdmitDerivedJob(catalog, intent, 10).accepted, "derived fixture admission");
    recording::DerivedJobService jobs(catalog, store.journal(), {root, 30000, {}});
    const auto done = jobs.Run(intent.job_id);
    require(done.complete, done.reason);
}

void seedEvent(recording::RecordingCatalog& catalog, const media::Packet& packet,
               const std::filesystem::path& parent, std::int64_t anchor) {
    auto reference = eventReference(packet);
    reference.request = recording::RecordingConsumerRequestV1{"utc-ms", anchor, anchor + 1000, 0, 0};
    reference.created_at_ms = anchor + 1000;
    std::string error;
    if (!catalog.PutConsumerReference(reference, &error)) throw std::runtime_error(error);
    const auto encoded = parent / "clips/desk-both.clip/encoded";
    require(std::filesystem::create_directories(encoded), "expected fresh clip directory");
    encodeEvidence(parent / "snapshots/desk-both.snapshot.jpg",
        "videotestsrc num-buffers=1 pattern=smpte ! video/x-raw,width=320,height=180 ! jpegenc");
    encodeEvidence(encoded / "event-clip.webm",
        "videotestsrc num-buffers=90 pattern=ball ! video/x-raw,width=320,height=180,framerate=30/1 "
        "! vp8enc deadline=1 ! webmmux");
}
} // namespace

int main(int argc, char** argv) try {
    const bool duration = argc == 4 && std::string(argv[3]) == "duration";
    const bool scale = argc == 4 && std::string(argv[3]) == "event-scale";
    const bool events = scale || duration || (argc == 4 && std::string(argv[3]) == "events");
    const bool pages = duration || (argc == 4 && std::string(argv[3]) == "pages");
    if (argc != 3 && !events && !pages) return 2;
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
    // 기본 상세의 두 관측을 보존하고 별도 트랙에 20개 경계를 넘는 정확한 시각 21개를 둔다.
    std::string original;
    if (pages) {
        const auto file = catalog.FindSegmentMediaLocation(segment.segment_id);
        require(file.has_value(), "missing fixture original");
        original = std::filesystem::canonical(file->first / file->second).string();
        seedDerived(store, root, input.packets, {segment, binding, false}, duration);
        for (int frame = 3; frame <= 69; frame += 3)
            if (frame != 30 && frame != 60) observe(catalog, input.packets.at(frame), frame, "track-pages");
    }
    if (scale) {
        for (int i = 0; i < 30; ++i)
            seedDerived(store, root, input.packets, {segment, binding, false}, false, i);
    }
    if (events) {
        seedEvent(catalog, input.packets.at(30), parent, anchor);
        // 같은 이벤트의 다른 갱신이나 다른 소유자를 원본으로 연결하지 않는다.
        const std::string row = R"({"eventId":"desk-both","channelId":"9001","updateTime":1500,"recordingLinkId":"event-reference-desk"})";
        require(ingress::StoredEventMatches(row,"desk-both","9001","1500") &&
                !ingress::StoredEventMatches(row,"desk-both","9001","1501"), "event update identity");
        recording::RecordingReadService reader(catalog);
        ingress::RecordingApplicationService app(reader,catalog,true,{});
        const auto allowed=[](const std::string& channel){return channel=="9001";};
        const auto files=app.EventFiles(row,allowed);
        require(files.status==200 && files.body.find(segment.segment_id)!=std::string::npos, "linked original missing");
        require(app.EventFiles(row,[](const auto&){return false;}).status==403, "channel denial");
        auto other=row;
        other.replace(other.find("desk-both"),9,"different");
        require(app.EventFiles(other,allowed).status==404, "wrong owner");
        other=row;
        other.replace(other.find("9001"),4,"9002");
        require(app.EventFiles(other,allowed).status==404, "wrong channel");
    }
    // 파생 구간을 보존한 채 이미 등록된 둘째 채널에 같은 영상의 독립 원본을 둔다.
    std::ostringstream timeline;
    if (duration) {
        recording::GStreamerSegmentWriter writer(store.WriterOptions(10000));
        if (!writer.Start("9002", "unused", input.descriptor, [](auto, auto, auto*) { return false; }, &error))
            throw std::runtime_error(error);
        for (auto& packet : input.packets) {
            packet.observation->source_generation = "timeline-generation";
            writer.Push(packet, 0);
        }
        writer.Stop();
        recording::RecordingLocationCatalogSnapshot mixed, clean;
        if (!catalog.SnapshotLocationsV2("9001", &mixed, &error) ||
            !catalog.SnapshotLocationsV2("9002", &clean, &error)) throw std::runtime_error(error);
        require(mixed.segments.size() == 2 && clean.segments.size() == 1, "wrong channel snapshots");
        const auto& source = clean.segments.front();
        const auto& derived = mixed.segments[mixed.segments.front().segment_id == segment.segment_id ? 1 : 0];
        require(source.channel_id == "9002" && source.segment_id != segment.segment_id &&
                derived.channel_id == "9001" && derived.segment_id != segment.segment_id &&
                derived.mappings.size() == 1 && derived.mappings.front().provenance == "unknown",
                "missing mixed channel or foreign original");
        const auto verify = [&](const auto& row) {
            require(row.mappings.size() == 1, "unexpected mapping count");
            const auto& map = row.mappings.front();
            require(map.provenance == "estimated" && map.uncertainty_ns == 2001000 &&
                    map.utc_start_ns == anchor * 1000000 && map.utc_end_ns &&
                    *map.utc_end_ns > (anchor + 3999) * 1000000 && *map.utc_end_ns <= (anchor + 4000) * 1000000,
                    "unqualified original clock");
        };
        verify(segment);
        verify(source);
        recording::RecordingReadService reader(catalog);
        recording::RecordingSearchReader search(catalog, reader);
        recording::TimelineSeekTarget target;
        const auto check = [&](const char* channel, int ms, const std::string& reason) {
            error.clear();
            const bool found = search.TimelineSeek(channel, (anchor + ms) * 1000000, &target, &error);
            require(found == reason.empty() && error == reason, "wrong seek result: " + error);
        };
        check("9001", 1016, "timeline-unknown");
        check("9002", 30000, "timeline-gap");
        check("9002", 1000, "timeline-uncertain");
        check("9002", 1016, "");
        require(target.location.segment_id == source.segment_id && target.checksum_sha256 == source.checksum_sha256 &&
                target.target.seconds == 1, "wrong timeline frame");
        ingress::RecordingApplicationService app(reader, catalog, true, {});
        for (const std::string channel : {"9001", "9002"}) {
            const auto page = app.Timeline({{"channelId", channel}, {"startTimeMs", std::to_string(anchor)},
                {"endTimeMs", std::to_string(anchor + 60000)}, {"offset", "0"}, {"limit", "100"}},
                [&](const std::string& id){ return id == channel; });
            require(page.status == 200, "timeline snapshot unavailable");
            timeline << "\"page" << channel << "\":" << page.body << ",";
        }
        timeline << "\"timeline\":{\"channelId\":\"9002\",\"anchor\":" << anchor
                 << ",\"segment\":" << std::quoted(source.segment_id) << ",\"sha256\":" << std::quoted(source.checksum_sha256)
                 << ",\"mixed\":{\"channelId\":\"9001\",\"segment\":" << std::quoted(segment.segment_id)
                 << ",\"sha256\":" << std::quoted(segment.checksum_sha256)
                 << ",\"derived\":" << std::quoted(derived.segment_id)
                 << ",\"derivedSha256\":" << std::quoted(derived.checksum_sha256)
                 << ",\"mapping\":\"unknown\"},\"snapshots\":[2,1],\"uncertaintyNs\":\"2001000\""
                 << ",\"utcStartNs\":\"" << *source.mappings.front().utc_start_ns
                 << "\",\"utcEndNs\":\"" << *source.mappings.front().utc_end_ns << "\"},";
    }
    if (!store.Finish(&error)) throw std::runtime_error(error);
    std::cout << "{" << timeline.str();
    if (pages) std::cout << "\"original\":" << std::quoted(original) << ",";
    std::cout << "\"segment\":" << std::quoted(segment.segment_id)
              << ",\"sha256\":" << std::quoted(segment.checksum_sha256) << "}\n";
    return 0;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
