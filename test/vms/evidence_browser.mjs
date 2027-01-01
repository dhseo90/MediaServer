// 파일 용도: 선택한 두 원본 프레임에서 보존 응답과 재조회한 출처·PNG·디코드·권한 종료를 대조한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {prepareRecordingInput,roleContext,recordingResponse,openRecordingSearch,refreshVisualIndex,checkSearchQuery,checkSearchRows} from './search_detail_browser.mjs';

export {prepareRecordingInput};
const cases=JSON.parse(fs.readFileSync(new URL('evidence_cases.json',import.meta.url)));
const api='/ops/api/recordings/', packages=api+'evidence';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const stamp=ms=>new Date(ms).toISOString().slice(0,16);
export function validateEvidenceCases(feature) {
  assert.deepEqual(feature.definition.uiCases,cases);
}

async function respond(page,pathname,control,status=200) {
  const [r]=await Promise.all([recordingResponse(page,pathname,pathname.endsWith('/evidence') && pathname!==packages?'POST':'GET'),page.locator(control).click()]);
  assert.equal(r.status(),status,pathname);
  return r;
}

// duration의 첫 구조화 hit만 별도 파생 영상을 소유한다. 시각 검색 frame은 이벤트가 아니다.
export function selectedClip(hit,input,duration){
  assert.equal(hit.segmentId,input.segment);
  assert.equal(hit.playable,true);
  const media=api+'media/';
  if(!duration){
    assert.equal(hit.selectionReason,'original');
    assert.equal(hit.playbackUrl,media+input.segment);
    return null;
  }
  assert.equal(hit.selectionReason,'event-priority');
  assert.equal(hit.preferredEventId,'search-derived');
  assert(hit.playbackUrl.startsWith(media));
  const id=hit.playbackUrl.slice(media.length);
  assert(/^[a-zA-Z0-9._:-]+$/.test(id) && id!==input.segment && id!=='.' && id!=='..');
  return {id,event:hit.preferredEventId};
}

export function checkPackageAssets(manifest,clip){
  const refs=manifest.references.filter(r=>r.kind==='clip');
  assert.equal(manifest.assets.length,clip?2:1);
  assert.equal(manifest.assets[0].contentType,'image/png');
  assert.equal(refs.length,1);
  if(!clip){
    assert.equal(refs[0].state,'not-applicable');
    return;
  }
  const asset=manifest.assets[1],ref=refs[0];
  assert.equal(asset.name,'asset-1');
  assert.equal(asset.contentType,'video/mp4');
  assert(Number.isSafeInteger(asset.sizeBytes)&&asset.sizeBytes>0&&/^[a-f0-9]{64}$/.test(asset.sha256));
  assert(manifest.eventIds.includes(clip.event)&&manifest.references.some(r=>r.kind==='event'&&r.id===clip.event&&r.state==='referenced'));
  assert(ref.assetIndex===1&&ref.state==='preserved'&&ref.reason==='event-priority'&&ref.id===clip.id&&
    ref.sha256===asset.sha256&&ref.derivationId?.length>0);
  return {...clip,job:ref.derivationId,sha256:asset.sha256,size:asset.sizeBytes};
}

async function select(page,input,visual,duration=false) {
  const p=visual?'#opsVisual':'#opsSearch',kind=visual?'visual-search':'search';
  if (visual) {
    const until=Date.now()+30000;
    let ready=false;
    do {
      const data=await refreshVisualIndex(page);
      ready=data.searchAvailable && data.index?.channels.some(c=>c.channelId==='9001' && c.indexedFrames===4);
      if (!ready) await delay(300);
    } while (!ready && Date.now()<until);
    assert(ready,'owned four-frame index not published');
    await page.locator(p+'Text').fill('A moving ball');
    await page.locator(p+'Threshold').fill('-1');
  } else {
    await page.locator(p+'Object').fill('ball');
    if(!await page.locator(p+'Track').isVisible())await page.locator(p+'Form .search-extra > summary').click();
    await page.locator(p+'Track').fill('track-ui');
  }
  await page.locator(p+'Channels').selectOption('9001');
  await page.locator(p+'Start').fill(stamp(input.anchor));
  await page.locator(p+'End').fill(stamp(input.anchor+60000));
  const response=await respond(page,api+kind,p+'Submit');
  const submitted=new URL(response.url()).searchParams;
  checkSearchQuery(submitted,input,{visual});
  const data=await response.json(),pts=visual?2000000000:1000000000;
  const index=data.items.findIndex(hit=>visual
    ? hit.id==='frame:'+input.segment.length+':'+input.segment+':'+pts
    : hit.observationId==='search-frame-30');
  assert(index>=0);
  const hit=data.items[index];
  assert.equal(hit.channelId,'9001');
  const row=page.locator(p+'Rows [data-hit-id]').nth(index);
  await row.waitFor({state:'attached'});
  await checkSearchRows(page,visual,data,input);
  assert.equal(await row.getAttribute('data-hit-id'),hit.id);
  await row.click();
  await page.locator(p+'Rows [data-hit-id][aria-pressed="true"]').waitFor();
  assert.equal(await row.getAttribute('aria-pressed'),'true');
  const query=visual?new URLSearchParams({channelId:'9001'}):new URL(response.url()).searchParams;
  if (!visual) query.set('snapshotId',data.snapshotId);
  query.set('hitId',hit.id);
  const clip=visual?null:selectedClip(hit,input,duration);
  return {hit:hit.id,pts,clip,kind:visual?'visual':'structured',query,path:api+kind+'/evidence',
    control:p+'Rows [data-evidence-create="v1"]'};
}

// 실제 제품에서 목록/근거가 허용하지 않는 seek 옵션으로 생성 전 거부를 유발한다.
// 원래 브라우저 질의와 서버로 전달한 부정 입력, 서버의 원 응답을 별도로 기록한다.
async function rejectCreation(page,selection,prior) {
  let original,forwardError,intercepted;
  await page.route(url=>url.pathname===selection.path,async handler=>{
    try {
    intercepted=handler.request();
    const url=new URL(intercepted.url());
    assert.equal(handler.request().method(),'POST');
    assert.equal(url.origin,new URL(page.url()).origin);
    assert.deepEqual([...url.searchParams].sort(),[...selection.query].sort());
    url.searchParams.set('originalOnly','1');
    const response=await handler.fetch({url:url.href,maxRedirects:0});
    original={url:response.url(),status:response.status(),sha256:hash(await response.body())};
    await handler.fulfill({response});
    } catch (error) {
      forwardError=error;
      await handler.abort().catch(()=>{});
    }
  },{times:1});
  const response=await respond(page,selection.path,selection.control,400).catch(error=>{throw forwardError??error;});
  assert(response.request()===intercepted,'different rejected request');
  assert.equal(response.request().method(),'POST');
  const query=new URLSearchParams(selection.query);
  assert.deepEqual([...new URL(response.request().url()).searchParams].sort(),[...query].sort());
  query.set('originalOnly','1');
  const server=new URL(original.url);
  assert.equal(server.origin,new URL(page.url()).origin);
  assert.equal(server.pathname,selection.path);
  assert.deepEqual([...server.searchParams].sort(),[...query].sort());
  assert.equal(original.status,400);
  assert.equal(original.sha256,hash(await response.body()));
  await page.locator('#opsEvidenceCreateStatus').filter({hasText:/선택한 검색 결과를 확인|Check the selected result/}).waitFor();
  assert.equal(await page.locator('#opsEvidenceProvenance, [data-evidence-asset]').count(),0);
  await checkEvidenceList(page,prior);
  return {path:server.pathname,hit:selection.hit,originalOnly:'1',status:original.status,responseSha256:original.sha256,packages:prior.length};
}

async function create(page,selection,uncertain,prior,dir) {
  // 서버가 실제로 확정한 첫 응답만 불확실 상태로 바꾼다. 다시 생성하지 않고 목록에서 찾아야 한다.
  let committed,interceptionError,intercepted;
  if (uncertain) await page.route(url=>url.pathname===selection.path,async handler=>{
    intercepted=handler.request();
    const original=await handler.fetch({maxRedirects:0});
    if (original.status()!==201) return handler.fulfill({response:original});
    assert.equal(original.url(),intercepted.url());
    committed=await original.json();
    // 응답을 전달하기 전에 같은 채널의 목록을 다시 읽어도 생성 결과를 잃지 않아야 한다.
    try { await checkEvidenceList(page,[...prior,committed]); }
    catch (error) { interceptionError=error; }
    await handler.fulfill({status:503,json:{error:'evidence-publication-uncertain',id:committed.id}});
  },{times:1});
  const response=await respond(page,selection.path,selection.control,uncertain?503:201);
  if (interceptionError) throw interceptionError;
  if(uncertain)assert(response.request()===intercepted,'different creation request');
  assert.equal(response.request().method(),'POST');
  assert.deepEqual(response.request().postDataJSON(),{});
  assert.deepEqual([...new URL(response.url()).searchParams].sort(),[...selection.query].sort());
  const summary=uncertain?committed:await response.json();
  fs.writeFileSync(path.join(dir,'evidence-create-'+selection.kind+'.json'),JSON.stringify(summary),{flag:'wx',mode:0o600});
  assert.match(summary.id,/^ep-[a-f0-9]{64}$/);
  assert.equal(summary.channelId,'9001');
  assert.equal(summary.status,'complete');
  assert.equal(summary.frames,1);
  assert.equal(summary.assets,selection.clip?2:1);
  if (uncertain) {
    const notice=page.locator('#opsEvidenceCreateStatus').filter({hasText:summary.id});
    await notice.waitFor();
    assert.match(await notice.innerText(),/재시도 전에 목록|list before retrying/i);
    assert.equal(await page.locator('#opsEvidenceProvenance').count(),0);
  } else {
    await page.locator('#opsEvidenceProvenance').filter({hasText:summary.id}).waitFor();
  }
  return summary;
}

export function checkPackageQuery(response,after){
  const query=new URLSearchParams({channelId:'9001'});
  if(after)query.set('after',after);
  assert.deepEqual([...new URL(response.url()).searchParams].sort(),[...query].sort());
}

export async function checkEvidenceList(page,expected) {
  await page.locator('#opsEvidenceChannel').selectOption('9001');
  assert.equal(await page.locator('#opsEvidenceKind').inputValue(),'v1');
  const wanted=expected.map(i=>i.id).sort(),seen=[];
  let visible=[];
  const load=async after=>{
    const r=await respond(page,packages,after?'#opsEvidenceNext':'#opsEvidenceRefresh');
    checkPackageQuery(r,after);
    const {items,nextAfter}=await r.json(),ids=items.map(item=>item.id);
    assert(ids.length<=20 && items.every(item=>item.channelId==='9001'));
    assert(nextAfter===null || (ids.length && nextAfter===ids.at(-1) && (!after || after<nextAfter)));
    if(ids.length){
      await page.locator('#opsEvidenceRows [data-package-id="'+ids[0]+'"]').waitFor();
    }else{
      // 첫 발급 거부 직후에만 빈 첫 페이지가 정상이다. 조회 중인 빈 화면과 구분한다.
      assert(!after && !wanted.length && nextAfter===null,'missing preserved packages');
      await page.locator('#opsEvidenceStatus').filter({hasText:/^(보존한 증거가 없습니다|No preserved packages)\.$/}).waitFor();
    }
    assert.equal(await page.locator('#opsEvidenceNext').isDisabled(),nextAfter===null);
    assert.deepEqual(await page.locator('#opsEvidenceRows [data-package-id]').evaluateAll(rows=>rows.map(r=>r.dataset.packageId)),ids);
    visible=ids;
    return {ids,nextAfter};
  };
  let next=null;
  do{
    const {ids,nextAfter}=await load(next);
    seen.push(...ids);
    next=nextAfter;
    assert(seen.length<=wanted.length);
  }while(next);
  assert.deepEqual(seen,wanted);
  // 같은 회차의 두 패키지가 서로 다른 페이지에 있을 수 있다.
  const show=async target=>{
    assert(wanted.includes(target));
    if(visible.includes(target))return;
    let offset=0,next=null;
    for(;;){
      const {ids,nextAfter}=await load(next);
      assert.deepEqual(ids,wanted.slice(offset,offset+ids.length));
      if(ids.includes(target))break;
      offset+=ids.length;
      assert(nextAfter,'committed package absent from listing');
      next=nextAfter;
    }
  };
  if(expected.length)await show(expected.at(-1).id);
  return show;
}

async function inspect(page,input,selection,summary) {
  const url=packages+'/'+summary.id;
  const response=await respond(page,url,'[data-package-id="'+summary.id+'"]');
  assert.equal(new URL(response.url()).search,'');
  const {id,manifest:m,currentSources}=await response.json();
  assert.equal(id,summary.id);
  assert.equal(m.schema,'media-server.evidence-package.v1');
  assert.equal(m.channelId,'9001');
  assert.equal(m.hitId,selection.hit);
  assert.equal(m.queryKind,selection.kind);
  assert.equal(m.createdAtMs,summary.createdAtMs);
  assert.equal(m.status,summary.status);
  assert.equal(m.frames.length,1);
  const clip=checkPackageAssets(m,selection.clip);
  assert.equal(m.assets.length,summary.assets);
  const frame=m.frames[0],asset=m.assets[0];
  assert.equal(frame.segmentId,input.segment);
  assert.equal(frame.mediaSha256,input.sha256);
  assert.equal(frame.ptsNs,selection.pts);
  assert.deepEqual([frame.width,frame.height],[640,360]);
  assert(m.references.some(r=>r.kind==='recording' && r.id===input.segment && r.state==='referenced' && r.sha256===input.sha256));
  assert(m.references.some(r=>r.kind==='frame' && r.state==='preserved' && r.assetIndex===0 && r.sha256===frame.pngSha256));
  assert(currentSources.some(r=>r.kind==='recording' && r.id===input.segment && r.state==='catalogued-not-revalidated'));
  const provenance=page.locator('#opsEvidenceProvenance').filter({hasText:id});
  await provenance.waitFor();
  assert((await provenance.innerText()).includes(selection.hit));
  assert((await page.locator('#opsEvidenceSources').innerText()).includes(input.segment));
  const img=page.locator('img[data-evidence-asset="0"]');
  await img.waitFor();
  const decoded=await img.evaluate(async image=>{
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const rgb=new Uint8Array(canvas.width*canvas.height*3);
    for (let i=0,j=0;i<rgba.length;i+=4) {
      rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];
    }
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',rgb));
    return {width:canvas.width,height:canvas.height,rgb:[...digest].map(x=>x.toString(16).padStart(2,'0')).join('')};
  });
  assert.deepEqual(decoded,{width:640,height:360,rgb:frame.rgbSha256});
  const file=url+'/assets/0',r=await page.request.get(new URL(file,page.url()).href,{maxRedirects:0});
  assert.equal(r.status(),200);
  assert.equal(r.headers()['content-type'].split(';')[0],'image/png');
  const bytes=await r.body();
  assert.equal(bytes.length,asset.sizeBytes);
  assert.equal(hash(bytes),frame.pngSha256);
  assert.equal(asset.sha256,frame.pngSha256);
  if(clip){
    for(const urlPath of [api+'media/'+clip.id,url+'/assets/1']){
      const response=await page.request.get(new URL(urlPath,page.url()).href,{maxRedirects:0});
      assert.equal(response.status(),200);
      assert.equal(response.headers()['content-type'].split(';')[0],'video/mp4');
      const data=await response.body();
      assert.equal(data.length,clip.size);
      assert.equal(hash(data),clip.sha256);
    }
    assert.notEqual(clip.sha256,input.sha256);
  }
  return {id,hit:m.hitId,kind:m.queryKind,pts:frame.ptsNs,source:input.sha256,png:asset.sha256,decoded,file,
    ...(clip?{clip}:{}),assets:summary.assets};
}

async function capture(page,dir,id) {
  const files=[];
  for (const [width,language,theme] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]) {
    await page.setViewportSize({width,height:1000});
    const header=page.locator('header.app-chrome');
    await header.locator('.language-select').selectOption(language);
    if (await page.locator('html').getAttribute('data-theme')!==theme) await header.locator('#themeToggleBtn').click();
    await page.locator('html[lang="'+language+'"][data-theme="'+theme+'"]').waitFor();
    await page.locator('#opsEvidenceProvenance').filter({hasText:id}).waitFor();
    const sources=page.locator('#opsEvidenceSources h5');
    await sources.first().filter({hasText:language==='en'?'At preservation':'보존 당시 출처'}).waitFor();
    assert.deepEqual(await sources.allTextContents(),language==='en'?['At preservation','Originals now']:['보존 당시 출처','현재 원본 상태']);
    assert.equal(await page.locator('[data-package-id="'+id+'"]').getAttribute('aria-pressed'),'true');
    for (const [name,selector] of [['list','#opsEvidenceRefresh'],['source','#opsEvidenceProvenance h4'],['image','img[data-evidence-asset="0"]']]) {
      const control=page.locator(selector);
      await control.evaluate(async el=>{
        el.scrollIntoView({block:'center'});
        await document.fonts.ready;
        for(let n=0;n<4;n++) await new Promise(resolve=>requestAnimationFrame(resolve));
      });
      assert(await control.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return document.documentElement.scrollWidth<=innerWidth && r.left>=0 && r.right<=innerWidth+1 &&
          el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }),name+' at '+width);
      const file='evidence-'+width+'-'+name+'.png';
      const bytes=await page.screenshot({path:path.join(dir,file),animations:'disabled'});
      files.push({file,language,theme,sha256:hash(bytes)});
    }
  }
  return files;
}

async function deny(browser,runtime,isolate,selected) {
  const viewer=await roleContext(browser,runtime,'viewer',isolate);
  try {
    const denied=[];
    for (const pathname of [packages+'?channelId=9001',packages+'/'+selected.id,selected.file]) {
      const r=await viewer.context.request.get(runtime.httpBase+pathname,{maxRedirects:0});
      assert.equal(r.status(),403);
      assert.match(r.headers()['cache-control'],/no-store/);
      assert(!(await r.text()).includes(selected.hit));
      denied.push({pathname,status:r.status()});
    }
    viewer.clean();
    return {normal:{role:'viewer'},error:{denied},boundary:{assetDenied:true}};
  } finally { await viewer.context.close(); }
}

export async function checkEvidence(browser,handle,feature,isolate,input,dir) {
  const {runtime}=handle,base=runtime.httpBase;
  const admin=await roleContext(browser,runtime,'admin',isolate);
  try {
    const page=await admin.context.newPage();
    // 합성 실행의 요청 단계와 HTTP 결과만 남긴다. 정리 전 예외 위치를 원본 로그와 연결한다.
    const trace=entry=>fs.appendFileSync(path.join(dir,'evidence-http.jsonl'),JSON.stringify(entry)+'\n',{mode:0o600});
    page.on('response',r=>{
      const pathname=new URL(r.url()).pathname;
      if (pathname.startsWith(api)) trace({pathname,status:r.status(),method:r.request().method()});
    });
    const writes=[];
    page.on('request',r=>{
      if (r.method()==='POST' && new URL(r.url()).pathname.endsWith('/evidence')) writes.push(new URL(r.url()).pathname);
    });
    await openRecordingSearch(page,base+'/ops/search');
    const prior=runtime.durationPackages ?? [];
    const a=await select(page,input,false,Number.isSafeInteger(runtime.durationIteration));
    const rejected=await rejectCreation(page,a,prior);
    const first=await create(page,a,true,prior,dir);
    await checkEvidenceList(page,[...prior,first]);
    const structured=await inspect(page,input,a,first);
    assert((await page.locator('#opsEvidenceCreateStatus').innerText()).includes(first.id));
    fs.writeFileSync(path.join(dir,'evidence-step-0.json'),JSON.stringify(structured),{flag:'wx'});
    const b=await select(page,input,true),second=await create(page,b,false,[...prior,first],dir);
    assert.notEqual(first.id,second.id);
    assert.deepEqual(writes,[a.path,a.path,b.path]);
    assert.equal((await page.goto(base+'/ops/events')).status(),200);
    const show=await checkEvidenceList(page,[...prior,first,second]);
    const scene=await inspect(page,input,b,second);
    const old=await page.locator('img[data-evidence-asset="0"]').elementHandle();
    await show(first.id);
    assert.deepEqual(await inspect(page,input,a,first),structured);
    assert(await old.evaluate(image=>!image.isConnected),'previous package image retained');
    await show(second.id);
    assert.deepEqual(await inspect(page,input,b,second),scene);
    const files=await capture(page,dir,second.id);
    fs.writeFileSync(path.join(dir,'evidence-step-1.json'),JSON.stringify({scene,files}),{flag:'wx'});
    const refused=await deny(browser,runtime,isolate,scene);
    const logout=await admin.context.request.post(base+'/logout',{headers:{Origin:base},maxRedirects:0});
    assert.equal(logout.status(),302);
    checkPackageQuery(await respond(page,packages,'#opsEvidenceRefresh',401));
    await page.locator('body > [role="alert"] a[href="/ops/events"]').waitFor();
    assert.equal(await page.locator('#opsEvidenceDetail, [data-evidence-asset]').count(),0);
    assert(!(await page.locator('body').innerText()).includes(second.id));
    admin.clean();
    const exchanges=runtime.durationIteration?{evidenceLog:fs.readFileSync(path.join(dir,'evidence-http.jsonl'),'utf8')}:{};
    return [{normal:{structured,scene},error:{rejected,uncertainAfterCommit:true,logout:401,...exchanges},
      boundary:{writes,files,readback:true}},refused].map((observations,i)=>({
        ...cases[i],result:'PASS',oracleSha256:feature.files[cases[i].oracle],...observations}));
  } catch (error) {
    const page=admin.context.pages()[0];
    const state=await page?.evaluate(()=>Object.fromEntries(['opsEvidenceStatus','opsEvidenceCreateStatus','opsSearchStatus','opsVisualStatus']
      .map(id=>[id,document.getElementById(id)?.textContent?.slice(0,400)]))).catch(()=>null);
    fs.writeFileSync(path.join(dir,'evidence-failure.json'),JSON.stringify({message:error.message,state}),{flag:'wx',mode:0o600});
    throw error;
  } finally { await admin.context.close(); }
}
