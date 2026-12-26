// 파일 용도: 소유한 A 기록 원본과 실제 명세·판정·취소 경합·권한 종료를 대조한다.
import {selectPresentation,checkPresentation} from './ui_observation.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sdkChildCommand} from '../../scripts/internal/official_sdk_child.mjs';
import {roleContext} from './search_detail_browser.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file));
const cases=read(new URL('review_cases.json',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
const packs='/ops/api/recordings/a-record-packages',reviews='/ops/api/recordings/a-record-reviews';
const panel='#opsAReview',urlOf=r=>new URL(r.url()).pathname;
export function validateReviewCases(feature){assert.deepEqual(feature.definition.uiCases,cases);}

// 서버를 열기 전에 파일 전체 ID와 저장 명세에서 기대 표본을 읽는다.
function original(storage,id,track) {
  assert.match(id,/^ep-[a-f0-9]{64}$/);
  const b=fs.readFileSync(path.join(storage,'evidence-packages',id+'.evp'));
  assert.equal('ep-'+hash(b),id);
  assert.equal(b.toString('ascii',0,8),'MSEVP01\n');
  const manifest=b.subarray(16,16+Number(b.readBigUInt64LE(8))),m=JSON.parse(manifest);
  assert.equal(m.channelId,'9001');assert.equal(m.trackId,track);assert.equal(m.analysisNamespace,'synthetic-analysis-tap');
  assert.equal(m.frames.length,8);
  const frames=m.frames.map((f,index)=>{
    assert(Number.isSafeInteger(f.ptsNs));
    const state=track==='track-77' && [0,7].includes(index)?'matched':'missing';
    assert.equal(m.observationSnapshots[index].state,state);
    return {index,ptsNs:String(f.ptsNs),state,png:f.pngSha256,segment:f.segmentId,source:f.mediaSha256};
  });
  return {id,track,namespace:m.analysisNamespace,manifest:hash(manifest),frames,key:hash(id+JSON.stringify(m.analysisNamespace)+JSON.stringify(track))};
}
export function prepareRecordingInput(directory,sources,binary,media) {
  assert.equal((media ?? process.env).MEDIA_SERVER_RECORDING_ENABLED,'1');
  assert.equal(sources.filter(s=>s.enabled && s.sourceId==='9001').length,1);
  const archive=path.join(path.dirname(binary),'libmedia_server_runtime.a');
  const source=path.join(root,'scripts/internal/va_review_smoke.cpp'),tool=path.join(directory,'review-seed');
  const storage=path.join(directory,'recordings');
  assert(!fs.existsSync(tool) && !fs.existsSync(storage));
  const env={...process.env,CLANG_MODULE_CACHE_PATH:path.join(directory,'modules')};
  execFileSync('python3',['-B',path.join(root,'scripts/internal/recording_archive_fixture.py'),source,archive,'-o',tool],
    {cwd:directory,env,stdio:['ignore','inherit','inherit']});
  fs.mkdirSync(storage,{mode:0o700});
  if(media)Object.assign(env,media);
  const [command,args]=sdkChildCommand(tool,[storage,'--confirmed-ui-seed','unused'],env);
  execFileSync(command,args,{cwd:directory,env,stdio:['ignore','inherit','inherit']});
  const seed=read(path.join(storage,'confirmed-seed.json'));
  return {normal:original(storage,seed.packageId,'track-77'),missing:original(storage,seed.missingId,'track-999'),
    sourceSha256:hash(fs.readFileSync(source)),toolSha256:hash(fs.readFileSync(tool)),archiveSha256:hash(fs.readFileSync(archive))};
}

async function click(page,selector,pathname,method='GET',status=200) {
  const [r]=await Promise.all([page.waitForResponse(r=>urlOf(r)===pathname && r.request().method()===method),page.locator(selector).click()]);
  assert.equal(r.status(),status,pathname);
  return r;
}
async function open(page,base,route,p) {
  assert.equal((await page.goto(base+route)).status(),200);
  await page.selectOption('#opsEvidenceChannel','9001');
  await page.selectOption('#opsEvidenceKind','A');
  const r=await click(page,'[data-package-id="'+p.id+'"]',packs+'/'+p.id);
  const d=await r.json();
  assert.equal(d.id,p.id);assert.equal(d.channelId,'9001');assert.equal(d.targetKey,p.key);assert.equal(d.targetLabel,p.track);
  assert.equal(d.frames.length,8);assert(d.canExecute);
  await page.locator(panel+'Question').waitFor();
  assert.deepEqual(await page.locator(panel+'Target dd').allTextContents(),[p.track,p.namespace]);
  for(const f of p.frames){
    const actual=d.frames[f.index];
    assert.deepEqual([actual.index,actual.ptsNs,actual.observationState],[f.index,f.ptsNs,f.state]);
    assert(actual.imageUrl.startsWith(packs+'/'+p.id+'/assets/'));
    assert(/^\d+$/.test(actual.imageUrl.split('/').at(-1)));
  }
  return d;
}
async function images(page,p) {
  await page.locator(panel+'Panel details summary').first().click();
  for(const f of p.frames){
    const image=page.locator('#opsAFrame'+f.index+' img');
    const digest=await image.evaluate(async el=>{
      await el.decode();
      if(el.naturalWidth!==160 || el.naturalHeight!==90) throw Error('unexpected stored dimensions');
      const bytes=await (await fetch(el.src)).arrayBuffer();
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    });
    assert.equal(digest,f.png);
  }
}
async function prepare(page,p,question) {
  await page.fill(panel+'Question',question);
  assert(await page.locator(panel+'Execute').isDisabled());
  const r=await click(page,panel+'Prepare',reviews+'/drafts','POST',201),draft=await r.json();
  assert.equal(draft.packageId,p.id);assert.equal(draft.question,question);assert.equal(draft.targetLabel,p.track);
  assert.equal(r.request().postDataJSON().targetKey,p.key);
  assert.equal(draft.claims[0].relation,'endpoint-right');
  assert.deepEqual(draft.claims[0].frames,[0,7]);assert.deepEqual(draft.claims[0].ptsNs,[p.frames[0].ptsNs,p.frames[7].ptsNs]);
  assert(await page.locator(panel+'Execute').isDisabled());
  const prefix=reviews+'/drafts/'+draft.id;
  const confirm=await click(page,panel+'Confirm',prefix+'/confirm','POST');
  assert.equal((await confirm.json()).state,'confirmed');
  assert.deepEqual(confirm.request().postDataJSON(),{revision:draft.revision});
  return {prefix,revision:draft.revision};
}
async function submit(page,p,question) {
  const {prefix,revision}=await prepare(page,p,question);
  const execute=await click(page,panel+'Execute',prefix+'/execute','POST',202);
  assert.deepEqual(execute.request().postDataJSON(),{revision});
  const job=await execute.json();assert.equal(job.packageId,p.id);
  return job;
}
async function saved(page,p,question,verdict) {
  const job=await submit(page,p,question);
  const result=page.locator(panel+'Result');
  await result.locator('h5').first().waitFor();
  const id=await page.locator(panel+'Rows button[aria-pressed=true]').getAttribute('data-review-id');
  const status=await page.request.get(new URL(reviews+'/jobs/'+job.id,page.url()).href);
  assert.equal(status.status(),200);
  const final=await status.json();assert.equal(final.state,'completed');assert.equal(final.reviewId,id);
  const response=await page.request.get(new URL(reviews+'/'+id,page.url()).href);
  assert.equal(response.status(),200);const data=await response.json();
  assert.deepEqual([data.id,data.packageId,data.targetLabel,data.question,data.scope,data.modelQuality],
    [id,p.id,p.track,question,'analysis-record-consistency','not-evaluated']);
  assert.equal(data.decisions[0].verdict,verdict);
  if(verdict==='insufficient')assert.equal(data.decisions[0].gaps.length,2);
  assert((await result.innerText()).includes(question));
  assert.match(await result.innerText(),verdict==='supported'?/지지|Supported/:/근거 부족|Insufficient evidence/);
  return {id,question,verdict,packageId:p.id,job:job.id,detail:hash(JSON.stringify(data))};
}

// 서버가 접수한 뒤 브라우저에 응답을 주기 전에 화면을 떠난다.
// 재접속한 화면은 이전 페이지 메모리 없이 같은 작업을 찾아야 한다.
async function recover(page,base,p,other,question='Recover after admission') {
  const {prefix}=await prepare(page,p,question);
  const pattern='**'+prefix+'/execute';
  let release,resolve,reject,timer;
  const hold=new Promise(r=>{release=r;});
  const accepted=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  let writes=0;
  const count=r=>{if(r.method()==='POST' && urlOf(r).endsWith('/execute'))++writes;};
  page.on('request',count);
  const handler=async route=>{
    try {
      const response=await route.fetch();
      assert.equal(response.status(),202);
      resolve(await response.json());
      await hold;
      // 이탈한 요청은 브라우저가 이미 반환했을 수 있다.
      await route.fulfill({response}).catch(()=>{});
    } catch(error){reject(error);}
  };
  await page.route(pattern,handler);
  try {
    const deadline=new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('admission missing')),7000);});
    const [job]=await Promise.all([Promise.race([accepted,deadline]),page.click(panel+'Execute')]);
    assert.equal(job.packageId,p.id);
    await open(page,base,'/ops/search',other);
    release();
    await page.locator(panel+'Refresh').waitFor();
    assert.equal(await page.locator('[data-job-id="'+job.id+'"]').count(),0);
    await open(page,base,'/ops/events',p);
    const selector=panel+'Jobs [data-job-id="'+job.id+'"]';
    await page.locator(selector).waitFor();
    await page.locator(panel+'Rows button').filter({hasText:question}).waitFor();
    const final=await page.request.get(base+reviews+'/jobs/'+job.id);
    assert.equal(final.status(),200);
    const data=await final.json();
    assert.equal(data.state,'completed');assert.equal(data.packageId,p.id);
    await page.locator(selector).click();
    await page.locator(panel+'Result').filter({hasText:question}).waitFor();
    assert.equal(await page.locator('[data-review-id="'+data.reviewId+'"]').getAttribute('aria-pressed'),'true');
    assert.equal(writes,1);
    return {job:job.id,review:data.reviewId,writes};
  } finally {
    clearTimeout(timer);release();page.off('request',count);await page.unroute(pattern,handler);
  }
}

// 첫 상태 조회를 보류해 실제 DELETE와 서버 확정의 순서만 달라지게 한다.
async function cancel(page,p) {
  let release;
  const hold=new Promise(resolve=>{release=resolve;});
  const pattern='**/a-record-reviews/jobs/*';
  const handler=async route=>{
    if(route.request().method()!=='GET')return route.continue();
    await hold;
    await route.continue().catch(()=>{});
  };
  await page.route(pattern,handler);
  try {
    const job=await submit(page,p,'Cancellation race'),url=reviews+'/jobs/'+job.id;
    const response=await click(page,panel+'Cancel',url,'DELETE');
    const outcome=await response.json();assert.equal(outcome.id,job.id);assert.equal(outcome.packageId,p.id);
    release();
    await page.locator(panel+'Question:enabled').waitFor();
    const readback=await page.request.get(new URL(url,page.url()).href);
    assert.equal(readback.status(),200);const final=await readback.json();
    assert(['cancelled','completed'].includes(final.state));assert.equal(final.id,job.id);
    const text=await page.locator(panel+'Status').innerText();
    if(final.state==='completed') {
      assert.match(text,/완료|[Cc]ompleted/);
      await page.locator('[data-review-id="'+final.reviewId+'"]').waitFor();
    } else {assert.match(text,/취소|[Cc]ancel/);assert.equal(final.reviewId,'');}
    return {job:job.id,reply:outcome.state,final:final.state,review:final.reviewId};
  } finally {release();await page.unroute(pattern,handler);}
}

// 컨테이너가 보이더라도 일부 줄은 잘릴 수 있다. 실제 텍스트의 각 줄과 양 끝을 검사한다.
function visibleLines(el) {
  const range=document.createRange();
  range.selectNodeContents(el);
  const box=el.getBoundingClientRect(),lines=[...range.getClientRects()].filter(r=>r.width>0 && r.height>0);
  return lines.length>0 && lines.every(r=>r.left>=Math.max(0,box.left)-1 && r.right<=Math.min(innerWidth,box.right)+1 &&
    r.top>=Math.max(0,box.top)-1 && r.bottom<=Math.min(innerHeight,box.bottom)+1 &&
    [r.left+1,(r.left+r.right)/2,r.right-1].every(x=>el.contains(document.elementFromPoint(x,(r.top+r.bottom)/2))));
}

async function capture(page,dir,saved,p) {
  const files=[];
  for(const [width,language,theme] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'ko','light'],[320,'en','dark']]){
    await selectPresentation(page,width,language,theme);
    await page.locator(panel+'Result h5').filter({hasText:language==='en'?'Supported':'지지'}).waitFor();
    assert((await page.locator(panel+'Result').innerText()).includes(saved.question));
    for(const [name,selector] of [['target',panel+'Target'],['relation',panel+'RelationText'],['editor',panel+'Prepare'],['result',panel+'Result h5']]){
      const control=page.locator(selector).first();
      await checkPresentation(control,width,language,theme);
      assert(await control.evaluate(el=>{
        const p=el.closest('#opsAReviewPanel');
        return p.scrollWidth<=p.clientWidth+1;
      }),name+' geometry '+width);
      if(name==='target'){
        const values=control.locator('dd');
        assert.deepEqual(await values.allTextContents(),[p.track,p.namespace]);
        for(const value of await values.all())assert(await value.evaluate(visibleLines),'clipped analysis target '+width);
      }
      if(name==='relation'){
        const select=page.locator(panel+'Relation');
        assert(await select.evaluate(el=>{
          const css=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');
          ctx.font=css.fontWeight+' '+css.fontSize+' '+css.fontFamily;
          const space=el.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-24;
          return css.whiteSpace==='nowrap' && [...el.options].every(option=>ctx.measureText(option.text).width<=space);
        }),'relation labels exceed available width '+width);
        await select.selectOption('all-color');
        await control.filter({hasText:language==='en'?'no color data':'색상 자료 없음'}).waitFor();
        assert(await control.evaluate(visibleLines),'clipped relation '+width);
      }
      const file='review-'+width+'-'+language+'-'+name+'.png';
      const bytes=await page.screenshot({path:path.join(dir,file),animations:'disabled'});
      files.push({file,language,theme,sha256:hash(bytes)});
      if(name==='relation')await page.locator(panel+'Relation').selectOption('endpoint-right');
    }
  }
  return files;
}

async function deny(browser,runtime,isolate,p,image,record) {
  const viewer=await roleContext(browser,runtime,'viewer',isolate);
  try {
    const denied=[];
    const data={packageId:p.id,targetKey:p.key,question:'Check relation',
      claims:[{relation:'endpoint-right',requiredColor:'red',requiredVisible:true,frames:[0,7]}]};
    for(const pathname of [packs+'?channelId=9001',packs+'/'+p.id,image,reviews+'/'+record.id,reviews+'/drafts']){
      const r=await viewer.context.request.fetch(runtime.httpBase+pathname,
        {maxRedirects:0,...(pathname.endsWith('/drafts') && {method:'POST',data,headers:{Origin:runtime.httpBase}})});
      assert.equal(r.status(),403,pathname);
      assert.match(r.headers()['cache-control'],/no-store/);
      assert(!(await r.text()).includes(record.question));denied.push({pathname,status:r.status()});
    }
    viewer.clean();
    return {normal:{role:'viewer'},error:{denied},boundary:{assetAndWriteDenied:true}};
  } finally {await viewer.context.close();}
}

export async function checkReview(browser,handle,feature,isolate,input,dir) {
  const {runtime}=handle,base=runtime.httpBase,admin=await roleContext(browser,runtime,'admin',isolate);
  const save=(file,value)=>fs.writeFileSync(path.join(dir,'review-'+file+'.json'),JSON.stringify(value),{flag:'wx',mode:0o600});
  try {
    const page=await admin.context.newPage();
    page.on('response',r=>{
      const pathname=urlOf(r);
      if(pathname.startsWith(packs)||pathname.startsWith(reviews))
        fs.appendFileSync(path.join(dir,'review-http.jsonl'),JSON.stringify({pathname,status:r.status(),method:r.request().method()})+'\n',{mode:0o600});
    });
    const histories=runtime.durationReviews;
    const suffix=histories?' '+runtime.runId:'';
    for(const old of histories??[]){
      const r=await admin.context.request.get(base+reviews+'/'+old.id,{maxRedirects:0});
      assert.equal(r.status(),200);assert.equal(hash(JSON.stringify(await r.json())),old.detail);
    }
    const pack=await open(page,base,'/ops/events',input.normal);
    await images(page,input.normal);
    const good=await saved(page,input.normal,'Is the last observation to the right?'+suffix,'supported');
    const recovery=await recover(page,base,input.normal,input.missing,'Recover after admission'+suffix);
    save('step-0',{good,recovery});
    await open(page,base,'/ops/events',input.missing);
    const gaps=await saved(page,input.missing,'Does this track have both observations?'+suffix,'insufficient');
    const race=await cancel(page,input.missing);
    save('step-1',{gaps,race});
    await open(page,base,'/ops/search',input.normal);
    await page.locator('[data-job-id="'+good.job+'"]').waitFor();
    const response=await click(page,'[data-review-id="'+good.id+'"]',reviews+'/'+good.id);
    assert.equal(hash(JSON.stringify(await response.json())),good.detail);
    const files=await capture(page,dir,good,input.normal);
    const refused=await deny(browser,runtime,isolate,input.normal,pack.frames[0].imageUrl,good);
    const logout=await admin.context.request.post(base+'/logout',{headers:{Origin:base},maxRedirects:0});
    assert.equal(logout.status(),302);
    await click(page,panel+'Refresh',reviews,'GET',401);
    await page.locator(panel+'Panel').waitFor({state:'detached'});
    const text=await page.locator('body').innerText();
    assert(!text.includes(good.question) && !text.includes(good.packageId));
    admin.clean();
    const history=histories && {prior:histories.length,original:input.normal.id};
    if(histories)histories.push(...[good,gaps].map(({id,detail})=>({id,detail})));
    return [{normal:{good,original:input.normal,readback:true,...(history && {history})},error:{gaps,logout:401},
      boundary:{race,recovery,files,images:8}},refused].map((observations,i)=>({...cases[i],result:'PASS',
        oracleSha256:feature.files[cases[i].oracle],...observations}));
  } catch(error) {
    const page=admin.context.pages()[0];
    const state=await page?.evaluate(()=>Object.fromEntries(['opsEvidenceStatus','opsAReviewStatus','opsAReviewPanel']
      .map(id=>[id,document.getElementById(id)?.innerText?.slice(0,1600)]))).catch(()=>null);
    save('failure',{message:error.message,stack:error.stack,state});
    await page?.screenshot({path:path.join(dir,'review-failure.png'),timeout:1500}).catch(()=>{});
    throw error;
  } finally {await admin.context.close();}
}
