// 파일 용도: /setup, /login, /invite/setup, /client/request-access 인증 route HTML을 렌더링한다.
#include "ingress/product_ui_auth_pages.h"
#include "product_ui_auth_internal.h"

#include <sstream>
#include <string>
#include <string_view>

#include "ingress/product_ui_assets.h"
#include "ingress/product_ui_components.h"
#include "ingress/product_ui_css.h"
#include "ingress/product_ui_js.h"
#include "ingress/product_ui_page_scripts.h"

namespace ingress {

namespace {

std::string HtmlEscape(const std::string& value) {
    std::string escaped;
    escaped.reserve(value.size());
    for (const char ch : value) {
        switch (ch) {
            case '&':
                escaped += "&amp;";
                break;
            case '<':
                escaped += "&lt;";
                break;
            case '>':
                escaped += "&gt;";
                break;
            case '"':
                escaped += "&quot;";
                break;
            case '\'':
                escaped += "&#39;";
                break;
            default:
                escaped += ch;
                break;
        }
    }
    return escaped;
}

void AppendAuthShellStart(std::ostringstream& out,
                          const std::string& title,
                          const std::string& card_extra_class = "") {
    out << R"(<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="strict-origin" />
  <title>)" << HtmlEscape(title) << R"(</title>
)" << ProductThemeBootScript() << ProductUiCss() << ProductAuthUiScript() << R"AUTH(
  <style>
    body.auth-shell[data-auth-shell] {
      min-height: 100svh; display: grid; grid-template-rows: auto 1fr; align-items: start;
      gap: clamp(20px, 6vh, 66px); padding: 0 0 var(--space-5);
      background: var(--color-bg); color: var(--color-text);
    }
    .auth-masthead {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
      gap: 8px 18px; width: 100%; padding: 10px clamp(12px, 4vw, 64px);
      border-bottom: 1px solid var(--color-border); background: var(--color-surface);
    }
    .auth-wordmark { display: inline-flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 750; }
    .auth-wordmark .brand-mark { width: 34px; height: 34px; color: var(--color-primary); }
    body.auth-shell .auth-masthead .auth-theme-control {
      position: static; display: flex; align-items: center; justify-content: end; gap: 8px; width: auto;
    }
    .auth-masthead .language-control { display: flex; align-items: center; gap: 6px; margin: 0; }
    .auth-masthead .language-control > span {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);
    }
    body.auth-shell .auth-masthead .theme-toggle, .auth-masthead select { min-width: 40px; min-height: 42px; }
    body.auth-shell main.auth-responsive-card {
      width: min(30rem, calc(100% - 24px)); margin: 0 auto; padding: clamp(20px, 4vw, 36px);
      background: var(--color-surface); border: 1px solid var(--color-border);
      border-top: 3px solid var(--color-primary); border-radius: var(--radius-md); box-shadow: var(--shadow-sm);
    }
    body.auth-shell main.auth-card-wide { width: min(35rem, calc(100% - 24px)); }
    .auth-card h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); line-height: 1.2; }
    .auth-card p { margin: 0; line-height: 1.55; }
    .auth-form-grid .form-grid { display: grid; gap: 5px; font-weight: 600; }
    .auth-card input, .auth-card textarea, .auth-form-grid button[type="submit"] { min-height: 44px; }
    .auth-form-grid textarea { resize: vertical; min-height: 72px; }
    .auth-form-grid button[type="submit"] { width: 100%; margin: 4px 0 0; }
    .auth-card .auth-links { border-top: 1px solid var(--color-border); padding-top: 8px; }
    .auth-card .auth-links a, .auth-card .auth-return { display: inline-flex; align-items: center; min-height: 44px; }
    body.auth-shell :focus-visible { outline: 2px solid var(--color-input-focus); outline-offset: 2px; }
  </style>
</head>
<body class="auth-shell auth-responsive-shell" data-auth-shell="responsive-form">
  <header class="auth-masthead">
    <div class="auth-wordmark">)AUTH" << ProductBrandMarkSvg() << R"(<span>MediaServer</span></div>
    <div class="auth-theme-control auth-responsive-control">)" << ProductThemeToggleButtonHtml() << ProductLanguageSelectHtml() << R"(</div>
  </header>
  <main class="auth-card auth-responsive-card)" << (card_extra_class.empty() ? "" : " " + HtmlEscape(card_extra_class)) << R"(">
)";
}

void AppendAuthShellEnd(std::ostringstream& out) {
    AppendProductThemeScript(out);
    out << R"(
  </main>
</body>
</html>)";
}

// 폼에는 사용자가 직접 고칠 수 있는 정책 메시지만 표시한다. 저장소 오류 원문은 포함하지 않는다.
std::string PublicPasswordFeedback(const std::string& message) {
    if (message.empty()) return {};
    if (message == "invalid invite token" || message == "invite token is required") return "초대 토큰을 확인하세요.";
    if (message == "invite token expired") return "초대가 만료됐습니다. 관리자에게 새 초대를 요청하세요.";
    if (message == "현재 비밀번호가 올바르지 않습니다.") return message;
    static constexpr std::string_view policy_messages[] = {
        "비밀번호 확인이 일치하지 않습니다.", "비밀번호 길이가 정책 기준보다 짧습니다.",
        "strict 정책은 대문자, 소문자, 숫자, 특수문자 중 3종류 이상을 요구합니다.",
        "비밀번호는 문자 종류를 2종류 이상 조합해야 합니다.", "비밀번호에 username을 포함할 수 없습니다.",
        "같은 문자를 3회 이상 연속 사용할 수 없습니다.", "4자리 이상 연속된 숫자 배열을 사용할 수 없습니다.",
        "키보드 배열과 같은 예측 가능한 패턴을 사용할 수 없습니다.", "흔한 비밀번호는 사용할 수 없습니다.",
        "이전에 사용한 비밀번호는 재사용할 수 없습니다."
    };
    std::string_view remaining(message);
    while (!remaining.empty()) {
        const auto end = remaining.find(". ");
        const auto sentence = remaining.substr(0, end == std::string_view::npos ? end : end + 1);
        bool known = false;
        for (const auto item : policy_messages) known = known || sentence == item;
        if (!known) return "비밀번호를 설정하지 못했습니다. 잠시 후 다시 시도하거나 관리자에게 문의하세요.";
        if (end == std::string_view::npos) break;
        remaining.remove_prefix(end + 2);
    }
    return message;
}

std::string AuthMessageHtml(const std::string& message, bool failed) {
    if (message.empty()) {
        return std::string();
    }
    std::ostringstream out;
    out << R"(<div class="message auth-message)" << (failed ? " error" : "")
        << R"(" data-testid="auth-message" role=")" << (failed ? "alert" : "status") << '"';
    if (failed) out << R"( tabindex="-1" autofocus)";
    out << '>' << HtmlEscape(message) << "</div>\n";
    return out.str();
}


}  // namespace

std::string LoginPageHtml(const std::string& message, bool failed) {
    return LoginPageHtml(message, failed, {});
}

std::string LoginPageHtml(const std::string& message, bool failed, const std::string& username) {
    std::ostringstream out;
    AppendAuthShellStart(out, "MediaServer Login");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/login" data-testid="auth-login-form">
      <h1>로그인</h1>
)";
    out << AuthMessageHtml(message, failed);
    out << "      " << ProductUiFormRowHtml("계정명",
                                             std::string(R"(<input name="username" autocomplete="username" value=")") +
                                                 HtmlEscape(username) + R"(" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("비밀번호",
                                             R"(<input name="password" type="password" autocomplete="current-password" required />)")
        << "\n";
    out << R"(
      <button class="primary" type="submit">로그인</button>
    </form>
    <div class="auth-links"><a rel="noreferrer" href="/client/request-access">시청 권한 요청</a></div>
)";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string PasswordPolicyHintHtml() {
    return R"(<div class="auth-helper-panel auth-policy-hint" data-testid="auth-password-policy"><p class="hint">기본 kr-privacy 정책: 대문자/소문자/숫자/특수문자 중 3종류 이상이면 최소 8자, 2종류 조합이면 최소 10자입니다. username, 반복 문자, 연속 숫자, 키보드 배열, 흔한 비밀번호, 이전 비밀번호 재사용은 허용하지 않습니다.</p></div>)";
}

std::string SetupPageHtml(const std::string& message, bool failed) {
    std::ostringstream out;
    AppendAuthShellStart(out, "MediaServer Setup");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/setup" data-testid="auth-setup-form">
      <h1>관리자 설정</h1>
      <p>기본 admin 계정에 강한 비밀번호를 설정한 뒤 제품 화면으로 이동합니다.</p>
)";
    out << AuthMessageHtml(message, failed);
    out << "      " << ProductUiFormRowHtml("계정명",
                                             R"(<input name="username" value="admin" readonly />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("로컬 설정 코드 (인증 저장소 옆 .setup-code 파일)",
                                             R"(<input name="setupCode" type="password" autocomplete="off" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("비밀번호",
                                             R"(<input name="password" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("비밀번호 확인",
                                             R"(<input name="confirm" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << PasswordPolicyHintHtml() << R"(
      <button class="primary" type="submit">관리자 비밀번호 설정</button>
    </form>
)";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string InviteSetupPageHtml(const std::string& token,
                                const std::string& message,
                                bool failed) {
    std::ostringstream out;
    AppendAuthShellStart(out, "초대 설정");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/invite/setup" data-testid="auth-invite-setup-form" data-access-route="invite-setup">
      <h1>초대 계정 설정</h1>
      <p>관리자가 발급한 초대 토큰으로 비밀번호를 설정합니다.</p>
)";
    out << AuthMessageHtml(PublicPasswordFeedback(message), failed);
    out << "      " << ProductUiFormRowHtml("초대 토큰",
                                             std::string(R"(<input type="password" name="token" value=")") +
                                                 HtmlEscape(token) +
                                                 R"(" autocomplete="off" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("비밀번호",
                                             R"(<input name="password" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("비밀번호 확인",
                                             R"(<input name="confirm" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << PasswordPolicyHintHtml() << R"(
      <button class="primary" type="submit">비밀번호 설정</button>
    </form>
    <div class="auth-links"><a rel="noreferrer" href="/login">로그인으로 돌아가기</a></div>
)";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string ClientAccessRequestPageHtml() {
    std::ostringstream out;
    AppendAuthShellStart(out, "시청 권한 요청", "auth-card-wide");
    out << R"(    <form id="request-form" class="auth-form auth-form-grid" data-testid="auth-access-request-form" data-access-route="request-access">
      <h1>시청 권한 요청</h1>
      <p>요청은 승인 대기 상태로 저장되며 관리자 승인 전에는 로그인이나 채널 접근이 허용되지 않습니다.</p>
      <div id="message" class="message auth-message" data-testid="auth-message" role="status" tabindex="-1" hidden></div>
      )" << ProductUiFormRowHtml("계정명", R"(<input name="username" autocomplete="username" required />)")
          << R"(
      )" << ProductUiFormRowHtml("표시 이름", R"(<input name="displayName" />)")
          << R"(
      )" << ProductUiFormRowHtml("연락처", R"(<input name="contact" autocomplete="email" />)")
          << R"(
      )" << ProductUiFormRowHtml("요청 채널 ID", R"(<input name="viewId" placeholder="선택 사항" />)")
          << R"(
      )" << ProductUiFormRowHtml("사유", R"(<textarea name="reason" required></textarea>)")
          << R"(
      <button type="submit">요청 제출</button>
    </form>
    <div class="auth-links"><a rel="noreferrer" href="/login">로그인으로 돌아가기</a></div>
)";
    AppendClientAccessRequestScript(out);
    AppendAuthShellEnd(out);
    return out.str();
}

std::string PasswordChangePageHtml(const ProductUiPrincipalView& principal,
                                   const std::string& message,
                                   bool failed) {
    std::ostringstream out;
    AppendAuthShellStart(out, "비밀번호 변경");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/password/change" data-testid="auth-password-change-form">
      <h1>비밀번호 변경</h1>
      <p><strong data-i18n-skip>)" << HtmlEscape(principal.display_name) << R"(</strong> 계정의 비밀번호를 새 정책에 맞게 변경합니다.</p>
)";
    out << AuthMessageHtml(PublicPasswordFeedback(message), failed);
    out << "      " << ProductUiFormRowHtml("현재 비밀번호",
                                             R"(<input name="currentPassword" type="password" autocomplete="current-password" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("새 비밀번호",
                                             R"(<input name="password" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << ProductUiFormRowHtml("새 비밀번호 확인",
                                             R"(<input name="confirm" type="password" autocomplete="new-password" required />)")
        << "\n";
    out << "      " << PasswordPolicyHintHtml() << R"(
      <button class="primary" type="submit">비밀번호 변경</button>
    </form>
)";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string AuthStatusPageHtml(const std::string& title,
                               const std::string& message,
                               const std::string& href,
                               const std::string& label) {
    std::ostringstream out;
    AppendAuthShellStart(out, title);
    out << "<h1>" << HtmlEscape(title) << "</h1>\n"
        << "<p>" << HtmlEscape(message) << "</p>\n"
        << R"(<a class="auth-return" rel="noreferrer" href=")" << HtmlEscape(href) << R"(">)"
        << HtmlEscape(label) << "</a>\n";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string AuthLandingPageHtml(const ProductUiPrincipalView& principal,
                                const std::string& title,
                                const std::string& body) {
    std::ostringstream out;
    out << R"(<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>)" << HtmlEscape(title) << R"(</title>
)" << ProductThemeBootScript() << ProductUiCss() << ProductSharedUiScript() << R"(
</head>
<body class="product-shell">
  <main class="product-page">
    <header class="app-header">
      <div class="app-header-top">
      <div>
        <h1>)" << HtmlEscape(title) << R"(</h1>
        <p>)" << HtmlEscape(body) << R"(</p>
      </div>
      <div class="header-utilities">
        )" << ProductThemeToggleButtonHtml() << ProductLanguageSelectHtml() << R"(
        <form method="post" action="/logout"><button class="button-secondary" type="submit">로그아웃</button></form>
      </div>
      </div>
    </header>
    <section class="panel">
      <strong>)" << HtmlEscape(principal.display_name) << R"(</strong>
      <div class="meta">
        )" << ProductUiStatusBadgeHtml("권한: " + principal.role)
            << ProductUiStatusBadgeHtml("인증: " + principal.auth_mode) << R"(
      </div>
      <p>)";
    for (std::size_t i = 0; i < principal.scopes.size(); ++i) {
        if (i != 0) {
            out << " · ";
        }
        out << HtmlEscape(principal.scopes[i]);
    }
    out << R"(</p>
    </section>
)";
    if (principal.can_access_ops_sources) {
        out << R"(    <section class="section-card"><a class="button button-primary" href="/ops/sources">채널 관리</a></section>
)";
    }
    AppendProductThemeScript(out);
    out << R"(
  </main>
</body>
</html>)";
    return out.str();
}

}  // namespace ingress
