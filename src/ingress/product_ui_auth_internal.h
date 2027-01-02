// 파일 용도: 서버 렌더링 인증 화면에서만 공유하는 입력 복구·상태 표시·언어 제어 함수를 선언한다.
#pragma once

#include <string>

namespace ingress {
std::string ProductAuthUiScript();
struct ProductUiPrincipalView;
struct AuthFormHints {
    std::string mode;
    int minimum{0};
    bool history{false};
};
std::string LoginPageHtml(const std::string& message, bool failed, const std::string& username);
std::string AuthStatusPageHtml(const std::string& title,
                               const std::string& message,
                               const std::string& href,
                               const std::string& label);
std::string SetupPageHtml(const std::string& message, bool failed, const AuthFormHints& hints);
std::string InviteSetupPageHtml(const std::string& token,
                                const std::string& message,
                                bool failed, const AuthFormHints& hints);
std::string PasswordChangePageHtml(const ProductUiPrincipalView& principal,
                                   const std::string& message,
                                   bool failed, const AuthFormHints& hints);
}  // namespace ingress
