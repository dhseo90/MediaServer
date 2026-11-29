// 파일 용도: 검색 투영의 테스트 전용 관측·실패 주입 상태를 공유한다.
#pragma once
#include <cstdint>

namespace recording {
#ifdef RECORDING_SEARCH_TESTING
inline thread_local bool search_membership_test_enabled=true;
inline thread_local std::uint64_t search_membership_work_test=0;
inline thread_local bool search_receipt_drop_test=false;
inline thread_local const char* search_membership_reason_test="not-attempted";
#endif
} // namespace recording
