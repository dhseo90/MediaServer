// 파일 용도: Test-only: 설치된 Playwright Babel AST로 실제 호출·lexical binding·함수 소유권을 판별한다.
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolvePlaywrightModule } from './v390_ui_native_adapter.mjs';
const require = createRequire(import.meta.url);
let parser;
export function parserIdentity() { return loadParser().identity; }
function loadParser() {
  if (parser) return parser;
  const { modulePath, moduleVersion } = resolvePlaywrightModule();
  const bundle = path.join(modulePath, 'lib/transform/babelBundle.js');
  const { babelParse, traverse } = require(bundle);
  if (typeof babelParse !== 'function' || typeof traverse !== 'function') throw Error('installed Playwright Babel AST unavailable');
  parser = { parse: babelParse, traverse, identity: { provider: 'installed Playwright Babel bundle', moduleVersion, bundle,
    sha256: createHash('sha256').update(fs.readFileSync(bundle)).digest('hex') } };
  return parser;
}
// 이 설치본의 babelParse는 Babel parser의 options API가 아닌 (code, filename, isModule) 래퍼다.
export function parseDialogJavaScript(code, filename, isModule, parseImpl = loadParser().parse) {
  if (typeof code !== 'string') throw new TypeError('Oracle parser code must be a string');
  if (typeof filename !== 'string' || !filename) throw new TypeError('Oracle parser filename must be a non-empty string');
  if (typeof isModule !== 'boolean') throw new TypeError('Oracle parser isModule must be a boolean');
  if (typeof parseImpl !== 'function') throw new TypeError('Oracle parser implementation must be a function');
  const ast = parseImpl(code, filename, isModule);
  if (ast?.type !== 'File' || ast.program?.type !== 'Program' || !Array.isArray(ast.program.body)) {
    throw new TypeError('Oracle parser returned an invalid Babel File/Program AST');
  }
  return ast;
}
export function isBabelSyntaxError(error) {
  return error instanceof SyntaxError && error.code === 'BABEL_PARSE_ERROR'
    && typeof error.reasonCode === 'string' && error.reasonCode.length > 0
    && Number.isInteger(error.loc?.line) && error.loc.line > 0;
}
class UnsupportedScriptRegionError extends Error {}
const memberName = n => n && (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression')
  ? (!n.computed && n.property.type === 'Identifier' ? n.property.name : n.property.type === 'StringLiteral' ? n.property.value : null) : null;
const isCall = n => n && ['CallExpression', 'OptionalCallExpression'].includes(n.type);
const literal = n => n?.type === 'StringLiteral' ? n.value : n?.type === 'TemplateLiteral' && n.expressions.length === 0 ? n.quasis.map(q => q.value.cooked).join('') : null;
const globalObject = (p, n) => n?.type === 'Identifier' && ['window', 'globalThis', 'self'].includes(n.name) && !p.scope.getBinding(n.name);

// C++ raw 문자열의 JS 바이트/원래 위치를 유지한다. C++ 삽입 표현식만 0으로 치환하며 JS 문법 오류는 FAIL이다.
export function embeddedScripts(file, source) {
  if (!file.endsWith('.cpp')) return [{ code: source, offset: 0 }];
  const masked = source.replace(/[^\n\r]/g, ' ').split('');
  const raw = [...source.matchAll(/R"([A-Za-z0-9_]*)\(([\s\S]*?)\)\1"/g)];
  for (let i = 0; i < raw.length; ++i) {
    const m = raw[i], start = m.index + 3 + m[1].length, content = m[2];
    for (let j = 0; j < content.length; ++j) masked[start + j] = content[j];
    if (i > 0) {
      const previous = raw[i - 1], end = previous.index + previous[0].length;
      const bridge = source.slice(end, m.index);
      if (/^\s*<<[\s\S]*<<\s*$/.test(bridge) && !bridge.includes(';')) masked[end] = '0';
    }
  }
  const joined = masked.join(''), scripts = [];
  for (const match of joined.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    scripts.push({ code: match[1], offset: match.index + match[0].indexOf('>') + 1 });
  }
  if (!scripts.length) throw new UnsupportedScriptRegionError('no embedded JavaScript script region');
  return scripts;
}

function allowedModal(callPath, file) {
  if (file !== 'src/ingress/product_ui_js.cpp') return false;
  const owner = callPath.getFunctionParent();
  if (!owner?.isFunctionDeclaration() || owner.node.id?.name !== 'openOpsAuditDetail') return false;
  const ownerBinding = owner.scope.parent.getBinding('openOpsAuditDetail');
  if (!ownerBinding?.constant || ownerBinding.path !== owner) return false;
  const receiver = callPath.node.callee.object;
  if (receiver.type !== 'Identifier') return false;
  const binding = callPath.scope.getBinding(receiver.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator() || binding.path.getFunctionParent() !== owner) return false;
  const init = binding.path.node.init;
  if (!isCall(init) || init.callee.type !== 'Identifier' || init.callee.name !== 'ensureOpsAuditDetailModal' || init.arguments.length) return false;
  const factory = binding.path.scope.getBinding(init.callee.name);
  if (!factory?.constant || !factory.path.isFunctionDeclaration() || factory.path.parentPath !== owner.parentPath) return false;
  const local = factory.path.scope.getBinding('dialog');
  if (!local?.path.isVariableDeclarator()) return false;
  const lookup = local.path.node.init;
  if (!isCall(lookup) || lookup.callee.name !== 'byId' || literal(lookup.arguments[0]) !== 'opsAuditDetailDialog') return false;
  const facts = new Set();
  factory.path.traverse({
    AssignmentExpression(p) {
      if (p.getFunctionParent() !== factory.path) return;
      const { left, right } = p.node;
      if (left.type === 'Identifier' && p.scope.getBinding(left.name) === local && isCall(right)
          && memberName(right.callee) === 'createElement' && right.callee.object.name === 'document'
          && !p.scope.getBinding('document') && literal(right.arguments[0]) === 'dialog') facts.add('dialog');
      if (left.object?.type !== 'Identifier' || p.scope.getBinding(left.object.name) !== local) return;
      if (memberName(left) === 'id' && literal(right) === 'opsAuditDetailDialog') facts.add('id');
      if (memberName(left) === 'className' && literal(right) === 'audit-detail-modal') facts.add('class');
      if (memberName(left) === 'innerHTML' && /<form\s+method="dialog">/.test(literal(right) || '')) facts.add('close');
    },
    ReturnStatement(p) { if (p.getFunctionParent() === factory.path && p.node.argument?.type === 'Identifier'
      && p.scope.getBinding(p.node.argument.name) === local) facts.add('return'); },
  });
  return ['dialog', 'id', 'class', 'close', 'return'].every(f => facts.has(f));
}

export function scanDialogSource(file, source, parseImpl = loadParser().parse) {
  if (typeof file !== 'string' || !file) throw new TypeError('Oracle source filename must be a non-empty string');
  if (typeof source !== 'string') throw new TypeError('Oracle source text must be a string');
  const findings = [], astTool = loadParser();
  const add = (category, pattern, node, script) => {
    const start = script.offset + node.start, end = script.offset + node.end;
    findings.push({ category, file, line: source.slice(0, start).split('\n').length, pattern,
      text: source.slice(start, end).replace(/\s+/g, ' ').slice(0, 240) });
  };
  let scripts;
  try { scripts = embeddedScripts(file, source); }
  catch (error) {
    if (!(error instanceof UnsupportedScriptRegionError)) throw error;
    return [{ category: 'source-region-error', errorKind: 'policy', file, line: 1, pattern: 'embedded JavaScript', text: error.message }];
  }
  for (const script of scripts) {
    let ast;
    try {
      ast = parseDialogJavaScript(script.code, file.endsWith('.cpp') ? file + '.inline.js' : file, false, parseImpl);
    } catch (error) {
      if (!isBabelSyntaxError(error)) throw error;
      findings.push({ category: 'parse-error', errorKind: 'syntax', errorCode: error.code, reasonCode: error.reasonCode,
        file, line: source.slice(0, script.offset).split('\n').length + error.loc.line - 1,
        pattern: 'JavaScript AST syntax error', text: error.message });
      continue;
    }
    const checkUnload = (p, handler) => {
      let callback = handler;
      if (callback.isIdentifier()) callback = callback.scope.getBinding(callback.node.name)?.path;
      if (callback?.isVariableDeclarator()) callback = callback.get('init');
      if (!callback?.isFunction()) { add('blocking-beforeunload', 'unresolved beforeunload callback', p.node, script); return; }
      let blocked = false;
      callback.traverse({
        CallExpression(q) { if (memberName(q.node.callee) === 'preventDefault') blocked = true; },
        AssignmentExpression(q) { if (memberName(q.node.left) === 'returnValue') blocked = true; },
        ReturnStatement(q) { if (q.getFunctionParent() === callback && q.node.argument && q.node.argument.type !== 'NullLiteral') blocked = true; },
      });
      if (callback.isArrowFunctionExpression() && callback.node.body.type !== 'BlockStatement') {
        // 값을 반환하는 표현식 핸들러는 정리만 수행하는 콜백이 아니다.
        blocked = true;
      }
      if (blocked) add('blocking-beforeunload', 'beforeunload confirmation', p.node, script);
    };
    const call = p => {
      const n = p.node, callee = n.callee, member = memberName(callee);
      const bareNative = callee.type === 'Identifier' && ['alert', 'confirm', 'prompt'].includes(callee.name) && !p.scope.getBinding(callee.name);
      const globalNative = ['alert', 'confirm', 'prompt'].includes(member) && globalObject(p, callee.object);
      if (bareNative || globalNative) add('native-dialog', bareNative ? callee.name : member, n, script);
      if (member === 'showModal' && !allowedModal(p, file)) add('modal-allowlist', 'unallowlisted showModal owner or receiver', n, script);
      if (member === 'addEventListener' && literal(n.arguments[0]) === 'beforeunload') checkUnload(p, p.get('arguments.1'));
    };
    astTool.traverse(ast, {
      CallExpression: call,
      OptionalCallExpression: call,
      AssignmentExpression(p) { if (memberName(p.node.left) === 'onbeforeunload') checkUnload(p, p.get('right')); },
    });
  }
  return findings;
}

export function assertCurrentDialogDocuments({ fulltest, checklist, template, clickE2e }) {
  const requireText = (text, values, label) => {
    const missing = values.filter(v => !text.includes(v));
    if (missing.length) throw Error(`${label} missing current policy: ${missing.join(', ')}`);
  };
  requireText(fulltest, ['native alert/confirm/prompt가 아니라 제품 화면 안 2회 확인', '첫 클릭에는 write POST가 없고',
    '두 번째 클릭 뒤 의도한 상태·감사 이력만 바뀌어야 한다', 'manualIntervention', 'clean automation PASS로 처리하지 않는다',
    'verify-ui-blocking-dialog-policy'], 'docs/manual-ui-fulltest.md');
  requireText(checklist, ['사용자 대신 클릭/팝업 확인이 필요하면 harness 실패와', 'manualIntervention',
    'native confirm/alert/prompt가 아니라 제품 화면 안', '첫 클릭에서 POST가', '발생하지', '않는지와',
    'verify-ui-blocking-dialog-policy'], 'docs/manual-ui-checklist.md');
  requireText(template, ['verify-ui-blocking-dialog-policy', 'blocking dialog policy'], 'docs/manual-ui-result-template.md');
  requireText(clickE2e, ['native dialog 없이 제품 화면 안 2회 확인 흐름'], 'scripts/internal/verify_ops_ui_click_e2e.mjs');
}
