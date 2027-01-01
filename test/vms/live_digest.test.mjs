// 파일 용도: 라이브 상태 카드의 한영 표시·등급과 공식 판독기의 채널·표시·비노출 거부 사례를 검증한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkOperatingDetail, checkOpsFeedRequests } from './live_browser.mjs';
import { buildViewerSummaryCards } from '../../frontend/src/client-live/live-types.ts';
import * as runtime from '../../scripts/internal/v460_client_live_digest_oracle.mjs';

const source = {sourceStatus:'offline', connectionStatus:'disconnected', videoFrameStatus:'unavailable',
  metadataStatus:'unavailable', severity:'attention', summaryText:'source offline / disconnected', timelineHint:'source unavailable'};
const resolution = {resolutionStatus:'closed', resolutionLabel:'closed', severity:'normal',
  summaryText:'Gate / closed', timelineHint:'closed event', time:900};
const events = {
  sourceStatusDigest:{digestItems:[source]}, resolutionDigest:{digestItems:[resolution]},
  eventDigest:{digestItems:[{severity:'normal'}]}, maintenanceDigest:{digestItems:[{severity:'normal'}]},
  clientImpactForecast:{digestItems:[{severity:'normal',commandPlanImpact:'command plan impact is summarized without command plan details'}]},
};
const payload = {view:{viewId:'A'},events};
const samples = [
  ['sourceStatusDigest',source, '분석 스트림 대기 · 미연결', 'Analysis stream standby · disconnected',
    ['대기','미연결','영상 대기','메타데이터 미제공','분석 탭 대기','주의'],
    ['Standby','Disconnected','Video standby','Metadata unavailable','Analysis standby','Attention']],
  ['resolutionDigest',resolution, 'Gate / 처리 완료', 'Gate / Closed',
    ['처리 완료','종료된 이벤트','900ms','정상'],['Closed','Closed event','900ms','Normal']],
];

for (const en of [false,true]) {
  test('라이브 등급·상태·시각 표시 '+(en?'en':'ko'),()=>{
    const cards=buildViewerSummaryCards(payload,en);
    for (const [i,sample] of samples.entries()) {
      const item=cards[i].items[0];
      assert.deepEqual(item.meta,sample[en?5:4]);
      assert.equal(item.headline,sample[en?3:2]);
    }
    for (const index of [2,3,6]) assert(cards[index].items[0].meta.includes(en?'Normal':'정상'));
    assert(cards[3].items[0].meta.includes(en?'Planned work is summarized':'예정된 작업 영향 요약'));
  });

  for(const [key,api,koTitle,enTitle,koMeta,enMeta] of samples){
    test('공식 판독기가 '+key+' 정상 표시와 결함을 구분 '+(en?'en':'ko'),()=>{
      const states = Object.fromEntries(Object.entries(api).filter(([k])=>k.endsWith('Status')||k==='resolutionLabel'||k==='severity'));
      const read={lang:en?'en':'ko',viewId:'A',selected:'A',allowed:['A'],text:'Gate',
        rows:[{states,headline:en?enTitle:koTitle,meta:[...(en?enMeta:koMeta)]}]};
      const check=(r,data=payload)=>runtime.verifyLiveDigestDisplay(key,'A',data,r,['교대 시 점검 필요']);
      assert.doesNotThrow(()=>check(read));
      assert.throws(()=>check(read,{...payload,view:{viewId:'B'}}));
      for(const mutate of [
        r=>{r.viewId='B';},r=>{r.selected='B';},r=>{r.allowed=['B'];},r=>{r.allowed.push('unassigned');},
        r=>{r.rows[0].states.severity='info';},r=>{r.rows[0].meta[0]='wrong';},
        r=>{r.rows[0].meta=en?koMeta:enMeta;},r=>{r.rows[0].headline='missing translation';},
        r=>{r.text+=' 교대 시 점검 필요';},r=>{r.text+=' https://camera.invalid/stream';},
        r=>{r.text+=' viewer-safe';},
      ]){
        const broken=structuredClone(read);mutate(broken);assert.throws(()=>check(broken));
      }
    });
  }
}

test('등록된 UI-068·072 완료 조건이 문서 언어에 맞는 실제 카드 문구를 요구한다', async()=>{
  const {readFileSync}=await import('node:fs');
  const {evaluateSemanticExpectation}=await import('../../scripts/internal/v390_ui_completion_oracle_lib.mjs');
  const manifest=JSON.parse(readFileSync(new URL('../fixtures/v390_ui_native_exact_cases.json',import.meta.url)));
  const variants={
    'UI-068':['처리 상태 요약 허용된 이벤트의 처리 결과 요약입니다. 처리 완료 종료된 이벤트',
      'Resolution summary Summary of resolved events for this channel. Closed Closed event'],
    'UI-072':['채널 연결 상태 허용된 채널의 영상 및 메타데이터 연결 상태입니다. 영상 대기 메타데이터 미제공',
      'Channel connection status Connection health for this permitted channel. Video standby Metadata unavailable'],
  };
  for(const [id,[ko,en]] of Object.entries(variants)){
    const spec=manifest.cases.find(c=>c.caseId===id).workflow.expectedResults[0].completion.readbackExpectation;
    const check=(lang,text)=>evaluateSemanticExpectation(spec,{after:{lang,text}});
    assert(check('ko',ko));assert(check('en',en));
    assert(!check('ko',en));assert(!check('en',ko));
  }
});

test('SRC-028·CLIENT-018 원래의 서로 다른 권한 표시가 현재 생성된 마크업에 연결된다',async()=>{
  const {readFileSync}=await import('node:fs');
  const manifest=JSON.parse(readFileSync(new URL('../fixtures/v390_ui_native_exact_cases.json',import.meta.url)));
  for(const [id,markers] of [
    ['SRC-028',['data-client-preview-boundary','data-client-active','data-vms-react-live']],
    ['CLIENT-018',['client-preview-redaction-strip','data-admin-preview-state','hidden']],
  ]){
    const row=manifest.cases.find(c=>c.caseId===id);
    const state=row.workflow.expectedProductState;
    for (const marker of markers) assert(state.locator.anchor.includes(marker),id+' '+marker);
  }
});

test('시청자 카드의 제목과 상태 속성에 소스 주소가 들어오면 제외한다',()=>{
  const item={...source,summaryText:'https://camera.invalid/feed',sourceStatus:'https://camera.invalid/status'};
  const card=buildViewerSummaryCards({events:{sourceStatusDigest:{digestItems:[item]}}},false)[0];
  assert(!JSON.stringify(card.items).includes('camera.invalid'));
});

// 격리 브라우저 검사에서는 빌드한 제품 JS/CSS만 로드하고 모든 네트워크를 메모리 fixture로 응답한다.
if(process.env.VMS_LIVE_DIGEST_BROWSER==='1') test('제품 라이브 DOM 결함 재주입과 대시보드·이벤트 기존 판독 호환',async()=>{
  const fs=await import('node:fs');
  const {resolvePlaywrightModule}=await import('../../scripts/internal/v390_ui_native_adapter.mjs');
  const {clientStatus}=await import('../../scripts/internal/v390_ui_case_runtime.mjs');
  const {extractNamedFunctionBlock}=await import('../../scripts/internal/source_block_assertion_utils.mjs');
  const {playwright}=resolvePlaywrightModule();
  const browser=await playwright.chromium.launch({executablePath:process.env.VMS_CHROME_EXECUTABLE || undefined});
  try{
    const assets=new URL('../../frontend/dist/client/assets/',import.meta.url);
    const names=fs.readdirSync(assets);
    const view={viewId:'A',displayName:'Gate',sourceKind:'file',maxTiles:1,showDashboard:true,showEvents:true,allowedOverlayModes:['raw']};
    const owned=structuredClone(payload);
    owned.view=view;
    const status=owned.events.sourceStatusDigest;
    Object.assign(status,{schema:'media-server.client.source-status-digest.v1',viewerSafe:true,publishedViewScoped:true});
    for(const field of ['sourceUrl','rawLocator','rawJson','debugMaterial','credentialMaterial','operatorMaterial','ruleEditor','actionControls'])
      status[field+'Included']=false;
    const privateValues=['교대 시 점검 필요','/private/camera-1.mp4'];
    for(const lang of ['ko','en']){
      const page=await browser.newPage();
      try{
        const preference=Promise.withResolvers();
        const viewB={...view,viewId:'B',displayName:'Depot'};
        const second=structuredClone(owned);
        second.view=viewB;
        second.events.resolutionDigest.digestItems[0].summaryText='Depot / closed';
        await page.route('**/*',async route=>{
          const url=new URL(route.request().url());
          if(url.origin!=='http://live.invalid') return route.abort();
          if(url.pathname==='/client/live')return route.fulfill({contentType:'text/html',body:
            '<!doctype html><html lang="'+lang+'"><link rel="stylesheet" href="/app.css"><body class="client-shell" data-client-active="live" data-vms-react-live="true"><main class="workspace"><div id="detail"></div></main>'+
            '<script type="application/json" id="views-data">'+JSON.stringify({views:[view,viewB]})+'</script><script type="module" src="/app.js"></script></body></html>'});
          if(['/app.js','/app.css'].includes(url.pathname)){
            const ext=url.pathname.split('.').pop();
            const file=names.find(n=>n.startsWith('client-') && n.endsWith('.'+ext));
            return route.fulfill({contentType:ext==='js'?'application/javascript':'text/css',body:fs.readFileSync(new URL(file,assets))});
          }
          if(url.pathname==='/client/api/preferences/live-layout'){
            await preference.promise;
            const preset={schema:'media-server.client-live-layout.v1',workspaceLayout:{gridSize:1},tiles:[{slot:0,viewId:'A'}]};
            return route.fulfill({json:{userPreference:preset,rolePreset:preset}});
          }
          return route.fulfill({json:url.pathname.startsWith('/client/api/views/A/') ? owned :
            url.pathname.startsWith('/client/api/views/B/') ? second : {}});
        });
        const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/client/api/views/A/events');
        await page.goto('http://live.invalid/client/live');
        const body=await (await response).json();
        await page.locator('#liveGridSize').selectOption('2');
        const received=page.waitForResponse(r=>r.url().endsWith('/client/api/preferences/live-layout'));
        preference.resolve();
        await received;
        await page.waitForFunction(()=>!document.querySelector('#liveApplyUserLayoutPreference').disabled &&
          !document.querySelector('#liveApplyRoleLayoutPreset').disabled,null,{timeout:3000});
        assert.equal(await page.locator('#liveGridSize').inputValue(),'2');
        const screen={page,reply:async route=>{assert.equal(route,'/client/api/views/A/events');return body;}};
        const observed=await clientStatus(screen,'live','A',privateValues,['A','B']);
        assert(observed.safe && !observed.controls && !observed.forbidden);
        assert.deepEqual(observed.items,observed.displayed);
        const selector='[data-testid="client-safe-resolution-digest"]';
        const verify=(data=body)=>runtime.readLiveDigestDisplay(screen,selector,'resolutionDigest','A',data,privateValues,['A','B']);
        await verify();
        await assert.rejects(verify({...body,view:{viewId:'B'}}),/scope mismatch/);
        const row=page.locator(selector+' .live-summary-item');
        await row.evaluate(e=>{e.dataset.severity='attention';});
        await assert.rejects(verify(),/attribute mismatch/);
        await row.evaluate(e=>{e.dataset.severity='normal';});
        const meta=row.locator('.live-summary-meta > span').first();
        const original=await meta.innerText();
        await meta.evaluate((e,text)=>{e.textContent=text;},lang==='ko'?'Closed':'처리 완료');
        await assert.rejects(verify(),/translation mismatch/);
        await meta.evaluate((e,text)=>{e.textContent=text;},original);
        for(const leak of [...privateValues,'https://camera.invalid/feed']){
          await page.evaluate(value=>{const p=document.createElement('p');p.id='leak';p.textContent=value;document.body.append(p);},leak);
          await assert.rejects(verify(),/private material/);
          await page.locator('#leak').evaluate(e=>e.remove());
        }
        await verify();
        for(const [id,previous] of [['B',body],['A',second]]){
          const [selected]=await Promise.all([
            page.waitForResponse(r=>new URL(r.url()).pathname==='/client/api/views/'+id+'/events'),
            page.evaluate(viewId=>{location.hash='view='+viewId;},id),
          ]);
          const data=await selected.json();
          await page.locator(selector+' .live-summary-item strong').filter({hasText:id==='B'?'Depot':'Gate'}).waitFor();
          await runtime.readLiveDigestDisplay(screen,selector,'resolutionDigest',id,data,privateValues,['A','B']);
          await assert.rejects(runtime.readLiveDigestDisplay(screen,selector,'resolutionDigest',id,previous,privateValues,['A','B']),/scope mismatch/);
        }
      }finally{await page.close();}
    }
    const cpp=fs.readFileSync(new URL('../../src/ingress/product_ui_client_scripts.cpp',import.meta.url),'utf8');
    const block=extractNamedFunctionBlock(cpp,'renderClientSafeSourceStatusDigest');
    // 비어 있지 않은 신뢰된 테스트 문자열만 renderer에 전달한다.
    const render=Function('escapeHtml',block+';return renderClientSafeSourceStatusDigest;')(String);
    for(const route of ['dashboard','events']){
      const page=await browser.newPage();
      try{
        await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset=utf-8>'+render(status)}));
        await page.goto('http://live.invalid/client/'+route);
        const observed=await clientStatus({page,reply:async path=>{
          assert.equal(path,'/client/api/views/A/'+route);return owned;
        }},route,'A',privateValues);
        assert.deepEqual(observed.displayed,observed.items);
        assert(observed.safe && !observed.controls && !observed.forbidden);
      }finally{await page.close();}
    }
  }finally{await browser.close();}
});

test('선택마다 두 운영 이벤트와 시청자 하나의 이름·시각·상세·비노출을 대조한다',async()=>{
  const {assertConsoleEvents}=await import('../../scripts/internal/current_feature_registry.mjs');
  const seeds=['9001','9002'].map((channelId,i)=>({channelId,id:'event-'+i,updateTime:1700000000010+i}));
  const row=(i,ops)=>{
    const {channelId:view,id:fixtureEvent,updateTime}=seeds[i];
    const href=ops?'/ops/events#channel='+view+'&eventId='+fixtureEvent+'&updateTime='+updateTime:
      '/client/events#view='+view+'&event='+fixtureEvent;
    return {view,fixtureEvent,updateTime,href,lang:i?'en':'ko',title:i?'Person detected':'사람 감지',
      text:i?'UI Fulltest VA Visual Matrix':'UI Fulltest Playback',visible:true,nonExposure:true,otherEventPresent:false};
  };
  const events=[[row(0,true),row(1,true)],[row(0,true),row(1,true)]];
  const args=[events,row(0,false),row(1,false),seeds,seeds,['9001','9002']];
  assertConsoleEvents(...args);
  for(const alter of [a=>a[0][1].pop(),a=>a[0][0].reverse(),a=>a[0][0][1].updateTime++,
    a=>a[0][1][1].href+='&extra=1',a=>a[0][1][0].text='Live camera 1',a=>a[0][0][0].visible=false,
    a=>a[1].title='person',a=>a[1].otherEventPresent=true,a=>a[2].nonExposure=false,
    a=>a[2].fixtureEvent='event-0',a=>a[1].href=a[0][0][0].href]){
    const copy=structuredClone(args);alter(copy);assert.throws(()=>assertConsoleEvents(...copy));
  }
});

test('운영 상세는 정확한 이벤트 키와 언어를 요구하고 시나리오 원문과 경쟁 기록을 거부한다',()=>{
  const event={channelId:'A',eventId:'evt-1',updateTime:1234,eventType:'presence'};
  const detail={key:['A','evt-1','1234'],title:'감지',en:false,text:'감지 · 정문'};
  const read=patch=>checkOperatingDetail({...detail,...patch},event,'Live camera 1','conflicting row');
  read({});
  read({en:true,title:'Detection'});
  for(const patch of [{key:['B','evt-1','1234']},{key:['A','evt-2','1234']},{key:['A','evt-1','1235']},
    {en:true},{title:'presence'},{text:'Live camera 1'},{text:'conflicting row'}]) {
    assert.throws(()=>read(patch),assert.AssertionError);
  }
});

test('첫 페이지 반복 조회와 후속 페이지 수를 구별하고 시청자 요청을 거부한다',()=>{
  assert.throws(()=>checkOpsFeedRequests(false,1,2,true,true));
  checkOpsFeedRequests(false,2,2,true,true);
  checkOpsFeedRequests(false,2,0,false,false);
  assert.throws(()=>checkOpsFeedRequests(false,2,1,true,true));
  assert.throws(()=>checkOpsFeedRequests(false,2,2,true,false));
  checkOpsFeedRequests(true,0,0,false,false);
  assert.throws(()=>checkOpsFeedRequests(true,1,0,false,false));
  assert.throws(()=>checkOpsFeedRequests(true,0,1,false,false));
});
