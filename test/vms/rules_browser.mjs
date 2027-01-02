// 파일 용도: 격리한 제품에서 실제 미리보기 좌표와 Rule·Profile 저장, 채널 연결 복구를 대조한다.
import assert from 'node:assert/strict';
import {consoleAppearance} from './ui_observation.mjs';
import {revealRule} from './management_browser.mjs';
import fs from 'node:fs';
import {digest, verifyRuleReview} from '../../scripts/internal/current_feature_registry.mjs';
import {assertRuleResponseSafe} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
export {verifyRuleReview};
import path from 'node:path';
import {
  recordConflict, eventually, observeLocalMedia, observeStart, released, roleContext, selectedPair
} from './live_browser.mjs';
import {
  durationChannelState, retireDurationChannels, assertOperatorFixtureProof, clickRowAction, createOperatorFixture, disableOperatorFixture, operatorAudit,
  operatorFixturePreflight, operatorHttpResponse, operatorIdentity, operatorJournal, operatorWriteTraffic,
} from './channels_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./rules_cases.json', import.meta.url)));
const sourceId = '9611';
const viewId = '9612';
const defaultFile = 'sample_h264_video_only.mp4';
const views = '/ops/api/views';
const catalog = '/ops/api/rules/catalog';
const overlay = '#opsVaRuleGeometryPreview';
const expectedLine = [{x:0.25,y:0.3}, {x:0.75,y:0.7}];

export function validateRuleCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].id, 'VMS-RULES-EDIT');
}

async function read(request, url) {
  const response = await request.get(url, {maxRedirects:0});
  assert.equal(response.status(), 200);
  return response.json();
}

async function currentView(request, base, selected = viewId) {
  const found = (await read(request,base + views)).views.filter(view => view.viewId === selected);
  assert.equal(found.length,1);
  return found[0];
}

export async function seed(request, base, sourceId = "9611", viewId = "9612",file=defaultFile,dir) {
  const source = {sourceId,displayName:'Rules camera',kind:'file',file,enabled:true};
  const view = {sourceId,viewId,displayName:'Rules preview',enabled:true,allowedOverlayModes:['raw','va-overlay'],
    showDashboard:true,showEvents:false,showMetadataSummary:false,maxTiles:2,clientGroups:['North Wing']};
  let owned=false;
  try{
    for (const [endpoint,data] of [['/ops/api/sources',source],[views,view]]) {
      const response=await request.post(base+endpoint,{data,maxRedirects:0});
      if(response.status()===409 && dir)recordConflict(dir,'rules-'+endpoint.split('/').at(-1),await response.json().catch(()=>null),data);
      assert.equal(response.status(),201);
      if(dir && endpoint!==views){
        const rows=(await durationChannelState(request,base)).sources.filter(r=>r.sourceId===sourceId);
        assert(rows.length===1 && rows[0].enabled && rows[0].file===file && rows[0].canonicalSourceKey==='file:'+file);
        owned=true;
      }
    }
    return view;
  }catch(error){
    // 입력 확정 후 뷰 등록이 실패한 경우에만 소유가 입증된 입력을 반환한다.
    if(owned)try{
      const state=await durationChannelState(request,base);
      assert(state.sources.some(r=>r.sourceId===sourceId && r.file===file && r.enabled));
      assert(!state.views.some(r=>r.sourceId===sourceId));
      const response=await request.delete(base+'/ops/api/sources/'+sourceId,{maxRedirects:0});
      assert.equal(response.status(),200);
      assert((await durationChannelState(request,base)).sources.some(r=>r.sourceId===sourceId && r.file===file && !r.enabled));
    }catch(cleanup){throw new AggregateError([error,cleanup],'Rules seed and return failed',{cause:error});}
    throw error;
  }
}

async function status(page,state) {
  const notice = page.locator('[data-rule-save-progress][data-state="' + state + '"]');
  if(state==='idle'){
    await notice.waitFor({state:'attached'});
    assert(await notice.isHidden());
    assert.equal((await notice.textContent()).trim(),'');
    assert.equal(await page.locator('#opsRuleSaveProgress').evaluate(node=>node.offsetHeight),0);
    return '';
  }
  await notice.waitFor();
  const message = (await notice.innerText()).trim();
  assert(message);
  console.log('Rule save state',state);
  return message;
}

async function appearance(page,width,language,theme) {
  await page.setViewportSize({width,height:900});
  const header = page.locator('header.app-chrome[data-vms-shell="' + (width <= 860 ? 'compact' : 'wide') + '"]');
  await header.waitFor();
  await consoleAppearance(page,language,theme);
}

async function visibleControl(control) {
  await control.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
  const result = await control.evaluate(node => {
    const root = document.documentElement;
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width/2,box.y + box.height/2);
    return {width:innerWidth,language:root.lang,theme:root.dataset.theme,overflow:root.scrollWidth-root.clientWidth,
      left:box.left,right:box.right,reachable:node.contains(hit),label:node.innerText.trim()};
  });
  console.log('Rules layout',result);
  assert(result.overflow <= 1 && result.left >= -1 && result.right <= result.width + 1 && result.reachable && result.label);
  return result;
}

async function saveRecord(page,save) {
  await save.click();
  await page.locator('#opsRulesComposerSave:enabled').waitFor();
  await status(page,'complete');
}

// 번역이 다음 화면 갱신에서 적용되므로 동일한 한도 안에서 표시와 최종 문구를 함께 대조한다.
async function expectLabels(page,labels) {
  await page.waitForFunction(expected => Object.entries(expected).every(([id,value]) => {
    const node = document.getElementById(id);
    return node?.getClientRects().length && node.innerText.trim() === value;
  }),labels);
  for (const id of Object.keys(labels)) assert(await page.locator('#' + id).isVisible(),id);
}

async function templates(page,save,dir) {
  await appearance(page,320,'ko','light');
  await page.locator('#opsAddProfileBtn').click();
  await page.locator('#opsCreateProfileBtn').click();
  const fps = page.locator('#opsProfileFpsInput');
  const writes = [];
  page.on('request',request => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname.startsWith('/lab/analysis/profiles/')) {
      writes.push(request.postDataJSON().fps);
    }
  });
  await fps.fill('0');
  await save.click();
  await status(page,'error');
  assert.equal(await fps.inputValue(),'0');
  assert.deepEqual(writes,[]);
  await fps.fill('7');
  await status(page,'idle');
  const idle=page.locator('[data-rule-save-progress][data-state="idle"]');
  await idle.evaluate(node=>{node.textContent='변경할 내용을 확인한 뒤 저장하세요';});
  try{
    await assert.rejects(status(page,'idle'),{code:'ERR_ASSERTION',actual:'변경할 내용을 확인한 뒤 저장하세요',expected:''});
    console.log('idle reader rejected stale advice');
  }finally{await idle.evaluate(node=>{node.textContent='';});}
  assert(!await page.locator('[data-rule-save-progress] [role=alert]').count());
  const narrow = await visibleControl(save);
  assert.equal(narrow.label,'저장');
  await page.screenshot({path:path.join(dir,'rules-profile-320.png')});
  await saveRecord(page,save);
  const profile = await page.locator('#opsProfileIdInput').inputValue();
  assert.equal(await fps.inputValue(),'7');
  await page.locator('#opsRulesComposerSave:enabled').waitFor();
  await fps.fill('8');
  await saveRecord(page,save);
  assert.equal(await fps.inputValue(),'8');
  assert.deepEqual(writes,[7,8]);

  await appearance(page,390,'en','dark');
  await page.locator('#opsAddEventRuleBtn').click();
  await page.locator('#opsCreateEventRuleBtn').click();
  await page.locator('#opsEventRuleModeSelect').selectOption('event');
  await page.locator('#opsEventRuleTypeSelect').selectOption('line-crossing');
  await page.locator('#opsEventRuleLineDirectionSelect').selectOption('forward');
  await page.locator('#opsEventRuleConfidenceInput').fill('0.37');
  await page.waitForFunction(() => /^save$/i.test(document.querySelector('#opsRulesComposerSave')?.innerText.trim()));
  await revealRule(page.locator('#opsRulesComposerHint'));
  await expectLabels(page,{
    opsRulesDetailMode:'New',
    opsRulesComposerHint:'Enter the settings and save.',
    opsRulesReviewSummary:'Check the event type, references, conflicts, preset effects and event records before saving.',
    opsRulesReviewEventTypeDetail:'Expected event type after saving: line-crossing',
    opsRulesReviewEventRecordLink:'Line crossing records',
  });
  const mobile = await visibleControl(save);
  await page.screenshot({path:path.join(dir,'rules-template-390.png')});
  await saveRecord(page,save);
  const template = await page.locator('#opsEventRuleIdInput').inputValue();
  assert(profile && template);
  return {profile,template,narrow,mobile,profileWrites:writes};
}

async function imageBox(page) {
  return page.locator('#opsVaRulePreviewVideo').evaluate(video => {
    const box = video.getBoundingClientRect();
    const ratio = video.videoWidth && video.videoHeight ? video.videoWidth/video.videoHeight : 16/9;
    const width = Math.min(box.width,box.height*ratio);
    const height = width/ratio;
    return {x:box.x+(box.width-width)/2,y:box.y+(box.height-height)/2,width,height};
  });
}

// SVG 자체 좌표계와 독립적으로 화면에 그린 선의 양 끝을 영상 표시 영역에 투영한다.
async function line(page,expected) {
  const points = await page.locator(overlay + ' .ops-geometry-line').evaluate((shape,box) => {
    return Array.from(shape.points, point => {
      const pixel = point.matrixTransform(shape.getScreenCTM());
      return {x:(pixel.x-box.x)/box.width,y:(pixel.y-box.y)/box.height};
    });
  },await imageBox(page));
  assert.equal(points.length,expected.length);
  for (const [index,point] of points.entries()) {
    assert(Math.abs(point.x-expected[index].x) < 0.015 && Math.abs(point.y-expected[index].y) < 0.015,JSON.stringify(points));
  }
  return points;
}

async function editLine(page,dir) {
  await page.locator('#opsVaRuleGeometryClearBtn').click();
  const svg = page.locator(overlay);
  await svg.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
  const box = await imageBox(page);
  assert(box.width > 120 && box.height > 70 && box.x >= -1 && box.x + box.width <= 391);
  const pixel = ({x,y}) => [box.x + x*box.width,box.y + y*box.height];
  for (const point of [...expectedLine,{x:0.55,y:0.35}]) await page.mouse.click(...pixel(point));
  await line(page,expectedLine);
  const moved = {x:0.42,y:0.63};
  await page.mouse.move(...pixel(expectedLine[0]));
  await page.mouse.down();
  await page.mouse.move(...pixel(moved),{steps:5});
  await page.mouse.up();
  await line(page,[moved,expectedLine[1]]);
  await page.locator('#opsVaRuleGeometryUndoBtn').click();
  await line(page,expectedLine);
  await page.locator('#opsRuleCoordinates summary').click();
  const firstX = page.getByRole('slider',{name:'1 X (%)'});
  await firstX.press('Home');
  assert.equal(await firstX.inputValue(),'0');
  await line(page,[{x:0,y:expectedLine[0].y},expectedLine[1]]);
  await page.locator('#opsVaRuleGeometryUndoBtn').click();
  const points = await line(page,expectedLine);
  await svg.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
  const direction = page.locator('#opsVaRuleGeometryDirectionText');
  const count = page.locator('#opsVaRuleGeometryPointCountText');
  assert(await direction.isVisible() && await count.isVisible());
  const directionLabel = (await direction.innerText()).trim();
  assert.equal(directionLabel,'Forward');
  assert.equal((await count.innerText()).trim(),'2/2');
  assert.equal(await page.locator(overlay + ' .ops-geometry-badge:visible').count(),0);
  assert.equal(await page.locator(overlay + ' .ops-geometry-point text:visible').count(),2);
  await page.screenshot({path:path.join(dir,'rules-video-390.png')});
  return {points,directionLabel};
}

// 동일 표본에서 모든 소유 자원이 반환됐는지 확인한다. 누락값은 0으로 대체하지 않는다.
export function ruleResourceCounts(life) {
  const counts = {aliases:life.clientSessionAliases, peers:life.httpEgressSessions,
    sessions:life.activeSessions, resources:life.resourceActiveSessions, taps:life.activeAnalysisTaps};
  assert(Object.values(counts).every(n => Number.isInteger(n) && n >= 0));
  return counts;
}

const empty = {aliases:0,peers:0,sessions:0,resources:0,taps:0};
export function verifyRuleRelease(status, body, counts) {
  assert.equal(status,200);
  assert.equal(body.ok,true);
  assert.deepEqual(counts,empty);
}

async function preview(page,runtime,dir,selectedView = viewId) {
  const request = page.context().request;
  const base = runtime.httpBase;
  const samples = [];
  const started = performance.now();
  const sample = async phase => {
    const sent = performance.now() - started;
    const counts = ruleResourceCounts((await read(request,base + '/ops/api/runtime/status')).sourceLifecycle);
    const row = {phase,sent,received:performance.now()-started,counts};
    samples.push(row);
    console.log('Rule resources',row);
    return counts;
  };
  // 자동으로 시작한 원본 영상의 종료를 먼저 확인한 뒤 감지 상자를 켜고 같은 재생 검사를 한다.
  await page.waitForFunction(()=>document.querySelector('#opsVaRulePreviewVideo')?.videoWidth>0);
  const detections=page.locator('#opsVaRuleOverlay');
  assert.equal(await detections.getAttribute('aria-pressed'),'false');
  const retiredAuto=page.waitForResponse(r=>r.request().method()==='DELETE' &&
    r.url().startsWith(base+'/client/api/views/'+selectedView+'/webrtc/session/'));
  await page.locator('#opsVaRulePreviewStopBtn').click();
  const stopped=await retiredAuto;
  verifyRuleRelease(stopped.status(),await stopped.json(),await sample('auto-stop'));
  await released(page.context(),base,new URL(stopped.url()).pathname);
  await detections.click();
  assert.equal(await detections.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await sample('before'),empty);
  const session = await observeStart(page,{view:selectedView},() => page.locator('#opsVaRulePreviewStartBtn').click());
  const video = page.locator('#opsVaRulePreviewVideo');
  await video.waitFor();
  await page.waitForFunction(() => {
    const player = document.querySelector('#opsVaRulePreviewVideo');
    return player.videoWidth && player.videoHeight && !player.paused && player.readyState >= 2;
  });
  const start = await video.evaluate(node => node.getVideoPlaybackQuality().totalVideoFrames);
  const pair = await selectedPair(video,Date.now()+9000,selectedView);
  const geometry = await editLine(page,dir);
  const frames = await eventually(async () => {
    const count = await video.evaluate(node => node.getVideoPlaybackQuality().totalVideoFrames);
    return count > start && count-start;
  },'preview did not advance');
  const playing = await sample('playing');
  assert.equal(playing.aliases,1);
  assert.equal(playing.peers,1);
  assert(playing.taps > 0);
  // Alias는 분석 탭보다 먼저 사라진다. 소유 DELETE가 끝난 뒤에도 남은 탭은 실패다.
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === base + session && r.request().method() === 'DELETE',
      {timeout:9000}).then(r => {
        samples.push({phase:'response',received:performance.now()-started,status:r.status()});
        console.log('Rule stop response',samples.at(-1));
        return r;
      }),
    page.locator('#opsVaRulePreviewStopBtn').click().then(() => sample('clicked')),
  ]);
  const body = await response.json();
  const after = await sample('after');
  verifyRuleRelease(response.status(),body,after);
  const retired = await released(page.context(),base,session);
  const hint = page.locator('#opsVaRulePreviewPlaceholder');
  await expectLabels(page,{opsVaRulePreviewPlaceholder:'Start the preview to check the video.'});
  const bounds = await page.locator(overlay).boundingBox();
  assert((await hint.boundingBox()).y >= bounds.y + bounds.height - 1);
  return {frames,pair,...geometry,retired,after,samples};
}

function assertTemplate(rule) {
  assert.equal(rule.event.type,'line-crossing');
  assert.equal(rule.event.region.type,'line');
  assert.equal(rule.event.region.direction,'forward');
  assert.equal(rule.event.region.points.length,2);
  assert(Math.abs(rule.event.minConfidence - 0.37) < 0.00001);
  assert(rule.analysis.classes.includes('person'));
}

function assertRule(rule,ids) {
  assertTemplate(rule);
  assert.equal(rule.id,ids.rule);
  assert.equal(rule.name,'Door line');
  assert.equal(rule.source.kind,'file');
  assert.equal(rule.source.file,ids.file??defaultFile);
  assert.equal(rule.analysis.profileId,ids.profile);
  assert.equal(rule.templateStart.ruleId,ids.template);
  assert.equal(rule.binding.urlMode,'vaRule=' + ids.rule);
  assert.equal(rule.binding.sourceLocked,true);
  assert.equal(rule.binding.sourceOverrideAllowed,false);
  for (const [index,point] of rule.event.region.points.entries()) {
    assert(Math.abs(point.x-expectedLine[index].x) < 0.015 && Math.abs(point.y-expectedLine[index].y) < 0.015);
  }
}

async function storedRule(request,base,ids) {
  const records = await read(request,base + catalog);
  const profile = records.profiles.find(item => (item.id || item.profileId) === ids.profile);
  assert.equal(profile.fps,8);
  const template = records.rules.find(item => item.id === ids.template);
  assert.equal(template.ruleKind,'basic');
  assertTemplate(template);
  const found = records.vaRules.filter(item => item.id === ids.rule);
  assert.equal(found.length,1);
  assertRule(found[0],ids);
  return found[0];
}

// 첫 연결 요청만 제품에 전달하기 전에 차단한다. API 관측은 페이지 요청 기록에 섞이지 않는다.
async function recover(page,base,save,ids,view,dir) {
  const request = page.context().request;
  const rulePath = '/lab/analysis/va-rules/' + ids.rule;
  const viewPath = views + '/' + view.viewId;
  const writes = [];
  const reads = new Set();
  let retrying = false;
  let readsAtLink;
  let releaseFailure;
  const pending = new Promise(resolve => { releaseFailure = resolve; });
  page.on('response',response => {
    if (retrying && response.request().method() === 'GET' && response.status() === 200) {
      reads.add(new URL(response.url()).pathname);
    }
  });
  await page.route(url => url.origin === base && (url.pathname.startsWith('/lab/analysis/va-rules/') ||
    url.pathname.startsWith(views + '/')),async route => {
    const req = route.request();
    if (req.method() !== 'PUT') return route.continue();
    const pathname = new URL(req.url()).pathname;
    writes.push({pathname,payload:req.postDataJSON()});
    if (pathname === viewPath) {
      if (!retrying) {
        await pending;
        return route.fulfill({status:503,json:{error:'View unavailable'}});
      }
      readsAtLink = new Set(reads);
    }
    return route.continue();
  });
  try {
    await save.click();
    await status(page,'linking');
    assert(await save.isDisabled());
  } finally {
    releaseFailure();
  }
  const message = await status(page,'retry');
  assert(!/[가-힣]/.test(message));
  assert.deepEqual(writes.map(write => write.pathname),[rulePath,viewPath]);
  assertRule(writes[0].payload,ids);
  const saved = await storedRule(request,base,ids);
  const partial = await currentView(request,base,view.viewId);
  assert(!partial.defaultRuleId && !partial.allowedRuleIds?.includes(ids.rule));
  const retry = page.locator('[data-rule-retry]');
  const layout = await visibleControl(retry);
  assert.equal(layout.label,'Check and retry');
  await page.screenshot({path:path.join(dir,'rules-retry-390.png')});

  const update = await request.put(base + viewPath,{data:{...view,maxTiles:3},maxRedirects:0});
  assert(update.ok());
  assert.equal((await currentView(request,base,view.viewId)).maxTiles,3);
  retrying = true;
  await retry.click();
  await status(page,'complete');
  await page.locator('#opsRulesComposerSave:enabled').waitFor();
  assert.deepEqual(writes.map(write => write.pathname),[rulePath,viewPath,viewPath]);
  assert(readsAtLink.has(views) && (readsAtLink.has(catalog) || readsAtLink.has(rulePath)));
  assert.deepEqual(await storedRule(request,base,ids),saved);
  const linked = await currentView(request,base,view.viewId);
  for (const key of ['sourceId','displayName','enabled','showDashboard','showEvents','showMetadataSummary','clientGroups']) {
    assert.deepEqual(linked[key],view[key],key);
  }
  assert.equal(linked.maxTiles,3);
  assert.equal(linked.defaultRuleId,ids.rule);
  assert.deepEqual(linked.allowedRuleIds,[ids.rule]);
  assert.deepEqual([...linked.allowedOverlayModes].sort(),['raw','va-overlay','va-rule']);
  return {layout,interrupted:503,ruleWrites:writes.filter(write => write.pathname === rulePath).length,
    linkAttempts:writes.filter(write => write.pathname === viewPath).length,policyTiles:linked.maxTiles};
}

async function reopen(page,base,ids,dir,selectedSource=sourceId) {
  await appearance(page,1600,'ko','light');
  await page.goto(base + '/ops/rules');
  await page.reload();
  const open = async (mode,action,id) => {
    await page.locator('#opsAdd' + mode + 'Btn').click();
    await page.locator('[data-ops-rule-action="view-' + action + '"][data-ops-rule-id="' + id + '"]').click();
    await page.locator('#opsRulesComposerSave:enabled').waitFor();
  };
  await open('Profile','profile',ids.profile);
  assert.equal(await page.locator('#opsProfileFpsInput').inputValue(),'8');
  await open('EventRule','event-template',ids.template);
  assert.equal(await page.locator('#opsEventRuleTypeSelect').inputValue(),'line-crossing');
  assert.equal(await page.locator('#opsEventRuleLineDirectionSelect').inputValue(),'forward');
  await open('VaRule','va',ids.rule);
  assert.equal(await page.locator('#opsVaRuleNameInput').inputValue(),'Door line');
  assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),selectedSource);
  assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),ids.profile);
  assert.equal(await page.locator('#opsVaRuleTemplateSeedSelect').inputValue(),ids.template);
  const desktop = await visibleControl(page.locator('#opsRulesComposerSave:enabled'));
  await page.locator(overlay).scrollIntoViewIfNeeded();
  const points = await line(page,expectedLine);
  await page.screenshot({path:path.join(dir,'rules-reopen-1600.png')});
  return {desktop,points};
}

export async function checkRules(browser,{runtime},feature,isolateContext,localIcePort,dir) {
  const [test] = cases;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const {context,blocked} = await roleContext(browser,runtime,test.role,isolateContext);
  try {
    const baseline=runtime.durationIteration && await durationChannelState(context.request,base);
    const initialCatalog=baseline && await read(context.request,base+catalog);
    const max=baseline && Math.max(...baseline.sources.map(r=>Number(r.sourceId)).filter(Number.isSafeInteger),
      ...baseline.views.map(r=>Number(r.viewId)).filter(Number.isSafeInteger));
    const view=await seed(context.request,base,baseline?String(max+1):undefined,baseline?String(max+2):undefined,
      runtime.cycleFiles?.rules,baseline?dir:undefined);
    const {sourceId,viewId}=view;
    const flow = await observeLocalMedia(context,runtime,localIcePort,blocked);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error => {
      errors.push(error.name);
      console.error('Rule page error',error.stack || error.message);
    });
    const route = base + test.route + '#channel=' + sourceId;
    await page.goto(route);
    await page.locator('[data-rules-channel="' + sourceId + '"]').waitFor();
    const save = page.locator(test.control);
    const {profile,template,narrow,mobile,profileWrites} = await templates(page,save,dir);
    await page.goto(route);
    await page.locator('#opsAddVaRuleBtn').click();
    await page.locator('#opsCreateVaRuleBtn[aria-disabled="false"]').click();
    assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),sourceId);
    await page.locator('#opsVaRuleTemplateSeedSelect').selectOption(template);
    await page.locator('#opsVaRuleProfileSelect').selectOption(profile);
    await page.locator('#opsVaRuleNameInput').fill('Door line');
    const ids = {profile,template,rule:await page.locator('#opsVaRuleIdInput').inputValue()};
    if(baseline)ids.file=runtime.cycleFiles.rules;
    const video = await preview(page,runtime,dir,viewId);
    const recovery = await recover(page,base,save,ids,view,dir);
    const reentry = await reopen(page,base,ids,dir,sourceId);
    let restoration;
    if(baseline){
      const reset=await context.request.put(base+views+'/'+viewId,{data:{...view,allowedRuleIds:[],defaultRuleId:''},maxRedirects:0});
      assert.equal(reset.status(),200);
      const link=await currentView(context.request,base,viewId);
      assert(!link.defaultRuleId && !link.allowedRuleIds?.length);
      const removed=[];
      for(const [group,route,id] of [['vaRules','va-rules',ids.rule],['rules','rules',ids.template],['profiles','profiles',ids.profile]]){
        assert(!initialCatalog[group].some(r=>(r.id??r.profileId)===id));
        const endpoint=base+'/lab/analysis/'+route+'/'+id;
        assert.equal((await context.request.delete(endpoint,{maxRedirects:0})).status(),200);
        const absent=(await context.request.get(endpoint,{maxRedirects:0})).status();assert.equal(absent,404);
        removed.push({group,id,absent});
      }
      const current=await read(context.request,base+catalog);
      for(const key of ['vaRules','rules','profiles'])assert.deepEqual(current[key],initialCatalog[key]);
      restoration={removed,channels:await retireDurationChannels(context.request,base,baseline,[view])};
      const source=await import('./source_effects_browser.mjs');
      const role=await roleContext(browser,runtime,'operator',isolateContext);
      try{
        const rules=await source.checkRuleChannel(await role.context.newPage(),base,
          source.api(role.context.request,base,dir,'operator'),source.api(context.request,base,dir,'admin'),dir,true,String(max+3),runtime.cycleFiles.binding);
        restoration.existing=rules.boundary.ruleRemoval;
        assert.deepEqual(role.blocked,[]);
      }finally{await role.context.close();}
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    return [{...test,result:'PASS',oracleSha256:feature.files[test.oracle],
      normal:{ids,sourceId,viewId,video,ice:flow.ice,reentry},error:{recovery,profileWrites},boundary:{narrow,mobile,...(restoration && {restoration})}}];
  } catch (error) {
    console.error('Rule failure before cleanup', error.stack || error.message);
    const page = context.pages().at(-1);
    if (page) {
      await page.screenshot({path:path.join(dir,'rules-failure.png'),timeout:1500}).catch(() => {});
      const state = await page.evaluate(() => ({
        width:innerWidth, scrollWidth:document.documentElement.scrollWidth,
        stage:document.querySelector('[data-rule-save-progress]')?.dataset.state,
        status:document.querySelector('#opsRulesStatus')?.textContent,
        detail:document.querySelector('#opsRulesDetailMode')?.textContent,
        preview:document.querySelector('#opsVaRulePreviewPlaceholder')?.textContent,
        visible:[...document.querySelectorAll('#opsRulesDetailPanel [id]')].filter(n=>n.getClientRects().length).map(n=>n.id),
      })).catch(() => null);
      console.error('Rule state',state);
    }
    throw error;
  } finally {
    await context.close();
  }
}

const rulesPage = '[data-testid="ops-rules-page"]';
const reviewPanel = '[data-testid="ops-rule-scenario-review-loop"]';
const excluded = ['literalPassword','plaintextCredential','unredactedTokenHash','genericPassSubstitution'];

export function validateRuleReview(feature) {
  const {uiCases,expect} = feature.definition;
  assert.equal(feature.id,'RULE-102');
  assert.equal(uiCases.length,1);
  const c = uiCases[0];
  assert(c.id===feature.id && c.role==='operator' && c.route==='/ops/rules' && c.control===rulesPage);
  assert.equal(c.oracle,'test/vms/rules_browser.mjs');
  for (const token of [...excluded,...['POST','PUT','PATCH','DELETE'].map(m=>m+' /lab/analysis/')]) {
    assert(expect.error.includes(token));
  }
}

async function readReview(page) {
  const panel = page.locator(reviewPanel);
  await revealRule(panel);
  const fields = {summary:'Summary',event:'EventTypeDetail',conflict:'ConflictDetail',missing:'MissingDetail',
    preset:'PresetDetail',coverage:'CoverageDetail',conflicts:'ConflictChip',missingCount:'MissingChip'};
  const result = {};
  for (const [key,suffix] of Object.entries(fields)) {
    const field = panel.locator('#opsRulesReview'+suffix);
    await field.waitFor();
    result[key] = (await field.innerText()).trim();
    assert(result[key]);
  }
  const link = panel.locator('#opsRulesReviewEventRecordLink');
  await link.waitFor();
  result.href = await link.getAttribute('href');
  return result;
}

async function checkReviewDisplay(page) {
  const display = await page.evaluate(()=>({
    text:document.body.innerText,
    controls:Array.from(document.querySelectorAll('input,textarea,select'),node=>({
      [node.name]:node.value,[node.id]:node.value,[node.type]:node.value,
      [node.getAttribute('aria-label')]:node.value,[node.getAttribute('data-testid')]:node.value
    }))
  }));
  assertRuleResponseSafe(display,'application/json');
}

async function reviewScreen(page,role,dir,screens,name,selector) {
  const target = page.locator(selector);
  await target.waitFor();
  await target.evaluate(node=>{
    if (node.id==='vms-main-content') window.scrollTo({top:0,behavior:'instant'});
    else node.scrollIntoView({block:'center',behavior:'instant'});
  });
  const layout = await target.evaluate(node=>{
    const box=node.getBoundingClientRect();
    const x=(Math.max(0,box.left)+Math.min(innerWidth,box.right))/2;
    const y=(Math.max(0,box.top)+Math.min(innerHeight,box.bottom))/2;
    return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      visible:box.width>0 && box.height>0 && node.contains(document.elementFromPoint(x,y))};
  });
  const file = 'rule-review-'+name+'.png';
  await checkReviewDisplay(page);
  const bytes = await page.screenshot({path:path.join(dir,file),animations:'disabled'});
  screens.push({file,sha256:digest(bytes),role,route:new URL(page.url()).pathname,...layout});
}

// 검토 구간은 기존 관리자 저장·복구가 끝난 뒤 새 역할 컨텍스트에서 시작한다.
// 응답 본문은 검사 후 지문만 남긴다. 읽지 못한 본문과 종료 중 발생한 요청도 누락하지 않는다.
function reviewTraffic(context,role,base,error) {
  const pending=[], failures=[];
  const describe = r => {
    const url = new URL(r.url());
    if (url.origin!==base) failures.push('외부 요청');
    return {role,method:r.method(),path:url.pathname};
  };
  context.on('page',page=>page.on('pageerror',err=>failures.push(err.name)));
  context.on('request',r=>error.requests.push(describe(r)));
  context.on('response',r=>{
    const info = describe(r.request());
    const type = r.headers()['content-type'] || '';
    if (!/json|text\/html/i.test(type) && !r.request().isNavigationRequest()) return;
    pending.push((async()=>{
      assert(/json|text\/html/i.test(type),'검사할 수 없는 문서 형식');
      const bytes = await r.body();
      const text = bytes.toString('utf8');
      const value = /json/i.test(type) ? JSON.parse(text) : text;
      assertRuleResponseSafe(value,type);
      error.responses.push({...info,status:r.status(),sha256:digest(bytes),excluded:[...excluded]});
    })().catch(err=>failures.push(info.path+' '+err.name)));
  });
  return async () => {
    for (let i=0;i<pending.length;i++) await pending[i];
    assert.deepEqual(failures,[]);
  };
}

async function registryHash(context,base) {
  const data = await read(context.request,base+catalog);
  assertRuleResponseSafe(data,'application/json');
  return digest(JSON.stringify(['profiles','rules','vaRules'].map(key=>data[key])));
}

export async function checkRuleReview(browser,runtime,feature,isolateContext,dir,ids) {
  validateRuleReview(feature);
  assert.equal(browser.browserType().name(),'chromium');
  const [test] = feature.definition.uiCases;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const normal = {source:'playwright-chromium',browserVersion:browser.version(),ids,generated:[],navigation:[],screens:[],
    interactions:['ops-rules-generated-id-displays','v240-s05-rule-scenario-review-loop']};
  const error = {requests:[],responses:[],denied:[]};
  const boundary = {control:test.control};
  for (const requested of ['operator','viewer','admin']) {
    const {context,role,blocked} = await roleContext(browser,runtime,requested,isolateContext);
    const drain = reviewTraffic(context,role,base,error);
    const screen = async (page,name,selector)=>{
      await drain();
      await reviewScreen(page,role,dir,normal.screens,name,selector);
    };
    try {
      const page = await context.newPage();
      if (role==='operator') {
        error.before = await registryHash(context,base);
        const nav = await page.goto(base+test.route+'#channel='+sourceId);
        await page.locator(test.control).waitFor();
        await appearance(page,1600,'ko','light');
        Object.assign(boundary,{role,status:nav.status(),visible:await page.locator(test.control).isVisible()});
        assert.equal(await page.locator('nav.image-nav-tabs a[href="/ops/users"]').count(),0);
        for (const [kind,name] of [['Profile','profile'],['EventRule','event'],['VaRule','va']]) {
          await page.locator('#opsAdd'+kind+'Btn').click();
          await page.locator('#opsCreate'+kind+'Btn'+(kind==='VaRule'?'[aria-disabled="false"]':'')).click();
          const input = page.locator('#ops'+kind+'IdInput');
          const selector = '#ops'+kind+'IdDisplay';
          const display = page.locator(selector);
          await revealRule(display);
          await screen(page,name,selector);
          normal.generated.push({kind,value:await input.inputValue(),type:await input.getAttribute('type'),
            display:(await display.innerText()).trim(),visible:await display.isVisible()});
        }
        await page.locator('#opsAddVaRuleBtn').click();
        await page.locator('[data-ops-rule-action="view-va"][data-ops-rule-id="'+ids.rule+'"]').click();
        await page.locator('#opsRulesComposerSave:enabled').waitFor();
        assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),ids.profile);
        const template = page.locator('#opsVaRuleTemplateSeedSelect');
        assert.equal(await template.inputValue(),ids.template);
        await template.selectOption('');
        await page.locator('#opsRulesComposerSave').click();
        await status(page,'error');
        const inline=page.locator('#opsVaRuleTemplateSeedSelect + .rule-alert');
        await inline.waitFor();
        const saveError=await inline.innerText();
        assert.equal(await page.getByText(saveError,{exact:true}).filter({visible:true}).count(),1);
        error.invalid = {...await readReview(page),saveError};
        await screen(page,'invalid',reviewPanel);
        await template.selectOption(ids.template);
        await status(page,'idle');
        normal.ready = await readReview(page);
        await screen(page,'ready',reviewPanel);
        let discarded=false;
        page.once('dialog',async dialog=>{discarded=dialog.type()==='confirm';await dialog.accept();});
        await page.locator('#opsAddEventRuleBtn').click();
        assert(discarded);
        await page.locator('#opsCreateEventRuleBtn').click();
        await page.locator('#opsEventRuleModeSelect').selectOption('scenario');
        await page.locator('#opsEventRuleTypeSelect').selectOption('loitering');
        await page.locator('#opsEventRulePresetSelect').selectOption('doorway');
        normal.scenario = await readReview(page);
        for (const [key,suffix] of Object.entries({presetId:'PresetSelect',dwell:'DwellInput',radius:'LoiteringRadiusInput',
          points:'LoiteringPointsInput',cooldown:'CooldownInput'})) {
          normal.scenario[key] = await page.locator('#opsEventRule'+suffix).inputValue();
        }
        await screen(page,'scenario',reviewPanel);
        await drain();
        page.once('dialog',dialog=>dialog.accept());
        await page.locator('#opsRulesReviewEventRecordLink').click();
        await screen(page,'events','[data-testid="ops-events-page"]');
        await drain();
      }
      if (role!=='admin') {
        const route = role==='operator'?'/ops/users':'/ops/rules';
        const denied = await page.goto(base+route);
        await checkReviewDisplay(page);
        assert.equal(page.url(),base+route);
        const exposed = await page.locator('[data-testid="ops-users-page"],'+rulesPage+',#opsRulesDetailPanel').count()>0;
        error.denied.push({role,path:route,status:denied.status(),exposed});
      } else {
        for (const [name,route] of [['admin','rules'],['users','users'],['return','rules'],['sources','sources']]) {
          const dest = '/ops/'+route;
          if (name==='admin') await page.goto(base+dest);
          else {
            await drain();
            await page.locator('nav.image-nav-tabs a[href="'+dest+'"]').click();
          }
          await page.locator('nav.image-nav-tabs a[aria-current="page"][href="'+dest+'"]').waitFor();
          await screen(page,name,'[data-testid="ops-'+route+'-page"]');
          normal.navigation.push(new URL(page.url()).pathname);
        }
      }
      await drain();
      if (role==='operator') error.after = await registryHash(context,base);
    } catch (cause) {
      try {
        await drain();
        const page = context.pages().at(-1);
        await checkReviewDisplay(page);
        await page.screenshot({path:path.join(dir,'rule-review-failure.png'),timeout:1500});
      } catch {
        console.error('Rule 검토 실패 화면의 비노출 확인 또는 안전한 캡처에 실패해 생략했습니다.');
      }
      throw cause;
    } finally {
      await context.close();
    }
    await drain();
    assert.deepEqual(blocked,[]);
  }
  const row = {...test,result:'PASS',oracleSha256:feature.files[test.oracle],normal,error,boundary};
  verifyRuleReview(row,file=>fs.readFileSync(path.join(dir,file)));
  return [row];
}

const operatorRuleSource = {sourceId:'9621',viewId:'9622',file:'sample.mp4'};
const operatorLayoutWidths = [320,390,760,1180];
const operatorRuleDefinitions = {
  profile:{path:'profiles',key:'profile',target:'profile',mode:'Profile',table:'profile',
    selector:'#opsProfileFpsInput',values:['7','8']},
  template:{path:'rules',key:'rule',target:'event-template',mode:'EventRule',table:'event-template',
    selector:'#opsEventRuleConfidenceInput',values:['0.31','0.37']},
  va:{path:'va-rules',key:'vaRule',target:'va-rule',mode:'VaRule',table:'va',
    selector:'#opsVaRuleNameInput',values:['U7 operator line','U7 operator line edited']},
};

function ruleProjection(row, kind, full = true) {
  assert(row && typeof row === 'object');
  const id = String(row.id ?? row.profileId ?? row.ruleId ?? '');
  if (kind === 'profile') return {id,fps:row.fps};
  if (kind === 'template') return {id,type:row.event.type,confidence:row.event.minConfidence,
    ...(full ? {direction:row.event.region.direction} : {})};
  const result = {id,name:row.name,profile:String(row.analysis.profileId),template:String(row.templateStart.ruleId)};
  if (full) Object.assign(result,{kind:row.source.kind,file:row.source.file,type:row.event.type,region:row.event.region.type,
    direction:row.event.region.direction,points:row.event.region.points.map(({x,y}) => ({x,y}))});
  return result;
}

function expectedOperatorRule(ids,kind,index,full = true) {
  const id = ids[kind];
  const value = operatorRuleDefinitions[kind].values[index];
  if (kind === 'profile') return {id,fps:Number(value)};
  if (kind === 'template') return {id,type:'line-crossing',confidence:Number(value),...(full ? {direction:'forward'} : {})};
  return {id,name:value,profile:ids.profile,template:ids.template,...(full ? {
    kind:'file',file:operatorRuleSource.file,type:'line-crossing',region:'line',direction:'forward',points:expectedLine,
  } : {})};
}

function assertOperatorRuleProjection(observed, expected) {
  if (expected?.points) {
    const {points,...rest} = observed;
    const {points:target,...expectedFields} = expected;
    assert.deepEqual(rest,expectedFields);
    assert.equal(points.length,target.length);
    for (const [index,{x,y}] of points.entries()) {
      assert(Number.isFinite(x) && Number.isFinite(y));
      assert(Math.abs(x-target[index].x) < 0.015 && Math.abs(y-target[index].y) < 0.015);
    }
  } else assert.deepEqual(observed,expected);
}

export function assertOperatorRules(value) {
  const {role,scope,actorSha256,route,ids,assist,validations,actions,layouts,video,link,linkTraffic,cleanup,
    fixture,protectedBefore,protectedAfter,selectedSource} = value;
  assert.equal(selectedSource,operatorRuleSource.sourceId);
  assertOperatorFixtureProof(fixture,true);
  assert.equal(role,'operator');
  assert.equal(scope,'rule:write');
  assert.equal(route,'/ops/rules');
  assert.match(actorSha256,/^[a-f0-9]{64}$/);
  assert.match(protectedBefore,/^[a-f0-9]{64}$/);
  assert.equal(protectedBefore,protectedAfter);
  assert.deepEqual(Object.keys(ids).sort(),['profile','template','va']);
  for (const id of Object.values(ids)) assert.match(id,/^[1-9]\d*$/);
  assert.deepEqual(assist,{type:'loitering',preset:'doorway',mode:'scenario',writes:0});
  assert.deepEqual(validations,[
    {kind:'profile',value:'0',state:'error',storedStatus:404,writes:0},
    {kind:'va',value:'',state:'error',storedStatus:404,writes:0},
  ]);
  assert.deepEqual(actions.map(({kind,action}) => [kind,action]),[
    ['profile','create'],['profile','update'],['template','create'],['template','update'],
    ['va','create'],['va','update'],['va','delete'],['template','delete'],['profile','delete'],
  ]);
  const seenAudit = new Set();
  for (const {kind,action,input,write,readback,audit} of actions) {
    const spec = operatorRuleDefinitions[kind];
    const deleting = action === 'delete';
    const index = action === 'create' ? 0 : 1;
    const expected = deleting ? null : expectedOperatorRule(ids,kind,index);
    assert.deepEqual(input,deleting ? {id:ids[kind],confirmationWrites:0} : {id:ids[kind],value:spec.values[index]});
    assert.equal(write.path,'/lab/analysis/' + spec.path + '/' + ids[kind]);
    assert.equal(write.method,deleting ? 'DELETE' : 'PUT');
    assert.equal(write.status,200);
    assert.match(write.responseSha256,/^[a-f0-9]{64}$/);
    assertOperatorRuleProjection(write.submitted,expected);
    assertOperatorRuleProjection(write.returned,expected);
    assert.equal(readback.status,deleting ? 404 : 200);
    assert.equal(readback.method,'GET');
    assert.equal(readback.path,write.path);
    assert.match(readback.responseSha256,/^[a-f0-9]{64}$/);
    assert.notEqual(readback.responseSha256,write.responseSha256);
    assertOperatorRuleProjection(readback.value,expected);
    if (kind === 'va' && !deleting) {
      assert.deepEqual(readback.value,write.returned);
      for (const [index,point] of write.submitted.points.entries()) {
        const saved = readback.value.points[index];
        assert(Math.abs(point.x-saved.x) <= 1e-6 && Math.abs(point.y-saved.y) <= 1e-6);
        if (action === 'create') {
          assert(Math.abs(video.points[index].x-point.x) < 0.015 && Math.abs(video.points[index].y-point.y) < 0.015);
        }
      }
    }
    assert.equal(audit.area,'rules');
    assert.equal(audit.action,action);
    assert.equal(audit.target,spec.target + ':' + ids[kind]);
    assert.equal(audit.role,role);
    assert.equal(audit.actorSha256,actorSha256);
    assert(typeof audit.id === 'string' && audit.id && !seenAudit.has(audit.id));
    assert.match(audit.responseSha256,/^[a-f0-9]{64}$/);
    seenAudit.add(audit.id);
    assertOperatorRuleProjection(audit.before,action === 'create' ? null : expectedOperatorRule(ids,kind,deleting ? 1 : 0,false));
    assertOperatorRuleProjection(audit.after,deleting ? null : expectedOperatorRule(ids,kind,index,false));
  }
  assert.deepEqual(layouts.map(row => row.width), operatorLayoutWidths);
  for (const layout of layouts) {
    assert(layout.width + 1 >= layout.right && layout.left >= -1 && layout.overflow <= 1 && layout.reachable === true);
  }
  assert(video.frames > 0);
  assert.deepEqual(video.retired,{deleteRequested:true,staleIceStatus:404});
  assert.deepEqual(video.after,empty);
  assert.equal(video.directionLabel,'Forward');
  assert.equal(video.points.length,expectedLine.length);
  for (const [index, point] of video.points.entries()) {
    assert(Math.abs(point.x - expectedLine[index].x) < 0.015 && Math.abs(point.y - expectedLine[index].y) < 0.015);
  }
  assert.deepEqual(link,{sourceId:operatorRuleSource.sourceId,viewId:operatorRuleSource.viewId,defaultRuleId:ids.va,
    allowedRuleIds:[ids.va]});
  assert.equal(linkTraffic.length,2);
  for (const [index,row] of linkTraffic.entries()) {
    const expected = index ? {...link,defaultRuleId:'',allowedRuleIds:[]} : link;
    assert.equal(row.method,'PUT');
    assert.equal(row.path,views + '/' + operatorRuleSource.viewId);
    assert.equal(row.status,200);
    assert.match(row.responseSha256,/^[a-f0-9]{64}$/);
    assert.deepEqual(row.submitted,expected);
    assert.deepEqual(row.returned,expected);
  }
  assert.deepEqual(cleanup,{profile:404,template:404,va:404,source:false,view:false,
    defaultRuleId:'',allowedRuleIds:[],counts:empty});
  return value;
}

// 템플릿 종류는 요청과 서버 응답, 권위 저장본에서 각각 읽는다.
export function assertBasicTemplate(measurement){
  const rows=measurement.actions.filter(x=>x.kind==='template' && x.action==='create');
  assert.equal(rows.length,1);
  const {write,readback}=rows[0];
  assert(write.submittedKind==='basic' && write.returnedKind==='basic' && readback.ruleKind==='basic',
    'missing fresh basic template');
}

export async function checkOperatorRules(browser,{runtime},feature,isolateContext,localIcePort,dir) {
  const base = runtime.httpBase;
  const {context,blocked} = await roleContext(browser,runtime,'operator',isolateContext);
  const request = context.request;
  const {sourceId:ownedSource,viewId:ownedView,file:ownedFile} = operatorRuleSource;
  const sources = '/ops/api/sources';
  const ids = {};
  const failures = [];
  let result, createdSource, createdView, record;
  const ruleUrl = kind => '/lab/analysis/' + operatorRuleDefinitions[kind].path + '/' + ids[kind];
  const stored = async (kind, expectedStatus) => {
    const route = ruleUrl(kind);
    const response = await request.get(base + route,{maxRedirects:0});
    const code = response.status();
    const {body,receipt} = await operatorHttpResponse(response,'GET',route,expectedStatus ?? ([200,404].includes(code) ? code : 200),record);
    return {method:'GET',path:route,status:code,responseSha256:receipt.responseSha256,
      ...(code===200 && kind==='template' && {ruleKind:body.rule.ruleKind}),
      value:code === 404 ? null : ruleProjection(body[operatorRuleDefinitions[kind].key],kind)};
  };
  const matchRegistry = async (route,key,field,id) => {
    const rows = (await read(request,base + route))[key].filter(row => row[field] === id);
    assert(rows.length <= 1);
    return rows[0];
  };
  const ownedSourceRecord = () => matchRegistry(sources,'sources','sourceId',ownedSource);
  const ownedViewRecord = () => matchRegistry(views,'views','viewId',ownedView);
  const viewBinding = row => ({sourceId:row.sourceId,viewId:row.viewId,defaultRuleId:row.defaultRuleId,
    allowedRuleIds:row.allowedRuleIds});
  const protectedHash = async () => {
    const rules = await read(request,base + catalog);
    const registry = await read(request,base + sources);
    const published = await read(request,base + views);
    return digest(JSON.stringify([rules.profiles,rules.rules,rules.vaRules,
      registry.sources.filter(row => row.sourceId !== ownedSource),
      published.views.filter(row => row.viewId !== ownedView)]));
  };
  const disableOwnedFixture = async requireActive => {
    const cleanupErrors = [];
    for (const [created,reader,route] of [[createdView,ownedViewRecord,views],[createdSource,ownedSourceRecord,sources]]) {
      try {
        const status = await disableOperatorFixture(request,base,route,created,reader,['U7 rule preview'],record);
        if (requireActive) assert.equal(status,200);
      } catch (error) { cleanupErrors.push(error); }
    }
    if (cleanupErrors.length === 1) throw cleanupErrors[0];
    if (cleanupErrors.length) throw new AggregateError(cleanupErrors,'Operator rule fixture cleanup');
  };
  const ownedRules = new Set();
  try {
    record = operatorJournal(dir);
    const identity = await operatorIdentity(request,base,'rule:write');
    const fixture = await operatorFixturePreflight(request,base,{...operatorRuleSource,canonicalSourceKey:'file:' + ownedFile},record);
    const protectedBefore = await protectedHash();
    createdSource = await createOperatorFixture(request,base,sources,{
      sourceId:ownedSource,displayName:'U7 rule preview',kind:'file',file:ownedFile,enabled:true,
    },record);
    assert.equal(createdSource.canonicalSourceKey,'file:' + ownedFile);
    createdView = await createOperatorFixture(request,base,views,{
      sourceId:ownedSource,viewId:ownedView,displayName:'U7 rule preview',enabled:true,allowedOverlayModes:['raw','va-overlay'],
    },record);
    await observeLocalMedia(context,runtime,localIcePort,blocked);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.name));
    const traffic = operatorWriteTraffic(page,base,pathname => /^\/lab\/analysis\/(?:profiles|rules|va-rules)(?:\/|$)/.test(pathname),record);
    const binding = operatorWriteTraffic(page,base,pathname => /^\/ops\/api\/views(?:\/|$)/.test(pathname),record);
    const route = '/ops/rules';
    const channelRoute = base + route + '#channel=' + ownedSource;
    assert.equal((await page.goto(channelRoute)).status(),200);
    await page.locator('[data-rules-channel="' + ownedSource + '"]').waitFor();
    await appearance(page,390,'en','dark');
    await revealRule(page.locator('#opsRulesPrereqSummary'));
    await page.locator('.rules-workspace-readiness-grid #opsRulesPrereqSummary').waitFor();
    await page.locator('#rule-checks > summary').click();
    await revealRule(page.locator('#opsScenarioBuilderType'));
    await page.locator('.rules-workspace-assist-grid [data-testid="ops-scenario-builder"]').waitFor();
    await page.locator('#rule-drafts > summary').click();
    await page.locator('.rule-list #opsVaRulesSection').waitFor();
    assert.equal(traffic.count(),0);
    const save = page.locator('#opsRulesComposerSave');
    const picker = id => page.locator('#' + id);
    const select = async (id,value) => {
      assert.deepEqual(await picker(id).selectOption(value),[value]);
      assert.equal(await picker(id).inputValue(),value);
    };
    const actions = [], validations = [], linkTraffic = [];
    const identify = async kind => {
      ids[kind] = await picker('ops' + operatorRuleDefinitions[kind].mode + 'IdInput').inputValue();
      assert.match(ids[kind],/^[1-9]\d*$/);
      assert.equal((await stored(kind,404)).value,null);
    };
    const invalid = async (kind,field,expected) => {
      const before = traffic.count();
      assert.equal(await field.inputValue(),expected);
      await save.click();
      await status(page,'error');
      const sample = {kind,value:await field.inputValue(),state:await picker('opsRuleSaveProgress').getAttribute('data-stage'),
        storedStatus:(await stored(kind)).status,writes:traffic.count()-before};
      assert.deepEqual(sample,{kind,value:expected,state:'error',storedStatus:404,writes:0});
      validations.push(sample);
    };
    const capture = async (kind,action) => {
      const spec = operatorRuleDefinitions[kind];
      const deleting = action === 'delete';
      const index = action === 'create' ? 0 : 1;
      const start = traffic.count();
      const linkStart = binding.count();
      const selector = page.locator(`[data-ops-rule-action="delete-${spec.table}"][data-ops-rule-id="${ids[kind]}"]`);
      const idControl = picker('ops' + spec.mode + 'IdInput');
      let input;
      if (deleting) {
        if (kind === 'va') {
          const linked = (await read(request,base + views)).views.filter(view =>
            view.defaultRuleId === ids.va || view.allowedRuleIds.includes(ids.va));
          assert(linked.length === 1 && linked[0].viewId === ownedView && linked[0].sourceId === ownedSource,
            'VA rule binding ownership before removal');
        }
        const before = await stored(kind);
        await revealRule(selector.locator("xpath=ancestor::details[@data-testid]"));
        await clickRowAction(page,selector);
        await picker('opsRulesStatus').filter({hasText:'다시 누르면 실행합니다.'}).waitFor();
        assert.deepEqual(await stored(kind),before);
        input = {id:await selector.getAttribute('data-ops-rule-id'),confirmationWrites:traffic.count()-start};
        assert.equal(input.confirmationWrites,0);
        await revealRule(selector.locator("xpath=ancestor::details[@data-testid]"));
        await clickRowAction(page,selector);
      } else {
        input = {id:await idControl.inputValue(),value:await page.locator(spec.selector).inputValue()};
        assert.deepEqual(input,{id:ids[kind],value:spec.values[index]});
        await save.click();
      }
      const [write] = await traffic.read(start,[[deleting ? 'DELETE' : 'PUT',ruleUrl(kind),200]],
        (submitted,response) => {
          if (deleting) {
            assert.equal(submitted,null);
            assert.equal(response.ok,true);
            assert.equal(response.deleted,ids[kind]);
            return {submitted:null,returned:null};
          }
          assert(response.ok === true && response.status === (action === 'create' ? 'created' : 'updated'),
            'operator rule mutation ownership');
          const returned = ruleProjection(response[spec.key],kind);
          assert.equal(returned.id,ids[kind]);
          if (action === 'create') ownedRules.add(kind);
          return {submitted:ruleProjection(submitted,kind),returned,
            ...(kind==='template' && {submittedKind:submitted.ruleKind,returnedKind:response[spec.key].ruleKind})};
        });
      if (kind === 'va' && action !== 'update') {
        const [write] = await binding.read(linkStart,[['PUT',views + '/' + ownedView,200]],(submitted,response) => {
          assert.equal(response.ok,true);
          return {submitted:viewBinding(submitted),returned:viewBinding(response.view)};
        });
        linkTraffic.push(write);
      }
      if (deleting) await selector.waitFor({state:'detached'});
      else {
        await picker('opsRulesComposerSave:enabled').waitFor();
        await status(page,'complete');
      }
      assert.equal(traffic.count()-start,1);
      assert.equal(binding.count(),linkTraffic.length);
      const readback = await stored(kind,deleting ? 404 : 200);
      if (deleting) ownedRules.delete(kind);
      const audit = await operatorAudit(request,base,identity,'rules',action,spec.target + ':' + ids[kind],
        action === 'create' ? null : expectedOperatorRule(ids,kind,deleting ? 1 : 0,false),
        deleting ? null : expectedOperatorRule(ids,kind,index,false),row => row === null ? null : ruleProjection(row,kind,false));
      actions.push({kind,action,input,write,readback,audit});
    };
    const edit = async kind => {
      await picker('opsRulesComposerSave:enabled').waitFor();
      const {selector,values} = operatorRuleDefinitions[kind];
      const field = page.locator(selector);
      assert.equal(await field.inputValue(),values[0]);
      await field.fill(values[1]);
      await capture(kind,'update');
    };
    await revealRule(picker('opsRulesPrereqProfilesAction'));
    await picker('opsRulesPrereqProfilesAction').click();
    const fps = picker('opsProfileFpsInput');
    await fps.waitFor();
    await identify('profile');
    await fps.fill('0');
    await invalid('profile',fps,'0');
    await fps.fill('7');
    await capture('profile','create');
    await edit('profile');
    await picker('opsRulesComposerClose').click();

    const assistStart = traffic.count();
    await revealRule(picker('opsScenarioBuilderType'));
    await select('opsScenarioBuilderType','loitering');
    await select('opsScenarioBuilderPreset','doorway');
    await picker('opsScenarioBuilderApply').click();
    await picker('opsEventRuleTypeSelect').waitFor();
    const assist = {type:await picker('opsEventRuleTypeSelect').inputValue(),
      preset:await picker('opsEventRulePresetSelect').inputValue(),mode:await picker('opsEventRuleModeSelect').inputValue(),
      writes:traffic.count()-assistStart};
    assert.deepEqual(assist,{type:'loitering',preset:'doorway',mode:'scenario',writes:0});
    await select('opsEventRuleModeSelect','event');
    await select('opsEventRuleTypeSelect','line-crossing');
    await select('opsEventRuleLineDirectionSelect','forward');
    await identify('template');
    await picker('opsEventRuleConfidenceInput').fill('0.31');
    await capture('template','create');
    await edit('template');
    await picker('opsRulesComposerClose').click();

    await page.goto(channelRoute);
    await picker('opsAddVaRuleBtn').click();
    await page.locator('#opsCreateVaRuleBtn[aria-disabled="false"]').click();
    await picker('opsVaRuleChannelSelect').waitFor();
    await select('opsVaRuleChannelSelect',ownedSource);
    const selectedSource=await picker('opsVaRuleChannelSelect').inputValue();
    await identify('va');
    await select('opsVaRuleProfileSelect',ids.profile);
    await picker('opsVaRuleNameInput').fill('U7 operator line');
    await select('opsVaRuleTemplateSeedSelect','');
    await invalid('va',picker('opsVaRuleTemplateSeedSelect'),'');
    await select('opsVaRuleTemplateSeedSelect',ids.template);
    const layouts = [];
    for (const width of operatorLayoutWidths) {
      await appearance(page,width,'en','dark');
      layouts.push(await visibleControl(save));
    }
    await appearance(page,390,'en','dark');
    const video = await preview(page,runtime,path.join(dir,'operator'),ownedView);
    await capture('va','create');
    await edit('va');
    const link = viewBinding(await ownedViewRecord());
    await picker('opsRulesComposerClose').click();
    for (const kind of ['va','template','profile']) {
      await picker('opsAdd' + operatorRuleDefinitions[kind].mode + 'Btn').click();
      await capture(kind,'delete');
    }
    const detached = await ownedViewRecord();
    await disableOwnedFixture(true);
    const cleanup = {profile:(await stored('profile')).status,template:(await stored('template')).status,
      va:(await stored('va')).status,source:(await ownedSourceRecord()).enabled,view:(await ownedViewRecord()).enabled,
      defaultRuleId:detached.defaultRuleId,allowedRuleIds:detached.allowedRuleIds,
      counts:ruleResourceCounts((await read(request,base + '/ops/api/runtime/status')).sourceLifecycle)};
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    result = assertOperatorRules({role:identity.role,scope:identity.scope,actorSha256:identity.actorSha256,route,ids,
      selectedSource,assist,validations,actions,layouts,video,link,linkTraffic,cleanup,fixture,protectedBefore,protectedAfter:await protectedHash()});
  } catch (error) {
    failures.push(error);
  } finally {
    if (!result) {
      for (const kind of ['va','template','profile']) {
        if (!ownedRules.has(kind)) continue;
        try {
          const current = await stored(kind);
          if (current.status !== 404) {
            const matching = [0,1].some(index => {
              try {
                assertOperatorRuleProjection(current.value,expectedOperatorRule(ids,kind,index));
                return true;
              } catch { return false; }
            });
            assert(matching,'owned rule readback differs');
            const route = ruleUrl(kind);
            const {body} = await operatorHttpResponse(await request.delete(base + route,{maxRedirects:0}),'DELETE',route,200,record);
            assert(body.ok === true && body.deleted === ids[kind],'owned rule delete acknowledgment');
            await stored(kind,404);
          }
        } catch (error) { failures.push(error); }
      }
      try { await disableOwnedFixture(); } catch (error) { failures.push(error); }
    }
    try { await context.close(); } catch (error) { failures.push(error); }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures,'Operator rule operation and cleanup');
  return result;
}
