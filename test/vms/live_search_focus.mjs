// 파일 용도: 개발 중인 번들과 네이티브 바이너리를 소유한 로컬 환경에서 라이브·검색·녹화·이벤트 브라우저 회귀에 연결한다.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ownedUiChromeArgs,secretStrippedProcessEnv,startSelfContainedUiEnvironment,
  stopSelfContainedUiEnvironment} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {resolvePlaywrightModule} from '../../scripts/internal/v390_ui_native_adapter.mjs';
import {checkRecordingDetail,prepareRecordingDetail} from './recording_detail_browser.mjs';
import {checkEventScale,prepareEventScale} from './event_scale_browser.mjs';
import {checkEventTime,prepareEventTime} from './event_time_browser.mjs';
import {checkEventOrder} from './event_order_browser.mjs';
import {checkLive,checkLiveLayouts,openLocalIce,liveChromeArgs} from './live_browser.mjs';
import {checkWorkspace,prepareRecordingInput} from './search_browser.mjs';
import {checkEvents,prepareRecordingInput as prepareEventInput} from './events_browser.mjs';
import {checkTimeline,checkRecordingRetirement} from './timeline_browser.mjs';
import {checkSearch,prepareRecordingInput as prepareTimelineInput} from './search_detail_browser.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const [suite,binaryArg]=process.argv.slice(2);
assert(['playback-idle','playback-end','login-document','login-expiry','login-idle','login-end','disconnected','media-login','media-pending','media-expiry','account-version','vlm-conditions','integrations','vlm-layout','auth-layout','viewer-navigation','supplement','client-dashboard','viewer-list','late-preview','users','users-save','rule-operator','rule-review','scenarios','rules','rule-save','channel-read','channel-save','channels','event-time','home','overview','ops-dashboard','live','search','timeline','events','event-order','recording-detail','event-lookup','event-lookup-clean','event-scale'].includes(suite),'home, overview, ops-dashboard, live, search, timeline 또는 events, event-order, recording-detail, event-lookup, event-lookup-clean, event-scale과 네이티브 바이너리 경로가 필요합니다.');
const buildPath=fs.realpathSync(binaryArg);
const [prefix]=fs.readFileSync(buildPath+'.native-sdk','utf8').split('\n');
assert(fs.statSync(prefix).isDirectory());
process.env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX=prefix;
process.env.MEDIA_SERVER_ONNXRUNTIME_ROOT=prefix;
const registry=JSON.parse(fs.readFileSync(new URL('../fixtures/current_feature_registry.json',import.meta.url)));
function feature(id){
  const definition=registry.features.find(f=>f.id===id);
  const files=Object.fromEntries(definition.oracles.map(file=>[file,
    createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
  return {id,definition,files};
}
async function isolate(context,base){
  const blocked=[];
  await context.route(url=>['http:','https:'].includes(url.protocol) && url.origin!==base, route=>{
    blocked.push('http');return route.abort();
  });
  await context.routeWebSocket(url=>url.origin!==base.replace('http:','ws:'),socket=>{
    blocked.push('websocket');socket.close();
  });
  return blocked;
}

const eventTime=suite==='event-time',home=suite==='home',overview=suite==='overview',dashboard=suite==='ops-dashboard';
const scale=suite==='event-scale',lookup=suite==='event-lookup' || suite==='event-lookup-clean';
const management=suite.startsWith('login-')||suite==='disconnected'||suite.startsWith('media-')||suite==='account-version'||suite==='late-preview'||suite==='users'||suite==='channels'||suite==='rules';
const {prepareManagement}=await import('./management_browser.mjs');
const connection=suite==='disconnected'?await import('./disconnected_browser.mjs'):null;
const playback=suite.startsWith('playback-');
const detail=suite==='recording-detail'||playback;
const order=suite==='event-order',live=suite==='vlm-conditions'||suite==='vlm-layout'||suite==='integrations'||suite==='auth-layout'||suite==='supplement'||suite==='client-dashboard'||suite==='viewer-list'||management || suite==='users-save' || suite==='scenarios' || suite.startsWith('rule-') || suite.startsWith("channel-") || eventTime || suite==='live' || order || lookup || home || overview || dashboard,events=suite==='events';
const captureEvidence=live && Boolean(process.env.VMS_CONSOLE_CAPTURES);
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'vms-live-search-'));
process.env.MEDIA_SERVER_GST_CACHE_DIR=fs.mkdtempSync(path.join(directory,'gst-'));
process.env.MEDIA_SERVER_RECORDING_ENABLED=live && !captureEvidence && suite!=='supplement'?'0':'1';
const supplement=['viewer-navigation','supplement'].includes(suite)?await import('./review_supplement_browser.mjs'):null;
let localIce,handle,browser,input,receiver,setupObservations;
try{
  if(suite==='supplement')receiver=await (await import('./events_browser.mjs')).openReviewEventPostReceiver(directory);
  if(live)localIce=await openLocalIce();
  handle=await startSelfContainedUiEnvironment({
    performLocalSetup:suite==='auth-layout'?async parameters=>{
      const {response,observations}=await (await import('./auth_browser.mjs')).checkLocalSetup(parameters,isolate);
      setupObservations=observations;
      return response;
    }:undefined,
    rootDir:root,runId:'focus'+randomUUID().replaceAll('-',''),buildPath,maxPortAttempts:1,
    observeShutdown:true,preserveShutdown:()=>{},observeEventDrain:live,localIcePort:localIce?.port,
    localSceneIndex:suite==='search',localEvidence:captureEvidence || events || detail || scale,durationRecording:management,
    localEventPost:!!receiver,
    prepareRecordingInput:supplement?async(dir,sources)=>{input=await supplement.prepareSupplement(dir,sources,buildPath);}:connection?connection.prepareConnections:management?prepareManagement:eventTime?
      (dir,sources)=>{input=prepareEventTime(dir,sources,buildPath);}:captureEvidence?
      (dir,sources)=>{ input=prepareEventInput(dir,sources,buildPath,{viewerStream:true}); }:live?undefined:(dir,sources)=>{
      input=scale?prepareEventScale(dir,sources,buildPath):detail?prepareRecordingDetail(dir,sources,buildPath):events?prepareEventInput(dir,sources,buildPath,{viewerStream:true,mismatch:true}):
        (suite==='timeline'?prepareTimelineInput:prepareRecordingInput)(dir,sources,buildPath);
    },
  });
  const {runtime,attestation:{dependency}}=handle;
  const {playwright}=resolvePlaywrightModule({modulePath:dependency.modulePath,requireExplicit:true});
  const args=ownedUiChromeArgs(runtime.httpPort);
  browser=await playwright.chromium.launch({headless:true,chromiumSandbox:true,
    args:live?liveChromeArgs(args):args,executablePath:dependency.browserExecutable,env:secretStrippedProcessEnv()});
  if(playback){
    const {checkPlaybackLogin}=await import('./playback_login_browser.mjs');
    await checkPlaybackLogin(browser,handle,isolate,input.input,suite,buildPath,directory);
  }else if(suite.startsWith('login-')){
    const {checkLoginEnd}=await import('./login_end_browser.mjs');
    await checkLoginEnd(browser,handle,isolate,localIce.port,suite);
  }else if(suite==='vlm-conditions'){
    const {checkConditions}=await import('./vlm_layout_browser.mjs');
    await checkConditions(browser,handle,isolate);
  }else if(suite==='integrations'){
    const {checkIntegrations}=await import('./integrations_browser.mjs');
    await checkIntegrations(browser,handle,feature('VMS-INTEGRATIONS'),isolate,directory);
  }else if(suite==='account-version'){
    const {checkVersions}=await import('./account_version_browser.mjs');
    await checkVersions(browser,handle,isolate);
  }else if(suite==='vlm-layout'){
    const {checkVlm}=await import('./vlm_layout_browser.mjs');
    await checkVlm(browser,handle,isolate);
  }else if(suite==='auth-layout'){
    const {checkAuth}=await import('./auth_browser.mjs');
    await checkAuth(browser,handle,feature('VMS-AUTH'),isolate,setupObservations);
  }else if(suite==='viewer-navigation'){
    const {roles}=JSON.parse(fs.readFileSync(runtime.roleStateMapPath));
    const context=await browser.newContext({storageState:roles.viewer,locale:'ko-KR',serviceWorkers:'block',timezoneId:'UTC',viewport:{width:1600,height:1000}});
    try{
      const rejected=await isolate(context,runtime.httpBase);
      const viewer=await context.newPage();
      const seed=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources)).sources.find(s=>s.sourceId==='9001');
      await supplement.verifyViewerNavigation(viewer,runtime,seed,input,(name,sample)=>{
        assert.equal(sample.status,200);console.log(name,sample.examinedNodes);
      },async(page,name,selector)=>{await page.locator(selector).screenshot({path:path.join(directory,name+'.png')});});
      assert.deepEqual(rejected,[]);
    }finally{await context.close();}
  }else if(suite==='supplement'){
    await supplement.observeSupplement(browser,handle,isolate,directory,input,receiver,localIce.port);
  }else if(suite==='client-dashboard'){
    const {checkClient}=await import('./client_dashboard_browser.mjs');
    await checkClient(browser,handle,feature('VMS-CLIENT-DASHBOARD'),isolate,directory);
  }else if(connection){
    await connection.checkConnections(browser,handle,isolate);
  }else if(suite==='viewer-list'){
    const {checkViewer}=await import('./viewer_list_browser.mjs');
    await checkViewer(browser,handle,isolate);
  }else if(suite.startsWith('media-')){
    const {checkMediaLogins}=await import('./media_login_browser.mjs');
    await checkMediaLogins(browser,handle,isolate,localIce.port,suite);
  }else if(suite==='late-preview'){
    const {checkLatePreview}=await import('./late_preview_browser.mjs');
    await checkLatePreview(browser,handle,isolate,localIce.port,directory);
  }else if(suite==='users-save'){
    const {checkUsers}=await import('./users_browser.mjs');
    await checkUsers(browser,handle,feature('VMS-USERS'),isolate,directory);
  }else if(suite==='users'){
    const {checkUserWorkspace}=await import('./user_workspace_browser.mjs');
    await checkUserWorkspace(browser,handle,isolate);
  }else if(suite==='scenarios'){
    const {checkScenarios}=await import('./scenarios_browser.mjs');
    await checkScenarios(browser,handle,feature('VMS-SCENARIOS'),isolate,directory);
  }else if(suite==='rule-operator'){
    const {checkOperatorRules}=await import('./rules_browser.mjs');
    await checkOperatorRules(browser,handle,feature('VMS-RULES'),isolate,localIce.port,directory);
  }else if(suite==='rule-review'){
    const {checkRules,checkRuleReview}=await import('./rules_browser.mjs');
    const rows=await checkRules(browser,handle,feature('VMS-RULES'),isolate,localIce.port,directory);
    await checkRuleReview(browser,handle.runtime,feature('RULE-102'),isolate,directory,rows[0].normal.ids);
  }else if(suite==='rule-save'){
    const {checkRules}=await import('./rules_browser.mjs');
    await checkRules(browser,handle,feature('VMS-RULES'),isolate,localIce.port,directory);
  }else if(suite==='rules'){
    const {checkRuleWorkspace}=await import('./rule_workspace_browser.mjs');
    await checkRuleWorkspace(browser,handle,isolate,localIce.port);
  }else if(suite==='channel-save'){
    const {checkChannels}=await import('./channels_browser.mjs');
    await checkChannels(browser,handle,feature('VMS-CHANNELS'),isolate,localIce.port,directory);
  }else if(suite==='channel-read'){
    const {checkSourceEffects,sourceEffectGroups}=await import('./source_effects_browser.mjs');
    await checkSourceEffects(browser,handle,sourceEffectGroups['--source-read'].map(feature),isolate,directory);
  }else if(management){
    const {checkChannelWorkspace}=await import('./channel_workspace_browser.mjs');
    await checkChannelWorkspace(browser,handle,isolate,localIce.port);
  }else if(eventTime){
    await checkEventTime(browser,handle,isolate,input);
  }else if(home){
    const {checkHome}=await import('./home_browser.mjs');
    await checkHome(browser,handle,isolate,localIce.port);
  }else if(overview){
    const {checkOverview}=await import('./overview_browser.mjs');
    await checkOverview(browser,handle,isolate);
  }else if(dashboard){
    const {checkDashboard,assertDashboardSamples}=await import('./ops_dashboard_browser.mjs');
    const target=feature('VMS-OPS-DASHBOARD');
    const results=await checkDashboard(browser,handle,target,isolate,localIce.port,directory);
    assertDashboardSamples(results);
    assert.equal(results.length,target.definition.uiCases.length);
  }else if(lookup){
    const {checkEventLookup}=await import('./event_lookup_browser.mjs');
    await checkEventLookup(browser,handle,isolate,suite==='event-lookup-clean');
  }else if(scale){
    await checkEventScale(browser,handle,isolate,input);
  }else if(detail){
    await checkRecordingDetail(browser,handle,isolate,input);
  }else if(order){
    await checkEventOrder(browser,handle,isolate);
  }else if(live){
    const rows=await checkLive(browser,handle,feature('VMS-LIVE'),isolate,localIce.port,true,input);
    assert.equal(rows.length,2);
    const {assertConsoleEvents}=await import('../../scripts/internal/current_feature_registry.mjs');
    const [viewer,ops]=rows;
    assertConsoleEvents(ops.normal.events,viewer.normal.events,ops.normal.previewEvents,
      viewer.boundary.eventSeeds,ops.boundary.eventSeeds,ops.normal.frames.map(f=>f.view));
    await checkLiveLayouts(browser,handle,isolate,localIce.port);
  }else if(events || suite==='timeline'){
    const target=feature(events?'VMS-EVENTS':'VMS-TIMELINE');
    const results=await (events?checkEvents:checkTimeline)(browser,handle,target,isolate,input,directory);
    assert.equal(results.length,target.definition.uiCases.length);
    assert(results.every(r=>r.result==='PASS'));
    if (!events) await checkRecordingRetirement(browser,handle,isolate,input);
  }else{
    const workspace=await checkWorkspace(browser,handle,feature('VMS-SEARCH'),isolate,input,directory);
    assert.equal(workspace.length,2);
    const detail=await checkSearch(browser,handle,feature('VMS-SEARCH-DETAIL'),isolate,input,directory);
    assert.equal(detail.length,feature('VMS-SEARCH-DETAIL').definition.uiCases.length);
  }
}finally{
  try{await browser?.close();}
  finally{
    try{if(handle)assert.equal((await stopSelfContainedUiEnvironment(handle)).status,'PASS');}
    finally{
      try{try{await receiver?.close();}finally{await localIce?.close();}}
      finally{fs.rmSync(directory,{recursive:true,force:true});}
    }
  }
}
console.log(suite+' 집중 브라우저 검사 및 자원 반환 완료');
