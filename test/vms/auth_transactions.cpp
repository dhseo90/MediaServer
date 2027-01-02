// 파일 요약: 임시 계정 저장소의 갱신 보존과 인증 상태 전이를 검사한다.
#include "../../src/ingress/http_auth.cpp"

#include <csignal>
#include <cstdlib>
#include <functional>
#include <future>
#include <iostream>
#include <stdexcept>
#include <sys/resource.h>
#include <sys/wait.h>

namespace {
using namespace ingress;
using namespace ingress::auth;
namespace fs = std::filesystem;

void Require(bool condition, const char* label) {
    if (!condition) throw std::runtime_error(label);
}

std::string NewPassword() {
    constexpr const char* groups[]{"ABCDEFGHJKMNPQRTUVWXYZ", "abcdefghjkmnprstuvwxyz",
                                   "23456789", "!%()+,.-_"};
    std::string password;
    for (int i = 0; i < 32; ++i) {
        const char* group = groups[i % 4];
        password += group[randombytes_uniform(static_cast<uint32_t>(std::strlen(group)))];
    }
    return password;
}

void MakeAccounts(const WebRtcHttpRuntimeConfig& config, const std::string& password) {
    std::ofstream(config.auth_users_file) << R"({"users":[],"invites":[],"accessRequests":[]})";
    for (const char* name : {"reader-left", "reader-right", "supervisor"}) {
        UserMutation user;
        user.username = name;
        user.role = user.username == "supervisor" ? "admin" : "viewer";
        user.password = user.username == "reader-left" ? password : NewPassword();
        user.has_password = true;
        Require(CreateAuthUser(config, user).status == 201, "create fixture accounts");
    }
}

UserRecord ReadUser(const WebRtcHttpRuntimeConfig& config, const std::string& name) {
    const auto users = LoadUsers(config.auth_users_file, nullptr);
    Require(users.has_value(), "read saved accounts");
    for (const auto& user : *users) {
        if (user.username == name) return user;
    }
    throw std::runtime_error("find saved account");
}

void ProfileEdits(const WebRtcHttpRuntimeConfig& config, bool separate_process) {
    unsigned lost = 0;
    for (unsigned run = 0; run < 8; ++run) {
        const std::string display = "updated-" + std::to_string(run);
        const auto edit = [&](const char* name) {
            UserMutation update;
            update.display_name = display;
            return UpdateAuthUser(config, name, update).status == 200;
        };
        bool left_ok, right_ok;
        if (separate_process) {
            int start[2];
            Require(pipe(start) == 0, "create process gate");
            const pid_t child = fork();
            Require(child >= 0, "start child");
            if (child == 0) {
                close(start[1]);
                char gate;
                _exit(read(start[0], &gate, 1) == 1 && edit("reader-left") ? 0 : 1);
            }
            close(start[0]);
            const auto released = write(start[1], "x", 1);
            close(start[1]);
            right_ok = edit("reader-right");
            int status;
            Require(waitpid(child, &status, 0) == child && released == 1, "finish child");
            left_ok = WIFEXITED(status) && WEXITSTATUS(status) == 0;
        } else {
            std::promise<void> release;
            auto start = release.get_future();
            auto left = std::async(std::launch::async, [&] {
                start.wait();
                return edit("reader-left");
            });
            release.set_value();
            right_ok = edit("reader-right");
            left_ok = left.get();
        }
        const auto left = ReadUser(config, "reader-left");
        const auto right = ReadUser(config, "reader-right");
        if (!left_ok || !right_ok || left.display_name != display || right.display_name != display) ++lost;
    }
    std::cout << "profile_rounds=8 mismatches=" << lost << '\n';
    Require(lost == 0, "both saved display names must be retained");
}

// 같은 API가 순차 요청과 여러 작업자의 일반 요청에서 같은 결과를 내야 한다.
std::pair<int, int> TwoDecisions(bool concurrent, std::function<int()> first,
                                 std::function<int()> second) {
    if (!concurrent) {
        const int left = first();
        return {left, second()};
    }
    auto left = std::async(std::launch::async, first);
    const int right = second();
    return {left.get(), right};
}

std::string ResponseField(const AuthUserResult& response, const char* key) {
    const auto value = ParseStringField(response.body, key);
    Require(value && !value->empty(), "response field");
    return *value;
}

void OneTimeInvite(const WebRtcHttpRuntimeConfig& config, bool concurrent) {
    const std::string name = concurrent ? "joining-team" : "joining-alone";
    const auto invite = CreateInviteFromJson(config, "{\"username\":\"" + name + "\",\"viewId\":\"7\"}");
    Require(invite.status == 201, "issue invite");
    const auto token = ResponseField(invite, "token");
    const std::string password = NewPassword();
    const auto complete = [&] { return CompleteInvitePasswordSetup(config, token, password, password).status; };
    const auto [left, right] = TwoDecisions(concurrent, complete, complete);
    Require(std::min(left, right) == 200 && std::max(left, right) == 401, "one accepted invitation");
    const auto store = LoadAuthStore(config.auth_users_file, nullptr);
    Require(store.has_value(), "read invite decision");
    Require(std::count_if(store->users.begin(), store->users.end(), [&](const auto& u) {
        return u.username == name && u.enabled && u.role == "viewer";
    }) == 1, "one enabled viewer");
    Require(std::count_if(store->invites.begin(), store->invites.end(), [&](const auto& i) {
        return i.username == name && i.used && !i.used_at.empty() && i.token_hash.empty();
    }) == 1, "one used invitation");
}

void AccessDecision(const WebRtcHttpRuntimeConfig& config, bool concurrent) {
    const std::string name = concurrent ? "request-team" : "request-alone";
    const auto request = CreateAccessRequestFromJson(config, "{\"username\":\"" + name +
            "\",\"viewId\":\"7\",\"reason\":\"training\"}");
    Require(request.status == 201, "create pending request");
    const auto id = ResponseField(request, "requestId");
    const auto [approve, reject] = TwoDecisions(concurrent,
        [&] { return ApproveAccessRequestFromJson(config, id, "{}").status; },
        [&] { return RejectAccessRequest(config, id).status; });
    Require((approve == 200 && reject == 409) || (reject == 200 && approve == 409),
            "one completed access decision");
    const auto store = LoadAuthStore(config.auth_users_file, nullptr);
    Require(store.has_value(), "read access decision");
    const auto row = std::find_if(store->access_requests.begin(), store->access_requests.end(),
                                  [&](const auto& r) { return r.request_id == id; });
    Require(row != store->access_requests.end() && !row->decided_at.empty() &&
            row->status == (approve == 200 ? "approved" : "rejected"), "saved decision matches response");
    Require(std::count_if(store->invites.begin(), store->invites.end(), [&](const auto& i) {
        return i.username == name && i.invite_id == row->invite_id;
    }) == (approve == 200 ? 1 : 0), "invite matches access decision");
    Require(std::none_of(store->users.begin(), store->users.end(), [&](const auto& u) {
        return u.username == name;
    }), "request decision alone does not provision an account");
}

void RetainAdmin(const WebRtcHttpRuntimeConfig& config, bool concurrent) {
    const std::string extra_name = concurrent ? "admin-team" : "admin-alone";
    UserMutation extra;
    extra.username = extra_name;
    extra.role = "admin";
    extra.password = NewPassword();
    extra.has_password = true;
    Require(CreateAuthUser(config, extra).status == 201, "second administrator");
    const auto [left, right] = TwoDecisions(concurrent,
        [&] { return SetAuthUserEnabled(config, extra_name, false).status; },
        [&] { return SetAuthUserEnabled(config, "supervisor", false).status; });
    Require(std::min(left, right) == 200 && std::max(left, right) == 409, "preserve active administrator");
    Require(ReadUser(config, extra_name).enabled == (left == 409) &&
            ReadUser(config, "supervisor").enabled == (right == 409), "saved administrator state");
}

void BusyStore(const WebRtcHttpRuntimeConfig& config) {
    const auto before = ReadUser(config, "reader-left").display_name;
    const auto dir = fs::path(config.auth_users_file).parent_path();
    const int fd = open(dir.c_str(), O_RDONLY);
    Require(fd >= 0 && flock(fd, LOCK_EX | LOCK_NB) == 0, "hold scratch directory");
    auto pending = std::async(std::launch::async, [&] {
        UserMutation update;
        update.display_name = "busy-directory";
        return UpdateAuthUser(config, "reader-left", update).status;
    });
    const auto finished = pending.wait_for(std::chrono::seconds(5));
    const int unlock_result = flock(fd, LOCK_UN);
    const int close_result = close(fd);
    const auto status = pending.get();
    Require(unlock_result == 0 && close_result == 0, "release scratch directory");
    Require(finished == std::future_status::ready && status >= 400 &&
            ReadUser(config, "reader-left").display_name == before, "bounded lock error preserves record");
}

void FailedWrite(const WebRtcHttpRuntimeConfig& config) {
    const auto before = ReadUser(config, "reader-left").display_name;
    const pid_t child = fork();
    Require(child >= 0, "start write error fixture");
    if (child == 0) {
        struct rlimit limit{1, 1};
        if (signal(SIGXFSZ, SIG_IGN) == SIG_ERR || setrlimit(RLIMIT_FSIZE, &limit) != 0) _exit(2);
        UserMutation update;
        update.display_name = "incomplete-write";
        _exit(UpdateAuthUser(config, "reader-left", update).status >= 400 ? 0 : 1);
    }
    int status;
    Require(waitpid(child, &status, 0) == child && WIFEXITED(status) &&
            WEXITSTATUS(status) == 0, "write error propagates");
    Require(ReadUser(config, "reader-left").display_name == before, "failed write preserves record");
}

void LoginTiming(const WebRtcHttpRuntimeConfig& config, const std::string& password) {
    const auto start = std::chrono::steady_clock::now();
    for (int i = 0; i < 5; ++i) {
        Require(AuthenticateUserPassword(config, "reader-left", password, "127.0.0.1").ok, "login");
    }
    const auto elapsed = std::chrono::steady_clock::now() - start;
    std::cout << "successful_logins=5 total_us="
              << std::chrono::duration_cast<std::chrono::microseconds>(elapsed).count() << '\n';
    const auto saved = ReadUser(config, "reader-left");
    Require(!saved.last_login_at.empty() && saved.last_login_ip == "127.0.0.1", "login metadata");
}
}  // namespace

int main(int argc, char** argv) {
    try {
        Require(argc == 2 && fs::is_empty(argv[1]), "supply empty scratch directory");
        Require(PasswordHashingAvailable(), "required hashing library");
        WebRtcHttpRuntimeConfig config;
        config.auth_users_file = (fs::path(argv[1]) / "accounts.json").string();
        const std::string password = NewPassword();
        MakeAccounts(config, password);
        unsigned failures = 0;
        const auto check = [&](const char* label, std::function<void()> test) {
            try {
                test();
                std::cout << "PASS " << label << '\n';
            } catch (const std::exception& error) {
                std::cout << "FAIL " << label << " (" << error.what() << ")\n";
                ++failures;
            }
        };
        check("existing account response", [&] {
            UserMutation duplicate;
            duplicate.username = "reader-left";
            duplicate.password = "x";
            duplicate.has_password = true;
            Require(CreateAuthUser(config, duplicate).status == 409, "creation conflict");
        });
        check("login timing", [&] { LoginTiming(config, password); });
        check("separate process display edits", [&] { ProfileEdits(config, true); });
        check("thread display edits", [&] { ProfileEdits(config, false); });
        check("bounded lock error", [&] { BusyStore(config); });
        check("failed store write", [&] { FailedWrite(config); });
        check("one-time invitation", [&] { OneTimeInvite(config, false); });
        check("access request decision", [&] { AccessDecision(config, false); });
        check("active administrator", [&] { RetainAdmin(config, false); });
        {
            check("team invitation", [&] { OneTimeInvite(config, true); });
            check("team access decision", [&] { AccessDecision(config, true); });
            check("team administrator updates", [&] { RetainAdmin(config, true); });
        }
        // 초대 완료와 가입 요청은 로그인 전에도 부를 수 있어 저장 파일 위치를 알려주면 안 된다.
        check("account file location hidden", [&] {
            const auto hidden = [&](const AuthUserResult& result, int status) {
                Require(result.status == status, "account file failure status");
                Require(result.body.find(argv[1]) == std::string::npos &&
                            result.body.find("accounts.json") == std::string::npos,
                        "account file location returned");
            };
            const auto both = [&](int invite_status) {
                hidden(CompleteInvitePasswordSetup(config, "any-token", password, password), invite_status);
                hidden(CreateAccessRequestFromJson(config,
                           "{\"username\":\"late-reader\",\"displayName\":\"Late\","
                           "\"contact\":\"late@example.test\",\"reason\":\"view\"}"), 500);
            };
            for (const std::string field : {"users", "invites", "accessRequests"}) {
                std::ofstream(config.auth_users_file, std::ios::trunc) << "{\"" << field << "\":[{}]}";
                both(404);
            }
            fs::remove(config.auth_users_file);
            hidden(CompleteInvitePasswordSetup(config, "any-token", password, password), 404);
        });
        return failures == 0 ? 0 : 1;
    } catch (const std::exception& error) {
        std::cerr << "fixture error (" << error.what() << ")\n";
        return 2;
    }
}
