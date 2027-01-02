// 파일 요약: HTTP auth principal, role, scope, account helper를 선언한다.
// 동작 요약: Bearer/query token과 account password hash를 Principal로 변환하고 guard helper가 role/scope를 판정한다.
#pragma once

#include <initializer_list>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

#include "ingress/webrtc_http_runtime_config.h"

namespace ingress::auth {

struct Principal {
    std::string username;
    std::string role;
    std::vector<std::string> scopes;
    std::string display_name;
    std::string auth_mode;
    bool is_authenticated{false};
    bool password_change_required{false};
};

struct AuthResult {
    bool ok{false};
    Principal principal;
    std::string error;
};

struct AuthUserResult {
    int status{500};
    std::string status_text{"Internal Server Error"};
    std::string body;
    std::string username;
};

struct UserRecord {
    std::string username;
    std::string display_name;
    std::string role;
    std::vector<std::string> scopes;
    std::string password_hash;
    std::vector<std::string> password_history;
    std::string token_hash;
    bool enabled{true};
    bool must_change_password{false};
    int failed_login_count{0};
    std::string locked_until;
    std::string last_failed_login_at;
    std::string created_at;
    std::string password_updated_at;
    std::string last_login_at;
    std::string last_login_ip;
    std::string disabled_at;
};

struct PasswordPolicyResult {
    bool ok{false};
    std::vector<std::string> errors;
    std::string message;
};

struct UserMutation {
    std::string username;
    std::string display_name;
    std::string role;
    std::string view_id;
    std::vector<std::string> scopes;
    std::string password;
    bool has_password{false};
    bool enabled{true};
    bool has_enabled{false};
    bool must_change_password{true};
    bool has_must_change_password{false};
};

struct BootstrapState {
    bool setup_required{false};
    bool users_file_exists{false};
    bool users_empty{true};
    bool admin_exists{false};
    bool admin_enabled{false};
    bool admin_has_password{false};
    bool password_change_required{false};
    std::string reason;
};

using HeaderMap = std::unordered_map<std::string, std::string>;
using QueryMap = std::unordered_map<std::string, std::string>;

const char* AuthModeName(HttpAuthMode mode);
std::vector<std::string> DefaultScopesForRole(const std::string& role);
Principal MakePrincipalForRole(const std::string& role,
                               const std::vector<std::string>& scopes,
                               const std::string& display_name,
                               HttpAuthMode auth_mode,
                               const std::string& username = "",
                               bool password_change_required = false);

AuthResult BuildPrincipalFromRequest(const WebRtcHttpRuntimeConfig& config,
                                     const HeaderMap& headers,
                                     const QueryMap& query);
AuthResult RefreshPrincipalFromUser(const WebRtcHttpRuntimeConfig& config,
                                    const Principal& principal);
AuthResult AuthenticateUserPassword(const WebRtcHttpRuntimeConfig& config,
                                    const std::string& username,
                                    const std::string& password,
                                    const std::string& remote_ip = "");

PasswordPolicyResult ValidatePasswordPolicy(const WebRtcHttpRuntimeConfig& config,
                                            const std::string& username,
                                            const std::string& password,
                                            const std::string& confirm,
                                            const UserRecord* existing_user);
bool ChangeUserPassword(const WebRtcHttpRuntimeConfig& config,
                        const std::string& username,
                        const std::string& current_password,
                        const std::string& new_password,
                        const std::string& confirm,
                        bool require_current_password,
                        std::string* error_message);
std::vector<std::string> ScopeTemplateForRole(const std::string& role,
                                              const std::string& view_id);
AuthUserResult ListAuthUsers(const WebRtcHttpRuntimeConfig& config);
AuthUserResult CreateAuthUser(const WebRtcHttpRuntimeConfig& config,
                              const UserMutation& mutation);
AuthUserResult UpdateAuthUser(const WebRtcHttpRuntimeConfig& config,
                              const std::string& username,
                              const UserMutation& mutation,
                              const std::optional<std::string>& expected_version = std::nullopt);
AuthUserResult ResetAuthUserPassword(const WebRtcHttpRuntimeConfig& config,
                                     const std::string& username,
                                     const std::string& password,
                                     const std::optional<std::string>& expected_version = std::nullopt);
AuthUserResult SetAuthUserEnabled(const WebRtcHttpRuntimeConfig& config,
                                  const std::string& username,
                                  bool enabled,
                                  const std::optional<std::string>& expected_version = std::nullopt);
AuthUserResult SetAuthUserEnabledFromJson(const WebRtcHttpRuntimeConfig& config,
                                          const std::string& username, bool enabled,
                                          const std::string& body);
AuthUserResult CreateAuthUserFromJson(const WebRtcHttpRuntimeConfig& config,
                                      const std::string& body);
AuthUserResult UpdateAuthUserFromJson(const WebRtcHttpRuntimeConfig& config,
                                      const std::string& username,
                                      const std::string& body);
AuthUserResult ResetAuthUserPasswordFromJson(const WebRtcHttpRuntimeConfig& config,
                                             const std::string& username,
                                             const std::string& body);
AuthUserResult CreateInviteFromJson(const WebRtcHttpRuntimeConfig& config,
                                    const std::string& body);
AuthUserResult ListInvites(const WebRtcHttpRuntimeConfig& config);
AuthUserResult CompleteInvitePasswordSetup(const WebRtcHttpRuntimeConfig& config,
                                           const std::string& token,
                                           const std::string& password,
                                           const std::string& confirm);
AuthUserResult ListAccessRequests(const WebRtcHttpRuntimeConfig& config);
AuthUserResult CreateAccessRequestFromJson(const WebRtcHttpRuntimeConfig& config,
                                           const std::string& body);
AuthUserResult ApproveAccessRequestFromJson(const WebRtcHttpRuntimeConfig& config,
                                            const std::string& request_id,
                                            const std::string& body);
AuthUserResult RejectAccessRequest(const WebRtcHttpRuntimeConfig& config,
                                   const std::string& request_id);

bool PasswordHashingAvailable();
const char* PasswordHashingScheme();
std::optional<std::string> GeneratePasswordHash(const std::string& password,
                                                std::string* error_message);
BootstrapState InspectBootstrapState(const WebRtcHttpRuntimeConfig& config);
bool PrepareBootstrapCode(const WebRtcHttpRuntimeConfig& config);
bool BootstrapCodeMatches(const WebRtcHttpRuntimeConfig& config, const std::string& supplied);
bool SaveBootstrapAdmin(const WebRtcHttpRuntimeConfig& config,
                        const std::string& code, const std::string& password,
                        std::string* error_message);
std::optional<std::string> GenerateSessionId(std::string* error_message);
std::optional<std::string> ExtractSessionCookie(const HeaderMap& headers,
                                                const std::string& cookie_name);

bool IsAdmin(const Principal& principal);
bool IsOperator(const Principal& principal);
bool IsViewer(const Principal& principal);
bool IsIntegrator(const Principal& principal);
bool RequireRole(const Principal& principal, const std::string& role);
bool RequireRole(const Principal& principal, std::initializer_list<std::string> roles);
bool RequireScope(const Principal& principal, const std::string& scope);

}  // namespace ingress::auth
