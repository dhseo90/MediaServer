// 파일 용도: MediaServer 전용 SDK와 제품이 같은 프로세스 예산을 사용하기 위한 C ABI.
#pragma once
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// 생산자는 승인한 바이트를 소유 저장소의 최종 반환 후에만 반납한다.
int ms_native_acquire_v1(uint64_t bytes);
void ms_native_release_v1(uint64_t bytes);
uint64_t ms_native_used_v1(void);
// 보호 예산과 영수증은 호출자 소유의 0 초기화 저장소다. 복사하거나 옮기지 않는다.
// 예산은 마지막 영수증 반환 및 동시 호출 종료까지 살아 있어야 한다. 한 영수증의 변경은
// 한 소유자가 직렬화한다. 여러 영수증의 획득·반환과 retire는 예산 안에서 직렬화된다.
typedef struct ms_native_fund_v1 {
    uint64_t capacity, outstanding;
    unsigned state;
} ms_native_fund_v1;
typedef struct ms_native_charge_v1 {
    ms_native_fund_v1 *owner;
    uint64_t bytes;
} ms_native_charge_v1;

int ms_native_fund_open_v1(ms_native_fund_v1 *fund, uint64_t capacity);
int ms_native_fund_charge_v1(ms_native_fund_v1 *fund, ms_native_charge_v1 *receipt, uint64_t bytes);
int ms_native_charge_return_v1(ms_native_charge_v1 *receipt, uint64_t bytes);
// 신규 획득을 닫는다. 남은 실제 저장소가 있으면 마지막 반환까지 부모의 전액을 보존한다.
void ms_native_fund_retire_v1(ms_native_fund_v1 *fund);
// 큰 저장소를 OS에 반환하지 못한 이력은 프로세스 종료까지 남긴다.
int ms_native_backing_release_ok_v1(void);
// 시작된 외부 세대는 마지막 HTTP 소유자 반환까지 유지한다. 원격 회수 미확인은 남긴다.
void ms_native_remote_begin_v1(void);
void ms_native_remote_end_v1(int confirmed);
int ms_native_remote_wait_v1(uint32_t remaining_ms);
const void *ms_native_domain_v1(void);
// macOS/ELF에서 실제로 해석된 두 함수의 모듈 소유자를 대조한다.
int ms_native_same_module_v1(const void *first, const void *second);
// 실제 공유 ABI가 설치된 prefix를 기준으로 모듈 경로·해석된 함수 출처를 검사한다.
int ms_native_sdk_file_v1(const char *path);
int ms_native_sdk_symbol_v1(const void *symbol);
// Recorder -> muxer 전용 메타데이터 저장소. open으로 받은 handle은 element보다 오래
// 살 수 있다. 한 handle의 I/O는 소유자가 직렬화하고 close 결과를 반드시 확인한다.
#define MS_MUX_SCRATCH_PROVIDER_V2 "mediaserver-mux-scratch-v2"
#define MS_MUX_SCRATCH_CAPABILITY_V2 "mediaserver-mux-scratch-capable-v2"
typedef struct ms_mux_scratch_v2 {
    void *owner;
    void *(*open_file)(void *owner);
    int (*append)(void *file, const void *data, size_t size);
    int (*write_at)(void *file, uint64_t offset, const void *data, size_t size);
    int (*read_at)(void *file, uint64_t offset, void *data, size_t size);
    int (*close_file)(void *file);
    // Writer FD를 닫고 같은 익명 inode의 Reader FD로 책임을 넘긴다.
    int (*seal_for_readers)(void *file);
} ms_mux_scratch_v2;

// 비공개 writable 파일 매핑. 반환된 뷰는 같은 offset·bytes로 정확히 한 번 해제한다.
void *ms_native_map_file_v1(int fd, int64_t offset, size_t bytes);
void *ms_native_map_readonly_file_v1(int fd, int64_t offset, size_t bytes);
int ms_native_unmap_file_checked_v1(void *view, int64_t offset, size_t bytes);
void ms_native_unmap_file_v1(void *view, int64_t offset, size_t bytes);
void *ms_native_alloc_v1(size_t bytes, size_t alignment);
void ms_native_free_v1(void *block);
void *ms_native_realloc_v1(void *block, size_t bytes, size_t alignment);

#ifdef __cplusplus
}
#endif
