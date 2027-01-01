#!/usr/bin/env node
import { readWebRtcHttpServerBundle } from "./webrtc_http_server_source_bundle.mjs";
// 파일 용도: 현행 ops-users-access-workspace 소스·문서 연결을 정적으로 확인한다. CLI 이름은 호환용이다.
import fs from 'node:fs';
import {validateUiWorkspaceDocumentation} from './documentation_contract_lib.mjs';

const checks = [];
const read = path => fs.readFileSync(path, 'utf8');
const source = readWebRtcHttpServerBundle(read) + read('src/ingress/product_ui_auth_pages.cpp');
const auth = read('src/ingress/http_auth.cpp');
const css = read('frontend/src/users.css');
const pageScript = read('src/ingress/product_ui_ops_users_script.cpp');
const inventory = read('docs/project-feature-test-inventory.md');
const stream = read('docs/stream-verification.md');
const docs = read('docs/product-shell-component-examples.md');
const server = read('server.sh');

function check(name, condition) {
  checks.push({ name, condition });
}

const documentationErrors = validateUiWorkspaceDocumentation({document: docs, kind: 'ops-users-access-workspace', inventory, verification: stream, server});
check('현행 작업 영역 계약·기능 정의·명령 연결', documentationErrors.length === 0);
for (const error of documentationErrors) console.error('[fail] ' + error);

check(
  'Ops users route exposes access workspace class and task markers',
  source.includes('ops-users-access-workspace') &&
    source.includes('data-access-workspace="task-units"') &&
    source.includes('data-testid="ops-users-page"')
);
check(
  'user lifecycle task keeps existing users table and editor hooks',
  source.includes('data-access-task="users"') &&
    source.includes('id="users-body"') &&
    source.includes('id="user-detail-panel"') &&
    source.includes('id="user-form"') &&
    source.includes('id="user-reset-password-panel"')
);
check(
  'access request task keeps public request review and approval hooks',
  source.includes('data-access-task="requests"') &&
    source.includes('id="access-requests-body"') &&
    source.includes('id="request-invite-output"') &&
    pageScript.includes('/ops/api/access-requests') &&
    pageScript.includes('/approve') &&
    pageScript.includes('/reject')
);
check(
  'invite task keeps issue/list/setup one-time token boundary',
  source.includes('data-access-task="invites"') &&
    source.includes('data-testid="ops-invites-panel"') &&
    source.includes('id="invite-create-form"') &&
    source.includes('id="invite-list-body"') &&
    source.includes('초대 링크는 발급 직후 한 번만 표시됩니다.') &&
    pageScript.includes('/ops/api/invites')
);
check(
  'role/scope task keeps assignment template controls and scope contract',
  source.includes('data-access-task="role-scope"') &&
    source.includes('data-scope-contract="role-scope-unchanged"') &&
    source.includes('id="view-assignment"') &&
    source.includes('id="apply-view-scope-template"') &&
    source.includes('id="apply-role-default-scope-template"') &&
    source.includes('id="user-scopes-input"') &&
    pageScript.includes('scopeTemplateForRole(role, selectedViewIds)')
);
check(
  'audit task keeps user audit hook',
  source.includes('data-access-task="audit"') &&
    source.includes('id="user-audit-list"') &&
    pageScript.includes("renderOpsAuditTrail('user-audit-list', 'users')")
);
check(
  'public request and invite setup routes expose access-flow markers without field renames',
  source.includes('data-access-route="request-access"') &&
    source.includes('data-access-route="invite-setup"') &&
    source.includes('data-testid="auth-access-request-form"') &&
    source.includes('data-testid="auth-invite-setup-form"') &&
    source.includes('name="viewId"') &&
    source.includes('name="token"') &&
    source.includes('name="confirm"')
);
check(
  'CSS defines responsive Ops Users / Access workspace layout',
  [
    '.ops-users-access-workspace',
    '.ops-users-access-grid',
    '#accounts-split',
    '.users-jumps',
    '@media(max-width:760px)',
    '.ops-users-request-panel',
    '.ops-users-invite-panel',
    '#user-detail-panel',
    '.ops-users-audit-panel',
  ].every(needle => css.includes(needle))
);
check(
  'auth/session/secret redaction hooks stay present',
  [
    'auth::CompleteInvitePasswordSetup',
    'auth::CreateAccessRequestFromJson',
    'auth::ApproveAccessRequest',
    'auth::RejectAccessRequest',
    'passwordHash',
    'tokenHash',
  ].every(needle => source.includes(needle) || pageScript.includes(needle) || auth.includes(needle))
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

console.log('\n== v2.2.0 Ops Users / Access Workspace summary ==');
console.log(`- pass: ${pass}`);
console.log(`- fail: ${checks.length - pass}`);
process.exit(pass === checks.length ? 0 : 1);
