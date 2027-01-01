// 파일 용도: 운영 화면의 시나리오 초안, 저장 실패 복구, 채널 적용과 재진입을 실제 저장값과 대조한다.
import assert from 'node:assert/strict';
import {consoleAppearance} from './ui_observation.mjs';
import {revealRule} from './management_browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { roleContext } from './live_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./scenarios_cases.json', import.meta.url)));
const sourceId = '9621';
const viewId = '9622';
const file = 'sample_h264_video_only.mp4';
const catalog = '/ops/api/rules/catalog';
const views = '/ops/api/views';
const save = '#opsRulesComposerSave';
const edit = '#opsRulesComposerSave:enabled';
const threshold = '#opsEventRuleZoneThresholdInput';
const polygon = [{x:0.2,y:0.22},{x:0.8,y:0.22},{x:0.8,y:0.78},{x:0.2,y:0.78}];

export function validateScenarioCases(feature) {
  assert.deepEqual(cases,feature.definition.uiCases);
  assert.equal(cases.length,1);
  assert.equal(cases[0].id,'VMS-SCENARIOS-APPLY');
}

async function read(request,url) {
  const response = await request.get(url,{maxRedirects:0});
  assert.equal(response.status(),200);
  return response.json();
}

async function seed(request,base) {
  const source = {sourceId,displayName:'Queue camera',kind:'file',file,enabled:true};
  const view = {sourceId,viewId,displayName:'Queue view',enabled:true,allowedOverlayModes:['raw','va-overlay'],
    showDashboard:true,showEvents:false,showMetadataSummary:false,maxTiles:2,clientGroups:['North Wing']};
  for (const [endpoint,data] of [['/ops/api/sources',source],[views,view]]) {
    assert.equal((await request.post(base + endpoint,{data,maxRedirects:0})).status(),201);
  }
}

async function appearance(page,width,language,theme) {
  await page.setViewportSize({width,height:900});
  const shell = width <= 860 ? 'compact' : 'wide';
  const header = page.locator('header.app-chrome[data-vms-shell="' + shell + '"]');
  await header.waitFor();
  await consoleAppearance(page,language,theme);
}

async function layout(page,control,dir,name) {
  await control.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
  const box = await control.evaluate(node => {
    const root = document.documentElement;
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width/2,rect.y + rect.height/2);
    return {width:innerWidth,language:root.lang,theme:root.dataset.theme,overflow:root.scrollWidth-root.clientWidth,
      left:rect.left,right:rect.right,reachable:node.contains(hit)};
  });
  assert(box.overflow <= 1 && box.left >= -1 && box.right <= box.width + 1 && box.reachable,JSON.stringify(box));
  await page.screenshot({path:path.join(dir,name + '.png')});
  return box;
}

async function progress(page,state) {
  const notice = page.locator('[data-rule-save-progress][data-state="' + state + '"]');
  await notice.waitFor();
  return notice;
}

async function commitForm(page) {
  await page.locator(save).click();
  await progress(page,'complete');
  await page.locator(edit).waitFor();
}

function fields(actual,expected) {
  for (const [key,value] of Object.entries(expected)) assert.deepEqual(actual[key],value,key);
}

// 제품의 프리셋 계산 함수를 호출하지 않고 기본 시나리오별 조건과 좌표 유형을 직접 비교한다.
async function drafts(page,apply,dir) {
  await revealRule(apply);
  const classes = page.locator('#opsScenarioBuilderClasses');
  const error = page.locator('[data-scenario-error]');
  for (const value of ['', 'person, unknown-object']) {
    await classes.fill(value);
    await error.waitFor();
    assert((await error.innerText()).trim());
    assert.equal(await classes.inputValue(),value);
    assert(await apply.isDisabled());
  }
  await classes.fill('person');
  await error.waitFor({state:'hidden'});
  const type = page.locator('#opsScenarioBuilderType');
  await page.locator('#opsScenarioBuilderPreset').selectOption('default');
  const defaults = {
    'intrusion-dwell':{candidateTimeMs:2000,dwellTimeMs:10000},
    're-entry':{reEntryMode:'same-zone',reEntryWindowMs:10000},
    'wrong-direction':{allowedDirection:'forward',cooldownMs:5000},
    'intrusion-after-line-crossing':{maxDelayAfterCrossingMs:10000,dwellTimeMs:3000},
    loitering:{minDwellTimeMs:30000,maxMovementRadius:0.08,minTrajectoryPoints:4},
    'zone-occupancy':{occupancyThreshold:4,minDwellTimeMs:7000}
  };
  const summary = page.locator('[data-scenario-summary]');
  const summaries = new Set();
  for (const [kind,expected] of Object.entries(defaults)) {
    await type.selectOption(kind);
    const title={'intrusion-dwell':'침입 후 체류','re-entry':'재진입','wrong-direction':'역방향 이동',
      'intrusion-after-line-crossing':'선 통과 후 침입',loitering:'배회','zone-occupancy':'구역 점유'}[kind];
    await summary.filter({hasText:title}).waitFor();
    assert.doesNotMatch(await page.locator('#rule-drafts').innerText(),/payload|preset|geometry|\bms\b/i);
    const draft = JSON.parse(await page.locator('#opsScenarioBuilderDraft').textContent());
    assert.equal(draft.ruleKind,'scenario');
    assert.deepEqual(draft.analysis.classes,['person']);
    assert.equal(draft.event.type,kind);
    assert.equal(draft.event.region.type,kind === 'wrong-direction' ? 'line' : 'polygon');
    if (kind === 'wrong-direction') assert.equal(draft.event.region.direction,'forward');
    fields(draft.scenario,{type:kind,presetId:'default',enabled:true,...expected});
    const text = await summary.innerText();
    assert.match(text,/[가-힣]/);
    summaries.add(text);
  }
  assert.equal(summaries.size,6);
  await page.locator('#opsScenarioBuilderPreset').selectOption('doorway');
  assert.match(await apply.innerText(),/[가-힣]/);
  const narrow = await layout(page,apply,dir,'scenarios-builder-320');
  await appearance(page,390,'en','dark');
  await revealRule(apply);
  await page.waitForFunction(() => {
    const text = document.querySelector('[data-scenario-summary]')?.innerText || '';
    const label = document.querySelector('#opsScenarioBuilderApply')?.innerText || '';
    return /occupancy threshold/i.test(text) && /doorway/i.test(text) && !/[가-힣]/.test(text + label);
  });
  assert.match(await apply.innerText(),/apply/i);
  const conditions = await summary.innerText();
  assert.match(conditions,/Occupancy threshold\s+3\b/i);
  assert.match(conditions,/Minimum dwell\s+3 s/i);
  assert.match(conditions,/Cooldown\s+8 s/i);
  const mobile = await layout(page,summary,dir,'scenarios-summary-390');
  await apply.click();
  await page.locator(threshold).waitFor();
  await revealRule(apply);
  await error.filter({hasText:/close/i}).waitFor();
  assert(await apply.isDisabled());
  await page.locator("#rule-drafts > summary").click();
  return {narrow,mobile,types:Object.keys(defaults)};
}

async function form(page,count) {
  const expected = {ModeSelect:'scenario',TypeSelect:'zone-occupancy',PresetSelect:'doorway',
    ConfidenceInput:'0.32',ZoneThresholdInput:String(count),ZoneDwellInput:'3000',CooldownInput:'8000'};
  for (const [key,value] of Object.entries(expected)) {
    assert.equal(await page.locator('#opsEventRule' + key).inputValue(),value,key);
  }
  const selected = page.locator('#opsEventRuleClassChecks input:checked');
  assert.deepEqual(await selected.evaluateAll(nodes => nodes.map(node => node.value)),['person']);
}

function occupancy(item,count) {
  assert.equal(item.ruleKind,'scenario');
  assert.deepEqual(item.analysis.classes,['person']);
  assert.equal(item.event.type,'zone-occupancy');
  assert(Math.abs(item.event.minConfidence - 0.32) < 0.00001);
  fields(item.event.region,{type:'polygon',points:polygon});
  fields(item.scenario,{type:'zone-occupancy',enabled:true,presetId:'doorway',targetClasses:['person'],
    occupancyThreshold:count,minDwellTimeMs:3000,cooldownMs:8000});
}

function record(items,id) {
  const found = items.filter(item => item.id === id);
  assert.equal(found.length,1);
  return found[0];
}

// 변경 PUT 한 건만 전달 전에 실패시킨다. 검사 측 API 조회와 화면이 직접 수행한 재조회를 따로 판정한다.
async function recover(page,base,id,dir) {
  const request = page.context().request;
  const stored = async () => record((await read(request,base + catalog)).rules,id);
  const original = await stored();
  occupancy(original,3);
  await page.locator(edit).waitFor();
  await page.locator(threshold).fill('5');
  const attempts = [];
  await page.route(base + '/lab/analysis/rules/' + id,async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) return route.fulfill({status:503,json:{error:'Template unavailable'}});
    return route.fallback();
  });
  await page.locator(save).click();
  await progress(page,'retry');
  assert(await page.locator(save).isDisabled());
  assert.deepEqual(await stored(),original);
  const retry = page.locator('[data-rule-retry]');
  const mobile = await layout(page,retry,dir,'scenarios-retry-390');
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === base + catalog && r.request().method() === 'GET'),
    retry.click()
  ]);
  assert.equal(response.status(),200);
  occupancy(record((await response.json()).rules,id),3);
  const notice = await progress(page,'error');
  assert.match(await notice.innerText(),/No change was saved/i);
  await form(page,5);
  assert(await page.locator(save).isEnabled());
  assert.equal(attempts.length,1);
  await commitForm(page);
  assert.equal(attempts.length,2);
  assert.deepEqual(attempts[1],attempts[0]);
  occupancy(attempts[1],5);
  occupancy(await stored(),5);
  return {interrupted:503,attempts:attempts.length,oldThreshold:3,savedThreshold:5,mobile};
}

async function link(page,base,ids) {
  await page.goto(base + cases[0].route + '#channel=' + sourceId);
  await page.reload();
  await page.locator('[data-rules-channel="' + sourceId + '"]').waitFor();
  await page.locator('#opsAddVaRuleBtn').click();
  await page.locator('#opsCreateVaRuleBtn[aria-disabled="false"]').click();
  assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),sourceId);
  await page.locator('#opsVaRuleTemplateSeedSelect').selectOption(ids.template);
  await page.locator('#opsVaRuleProfileSelect').selectOption(ids.profile);
  await page.locator('#opsVaRuleNameInput').fill('Queue occupancy');
  const rule = await page.locator('#opsVaRuleIdInput').inputValue();
  assert(rule);
  await commitForm(page);
  return rule;
}

async function reopen(page,base,ids,dir) {
  await page.goto(base + cases[0].route);
  await appearance(page,1600,'en','light');
  await page.reload();
  const request = page.context().request;
  const records = await read(request,base + catalog);
  occupancy(record(records.rules,ids.template),5);
  const rule = record(records.vaRules,ids.rule);
  occupancy(rule,5);
  fields(rule.source,{kind:'file',file});
  assert.equal(rule.templateStart.ruleId,ids.template);
  assert.equal(rule.analysis.profileId,ids.profile);
  fields(rule.binding,{urlMode:'vaRule=' + ids.rule,sourceLocked:true,sourceOverrideAllowed:false});
  const view = (await read(request,base + views)).views.find(item => item.viewId === viewId);
  fields(view,{sourceId,defaultRuleId:ids.rule,allowedRuleIds:[ids.rule],maxTiles:2,clientGroups:['North Wing']});
  assert.deepEqual([...view.allowedOverlayModes].sort(),['raw','va-overlay','va-rule']);

  await page.locator('#opsAddEventRuleBtn').click();
  const open = page.locator('[data-ops-rule-action="view-event-template"][data-ops-rule-id="' + ids.template + '"]');
  const note = page.locator('#opsEventRuleRows tr').filter({has:open}).locator('.ops-rule-note')
    .filter({hasText:/Threshold\s+5\b/i});
  await revealRule(note);
  await note.waitFor();
  const condition = await note.innerText();
  assert.match(condition,/Dwell\s+(?:3\s*s|3000\s*ms)\b/i);
  assert.match(condition,/Cooldown\s+(?:8\s*s|8000\s*ms)\b/i);
  const desktop = await layout(page,open,dir,'scenarios-conditions-1600');
  await open.click();
  await page.locator(edit).waitFor();
  await form(page,5);
  await page.locator('#opsAddVaRuleBtn').click();
  await page.locator('[data-ops-rule-action="view-va"][data-ops-rule-id="' + ids.rule + '"]').click();
  await page.locator(edit).waitFor();
  assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),sourceId);
  assert.equal(await page.locator('#opsVaRuleTemplateSeedSelect').inputValue(),ids.template);
  assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),ids.profile);
  const overlay = page.locator('#opsVaRuleGeometryPreview');
  await overlay.scrollIntoViewIfNeeded();
  const shape = overlay.locator('.ops-geometry-polygon');
  await shape.waitFor();
  const points = await shape.evaluate(node => {
    const box = node.ownerSVGElement.getBoundingClientRect();
    return Array.from(node.points,point => {
      const pixel = point.matrixTransform(node.getScreenCTM());
      return {x:(pixel.x-box.x)/box.width,y:(pixel.y-box.y)/box.height};
    });
  });
  assert.equal(points.length,polygon.length);
  for (const [index,point] of points.entries()) {
    assert(Math.abs(point.x-polygon[index].x) < 0.01 && Math.abs(point.y-polygon[index].y) < 0.01);
  }
  assert.deepEqual(await overlay.locator('.ops-geometry-point text:visible').allTextContents(),['1','2','3','4']);
  await page.screenshot({path:path.join(dir,'scenarios-channel-1600.png')});
  return {desktop,condition,points};
}

export async function checkScenarios(browser,{runtime},feature,isolateContext,dir) {
  const [test] = cases;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const {context,blocked} = await roleContext(browser,runtime,test.role,isolateContext);
  const errors = [];
  try {
    await seed(context.request,base);
    const page = await context.newPage();
    page.on('pageerror',error => errors.push(error.name));
    await page.goto(base + test.route + '#channel=' + sourceId);
    await page.locator('[data-rules-channel="' + sourceId + '"]').waitFor();
    await page.locator('#opsAddProfileBtn').click();
    await page.locator('#opsCreateProfileBtn').click();
    await commitForm(page);
    const profile = await page.locator('#opsProfileIdInput').inputValue();
    await page.locator('#opsRulesComposerClose').click();
    await appearance(page,320,'ko','light');
    const writes = [];
    page.on('request',request => {
      const url = new URL(request.url());
      if (request.method() === 'PUT' && url.pathname.startsWith('/lab/analysis/rules/')) {
        writes.push(request.postDataJSON());
      }
    });
    const boundary = await drafts(page,page.locator(test.control),dir);
    assert.deepEqual(writes,[]);
    await form(page,3);
    const template = await page.locator('#opsEventRuleIdInput').inputValue();
    assert(profile && template);
    await commitForm(page);
    assert.equal(writes.length,1);
    occupancy(writes[0],3);
    const error = await recover(page,base,template,dir);
    const rule = await link(page,base,{profile,template});
    const reentry = await reopen(page,base,{profile,template,rule},dir);
    assert.equal(writes.length,3);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    return [{...test,result:'PASS',oracleSha256:feature.files[test.oracle],
      normal:{sourceId,viewId,profile,template,rule,reentry},error,boundary}];
  } catch (error) {
    const page = context.pages().at(-1);
    console.error('Scenario failure before cleanup',error.stack || error.message);
    if (page) {
      await page.screenshot({path:path.join(dir,'scenarios-failure.png'),timeout:1500}).catch(() => {});
      console.error('Scenario stage',await page.evaluate(() => ({
        width:innerWidth,language:document.documentElement.lang,
        state:document.querySelector('[data-rule-save-progress]')?.dataset.state,
        status:document.querySelector('#opsRulesStatus')?.textContent
      })).catch(() => null));
    }
    throw error;
  } finally {
    await context.close();
  }
}
