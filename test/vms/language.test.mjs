// 파일 용도: 공통 번역 스크립트에서 DOM 변경과 사용자 언어 전환의 실행 순서를 고정한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../src/ingress/product_ui_js.cpp', import.meta.url), 'utf8');
function script(name) {
  const start = source.indexOf('const char* ' + name + '() {');
  assert(start >= 0);
  return source.slice(start).match(/return R"SCRIPT\(([\s\S]*?)\)SCRIPT";/u)[1];
}

for (const [before, after, expected] of [['ko','en','Live'], ['en','ko','라이브']]) {
  test('queued translation respects ' + before + ' → ' + after, () => {
    let saved = before, observe, change;
    const pending = [];
    const select = {dataset:{}, addEventListener(type, fn) { assert.equal(type,'change'); change = fn; }};
    const html = {dataset:{theme:'dark'}};
    const node = {nodeType:1, tagName:'BUTTON', title:'라이브', closest:()=>null,
      hasAttribute:k=>k==='title', getAttribute:k=>node[k], setAttribute:(k,v)=>{ node[k]=v; },
      querySelectorAll:()=>[]};
    const text = {nodeType:3, parentElement:node, data:'라이브'};
    const body = {nodeType:1, tagName:'BODY', closest:()=>null, hasAttribute:()=>false,
      querySelectorAll:()=>[node]};
    const document = {body, documentElement:html, querySelectorAll:()=>[select],
      createTreeWalker() { const nodes = [text]; return {nextNode(){ this.currentNode=nodes.shift() ?? null; return this.currentNode; }}; }};
    vm.runInNewContext(script('LanguageSettingsJs') + script('LanguageControlsJs') +
      '\nbindLanguageControls();', {
      document, Node:{ELEMENT_NODE:1,TEXT_NODE:3}, NodeFilter:{SHOW_TEXT:4},
      koToEn:new Map([['라이브','Live']]), translatePattern:value=>value,
      localStorage:{getItem:()=>saved,setItem:(_,v)=>{saved=v;}},
      CustomEvent:class {}, window:{dispatchEvent(){},requestAnimationFrame:fn=>pending.push(fn)},
      MutationObserver:class {constructor(fn){observe=fn;} observe(){}},
    });
    observe([{type:'childList',addedNodes:[node]}]);
    select.value = after;
    change();
    assert.equal(pending.length,1);
    pending.shift()();
    assert.deepEqual([html.lang,html.dataset.lang,select.value,saved],Array(4).fill(after));
    assert.deepEqual([text.data,node.title,html.dataset.theme],[expected,expected,'dark']);
  });
}
