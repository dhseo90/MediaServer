// 파일 용도: 서버 렌더링 인증 화면에서만 공유하는 입력 복구·상태 표시·언어 제어 함수를 선언한다.
#pragma once

#include <string>

namespace ingress {
std::string ProductAuthUiScript();
std::string LoginPageHtml(const std::string& message, bool failed, const std::string& username);
std::string AuthStatusPageHtml(const std::string& title,
                               const std::string& message,
                               const std::string& href,
                               const std::string& label);
}  // namespace ingress
