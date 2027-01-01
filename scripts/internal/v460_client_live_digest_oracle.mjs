// 파일 용도: 시청자 API의 두 상태 요약을 실제 선택 채널·카드 속성·표시 언어와 독립적으로 대조한다.
import assert from 'node:assert/strict';

const sourceFields = ['sourceStatus','connectionStatus','videoFrameStatus','metadataStatus','severity'];
const resolutionFields = ['resolutionStatus','resolutionLabel','severity'];
const labels = new Map(Object.entries({
  offline:['대기','Standby'], live:['활성','Active'], stale:['지연','Delayed'], connecting:['연결 중','Connecting'],
  connected:['연결됨','Connected'], disconnected:['미연결','Disconnected'],
  'video receiving':['영상 수신 중','Video receiving'], 'video connecting':['영상 연결 중','Video connecting'],
  'video stale':['영상 지연','Video delayed'], 'video unavailable':['영상 대기','Video standby'],
  'metadata fresh':['메타데이터 정상','Metadata active'], 'metadata connecting':['메타데이터 연결 중','Metadata connecting'],
  'metadata stale':['메타데이터 지연','Metadata delayed'], 'metadata unavailable':['메타데이터 미제공','Metadata unavailable'],
  normal:['정상','Normal'], info:['안내','Info'], attention:['주의','Attention'],
  'source live / connected':['분석 스트림 활성 · 연결됨','Analysis stream active · connected'],
  'source signal stale / connected':['신호 지연 · 연결됨','Signal delayed · connected'],
  'source connecting / connecting':['분석 스트림 연결 중','Analysis stream connecting'],
  'source offline / disconnected':['분석 스트림 대기 · 미연결','Analysis stream standby · disconnected'],
  'viewer-safe source status summary':['채널 연결 상태 요약','Channel status summary'],
  'signal fresh':['신호 정상','Signal normal'], 'signal delay':['신호 지연','Signal delayed'],
  'waiting for signal':['신호 대기','Waiting for signal'], 'source unavailable':['분석 탭 대기','Analysis standby'],
  closed:['처리 완료','Closed'], open:['진행 중','Open'], 'review-needed':['검토 필요','Review needed'],
  'review needed':['검토 필요','Review needed'], 'closed event':['종료된 이벤트','Closed event'],
  'closed summary':['처리 완료 요약','Closed summary'], 'active resolution':['처리 진행 중','Resolution in progress'],
  'updated resolution':['처리 상태 갱신','Resolution updated'], 'viewer-safe resolution summary':['이벤트 처리 상태 요약','Resolution status summary'],
}));

export function liveDigestLabel(value,language) {
  assert(labels.has(value),'unrecognized viewer digest status');
  return labels.get(value)[language === 'en' ? 1 : 0];
}

export function expectedLiveDigestRow(key, api, language, zone) {
  const translate=value=>liveDigestLabel(value,language);
  const source = key === 'sourceStatusDigest';
  const fields = source ? sourceFields : resolutionFields;
  const states = Object.fromEntries(fields.map(field=>[field,api[field]]));
  if(source) return {states,headline:translate(api.summaryText),meta:[
    translate(api.sourceStatus),translate(api.connectionStatus),translate('video '+api.videoFrameStatus),
    translate('metadata '+api.metadataStatus),translate(api.timelineHint),translate(api.severity),
  ]};
  const suffix = ' / '+api.resolutionLabel;
  let headline;
  if(api.summaryText === 'viewer-safe resolution summary') headline=translate(api.summaryText);
  else {
    assert(api.summaryText.endsWith(suffix),'resolution label is missing from the API summary');
    headline=api.summaryText.slice(0,-suffix.length)+' / '+translate(api.resolutionLabel);
  }
  const meta = [...new Set([translate(api.resolutionStatus),translate(api.resolutionLabel),translate(api.timelineHint)])];
  if(api.time>0) meta.push(api.time>1e12 ? new Date(api.time).toLocaleTimeString(language,{timeZone:zone}) : Math.round(api.time)+'ms');
  meta.push(translate(api.severity));
  return {states,headline,meta:[...new Set(meta)].filter(item=>item!==headline)};
}

export function verifyLiveDigestDisplay(key,target,data,read,privateValues,assignedViews=[target]) {
  assert(['sourceStatusDigest','resolutionDigest'].includes(key),'unknown live digest');
  assert(target && data.view?.viewId===target && read.viewId===target && read.selected===target &&
    assignedViews.includes(target) &&
    JSON.stringify([...read.allowed].sort())===JSON.stringify([...assignedViews].sort()),'live summary view scope mismatch');
  assert(['ko','en'].includes(read.lang),'unknown live summary language');
  assert(!/(?:https?|rtsps?|wheps?|file):\/\/|(?:operator[\s_-]*note|viewer-safe|view scope|rawLocator|sourceUrl|locator 숨김)/i.test(read.text) &&
    !privateValues.some(value=>value && read.text.includes(value)),'private material in live summary');
  const items=data.events?.[key]?.digestItems;
  assert(Array.isArray(items) && items.length>0 && read.rows.length===items.length,'live summary item count mismatch');
  items.forEach((item,index)=>{
    const expected=expectedLiveDigestRow(key,item,read.lang,read.zone);
    const row=read.rows[index];
    // 오류 메시지와 증거에는 시청자 또는 운영자 원문을 저장하지 않는다.
    assert(Object.keys(expected.states).every(field=>row.states[field]===expected.states[field]),'live summary state attribute mismatch');
    assert(row.headline===expected.headline && JSON.stringify(row.meta)===JSON.stringify(expected.meta),'live summary translation mismatch');
  });
}

export async function openLiveStatusPanel(page) {
  const toggle=page.locator('[data-live-status-toggle]');
  await toggle.waitFor({state:'visible'});
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
  await page.locator('#liveSelectedDetail').waitFor({state:'visible'});
}

export async function readLiveDigestDisplay(screen,selector,key,target,data,privateValues,assignedViews=[target]) {
  await openLiveStatusPanel(screen.page);
  const card=screen.page.locator(selector);
  await card.locator('.live-summary-item').first().waitFor({state:'visible'});
  const read=await card.evaluate((node,fields)=>{
    const text=n=>n?.checkVisibility() ? n.innerText.trim() : '';
    const workspace=document.querySelector('[data-testid="client-live-workspace"]');
    return {lang:document.documentElement.lang.split('-')[0],zone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      viewId:node.closest('[data-testid="client-live-status-summaries"]')?.dataset.viewId,
      selected:workspace?.querySelector('[data-tile].selected')?.dataset.viewId,
      allowed:Array.from(workspace?.querySelectorAll('[data-source-view]')||[],e=>e.dataset.sourceView),
      text:document.body.innerText+'\n'+Array.from(document.querySelectorAll('textarea,input'),e=>e.value).join('\n'),
      rows:Array.from(node.querySelectorAll('.live-summary-item'),item=>({
        states:Object.fromEntries(fields.map(field=>[field,item.dataset[field]])),
        headline:text(item.querySelector('strong')),meta:Array.from(item.querySelectorAll('.live-summary-meta > span'),text),
      }))};
  },key==='sourceStatusDigest'?sourceFields:resolutionFields);
  verifyLiveDigestDisplay(key,target,data,read,privateValues,assignedViews);
  return read;
}
