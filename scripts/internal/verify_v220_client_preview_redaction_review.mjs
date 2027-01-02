#!/usr/bin/env node
import { readWebRtcHttpServerBundle } from "./webrtc_http_server_source_bundle.mjs";
// 파일 용도: 현행 client-preview-redaction-review 소스·문서 연결을 정적으로 확인한다. CLI 이름은 호환용이다.
import fs from 'node:fs';
import {validateUiWorkspaceDocumentation} from './documentation_contract_lib.mjs';
import { extractCppFunctionBlock } from './source_block_assertion_utils.mjs';

const checks = [];
const read = path => fs.readFileSync(path, 'utf8');
const source = readWebRtcHttpServerBundle(read);
const script = read('src/ingress/product_ui_client_scripts.cpp');
const css = read('src/ingress/product_ui_client_css.cpp');
const uiSmoke = read('scripts/internal/verify_ops_client_ui_smoke.mjs');
const inventory = read('docs/project-feature-test-inventory.md');
const stream = read('docs/stream-verification.md');
const docs = read('docs/product-shell-component-examples.md');
const server = read('server.sh');
const clientShellPageHtml = extractCppFunctionBlock(source, 'std::string ClientShellPageHtml(');

function check(name, condition) {
  checks.push({ name, condition });
}

const documentationErrors = validateUiWorkspaceDocumentation({document: docs, kind: 'client-preview-redaction-review', inventory, verification: stream, server});
check('현행 작업 영역 계약·기능 정의·명령 연결', documentationErrors.length === 0);
for (const error of documentationErrors) console.error('[fail] ' + error);

check(
  'Client shell exposes admin preview boundary without changing route set',
  source.includes('data-client-preview=")') &&
    source.includes('data-client-preview-boundary="admin-preview-viewer-safe"') &&
    source.includes('data-client-redaction-review="viewer-safe-no-locator-debug"') &&
    source.includes('관리자 클라이언트 미리보기') &&
    source.includes('AppendImageNavLink(out, "/client/live"') &&
    source.includes('AppendImageNavLink(out, "/client/dashboard"')
);
check(
  'Client shell renders a compact preview/redaction review strip',
  clientShellPageHtml.includes('client-preview-redaction-strip') &&
    clientShellPageHtml.includes('data-client-review="admin-preview"') &&
    clientShellPageHtml.includes('data-admin-preview-state=")') &&
    clientShellPageHtml.includes('시청자 권한 화면 미리보기')
);
if (!clientShellPageHtml.includes('client-preview-redaction-strip') ||
    !clientShellPageHtml.includes('data-admin-preview-state=")')) {
  throw new Error('CLIENT-018 exact ClientShellPageHtml admin preview readback failed');
}
const reactLive = fs.readFileSync('frontend/src/client-live/LiveWorkspace.tsx', 'utf8');
check(
  'Client live route marks viewer-safe review on source dock, event feed, and workspace',
  reactLive.includes('data-client-redaction-review="viewer-safe-no-locator-debug"') &&
    reactLive.includes('data-admin-preview-review="preview-aware"') &&
    reactLive.includes('data-viewer-redaction="source-url-hidden"') &&
    reactLive.includes('data-redaction="viewer-safe-events"') &&
    reactLive.includes('data-viewer-flow="video-first"')
);
check(
  'Client dashboard route marks viewer-safe review and copy surfaces',
  script.includes('client-viewer-dashboard') &&
    script.includes('data-viewer-flow="status-events"') &&
    script.includes('data-client-redaction-review="viewer-safe-no-locator-debug"') &&
    script.includes('data-client-copy="status"') &&
    script.includes('data-client-copy="events"')
);
check(
  'Client events route marks viewer-safe review',
  script.includes('client-viewer-events') &&
    script.includes('data-viewer-flow="events-first"') &&
    script.includes('data-client-redaction-review="viewer-safe-no-locator-debug"') &&
    script.includes('data-client-copy="events"')
);
check(
  'CSS defines compact client preview/redaction review styling',
  [
    '.client-preview-redaction-strip',
    '.client-redaction-review-chip',
    '.client-redaction-review-copy',
  ].every(needle => css.includes(needle))
);
check(
  'ops/client UI smoke forbids source locators, raw debug, and VLM/internal material',
  [
    'raw JSON',
    'debugCounters',
    'Developer URL',
    'sourceUrl',
    'rtspUrl',
    'whepUrl',
    'opsVlmProviderStatus',
    'client-live-rendered-leak',
    'client-dashboard-rendered-leak',
    'client-events-rendered-leak',
  ].every(needle => uiSmoke.includes(needle))
);
check(
  'existing S07 verifier and client redaction smoke stay wired',
  server.includes('verify-v220-client-live-redesign') &&
    server.includes('verify-ops-client-ui') &&
    server.includes('verify-v220-client-preview-redaction-review') &&
    stream.includes('verify-ops-client-ui --screenshots')
);

let pass = 0;
for (const item of checks) {
  if (item.condition) {
    pass += 1;
    console.log(`[pass] ${item.name}`);
  } else {
    console.error(`[fail] ${item.name}`);
  }
}

console.log('\n== v2.2.0 Client preview/redaction review summary ==');
console.log(`- pass: ${pass}`);
console.log(`- fail: ${checks.length - pass}`);
process.exit(pass === checks.length ? 0 : 1);
