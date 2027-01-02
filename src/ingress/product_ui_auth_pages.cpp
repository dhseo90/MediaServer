// 파일 용도: /setup, /login, /invite/setup, /client/request-access 인증 route HTML을 렌더링한다.
#include "ingress/product_ui_auth_pages.h"
#include "product_ui_auth_internal.h"

#include <algorithm>
#include <cctype>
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
      display:grid; grid-template-columns:minmax(0,1fr) 460px; min-height:100svh;
      place-items:stretch; padding:0; margin:0; gap:0; color:var(--color-text);
      background:var(--color-surface); font-size:14px; line-height:1.5;
    }
    .auth-masthead {
      display:grid; place-items:center; background:#171819; color:#fafafa;
      border-right:1px solid var(--color-border);
    }
    .auth-wordmark { display:flex; align-items:center; gap:14px; font-size:clamp(26px,3vw,42px); font-weight:650; letter-spacing:-.04em; }
    .auth-wordmark .brand-mark { width:1.4em; height:1.4em; color:#171819; background:#fafafa; border-radius:25%; }
    body.auth-shell .auth-masthead .auth-theme-control {
      position:absolute; inset:16px 24px auto auto; display:flex; width:auto; gap:8px; align-items:center;
    }
    .auth-masthead .language-control { display:flex; margin:0; }
    .auth-masthead .language-control > span { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; }
    body.auth-shell .auth-theme-control > .language-control { width:108px; flex:none; }
    body.auth-shell .auth-theme-control select.language-select { width:100%; min-width:0; }
    body.auth-shell .auth-masthead :is(button,select) { min-height:38px; min-width:40px; margin:0; box-shadow:none; }
    body.auth-shell main.auth-responsive-card {
      width:100%; max-width:none; align-self:stretch; align-content:center; grid-template-columns:minmax(0,1fr);
      padding:76px 54px 48px; gap:16px; margin:0; background:var(--color-surface);
      border:0; border-radius:0; box-shadow:none; overflow-wrap:anywhere;
    }
    body.auth-shell .auth-card h1 { margin:0 0 6px; font-weight:650; font-size:24px; line-height:1.3; }
    .auth-card p { margin:0; }
    .auth-card .auth-form-grid { gap:15px; grid-template-columns:minmax(0,1fr); }
    .auth-form-grid .form-grid { display:grid; gap:6px; margin:0; font-weight:500; }
    .auth-card :is(input,textarea,button[type=submit]) { width:100%; margin:0; min-height:44px; box-shadow:none; border-radius:5px; }
    .auth-form-grid textarea { resize:vertical; min-height:72px; }
    body.auth-shell .auth-form-grid button[type=submit] {
      margin:4px 0 0; background:var(--color-text); color:var(--color-surface); border:0; font-weight:600;
    }
    .auth-card .auth-links a,.auth-card .auth-return { display:inline-flex; align-items:center; min-height:40px; text-decoration:underline; }
    .auth-card .auth-helper-panel,.auth-card .auth-message { margin:0; padding:0; border:0; background:none; box-shadow:none; font-size:13px; }
    .auth-card .auth-policy-hint ul { margin:0; padding-left:18px; display:grid; gap:4px; }
    .auth-card .auth-message[hidden] { display:none; }
    .auth-card .auth-message.error { color:var(--color-danger); }
    .auth-card small { font-size:13px; font-weight:400; }
    body.auth-shell :focus-visible { outline:2px solid var(--color-input-focus); outline-offset:2px; }
    @media(max-width:760px) {
      body.auth-shell[data-auth-shell] { grid-template-columns:minmax(0,1fr); grid-template-rows:auto 1fr; }
      body.auth-shell .auth-masthead { background:inherit; border:0; color:inherit; justify-items:end; padding:12px 20px; }
      body.auth-shell .auth-masthead .auth-theme-control { position:static; }
      .auth-wordmark { display:none; }
      body.auth-shell main.auth-responsive-card { justify-self:center; max-width:440px; padding:24px 22px 64px; }
    }
  </style>
</head>
<body class="auth-shell auth-responsive-shell" data-auth-shell="responsive-form">
  <header class="auth-masthead">
    <div class="auth-wordmark">)AUTH" << ProductBrandMarkSvg() << R"(<span>Media Server</span></div>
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
    std::string display = message;
    for (const auto& [term, label] : {std::pair{"strict 정책은", "비밀번호는"},
                                     std::pair{"최초 setup username은", "첫 관리자 계정명은"},
                                     std::pair{"username을", "계정명을"}}) {
        const auto at = display.find(term);
        if (at != std::string::npos) display.replace(at, std::string_view(term).size(), label);
    }
    out << '>' << HtmlEscape(display) << "</div>\n";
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

// 서버가 사용하는 모드와 최소 바이트 수를 읽기만 한다. 입력의 최종 검증은 서버에 둔다.
static std::string PasswordPolicyHintHtml(const AuthFormHints& hints) {
    std::string policy = hints.mode;
    for (char& c : policy) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    std::ostringstream out;
    out << R"(<div class="auth-helper-panel auth-policy-hint" data-testid="auth-password-policy"><ul>)";
    const auto line = [&](const char* label, int minimum) {
        out << "<li><span>" << label << "</span> " << std::max(minimum, hints.minimum)
            << "<span>바이트 이상</span></li>";
    };
    if (policy == "custom") {
        line("최소 길이", 8);
    } else {
        out << "<li>영문 대문자·소문자·숫자·특수문자를 조합하세요.</li>";
        line("3종류 이상을 섞으면", policy == "strict" ? 12 : 8);
        if (policy != "strict") line("2종류를 섞으면", 10);
    }
    out << "<li>계정명, 반복 문자, 연속 숫자, 키보드 배열과 흔한 비밀번호는 피하세요.</li>";
    if (hints.history) out << "<li>이전 비밀번호를 다시 쓸 수 없습니다.</li>";
    out << "</ul></div>";
    return out.str();
}

std::string SetupPageHtml(const std::string& message, bool failed) {
    return SetupPageHtml(message, failed, AuthFormHints{});
}

std::string SetupPageHtml(const std::string& message, bool failed, const AuthFormHints& hints) {
    std::ostringstream out;
    AppendAuthShellStart(out, "MediaServer Setup");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/setup" data-testid="auth-setup-form">
      <h1>관리자 설정</h1>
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
    out << "      " << PasswordPolicyHintHtml(hints) << R"(
      <button class="primary" type="submit">관리자 비밀번호 설정</button>
    </form>
)";
    AppendAuthShellEnd(out);
    return out.str();
}

std::string InviteSetupPageHtml(const std::string& token,
                                const std::string& message,
                                bool failed) {
    return InviteSetupPageHtml(token, message, failed, AuthFormHints{});
}

std::string InviteSetupPageHtml(const std::string& token,
                                const std::string& message,
                                bool failed, const AuthFormHints& hints) {
    std::ostringstream out;
    AppendAuthShellStart(out, "초대 설정");
    out << R"(    <form class="auth-form auth-form-grid" method="post" action="/invite/setup" data-testid="auth-invite-setup-form" data-access-route="invite-setup">
      <h1>초대 계정 설정</h1>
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
    out << "      " << PasswordPolicyHintHtml(hints) << R"(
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
      )" << ProductUiFormRowHtml("요청 채널 ID", R"(<input name="viewId" aria-describedby="channel-help" placeholder="선택 사항" /><small id="channel-help">모르면 비워 두세요.</small>)")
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
    return PasswordChangePageHtml(principal, message, failed, AuthFormHints{});
}

std::string PasswordChangePageHtml(const ProductUiPrincipalView& principal,
                                   const std::string& message,
                                   bool failed, const AuthFormHints& hints) {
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
    out << "      " << PasswordPolicyHintHtml(hints) << R"(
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
