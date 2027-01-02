// 파일 용도: 게시 종료·무구독·수신 상태를 운영 응답, 시청자 응답 및 목록 표시와 대조한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {roleContext,eventually,resources} from './live_browser.mjs';
import {frames} from './workspace_frames.mjs';
import {prepareManagement} from './management_browser.mjs';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';

const names=['정문','중앙 공원','휴게실','식당','지하 주차장','서문','관리 전용'];
const ids=names.map((_,i)=>String(9001+i));
const missingId='9108',missingFile='fixture-missing.mp4';

export function prepareConnections(tmp,sources,env){
  prepareManagement(tmp,sources,env);
  const dir=tmp+'/registry/',read=k=>JSON.parse(fs.readFileSync(dir+k+'.json','utf8'));
  const sample=read('sources').sources,view=read('views').views[0];
  const rows=ids.map((sourceId,i)=>{
    const row={...sample[0],sourceId,displayName:names[i]};
    if(i===0||i===2)return sample[i];
    delete row.file;
    delete row.canonicalSourceKey;
    if(i===4)return {...row,kind:'rtsp',rtspUrl:'rtsp://127.0.0.1:1/fixture-private'};
    return {...row,kind:'webrtc',webrtcSourceId:'fixture-'+({1:'ended',3:'starting',5:'unknown',6:'hidden'})[i]};
  });
  fs.writeFileSync(dir+'sources.json',JSON.stringify({sources:rows}));
  fs.writeFileSync(dir+'views.json',JSON.stringify({views:ids.map((sourceId,i)=>({...view,
    viewId:sourceId,sourceId,displayName:names[i],showDashboard:true}))}));
}

export async function checkConnections(browser,{runtime},isolate){
  const base=runtime.httpBase,headers={Origin:base};
  const admin=await roleContext(browser,runtime,'admin',isolate);
  const api=admin.context.request;
  const username='dashboard-health',password=generateTestPassword(username);
  const allowed=ids.slice(0,-1);
  let viewer,tapPath;
  try{
    const created=await api.post(base+'/ops/api/users',{headers,data:{username,password,role:'viewer',
      mustChangePassword:false,scopes:['view:read:'+missingId,
        ...allowed.flatMap(id=>['view:read:'+id,'dashboard:read:'+id,'metadata:read:'+id])]}});
    assert.equal(created.status(),201);
    viewer=await roleContext(browser,runtime,'viewer',isolate,password,username);
    const {context,blocked}=viewer;
    const root=base+'/client/api/views';
    const file=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources,'utf8')).sources[2].file;
    const tap=await api.post(base+'/lab/analysis/taps?file='+encodeURIComponent(file)+'&va=1&detector=dummy&fps=4&maxQueue=1',{headers});
    const {tapId}=await tap.json();
    assert(tapId);
    tapPath=base+'/lab/analysis/taps/'+encodeURIComponent(tapId);
    await eventually(async()=> (await (await api.get(tapPath)).json()).tap?.hasLatestFrame,'no received frame',12000);
    const ops=(await (await api.get(base+'/ops/api/source-health')).json()).sourceHealth;
    const list=(await (await context.request.get(root)).json()).views.map(v=>v.viewId).sort();
    assert.deepEqual(list,allowed);
    const failures=[];
    const check=(key,ok)=>{if(!ok)failures.push(key);};
    const expected=['no-subscriber','unreachable','receiving','initializing','no-subscriber','no-subscriber','unreachable'];
    const forbidden=/fixture-|rtsp:|unreachable|reconnectCount|lastReconnect|관리 전용|debugCounters|passwordHash|sessionToken/i;
    for(const [i,id] of ids.entries()){
      const health=ops.find(row=>row.sourceId===id);
      const response=await context.request.get(root+'/'+id+'/dashboard');
      const result=await response.json();
      console.log(id,health?.status,health?.reason,response.status(),result.health?.status,result.health?.disconnected);
      check('ops '+id,health?.reason===expected[i]);
      check('private '+id,!forbidden.test(JSON.stringify(result)));
      if(!allowed.includes(id)){
        check('hidden',response.status()===403&&!result.health);
        continue;
      }
      check('existing status '+id,result.health?.status===(i===2?'live':'offline'));
      check('only public keys '+id,Object.keys(result.health??{}).sort().join(',')===
        'connectionStatus,disconnected,lastFrameAgeMs,live,metadataAgeMs,metadataStatus,stale,status,summary,videoFrameStatus,warningLevel');
      check('disconnect '+id,result.health?.disconnected===(i===1));
    }
    const page=await context.newPage();
    page.setDefaultTimeout(5000);
    const open=async()=>{
      await page.goto(base+'/client/dashboard');
      await page.locator('.camera-row .viewer-condition').nth(allowed.length-1).waitFor();
      await page.waitForLoadState('networkidle');
    };
    await open();
    const rows=page.locator('.camera-row');
    const row=i=>rows.filter({hasText:names[i]});
    await frames(page,'connection',async(lang,width)=>{
      const en=lang==='en',expected=[en?'Standby':'대기',en?'Disconnected':'연결 끊김',en?'Active':'활성'];
      const labels=await rows.evaluateAll(rs=>rs.map(r=>[r.querySelector('button.view').innerText,r.querySelector('.viewer-condition').innerText]));
      const label=' '+lang+' '+width;
      check('first'+label,labels[0][0]===names[1]);
      check('states'+label,allowed.every((_,i)=>labels.find(r=>r[0]===names[i])?.[1]===expected[i<3?i:0]));
      check('no diagnostic'+label,!forbidden.test(await page.locator('main').innerText()));
    });
    await page.setViewportSize({width:1440,height:900});
    console.log('rows',await rows.locator('.viewer-condition').allInnerTexts());
    await page.locator('#compare-open').click();
    check('priority',(await page.locator('.client-compare-card button').first().innerText())===names[1]);
    await page.selectOption('#clientDashboardCompareFilter','warnings');
    check('warnings',JSON.stringify(await page.locator('.client-compare-card button').allInnerTexts())===JSON.stringify([names[1]]));
    await page.locator('#compare-open').click();
    await row(1).locator('button.view').click();
    await page.locator('#detail .viewer-condition').waitFor();
    check('notice',/연결이 끊겼습니다/.test(await page.locator('#detail').innerText()));
    await frames(page,'disconnect-detail');
    await row(0).locator('button.view').click();
    await page.waitForFunction(()=>/대기/.test(document.querySelector('#detail .viewer-condition')?.textContent||''));
    check('standby notice',!/끊겼습니다|연결 끊김/.test(await page.locator('#detail').innerText()));
    await frames(page,'standby-detail');
    await page.route(root+'/9002/dashboard',async route=>{
      const r=await route.fetch(),json=await r.json();
      delete json.health.disconnected;
      await route.fulfill({response:r,json});
    });
    await open();
    check('legacy',await row(1).locator('.viewer-condition').innerText()==='대기');
    // 영상을 열지 못한 원인은 운영자만 본다. 시청자 응답에는 파일 경로와 소스 이름이 없어야 한다.
    for(const [name,data] of Object.entries({
      sources:{sourceId:missingId,displayName:'없는 영상',kind:'file',file:missingFile,enabled:true},
      views:{viewId:missingId,sourceId:missingId,displayName:'없는 영상',enabled:true,allowedOverlayModes:['raw'],maxTiles:1}})){
      assert.equal((await api.post(base+'/ops/api/'+name,{headers,data})).status(),201);
    }
    for(const [id,cause] of [[missingId,missingFile],[ids[1],'fixture-ended']]){
      const url=root+'/'+id+'/webrtc/session',data={overlayMode:'raw'};
      const ops=await api.post(url,{headers,data}),client=await context.request.post(url,{headers,data});
      const reason=await ops.text(),text=await client.text();
      console.log('open failure',id,ops.status(),client.status(),text);
      check('same status '+id,ops.status()===client.status()&&client.status()===400);
      check('operator reason '+id,reason.includes(cause));
      check('viewer reason '+id,text==='{"error":"live video is unavailable"}');
    }
    // 배치 저장 파일을 열 수 없을 때도 시청자에게 파일 위치를 알려주지 않는다.
    const layoutFile=path.join(path.dirname(runtime.registrySeedPayloadPaths.sources),'.media_server.client_live_layout_preferences.jsonl');
    const layoutUrl=base+'/client/api/preferences/live-layout';
    assert.equal(fs.existsSync(layoutFile),false);
    fs.writeFileSync(layoutFile,'',{mode:0o000});
    try{
      const read=await context.request.get(layoutUrl),readText=await read.text();
      const write=await context.request.put(layoutUrl,{headers,data:{workspaceLayout:{},filters:{},overlayDefaults:{}}}),writeText=await write.text();
      console.log('layout failure',read.status(),JSON.parse(readText).warning,write.status(),writeText);
      check('layout read warning',read.status()===200&&/failed to open/.test(JSON.parse(readText).warning));
      check('layout write error',write.status()===500&&/failed to open/.test(writeText));
      check('layout path hidden',![readText,writeText].some(text=>text.includes(path.dirname(layoutFile))||text.includes('.jsonl')));
    }finally{
      fs.rmSync(layoutFile);
    }
    assert.deepEqual(await resources(api,base),{aliases:0,peers:0});
    assert.deepEqual(blocked,[]);
    assert.deepEqual([...new Set(failures)],[]);
  }finally{
    if(tapPath)assert.equal((await api.delete(tapPath,{headers})).status(),200);
    await viewer?.context.close();
    await admin.context.close();
  }
}
