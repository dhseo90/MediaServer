// 파일 용도: 변환한 입력 Tensor의 실제 저장소는 추론과 출력 처리가 끝날 때까지 살아 있다.
#pragma once
#include <vector>
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
#include <ms_native_storage.hpp>
#endif
namespace analysis {
template<class T>
using InferenceInputStorage =
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
    std::vector<T, ms_native::StorageAllocator<T>>;
#else
    std::vector<T>;
#endif
}
