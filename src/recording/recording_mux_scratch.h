// 파일 용도: 전용 SDK의 다중화기에 녹화 세대의 디스크/FD 소유자를 명시적으로 전달한다.
#pragma once
#include "recording_metadata_scratch.h"
#include "core/media_packet_contract.h"
#include <functional>
#include <gst/gst.h>
#include <ms_native_memory.h>

namespace recording::detail {
// 한 Writer 세대의 결과다. 넘겨진 Reader가 살아 있어도 fd handoff가 완료된
// Writer는 종료할 수 있다. 저장소 전체 정리 판정은 마지막 Reader까지 포함한다.
struct MuxGeneration {
    RecordingScratchResidency::Reservation charge;
    std::atomic<unsigned> writers{0};
    std::atomic<bool> healthy{true};
    bool OutputComplete() const noexcept { return writers.load() == 0 && healthy.load(); }
};
using MuxGenerationOwner = std::shared_ptr<MuxGeneration>;
namespace mux_scratch {
struct File {
    RecordingScratchResidency::Reservation object;
    metadata_scratch::Owner resources;
    MuxGenerationOwner generation;
    bool reader{false};
    metadata_scratch::Spool spool;
};

struct Binding {
    ms_mux_scratch_v2 api;
    MuxGenerationOwner generation;
    metadata_scratch::Owner resources;
    RecordingScratchResidency::Reservation object;
};

inline void* Open(void* context) noexcept {
    try {
        const auto& binding = *static_cast<Binding*>(context);
        const auto& resources = binding.resources;
        auto object = resources->Reserve({0, 0, sizeof(File)});
        if (!object) { binding.generation->healthy = false; return nullptr; }
        auto file = std::make_unique<File>();
        file->object = std::move(*object);
        metadata_scratch::WithDirectory(resources, [&](int fd, std::size_t domain) {
            file->spool.Open(resources, fd, domain);
        });
        file->generation = binding.generation;
        file->resources = resources;
        resources->OpenMuxFile();
        ++file->generation->writers;
        return file.release();
    } catch (...) { static_cast<Binding*>(context)->generation->healthy = false; return nullptr; }
}

inline int Append(void* file, const void* data, std::size_t size) noexcept {
    try {
        static_cast<File*>(file)->spool.Append(data, size);
        return 1;
    } catch (...) { static_cast<File*>(file)->generation->healthy = false; return 0; }
}

inline int Write(void* file, std::uint64_t offset, const void* data, std::size_t size) noexcept {
    try {
        static_cast<File*>(file)->spool.WriteAt(offset, data, size);
        return 1;
    } catch (...) { static_cast<File*>(file)->generation->healthy = false; return 0; }
}

inline int Read(void* file, std::uint64_t offset, void* data, std::size_t size) noexcept {
    try {
        const auto& spool = static_cast<File*>(file)->spool;
        spool.Read(offset, spool.end(), data, size);
        return 1;
    } catch (...) {
        auto& failed = *static_cast<File*>(file);
        failed.generation->healthy = false;
        failed.resources->ReportMuxReadFailure();
        return 0;
    }
}

inline int Close(void* value) noexcept {
    std::unique_ptr<File> file(static_cast<File*>(value));
    auto generation = file->generation;
    auto resources = file->resources;
    const bool writer = !file->reader;
    const bool closed = file->spool.Close();
    file.reset();
    if (!closed) generation->healthy = false;
    resources->FinishMuxFile(closed);
    if (writer) --generation->writers;
    return closed;
}
inline int Seal(void* value) noexcept {
    auto& file = *static_cast<File*>(value);
    try {
        if (!file.reader && file.spool.SealForReaders()) {
            file.reader = true;
            --file.generation->writers;
            return 1;
        }
    } catch (...) {}
    file.generation->healthy = false;
    return 0;
}
} // namespace mux_scratch

// 세그먼트의 마지막 GstMemory 참조가 mapping, 익명 파일, 공간 예약을 차례로 반환한다.
struct RecordingDiskBody {
    metadata_scratch::Owner resources;
    MuxGenerationOwner generation;
    RecordingScratchResidency::Reservation object;
    metadata_scratch::Spool spool;
    void* view{};
    std::size_t bytes{};
    ~RecordingDiskBody() {
        const bool unmapped = ms_native_unmap_file_checked_v1(view, 0, bytes);
        if (!unmapped) spool.PreserveMappedDisk();
        const bool closed = spool.Close();
        if (!closed || !unmapped) generation->healthy = false;
        resources->FinishMuxFile(closed && unmapped);
    }
};

inline GstBuffer* NewRecordingDiskBuffer(const media::Packet& packet, const metadata_scratch::Owner& resources,
        const MuxGenerationOwner& generation, const std::function<bool()>& cancelled,
        const std::function<bool(int, std::uint64_t, const std::function<bool()>&, const std::function<bool()>&)>& admit) noexcept {
    try {
        if (!resources || !generation || !admit || !cancelled || cancelled() || packet.payload.empty()) return nullptr;
        auto object = resources->Reserve({0, 0, sizeof(RecordingDiskBody)});
        if (!object) return nullptr;
        auto body = std::unique_ptr<RecordingDiskBody>(new RecordingDiskBody{
            resources, generation, std::move(*object), {}, nullptr, packet.payload.size()});
        resources->OpenMuxFile();
        metadata_scratch::WithDirectory(resources, [&](int directory, std::size_t domain) {
            body->spool.Open(resources, directory, domain);
            const auto blocks = resources->DiskCharge(body->bytes, domain);
            if (!admit(directory, blocks, cancelled, [&] { return body->spool.PrepareBody(body->bytes); }))
                throw RecordingResourceUnavailable();
        });
        // buffer 복제나 전체 재적재 없이 발신 packet에서 직접 작성한다.
        constexpr std::size_t window = 64 * 1024;
        for (std::size_t pos = 0; pos < body->bytes;) {
            if (cancelled()) return nullptr;
            const auto size = std::min(window, body->bytes - pos);
            body->spool.Append(packet.payload.data() + pos, size);
            pos += size;
        }
        if (!body->spool.SealForReaders()) return nullptr;
        // parser의 연속 읽기 계약 때문에 mapping 전체를 선과금한다.
        body->view = body->spool.MapSealedBody(body->bytes);
        if (!body->view) return nullptr;
        GBytes* bytes = g_bytes_new_with_free_func(body->view, body->bytes,
            [](gpointer context) { delete static_cast<RecordingDiskBody*>(context); }, body.get());
        body.release();
        GstBuffer* buffer = gst_buffer_new_wrapped_bytes(bytes);
        g_bytes_unref(bytes);
        return buffer;
    } catch (...) { return nullptr; }
}

inline bool BindMuxScratch(GstElement* mux, const metadata_scratch::Owner& explicit_owner,
                           MuxGenerationOwner& generation) noexcept {
    try {
        if (!mux) return false;
        const auto capability = g_quark_from_static_string(MS_MUX_SCRATCH_CAPABILITY_V2);
        GType type = G_OBJECT_TYPE(mux);
        while (type && !g_type_get_qdata(type, capability)) type = g_type_parent(type);
        if (!type || g_object_get_data(G_OBJECT(mux), MS_MUX_SCRATCH_PROVIDER_V2)) return false;
        // 독립 Writer도 원래처럼 동작한다. 관리 제품은 Journal/Catalog의 소유자를 명시한다.
        auto resources = explicit_owner ? explicit_owner : RecordingScratchResidency::Default(
            std::filesystem::canonical(std::filesystem::temp_directory_path()).string());
        if (!resources || !resources->ReaderCleanupHealthy()) return false;
        auto object = resources->Reserve({0, 0, sizeof(mux_scratch::Binding)});
        if (!object) return false;
        auto binding = std::make_unique<mux_scratch::Binding>();
        auto generation_charge = resources->Reserve({0, 0, sizeof(MuxGeneration)});
        if (!generation_charge) return false;
        binding->generation = std::make_shared<MuxGeneration>();
        binding->generation->charge = std::move(*generation_charge);
        binding->resources = std::move(resources);
        binding->object = std::move(*object);
        binding->api = {binding.get(), mux_scratch::Open, mux_scratch::Append, mux_scratch::Write, mux_scratch::Read, mux_scratch::Close, mux_scratch::Seal};
        generation = binding->generation;
        auto* retained = binding.release();
        g_object_set_data_full(G_OBJECT(mux), MS_MUX_SCRATCH_PROVIDER_V2, &retained->api, [](gpointer data) {
            delete static_cast<mux_scratch::Binding*>(static_cast<ms_mux_scratch_v2*>(data)->owner);
        });
        return true;
    } catch (...) { return false; }
}
} // namespace recording::detail
