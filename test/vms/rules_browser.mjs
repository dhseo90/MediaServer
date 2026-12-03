// 파일 용도: 격리한 제품에서 실제 미리보기 좌표와 Rule·Profile 저장, 채널 연결 복구를 대조한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  eventually, observeLocalMedia, observeStart, released, roleContext, selectedPair
} from './live_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./rules_cases.json', import.meta.url)));
const sourceId = '9611';
const viewId = '9612';
const file = 'sample_h264_video_only.mp4';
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

async function currentView(request, base) {
  const found = (await read(request,base + views)).views.filter(view => view.viewId === viewId);
  assert.equal(found.length,1);
  return found[0];
}

async function seed(request, base) {
  const source = {sourceId,displayName:'Rules camera',kind:'file',file,enabled:true};
  const view = {sourceId,viewId,displayName:'Rules preview',enabled:true,allowedOverlayModes:['raw','va-overlay'],
    showDashboard:true,showEvents:false,showMetadataSummary:false,maxTiles:2,clientGroups:['North Wing']};
  for (const [endpoint,data] of [['/ops/api/sources',source],[views,view]]) {
    assert.equal((await request.post(base + endpoint,{data,maxRedirects:0})).status(),201);
  }
  return view;
}

async function status(page,state) {
  const notice = page.locator('[data-rule-save-progress][data-state="' + state + '"]');
  await notice.waitFor();
  const message = (await notice.innerText()).trim();
  assert(message);
  console.log('Rule save state',state);
  return message;
}

async function appearance(page,width,language,theme) {
  await page.setViewportSize({width,height:900});
  const header = page.locator('header.app-chrome[data-vms-shell="' + (width <= 860 ? 'compact' : 'wide') + '"]');
  await header.locator('.language-select').selectOption(language);
  await page.waitForFunction(lang => document.documentElement.lang === lang,language);
  if (await page.locator('html').getAttribute('data-theme') !== theme) await header.locator('#themeToggleBtn').click();
  await page.waitForFunction(value => document.documentElement.dataset.theme === value,theme);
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
  await page.locator('#opsRulesComposerEdit').waitFor();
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
  assert(!await page.locator('[data-rule-save-progress] [role=alert]').count());
  const narrow = await visibleControl(save);
  assert.equal(narrow.label,'저장');
  await page.screenshot({path:path.join(dir,'rules-profile-320.png')});
  await saveRecord(page,save);
  const profile = await page.locator('#opsProfileIdInput').inputValue();
  assert.equal(await fps.inputValue(),'7');
  await page.locator('#opsRulesComposerEdit').click();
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
  assert.equal((await direction.innerText()).trim(),'Forward');
  assert.equal((await count.innerText()).trim(),'2/2');
  assert.equal(await page.locator(overlay + ' .ops-geometry-badge:visible').count(),0);
  assert.equal(await page.locator(overlay + ' .ops-geometry-point text:visible').count(),2);
  await page.screenshot({path:path.join(dir,'rules-video-390.png')});
  return points;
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

async function preview(page,runtime,dir) {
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
  assert.deepEqual(await sample('before'),empty);
  const session = await observeStart(page,{view:viewId},() => page.locator('#opsVaRulePreviewStartBtn').click());
  const video = page.locator('#opsVaRulePreviewVideo');
  await video.waitFor();
  await page.waitForFunction(() => {
    const player = document.querySelector('#opsVaRulePreviewVideo');
    return player.videoWidth && player.videoHeight && !player.paused && player.readyState >= 2;
  });
  const start = await video.evaluate(node => node.getVideoPlaybackQuality().totalVideoFrames);
  const pair = await selectedPair(video,Date.now()+9000,viewId);
  const points = await editLine(page,dir);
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
  return {frames,pair,points,retired,after,samples};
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
  assert.equal(rule.source.file,file);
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
  const viewPath = views + '/' + viewId;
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
  const partial = await currentView(request,base);
  assert(!partial.defaultRuleId && !partial.allowedRuleIds?.includes(ids.rule));
  const retry = page.locator('[data-rule-retry]');
  const layout = await visibleControl(retry);
  assert.equal(layout.label,'Check and retry');
  await page.screenshot({path:path.join(dir,'rules-retry-390.png')});

  const update = await request.put(base + viewPath,{data:{...view,maxTiles:3},maxRedirects:0});
  assert(update.ok());
  assert.equal((await currentView(request,base)).maxTiles,3);
  retrying = true;
  await retry.click();
  await status(page,'complete');
  await page.locator('#opsRulesComposerEdit').waitFor();
  assert.deepEqual(writes.map(write => write.pathname),[rulePath,viewPath,viewPath]);
  assert(readsAtLink.has(views) && (readsAtLink.has(catalog) || readsAtLink.has(rulePath)));
  assert.deepEqual(await storedRule(request,base,ids),saved);
  const linked = await currentView(request,base);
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

async function reopen(page,base,ids,dir) {
  await appearance(page,1600,'ko','light');
  await page.goto(base + '/ops/rules');
  await page.reload();
  const open = async (mode,action,id) => {
    await page.locator('#opsAdd' + mode + 'Btn').click();
    await page.locator('[data-ops-rule-action="view-' + action + '"][data-ops-rule-id="' + id + '"]').click();
    await page.locator('#opsRulesComposerEdit').waitFor();
  };
  await open('Profile','profile',ids.profile);
  assert.equal(await page.locator('#opsProfileFpsInput').inputValue(),'8');
  await open('EventRule','event-template',ids.template);
  assert.equal(await page.locator('#opsEventRuleTypeSelect').inputValue(),'line-crossing');
  assert.equal(await page.locator('#opsEventRuleLineDirectionSelect').inputValue(),'forward');
  await open('VaRule','va',ids.rule);
  assert.equal(await page.locator('#opsVaRuleNameInput').inputValue(),'Door line');
  assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),sourceId);
  assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),ids.profile);
  assert.equal(await page.locator('#opsVaRuleTemplateSeedSelect').inputValue(),ids.template);
  const desktop = await visibleControl(page.locator('#opsRulesComposerEdit'));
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
    const view = await seed(context.request,base);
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
    const video = await preview(page,runtime,dir);
    const recovery = await recover(page,base,save,ids,view,dir);
    const reentry = await reopen(page,base,ids,dir);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    return [{...test,result:'PASS',oracleSha256:feature.files[test.oracle],
      normal:{ids,sourceId,viewId,video,ice:flow.ice,reentry},error:{recovery,profileWrites},boundary:{narrow,mobile}}];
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
