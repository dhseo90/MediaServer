// 파일 용도: 고정 SHA256을 통과한 SigLIP2 파일의 FP32 가중치를 ORT 소유 텐서로 직접 읽는다.
#pragma once
#include "inference_input_storage.h"
#include <onnxruntime_cxx_api.h>
#include <onnxruntime_session_options_config_keys.h>
#include <algorithm>
#include <array>
#include <cerrno>
#include <cstdint>
#include <filesystem>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>
#include <unistd.h>

namespace analysis::siglip2_weights {

using Bytes = InferenceInputStorage<std::uint8_t>;

inline void Require(bool ok) {
    if (!ok) throw std::runtime_error("SigLIP2 verified weight layout is invalid");
}

// 두 고정 모델에서 raw_data를 뺀 원래 metadata는 각각 158221·137788바이트다.
// 외부 initializer의 위치 정보까지 포함한 한 메시지의 최대 작업 공간을 제한한다.
constexpr std::size_t kMetadataLimit = 512 * 1024;

class Input {
public:
    Input(int fd, std::size_t size) : fd_(fd), size_(size) {}

    void Read(std::size_t pos, std::uint8_t* data, std::size_t count) const {
        Require(pos <= size_ && count <= size_ - pos);
        while (count) {
            const auto n = ::pread(fd_, data, std::min<std::size_t>(count, 1024 * 1024),
                                   static_cast<off_t>(pos));
            if (n < 0 && errno == EINTR) continue;
            if (n <= 0) throw std::runtime_error("SigLIP2 verified weight read failed");
            const auto actual = static_cast<std::size_t>(n);
            pos += actual;
            data += actual;
            count -= actual;
        }
    }

    std::uint64_t Varint(std::size_t& pos, std::size_t end) {
        std::uint64_t value = 0;
        for (unsigned shift = 0; shift <= 63; shift += 7) {
            Require(pos < end && end <= size_);
            if (pos < first_ || pos - first_ >= cached_) {
                first_ = pos;
                cached_ = std::min(cache_.size(), size_ - pos);
                Read(pos, cache_.data(), cached_);
            }
            const auto b = cache_[pos++ - first_];
            Require(shift != 63 || b <= 1);
            value |= static_cast<std::uint64_t>(b & 127) << shift;
            if (b < 128) return value;
        }
        throw std::runtime_error("SigLIP2 verified weight varint is invalid");
    }

    struct Field {
        std::uint64_t tag, value;
        std::size_t begin, data, end;
    };

    Field Next(std::size_t& pos, std::size_t end) {
        const auto begin = pos;
        const auto tag = Varint(pos, end);
        Require(tag >= 8 && (tag >> 3) <= 0x1fffffff);
        if ((tag & 7) == 0) {
            const auto value = Varint(pos, end);
            return {tag, value, begin, pos, pos};
        }
        const auto wire = tag & 7;
        Require(wire == 2 || wire == 1 || wire == 5);
        const auto bytes = wire == 2 ? Varint(pos, end) : (wire == 1 ? 8U : 4U);
        Require(bytes <= end - pos);
        const auto data = pos;
        pos += static_cast<std::size_t>(bytes);
        return {tag, 0, begin, data, pos};
    }

    void Copy(std::size_t begin, std::size_t end, Bytes& to) const {
        Require(end >= begin && end - begin <= kMetadataLimit - to.size());
        const auto prior = to.size();
        to.resize(prior + end - begin);
        if (end != begin) Read(begin, to.data() + prior, end - begin);
    }
private:
    int fd_;
    std::size_t size_, first_ = 0, cached_ = 0;
    std::array<std::uint8_t, 4096> cache_{};
};

inline void PutVarint(Bytes& to, std::size_t value) {
    do {
        Require(to.size() < kMetadataLimit);
        const auto low = value & 127;
        value >>= 7;
        to.push_back(static_cast<std::uint8_t>(low | (value ? 128 : 0)));
    } while (value);
}

template<class Range>
void PutField(Bytes& to, unsigned tag, const Range& body) {
    PutVarint(to, tag);
    PutVarint(to, body.size());
    Require(body.size() <= kMetadataLimit - to.size());
    to.insert(to.end(), body.begin(), body.end());
}

// 소유 텐서는 SDK의 기본 CPU allocator로 확보한다. 이름이나 주소를 모델에서 신뢰해
// 메모리를 참조하지 않고 shape·원소 수·범위가 일치한 데이터만 descriptor에서 읽는다.
class BoundWeights {
public:
    BoundWeights(int fd, const std::filesystem::path& descriptor)
        : fd_(fd), descriptor_(descriptor) {}

    Ort::Session Load(Ort::Env& env, const Ort::SessionOptions& base, std::size_t size,
                      std::size_t expected_count, std::size_t expected_bytes) const {
        static_assert(sizeof(float) == 4 && std::numeric_limits<float>::is_iec559);
        static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__);
        Input input(fd_, size);
        Ort::Session session{nullptr};
        {
            Bytes model;
            std::vector<std::string> names;
            std::vector<Ort::Value> tensors;
            names.reserve(expected_count);
            tensors.reserve(expected_count);
            std::size_t weight_bytes = 0;
            bool saw_graph = false;
            for (std::size_t pos = 0; pos < size;) {
                const auto f = input.Next(pos, size);
                if (f.tag != 58) { input.Copy(f.begin, f.end, model); continue; }
                Require(!saw_graph);
                saw_graph = true;
                Bytes graph;
                for (auto cursor = f.data; cursor < f.end;) {
                    const auto g = input.Next(cursor, f.end);
                    if (g.tag != 42) { input.Copy(g.begin, g.end, graph); continue; }
                    Require(names.size() < expected_count);
                    Bytes tensor;
                    weight_bytes += Bind(input, g, tensor, names, tensors);
                    PutField(graph, 42, tensor);
                }
                PutField(model, 58, graph);
            }
            Require(saw_graph && names.size() == expected_count && weight_bytes == expected_bytes);
            auto options = base.Clone();
            options.AddConfigEntry("session.media_server.bound_initializers", "1");
            options.AddConfigEntry(kOrtSessionOptionsModelExternalInitializersFileFolderPath,
                                   descriptor_.parent_path().c_str());
            options.AddExternalInitializers(names, tensors);
            session = Ort::Session::CreateModelEditorSession(env, model.data(), model.size(), options);
        }
        // SDK에 인계한 뒤 호출자가 가진 텐서·옵션 참조를 모두 반환하고 최적화한다.
        Ort::ThrowOnError(Ort::GetModelEditorApi().FinalizeModelEditorSession(session, base, nullptr));
        return session;
    }
private:
    std::size_t Bind(Input& input, const Input::Field& field, Bytes& metadata,
                     std::vector<std::string>& names, std::vector<Ort::Value>& tensors) const {
        std::vector<std::int64_t> dims;
        std::string name;
        std::size_t elements = 1, offset = 0, bytes = 0;
        bool fp32 = false;
        for (auto pos = field.data; pos < field.end;) {
            const auto f = input.Next(pos, field.end);
            if (f.tag == 74) {
                Require(!bytes && f.end > f.data);
                offset = f.data;
                bytes = f.end - f.data;
                continue;
            }
            if (f.tag == 8) {
                Require(f.value && f.value <= std::numeric_limits<std::int64_t>::max() &&
                        f.value <= std::numeric_limits<std::size_t>::max() / elements && dims.size() < 4);
                elements *= static_cast<std::size_t>(f.value);
                dims.push_back(static_cast<std::int64_t>(f.value));
            } else if (f.tag == 16) {
                Require(!fp32 && f.value == ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT);
                fp32 = true;
            } else if (f.tag == 66) {
                Require(name.empty() && f.end > f.data && f.end - f.data <= 1024);
                name.resize(f.end - f.data);
                input.Read(f.data, reinterpret_cast<std::uint8_t*>(name.data()), name.size());
                Require(name.find('\0') == std::string::npos);
            } else {
                throw std::runtime_error("SigLIP2 verified initializer field is invalid");
            }
            input.Copy(f.begin, f.end, metadata);
        }
        Require(fp32 && !name.empty() && !dims.empty() && bytes && bytes % sizeof(float) == 0 &&
                elements == bytes / sizeof(float));
        Ort::AllocatorWithDefaultOptions allocator;
        auto value = Ort::Value::CreateTensor<float>(allocator, dims.data(), dims.size());
        Require(value.GetTensorSizeInBytes() == bytes);
        input.Read(offset, static_cast<std::uint8_t*>(value.GetTensorMutableRawData()), bytes);
        names.push_back(std::move(name));
        tensors.push_back(std::move(value));

        // ONNX TensorProto.external_data(13)와 data_location(14). 원본 descriptor의
        // 실제 바이트 위치를 기술하고 SDK가 이름·형태·타입을 다시 확인한다.
        auto entry = [&](const std::string& key, const std::string& val) {
            Bytes pair;
            PutField(pair, 10, key);
            PutField(pair, 18, val);
            PutField(metadata, 106, pair);
        };
        entry("location", descriptor_.filename().string());
        entry("offset", std::to_string(offset));
        entry("length", std::to_string(bytes));
        PutVarint(metadata, 112);
        PutVarint(metadata, 1);
        return bytes;
    }
    int fd_;
    std::filesystem::path descriptor_;
};
}  // namespace analysis::siglip2_weights
