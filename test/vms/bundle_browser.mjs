// 파일 용도: 소유한 제품·브라우저에서 역할별 번들·키보드 동작을 관측하고 종료 후 L2 영수증을 확정한다.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {currentRegistry, withFocusedReturn, digest, expectationsForArea, operatorActions, operatorPlan} from '../../scripts/internal/current_feature_registry.mjs';
import {readValidationScope, resolveValidationScope} from '../../scripts/internal/validation_scope_lib.mjs';
import {registerDirectory, ownsDirectory} from '../../scripts/internal/official_run_binding.mjs';
import {bindChromeCleanup} from '../../scripts/internal/official_test_browser.mjs';
import {ownedUiChromeArgs, startSelfContainedUiEnvironment, stopSelfContainedUiEnvironment, secretStrippedProcessEnv, resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {resolvePlaywrightModule} from '../../scripts/internal/v390_ui_native_adapter.mjs';

import {focusedBuild} from './focused_sdk.mjs';
import {sdkChildCommand, sdkChildEnvironment} from '../../scripts/internal/official_sdk_child.mjs';
import {observationPlan, supplementalPlan, checkSupplementRows, observeContext} from './ui_observation.mjs';
import {verifyProductShutdown,verifyEventDrain} from './product_shutdown.mjs';

const runner = 'test/vms/bundle_browser.mjs';
const root = fs.realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
const id = 'VMS-BUNDLE';
const area = 'actual-ui';
const mode = 'actual-product';
const read = file => JSON.parse(fs.readFileSync(file));
const hash = file => digest(fs.readFileSync(file));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', {flag:'wx', mode:0o600});

function candidate(commit) {
  assert.match(commit, /^[0-9a-f]{40}$/);
  const git = (...args) => execFileSync('git', args, {cwd:root, encoding:'utf8',
    env:{PATH:process.env.PATH, GIT_NO_REPLACE_OBJECTS:'1', GIT_CONFIG_GLOBAL:'/dev/null', GIT_CONFIG_NOSYSTEM:'1'}}).trim();
  assert.equal(git('rev-parse', 'HEAD'), commit, 'checkout candidate differs');
  assert.equal(git('status', '--porcelain', '--untracked-files=all'), '', 'candidate has local changes');
  return {commit, tree:git('rev-parse', 'HEAD^{tree}')};
}

function nativeBuild(binary) {
  const cache = path.join(path.dirname(binary), 'CMakeCache.txt');
  const settings = fs.readFileSync(cache, 'utf8');
  const setting = key => settings.split('\n').find(line => line.startsWith(key + ':'))?.split('=').slice(1).join('=');
  assert.equal(fs.realpathSync(setting('CMAKE_HOME_DIRECTORY')), root);
  const binding = fs.readFileSync(binary + '.native-sdk', 'utf8').trimEnd().split('\n');
  assert.equal(binding.length, 3);
  const [prefix, binaryHash, sdk] = binding;
  assert.equal(fs.realpathSync(setting('MEDIA_SERVER_NATIVE_MEMORY_PREFIX')), prefix);
  assert.equal(fs.realpathSync(setting('MEDIA_SERVER_ONNXRUNTIME_ROOT')), prefix);
  assert.equal(hash(binary), binaryHash, 'binary differs from its SDK binding');
  assert.match(sdk, /^[a-f0-9]{64}$/);
  fs.accessSync(binary, fs.constants.X_OK);
  return {prefix, binary:binaryHash, sdk, cmakeCacheSha256:hash(cache), bindingSha256:hash(binary + '.native-sdk')};
}

const buildReceipt = 'candidate-build.json';

// 이전 cache에서는 도구·SDK·제품 프로필 설정만 읽는다. 소스·오브젝트 경로와 빌드 명령은 여기서 정한다.
function cacheSettings(cache) {
  const settings = new Map();
  for (const line of fs.readFileSync(cache, 'utf8').split('\n')) {
    const match = /^([^/#:=][^:=]*):[A-Z]+=(.*)$/.exec(line);
    if (match) settings.set(match[1], match[2]);
  }
  return settings;
}

function configureOptions(settings) {
  const generator = settings.get('CMAKE_GENERATOR');
  assert(['Unix Makefiles', 'Ninja'].includes(generator), 'unsupported candidate generator');
  const options = ['-G', generator, '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON'];
  for (const key of ['CMAKE_CXX_COMPILER','CMAKE_OSX_SYSROOT','PKG_CONFIG_EXECUTABLE',
    'MEDIA_SERVER_NATIVE_MEMORY_PREFIX','MEDIA_SERVER_ONNXRUNTIME_ROOT','MEDIA_SERVER_SENTENCEPIECE_ROOT']) {
    const value = settings.get(key);
    if (!value && ['CMAKE_OSX_SYSROOT','MEDIA_SERVER_SENTENCEPIECE_ROOT'].includes(key)) continue;
    assert(value && path.isAbsolute(value) && !/[;\r\n]/.test(value) && fs.existsSync(value), key);
    options.push('-D' + key + '=' + value);
  }
  for (const [key, allowed] of Object.entries({
    CMAKE_CXX_FLAGS:/^(?:-O[0123sg])?$/, CMAKE_OSX_DEPLOYMENT_TARGET:/^\d+(?:\.\d+){0,2}$/,
    CMAKE_OSX_ARCHITECTURES:/^(arm64|x86_64)$/, CMAKE_BUILD_TYPE:/^(Debug|Release|RelWithDebInfo|MinSizeRel)$/,
    MEDIA_SERVER_USE_GSTREAMER:/^(ON|1)$/, MEDIA_SERVER_USE_ONNXRUNTIME:/^(ON|1)$/,
    MEDIA_SERVER_USE_SIGLIP2:/^(ON|1)$/, MEDIA_SERVER_REQUIRE_FULL_PROFILE:/^(ON|1)$/,
    MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE:/^(OFF|0)$/,
  })) {
    const value = settings.get(key);
    if (!value && key.startsWith('CMAKE_')) continue;
    assert(value && allowed.test(value), 'unsupported build setting ' + key);
    options.push('-D' + key + '=' + value);
  }
  return options;
}

export function verifyConfiguredDependencies(official, focused) {
  const packages = settings => [...settings]
    .filter(([key]) => key.startsWith('pkgcfg_lib_'))
    .sort(([a], [b]) => a.localeCompare(b));
  assert(official.has('pkgcfg_lib_SQLITE3_sqlite3'), 'official SQLite selection is missing');
  assert.deepEqual(packages(focused), packages(official), 'focused package link inputs differ from the official cache');
}

export function focusedBuildEnvironment(parent, official, directory) {
  const inherited = ['HOME','PATH','USER','LANG','LC_ALL','TMPDIR'];
  const env = Object.fromEntries(inherited.filter(key => parent[key]).map(key => [key, parent[key]]));
  return {...env, ...sdkChildEnvironment({...env,...official}, {inheritPackagePath:false}),
    CLANG_MODULE_CACHE_PATH:path.join(directory, 'modules')};
}

function buildCandidate(commit, destination, oldCache, jobs = '1') {
  const source = candidate(commit);
  assert.match(jobs, /^[1-6]$/);
  const officialDir = path.dirname(oldCache);
  const inputsPath = path.join(officialDir, 'official-build-inputs.json');
  const official = read(inputsPath);
  const configured = read(path.join(officialDir, 'official-build-configured.json'));
  assert.equal(configured.inputsSha256, hash(inputsPath), 'official input receipt differs');
  assert.equal(configured.graph['CMakeCache.txt'].sha256, hash(oldCache), 'official CMake cache differs');
  const settings = cacheSettings(oldCache);
  const options = configureOptions(settings);
  const directory = path.join(fs.realpathSync(path.dirname(path.resolve(destination))), path.basename(path.resolve(destination)));
  const env = focusedBuildEnvironment(process.env, official.environment, directory);
  assert.equal(env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX, official.prefix);
  assert.equal(settings.get('MEDIA_SERVER_NATIVE_MEMORY_PREFIX'), official.prefix);
  assert.equal(fs.realpathSync(env.SDKROOT), fs.realpathSync(settings.get('CMAKE_OSX_SYSROOT')));
  fs.mkdirSync(directory, {mode:0o700});
  const owner = registerDirectory(directory);
  const binary = path.join(directory, 'media_server');
  const stages = [];
  for (const [name, args] of [
    ['configure', ['-S', root, '-B', directory, ...options]],
    ['build', ['--build', directory, '--target', 'media_server', '--parallel', jobs]],
  ]) {
    assert(ownsDirectory(owner), 'candidate build directory changed');
    assert(!fs.lstatSync(binary, {throwIfNoEntry:false}), 'candidate binary already existed before build');
    const log = path.join(directory, name + '.log');
    const fd = fs.openSync(log, 'wx', 0o600);
    try { execFileSync('cmake', args, {cwd:root, env, stdio:['ignore',fd,fd]}); }
    catch (error) {
      console.error('Candidate ' + name + ' failed', error.status, log);
      throw error;
    } finally { fs.closeSync(fd); }
    assert.deepEqual(candidate(commit), source, 'candidate changed during ' + name);
    if (name === 'configure') verifyConfiguredDependencies(settings, cacheSettings(path.join(directory, 'CMakeCache.txt')));
    stages.push({name, args, exit:0, logSha256:hash(log)});
  }
  assert(ownsDirectory(owner), 'candidate build directory changed');
  const receipt = {schema:'media-server.vms-bundle-candidate-build.v1', source, sourceRoot:root,
    directory, directoryDevice:owner.dev, directoryInode:owner.ino, stages, native:nativeBuild(binary)};
  write(path.join(directory, buildReceipt), receipt);
  console.log('Candidate binary', binary, receipt.native.binary);
}

// 다른 후보의 build·복사한 경로·재링크된 실행 파일로는 브라우저를 시작할 수 없다.
export function verifiedBuild(binary, source, plan) {
  const directory = path.dirname(binary);
  assert.equal(path.basename(binary), 'media_server');
  assert.equal(fs.realpathSync(binary), binary);
  const owner = registerDirectory(directory);
  const file = path.join(directory, buildReceipt);
  const data = fs.readFileSync(file);
  // 격리 경로와 실제 산출물을 승인 시점에 동결한 영수증에 대조한다.
  if(plan)assert.equal(digest(data),plan.tools["native/candidate-build.json"],"unapproved focused build receipt");
  const record = JSON.parse(data);
  assert.equal(record.schema, 'media-server.vms-bundle-candidate-build.v1');
  const focused = process.env.MEDIA_SERVER_FOCUSED_SDK_RECEIPT;
  const shared = focused && focusedBuild(root,source,record,digest(data));
  if (!shared) assert.deepEqual(record.source, source, 'build belongs to a different candidate');
  assert.equal(record.sourceRoot, root);
  assert.equal(record.directory, directory);
  assert.equal(record.directoryDevice, owner.dev);
  assert.equal(record.directoryInode, owner.ino);
  assert.deepEqual(record.stages.map(s => s.name), ['configure','build']);
  for (const stage of record.stages) {
    assert.equal(stage.exit, 0);
    assert.equal(stage.logSha256, hash(path.join(directory, stage.name + '.log')));
  }
  const native = nativeBuild(binary);
  assert.deepEqual(record.native, native, 'candidate binary, SDK or build settings changed');
  return {...native, candidateBuildSha256:digest(data), ...(shared
    ? {preparedCache:shared,buildSource:record.source,transition:process.env.MEDIA_SERVER_FOCUSED_SDK_SHA256} : {})};
}

function roleAssets(surface) {
  const directory = path.join(root, 'frontend/dist', surface);
  const manifest = read(path.join(directory, '.vite/manifest.json'));
  const [entry] = Object.values(manifest);
  assert.equal(Object.keys(manifest).length, 1);
  assert(entry.isEntry && entry.src === 'src/' + surface + '.tsx' && entry.css.length);
  const prefix = '/' + surface + '/assets/vms/';
  const names = [entry.file, ...entry.css];
  const assets = names.map((name, index) => {
    assert.match(name, /^assets\/[\w-]+-[\w-]+\.(?:css|js)$/);
    assert(name.endsWith(index ? '.css' : '.js'));
    return {url:prefix + path.basename(name), file:path.join(directory, name), mime:index ? 'text/css' : 'text/javascript',
      tag:index ? 'link[rel="stylesheet"]' : 'script[type="module"]', attr:index ? 'href' : 'src'};
  });
  return [...assets, {url:prefix + 'THIRD_PARTY_NOTICES.txt', file:path.join(root, 'frontend/THIRD_PARTY_NOTICES.txt'),
    mime:'text/plain', tag:'link[rel="license"]', attr:'href'}];
}

function assetHeaders(headers) {
  const cache = headers['cache-control']?.toLowerCase().split(',').map(v => v.trim()).sort();
  assert.deepEqual(cache, ['no-store', 'private'], 'asset cache policy');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  return headers['cache-control'];
}

async function http(context, base, url, status, options = {}) {
  const target = new URL(url, base);
  assert.equal(target.origin, base);
  const response = await context.request.fetch(target.href, {maxRedirects:0, ...options});
  assert.equal(response.url(), target.href);
  assert.equal(response.status(), status, (options.method || 'GET') + ' ' + url);
  assetHeaders(response.headers());
  return response;
}

// HTTP 클라이언트가 HEAD 본문을 버리기 전에 직접 소유한 loopback 소켓에서 마지막 바이트까지 센다.
async function readHead(context, base, url) {
  const target = new URL(url, base);
  assert.equal(target.origin, base);
  assert.equal(target.hostname, '127.0.0.1');
  const cookies = (await context.cookies(target.href)).map(c => c.name + '=' + c.value).join('; ');
  assert(cookies && !/[\r\n]/.test(cookies), 'role cookie unavailable');
  const socket = net.createConnection({host:target.hostname, port:Number(target.port)});
  socket.setTimeout(10000, () => socket.destroy(Error('HEAD connection timed out')));
  const chunks = [];
  let received = 0;
  try {
    socket.write(['HEAD ' + target.pathname + ' HTTP/1.1', 'Host: ' + target.host, 'Connection: close',
      'Cookie: ' + cookies, '', ''].join('\r\n'));
    for await (const chunk of socket) {
      received += chunk.length;
      assert(received <= 1024 * 1024, 'oversized HEAD response');
      chunks.push(chunk);
    }
  } finally { socket.destroy(); }
  const wire = Buffer.concat(chunks);
  const end = wire.indexOf('\r\n\r\n');
  assert(end > 0, 'incomplete HEAD headers');
  const [status, ...lines] = wire.subarray(0, end).toString('latin1').split('\r\n');
  const statusLine = /^HTTP\/1\.[01] (\d{3}) /.exec(status);
  assert(statusLine, 'invalid HEAD status');
  const headers = Object.fromEntries(lines.map(line => {
    const separator = line.indexOf(':');
    assert(separator > 0);
    return [line.slice(0, separator).toLowerCase(), line.slice(separator + 1).trim()];
  }));
  return {status:Number(statusLine[1]), headers, bodyBytes:received - end - 4};
}

// 소유한 throwaway 서버에서 변경 의무가 있는 계정을 생성하고 실제 로그인 세션으로 같은 포털·자산을 판독한다.
async function passwordChangeBoundary(browser, runtime, role, route, assets) {
  const base = runtime.httpBase;
  const admin = await browser.newContext({storageState:read(runtime.roleStateMapPath).roles.admin});
  const username = 'bundle_change_' + role;
  const password = resolveAcceptanceRoleSecrets()[role];
  try {
    const user = {username, role, displayName:username, password, enabled:true, mustChangePassword:true};
    if (role === 'viewer') user.viewId = runtime.auth.defaultViewId;
    const created = await admin.request.post(base + '/ops/api/users', {data:user, maxRedirects:0});
    assert.equal(created.status(), 201, 'throwaway account creation for ' + role);
    const record = (await created.json()).user;
    assert(record?.username === username && record.role === role && record.mustChangePassword === true);
  } finally { await admin.close(); }

  const restricted = await browser.newContext();
  try {
    const login = await restricted.request.post(base + '/login', {form:{username,password}, maxRedirects:0});
    assert.equal(login.status(), 302);
    assert.equal(login.headers().location, '/password/change');
    const whoami = await restricted.request.get(base + '/auth/whoami', {maxRedirects:0});
    assert.equal(whoami.status(), 200);
    const principal = await whoami.json();
    assert(principal.authenticated && principal.username === username && principal.role === role && principal.passwordChangeRequired === true);

    const responses = [];
    for (const url of [route, ...assets.map(asset => asset.url)]) {
      const get = await restricted.request.get(base + url, {maxRedirects:0});
      assert.equal(get.status(), 302, 'password change GET ' + url);
      assert.equal(get.headers().location, '/password/change');
      const head = await readHead(restricted, base, url);
      assert.equal(head.status, 302, 'password change HEAD ' + url);
      assert.equal(head.headers.location, '/password/change');
      assert.equal(head.bodyBytes, 0);
      const post = await restricted.request.post(base + url, {maxRedirects:0});
      assert.equal(post.status(), 403, 'password change POST ' + url);
      const {error} = await post.json();
      assert.equal(error, 'password change is required');
      responses.push({url, role:principal.role, passwordChangeRequired:principal.passwordChangeRequired,
        get:{status:get.status(), location:get.headers().location},
        head:{status:head.status, location:head.headers.location, bodyBytes:head.bodyBytes}, post:{status:post.status(), error}});
    }
    return responses;
  } finally { await restricted.close(); }
}

// 실제 탭은 소유 서버 외의 HTTP·WebSocket 연결을 전송 전에 차단한다.
async function restrictNetwork(context, base) {
  const rejected = [];
  await context.route(url => ['http:', 'https:'].includes(url.protocol) && url.origin !== base, async request => {
    rejected.push('http'); await request.abort();
  });
  await context.routeWebSocket(url => url.origin !== base.replace('http:', 'ws:'), socket => {
    rejected.push('websocket'); socket.close();
  });
  return rejected;
}

async function checkRole(browser, handle, test, definition, observations, isolateContext) {
  const {role, route, surface} = test;
  const {httpBase:base, roleStateMapPath} = handle.runtime;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = read(roleStateMapPath);
  const expected = definition.uiCases.find(c => c.id === test.id);
  assert(expected && expected.role === role && expected.route === route && expected.oracle === runner);
  const context = await browser.newContext({storageState:roles[role], serviceWorkers:'block'});
  const errors = [];
  try {
    const rejected = await isolateContext(context, base);
    const page = await context.newPage();
    const assets = roleAssets(surface);
    const allowedUrls = assets.map(asset => base + asset.url);
    const loaded = new Map();
    page.on('request', request => {
      if (new URL(request.url()).pathname.includes('/assets/vms/') && !allowedUrls.includes(request.url())) rejected.push('unregistered bundle');
    });
    page.on('response', response => {
      if (allowedUrls.includes(response.url())) loaded.set(response.url(), response);
    });
    page.on('pageerror', error => {
      if (error.stack?.includes('/assets/vms/')) errors.push(error.name);
    });
    const document = await page.goto(base + route);
    assert.equal(document.status(), 200);
    assert.equal(page.url(), base + route);
    const who = await context.request.get(base + '/auth/whoami', {maxRedirects:0});
    assert.equal(who.status(), 200);
    const principal = await who.json();
    assert(principal.authenticated && principal.role === role);
    const linked = await page.locator('script[src],link[rel="stylesheet"][href],link[rel="license"][href]')
      .evaluateAll(nodes => nodes.map(node => node.src || node.href));
    assert.deepEqual(linked.sort(), [...allowedUrls].sort(), 'role-specific external script, stylesheet and notice links');
    const anonymous = await browser.newContext();
    const viewer = await browser.newContext({storageState:roles.viewer});
    const rotation = await passwordChangeBoundary(browser, handle.runtime, role, route, assets);
    const measured = {assets:[], denied:[], boundary:rotation};
    for (const asset of assets) {
      const selector = asset.tag + '[' + asset.attr + '="' + asset.url + '"]';
      assert.equal(await page.locator(selector).count(), 1);
      const get = await http(context, base, asset.url, 200, {headers:{'If-None-Match':'"previous-bundle"'}});
      const bytes = await get.body();
      const sha256 = digest(bytes);
      assert.equal(sha256, hash(asset.file), asset.url);
      assert.equal(get.headers()['content-type'].split(';')[0], asset.mime);
      if (asset.mime !== 'text/plain') {
        const browserResponse = loaded.get(base + asset.url);
        assert(browserResponse && !browserResponse.fromServiceWorker() && browserResponse.status() === 200, 'browser asset response ' + asset.url);
        assert.equal(digest(await browserResponse.body()), sha256);
        assert.equal(browserResponse.headers()['content-type'].split(';')[0], asset.mime);
        assetHeaders(browserResponse.headers());
      }
      const head = await readHead(context, base, asset.url);
      assert.equal(head.status, 200);
      assetHeaders(head.headers);
      assert.equal(head.headers['content-length'], String(bytes.length));
      assert.equal(get.headers()['content-length'], String(bytes.length));
      assert.equal(head.headers['content-type'], get.headers()['content-type']);
      const headBytes = head.bodyBytes;
      assert.equal(headBytes, 0);
      measured.assets.push({url:asset.url, sha256, mime:get.headers()['content-type'], cache:get.headers()['cache-control']});
      measured.boundary.push({url:asset.url, getBytes:bytes.length, headLength:head.headers['content-length'], headBytes});
      const unauthenticated = await http(anonymous, base, asset.url, 401);
      measured.denied.push({url:asset.url, role:'anonymous', status:unauthenticated.status()});
      if (surface === 'ops') {
        const forbidden = await http(viewer, base, asset.url, 403);
        measured.denied.push({url:asset.url, role:'viewer', status:forbidden.status()});
      }
    }
    await anonymous.close();
    await viewer.close();
    const entry = assets[0].url;
    const prefix = path.posix.dirname(entry) + '/';
    const stale = entry.replace(/-[\w-]+\.js$/, '-previous.js');
    assert.notEqual(stale, entry);
    const foreignEntry = path.posix.basename(roleAssets(surface === 'ops' ? 'client' : 'ops')[0].url);
    for (const url of [stale, prefix + 'manifest.json', prefix + 'nested/' + path.posix.basename(entry), prefix + foreignEntry]) {
      const missing = await http(context, base, url, 404);
      measured.denied.push({url, role, status:missing.status()});
    }
    const method = await http(context, base, entry, 405, {method:'POST'});
    assert.equal(method.headers().allow, 'GET, HEAD');
    measured.boundary.push({method:'POST', status:method.status(), allow:method.headers().allow});

    const skip = page.locator(expected.control);
    const korean = '본문으로 건너뛰기';
    const english = 'Skip to main content';
    await page.getByRole('link', {name:korean, exact:true}).waitFor({state:'attached'});
    assert.equal(await skip.textContent(), korean);
    assert.equal(await skip.getAttribute('href'), '#vms-main-content');
    assert.notEqual(await skip.evaluate(link => getComputedStyle(link).clipPath), 'none');
    await page.keyboard.press('Tab');
    const focusVisible = await skip.evaluate(link => link === document.activeElement && getComputedStyle(link).clipPath === 'none');
    assert(focusVisible, 'Tab must reveal and focus the skip link');
    await page.keyboard.press('Enter');
    const focus = await page.evaluate(() => document.activeElement.id);
    assert.equal(focus, 'vms-main-content');
    await page.goto(base + route + '?lang=en');
    await page.getByRole('link', {name:english, exact:true}).waitFor({state:'attached'});
    assert.equal(await skip.textContent(), english);
    assert.deepEqual(rejected, [], 'external browser request');
    assert.deepEqual(errors, [], 'bundle script raised an exception');
    observations.push({id:test.id, role:principal.role, route:new URL(document.url()).pathname,
      control:expected.control, action:expected.action, oracleSha256:hash(path.join(root, runner)), result:'PASS',
      focus, focusVisible, labels:[korean, await skip.textContent()], ...measured});
  } finally {
    await context.close();
  }
}

const shellId = 'VMS-SHELL';
const authId = 'VMS-AUTH';
const liveId = 'VMS-LIVE';
const searchId = 'VMS-SEARCH-DETAIL';
const channelId = 'VMS-CHANNELS';
const sourceOracle = 'test/vms/source_effects_browser.mjs';
const effectOracle = 'test/vms/rule_effects_browser.mjs';
const diagnostic = '--source-rule-only';
const suites = new Map([
  [diagnostic, ['SRC-022']],
  ['--rule-effects', async () => (await import('./rule_effects_browser.mjs')).ruleEffectIds],
  ...['--source-read','--source-media','--source-incident'].map(option =>
    [option,async () => (await import('./source_effects_browser.mjs')).sourceEffectGroups[option]]),
  ['--shell', [id, shellId]],
  ['--auth', [id, shellId, authId]],
  ['--live', [id, shellId, authId, liveId]],
  ['--search-detail', [id, shellId, authId, liveId, searchId]],
  ['--channels', [channelId]],
  ['--rules', ['VMS-RULES']],
  ['--search', ['VMS-SEARCH', searchId]],
  ['--integrations', ['VMS-INTEGRATIONS']],
  ['--client-dashboard', ['VMS-CLIENT-DASHBOARD']],
  ['--ops-dashboard', ['VMS-OPS-DASHBOARD']],
  ['--review', ['VMS-REVIEW']],
  ['--evidence', ['VMS-EVIDENCE']],
  ['--events', ['VMS-EVENTS']],
  ['--review-supplement', []],
  ['--timeline', ['VMS-TIMELINE']],
  ['--scenarios', ['VMS-SCENARIOS']],
  ['--users', ['VMS-USERS','AUTH-025','AUTH-026','AUTH-027']],
]);
// 권한 초기 상태를 먼저 읽고 시나리오를 저장한다. 로그아웃이 있는 연동 검사는 마지막이다.
suites.set('--users-scenarios-integrations', ['--users','--scenarios','--integrations'].flatMap(option => suites.get(option)));
const options = [...suites.keys()];
async function runIds(option) {
  if (option === undefined) return [id];
  const suite = suites.get(option);
  const ids = typeof suite === 'function' ? await suite() : suite;
  assert(Array.isArray(ids) && new Set(ids).size === ids.length && (ids.length || option === '--review-supplement'),
    'unknown or incomplete browser suite ' + option);
  return ids;
}
const artifactName = (featureId, name) => featureId === id ? name : featureId + '-' + name;

// 오프라인 판독과 소유 자식이 같은 등록 순서·의존성·검사 입력을 사용한다.
export async function prepareBrowserSuite(option, registry) {
  const ids = await runIds(option);
  const effects = option === '--rule-effects' ? await import('./rule_effects_browser.mjs') : null;
  const sources = option?.startsWith('--source-') ? await import('./source_effects_browser.mjs') : null;
  const features = ids.map(featureId => {
    const feature = registry.find(item => item.id === featureId);
    assert(feature?.reviewed && feature.coverageComplete && feature.definition.runners.includes(runner), 'missing runnable feature ' + featureId);
    return feature;
  });
  const reviewRunner = option === '--review' ? await import('./review_browser.mjs') : null;
  if (reviewRunner) reviewRunner.validateReviewCases(features[0]);
  const evidenceRunner = option === '--evidence' ? await import('./evidence_browser.mjs') : null;
  if (evidenceRunner) evidenceRunner.validateEvidenceCases(features[0]);
  const workspaceRunner = option === '--search' ? await import('./search_browser.mjs') : null;
  const detailRegression = workspaceRunner ? await import('./search_detail_browser.mjs') : null;
  if (workspaceRunner) {
    workspaceRunner.validateWorkspaceCases(features[0]);
    detailRegression.validateSearchCases(features[1]);
  }
  const supplement = option === '--review-supplement' ? await import('./review_supplement_browser.mjs') : null;
  const eventsRunner = option === '--events' ? await import('./events_browser.mjs') : null;
  if (eventsRunner) eventsRunner.validateEventsCases(features[0]);
  const timelineRunner = option === '--timeline' ? await import('./timeline_browser.mjs') : null;
  if (timelineRunner) timelineRunner.validateTimelineCases(features[0]);
  const searchRunner = reviewRunner || evidenceRunner || workspaceRunner || eventsRunner || (timelineRunner || option === '--search-detail' ? await import('./search_detail_browser.mjs') : null);
  const rulesRunner = option === '--rules' ? await import('./rules_browser.mjs') : null;
  const ruleReview = rulesRunner && registry.find(feature => feature.id === 'RULE-102');
  if (rulesRunner) rulesRunner.validateRuleReview(ruleReview);
  const channelRunner = option === '--channels' ? await import('./channels_browser.mjs') : null;
  const scenarioFeature = features.find(feature => feature.id === 'VMS-SCENARIOS');
  const assignedFeatures = features.filter(feature => feature.id.startsWith('AUTH-'));
  const integrationFeature = features.find(feature => feature.id === 'VMS-INTEGRATIONS');
  const scenarioRunner = scenarioFeature ? await import('./scenarios_browser.mjs') : null;
  if (scenarioRunner) scenarioRunner.validateScenarioCases(scenarioFeature);
  const usersRunner = ids.includes('VMS-USERS') ? await import('./users_browser.mjs') : null;
  if (usersRunner) {
    usersRunner.validateUsersCases(features[0]);
    for (const feature of assignedFeatures) {
      const [c] = feature.definition.uiCases;
      assert(feature.definition.uiCases.length === 1 && c.id === feature.id &&
        c.role === 'admin' && c.route === '/ops/users' && c.action === 'assert-product-state · GET /ops/users → 200');
    }
  }
  const shellRunner = ids.includes(shellId) ? await import('./shell_browser.mjs') : null;
  const authRunner = ['--auth','--live','--search-detail'].includes(option) ? await import('./auth_browser.mjs') : null;
  const integrationRunner = integrationFeature ? await import('./integrations_browser.mjs') : null;
  if (integrationRunner) integrationRunner.validateIntegrationCases(integrationFeature);
  const clientRunner = option === '--client-dashboard' ? await import('./client_dashboard_browser.mjs') : null;
  if (clientRunner) clientRunner.validateClientCases(features[0]);
  const dashboardRunner = option === '--ops-dashboard' ? await import('./ops_dashboard_browser.mjs') : null;
  const liveRunner = ids.includes(liveId) || channelRunner || rulesRunner || dashboardRunner ? await import('./live_browser.mjs') : null;
  if (dashboardRunner) dashboardRunner.validateDashboardCases(features[0]);
  else if (rulesRunner) rulesRunner.validateRuleCases(features[0]);
  else if (channelRunner) channelRunner.validateChannelCases(features[0]);
  else if (liveRunner) liveRunner.validateLiveCases(features[3]);
  if (searchRunner && !reviewRunner && !evidenceRunner && !workspaceRunner && !timelineRunner && !eventsRunner) searchRunner.validateSearchCases(features[4]);
  if (authRunner) authRunner.validateAuthCases(features[2]);
  if (shellRunner) shellRunner.validateShellCases(features[1]);
  if (sources) sources.validateSourceEffects(features,option);
  if (effects) {
    assert.equal(option, '--rule-effects');
    effects.validateRuleEffects(features);
  }
  const plans = features.map(feature => {
    const oracle = effects ? effectOracle : sources ? sourceOracle :
      usersRunner && assignedFeatures.includes(feature) ? 'test/vms/users_browser.mjs' : null;
    const fingerprint = file => hash(path.join(root,file));
    return oracle ? supplementalPlan(feature,oracle,fingerprint)
      : observationPlan(feature,file => read(path.join(root,file)),fingerprint);
  });
  if (rulesRunner) {
    // 공식 주 조작과 같은 역할의 보조 관측이다. 독립 영수증을 중복 발행하지 않는다.
    plans[0].reviewLoop = supplementalPlan(ruleReview,'test/vms/rules_browser.mjs',file => hash(path.join(root,file)));
  }
  if (channelRunner || rulesRunner || eventsRunner) {
    const oracle=plans[0].oracle;
    plans[0].operator=Object.keys(operatorActions).filter(id=>operatorActions[id][0]===features[0].id).map(id=>{
      const owner=registry.find(f=>f.id===id);
      assert(owner?.reviewed && owner.coverageComplete);
      const stage=operatorPlan(id,owner.definition,owner.files);
      assert(stage.oracle===oracle && stage.oracleSha256===hash(path.join(root,oracle)));
      return stage;
    });
    assert.equal(plans[0].operator.length,eventsRunner?4:rulesRunner?4:1);
  }
  if (supplement) {
    // 이 모드는 종료 후 독립 판독으로 영수증을 만든다. 기동 전에는 다섯 조작의 원래 역할·경로를 고정한다.
    const expected = [
      ['RULE-104','operator','/ops/rules'],['EVT-061','operator','/ops/api/events/reviews'],
      ['SAFE-041','admin','/ops/api/audit'],['SRC-032','operator','/ops/sources'],
      ['VMS-CHANNELS-INTAKE-READBACK','operator','/ops/events'],
    ];
    for (const [id] of expected.slice(0,4)) {
      const feature = registry.find(f => f.id === id);
      assert(feature?.definition.runners.includes(runner));
      plans.push(supplementalPlan(feature,'test/vms/review_supplement_browser.mjs',file => hash(path.join(root,file))));
    }
    assert.deepEqual(plans.flatMap(p => p.cases.map(c => [c.id,c.role,c.route])),expected);
  }
  return {ids, features, plans, scenarioFeature, assignedFeatures, integrationFeature, ruleReview, effects, sources, reviewRunner, evidenceRunner, workspaceRunner, detailRegression, supplement, eventsRunner, timelineRunner, searchRunner, rulesRunner, channelRunner, scenarioRunner, usersRunner, shellRunner, authRunner, integrationRunner, clientRunner, dashboardRunner, liveRunner};
}

// 콜백·조작·정리 중 실제로 먼저 포착한 오류를 보존한다. 반복 기록 실패는 첫 원인과 횟수만 남긴다.
export function browserFailures() {
  const rows=[],errors=[];
  return {
    record(stage,error) {
      if(stage==='cleanup' && error instanceof AggregateError && error.errors.length &&
        error.errors.every(cause=>errors.includes(cause)))return;
      const prior=rows.find(row=>row.stage===stage);
      if(prior){prior.count++;return;}
      rows.push({stage,count:1,at:new Date().toISOString(),elapsedMs:performance.now()});
      errors.push(error);
    },
    finish(preserve) {
      if(!errors.length)return;
      try {preserve(rows);}catch(error){errors.push(error);}
      if(errors.length===1)throw errors[0];
      throw new AggregateError(errors,'Browser failures in capture order: '+rows.map(row=>row.stage).join(', '));
    }
  };
}

// 소유 자원 하나의 실패가 뒤의 반환 시도나 최초 오류를 가리지 않게 한다.
export async function releaseBrowserResources(failures,actions,preserve) {
  const results={},errors=[];
  for(const [name,action] of actions) {
    if(!action)continue;
    try {await action();results[name]='PASS';}
    catch(error) {
      failures.record('cleanup-'+name,error);
      errors.push(error);
      results[name]='FAIL';
    }
  }
  try {preserve(results);}
  catch(error){failures.record('cleanup-report',error);errors.push(error);}
  if(errors.length)throw new AggregateError(errors,'Owned browser cleanup failed');
}

// 장시간 감독기가 소유한 한 제품과 브라우저에서만 회차를 실행한다.
export async function openDurationScreens(invocationId,localIcePort,primary,stunTrace,diagnosticBinary,userPath) {
  const live=await import('./live_browser.mjs');
  const timeline=await import('./timeline_browser.mjs');
  const workspace=await import('./search_browser.mjs');
  const detail=await import('./search_detail_browser.mjs');
  const dashboard=await import('./ops_dashboard_browser.mjs');
  const client=await import('./client_dashboard_browser.mjs');
  const evidence=await import('./evidence_browser.mjs');
  const integrations=await import('./integrations_browser.mjs');
  const integrationHistory={integrations:[],attempts:[]};
  const review=await import('./review_browser.mjs');
  const events=await import('./events_browser.mjs');
  const eventAccount={created:false},tileViewer={created:false,password:resolveAcceptanceRoleSecrets().viewer};
  const reviewHistory=[];
  const source=await import('./source_effects_browser.mjs');
  const channels=await import('./channels_browser.mjs');
  const rules=await import('./rules_browser.mjs');
  const packages=[];
  const suites=[
    ['VMS-INTEGRATIONS',integrations.validateIntegrationCases,integrations.checkIntegrations,'dashboard'],
    ['VMS-CLIENT-DASHBOARD',client.validateClientCases,client.checkClient,'dashboard'],
    ['VMS-EVIDENCE',evidence.validateEvidenceCases,evidence.checkEvidence,'recording'],
    ['VMS-REVIEW',review.validateReviewCases,review.checkReview,'review'],
    ['VMS-EVENTS',events.validateEventsCases,events.checkEvents,'events'],
    ['VMS-CHANNELS',channels.validateChannelCases,channels.checkChannels,'media'],
    ['VMS-RULES',rules.validateRuleCases,rules.checkRules,'media'],
    ['VMS-LIVE',live.validateLiveCases,live.checkLive,'media'],
    ['VMS-OPS-DASHBOARD',dashboard.validateDashboardCases,dashboard.checkDashboard,'media'],
    ['VMS-TIMELINE',timeline.validateTimelineCases,timeline.checkTimeline,'recording'],
    ['VMS-SEARCH',workspace.validateWorkspaceCases,workspace.checkWorkspace,'recording'],
    ['VMS-SEARCH-DETAIL',detail.validateSearchCases,detail.checkSearch,'recording'],
    ...['SRC-002','SRC-003','SRC-004','SRC-005'].map(id=>[id,f=>{
      assert.equal(f.definition.uiCases.length,1);assert.equal(f.definition.uiCases[0].id,id);
    },source.checkDurationInput,'media']),
  ];
  const registry=currentRegistry(root);
  const binary=fs.realpathSync(diagnosticBinary ?? path.join(root,'build-gst-onnx/media_server'));
  const features=suites.map(([id,validate])=>{
    const feature=registry.find(f=>f.id===id);
    validate(feature);
    for(const c of feature.definition.uiCases)assert.equal(hash(path.join(root,c.oracle)),feature.files[c.oracle]);
    return feature;
  });
  let input,reviewInput,eventInput,handle,browser,folder;
  async function close(recordReturn){
    const results=await Promise.allSettled([Promise.resolve().then(()=>browser?.close())]);
    let cleanup;
    try{
      cleanup=await stopSelfContainedUiEnvironment(handle);
      // 물리 반환과 제품 종료 기한을 분리한다. 잘린 종료 기록은 그대로 실패한다.
      if(userPath&&recordReturn)recordReturn(cleanup);
      if(handle)verifyProductShutdown(cleanup);
    }finally{handle?.releaseSecrets();}
    if(results[0].status==='rejected')throw results[0].reason;
    return cleanup;
  }
  try{
    handle=await startSelfContainedUiEnvironment({rootDir:root,runId:invocationId,buildPath:binary,durationRecording:true,
        performLocalSetup:userPath?.setup, explicitSession:userPath?.explicitSession,
        localIcePort,maxPortAttempts:1,observeShutdown:true,localSceneIndex:true,localEvidence:true,localRecordReview:true,
        prepareRecordingInput:(directory,sources,media)=>{
          const prepare=(phase,fn)=>{
            try{return fn();}catch(error){error.screenChild=phase;throw error;}
          };
          input=prepare('search-seed',()=>detail.prepareRecordingInput(directory,sources,binary,'duration',media));
          eventInput=prepare('events',()=>events.prepareRecordingInput(directory,sources,binary,{viewerStream:true,mismatch:true,input}));
          // A 패키지는 내부에 보존된 PNG·분석 관측이 원본이다. 채널의 녹화 카탈로그를 교체하지 않는다.
          const seed=fs.mkdtempSync(path.join(directory,'review-source-'));
          reviewInput=prepare('review-seed',()=>review.prepareRecordingInput(seed,sources,binary,media));
          folder=channels.prepareDurationFiles(directory,media);
          userPath?.prepareFiles(folder);
          const target=path.join(directory,'recordings','evidence-packages');
          fs.mkdirSync(target,{recursive:true,mode:0o700});
          for(const p of [reviewInput.normal,reviewInput.missing]){
            const file=p.id+'.evp',dest=path.join(target,file);
            fs.copyFileSync(path.join(seed,'recordings','evidence-packages',file),dest,fs.constants.COPYFILE_EXCL);
            assert.equal('ep-'+hash(dest),p.id);
          }
        }});
    const {runtime,attestation}=handle;
    eventAccount.password=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles.operator;
    assert(attestation.actualRuntimeEvidence && !runtime.fixtureMode && runtime.runId===invocationId);
    assert.equal(attestation.portAllocation.attempts.at(-1).readiness.commandIdentity,binary);
    const dep=attestation.dependency;
    const {playwright}=resolvePlaywrightModule({modulePath:dep.modulePath,requireExplicit:true});
    browser=await playwright.chromium.launch({headless:true,chromiumSandbox:true,executablePath:dep.browserExecutable,
      args:live.liveChromeArgs(ownedUiChromeArgs(runtime.httpPort)),env:secretStrippedProcessEnv()});
    assert.equal(browser.version(),dep.browserVersion);
    const identity={invocation:invocationId,pid:runtime.serverPid,httpPort:runtime.httpPort,rtspPort:runtime.rtspPort,
      binarySha256:hash(binary),recordingSha256:input.sha256,segment:input.segment,anchor:input.anchor,localIcePort,...(input.timeline && {timeline:input.timeline})};
    // 사용자 재현에서는 시드와 기동·반환만 공유한다. 등록 자동 조작과 성공 판독에는 진입하지 않는다.
    if(userPath)return {identity,close,collect:(dir,primaryPid)=>userPath.collect({primaryPid,browser,handle,identity,primary,input,reviewInput,eventInput,
      restrictNetwork,localIcePort,stunTrace,roleAssets,readHead,dir})};
    // 로그아웃이 실제 서버 세션을 폐기한 경우에만 같은 소유 계정의 저장 상태를 갱신한다.
    async function adminSession(){
      const stateFile=runtime.auth.storageStatePaths.admin;
      const context=await browser.newContext({storageState:stateFile,serviceWorkers:'block'});
      try{
        await restrictNetwork(context,runtime.httpBase);
        const who=()=>context.request.get(runtime.httpBase+'/auth/whoami',{maxRedirects:0});
        let response=await who();
        if(response.status()===401){
          const {admin}=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
          const login=await context.request.post(runtime.httpBase+'/login',{maxRedirects:0,
            form:{username:runtime.auth.usernames.admin,password:admin}});
          assert.equal(login.status(),302);
          response=await who();
          assert.equal(fs.lstatSync(stateFile).mode & 0o777,0o600);
          await context.storageState({path:stateFile});
        }
        assert.equal(response.status(),200);
        const principal=await response.json();
        assert(principal.authenticated && principal.role==='admin' && principal.username===runtime.auth.usernames.admin);
        return {...await live.resources(context.request,runtime.httpBase),...await live.releasedSubscriptions(context.request,runtime.httpBase)};
      }finally{await context.close();}
    }
    let last=0;
    const seedRows=()=>{
      const folder=path.dirname(runtime.eventStoragePath);
      const archives=fs.readdirSync(folder).filter(name=>/^events\.\d+\.\d+\.jsonl$/.test(name))
        .map(name=>path.join(folder,name)).sort((a,b)=>Number(fs.statSync(a,{bigint:true}).mtimeNs-fs.statSync(b,{bigint:true}).mtimeNs) || a.localeCompare(b));
      return [...archives,runtime.eventStoragePath].flatMap(file=>{
        const st=fs.lstatSync(file);assert(st.isFile() && st.nlink===1 && st.uid===process.getuid());
        const bytes=fs.readFileSync(file,'utf8');assert(!bytes || bytes.endsWith('\n'));
        return bytes.split('\n').filter(Boolean).map(line=>JSON.parse(line)).filter(r=>r.eventId?.startsWith('vms-live-'+invocationId+'-'))
          .map(r=>({id:r.eventId,sha256:digest(JSON.stringify(r))}));
      });
    };
    async function runScreens(iteration,primaryPid,dir,steps,diagnostic){
      let contextId=0;
      assert.equal(iteration,++last);
      const scoped={...handle,runtime:{...runtime,runId:invocationId+'-'+iteration,durationIteration:iteration,screenDiagnostic:diagnostic,cycleFiles:channels.cycleFiles(folder,iteration),durationTileViewer:tileViewer,durationEventAccount:eventAccount,durationReviews:reviewHistory,durationPackages:packages,durationIntegrations:integrationHistory,durationPrimary:primary,durationStunTrace:stunTrace}};
      const beforeSeeds=seedRows();
      const result={...identity,primaryPid,iteration,beforeSeeds,features:{}};
      for(const step of steps){
        const [id,,check,type]=step;
        const feature=features[suites.indexOf(step)];
        try{
          const before=await adminSession();
          const startNs=process.hrtime.bigint().toString();
          const artifacts=path.join(dir,id);fs.mkdirSync(artifacts,{mode:0o700});
          const args=type==='dashboard'?[artifacts]:[type==='media'?localIcePort:type==='review'?reviewInput:type==='events'?eventInput:input,artifacts];
          const isolate=diagnostic && type==='recording' ? async(context,base)=>{
            const blocked=await restrictNetwork(context,base);
            const serial=++contextId;
            detail.traceRecordingRequests(context,entry=>fs.appendFileSync(path.join(artifacts,'requests.jsonl'),
              JSON.stringify({invocationId,iteration,id,context:serial,request:entry})+'\n',{mode:0o600}));
            return blocked;
          }:restrictNetwork;
          const rows=await live.durationFiles.run(folder,()=>check(browser,scoped,feature,isolate,...args));
          // 장시간 감독이 회차별로 보존하는 화면 원본에 같은 선택의 만료·복구 기록도 남긴다.
          if(id==='VMS-SEARCH-DETAIL')rows[0].error.expiryLog=fs.readFileSync(path.join(artifacts,'search-detail-expiry.jsonl'),'utf8');
          if(id==='VMS-EVIDENCE')for(const item of [rows[0].normal.structured,rows[0].normal.scene])packages.push({id:item.id});
          assert.deepEqual(rows.map(r=>r.id),feature.definition.uiCases.map(r=>r.id));
          const finishNs=process.hrtime.bigint().toString();
          const after=await adminSession();
          assert.deepEqual(after,before);
          assert.equal(browser.contexts().length,0);
          const bytes=JSON.stringify(rows);
          fs.writeFileSync(path.join(dir,id+'.json'),bytes,{flag:'wx',mode:0o600});
          result.features[id]={before,after,startNs,finishNs,rawSha256:digest(bytes)};
        }catch(error){
          error.screenFeature=id;
          throw error;
        }
      }
      result.afterSeeds=seedRows();
      return result;
    }
    // 두 회차가 끝난 뒤에만 첫 화면을 한 번 더 연다. 공식 회차에는 전체 목록만 전달한다.
    return {identity,close,cycle:(iteration,pid,dir)=>runScreens(iteration,pid,dir,suites,false),
      whepDiagnostic:(pid,dir)=>runScreens(1,pid,dir,suites.filter(([id])=>id==='SRC-004'),true),
      diagnosticCycle:(iteration,pid,dir)=>{
        assert(iteration===1 || iteration===2 || iteration===3);
        return runScreens(iteration,pid,dir,iteration===3?suites.slice(0,1):suites,true);
      }};
  }catch(error){
    // 성공적으로 넘겨받은 환경만 여기서 반환한다. 부분 획득 정리는 환경 생산자가 이미 수행했다.
    if(handle){
      error.screenPhase='screen-browser';
      error.uiEnvironment=handle.attestation;
      try{error.cleanup=await close(row=>{error.cleanup=row;});}
      catch(cleanup){
        // 사용자 화면 준비 실패 후에도 종료 검사 전에 수집한 반환 정보는 최초 오류에 남긴다.
        error.cleanup??={status:'FAIL'};
        throw new AggregateError([error,cleanup],'Duration screen setup and cleanup failed');
      }
    }
    throw error;
  }
}

async function runBrowser(binary, commit, dir, invocationId, option) {
  const pgid = Number(execFileSync('/bin/ps', ['-p', String(process.pid), '-o', 'pgid='], {encoding:'utf8'}));
  assert.equal(pgid, process.pid, 'worker requires its own supervisor session');
  assert.equal(read(path.join(dir, 'pid.json')), process.pid, 'worker differs from supervisor child');
  assert.match(invocationId, /^[a-f0-9]{32}$/);
  assert.equal(path.basename(dir), invocationId);
  const provenance = candidate(commit);
  const {ids, features, plans, scenarioFeature, assignedFeatures, integrationFeature, ruleReview, effects, sources, reviewRunner, evidenceRunner, workspaceRunner, detailRegression, supplement, eventsRunner, timelineRunner, searchRunner, rulesRunner, channelRunner, scenarioRunner, usersRunner, shellRunner, authRunner, integrationRunner, clientRunner, dashboardRunner, liveRunner} = await prepareBrowserSuite(option,currentRegistry(root));
  if (ruleReview) {
    const matrix = 'scripts/internal/verify_ops_rule_validation_matrix.mjs';
    assert.equal(hash(matrix),ruleReview.files[matrix]);
    const output = execFileSync(process.execPath,[matrix],{cwd:root,encoding:'utf8'});
    write(path.join(dir,'rule-validation-matrix.json'),{...provenance,invocationId,
      verifier:matrix,sha256:hash(matrix),exitCode:0,output});
  }
  const build = verifiedBuild(binary, provenance);
  for (const key of ['MEDIA_SERVER_NATIVE_MEMORY_PREFIX', 'MEDIA_SERVER_ONNXRUNTIME_ROOT']) {
    if (process.env[key]) assert.equal(fs.realpathSync(process.env[key]), build.prefix);
    process.env[key] = build.prefix;
  }
  const identity = {id:invocationId, suite:'feature-ui', pid:process.pid, pgid, ...provenance};
  write(path.join(dir, 'identity.json'), identity);
  write(path.join(dir,'observation-plan.json'), {invocationId,option,plans});
  const journal = path.join(dir,'browser-events.jsonl');
  fs.writeFileSync(journal,'',{flag:'wx',mode:0o600});
  let contexts = 0, snapshots = 0;
  const failures=browserFailures();
  async function isolateContext(context, base) {
    const number = ++contexts;
    observeContext(context, row => {
      try {
        fs.appendFileSync(journal, JSON.stringify({at:new Date().toISOString(),context:number,...row}) + '\n');
        if (row.event === 'dom' && row.state) snapshots++;
      } catch (error) { failures.record('observation',error); }
    });
    return restrictNetwork(context,base);
  }
  const runs = [];
  const reviewScreens = [];
  const cache = build.preparedCache || fs.mkdtempSync(path.join(dir, 'gst-cache-'));
  const cacheOwner = registerDirectory(cache);
  process.env.MEDIA_SERVER_GST_CACHE_DIR = cache;
  process.env.MEDIA_SERVER_RECORDING_ENABLED = (searchRunner || supplement) ? '1' : '0';
  const stunTrace = option === '--source-media' ? [] : undefined;
  let recordingInput;
  let localIce, handle, browser, configuration, setupObservations, eventPostReceiver;
  const close = bindChromeCleanup(()=>releaseBrowserResources(failures,[
    ['browser',browser&&(()=>browser.close())],
    ['environment',handle&&(async()=>{
      const cleanup = await stopSelfContainedUiEnvironment(handle);
      write(path.join(dir, 'environment-cleanup.json'), cleanup);
      verifyProductShutdown(cleanup);
      if(ids.includes(liveId) || effects){
        const cases=ids.includes(liveId)?read(path.join(dir,'live-before-cleanup.json')).cases:null;
        const count=verifyEventDrain(cleanup.eventDrain,cleanup.shutdown,invocationId,cases);
        if(effects)assert(count>0,'missing actual admissions during rule effects');
      }
      assert(Number.isFinite(Date.parse(cleanup.stopRequestedAt)) && Number.isFinite(Date.parse(cleanup.exitObservedAt)));
      assert(cleanup.status === 'PASS' && cleanup.runtimeEvidence && !cleanup.fixtureMode);
    })],
    ['ice',localIce&&(()=>localIce.close())],
    ['eventPostReceiver',eventPostReceiver&&(()=>eventPostReceiver.close())],
    ['iceEvidence',localIce&&stunTrace&&(()=>write(path.join(dir,'stun-transactions.json'),stunTrace))],
    ['cache',()=>{
      assert(ownsDirectory(cacheOwner), 'GStreamer cache ownership changed');
      if (build.preparedCache) {
        assert.deepEqual(verifiedBuild(binary,provenance),build);
        return;
      }
      fs.rmSync(cache, {recursive:true});
      assert(!fs.existsSync(cache), 'owned GStreamer cache survived cleanup');
    }],
  ],results=>write(path.join(dir,'worker-cleanup.json'),results)));
  try {
    // 같은 격리 캐시·scanner로 한 버퍼를 실제 전달한다. 제품이나 외부 입력을 열지 않는다.
    const [tool,args] = sdkChildCommand(path.join(build.prefix,'bin/gst-launch-1.0'),
      ['-q','fakesrc','num-buffers=1','!','fakesink'],process.env);
    const started = performance.now();
    try {
      execFileSync(tool,args,{cwd:root,env:secretStrippedProcessEnv(),timeout:15000});
    } catch (error) {
      write(path.join(dir,'sdk-probe-failure.json'),{sdk:build.sdk,elapsedMs:performance.now()-started,
        exit:error.status,code:error.code,signal:error.signal,productStarted:false,browserStarted:false});
      throw error;
    }
    const elapsedMs = performance.now()-started;
    if (build.preparedCache) assert.deepEqual(verifiedBuild(binary,provenance),build);
    write(path.join(dir,'sdk-probe.json'),{sdk:build.sdk,exit:0,elapsedMs,at:new Date().toISOString(),transition:build.transition});
    const media = option === '--source-media' ? await import('./live_browser.mjs') : null;
    if (liveRunner || effects || media || supplement) {
      localIce = await (liveRunner || media || await import('./live_browser.mjs')).openLocalIce(stunTrace);
    }
    if (supplement) eventPostReceiver = await (await import('./events_browser.mjs')).openReviewEventPostReceiver(dir);
    handle = await startSelfContainedUiEnvironment({rootDir:root, runId:invocationId, buildPath:binary,
      observeEventDrain:ids.includes(liveId) || Boolean(effects),
      localSceneIndex:Boolean(workspaceRunner || evidenceRunner),
      localEvidence:Boolean(evidenceRunner || reviewRunner),
      localRecordReview:Boolean(reviewRunner),
      localEventPost:Boolean(eventPostReceiver),
      ...(option === '--source-incident' && {prepareRecordingInput:async (directory,seed) => {
        recordingInput = await sources.prepareIncidentSourceEffects(directory,seed);
        write(path.join(dir,'recording-before-start.json'),recordingInput);
      }}),
      ...(supplement && {prepareRecordingInput:async (directory,sources) => {
        recordingInput = await supplement.prepareSupplement(directory,sources,binary);
        write(path.join(dir,'recording-before-start.json'),recordingInput);
      }}),
      ...(searchRunner && {prepareRecordingInput:(temporaryRoot, sources) => {
        recordingInput = searchRunner.prepareRecordingInput(temporaryRoot, sources, binary,
          eventsRunner ? {viewerStream:true,mismatch:true} : option === '--search-detail' ? 'pages' : undefined);
        write(path.join(dir,'recording-before-start.json'),recordingInput);
      }}),
      ...(localIce && {localIcePort:localIce.port}),
      // 같은 입력의 기동 실패를 내부에서 반복하지 않는다. 최초 실패를 소유 실행에 남긴다.
      maxPortAttempts:1, observeShutdown:true,
      preserveShutdown:row => write(path.join(dir,'shutdown-before-cleanup.json'),row),
      ...(authRunner && {performLocalSetup:async parameters => {
        assert(!setupObservations, 'fresh setup already observed');
        const {response, observations} = await authRunner.checkLocalSetup(parameters, isolateContext);
        setupObservations = observations;
        return response;
      }})});
    const {dependency, portAllocation} = handle.attestation;
    const runtime = handle.runtime;
    assert(handle.attestation.actualRuntimeEvidence && !runtime.fixtureMode && runtime.runId === invocationId);
    assert.equal(portAllocation.attempts.at(-1).readiness.commandIdentity, binary, 'listener process differs from selected binary');
    configuration = {selection:option??null,ids,cmakeCacheSha256:build.cmakeCacheSha256, bindingSha256:build.bindingSha256, candidateBuildSha256:build.candidateBuildSha256, serverPid:runtime.serverPid,
      httpPort:runtime.httpPort, rtspPort:runtime.rtspPort, auth:'auto', recordingEnabled:process.env.MEDIA_SERVER_RECORDING_ENABLED,
      sdkEnvironmentPrefix:build.prefix,
      ...(build.transition && {buildSource:build.buildSource,transition:build.transition}),
      registryInputs:Object.fromEntries(Object.entries(runtime.registrySeedPayloadPaths).map(([key, file]) => [key,hash(file)])),
      playwrightVersion:dependency.moduleVersion, playwrightPackageSha256:dependency.modulePackageSha256,
      browserExecutableSha256:hash(dependency.browserExecutable), browserVersion:dependency.browserVersion};
    write(path.join(dir,'runtime-before-actions.json'),configuration);
    const {playwright} = resolvePlaywrightModule({modulePath:dependency.modulePath, requireExplicit:true});
    if (!channelRunner && !rulesRunner && !dashboardRunner) {
      browser = await playwright.chromium.launch({headless:true, chromiumSandbox:true, executablePath:dependency.browserExecutable,
        args:media || supplement ? (media || await import('./live_browser.mjs')).liveChromeArgs(ownedUiChromeArgs(runtime.httpPort)) :
          ownedUiChromeArgs(runtime.httpPort), env:secretStrippedProcessEnv()});
      assert.equal(browser.version(), dependency.browserVersion);
    }
    if (ids.includes(id)) {
      const bundle = features[0];
      const fixture = read(path.join(root, 'test/vms/bundle_cases.json'));
      const cases = [];
      for (const test of fixture) await checkRole(browser, handle, test, bundle.definition, cases, isolateContext);
      runs.push({feature:bundle, cases, oracle:runner, samples:{
        normal:cases.map(r => ({id:r.id, assets:r.assets, focus:r.focus, labels:r.labels})),
        error:cases.map(r => ({id:r.id, denied:r.denied})),
        boundary:cases.map(r => ({id:r.id, transfers:r.boundary})),
      }});
    }
    function addCases(feature, roleCases, oracle) {
      if (plans[0]?.operator && feature.id===plans[0].feature) {
        const row=roleCases.find(r=>r.id===plans[0].operator[0].parent);
        assert(row?.boundary?.operatorWrites && row.role==='admin');
        write(path.join(dir,'operator-writes.json'),{invocationId,commit:provenance.commit,tree:provenance.tree,
          parent:row.id,plan:plans[0].operator,measurement:row.boundary.operatorWrites});
      }
      const samples = Object.fromEntries(['normal','error','boundary'].map(kind =>
        [kind, roleCases.map(row => ({id:row.id, observed:row[kind]}))]));
      runs.push({feature, cases:roleCases, oracle, samples});
    }
    if (effects || sources) {
      const groups = effects ? await effects.checkRuleEffects(browser,handle,features,isolateContext,dir)
        : await sources.checkSourceEffects(browser,handle,features,isolateContext,dir,
          {localIcePort:localIce?.port,stunTrace,incidentInput:recordingInput,selection:option});
      assert.equal(groups.length,features.length);
      for (const [i,feature] of features.entries()) {
        checkSupplementRows(feature,groups[i]);
        addCases(feature,groups[i],effects ? effectOracle : sourceOracle);
      }
    }
    if (shellRunner) {
      const cases=await shellRunner.checkShell(browser,handle,features[1],isolateContext);
      write(path.join(dir,'shell-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[1],cases,'test/vms/shell_browser.mjs');
    }
    if (usersRunner) {
      const assigned = await usersRunner.checkAssignedAccess(browser,handle.runtime,assignedFeatures,isolateContext);
      const direct=option==='--users-scenarios-integrations'?{invocationId,dir}:undefined;
      if (direct) write(path.join(dir,'assigned-before-cleanup.json'),{
        invocationId,source:provenance,cleanupPending:true,
        actions:assigned.flat()});
      const cases = await usersRunner.checkUsers(browser, handle, features[0], isolateContext, dir, direct);
      write(path.join(dir, 'users-before-cleanup.json'), {invocationId,source:provenance, cleanupPending:true, cases});
      addCases(features[0], cases, 'test/vms/users_browser.mjs');
      for (const [i,feature] of assignedFeatures.entries()) {
        checkSupplementRows(feature,assigned[i]);
        addCases(feature,assigned[i],'test/vms/users_browser.mjs');
      }
    }
    if (scenarioRunner) {
      const cases = await scenarioRunner.checkScenarios(browser, handle, scenarioFeature, isolateContext, dir);
      write(path.join(dir, 'scenarios-before-cleanup.json'), {source:provenance, cleanupPending:true, cases});
      addCases(scenarioFeature, cases, 'test/vms/scenarios_browser.mjs');
    }
    if (authRunner) addCases(features[2], await authRunner.checkAuth(browser, handle, features[2], isolateContext, setupObservations), 'test/vms/auth_browser.mjs');
    if (liveRunner) {
      await browser?.close();
      browser = await playwright.chromium.launch({headless:true, chromiumSandbox:true, executablePath:dependency.browserExecutable,
        args:liveRunner.liveChromeArgs(ownedUiChromeArgs(runtime.httpPort)), env:secretStrippedProcessEnv()});
      assert.equal(browser.version(), dependency.browserVersion);
      configuration.localIcePort = localIce.port;
      configuration.networkBoundary = {scope:'test-traffic', hostNetworkIsolated:false,
        httpOrigin:runtime.httpBase, stun:'127.0.0.1', chromiumSandbox:true};
      const feature = channelRunner || rulesRunner || dashboardRunner ? features[0] : features[3];
      const check = dashboardRunner ? dashboardRunner.checkDashboard : rulesRunner ? rulesRunner.checkRules : channelRunner ? channelRunner.checkChannels : liveRunner.checkLive;
      const name = dashboardRunner ? 'ops_dashboard' : rulesRunner ? 'rules' : channelRunner ? 'channels' : 'live';
      const cases = await check(browser,handle,feature,isolateContext,localIce.port,dir);
      if (channelRunner || rulesRunner) {
        const measure=channelRunner?.checkOperatorChannels ?? rulesRunner.checkOperatorRules;
        cases[0].boundary.operatorWrites=await measure(browser,handle,feature,isolateContext,localIce.port,dir);
      }
      if (rulesRunner) {
        const rows = await rulesRunner.checkRuleReview(browser,runtime,ruleReview,isolateContext,dir,cases[0].normal.ids);
        checkSupplementRows(ruleReview,rows);
        cases[0].boundary.ruleReviewLoop = rows[0];
        reviewScreens.push(...rows[0].normal.screens.map(screen=>screen.file));
      }
      // 종료 실패 시에도 역할별 관측을 보존한다. 영수증은 감독기 정리 확인 후에만 발급한다.
      write(path.join(dir, name + '-before-cleanup.json'), {source:provenance, cleanupPending:true, cases});
      addCases(feature, cases, 'test/vms/' + name + '_browser.mjs');
    }
    if (integrationRunner) {
      const cases = await integrationRunner.checkIntegrations(browser,handle,integrationFeature,isolateContext,dir);
      write(path.join(dir,'integrations-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(integrationFeature,cases,'test/vms/integrations_browser.mjs');
    } else if (clientRunner) {
      const cases = await clientRunner.checkClient(browser,handle,features[0],isolateContext,dir);
      write(path.join(dir,'client_dashboard-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/client_dashboard_browser.mjs');
    } else if (reviewRunner) {
      configuration.recordingInput = recordingInput;
      const cases = await reviewRunner.checkReview(browser,handle,features[0],isolateContext,recordingInput,dir);
      write(path.join(dir,'review-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/review_browser.mjs');
    } else if (evidenceRunner) {
      configuration.recordingInput = recordingInput;
      const cases = await evidenceRunner.checkEvidence(browser,handle,features[0],isolateContext,recordingInput,dir);
      write(path.join(dir,'evidence-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/evidence_browser.mjs');
    } else if (workspaceRunner) {
      configuration.recordingInput = recordingInput;
      const cases = await workspaceRunner.checkWorkspace(browser,handle,features[0],isolateContext,recordingInput,dir);
      write(path.join(dir,'search-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/search_browser.mjs');
      // 같은 입력의 별도 트랙으로 변경된 상세·권한 회귀도 결속한다. 로그아웃 검사는 마지막이다.
      const detail = await detailRegression.checkSearch(browser,handle,features[1],isolateContext,recordingInput,dir);
      write(path.join(dir,'detail-before-cleanup.json'),{source:provenance,cleanupPending:true,cases:detail});
      addCases(features[1],detail,'test/vms/search_detail_browser.mjs');
    } else if (supplement) {
      configuration.recordingInput = recordingInput;
      configuration.localIcePort = localIce.port;
      configuration.networkBoundary = {scope:'test-traffic',hostNetworkIsolated:false,
        httpOrigin:runtime.httpBase,stun:'127.0.0.1',chromiumSandbox:true};
      await supplement.observeSupplement(browser,handle,isolateContext,dir,recordingInput,eventPostReceiver,localIce.port);
    } else if (eventsRunner) {
      configuration.recordingInput = recordingInput;
      const cases = await eventsRunner.checkEvents(browser,handle,features[0],isolateContext,recordingInput,dir);
      write(path.join(dir,'events-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/events_browser.mjs');
    } else if (timelineRunner) {
      configuration.recordingInput = recordingInput;
      const cases = await timelineRunner.checkTimeline(browser,handle,features[0],isolateContext,recordingInput,dir);
      write(path.join(dir,'timeline-before-cleanup.json'),{source:provenance,cleanupPending:true,cases});
      addCases(features[0],cases,'test/vms/timeline_browser.mjs');
    } else if (searchRunner) {
      await browser.close();
      browser = await playwright.chromium.launch({headless:true, chromiumSandbox:true, executablePath:dependency.browserExecutable,
        args:ownedUiChromeArgs(runtime.httpPort), env:secretStrippedProcessEnv()});
      assert.equal(browser.version(), dependency.browserVersion);
      configuration.recordingInput = recordingInput;
      const searchCases = await searchRunner.checkSearch(browser, handle, features[4], isolateContext, recordingInput, dir);
      write(path.join(dir, 'search-before-cleanup.json'), {source:provenance, cleanupPending:true, cases:searchCases});
      addCases(features[4], searchCases, 'test/vms/search_detail_browser.mjs');
    }
    assert.deepEqual(runs.map(run => run.feature.id),features.map(feature => feature.id));
    for (const run of runs) {
      assert.deepEqual(run.cases.map(r => r.id).sort(), run.feature.definition.uiCases.map(c => c.id).sort());
      assert(run.feature.definition.oracles.includes(run.oracle) && run.feature.files[run.oracle] === hash(path.join(root, run.oracle)));
    }
  } catch (error) {
    failures.record('action',error);
    // 예외 본문에는 인증 응답이 섞일 수 있다. 원래 예외를 유지하고 정리 전 위치와 자원만 남긴다.
    try {
      const frames = [...String(error.stack ?? '').matchAll(/(?:test\/vms|scripts\/internal)\/[a-z0-9_]+\.mjs:\d+:\d+/g)].map(m => m[0]);
      write(path.join(dir,'failure-before-cleanup.json'), {
        at:new Date().toISOString(), invocationId, frames, contexts, snapshots,
        code:['ERR_ASSERTION','ENOENT','EACCES','ETIMEDOUT','ECONNREFUSED'].includes(error.code) ? error.code : null,
        runnerPid:process.pid, runnerResources:process.resourceUsage(),
      });
      if (error.cleanup) write(path.join(dir, 'startup-cleanup.json'), error.cleanup);
    } catch { console.error('Failed to preserve failure metadata before cleanup'); }
  } finally {
    try { await close(); }
    catch (error) { failures.record('cleanup',error); }
  }
  failures.finish(rows=>write(path.join(dir,'worker-failures.json'),{invocationId,rows}));
  assert(snapshots > 0, 'no browser DOM observation before cleanup');
  configuration.observationInputs = Object.fromEntries(['observation-plan.json','sdk-probe.json','browser-events.jsonl','shutdown-before-cleanup.json','worker-cleanup.json',
    'runtime-before-actions.json',...(ids.includes(liveId)?['live-before-cleanup.json']:[]),...(plans[0]?.operator?['operator-writes.json']:[]),
    ...(channelRunner || rulesRunner ? ['operator-http.jsonl'] : []),...(rulesRunner ? ['rule-validation-matrix.json',...reviewScreens] : []),
    ...(effects ? ['rule-effects.jsonl'] : []),
    ...(shellRunner?['shell-before-cleanup.json']:[]),
    ...(clientRunner?['client_dashboard-before-cleanup.json','client_dashboard-step-0.json','client_dashboard-step-1.json','client_dashboard-http.jsonl']:[]),
    ...(dashboardRunner?['ops_dashboard-before-cleanup.json','ops_dashboard-step-0.json','ops_dashboard-step-1.json']:[]),
    ...(option==='--events'?['events-before-cleanup.json','conflict-snapshot.json','conflict-clip.json']:[]),
    ...(option==='--evidence'?['evidence-before-cleanup.json','evidence-http.jsonl']:[]),
    ...(option==='--timeline'?['timeline-before-cleanup.json']:[]),
    ...(option==='--search'?['search-before-cleanup.json','detail-before-cleanup.json','search-step-0.json','search-step-1.json',
      'search-detail-expiry.jsonl']:[]),
    ...(option==='--search-detail'?['search-before-cleanup.json','search-detail-expiry.jsonl']:[]),
    ...(supplement?['supplement-operator.json','supplement-event-post.json','supplement-event-post-wire.jsonl','supplement-event-post-resources.json',
      'supplement-event-post-dispatch-before.json','supplement-event-post-dispatch-after.json',
      'supplement-event-post-metadata-before.json','supplement-event-post-metadata-after.json',
      'supplement-review-webrtc-before.json','supplement-review-webrtc-after.json',
      'supplement-review-rtsp-before.json','supplement-review-rtsp-after.json']:[]),
    ...(usersRunner?['users-before-cleanup.json']:[]),
    ...(integrationRunner?['integrations-before-cleanup.json','integrations-step-1.json','integrations-fixture-form-1180-ko.png']:[]),
    ...(option==='--users-scenarios-integrations'?['users-direct.json']:[]),
    ...(sources ? ['source-effects.jsonl'] : []),...(recordingInput ? ['recording-before-start.json'] : [])]
    .map(file => [file,hash(path.join(dir,file))]));
  assert.deepEqual(candidate(commit), provenance);
  assert.deepEqual(verifiedBuild(binary, provenance), build);
  const retainedBuild = path.join(dir, buildReceipt);
  fs.copyFileSync(path.join(path.dirname(binary), buildReceipt), retainedBuild, fs.constants.COPYFILE_EXCL);
  assert.equal(hash(retainedBuild), build.candidateBuildSha256);
  write(path.join(dir, 'configuration.json'), configuration);
  if (option===diagnostic) {
    // 실제 판독 결과와 정리 원본만 보존한다. 부분 실행에는 기능 영수증용 PASS 파일도 만들지 않는다.
    assert.deepEqual(runs.map(row=>row.feature.id),['SRC-022']);
    write(path.join(dir,'diagnostic.json'),{...provenance,invocationId,option,cases:runs[0].cases});
    return;
  }
  for (const {feature, cases, oracle, samples} of runs) {
    const checks = {};
    for (const [kind, data] of Object.entries(samples)) {
      checks[kind] = {result:'PASS', expected:expectationsForArea(feature.definition,area)[kind], observed:JSON.stringify(data),
        oracle, oracleSha256:feature.files[oracle]};
    }
    write(path.join(dir, artifactName(feature.id, 'observations.json')), {
      featureId:feature.id, invocationId, area, mode, fixture:false, result:'PASS', checks, cases});
    write(path.join(dir, artifactName(feature.id, 'execution.json')), {files:feature.files, expect:expectationsForArea(feature.definition,area),
      binary:build.binary, sdk:build.sdk, platform:[os.platform(), os.release(), os.arch()].join(' '), ...provenance});
  }
}

// 재검증용 결속은 소유 worker까지만 전달한다. 브라우저와 제품의 환경은 별도로 거른다.
export function workerEnvironment(source) {
  const allowed = ['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TMPDIR', 'DISPLAY', 'XAUTHORITY',
    'SDKROOT', 'DEVELOPER_DIR', 'MACOSX_DEPLOYMENT_TARGET', 'MEDIA_SERVER_TEST_SDK_VERSION',
    'MEDIA_SERVER_PLAYWRIGHT_MODULE_PATH', 'CODEX_PRIMARY_RUNTIME_PLAYWRIGHT_PATH', 'CHROME_PATH',
    'MEDIA_SERVER_FOCUSED_SDK_RECEIPT','MEDIA_SERVER_FOCUSED_SDK_SHA256'];
  return Object.fromEntries(allowed.filter(key => source[key]).map(key => [key, source[key]]));
}

// 전용 명령의 등록 목록을 직접 사용한다. Ops 검색 세션과 녹화 검색은 별개다.
export async function recordingSelection(demand, source, order) {
  const {RECORDING_UI_ACTIONS} = await import('../../scripts/internal/run_recording_ui_acceptance.mjs');
  const {plannedActions} = await import('../../scripts/internal/run_recording_search_ui_acceptance.mjs');
  assert.deepEqual({commit:demand.commit,tree:demand.tree},source);
  assert.deepEqual(demand.jobs, ['--live','--channels','--rules','--search','--client-dashboard','--ops-dashboard',
    '--review','--evidence','--events','--review-supplement','--timeline','--rule-effects','--source-read',
    '--source-media','--source-incident','--users-scenarios-integrations']);
  assert(order.some(mode=>['recording','v420-search'].includes(mode)), 'recording selection is missing');
  assert.deepEqual(demand.recording, RECORDING_UI_ACTIONS);
  assert.deepEqual(demand.search, plannedActions);
  assert.equal(new Set(RECORDING_UI_ACTIONS.map(row=>row.id)).size,31);
  assert.equal(new Set(plannedActions).size,38);
  return {recording:digest(JSON.stringify(RECORDING_UI_ACTIONS)), 'v420-search':digest(JSON.stringify(plannedActions))};
}

async function focusedPlan(scopeFile, planFile, evidenceBinary, selected, replay) {
  const plan = read(planFile);
  const source = candidate(plan.commit);
  const input = readValidationScope(scopeFile);
  // 감독자가 자식과 자원을 회수한 뒤에만 이전 원본을 다시 읽는다. 예약 전과 공식 판독에는 전달하지 않는다.
  assert(input.approval120==null,'mixed focused and official ownership');
  const resolve = focusedReturn => resolveValidationScope(root,input,{focusedReturn});
  const scope = replay === undefined ? resolve() :
    withFocusedReturn(root,planFile,plan,selected,source,scopeFile,input,JSON.parse(replay),resolve);
  assert.equal(source.tree, plan.tree);
  assert.equal(scope.source.headCommit, source.commit);
  assert.equal(scope.source.tree, source.tree);
  assert.match(scope.source.release?.ref ?? '', /^refs\/heads\/[A-Za-z0-9._/-]+$/, 'focused release branch is missing');
  const registry = currentRegistry(root);
  const modes = new Set(plan.order);
  assert.equal(modes.size, plan.order.length, 'duplicated focused selection');
  const independent=/^user-(media|cameras|people|rules|incidents|dashboard|access)$/.test(selected);
  if(independent){
    const {criteria}=await import('./user_path.mjs');
    criteria(path.dirname(planFile),selected);
  }
  if (independent||['webrtc-va-metadata','safe-029','duration-screens','src-004'].some(m=>modes.has(m))) {
    // 진단은 공식 UI 선택이나 전용 녹화와 묶지 않는다. 빌드의 원출처도 바꾸지 않는다.
    assert.deepEqual(plan.order,[selected]);
    assert.equal(selected,plan.order[0]);
    assert.deepEqual(plan.roleActionPlans,{});
    const canonical=path.join(root,'build-gst-onnx/media_server');
    const profile=read(path.join(path.dirname(planFile),'official-build-inputs.json'));
    const product=independent||['duration-screens','src-004'].includes(selected)?path.join(profile.buildDirectory,'media_server'):canonical;
    assert.equal(evidenceBinary,product);
    if(product!==canonical){
      assert.equal(path.dirname(path.dirname(profile.buildDirectory)),path.join(root,'.media_server.test/v460-vms/VMS-ACCEPTANCE'));
      assert.equal(path.basename(profile.buildDirectory),'native');
      if(!independent){
        assert.equal(profile.source.commit,source.commit);
        assert.equal(profile.source.tree,source.tree);
      }
      assert.deepEqual(profile,read(path.join(profile.buildDirectory,'official-build-inputs.json')));
    }else assert(!independent && selected!=='src-004');
    assert.equal(fs.realpathSync(product),product);
    const {commit,tree}=read(path.join(path.dirname(product),'official-build-inputs.json')).source;
    assert.match(commit,/^[0-9a-f]{40}$/);
    const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd:root,encoding:'utf8'}).trim();
    assert.equal(git('rev-parse',commit+'^{tree}'),tree);
    git('merge-base','--is-ancestor',commit,source.commit);
    // 중간 변경 뒤 원복한 경우도 검사한다. 공식 빌드의 설정과 실제 링크 입력은 감독기가 별도로 대조한다.
    assert.equal(git('rev-list','--full-history','-1',commit+'..'+source.commit,'--','.',
      ':!docs',':!scripts/internal',':!test/fixtures',':!test/vms'),'');
    assert.equal(git('rev-list','--full-history','-1',commit+'..'+source.commit,'--',
      'test/vms/official_build_profile.py','test/vms/official_build_owner.py','scripts/internal/official_sdk_child.keys'),'');
    return {source,buildSource:{commit,tree},ref:scope.source.release.ref,...nativeBuild(product),product,
      platform:[os.platform(),os.release(),os.arch()].join(' ')};
  }
  let manifests;
  if (modes.has('recording') || modes.has('v420-search')) {
    const file = path.join(path.dirname(planFile),'campaign-demand.json');
    const raw = fs.readFileSync(file);
    assert.equal(digest(raw),plan.tools['campaign-demand.json']);
    const demand = JSON.parse(raw);
    for (const [mode, actions] of Object.entries(plan.roleActionPlans)) assert.deepEqual(actions,demand.plan[mode]);
    manifests = await recordingSelection(demand,source,plan.order);
  }
  for (const mode of modes) {
    if (manifests && Object.hasOwn(manifests,mode)) continue;
    const option = '--' + mode;
    if (!options.includes(option)) {
      assert(['storage-contracts-with-440', 'ops-source-registry-api', 'response-impact'].includes(mode),
        'unknown approved focused mode ' + mode);
      continue;
    }
    const {plans} = await prepareBrowserSuite(option, registry);
    assert.deepEqual(plans.map(row => ({feature:row.feature, actions:row.cases.map(action=>action.id)})),
      plan.roleActionPlans[option], 'focused selection differs from registered primary actions');
  }
  if (manifests && Object.hasOwn(manifests,selected)) {
    const product = path.join(root,'build-gst-onnx/media_server');
    assert.equal(fs.realpathSync(product),product);
    const official = nativeBuild(product);
    return {source, buildSource:source, ref:scope.source.release.ref, ...official, product,
      manifest:manifests[selected], platform:[os.platform(),os.release(),os.arch()].join(' ')};
  }
  const build = verifiedBuild(evidenceBinary, source, plan);
  return {source, buildSource:build.buildSource ?? source, ref:scope.source.release.ref, binary:build.binary, sdk:build.sdk, prefix:build.prefix,
    platform:[os.platform(),os.release(),os.arch()].join(' '),
    changedFiles:scope.source.changedFiles, features:scope.features.map(row=>row.id)};
}

// 부모가 실제 owned-command의 exit.json과 자식 PID를 대조한 뒤 한 번만 영수증을 게시한다.
async function runOwned(binary, commit, destination, option) {
  const provenance = candidate(commit);
  verifiedBuild(binary, provenance);
  const parent = fs.realpathSync(path.dirname(path.resolve(destination)));
  const evidence = path.join(parent, path.basename(path.resolve(destination)));
  fs.mkdirSync(evidence, {mode:0o700});
  const invocationId = randomUUID().replaceAll('-', '');
  const dir = path.join(evidence, id, invocationId);
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  const env = workerEnvironment(process.env);
  const log = fs.openSync(path.join(dir, 'runner.log'), 'wx', 0o600);
  try {
    const command = [process.execPath,path.join(root,runner),'--owned-worker',binary,commit,dir,invocationId,...(option ? [option] : [])];
    execFileSync('python3', ['-IB', path.join(root, 'scripts/internal/official_run.py'), 'owned-command',dir,...command],
    {cwd:root, env, stdio:['ignore', log, log]});
  } catch (error) {
    console.error('Owned browser exit', error.status, 'log', path.join(dir, 'runner.log'));
    throw error;
  } finally { fs.closeSync(log); }
  const artifact = name => ({file:[id, invocationId, name].join('/'), sha256:hash(path.join(dir, name))});
  const outcome = read(path.join(dir, 'exit.json'));
  const producer = read(path.join(dir, 'identity.json'));
  const configuration = read(path.join(dir, 'configuration.json'));
  assert.equal(configuration.selection,option??null,'parent and worker suite differ');
  assert.deepEqual(configuration.ids,await runIds(option),'parent and worker scope differ');
  assert(producer.id === invocationId && producer.pid === outcome.pid && producer.pgid === outcome.pgid && outcome.pgid === outcome.pid &&
    read(path.join(dir, 'pid.json')) === outcome.pid && outcome.exitCode === 0 && outcome.groupAbsent &&
    outcome.errors.length === 0 && outcome.signals.length === 0 && outcome.residualAtFinish === 0, 'owner cleanup incomplete');
  if (option===diagnostic) {
    const observed=read(path.join(dir,'diagnostic.json'));
    assert(observed.option===option && observed.invocationId===invocationId &&
      observed.commit===provenance.commit && observed.tree===provenance.tree);
    assert.deepEqual(observed.cases.map(c=>c.id),['SRC-022']);
    const originals=['identity.json','exit.json','diagnostic.json','configuration.json',buildReceipt,
      'environment-cleanup.json','worker-cleanup.json','source-effects.jsonl'];
    write(path.join(dir,'observed.json'),{invocationId,...provenance,result:'COLLECTED',option,
      artifacts:originals.map(artifact)});
    return;
  }
  if (option === '--review-supplement') {
    // 원본과 소유 종료를 함께 고정한다. 기능별 독립 판독 전에는 영수증을 발행하지 않는다.
    const files = fs.readdirSync(dir).filter(name => name.startsWith('supplement-')).sort();
    const {verifyReviewTransports}=await import('./review_supplement_browser.mjs');
    verifyReviewTransports(name=>fs.readFileSync(path.join(dir,name)));
    for (const name of ['RULE-104','EVT-061','SAFE-041','SRC-032','VMS-CHANNELS-INTAKE-READBACK',
      'operator','admin','viewer','mutation','correction-audit','boundary','catalog','admin-media',
      'viewer-dashboard','viewer-events','event-post','event-post-resources']) assert(files.includes('supplement-'+name+'.json'));
    assert(files.includes('supplement-event-post-wire.jsonl'));
    for (const file of ['supplement-operator.json','supplement-event-post.json','supplement-event-post-wire.jsonl','supplement-event-post-resources.json',
      'supplement-event-post-dispatch-before.json','supplement-event-post-dispatch-after.json',
      'supplement-event-post-metadata-before.json','supplement-event-post-metadata-after.json',
      'supplement-review-webrtc-before.json','supplement-review-webrtc-after.json',
      'supplement-review-rtsp-before.json','supplement-review-rtsp-after.json']) {
      assert.equal(artifact(file).sha256,configuration.observationInputs[file],'event POST input drift: '+file);
    }
    for (const name of ['sources','correction','intake','draft','audit','viewer-dashboard','viewer-events']) {
      const prefix = path.join(dir,'supplement-'+name);
      const screen = read(prefix+'-screen.json');
      assert.equal(screen.sha256,hash(prefix+'.png'),'screen bytes differ: '+name);
    }
    const {plans}=await prepareBrowserSuite(option,currentRegistry(root));
    const planned=read(path.join(dir,'observation-plan.json'));
    assert.deepEqual(planned,{invocationId,option,plans});
    const actions=plans.flatMap(plan=>plan.cases.map(row=>({
      ...row,feature:plan.feature,oracleSha256:plan.inputs[row.oracle],source:artifact('supplement-'+row.id+'.json'),
    })));
    // 원래 계획과 소유자가 봉인한 비공개 입력·화면·종료를 한 번 연결한다. 판정은 종료 후 독립 검토에 남긴다.
    const originals=[...files,'identity.json','exit.json','configuration.json',buildReceipt,'environment-cleanup.json'];
    for(const file of ['observation-plan.json','sdk-probe.json','browser-events.jsonl','shutdown-before-cleanup.json',
      'worker-cleanup.json','runtime-before-actions.json','recording-before-start.json']) {
      assert.equal(artifact(file).sha256,configuration.observationInputs[file],'supplement input drift: '+file);
      originals.push(file);
    }
    assert.deepEqual(read(path.join(dir,'worker-cleanup.json')),{browser:'PASS',environment:'PASS',ice:'PASS',eventPostReceiver:'PASS',cache:'PASS'});
    assert.equal(read(path.join(dir,'environment-cleanup.json')).status,'PASS');
    assert(actions.every(row=>/^[a-f0-9]{64}$/.test(row.oracleSha256)));
    write(path.join(dir,'observed.json'),{invocationId,...provenance,result:'COLLECTED',actions,artifacts:originals.map(artifact)});
    return;
  }
  for (const featureId of await runIds(option)) publishReceipt(featureId, evidence, dir, invocationId, provenance, artifact);
}

function publishReceipt(featureId, evidence, dir, invocationId, provenance, artifact) {
  const name = file => artifactName(featureId, file);
  const execution = read(path.join(dir, name('execution.json')));
  assert.equal(execution.commit, provenance.commit);
  assert.equal(execution.tree, provenance.tree);
  const observations = read(path.join(dir, name('observations.json')));
  assert.equal(observations.featureId, featureId);
  assert.equal(observations.invocationId, invocationId);
  const summary = {schema:'media-server.current-feature-ui-run.v1', featureId, invocationId, mode, fixture:false,
    result:'PASS', actualBrowserExecution:true, runner, runnerSha256:execution.files[runner],
    sourceProvenance:{commitSha:execution.commit, tree:execution.tree}, cleanup:read(path.join(dir, 'environment-cleanup.json')),
    ownerOutcomeSha256:artifact('exit.json').sha256, observationsSha256:artifact(name('observations.json')).sha256};
  write(path.join(dir, name('summary.json')), summary);
  const receipt = {schema:'media-server.current-feature-execution.v1', id:featureId, area, invocationId, mode, fixture:false,
    result:'PASS', firstFailure:null, cleanup:'PASS', actualBrowserExecution:true, ...execution,
    configuration:artifact('configuration.json').sha256, configurationArtifact:artifact('configuration.json'),
    candidateBuild:artifact(buildReceipt), identity:artifact('identity.json'), summary:artifact(name('summary.json')),
    outcome:artifact('exit.json'), observations:artifact(name('observations.json')), cases:observations.cases,
    outcomes:Object.fromEntries(Object.entries(observations.checks).map(([kind, check]) => [kind, check.result]))};
  fs.mkdirSync(path.join(evidence, featureId), {recursive:true, mode:0o700});
  const result = path.join(evidence, featureId, area + '.json');
  write(result, receipt);
  console.log('Receipt', result, hash(result));
}

// 모듈로 계획만 읽을 때는 빌드나 소유 실행을 시작하지 않는다.
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--duration-rtsp') {
    assert.equal(args.length,4);
    const [iteration,httpPort,rtspPort] = args.slice(1).map(Number);
    assert(Number.isSafeInteger(iteration) && iteration > 0 && process.env.MEDIA_SERVER_LONGRUN_INVOCATION);
    assert.equal(String(httpPort),process.env.MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT);
    assert.equal(String(rtspPort),process.env.MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT);
    const httpBase = 'http://127.0.0.1:'+httpPort;
    const request = {get:async (url,options)=>{
      assert.equal(new URL(url).origin,httpBase);
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(options.timeout)});
      return {status:()=>response.status,json:()=>response.json()};
    }};
    const {observeReviewRtsp}=await import('./events_browser.mjs');
    const sample=await observeReviewRtsp(request,{rtspPort,httpBase},String(iteration),
      (phase,result)=>console.error(JSON.stringify({phase,result})));
    console.log(JSON.stringify({iteration,httpPort,rtspPort,sample}));
  } else if (args[0] === '--focused-plan') {
    assert([4,5,6].includes(args.length), 'supply approved scope, plan, product binary and optional reserved mode and return pins');
    console.log(JSON.stringify(await focusedPlan(...args.slice(1))));
  } else if (args[0] === '--build-candidate') {
    assert(args.length === 4 || args.length === 5, 'supply published commit, new build directory, previous CMakeCache.txt and optional jobs');
    buildCandidate(...args.slice(1));
  } else if (args[0] === '--owned-worker') {
    assert(args.length === 5 || (args.length === 6 && options.includes(args[5])));
    await runBrowser(args[1], args[2], args[3], args[4], args[5]);
  } else {
    const option = options.includes(args[0]) ? args.shift() : undefined;
    assert.equal(args.length, 3, 'supply product binary, published commit SHA, and a new private evidence directory');
    await runOwned(fs.realpathSync(args[0]), args[1], args[2], option);
  }
}
