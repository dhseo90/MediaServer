// 파일 용도: 제품 없이 최종 판독 입력, 응답 수명, 화면 판독과 비밀값 제외 경계를 검증한다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {observationPlan,supplementalPlan,checkSupplementRows,observeContext,checkPresentation,visibleState} from './ui_observation.mjs';

const bytes = file => fs.readFileSync(new URL('../../'+file,import.meta.url));
const read = file => JSON.parse(bytes(file));
const hash = file => createHash('sha256').update(bytes(file)).digest('hex');

test('registered VMS case fixtures supply the same final oracle and roles', () => {
  const definitions = read('test/fixtures/current_feature_registry.json').features
    .filter(x => x.id.startsWith('VMS-') && x.uiCases.length);
  assert(definitions.length);
  for (const definition of definitions) {
    const files = Object.fromEntries([...definition.fixtures,definition.uiCases[0].oracle].map(f => [f,hash(f)]));
    const feature = {id:definition.id,definition,files};
    assert.equal(observationPlan(feature,read,hash).cases.length,definition.uiCases.length);
    assert.throws(() => observationPlan(feature,read,() => 'changed'));
    const wrong = structuredClone(feature);
    wrong.definition.uiCases[0].role = 'unknown';
    assert.throws(() => observationPlan(wrong,read,hash));
    assert.throws(() => observationPlan(feature,() => [],hash));
    assert.throws(() => observationPlan({...feature,definition:{...definition,oracles:[]}},read,hash));
  }
});

test('request completion, cancellation and unavailable DOM survive close without credentials', async () => {
  const rows = [], context = new EventEmitter(), page = new EventEmitter();
  context.pages = () => [page];
  context.close = async () => rows.push('closed');
  page.close = async () => {};
  page.screenshot = async () => 'bytes';
  page.locator = () => ({evaluate:async () => {throw Error('private');}});
  observeContext(context,row => rows.push(row));
  const request = {method:() => 'GET',url:() => 'http://localhost/ops/api/recordings/private?session=private'};
  context.emit('request',request);
  context.emit('response',{request:() => request,status:() => 403,headers:() => ({cookie:'private'})});
  context.emit('requestfinished',request);
  context.emit('requestfailed',{method:() => 'private'});
  assert.equal(await page.screenshot(),'bytes');
  await context.close();
  assert.deepEqual(rows.slice(0,4).map(r => r.request),[1,1,1,2]);
  assert.deepEqual(rows.slice(0,4).map(r => r.event),['request','response','requestfinished','requestfailed']);
  assert.equal(rows[1].area,'/ops/api/recordings');
  assert.equal(rows[1].status,403);
  assert.deepEqual(rows.slice(4).map(r => r.stage ?? r),['screenshot','context-close','closed']);
  assert.equal(rows[5].state,null);
  assert(!JSON.stringify(rows).includes('private'));
});

test('wrong viewport, language, theme or obscured representative content fails', async () => {
  const state = {width:320,language:'ko',theme:'dark',visible:true};
  const check = patch => checkPresentation({evaluate:async () => ({...state,...patch})},320,'ko','dark');
  await check({});
  for (const patch of [{width:390},{language:'en'},{theme:'light'},{visible:false}]) await assert.rejects(check(patch));
});

test('DOM projection keeps measurements and drops arbitrary displayed values', () => {
  const node = {tagName:'TD',innerText:'private',getClientRects:() => [1],
    getBoundingClientRect:() => ({x:0,y:0,width:60,height:20}),scrollWidth:80,clientWidth:60,scrollHeight:20,clientHeight:20};
  const document = {documentElement:{lang:'ko',dataset:{theme:'dark'},scrollWidth:320,clientWidth:320},
    querySelectorAll:selector => selector.startsWith('button') ? [node] : []};
  const result = Function('document','getComputedStyle','innerWidth','innerHeight','return ('+visibleState+')()')(
    document,() => ({visibility:'visible',fontSize:'14px'}),320,800);
  assert.deepEqual(result.items[0].overflow,[20,0]);
  assert.equal(result.items[0].characters,7);
  assert(!JSON.stringify(result).includes('private'));
});

test('supplement preserves the registered action, both oracles and every observation', () => {
  const c = {id:'A',role:'operator',route:'/ops/rules',control:'#editor',action:'read',oracle:'read'};
  const feature = {id:'A',reviewed:true,coverageComplete:true,files:{read:'a',effect:'b',fixture:'c'},
    definition:{uiCases:[c],runners:['effect'],fixtures:['fixture'],oracles:['read','effect'],areas:['actual-ui']}};
  const lookup = file => feature.files[file];
  assert.deepEqual(supplementalPlan(feature,'effect',lookup).inputs,feature.files);
  assert.throws(() => supplementalPlan({...feature,reviewed:false},'effect',lookup));
  assert.throws(() => supplementalPlan(feature,'other',lookup));
  for (const file of Object.keys(feature.files)) {
    assert.throws(() => supplementalPlan(feature,'effect',name => name === file ? 'changed' : lookup(name)));
  }
  const row = {...c,result:'PASS',oracleSha256:'a',normal:{saved:true},error:{writes:0},boundary:{restored:true}};
  checkSupplementRows(feature,[row]);
  for (const patch of [{role:'admin'},{route:'/ops'},{oracleSha256:'b'},{result:'NOT_RUN'},{error:{}},{boundary:null}]) {
    assert.throws(() => checkSupplementRows(feature,[{...row,...patch}]));
  }
  assert.throws(() => checkSupplementRows(feature,[row,row]));
});

test('response inspection binds unprojected bytes without recording sensitive values', async () => {
  const {registeredResponseFields,inspectRegisteredResponse} =
    await import('../../scripts/internal/v390_ui_native_adapter.mjs');
  const fields = ['tokenHash','rawEvidenceIncluded'];
  for (const error of ['응답에서 제외 (tokenHash, rawEvidenceIncluded)',
    '응답에서 제외: tokenHash, rawEvidenceIncluded','응답에서 제외할 필드 tokenHash, rawEvidenceIncluded.']) {
    assert.deepEqual(registeredResponseFields(error),fields);
  }
  const inspect = (type,text) => inspectRegisteredResponse({
    headers:()=>({'content-type':type}),body:async()=>Buffer.from(text),
  },fields);
  const text = '{"nested":{"tokenHash":"private-value","rawEvidenceIncluded":false}}';
  const result = await inspect('application/json; charset=utf-8',text);
  assert.deepEqual(result.matches,['tokenHash']);
  assert.equal(result.sha256,createHash('sha256').update(text).digest('hex'));
  assert(!JSON.stringify(result).includes('private-value'));
  assert.deepEqual((await inspect('text/html','<script type="application/json">'+text+'</script>')).matches,['tokenHash']);
  await assert.rejects(inspect('application/json','{'));
  assert.equal(await inspect('video/mp4',''),null);
});
