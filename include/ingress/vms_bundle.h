// 파일 용도: 제품 HTML과 권한 검사 후의 정적 응답에 같은 빌드의 번들을 제공한다.
#pragma once

#include <string_view>

namespace ingress {

enum class VmsSurface { Ops, Client };

struct VmsAsset {
    std::string_view path;
    std::string_view content_type;
    std::string_view contents;
};

// 링크와 자산 표는 동일한 Vite manifest에서 생성된다.
std::string_view VmsBundleHead(VmsSurface surface);
const VmsAsset* FindVmsAsset(std::string_view path);

}  // namespace ingress
