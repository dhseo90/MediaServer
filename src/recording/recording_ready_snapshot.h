// 파일 용도: 복구할 ready 경로의 스냅샷을 두 익명 파일에서 정렬한다.
#pragma once
#include "recording_ready_directory.h"
#include "recording_metadata_scratch.h"
#include <openssl/evp.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cerrno>
#include <climits>
#include <utility>
#include <filesystem>
#include <fcntl.h>
#include <limits>
#include <stdexcept>
#include <string_view>
#include <sys/stat.h>
#include <unistd.h>

namespace recording::detail::ready_snapshot {
using Offset = std::uint64_t;
using Digest = std::array<unsigned char, 32>;
using Path = std::filesystem::path;
using Owner = std::shared_ptr<RecordingScratchResidency>;

inline void Require(bool condition, const char* reason) {
    if (!condition) throw std::runtime_error(reason);
}

inline Digest Hash(std::string_view name) {
    Digest hash{};
    unsigned length = 0;
    Require(EVP_Digest(name.data(), name.size(), hash.data(), &length, EVP_sha256(), nullptr) == 1 &&
            length == hash.size(), "ready snapshot digest failed");
    return hash;
}

inline void Include(Digest& sum, const Digest& row) {
    for (std::size_t i = 0; i < sum.size(); ++i) sum[i] ^= row[i];
}

// 입력은 directory iterator에서 얻은 정규 상대 경로다. Linux/macOS의 path::compare처럼
// 구성요소를 비교한다. 전체 이름을 다시 path로 분해해 저장하지 않는다.
inline bool Less(std::string_view left, std::string_view right) {
    while (true) {
        const auto a = left.find('/'), b = right.find('/');
        const int cmp = left.substr(0, a).compare(right.substr(0, b));
        if (cmp) return cmp < 0;
        if (a == left.npos || b == right.npos) return a == left.npos && b != right.npos;
        left.remove_prefix(a + 1);
        right.remove_prefix(b + 1);
    }
}

using metadata_scratch::Spool;

struct Row {
    std::string name;
    Digest hash{};
    void Append(Spool& file) const {
        file.Number(name.size());
        file.Append(name.data(), name.size());
        file.Append(hash.data(), hash.size());
    }
};

class Run {
public:
    Run(const Spool& file, Offset& next, std::size_t max_name)
        : file_(file), pos_(next), max_name_(max_name) {
        if (next == file.end()) { end_ = next; return; }
        const Offset bytes = file_.NumberAt(pos_, file.end());
        Require(bytes && bytes <= file.end() - pos_, "ready snapshot run length invalid");
        next = end_ = pos_ + bytes;
        bytes_ = bytes;
        Advance();
    }
    void Advance() {
        if (pos_ == end_) { live = false; return; }
        const Offset length = file_.NumberAt(pos_, end_);
        Require(length && length <= max_name_ && length <= end_ - pos_, "ready snapshot name length invalid");
        row.name.resize(static_cast<std::size_t>(length));
        file_.Read(pos_, end_, row.name.data(), row.name.size());
        file_.Read(pos_, end_, row.hash.data(), row.hash.size());
        Require(Hash(row.name) == row.hash, "ready snapshot path digest mismatch");
        live = true;
    }
    Offset Bytes() const { return bytes_; }
    bool live{false};
    Row row;
private:
    const Spool& file_;
    Offset pos_, end_{0}, bytes_{0};
    std::size_t max_name_;
};

inline void MergePass(const Spool& input, Spool& output, std::size_t longest) {
    input.CheckEnd();
    output.Reset();
    Offset next = 0;
    while (next < input.end()) {
        Run left(input, next, longest), right(input, next, longest);
        // 두 run은 입력 파일의 겹치지 않는 구간이므로 합도 off_t 폭 안이다.
        output.Number(left.Bytes() + right.Bytes());
        while (left.live || right.live) {
            auto& first = !right.live || (left.live && Less(left.row.name, right.row.name)) ? left : right;
            first.row.Append(output);
            first.Advance();
        }
    }
}

// 짧은 목록은 기존 RAM 정렬로 끝낸다. 큰 목록에 대해서도 이름 총수와 무관하게
// 고정 수의 이름만 유지한다. 출력·복구 시작 전에 전체 순서와 입력 집합을 검증한다.
template<class Visitor>
bool Visit(const Path& root, const Owner& owner,
           Visitor visit, std::string* error, bool* root_open_failure = nullptr) {
    constexpr std::size_t batch_size = 16;
    // 이름을 복사하기 전에 원본 목록과 같은 owner에 예약한다.
    std::array<SearchModelResidency::Reservation, batch_size> name_charges;
    std::array<std::string, batch_size> batch;
    std::size_t used = 0, longest = 0;
    Offset count = 0, runs = 0;
    Digest membership{};
    bool spilling = false;
    Spool files[2];
    RecordingScratchResidency::Reservation working;
    auto open_files = [&] {
        metadata_scratch::WithDirectory(owner, [&](int fd, std::size_t domain) {
            for (auto& file : files) file.Open(owner, fd, domain);
        });
    };
    auto flush = [&] {
        std::sort(batch.begin(), batch.begin() + used, Less);
        Offset bytes = 0;
        for (std::size_t i = 0; i < used; ++i) {
            const auto size = batch[i].size();
            constexpr Offset overhead = sizeof(Offset) + Digest{}.size();
            Require(bytes <= INT64_MAX - overhead && size <= INT64_MAX - overhead - bytes, "ready batch too large");
            bytes += sizeof(Offset) + size + membership.size();
        }
        files[0].Number(bytes);
        for (std::size_t i = 0; i < used; ++i) {
            Row row{std::move(batch[i]), {}};
            row.hash = Hash(row.name);
            Include(membership, row.hash);
            row.Append(files[0]);
        }
        for (std::size_t i = 0; i < used; ++i) {
            std::string().swap(batch[i]);
            name_charges[i] = {};
        }
        used = 0;
        ++runs;
    };

    bool ok = true;
    try {
        ready_directory::Scan(root, owner, [&](std::string_view parent, std::string_view leaf) {
            if (used == batch_size) {
                if (!spilling) { open_files(); spilling = true; }
                flush();
            }
            Require(parent.size() <= SIZE_MAX - 1 - leaf.size(), "ready path size overflow");
            const auto size = parent.size() + (parent.empty() ? 0 : 1) + leaf.size();
            Require(size <= (SIZE_MAX - 1024) / 64, "ready path working size overflow");
            auto charge = owner->memory()->ReserveOwned(1024 + 64 * size, SearchModelResidency::Category::Scratch);
            if (!charge) throw RecordingResourceUnavailable();
            name_charges[used] = std::move(*charge);
            auto& name = batch[used++];
            name.reserve(size);
            name.assign(parent);
            if (!parent.empty()) name.push_back('/');
            name.append(leaf);
            longest = std::max(longest, name.size());
            Require(count < UINT64_MAX, "ready snapshot count overflow");
            ++count;
        }, root_open_failure);
        if (!runs) {
            std::sort(batch.begin(), batch.begin() + used, Less);
            for (std::size_t i = 0; i < used && ok; ++i) ok = visit(Path(batch[i]));
        } else {
            if (used) flush();
            Require(longest <= (UINT64_MAX - 8192) / 64, "ready merge working size overflow");
            auto reservation = owner->Reserve({0, 0, 8192 + 64 * longest});
            if (!reservation) throw RecordingResourceUnavailable();
            working = std::move(*reservation);
            unsigned input = 0;
            while (runs > 1) {
                MergePass(files[input], files[1 - input], longest);
                runs = runs / 2 + runs % 2;
                input = 1 - input;
            }
            auto& sorted = files[input];
            sorted.CheckEnd();
            Offset next = 0, seen = 0;
            Digest actual{};
            std::string previous;
            for (Run run(sorted, next, longest); run.live; run.Advance()) {
                Require(!seen || Less(previous, run.row.name), "ready snapshot duplicate/order mismatch");
                Include(actual, run.row.hash);
                previous = run.row.name;
                ++seen;
            }
            Require(next == sorted.end() && seen == count && actual == membership, "ready snapshot input mismatch");
            next = 0;
            for (Run run(sorted, next, longest); run.live;) {
                if (!visit(Path(run.row.name))) { ok = false; break; }
                run.Advance();
            }
        }
    } catch (const std::exception& e) {
        if (error) *error = e.what();
        ok = false;
    }
    for (auto& file : files) {
        if (!file.Close()) {
            if (error && ok) *error = "ready scratch close unconfirmed";
            ok = false;
        }
    }
    return ok;
}
} // namespace recording::detail::ready_snapshot
