// 파일 용도: Oracle 직접 회귀. 제품·Browser·Store 실행 없이 독립 입력/기대 finding을 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scanDialogSource, assertCurrentDialogDocuments, parseDialogJavaScript, isBabelSyntaxError } from './ui_blocking_dialog_oracle.mjs';
const productFile = 'src/ingress/product_ui_js.cpp';
const factory = `function ensureOpsAuditDetailModal() {
  let dialog = byId('opsAuditDetailDialog');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'opsAuditDetailDialog';
  dialog.className = 'audit-detail-modal';
  dialog.innerHTML = '<form method="dialog"><button>close</button></form>';
  return dialog;
}`;
const owner = body => `function openOpsAuditDetail(){ const dialog = ensureOpsAuditDetailModal(); ${body} }`;
const cpp = code => `std::string Script(){ return R"SCRIPT(<script>${code}</script>)SCRIPT"; }`;
const scan = (code, file = productFile) => scanDialogSource(file, file.endsWith('.cpp') ? cpp(code) : code);
const categories = rows => rows.map(r => r.category).sort();
for (const padding of [0, 899, 900, 901, 4000]) test(`positive allowed receiver with ${padding} characters`, () => {
  assert.deepEqual(scan(factory + owner(' '.repeat(padding) + 'dialog.showModal();')), []);
});
test('positive long owner with nested blocks and computed call', () => {
  assert.deepEqual(scan(factory + owner("if (true) { for(let i=0;i<1;i++){" + ' '.repeat(3000) + "dialog['showModal']();}}")), []);
});
test('positive comments, strings and template text contain fake calls', () => {
  assert.deepEqual(scan([
    "// window.alert('fake'); other.showModal();",
    "/* function openOpsAuditDetail(){ window.confirm('fake'); } */",
    "const a=\"window.prompt('fake'); other.showModal()\";",
    "const b=`other.showModal(); window.alert('fake')`;",
  ].join('\n')), []);
});
test('positive local confirm function is not the browser native function', () => {
  assert.deepEqual(scan("function confirm(){return true;} confirm(); const obj={alert(){}};obj.alert();"), []);
});
test('positive cleanup-only beforeunload, even with fake calls in comments', () => {
  assert.deepEqual(scan("window.addEventListener('beforeunload', () => { /* e.preventDefault(); */ const text='window.confirm()'; fetch('/cleanup',{method:'DELETE',keepalive:true}); });"), []);
});
for (const [name, code] of [
  ['unknown owner', factory + "function other(){ const dialog=ensureOpsAuditDetailModal(); dialog.showModal(); }"],
  ['name only without correct receiver', factory + "function openOpsAuditDetail(){ const dialog=otherFactory(); dialog.showModal(); }"],
  ['shadowed receiver in nested block', factory + owner("{ const dialog=otherFactory();dialog.showModal(); }")],
  ['nested function with same name', factory + "function outer(){" + owner('dialog.showModal();') + "}"],
  ['nested callback cannot inherit owner permission', factory + owner("const callback=()=>dialog.showModal();callback();")],
  ['receiver reassigned', factory + "function openOpsAuditDetail(){ let dialog=ensureOpsAuditDetailModal();dialog=otherFactory();dialog.showModal(); }"],
  ['allowed name appears only in string', "function other(){const note='openOpsAuditDetail opsAuditDetailDialog audit-detail-modal';other.showModal();}"],
  ['factory changed to non-dialog element', factory.replace("createElement('dialog')","createElement('div')") + owner('dialog.showModal();')],
  ['factory lacks dialog close form', factory.replace('method="dialog"','method="post"') + owner('dialog.showModal();')],
  ['factory is shadowed by parameter', factory + "function openOpsAuditDetail(ensureOpsAuditDetailModal){const dialog=ensureOpsAuditDetailModal();dialog.showModal();}"],
]) test('negative ' + name, () => assert.deepEqual(categories(scan(code)), ['modal-allowlist']));
test('negative identical owner from unallowlisted source file', () => {
  assert.deepEqual(categories(scan(factory + owner('dialog.showModal();'), 'other.cpp')), ['modal-allowlist']);
});
for (const code of ["window.alert('bad')", "confirm('bad')", "window['prompt']('bad')", "globalThis.confirm('bad')", "const text=`result ${window.confirm('bad')}`"]) {
  test('negative native blocking call: ' + code, () => assert.deepEqual(categories(scan(code)), ['native-dialog']));
}
for (const body of ["event.preventDefault();", "event.returnValue='';", "return 'stay';"]) {
  test('negative beforeunload: ' + body, () => {
    assert.deepEqual(categories(scan(`window.addEventListener('beforeunload', event => {${' '.repeat(2500)}${body}});`)), ['blocking-beforeunload']);
  });
}
test('negative property beforeunload handler', () => {
  assert.deepEqual(categories(scan("window.onbeforeunload = event => { event.returnValue='stay'; };")), ['blocking-beforeunload']);
});
test('negative allowed modal and forbidden calls coexist without suppressing findings', () => {
  const code=factory+owner("dialog.showModal();window.confirm('bad');")+"function other(){other.showModal();}";
  assert.deepEqual(categories(scan(code)), ['modal-allowlist','native-dialog']);
});
test('negative malformed JavaScript fails closed', () => {
  const findings = scan('function broken( {');
  assert.deepEqual(categories(findings), ['parse-error']);
  assert.equal(findings[0].errorKind, 'syntax');
  assert.equal(findings[0].errorCode, 'BABEL_PARSE_ERROR');
  assert.equal(findings[0].reasonCode, 'UnexpectedToken');
});
test('positive C++ insertion preserves AST and original line mapping', () => {
  const code='out << R"JS(<script>\nconst value=)JS" << value << R"JS(;\nwindow.alert(value);\n</script>)JS";';
  const rows=scanDialogSource('insertion.cpp',code);assert.deepEqual(categories(rows),['native-dialog']);assert.equal(rows[0].line,3);
});
const read = p => fs.readFileSync(new URL('../../'+p, import.meta.url),'utf8');
const docs={fulltest:read('docs/manual-ui-fulltest.md'),checklist:read('docs/manual-ui-checklist.md'),template:read('docs/manual-ui-result-template.md'),clickE2e:read('scripts/internal/verify_ops_ui_click_e2e.mjs')};
test('positive current normative documents without historical wording', () => {
  assert(!docs.fulltest.includes('테스트 harness FAIL'));assert.doesNotThrow(()=>assertCurrentDialogDocuments(docs));
});
test('negative historical wording alone cannot satisfy current policy', () => {
  assert.throws(()=>assertCurrentDialogDocuments({...docs,fulltest:'테스트 harness FAIL 위험 action은 제품 화면 안 2회 확인 상태 첫 클릭에는 write POST verify-ui-blocking-dialog-policy'}),/missing current policy/);
});
for (const [document, text] of [['fulltest','첫 클릭에는 write POST가 없고'],['fulltest','두 번째 클릭 뒤 의도한 상태·감사 이력만 바뀌어야 한다'],['fulltest','clean automation PASS로 처리하지 않는다'],['checklist','사용자 대신 클릭/팝업 확인이 필요하면 harness 실패와']]) {
  test('negative required current policy removed: '+text,()=> assert.throws(()=>assertCurrentDialogDocuments({...docs,[document]:docs[document].replace(text,'REMOVED')}),/missing current policy/));
}

// 추가 회귀: 원래 38개는 그대로 두고 parser API/engine failure를 별도 검증한다.
test('parser-contract normal script returns Babel File/Program', () => {
  const ast=parseDialogJavaScript('const answer = 42;', 'fixture.js', false);
  assert.equal(ast.type,'File');assert.equal(ast.program.type,'Program');assert.equal(ast.program.body[0].type,'VariableDeclaration');
});
test('parser-contract module source returns ImportDeclaration', () => {
  const ast=parseDialogJavaScript("import value from './value.js'; export {value};", 'fixture.mjs', true);
  assert.equal(ast.program.body[0].type,'ImportDeclaration');assert.equal(ast.program.body[1].type,'ExportNamedDeclaration');
});
test('parser-contract script/module flags are booleans forwarded unchanged', () => {
  const calls=[], stub=(...args)=>{calls.push(args);return {type:'File',program:{type:'Program',body:[]}};};
  for(const moduleFlag of [false,true])parseDialogJavaScript('void 0;', 'fixture.js', moduleFlag,stub);
  assert.deepEqual(calls,[['void 0;','fixture.js',false],['void 0;','fixture.js',true]]);
});
for(const [name,args,pattern] of [
  ['filename object',['void 0;',{},false],/filename/],
  ['code object',[{},'fixture.js',false],/code/],
  ['module flag string',['void 0;','fixture.js','script'],/isModule/],
])test('parser-contract invalid '+name+' fails as API TypeError',()=>{
  assert.throws(()=>parseDialogJavaScript(...args),e=>e instanceof TypeError && pattern.test(e.message) && !isBabelSyntaxError(e));
});
for(const error of [new TypeError('parser API misuse'),new Error('unexpected engine failure'),new SyntaxError('internal SyntaxError without Babel grammar metadata')]) {
  test('parser-contract engine error propagates: '+error.message,()=>{
    assert.throws(()=>scanDialogSource('fixture.js','const ok=1;',()=>{throw error;}),e=>e===error && !isBabelSyntaxError(e));
  });
}
test('parser-contract TypeError cannot impersonate a Babel syntax error',()=>{
  const error=Object.assign(new TypeError('API bug'),{code:'BABEL_PARSE_ERROR',reasonCode:'UnexpectedToken',loc:{line:1}});
  assert.equal(isBabelSyntaxError(error),false);
  assert.throws(()=>scanDialogSource('fixture.js','const ok=1;',()=>{throw error;}),e=>e===error);
});
test('parser-contract unexpected AST shape fails as engine error',()=>{
  assert.throws(()=>scanDialogSource('fixture.js','const ok=1;',()=>null),e=>e instanceof TypeError && /AST/.test(e.message));
});
test('parser-contract real malformed syntax has Babel grammar identity',()=>{
  assert.throws(()=>parseDialogJavaScript('function broken( {','broken.js',false),e=>isBabelSyntaxError(e) && e.reasonCode==='UnexpectedToken');
});
test('parser-contract source extraction rejection is a distinct policy result',()=>{
  const rows=scanDialogSource('empty.cpp','int main(){}');assert.deepEqual(categories(rows),['source-region-error']);assert.equal(rows[0].errorKind,'policy');
});
test('AST-binding variable-bound function expression cleanup is valid',()=>{
  assert.deepEqual(scan("const cleanup=function(){fetch('/cleanup',{method:'DELETE',keepalive:true});};window.addEventListener('beforeunload',cleanup);"),[]);
});
test('AST-binding variable-bound function expression blocking handler is rejected',()=>{
  assert.deepEqual(categories(scan("const handler=function(event){event.preventDefault();};window.addEventListener('beforeunload',handler);")),['blocking-beforeunload']);
});
test('AST-binding variable-bound arrow blocking handler is rejected',()=>{
  assert.deepEqual(categories(scan("const handler=event=>{event.returnValue='stay';};window.addEventListener('beforeunload',handler);")),['blocking-beforeunload']);
});
for(const code of ["const openOpsAuditDetail=function(){const dialog=ensureOpsAuditDetailModal();dialog.showModal();};","const openOpsAuditDetail=()=>{const dialog=ensureOpsAuditDetailModal();dialog.showModal();};"]) {
  test('AST-binding unapproved function form does not inherit named declaration permission: '+code,()=>{
    assert.deepEqual(categories(scan(factory+code)),['modal-allowlist']);
  });
}
test('AST-binding fake allowed owner in comment cannot authorize real unknown call',()=>{
  assert.deepEqual(categories(scan('/* openOpsAuditDetail opsAuditDetailDialog audit-detail-modal */ function other(){ other.showModal(); }')),['modal-allowlist']);
});
