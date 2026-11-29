// 파일 용도: 시작 복구 디렉터리의 FD와 실제 순회 버퍼를 열기 전에 예약한다.
#pragma once
#include "recording/recording_finalize_ticket_io.h"
#include "recording/recording_scratch_reservation.h"
#include <array>
#include <cerrno>
#include <cstddef>
#include <cstring>
#include <list>
#include <string_view>
#include <system_error>
#include <utility>
#if defined(__APPLE__)
#include <sys/attr.h>
#include <sys/vnode.h>
#else
#include <dirent.h>
#include <sys/syscall.h>
#endif

namespace recording::detail::ready_directory {
using Owner = std::shared_ptr<RecordingScratchResidency>;
inline void Check(bool ok) {
    if (!ok) throw std::runtime_error("ready directory record invalid");
}
inline void SysError(const char* operation) {
    throw std::system_error(errno, std::generic_category(), operation);
}

struct Entry {
    std::string_view name;
    bool directory;
};

class Frame {
    using Reservation = RecordingScratchResidency::Reservation;
    Reservation reserved_;
    Owner owner_;
public:
    Frame(Reservation reserved, const Owner& owner, std::string_view parent, std::string_view name)
        : reserved_(std::move(reserved)), owner_(owner) {
        prefix.reserve(parent.size() + name.size() + 1);
        prefix.assign(parent);
        if (!parent.empty()) prefix.push_back('/');
        prefix.append(name);
    }
    Frame(const Frame&) = delete;
    Frame& operator=(const Frame&) = delete;
    ~Frame() { Close(); }
    bool Close() {
        if (fd < 0 || ::close(std::exchange(fd, -1)) == 0) return true;
        reserved_.PreserveFd();
        owner_->ReportReaderCleanupFailure();
        return false;
    }

    bool Next(Entry& result) {
        while (true) {
            if (!available_ && !Refill()) return false;
            const auto record = bytes_.data() + pos_;
            const auto space = bytes_.size() - pos_;
#if defined(__APPLE__)
            // FSOPT_PACK_INVAL_ATTRS의 고정 필드 순서. 이름의 변위는 attrreference 자체 기준이다.
            struct Fields {
                uint32_t length;
                attribute_set_t returned;
                uint32_t error;
                attrreference_t name;
                fsobj_type_t type;
            } fields;
            Check(space >= sizeof(fields));
            std::memcpy(&fields, record, sizeof(fields));
            const auto length = fields.length;
            Check(length >= sizeof(fields) && length <= space &&
                  (fields.returned.commonattr & ATTR_CMN_NAME));
            if ((fields.returned.commonattr & ATTR_CMN_ERROR) && fields.error)
                throw std::system_error(fields.error, std::generic_category(), "ready directory entry");
            Check(fields.name.attr_dataoffset >= 0);
            const auto offset = offsetof(Fields, name) + static_cast<std::size_t>(fields.name.attr_dataoffset);
            Check(offset >= sizeof(fields) && offset <= length && fields.name.attr_length > 1 &&
                  fields.name.attr_length <= length - offset);
            const auto* name = reinterpret_cast<const char*>(record + offset);
            const auto size = fields.name.attr_length - 1;
            Check(name[size] == 0 && !std::memchr(name, 0, size));
            const bool known = (fields.returned.commonattr & ATTR_CMN_OBJTYPE) != 0;
            bool directory = fields.type == VDIR;
            --available_;
#else
            struct LinuxEntry {
                std::uint64_t inode;
                std::int64_t position;
                std::uint16_t length;
                unsigned char type;
                char name[1];
            };
            constexpr auto header = offsetof(LinuxEntry, name);
            static_assert(header == 19);
            Check(available_ <= space && available_ > header);
            std::uint16_t length;
            std::memcpy(&length, record + offsetof(LinuxEntry, length), sizeof(length));
            Check(length <= available_ && length > header);
            const auto* name = reinterpret_cast<const char*>(record + header);
            const auto* terminator = static_cast<const char*>(std::memchr(name, 0, length - header));
            Check(terminator && terminator != name);
            const auto size = static_cast<std::size_t>(terminator - name);
            const auto type = record[offsetof(LinuxEntry, type)];
            const bool known = type != DT_UNKNOWN;
            bool directory = type == DT_DIR;
            available_ -= length;
#endif
            pos_ += length;
            const std::string_view leaf(name, size);
            Check(leaf.find('/') == leaf.npos);
            if (leaf == "." || leaf == "..") continue;
            if (!known) {
                struct stat st{};
                if (fstatat(fd, name, &st, AT_SYMLINK_NOFOLLOW)) SysError("ready directory stat");
                directory = S_ISDIR(st.st_mode);
            }
            result = {leaf, directory};
            return true;
        }
    }
    int fd{-1};
    std::string prefix;
private:
    bool Refill() {
        ssize_t count;
        do {
#if defined(__APPLE__)
            struct attrlist request{};
            request.bitmapcount = ATTR_BIT_MAP_COUNT;
            request.commonattr = ATTR_CMN_NAME | ATTR_CMN_RETURNED_ATTRS | ATTR_CMN_ERROR | ATTR_CMN_OBJTYPE;
            count = ::getattrlistbulk(fd, &request, bytes_.data(), bytes_.size(), FSOPT_PACK_INVAL_ATTRS);
#else
            count = ::syscall(SYS_getdents64, fd, bytes_.data(), bytes_.size());
#endif
        } while (count < 0 && errno == EINTR);
        if (count < 0) SysError("ready directory read");
        available_ = static_cast<std::size_t>(count);
        pos_ = 0;
        return available_ != 0;
    }
    alignas(8) std::array<unsigned char, 65536> bytes_{};
    std::size_t pos_{0}, available_{0};
};

template<class Accept>
void Scan(const std::filesystem::path& root, const Owner& owner, Accept accept, bool* root_open_failure) {
    if (!owner || !owner->ReaderCleanupHealthy()) throw RecordingResourceUnavailable();
    std::list<Frame> stack;
    auto add = [&](std::string_view parent, std::string_view name) -> Frame& {
        // 프레임의 실제 64KiB 버퍼·FD·목록 노드와 상대 경로 문자열을 같은 수명에 묶는다.
        const auto base = sizeof(Frame) + 2 * sizeof(void*) + 64;
        if (parent.size() > (SIZE_MAX - base) / 2 || name.size() > (SIZE_MAX - base) / 2 - parent.size())
            throw RecordingResourceUnavailable();
        auto charge = owner->Reserve({0, 1, base + 2 * (parent.size() + name.size())});
        if (!charge) throw RecordingResourceUnavailable();
        return stack.emplace_back(std::move(*charge), owner, parent, name);
    };
    auto& first = add({}, {});
    {
        // 다음 경로 FD와 이전 FD가 겹치는 구간도 회수 확인까지 과금한다.
        auto transient = owner->Reserve({0, 1, 0});
        if (!transient) throw RecordingResourceUnavailable();
        auto root_error = [&] {
            if (root_open_failure) *root_open_failure = true;
            SysError("ready directory root open");
        };
        Check(root.is_absolute());
        first.fd = ::open("/", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (first.fd < 0) root_error();
        for (const auto& component : root) {
            if (component == root.root_directory() || component.empty() || component == ".") continue;
            Check(component != "..");
            const int next = ::openat(first.fd, component.c_str(),
                                      O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
            if (next < 0) root_error();
            const int previous = std::exchange(first.fd, next);
            if (::close(previous) != 0) {
                transient->PreserveFd();
                owner->ReportReaderCleanupFailure();
                throw std::runtime_error("ready root component close unconfirmed");
            }
        }
    }
    constexpr std::string_view suffix = ".finalize-ready";
    while (!stack.empty()) {
        Frame& current = stack.back();
        Entry entry;
        if (!current.Next(entry)) {
            if (!current.Close()) throw std::runtime_error("ready directory close unconfirmed");
            stack.pop_back();
            continue;
        }
        const auto name = entry.name;
        if (name.size() > suffix.size() && name.substr(name.size() - suffix.size()) == suffix)
            accept(current.prefix, name);
        if (entry.directory) {
            auto& child = add(current.prefix, name);
            child.fd = ::openat(current.fd, name.data(), O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
            if (child.fd < 0) SysError("ready subdirectory open");
        }
    }
}
} // namespace recording::detail::ready_directory
