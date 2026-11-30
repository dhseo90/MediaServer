// 파일 용도: 녹화 메타데이터만 담는 익명 임시 파일의 공간·FD를 마지막 반환까지 보유한다.
#pragma once
#include "recording/recording_scratch_reservation.h"
#include <atomic>
#include <cerrno>
#include <climits>
#include <filesystem>
#include <fcntl.h>
#include <stdexcept>
#include <sys/stat.h>
#include <unistd.h>
#include <utility>

namespace recording::detail::metadata_scratch {
using Offset = std::uint64_t;
using Owner = std::shared_ptr<RecordingScratchResidency>;

inline void Require(bool condition, const char* reason) {
    if (!condition) throw std::runtime_error(reason);
}

// 원본 파일은 열지 않는다. 익명 FD가 실제로 닫힌 뒤에만 disk/FD 예약을 반환한다.
class Spool {
public:
    Spool() = default;
    Spool(const Spool&) = delete;
    Spool& operator=(const Spool&) = delete;
    ~Spool() { Close(); }

    void Open(const Owner& owner, int directory, std::size_t domain) {
        owner_ = owner;
        domain_ = domain;
        auto charge = owner->Reserve({0, 1, 0}, domain);
        if (!charge) throw RecordingResourceUnavailable();
        charge_ = std::move(*charge);
        static std::atomic<Offset> next{0};
        std::string name;
        do {
            name = ".recording-ready-" + std::to_string(getpid()) + "-" + std::to_string(++next);
            fd_ = openat(directory, name.c_str(), O_RDWR | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW, 0600);
        } while (fd_ < 0 && errno == EEXIST);
        Require(fd_ >= 0, "ready scratch open failed");
        struct stat own{}, named{};
        bool same = !fstat(fd_, &own) && S_ISREG(own.st_mode) && own.st_uid == getuid() &&
                    own.st_nlink == 1 && !fstatat(directory, name.c_str(), &named, AT_SYMLINK_NOFOLLOW) &&
                    own.st_dev == named.st_dev && own.st_ino == named.st_ino;
        if (!same || unlinkat(directory, name.c_str(), 0) != 0) {
            owner->ReportReaderCleanupFailure();
            throw std::runtime_error("ready scratch unlink/identity unconfirmed");
        }
    }

    // 같은 익명 파일의 Writer FD와 읽기 전용 API를 통해 제공하는 Reader FD를
    // 분리한다. 디스크 과금은 한 번만 보유하며 마지막 Reader가 닫힐 때까지 유지한다.
    bool SealForReaders() {
        if (fd_ < 0 || sealed_) return false;
        CheckEnd();
        auto charge = owner_->Reserve({0, 1, 0}, domain_);
        if (!charge) return false;
        const int duplicate = fcntl(fd_, F_DUPFD_CLOEXEC, 0);
        if (duplicate < 0) return false;
        reader_fd_ = std::move(*charge);
        const int writer = std::exchange(fd_, duplicate);
        sealed_ = true;
        if (close(writer) != 0) {
            charge_.PreserveFd();
            charge_.PreserveDisk();
            owner_->ReportReaderCleanupFailure();
            return false;
        }
        charge_.ReleaseFd();
        return true;
    }
    bool Close() {
        if (fd_ < 0) return true;
        const int fd = std::exchange(fd_, -1);
        if (close(fd) != 0) {
            (sealed_ ? reader_fd_ : charge_).PreserveFd();
            charge_.PreserveDisk();
            owner_->ReportReaderCleanupFailure();
            return false;
        }
        reader_fd_ = {};
        charge_ = {};
        return true;
    }

    Offset end() const { return end_; }

    // 익명 임시 파일 전용. 본문을 쓰기 전 물리 블록과 quota를 확보한다.
    // sparse truncate만으로 완료를 보고하지 않는다.
    bool PrepareBody(std::size_t bytes) {
        if (sealed_ || fd_ < 0 || end_ || capacity_ || !bytes ||
            bytes > static_cast<std::uint64_t>(std::numeric_limits<off_t>::max())) return false;
        const auto blocks = owner_->DiskCharge(bytes, domain_);
        if (!charge_.GrowDisk(blocks) || blocks > static_cast<std::uint64_t>(std::numeric_limits<off_t>::max())) return false;
#if defined(__APPLE__)
        fstore_t store{};
        store.fst_flags = F_ALLOCATEALL;
        store.fst_posmode = F_PEOFPOSMODE;
        store.fst_length = static_cast<off_t>(blocks);
        if (fcntl(fd_, F_NOCACHE, 1) || fcntl(fd_, F_PREALLOCATE, &store) ||
            store.fst_bytesalloc < static_cast<off_t>(blocks)) return false;
#elif defined(__linux__)
        int error;
        do { error = posix_fallocate(fd_, 0, static_cast<off_t>(blocks)); } while (error == EINTR);
        if (error) return false;
#else
        return false;
#endif
        // Linux fallocate는 논리 길이까지 늘린다. 블록의 마지막 일부만 잘라낸다.
        if (ftruncate(fd_, static_cast<off_t>(bytes))) return false;
        capacity_ = blocks;
        return true;
    }

#if defined(MEDIA_SERVER_NATIVE_MEMORY)
    void PreserveMappedDisk() { charge_.PreserveDisk(); }
    void* MapSealedBody(std::size_t bytes) const {
        if (!sealed_ || bytes != end_) return nullptr;
        return ms_native_map_readonly_file_v1(fd_, 0, bytes);
    }
#endif
    void Reset() {
        Require(!sealed_, "metadata file is sealed");
        Require(ftruncate(fd_, 0) == 0, "ready scratch truncate failed");
        end_ = 0; // 최고 사용량은 다음 pass 동안 계속 예약한다.
    }
    void CheckEnd() const {
        struct stat file{};
        Require(!fstat(fd_, &file) && file.st_nlink == 0 && file.st_size >= 0 &&
                static_cast<Offset>(file.st_size) == end_, "ready snapshot size/ownership changed");
    }
    void Append(const void* data, std::size_t size) {
        WriteAt(end_, data, size);
    }
    void WriteAt(Offset pos, const void* data, std::size_t size) {
        Require(!sealed_, "metadata file is sealed");
        const auto max_offset = static_cast<Offset>(std::numeric_limits<off_t>::max());
        Require(pos <= max_offset && size <= max_offset - pos,
                "ready scratch offset overflow");
        if (!size) return;
        const Offset next = pos + size;
        if (next > capacity_) {
            const auto required = owner_->DiskCharge(next, domain_);
            if (!charge_.GrowDisk(required)) throw RecordingResourceUnavailable();
            capacity_ = required;
        }
        auto bytes = static_cast<const char*>(data);
        while (size) {
            const auto n = pwrite(fd_, bytes, std::min<std::size_t>(size, SSIZE_MAX), static_cast<off_t>(pos));
            if (n < 0 && errno == EINTR) continue;
            Require(n > 0, "ready scratch write failed");
            pos += n;
            end_ = std::max(end_, pos);
            bytes += n;
            size -= n;
        }
    }
    void Number(Offset value) { Append(&value, sizeof(value)); }
    void Read(Offset& pos, Offset limit, void* data, std::size_t size) const {
        Require(limit <= end_ && pos <= limit && size <= limit - pos, "ready snapshot record truncated");
        auto bytes = static_cast<char*>(data);
        while (size) {
            const auto n = pread(fd_, bytes, std::min<std::size_t>(size, SSIZE_MAX), static_cast<off_t>(pos));
            if (n < 0 && errno == EINTR) continue;
            Require(n > 0, "ready scratch read failed");
            pos += n;
            bytes += n;
            size -= n;
        }
    }
    Offset NumberAt(Offset& pos, Offset limit) const {
        Offset number;
        Read(pos, limit, &number, sizeof(number));
        return number;
    }
private:
    Owner owner_;
    RecordingScratchResidency::Reservation charge_, reader_fd_;
    bool sealed_{false};
    int fd_{-1};
    std::size_t domain_{0};
    Offset end_{0}, capacity_{0};
};

template<class Open>
void WithDirectory(const Owner& owner, Open open_files) {
    const auto dir = std::filesystem::canonical(std::filesystem::temp_directory_path());
    Require(owner && owner->ReaderCleanupHealthy(), "ready scratch owner unavailable");
    auto directory_charge = owner->Reserve({0, 1, 0});
    if (!directory_charge) throw RecordingResourceUnavailable();
    const int fd = open(dir.c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY);
    Require(fd >= 0, "ready scratch directory open failed");
    auto close_dir = [&] {
        const bool ok = close(fd) == 0;
        if (!ok) { directory_charge->PreserveFd(); owner->ReportReaderCleanupFailure(); }
        return ok;
    };
    try {
        struct stat st{}, named{};
        Require(!fstat(fd, &st) && S_ISDIR(st.st_mode) &&
                ((st.st_uid == getuid() && !(st.st_mode & 0022)) ||
                 (st.st_uid == 0 && (st.st_mode & S_ISVTX))), "ready scratch directory unsafe");
        const auto domain = owner->DomainForDirectory(dir.string());
        Require(!stat(dir.c_str(), &named) && named.st_dev == st.st_dev && named.st_ino == st.st_ino,
                "ready scratch directory changed");
        open_files(fd, domain);
    } catch (...) { close_dir(); throw; }
    Require(close_dir(), "ready scratch directory close unconfirmed");
}
} // namespace recording::detail::metadata_scratch
