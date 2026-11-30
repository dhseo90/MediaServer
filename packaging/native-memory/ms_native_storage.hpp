// 파일 용도: Raw frame과 추론 입력의 복사본마다 실제 저장소를 소유하는 사설 SDK allocator.
#pragma once

#include "ms_native_memory.h"
#include <limits>
#include <new>
#include <vector>

namespace ms_native {
template <class T>
struct StorageAllocator {
    using value_type = T;
    StorageAllocator() noexcept = default;
    template <class U> StorageAllocator(const StorageAllocator<U>&) noexcept {}
    T* allocate(std::size_t n) {
        if (n > std::numeric_limits<std::size_t>::max() / sizeof(T))
            throw std::bad_array_new_length();
        void* data = ms_native_alloc_v1(n * sizeof(T), alignof(T));
        if (!data) throw std::bad_alloc();
        return static_cast<T*>(data);
    }
    void deallocate(T* data, std::size_t) noexcept { ms_native_free_v1(data); }
};

template<class T, class U>
bool operator==(StorageAllocator<T>, StorageAllocator<U>) noexcept { return true; }
template<class T, class U>
bool operator!=(StorageAllocator<T>, StorageAllocator<U>) noexcept { return false; }

using FrameBytes = std::vector<unsigned char, StorageAllocator<unsigned char>>;
}  // namespace ms_native
