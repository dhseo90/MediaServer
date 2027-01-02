// 파일 용도: 합성 계정의 상태 전이와 로그인 결과가 같은 저장본에 반영되는지 확인한다.
#include <atomic>
#include <functional>
#include <thread>
#include <condition_variable>
#include <future>
#include <iostream>
#include <mutex>
#include <vector>

static thread_local std::function<void()> on_snapshot;
static void AuthSnapshotRead() { if (on_snapshot) on_snapshot(); }
#define MEDIA_SERVER_AUTH_SNAPSHOT_TEST
#include "../../src/ingress/http_auth.cpp"

using namespace ingress;
using namespace ingress::auth;

int main() {
    using namespace std::chrono_literals;
    auto path = std::filesystem::temp_directory_path() / ("account-check-" + *GenerateSessionId(nullptr));
    std::filesystem::create_directory(path);
    WebRtcHttpRuntimeConfig cfg{};
    cfg.auth_users_file = (path / "accounts").string();
    cfg.auth_login_max_failures = 4;
    cfg.auth_login_lockout_seconds = 120;
    const auto password = *GenerateSessionId(nullptr);
    const auto hash = *GeneratePasswordHash(password, nullptr);
    const auto replacement = *GeneratePasswordHash(*GenerateSessionId(nullptr), nullptr);
    int failures = 0;
    const auto check = [&](bool valid, const char* name) {
        std::cout << name << (valid ? " PASS" : " FAIL") << std::endl;
        if (!valid) ++failures;
    };
    const auto save = [&](const AuthStore& store) {
        if (!SaveAuthStore(cfg.auth_users_file, store, nullptr)) throw std::runtime_error("fixture save");
    };
    const auto read = [&] { return LoadAuthStore(cfg.auth_users_file, nullptr).value(); };
    AuthStore initial;
    UserRecord account;
    account.role = "viewer";
    account.username = "fixture";
    account.password_hash = hash;
    initial.users.push_back(account);
    auto ordered = [&](const char* label, auto update, auto expect) {
        save(initial);
        std::promise<void> ready, updated;
        auto login = std::async(std::launch::async, [&] {
            on_snapshot = [&] { ready.set_value(); updated.get_future().wait(); };
            return AuthenticateUserPassword(cfg, account.username, password).ok;
        });
        if (ready.get_future().wait_for(10s) != std::future_status::ready) throw std::runtime_error("snapshot unavailable");
        auto store = read();
        update(store.users.front());
        save(store);
        updated.set_value();
        const bool ok = login.get();
        check(expect(ok, read().users.front()), label);
    };
    ordered("enabled state", [](auto& u) { u.enabled = false; },
            [](bool ok, const auto& u) { return !ok && !u.enabled; });
    ordered("credential change", [&](auto& u) { u.password_hash = replacement; u.must_change_password = true; },
            [&](bool ok, const auto& u) { return !ok && u.password_hash == replacement && u.must_change_password; });
    ordered("lock state", [](auto& u) { u.locked_until = IsoUtcAfterSeconds(120); },
            [](bool ok, const auto& u) { return !ok && !u.locked_until.empty(); });
    ordered("profile preserved", [](auto& u) { u.display_name = "Revised"; },
            [](bool ok, const auto& u) { return ok && u.display_name == "Revised" && !u.last_login_at.empty(); });
    for (int round = 0; round < 3; ++round) {
        save(initial);
        std::vector<std::future<bool>> pending;
        std::promise<void> go;
        auto start = go.get_future().share();
        std::atomic<int> ready{0};
        for (int i = 0; i < cfg.auth_login_max_failures; ++i) {
            pending.push_back(std::async(std::launch::async, [&] {
                on_snapshot = [&] { ++ready; start.wait(); };
                return AuthenticateUserPassword(cfg, account.username, "").ok;
            }));
        }
        const auto deadline = std::chrono::steady_clock::now() + 10s;
        while (ready < cfg.auth_login_max_failures && std::chrono::steady_clock::now() < deadline) std::this_thread::yield();
        go.set_value();
        bool rejected = true;
        for (auto& result : pending) if (result.get()) rejected = false;
        const auto user = read().users.front();
        check(rejected && user.failed_login_count == cfg.auth_login_max_failures &&
              IsoUtcInFuture(user.locked_until), "failure accounting");
    }
    std::filesystem::remove_all(path);
    return failures ? 1 : 0;
}
