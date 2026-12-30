// 파일 용도: 독립 사용자의 관측 일지. 기존 성공 판정과 대조하기 전에 요청별 원본과 실제 조작을 분리해 봉인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import {once} from 'node:events';

const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
const now=()=>String(process.hrtime.bigint());
const modes=['media','cameras','people','rules','incidents','dashboard','access'].map(x=>'user-'+x);
const file=(dir,name,data)=>{
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data));
  fs.writeFileSync(path.join(dir,name),bytes,{mode:0o600,flag:'wx'});
  return {name,sha256:digest(bytes),bytes:bytes.length};
};
export function criteria(root,mode){
  const bytes=fs.readFileSync(path.join(root,'paths.json')), planInput=JSON.parse(bytes);
  const key=digest(bytes);
  assert.equal(read(path.join(root,'plan.json')).tools['paths.json'],key);
  const approval=read(path.join(root,'approval.json')),supplement=approval.supplement;
  assert.equal(approval.userPaths,key);
  const table=supplement===undefined?planInput:JSON.parse(planInput.original);
  if(supplement!==undefined)assert.equal(digest(planInput.original),supplement.criteria);
  const ids=read('test/fixtures/current_feature_registry.json').features.filter(f=>f.areas.includes('actual-ui')).map(f=>f.id);
  assert.equal(ids.length,440);
  assert.deepEqual(table.areas.map(x=>x.id).sort(),ids.sort());
  for(const a of table.areas){
    assert(Array.isArray(a.visit)&&a.visit.every(v=>['admin','viewer','operator','anonymous'].includes(v.role)&&
      /^\/[a-z/-]+$/.test(v.route)&&typeof v.control==='string'&&v.action));
    assert(a.id.startsWith('VMS-')?a.visit.length>0:a.visit.length===0);
    assert(modes.includes(a.batch)&&['admin','operator','viewer','anonymous'].includes(a.role));
    assert(/^\/[a-z/-]+$/.test(a.route)&&/^[A-Z0-9-]+$/.test(a.id));
    assert.deepEqual(a.conditions.map(c=>c.key).sort(),['boundary','error','normal'].map(k=>a.id+'/actual-ui/'+k));
    for(const c of a.conditions)for(const f of ['source','requirement','forbidden','input','method','judge','restore'])assert(c[f]?.trim());
  }
  // 보완 실행도 전체 기준표를 유지하고 사전 승인에 명시된 영향 대상만 방문한다.
  let areas=table.areas.filter(a=>a.batch===mode);
  if(supplement!==undefined){
    assert.equal(supplement.mode,mode);
    assert(/^[a-f0-9]{64}$/.test(supplement.firstMap));
    assert(Array.isArray(supplement.ids)&&supplement.ids.length<areas.length);
    areas=areas.filter(a=>supplement.ids.includes(a.id));
    assert.deepEqual(areas.map(a=>a.id),supplement.ids);
    assert.deepEqual(planInput.areas,areas);
    if(supplement.observation!==undefined){
      if(supplement.observation==='display-binding'){
        const targets={'user-cameras':['CLIENT-014','CLIENT-015','CLIENT-016','CLIENT-017'],
          'user-people':['AUTH-005','AUTH-006','UI-002','VMS-AUTH'],'user-dashboard':['UI-026','UI-028'],
          'user-rules':['RULE-104','RULE-111','SAFE-038','UI-036']};
        assert.deepEqual(supplement.ids,targets[mode]);
      }else if(supplement.observation==='control-followup'){
        const targets={'user-media':['VMS-SEARCH'],'user-rules':['RULE-016','RULE-069'],'user-cameras':['CLIENT-010','CLIENT-020'],
          'user-dashboard':['UI-005','VMS-BUNDLE','VMS-SHELL'],'user-access':['SAFE-042']};
        assert.deepEqual(supplement.ids,targets[mode]);
      }else if(supplement.observation==='assignment-scope'){
        assert.equal(mode,'user-people');
        assert.deepEqual(supplement.ids,['VMS-USERS']);
      }else if(supplement.observation==='access-window'){
        assert.equal(mode,'user-people');
        assert.deepEqual(supplement.ids,['AUTH-023','VMS-AUTH','VMS-USERS']);
      }else{
        assert.equal(supplement.observation,'release-target');
        assert(['user-access','user-incidents'].includes(mode));
        const targets=mode==='user-access'?['SAFE-050']:['EVT-049','EVT-052','UI-043','UI-044','UI-052','UI-059','UI-060','VMS-EVENTS'];
        assert.deepEqual(supplement.ids,targets);
      }
    }
  }
  assert(areas.length);
  return {areas,key};
}
export function readCollection(dir,proof,mode){
  const {areas,key}=criteria(path.dirname(dir),mode);
  const cycle=read(path.join(dir,'cycle-1.json')),base=path.join(dir,'cycle-1');
  assert.equal(cycle.primaryPid,proof.primaryPid);
  for(const [k,v] of Object.entries(proof.identity))assert.deepEqual(cycle[k],v);
  assert.equal(proof.identity.invocation,proof.invocation);
  assert.deepEqual(proof.cycles,[1]);
  assert.equal(proof.cleanup.status,'PASS');
  assert(!proof.failure && proof.iceReturned && proof.serverReturned && proof.directoryReturned);
  const load=(name,sha)=>{
    assert.equal(path.basename(name),name);
    const p=path.join(base,name);
    assert(fs.lstatSync(p).isFile());
    const data=fs.readFileSync(p);
    assert.equal(digest(data),sha);
    return data;
  };
  const feature=cycle.features[mode], batch=JSON.parse(load(mode+'.json',feature.rawSha256));
  assert.equal(batch.criteria,key);
  assert.equal(batch.mode,mode);
  load('progress.jsonl',batch.progress);
  assert.equal(batch.invocation,proof.invocation);
  assert.deepEqual(batch.records.map(r=>r.id),areas.map(a=>a.id));
  for(const [i,r] of batch.records.entries()){
    const log=JSON.parse(load(r.id+'.json',r.sha256));
    assert.equal(log.id,r.id);
    assert.equal(log.invocation,proof.invocation);
    assert.equal(log.criteria,key);
    assert.deepEqual(log.keys,areas[i].conditions.map(c=>c.key));
    assert(log.actions.length||log.errors.length);
    assert.deepEqual(log.observations.map(o=>[o.key,o.definition]),areas[i].conditions.map(c=>[c.key,digest(JSON.stringify(c))]));
    assert(BigInt(feature.startNs)<=BigInt(log.start)&&BigInt(log.start)<=BigInt(log.end)&&BigInt(log.end)<=BigInt(feature.finishNs));
    for(const x of log.files)assert.equal(load(x.name,x.sha256).length,x.bytes);
    for(const {shot,initial} of log.bootstrap?.screens??[]){
      assert.equal(path.basename(initial.name),initial.name);
      const first=path.join(dir,initial.name);
      assert(fs.lstatSync(first).isFile()&&initial.sha256===shot.sha256&&initial.bytes===shot.bytes);
      assert(fs.readFileSync(first).equals(load(shot.name,shot.sha256)));
    }
    for(const c of log.correlations){
      const q=log.requests[c.n-1];
      assert(q&&q.n===c.n&&q.top&&!q.redirect&&q.status===c.status&&q.url===c.url&&c.candidates.includes(c.n));
    }
    log.requests.forEach((q,j)=>assert(q.n===j+1&&q.tab&&q.start&&q.method&&q.url));
  }
}
// 원문 인증값은 저장하지 않는다. 응답과 전송물의 바이트 지문은 가공 전에 계산한다.
const sensitive=/confirm|code|inviteurl|setupurl|password|secret|credential|cookie|token|authorization|setupcode|sessionkey|invitecode/i;
const redact=s=>String(s).replace(/((?:토큰|token)\s*:\s*)[^\s]+/gi,'$1…').replace(/([?&](?:token|code|password|key|auth|ticket)=)[^&\s]+/gi,'$1…').replace(/(rtsp[s]?:\/\/)[^/\s]+@/gi,'$1…@');
const clean=data=>JSON.parse(JSON.stringify(data,(k,v)=>sensitive.test(k)?'[비공개]':typeof v==='string'?redact(v):v));
const sdp=body=>body.split(/\r?\n/).filter(s=>/^(m=|a=(mid:|rtpmap:|sendonly|recvonly|inactive|sendrecv))/.test(s));
function payload(bytes){
  if(!bytes)return;
  const info={sha256:digest(bytes),size:bytes.length};
  if(bytes.length<1500000){
    try{info.data=clean(JSON.parse(bytes));}
    catch{if(bytes.toString('utf8',0,3)==='v=0')info.sdp=sdp(bytes.toString());}
  }
  return info;
}
const failure=e=>redact(String(e.message||e).split('\n')[0]).slice(0,200);
const requestIds=new WeakMap(),tabIds=new WeakMap();
// 화면과 응답에 드러난 필드의 종류만 분류한다. 검사 전 원본의 지문과 별개로 비밀값은 남기지 않는다.
function boundaryShape(bytes,mime,fields){
  const result={format:'기타',fields:{},locators:0,credentials:0};
  if(!/html|json|text\/plain/i.test(mime||''))return result;
  const s=bytes.toString('utf8');
  const mark=(key,type)=>{
    if(!fields.has(key))return;
    const row=result.fields[key]??={};
    row[type]=(row[type]||0)+1;
  };
  const check=s=>{
    result.locators+=(s.match(/(?:rtsp[s]?|whep|file):\/\/[^\s"<>]+/gi)||[]).length;
    result.credentials+=(s.match(/(?:Bearer\s+[A-Za-z0-9._-]{8,}|:\/\/[^\s:/]+:[^@\s]+@)/gi)||[]).length;
  };
  try{
    const data=JSON.parse(s);
    const walk=v=>{
      if(typeof v==='string')check(v);
      if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){
        mark(k,x===false?'false':x===null||x===''||x===0?'empty':Array.isArray(x)&&!x.length?'emptyList':'present');
        walk(x);
      }
    };
    walk(data);result.format='json';
  }catch{
    result.format=/html/i.test(mime)?'html':'text';
    check(s);
    for(const match of s.matchAll(/["']([\w.-]+)["']\s*[:=]/g))mark(match[1],'key');
  }
  return result;
}
function terms(a){
  const keys=new Set(['passwordHash','passwordHistory','tokenHash','authorization','rawJson','storagePath','sourceUrl']);
  for(const c of a.conditions){
    for(const w of (c.forbidden+' '+c.requirement.split('·')[0]).match(/[A-Za-z][A-Za-z0-9_]+/g)||[])
      if(w.length>2)keys.add(w);
  }
  return keys;
}
// 응답 헤더를 받은 뒤 본문이 끝나지 않아도 다른 사용자 조작과 반환을 가로막지 않는다.
const reads=new WeakMap();
function bodyOf(res){
  if(!reads.has(res)){
    let timer;
    const until=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('response body incomplete')),5000);});
    reads.set(res,Promise.race([res.body(),until]).finally(()=>clearTimeout(timer)));
  }
  return reads.get(res);
}
function tracePage(page,tab,log,work,fields){
  tabIds.set(page,tab);
  const byRequest=new Map();
  page.on('request',req=>{
    const q={n:log.requests.length+1,tab,action:log.actions.length,start:now(),url:redact(req.url()),type:req.resourceType(),
      method:req.method(),top:req.frame()===page.mainFrame(),redirect:byRequest.get(req.redirectedFrom())?.n};
    byRequest.set(req,q);requestIds.set(req,q.n);
    if(!/login|password|invite|setup|request-access|reset-password/.test(q.url))q.sent=payload(req.postDataBuffer());
    log.requests.push(q);
  });
  page.on('requestfailed',req=>{
    const q=byRequest.get(req);
    if(q)Object.assign(q,{failure:req.failure()?.errorText||'unknown',failedAt:now(),lastAction:log.actions.length,
      closing:!!log.tabs[tab-1]?.closing,observations:log.videos.filter(v=>v.tab===tab).map(v=>v.start)});
  });
  page.on('requestfinished',req=>{const q=byRequest.get(req);if(q)q.finished=now();});
  page.on('response',res=>{
    const q=byRequest.get(res.request());
    if(!q)return;
    const h=res.headers();
    Object.assign(q,{status:res.status(),response:now(),receivedDuring:log.actions.length,
      mime:h['content-type'],length:h['content-length'],range:h['content-range'],location:h.location&&redact(h.location)});
    if(![301,302,303,307,308].includes(q.status)&&!/event-stream/.test(q.mime)&&
      (['xhr','fetch','media','document'].includes(q.type)||log.id==='VMS-BUNDLE'&&['script','stylesheet'].includes(q.type)||/image\/png|video\//.test(q.mime)||q.status>=400))
      work.push(bodyOf(res).then(bytes=>{q.body=payload(bytes);
        q.shape=boundaryShape(bytes,q.mime,fields);
        if(bytes.length&&(/^(image\/(?:png|jpeg)|video\/(?:mp4|webm))/.test(q.mime)||log.id==='VMS-BUNDLE'&&['script','stylesheet'].includes(q.type)))
          q.original=log.save('asset',bytes);}).catch(e=>{q.bodyError=failure(e);}));
  });
  page.on('pageerror',e=>log.pageErrors.push({tab,at:now(),message:failure(e)}));
  page.on('dialog',d=>{
    log.dialogs.push({at:now(),type:d.type(),message:redact(d.message())});
    work.push(d.dismiss().catch(e=>log.errors.push(failure(e))));
  });
  page.on('download',d=>work.push((async()=>{
    const p=await d.path();
    log.downloads.push({tab,at:now(),url:redact(d.url()),name:d.suggestedFilename(),failure:await d.failure(),
      ...(p?{file:log.save('download',fs.readFileSync(p))}:{})});
  })().catch(e=>log.errors.push(failure(e)))));
}
async function picture(page,log,label,selector){
  const state=await page.evaluate(({selector,checkExposure})=>{
    const box=e=>{
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      const hit=document.elementFromPoint(x,y);
      return {x:r.x,y:r.y,width:r.width,height:r.height,clipped:e.scrollWidth>e.clientWidth+1,
        covered:hit?!e.contains(hit):null,disabled:e.matches(':disabled'),type:e.type,id:e.id,name:e.name,
        value:/password|secret|invite|token|code/i.test(e.type+' '+e.name)?undefined:e.value,
        checked:e.checked,validation:e.validationMessage,attributes:Object.fromEntries([...e.attributes].filter(a=>/^(data-|aria-|role|href)/.test(a.name)).map(a=>[a.name,a.value])),
        text:e.innerText?.slice(0,300)};
    };
    // 본문 검색만으로 전용 진단 요소의 부재를 추론하지 않는다. 속성값은 남기지 않는다.
    const exposure=checkExposure&&location.pathname==='/client/live'?[
      'details[data-debug]','pre.raw-json','[data-debug-counter]','[data-source-url]',
      '[data-bbox-diagnostics]','[data-raw-detection]','#opsRulesComposerSave','[data-rule-editor]','[data-profile-editor]'
    ].map(selector=>{
      const nodes=[...document.querySelectorAll(selector)];
      return {selector,total:nodes.length,visible:nodes.filter(e=>getComputedStyle(e).visibility==='visible'&&
        Array.from(e.getClientRects()).some(rect=>rect.width>0&&rect.height>0)).length};
    }):undefined;
    let target;
    try{const el=selector&&document.querySelector(selector);if(el)target=box(el);}catch{}
    return {exposure,title:document.title,lang:document.documentElement.lang,width:innerWidth,height:innerHeight,scrollWidth:document.body.scrollWidth,
      markers:[...document.querySelectorAll('[data-testid],.client-viewer-events,body.ops-shell,[data-event-review-row],[data-tile]')]
        .filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>({
          testid:e.dataset.testid,classes:e.className?.baseVal??e.className,tile:e.dataset.tile,review:e.dataset.eventId,
          tag:e.tagName,width:e.offsetWidth,height:e.offsetHeight})),
      theme:document.documentElement.dataset.theme,text:document.body.innerText,target,controls:[...document.querySelectorAll('button,input,select,textarea,a,video,[role=alert],[role=status]')].filter(e=>e.getClientRects().length).map(box)};
  },{selector:selector||'',checkExposure:log.observationOnly==='display-binding'});
  const shot=log.save('jpg',await page.screenshot({type:'jpeg',quality:78,timeout:3500,
    mask:[page.locator('input[type=password],#invite-create-output,#request-invite-output')]}));
  log.screens.push({label,tab:tabIds.get(page),action:log.actions.length,at:now(),url:redact(page.url()),shot,state:clean(state)});
}
async function login(page,base,username,password){
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.locator('[name=username]').fill(username);
  await page.locator('[name=password]').fill(password);
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===base+'/login'&&r.request().method()==='POST'),
    page.locator('form[action="/login"] button[type=submit], [data-testid=auth-login-form] button[type=submit]').first().click()]);
  return r.status();
}
async function setupAdmin(proof,{context,httpBase,setupCode,username,password},setupShots){
  const page=await context.newPage();
  let index=0;
  const record=data=>{
    if(setupShots)file(setupShots.dir,'setup-'+(++index)+'.json',{criteria:setupShots.key,at:now(),...data});
  };
  try{
    // 설정은 서버에 한 번만 허용된다. 이후에 같은 주소를 열면 로그인 화면으로 이동한다.
    const capture=async stage=>{
      const form='[data-testid="auth-setup-form"]';
      const count=async selector=>page.locator(selector+':visible').count();
      const entry={stage,at:now(),route:new URL(page.url()).pathname,width:page.viewportSize().width,
        grid:await count(form+'.auth-form-grid'),submit:await count(form+' button[type=submit]'),
        admin:await count(form+' [name=username][readonly][value=admin]'),policy:await count(form+' [data-testid="auth-password-policy"]'),
        login:await count('[data-testid="auth-login-form"] button[type=submit]')};
      const bytes=await page.screenshot({type:'jpeg',quality:78,mask:[page.locator('input')],timeout:3500});
      const initial=file(setupShots.dir,'setup-screen-'+setupShots.length+'.jpg',bytes);
      record({entry,initial});
      setupShots.push({entry:{...entry,initial},bytes});
    };
    if(setupShots){
      proof.requests=[];
      record({stage:'최초 설정 시작'});
      page.on('response',response=>{
        const request=response.request(),url=new URL(response.url());
        proof.requests.push({at:now(),method:request.method(),path:url.pathname,status:response.status(),
          local:url.origin===httpBase,document:request.isNavigationRequest(),main:request.frame()===page.mainFrame()});
        record({request:proof.requests.at(-1)});
      });
      await page.setViewportSize({width:390,height:844});
      await page.goto(httpBase+'/ops');
      if(new URL(page.url()).pathname!=='/setup')await page.goto(httpBase+'/setup');
      await capture('최초 진입');
      const weak=crypto.randomUUID().slice(0,4);
      for(const [k,v] of Object.entries({setupCode,password:weak,confirm:weak}))await page.locator('[name='+k+']').fill(v);
      await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
        page.locator('form[action="/setup"] button[type=submit]').click()]);
      await capture('강도 미달');
    }else await page.goto(httpBase+'/setup');
    assert.equal(await page.locator('[name=username]').inputValue(),username);
    for(const [k,v] of Object.entries({setupCode,password,confirm:password+'x'}))await page.locator('[name='+k+']').fill(v);
    const [invalid]=await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
      page.locator('form[action="/setup"] button[type=submit]').click()]);
    if(setupShots)await capture('암호 확인 불일치');
    proof.mismatch={status:invalid.status(),at:now(),visible:await page.locator('[role=status],.message').first().innerText()};
    for(const [k,v] of Object.entries({setupCode,password,confirm:password}))await page.locator('[name='+k+']').fill(v);
    const [res]=await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
      page.locator('form[action="/setup"] button[type=submit]').click()]);
    if(setupShots){
      await page.waitForURL(httpBase+'/login',{waitUntil:'domcontentloaded'});
      await capture('로그인 복귀');
    }
    Object.assign(proof,{status:res.status(),landing:new URL(page.url()).pathname,at:now(),role:'anonymous'});
    return res;
  }catch(error){
    // 촬영 도중의 최초 오류와 탭 정리 결과를 분리해 이미 기록한 요청과 화면을 보존한다.
    try{record({stage:'최초 설정 중단',error:error.name});}catch{}
    try{await page.close();}catch(closeError){
      try{record({stage:'탭 정리 실패',error:closeError.name});}catch{}
    }
    try{record({stage:'탭 반환 확인',closed:page.isClosed()});}catch{}
    throw error;
  }
  // 성공한 탭은 호출자가 같은 응답의 이동 헤더를 확인한 뒤 관리자 문맥과 함께 반환한다.
}


// 사용자 입력은 보이는 요소의 브라우저 이벤트로만 전달한다. 외부 송신 준비와 서버의 전후 자료는 구별한다.
function notebook(log,page,base){
  const mark=(action,target,value)=>{
    const tab=tabIds.get(page);
    const row={at:now(),tab,action,target,value};
    log.actions.push(row);
    log.progress('조작',row);
  };
  const attempt=async(name,run)=>{
    try{return await run();}
    catch(e){log.errors.push({step:name,at:now(),action:log.actions.length,message:failure(e)});
      log.progress('오류',log.errors.at(-1));if(e.cleanup)throw e;}
  };
  const loc=sel=>page.locator(sel).first();
  const go=async route=>{
    const link=loc('a[href="'+route+'"]:visible');
    if(page.viewportSize()?.width>=768&&route!==new URL(page.url()).pathname && await link.isVisible()&&new URL(page.url()).origin===base){
      mark('메뉴',route);
      await link.click();
    }else{
      mark('주소',route);
      await page.goto(base+route,{waitUntil:'domcontentloaded'});
    }
    await page.waitForLoadState('domcontentloaded');
  };
  // 접힌 작업 메뉴의 항목은 실제 요약 버튼을 눌러 노출한 후에만 조작한다.
  const reveal=async(control,sel,timeout)=>{
    await control.waitFor({state:'attached',timeout});
    const menu=control.locator('xpath=ancestor::details[not(@open)][1]');
    if(await menu.count()){
      mark('메뉴 펼치기',sel);
      await menu.locator(':scope > summary').click({timeout});
    }
  };
  const use=async(sel,value,op='click',nth=0)=>{
    const control=page.locator(sel).nth(nth);
    if(op==='click'&&/liveAllStop|liveSaveLayoutPreference|delete-channel|user-set-enabled|data-user-action|data-user-reset-password|data-ops-rule-action|data-delete-rule|data-clone-channel|data-request-|data-invite-/.test(sel))
      await reveal(control,sel);
    const masked=op==='fill'&&(sensitive.test(sel)||await control.evaluate(e=>e.type==='password'||
      /confirm|password|token|secret|setupcode/i.test(e.name+' '+e.id+' '+e.autocomplete)));
    mark(op,sel+' ['+nth+']',masked?undefined:value);
    if(op==='click')await control.click();
    else if(op==='fill')await control.fill(String(value));
    else if(op==='select')await control.selectOption(value);
    else if(op==='key')await control.press(value);
    else throw Error('unexpected action');
  };
  const click=(sel,n)=>use(sel,null,'click',n);
  const fill=(sel,v)=>use(sel,v,'fill');
  const select=(sel,v)=>use(sel,v,'select');
  const key=(sel,v)=>use(sel,v,'key');
  const see=async(sel,timeout=4000)=>{
    if(/liveAllStop|user-set-enabled|user-reset-password|data-user-action-username|data-request-|data-invite-/.test(sel))await reveal(loc(sel),sel,timeout);
    await loc(sel).waitFor({state:'visible',timeout});
  };
  const snap=(name,sel)=>attempt('표시 '+name,()=>picture(page,log,name,sel));
  const reload=async()=>{mark('새로고침',redact(page.url()));await page.reload({waitUntil:'domcontentloaded'});};
  const response=async(action,pattern,method='GET',expected={})=>{
    const requests=new Set(),matched=new Set();
    const onRequest=q=>{if(q.frame()===page.mainFrame()&&!q.redirectedFrom()&&new URL(q.url()).origin===base&&
      q.method()===method&&pattern.test(new URL(q.url()).pathname)){
        requests.add(q);
        const query=new URL(q.url()).searchParams;
        if(Object.entries(expected).every(([key,value])=>query.getAll(key).length===1&&query.get(key)===String(value)))matched.add(q);
      }};
    page.on('request',onRequest);
    const answered=page.waitForResponse(r=>matched.has(r.request()),{timeout:7500}).catch(()=>null);
    try{
      await action();
      const r=await answered;
      if(!r)throw Error('no matching response '+pattern);
      log.progress('응답 헤더',{action:log.actions.length,n:requestIds.get(r.request()),status:r.status()});
      const body=await bodyOf(r).catch(()=>null);
      assert.equal(matched.size,1,'ambiguous automatic and manual response');
      assert(matched.has(r.request())&&!r.request().redirectedTo()&&r.request().url()===r.url()&&requestIds.has(r.request()));
      log.correlations.push({action:log.actions.length,n:requestIds.get(r.request()),expected,url:redact(r.url()),status:r.status(),
        candidates:[...requests].map(q=>requestIds.get(q)),sha256:body&&digest(body)});
      return r;
    }finally{page.off('request',onRequest);}
  };
  return {log,page,base,attempt,loc,go,click,fill,select,key,see,snap,reload,response,mark};
}
// 인증 저장소에서는 이 실행으로 만든 시험 계정의 허용 필드만 투영한다.
function accessFacts(log,runtime,stage){
  const file=runtime.auth.usersFile;
  if(!file||!fs.existsSync(file))return;
  const raw=fs.readFileSync(file),state=JSON.parse(raw);
  const snapshot={stage,at:now(),action:log.actions.length,sha256:digest(raw)};
  for(const key of ['users','invites','accessRequests']){
    if(!Array.isArray(state[key]))continue;
    snapshot[key]=state[key].filter(x=>/^(audit|channel|assigned)/.test(x.username)).map(x=>{
      const {username,role,enabled,mustChangePassword,scopes,viewId,used,status,createdAt,expiresAt,usedAt,decidedAt}=x;
      return {username,role,enabled,mustChangePassword,scopes,viewId,used,status,createdAt,expiresAt,usedAt,decidedAt};
    });
  }
  log.access??=[];log.access.push(snapshot);
}
async function writing(tab,id,label){
  await tab.attempt('채널 쓰기 '+label,async()=>{
    await tab.go('/ops/sources');await tab.snap('채널 쓰기 전','#add-channel');
    await tab.click('#add-channel');await tab.select('#channel-form [name=kind]','file');
    await tab.select('#channel-file-select',id+'.mp4');
    await tab.fill('#channel-form [name=displayName]',id);
    await tab.click('#channel-save-selected');await tab.snap('채널 쓰기 직후','#channel-validation');
    await tab.attempt('채널 응답',()=>tab.see('[data-channel-progress][data-state=confirmed]',2000));
    await tab.reload();await tab.snap('채널 쓰기 재조회');
  });
  await tab.attempt('룰 쓰기 '+label,async()=>{
    await tab.go('/ops/rules');await tab.snap('룰 쓰기 전','#opsAddProfileBtn');
    await tab.click('#opsAddProfileBtn');await tab.click('#opsCreateProfileBtn');
    await tab.fill('#opsProfileFpsInput','7');await tab.click('#opsRulesComposerSave');
    await tab.snap('룰 쓰기 직후','#opsRulesComposerSave');
    await tab.attempt('룰 응답',()=>tab.see('#opsRulesComposerEdit',2000));
    await tab.reload();await tab.click('#opsAddProfileBtn');await tab.snap('룰 쓰기 재조회','#opsProfileRows');
  });
}
// 가입 정책의 동일 문자 반복, 연속 숫자와 자판 문자열을 피한다. 암호는 저장하지 않는다.
function trialSecret(){
  const groups=['ACDEFGHJLMNPQRTUVWXYZ','abcdefghjkmnpqrstuvwxyz','23456789','!?@%'];
  return Array.from({length:32},(_,i)=>{
    const g=groups[i%groups.length];
    return g[crypto.randomInt(g.length)];
  }).join('');
}

// 비활성화가 확정되면 편집 패널이 닫힌다. 목록의 완료 안내와 같은 채널의 원문을 남긴다.
async function confirmDisable(ctx,id,button){
  const start=ctx.log.requests.length;
  await ctx.click(button);
  await ctx.attempt('비활성화 완료 안내 '+id,()=>ctx.page.locator('#status')
    .filter({hasText:/채널 삭제 완료|Channel disabled/}).waitFor({state:'visible',timeout:4000}));
  const evidence=ctx.log.requests.slice(start).filter(q=>q.tab===tabIds.get(ctx.page)&&q.method==='DELETE'&&
    ['/ops/api/sources/'+id,'/ops/api/views/'+id].includes(new URL(q.url,ctx.base).pathname));
  ctx.log.progress('채널 비활성화 응답',{id,requests:evidence.map(q=>[q.n,q.status])});
  await ctx.attempt('비활성화 결과 대조 '+id,async()=>{
    for(const type of ['views','sources']){
      const results=evidence.filter(q=>new URL(q.url,ctx.base).pathname==='/ops/api/'+type+'/'+id);
      assert.equal(results.length,1,type+' 단일 삭제 요청 미확인');
      assert.equal(results[0].status,200,type+' 삭제 응답 미확인');
    }
  });
  await ctx.snap('채널 비활성화 안내 '+id,'#status');
}
async function twoViews(roleTab,a){
  const admin=await roleTab('admin','실습용 파일 채널 두 개와 시청권 배정');
  const inputs=[],user='audit'+a.id.replaceAll('-','').toLowerCase(),pwd=trialSecret();
  try{
    for(const index of [0,1]){
      await admin.go('/ops/sources');await admin.click('#add-channel');
      const id=await admin.loc('#channel-form [name=channelId]').inputValue();
      assert(/^\d+$/.test(id)&&!inputs.includes(id));
      await admin.select('#channel-form [name=kind]','file');
      await admin.select('#channel-file-select',a.id+'-'+index+'.mp4');
      await admin.fill('#channel-form [name=displayName]',user+index);await admin.click('#channel-save-selected');
      await admin.see('[data-channel-progress][data-state=confirmed]');inputs.push(id);
    }
    await admin.go('/ops/users');await admin.click('#add-user-btn');
    await admin.fill('#user-form [name=username]',user);
    await admin.fill('#user-form [name=password]',pwd);await admin.fill('#user-form [name=confirmPassword]',pwd);
    await admin.select('#user-form [name=role]','viewer');
    for(const id of inputs)await admin.click('[data-assignment-view][value="'+id+'"]');
    if(await admin.loc('#user-form [name=mustChangePassword]').isChecked())await admin.click('#user-form [name=mustChangePassword]');
    await admin.click('#user-save-selected');await admin.see('[data-user-view="'+user+'"]');
    try{
      const tab=await roleTab('anonymous','두 채널을 배정받은 시청자');
      tab.mark('시청자 로그인',user,inputs);
      await login(tab.page,tab.base,user,pwd);
      await tab.go('/client/live');await tab.see('[data-source-view="'+inputs[1]+'"]');
      const source='[data-source-view]:visible';
      await tab.key(source,'Enter');await frames(tab,'[data-tile="0"] video');
      await concurrentTiles(tab,source);
      await tab.click('#liveAllStop');await tab.snap('동시 연결 종료');
    }finally{await retire(admin,user);}
  }finally{
    for(const id of inputs)await admin.attempt('실습 채널 중지 '+id,async()=>{
      await admin.go('/ops/sources');
      const button='[data-delete-channel="'+id+'"]';
      await admin.click(button);await confirmDisable(admin,id,button);
    });
  }
}
function internal(log,runtime,stage){
  if(log.accessPoint)log.accessPoint(stage);
  const entries={...runtime.registrySeedPayloadPaths,events:runtime.eventStoragePath};
  if(log.draftInput)entries.draft=path.join(path.dirname(runtime.eventStoragePath),'events.vlm-observations.jsonl');
  for(const f of runtime.stateFiles.filter(f=>!f.includes('users')&&f!==runtime.auth.usersFile)){
    if(!Object.values(entries).includes(f))entries[path.basename(f)]=f;
  }
  const result={};
  for(const [key,f] of Object.entries(entries)){
    if(!f||['plan','preconditions'].includes(key))continue;
    if(!fs.existsSync(f)){result[key]={absent:true};continue;}
    const data=fs.readFileSync(f);
    result[key]={sha256:digest(data),bytes:data.length};
    if(data.length<4000000){
      try{result[key].value=clean(JSON.parse(data));}
      catch{result[key].tail=data.toString().trim().split('\n').slice(-10).map(v=>{try{return clean(JSON.parse(v));}catch{return digest(v);}});}
    }
  }
  log.internal.push({stage,at:now(),result});
}
async function frames(ctx,selector,progress=true){
  const {page,log,see}=ctx;
  await see(selector,10000);
  const el=await page.locator(selector).first().elementHandle();
  const readVideo=()=>el.evaluate(v=>({connected:v.isConnected,currentTime:v.currentTime,frame:v.getVideoPlaybackQuality().totalVideoFrames,
    width:v.videoWidth,height:v.videoHeight,paused:v.paused,ready:v.readyState,audioBytes:v.webkitAudioDecodedByteCount,
    src:v.currentSrc,tracks:v.srcObject?.getTracks().map(t=>({kind:t.kind,id:t.id,muted:t.muted,state:t.readyState}))}));
  const start=now(),data={selector,start,tab:tabIds.get(page),action:log.actions.length};
  log.videos.push(data);
  try{
    await page.waitForFunction(v=>v.isConnected&&v.videoWidth>0&&v.readyState>=2,el,{timeout:10000});
    data.first=await readVideo();
    const requireAudio=log.id==='SRC-005',rtc=log.id==='SRC-004'||requireAudio;
    if(rtc)data.rxFirst=await receiver(page,el);
    // 음소거된 화면의 수신 트랙에서 실제 복호화 표본만 읽는다. 송신 원음과 수신 통계는 따로 보존한다.
    if(requireAudio&&data.rxFirst.some(x=>x.kind==='audio'))data.pcm=await el.evaluate(async v=>{
      const track=v.srcObject?.getAudioTracks().find(t=>t.readyState==='live');
      if(!track||!window.MediaStreamTrackProcessor)return {observed:false};
      let reader;
      try{reader=new MediaStreamTrackProcessor({track}).readable.getReader();}
      catch(error){return {observed:false,error:error.name};}
      const timer=setTimeout(()=>reader.cancel().catch(()=>{}),900);
      const data={observed:false,id:track.id,muted:v.muted,blocks:[]};
      try{
        for(let i=0;i<30;i++){
          const {done,value}=await reader.read();
          if(done)break;
          try{
            const samples=new Float32Array(value.numberOfFrames);
            value.copyTo(samples,{planeIndex:0,format:'f32-planar'});
            const peak=samples.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
            data.blocks.push({time:value.timestamp,rate:value.sampleRate,frames:samples.length,peak});
            data.observed=true;
          }finally{value.close();}
        }
      }catch(e){data.error=e.name;}
      finally{clearTimeout(timer);await reader.cancel().catch(()=>{});reader.releaseLock();}
      return data;
    }).catch(error=>({observed:false,error:error.name}));
    if(progress)await page.waitForFunction(({v,a,requireSound})=>v.isConnected&&v.currentTime>a.currentTime+(requireSound?1:0)&&
      v.getVideoPlaybackQuality().totalVideoFrames>a.frame+4,
    {v:el,a:data.first,requireSound:rtc},{timeout:6500});
    if(rtc){
      data.rxLast=await receiver(page,el);
      for(const kind of requireAudio?['video','audio']:['video']){
        const first=data.rxFirst.find(x=>x.kind===kind),last=data.rxLast.find(x=>x.kind===kind);
        assert(first&&last&&data.rxFirst.filter(x=>x.kind===kind).length===1&&data.rxLast.filter(x=>x.kind===kind).length===1&&first.track&&first.track===last.track&&first.mid===last.mid&&first.ssrc===last.ssrc&&
          first.codec===last.codec&&first.bytes<last.bytes&&first.packets<last.packets&&first.timestamp<last.timestamp&&
          (kind==='audio'?last.samples>first.samples&&last.energy>first.energy:last.frames>first.frames),'missing inbound '+kind);
      }
    }
  }finally{
    data.last=await readVideo();
    data.presented=await el.evaluate(v=>window.__observedVideoFrames?.get(v));
    data.end=now();await el.dispose();
  }
}
// 상류 주소와 파일은 고정된 준비물이다. 전달 받은 세션 주소만 갱신과 해제에 사용한다.
async function upstream(primary,clip,log,kind){
  const sessions=new Set(),entries=[];
  log.upstream.push({clip,kind,entries});
  const data=fs.readFileSync('video/'+clip);
  const server=http.createServer(async(req,res)=>{
    const row={method:req.method,path:digest(req.url),at:now()};
    entries.push(row);
    try{
      if(kind==='http'&&req.url==='/file.mp4'&&['GET','HEAD'].includes(req.method)){
        const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
        const from=match?Number(match[1]):0,end=match?.[2]?Number(match[2]):data.length-1;
        if(from>end||end>=data.length)return res.writeHead(416).end();
        const bytes=data.subarray(from,end+1);
        row.status=match?206:200;row.sha256=digest(bytes);
        res.writeHead(row.status,{'Content-Type':'video/mp4','Content-Length':bytes.length,'Accept-Ranges':'bytes',
          ...(match?{'Content-Range':'bytes '+from+'-'+end+'/'+data.length}:{})});
        return res.end(req.method==='GET'?bytes:undefined);
      }
      const post=req.method==='POST'&&req.url==='/whep';
      if(kind!=='whep'||(!post&&!(sessions.has(req.url)&&['PATCH','DELETE'].includes(req.method))))return res.writeHead(404).end();
      const raw=[];
      for await(const b of req)raw.push(b);
      const sent=Buffer.concat(raw);
      row.sent=payload(sent);
      const url=primary.http+(post?'/whep?file='+clip:req.url);
      const h={'content-type':req.headers['content-type']||'application/sdp'};
      if(req.headers['if-match'])h['if-match']=req.headers['if-match'];
      const reply=await fetch(url,{method:req.method,headers:h,body:sent.length?sent:undefined,redirect:'error',signal:AbortSignal.timeout(10000)});
      const bytes=Buffer.from(await reply.arrayBuffer()),headers={};
      row.response=now();row.status=reply.status;row.received=payload(bytes);
      for(const k of ['content-type','etag','accept-patch'])if(reply.headers.has(k))headers[k]=reply.headers.get(k);
      if(post&&reply.status===201){
        const location=reply.headers.get('location');
        assert(/^\/whep\/session\/[a-zA-Z0-9_-]+$/.test(location));
        headers.location=location;sessions.add(location);row.owner=digest(location);
      }
      if(req.method==='DELETE'&&reply.ok)sessions.delete(req.url);
      res.writeHead(reply.status,headers).end(bytes);
    }catch(e){row.error=failure(e);res.destroy();}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  return {url:'http://127.0.0.1:'+port+(kind==='http'?'/file.mp4':'/whep'),close:async()=>{
    await new Promise((resolve,reject)=>{server.close(err=>err?reject(err):resolve());server.closeIdleConnections();});
    log.restore.push({port,listening:server.listening,unreturned:sessions.size,at:now()});
    assert(!server.listening&&!sessions.size,'unreturned input');
  }};
}
async function source(ctx,env,kind,clip,roleTab){
  const {page,go,click,fill,select,key,loc,snap,log,attempt,see,reload}=ctx;
  const {primary,localIcePort,handle}=env;
  const label='operator-'+crypto.randomUUID(),runtime=handle.runtime;
  let input,pub,id,saved=false;
  const form='#channel-form [name=',save='#channel-save-selected';
  const confirmed='[data-channel-progress][data-state="confirmed"]';
  const facts={kind,clip,at:now()};
  log.inputs.push(facts);
  try{
    let url;
    if(kind==='webrtc'){
      // 게시자만 준비한다. 사용자의 등록·시청과 수신 결과는 이 송신 대역에서 판정하지 않는다.
      const {bindPublisherProjection,publisherPeer}=await import('./source_effects_browser.mjs');
      pub=await page.context().newPage();
      await pub.goto(ctx.base+'/ops/home');
      await bindPublisherProjection(pub);
      facts.sender=clean(await pub.evaluate(publisherPeer,{sourceId:label,port:localIcePort,server:'stun:127.0.0.1:'+localIcePort}));
      url=label;
    }else if(kind==='rtsp')url='rtsp://127.0.0.1:'+primary.rtsp+'/dhseo?file='+clip+'&owner='+label;
    else{input=await upstream(primary,clip,log,kind);url=input.url;}
    await go('/ops/sources');
    await click('#add-channel');
    await select(form+'kind]',kind);
    id=await loc(form+'channelId]').inputValue();
    assert(/^[1-9][0-9]*$/.test(id));
    facts.id=id;
    await fill(form+'displayName]','검증 '+kind+' '+id);
    const recovery=log.observationOnly==='source-return';
    if(!recovery){
      await click(save);
      await snap('주소 미입력','#channel-validation');
    }
    const field=kind==='webrtc'?'webrtcSourceId':kind+'Url';
    await fill(form+field+']',url);
    await click(save);
    await see(confirmed,6000);
    saved=true;
    internal(log,runtime,'저장 '+id);
    if(!recovery&&kind==='rtsp')await attempt('중복 주소 입력',async()=>{
      await go('/ops/sources');await click('#add-channel');await select(form+'kind]',kind);
      await fill(form+'displayName]','별도 주소 검토');await fill(form+'rtspUrl]',url);
      await ctx.response(()=>click(save),/^\/ops\/api\/sources$/,'POST');
      await snap('중복 저장 후','#channel-validation');
      await reload();await snap('기존 주소 재조회');
    });
    await go('/ops/sources#channel='+id);
    if(!recovery){
      await click('#channel-edit-selected');
      await fill(form+'zone]','동쪽 '+id);
      await click(save);
      await see(confirmed,6000);
      await reload();
    }
    await see('#channel-edit-selected');
    await snap('재조회 '+id);
    await click('[data-channel-watch][href="/client/live#view='+id+'"]');
    const selected='[data-source-view="'+id+'"][aria-selected=true]';
    await see(selected);
    await key(selected,'Enter');
    await attempt('실제 수신 '+id,()=>frames(ctx,'[data-tile="0"] video'));
    await snap('재생 '+id);
    await click('#liveAllStop');
    await snap('정지 '+id);
    await attempt('채널 상태와 상세 '+id,async()=>{
      const info=await roleTab('operator','운영자 현황 확인');
      await info.go('/ops/dashboard');
      await info.snap('동일 원본 상태 '+id);
      await info.go('/ops/sources#channel='+id);
      await info.see('#channel-edit-selected');
      await info.snap('재생 후 상세 '+id);
    });
    await attempt('활성 채널 시청자 범위 '+id,async()=>{
      const viewer=await roleTab('viewer','활성 시청자');
      await viewer.go('/client/live#view='+id);
      await viewer.see('#liveAllStop');
      await viewer.snap('배정 전 비노출 '+id);
      const editor=await roleTab('admin','시청 권한 배정');
      await editor.go('/ops/users');
      const name='channel'+id;
      const pwd=trialSecret();
      await editor.click('#add-user-btn');
      await editor.fill('#user-form [name=username]',name);
      await editor.fill('#user-form [name=password]',pwd);
      await editor.fill('#user-form [name=confirmPassword]',pwd);
      await editor.select('#user-form [name=role]','viewer');
      await editor.click('[data-assignment-view][value="'+id+'"]');
      const must='#user-form [name=mustChangePassword]';
      if(await editor.loc(must).isChecked())await editor.click(must);
      await editor.click('#user-save-selected');
      await editor.see('[data-user-view="'+name+'"]');
      const assigned=await roleTab('anonymous','배정된 시청자');
      facts.assigned=await login(assigned.page,ctx.base,name,pwd);
      await assigned.go('/client/live#view='+id);
      await assigned.snap('배정 후 목록 '+id);
      await assigned.key('[data-source-view="'+id+'"]','Enter');
      await attempt('배정된 시청자 영상 '+id,()=>frames(assigned,'[data-tile="0"] video'));
      await assigned.snap('배정 후 영상 '+id);
      await assigned.click('#liveAllStop');
      const disable='[data-user-action-username="'+name+'"][data-user-set-enabled=false]';
      await editor.click(disable);await editor.click(disable);
      await editor.see('[data-user-action-username="'+name+'"][data-user-set-enabled=true]');
    });
  }finally{
    if(saved)await attempt('소유 채널 비활성화 '+id,async()=>{
      await go('/ops/sources');
      const remove='[data-delete-channel="'+id+'"]';
      await click(remove);await confirmDisable(ctx,id,remove);
      await reload();
      await snap('비활성화 이후 '+id);
      internal(log,runtime,'복구 '+id);
      await go('/client/live');
      await see('#liveAllStop');
      facts.visibleAfter=await loc('[data-source-view="'+id+'"]').isVisible();
      await snap('종료 뒤 라이브 목록 '+id);
      await go('/ops/dashboard');await snap('종료 뒤 운영 현황 '+id);
    });
    if(pub){
      await attempt('송신 종료',async()=>{facts.senderEnd=clean(await pub.evaluate(()=>window.__sourceEffectsPublisherClose?.()));});
      await pub.close();
    }
    if(input)try{await input.close();}catch(e){throw Object.assign(e,{cleanup:true});}
  }
}

const localTime=async(page,ms)=>page.evaluate(t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),ms);
async function timeline(ctx,input){
  const {log,page,fill,select,click,see,snap,response,attempt,reload}=ctx;
  const {anchor}=input;
  const from=await localTime(page,anchor),to=await localTime(page,anchor+60000);
  const range=/\/recordings\/timeline$/,seek=/\/timeline\/seek$/;
  for(const channel of ['9001','9002'])await attempt('시각 채널 '+channel,async()=>{
    await fill('#opsRecordingStartTime',from);
    await fill('#opsRecordingEndTime',to);
    const bounds={channelId:channel,startTimeMs:anchor,endTimeMs:anchor+60000,offset:0,limit:100};
    await response(()=>select('#opsRecordingChannelFilter',channel),range,'GET',bounds);
    await response(()=>click('#opsRecordingLoad'),range,'GET',bounds);
    await snap(channel+' 목록');
    await attempt('파일 시작 '+channel,async()=>{
      await click('#opsRecordingTimelineRows button');
      await frames(ctx,'#opsRecordingPlayer',false);await snap('파일 시작 재생 '+channel);
    });
    const stamp='#opsRecordingUtc',open='#opsRecordingSeek',panel='#opsRecordingClock';
    const jump=async(ms,phase)=>{
      await fill(stamp,new Date(anchor+ms).toISOString());
      await response(()=>click(open),seek,'GET',{channelId:channel,utcNs:String(BigInt(anchor+ms)*1000000n)});
      await see(panel+' [data-timeline-phase="'+phase+'"]');
      await snap(channel+' '+ms,panel+' [data-timeline-phase]');
    };
    if(channel==='9001')return jump(1016,'timeline-unknown');
    for(const [ms,tag] of [[30000,'timeline-gap'],[1000,'timeline-uncertain']])await attempt(tag,()=>jump(ms,tag));
    await attempt('종료 시각 제외',async()=>{
      await fill(stamp,new Date(anchor+60000).toISOString());
      await snap('종료 시각',open);
    });
    await attempt('요청 취소',async()=>{
      await fill(stamp,new Date(anchor+1016).toISOString());
      await click(open);
      await click(panel+' button[type=button]:visible');
      await snap('취소 직후',open);
    });
    await jump(1016,'exact');
    await frames(ctx,panel+' video',false);
    log.presented=await page.locator(panel+' video').evaluate(v=>window.__observedVideoFrames?.get(v));
    await appearance(ctx,'원본 시각 선택');
    await reload();
    await see('#opsRecordingLoad');
    await snap('재조회');
  });
}
async function query(ctx,input,track,invalid=false){
  const {page,select,fill,click,response,see,snap}=ctx;
  await select('#opsSearchChannels','9001');
  await fill('#opsSearchStart',await localTime(page,input.anchor));
  await fill('#opsSearchEnd',await localTime(page,input.anchor+(invalid?0:60000)));
  await fill('#opsSearchObject','ball');
  await fill('#opsSearchTrack',track);
  await select('#opsSearchLimit','20');
  if(invalid){await click('#opsSearchSubmit');return snap('빈 시간 구간','#opsSearchStatus');}
  await response(()=>click('#opsSearchSubmit'),/\/recordings\/search$/,'GET',
    {channelIds:'9001',startTimeMs:input.anchor,endTimeMs:input.anchor+60000,limit:20,object:'ball',track});
  await see('#opsSearchRows [data-hit-id]');
}
async function recording(ctx,env,area,newTab){
  const {input}=env;
  const {loc,click,fill,see,snap,attempt,log,response}=ctx;
  const result='#opsSearchRows [data-hit-id]',player='[data-search-detail] video',play='[data-search-detail] [data-play-original]';
  const choose=async()=>{
    await query(ctx,input,'track-ui');
    await click(result,1);
    await see(play);
    await snap('두 번째 검색 결과',result+'[aria-pressed=true]');
  };
  if(area.id==='VMS-SEARCH'){
    await attempt('유효하지 않은 시간',()=>query(ctx,input,'track-pages',true));
    await attempt('페이지 경계',async()=>{
      await query(ctx,input,'track-pages');await snap('첫 페이지');
      await response(()=>click('#opsSearchNext'),/\/recordings\/search$/);
      await snap('다음 페이지');
      await click(result);await snap('선택');
      await attempt('검색 재생',async()=>{
        await click(play);await frames(ctx,player,false);await snap('두 번째 페이지 위치',player);
        if(await loc(player).evaluate(v=>v.paused))await ctx.key(player,'Space');
        await frames(ctx,player);await snap('두 번째 페이지 재생',player);
      });
      await response(()=>click('#opsSearchPrev'),/\/recordings\/search$/);await snap('이전 페이지');
    });
    await attempt('취소와 재조회',async()=>{
      await click('#opsSearchSubmit');
      if(await loc('#opsSearchCancel').isEnabled())await click('#opsSearchCancel');
      await snap('취소 시점','#opsSearchStatus');
      await query(ctx,input,'track-pages');
    });
    await attempt('사용자 장면 검색',async()=>{
      await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
      await fill('#opsVisualThreshold','-1');
      await response(()=>click('#opsVisualRefresh'),/\/visual-search\/status$/);
      await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      await see('#opsVisualRows [data-hit-id]');
      await click('#opsVisualRows [data-hit-id]');
      await snap('장면 검색 결과');
      await click('#opsVisualRows [data-play-original]');await frames(ctx,'#opsVisualRows video',false);await snap('장면 재생');
    });
    return;
  }
  if(area.id==='VMS-EVIDENCE'){
    for(const index of [1,0,'visual'])await attempt('증거 생성 '+index,async()=>{
      await query(ctx,input,'track-ui');
      const visual=index==='visual',box=visual?'#opsVisualRows':'#opsSearchRows';
      if(visual){
        await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
        await fill('#opsVisualThreshold','-1');
        await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      }
      await click(box+' [data-hit-id]',visual?0:index);
      const selected=box+' [aria-pressed=true][data-hit-id]';
      await see(selected);
      const hit=await loc(selected).getAttribute('data-hit-id');
      await snap('증거 선택 '+index,selected);
      const r=await response(()=>click(box+' [data-evidence-create="v1"]'),/\/evidence$/,'POST');
      assert.equal(new URL(r.url()).searchParams.get('hitId'),hit);
      await snap('생성 '+index,'#opsEvidenceCreateStatus');
      const v=JSON.parse(await bodyOf(r)),id=v.id;
      await ctx.select('#opsEvidenceChannel','9001');
      await click('#opsEvidenceRefresh');
      await see('#opsEvidenceRows [data-package-id]');
      assert(/^ep-[a-f0-9]{64}$/.test(id));
      const btn='#opsEvidenceRows [data-package-id="'+id+'"]';
      await click(btn);
      await see('#opsEvidenceProvenance');
      await snap('근거 '+index,'#opsEvidenceProvenance');
      await see('#opsEvidenceMedia img');
      for(let i=0;i<await ctx.page.locator('#opsEvidenceMedia img').count();++i)await checkAsset(ctx,'#opsEvidenceMedia img',i);
      for(const v of await ctx.page.locator('#opsEvidenceMedia video').all()){
        const asset=await v.getAttribute('data-evidence-asset');
        assert(/^\d+$/.test(asset));
        const sel='#opsEvidenceMedia video[data-evidence-asset="'+asset+'"]';
        await ctx.key(sel,'Space');await frames(ctx,sel);
      }
    });
    return;
  }
  await attempt('키보드 검색 결과 전환',async()=>{
    await query(ctx,input,'track-ui');
    for(const i of [0,1]){
      ctx.mark('키보드 선택',result,i);
      await ctx.page.locator(result).nth(i).press('Enter');await see(play);
      await snap('키보드 상세 '+i,'[data-search-detail]');
      log.focus??=[];log.focus.push(await ctx.page.evaluate(()=>({id:document.activeElement.id,tag:document.activeElement.tagName})));
    }
  });
  await attempt('선택 원본',async()=>{
    await choose();await click(play);await frames(ctx,player,false);await snap('원본 위치');
    await ctx.key(player,'Space');
    await frames(ctx,player);await click('[data-close-detail]');
  });
  await attempt('소유 원본 일시 부재',async()=>{
    await choose();
    const {ownedSearchOriginal}=await import('./search_detail_browser.mjs');
    const {file:target,dev,ino}=ownedSearchOriginal(input),held=target+'.user-'+crypto.randomUUID();
    const same=p=>{
      const stat=fs.lstatSync(p);
      assert(stat.isFile()&&stat.nlink===1&&stat.dev===dev&&stat.ino===ino&&stat.uid===process.getuid());
      assert.equal(digest(fs.readFileSync(p)),input.sha256);
    };
    same(target);
    assert(!fs.lstatSync(held,{throwIfNoEntry:false}));
    fs.renameSync(target,held);
    try{
      same(held);
      log.restore.push({unavailable:input.sha256,at:now()});
      await response(()=>click(play),/\/search\/seek$/);
      await snap('원본 없음','[data-playback-state]');
    }finally{
      try{
        same(held);assert(!fs.lstatSync(target,{throwIfNoEntry:false}));
        fs.renameSync(held,target);same(target);
        log.restore.push({restored:input.sha256,at:now()});
      }catch(e){throw Object.assign(e,{cleanup:true});}
    }
    await choose();await click(play);await frames(ctx,player,false);await snap('복구 후');
  });
  await attempt('기존 선택 만료와 재조회',async()=>{
    await choose();
    const extra=await newTab('만료 준비');
    try{
      await extra.go('/ops/search');
      await query(extra,input,'track-ui');
      const issue=()=>extra.response(()=>extra.click('#opsSearchSubmit'),/\/recordings\/search$/,'GET',{track:'track-ui'});
      for(let n=1;n<7;n++)await issue();
      await attempt('7번째 이후 기존 선택',async()=>{
        await response(()=>click(play),/\/search\/seek$/);await frames(ctx,player,false);await snap('7번째 시점');
      });
      await issue();
      await response(()=>click(play),/\/search\/seek$/);
      await attempt('만료 응답 표시',()=>see('[data-search-detail] [data-playback-state="expired"]'));
      await snap('이전 결과 클릭','[data-playback-state]');
      if(await loc(player).count())log.errors.push('만료 대상에 재생 요소 잔존');
    }finally{await extra.page.close();}
    await choose();await click(play);await frames(ctx,player,false);await snap('만료 후 새 조회');
    await appearance(ctx,'검색 상세 선택');
    const exitTab=await newTab('검색 로그아웃');
    await exitTab.go('/ops/search');await exitTab.click('form[action="/logout"] button');
    if(await loc(play).isVisible())await click(play);
    await snap('인증 종료 후 재생 요청');
  });
}


const channelWrites=new Set(['UI-011','SRC-001','SRC-008','SRC-009','SRC-010','SRC-011','SRC-017','SRC-018','SRC-019','SRC-020','SRC-024','VMS-CHANNELS']);
async function camera(ctx,a,roleTab){
  const {click,fill,select,snap,see,reload,loc,go,attempt}=ctx;
  const form='#channel-form [name=',save='#channel-save-selected',confirmed='[data-channel-progress][data-state=confirmed]';
  if(['SRC-066','UI-109'].includes(a.id)){
    await click('#add-channel');
    const id=await loc(form+'channelId]').inputValue();
    assert(/^\d+$/.test(id));
    await select(form+'kind]','onvif');
    await fill(form+'displayName]',a.id+' 실습 '+id);
    await fill(form+'onvifStreamUrl]','잘못된 입력');await click(save);await snap('주소 거부');
    await fill(form+'onvifStreamUrl]','rtsp://127.0.0.1:1/user-'+id);
    if(await loc(form+'enabled]').isVisible()&&await loc(form+'enabled]').isChecked())await click(form+'enabled]');
    await ctx.response(()=>click(save),new RegExp('/onvif/channels/'+id+'$'),'PUT');
    await see(confirmed);await reload();
    await go('/ops/sources#channel='+id);await see('#channel-edit-selected');await snap('ONVIF 채널 재조회');
    await click('#channel-edit-selected');await snap('저장 URI',form+'onvifStreamUrl]');
    await go('/ops/sources');await reload();await snap('소스와 뷰 목록');
    return;
  }
  if(!channelWrites.has(a.id)){
    await attempt('채널 상세',async()=>{
      const row='[data-view-channel]:visible';
      await see(row);
      const id=await loc(row).getAttribute('data-view-channel');
      assert(/^\d+$/.test(id));
      await click('[data-view-channel="'+id+'"]');
      await see('#channel-edit-selected');
      await ctx.page.waitForURL(url=>url.hash==='#channel='+id,{timeout:4000});
      await snap('상세',a.control);
      if(/^SRC-0(31|6[5678])$/.test(a.id)){
        await click('#add-channel');await select(form+'kind]','onvif');await snap('연결 정보 없는 초안');await click('#channel-close');
      }
    });
    if(/^SRC-0(12|25|35|39)$/.test(a.id))await go('/ops/dashboard');
    else if(/^SRC-0(16|23|26|28|29|30)$/.test(a.id))await go(a.id==='SRC-026'?'/client/events':'/client/live');
    return;
  }
  await click('#add-channel');
  const id=await loc(form+'channelId]').inputValue();
  assert(/^\d+$/.test(id));
  const label=a.id+' 사용자 입력';
  await select(form+'kind]','file');
  await select('#channel-file-select',a.id+'.mp4');
  await fill(form+'displayName]','');
  await click(save);
  await snap('빈 이름',save);
  if(await loc(confirmed).isVisible())throw Error('empty name accepted');
  await fill(form+'displayName]',label);
  await click(save);await see(confirmed);
  await go('/ops/sources#channel='+id);
  await snap('신규 채널 '+id);
  const edit='#channel-edit-selected';
  await click(edit);await fill(form+'displayName]',label+' 수정');
  await fill(form+'zone]','A동');
  await click(save);await see(confirmed);await reload();
  await see(edit);await snap('수정 및 재조회 '+id);
  if(['SRC-017','SRC-018','SRC-020','VMS-CHANNELS'].includes(a.id))await attempt('배정과 시청',async()=>{
      const editor=await roleTab('admin','시청 권한 배정');
      await editor.go('/ops/users');
      const name='assigned'+id;
      const pwd=trialSecret();
      await editor.click('#add-user-btn');
      await editor.fill('#user-form [name=username]',name);
      await editor.fill('#user-form [name=password]',pwd);
      await editor.fill('#user-form [name=confirmPassword]',pwd);
      await editor.select('#user-form [name=role]','viewer');
      await editor.click('[data-assignment-view][value="'+id+'"]');
      const must='#user-form [name=mustChangePassword]';
      if(await editor.loc(must).isChecked())await editor.click(must);
      await editor.click('#user-save-selected');
      await editor.see('[data-user-view="'+name+'"]');
      const assigned=await roleTab('anonymous','배정된 시청자');
      ctx.log.assigned=await login(assigned.page,ctx.base,name,pwd);
      await assigned.go('/client/live#view='+id);
      await assigned.snap('배정 후 목록 '+id);
      await assigned.key('[data-source-view="'+id+'"]','Enter');
      await attempt('배정된 시청자 영상 '+id,()=>frames(assigned,'[data-tile="0"] video'));
      await assigned.snap('배정 후 영상 '+id);
      await assigned.click('#liveAllStop');
      await retire(editor,name);
  });
  if(a.id==='VMS-CHANNELS')await attempt('분석 이동',async()=>{
    await click('[href*="/ops/rules"][href*="'+id+'"]');await snap('분석 대상');await go('/ops/sources#channel='+id);
  });
  if(['SRC-017','SRC-024','VMS-CHANNELS'].includes(a.id))await attempt('채널 영상',async()=>{
    await click('[data-channel-watch][href="/client/live#view='+id+'"]');
    await ctx.key('[data-source-view="'+id+'"]','Enter');
    await frames(ctx,'[data-tile="0"] video');await click('#liveAllStop');
  });
  await go('/ops/sources');
  const del='[data-delete-channel="'+id+'"]';
  await click(del);await snap('삭제 확인');await confirmDisable(ctx,id,del);
  await reload();await snap('삭제 후 재조회',del);
  await go('/client/live');await see('#liveAllStop');
  await snap('실시간 목록에서 제외','[data-source-view="'+id+'"]');
}
async function live(ctx,a){
  const {click,see,loc,select,attempt,key,snap,reload}=ctx;
  await see('#liveAllStop');
  const source='[data-source-view]:visible',video='[data-tile="0"] video';
  if(a.id==='CLIENT-020'){
    const tile='[data-tile="0"] ',switcher=tile+'[data-action="toggle-playback"]';
    const resource=/^\/client\/api\/views\/[^/]+\/webrtc\/session$/,session=/^\/client\/api\/views\/[^/]+\/webrtc\/session\/[^/]+$/;
    // 타일의 개별 동작마다 새 요청과 표시를 저장한다. 서버 응답만으로 재생을 판단하지 않는다.
    for(const [label,act,playing] of [
      ['배치',()=>key(source,'Enter'),true],['중지',()=>click(switcher),false],
      ['시작',()=>click(switcher),true],['재연결',()=>click(tile+'[data-action="restart"]'),true],
      ['최종 중지',()=>click(switcher),false]
    ]){
      if(label==='재연결'){
        await ctx.response(()=>ctx.response(act,session,'DELETE'),resource,'POST');
      }else await ctx.response(act,playing?resource:session,playing?'POST':'DELETE');
      if(playing)await attempt(label,()=>frames(ctx,video));
      await snap('타일 '+label,switcher);
    }
    return;
  }
  if(a.id!=='CLIENT-010'&&await loc(source).count()){
    await key(source,'Enter');
    await attempt('영상 재생 확인',()=>frames(ctx,video));
    await snap('재생 상태',a.control);
  }

  await attempt('밀도와 레이아웃',async()=>{
    for(const name of ['GridSize','Density','DockSide']){
      const sel='#live'+name;
      const values=await ctx.page.locator(sel+' option').evaluateAll(list=>list.filter(x=>!x.disabled&&!x.selected).map(x=>x.value));
      assert(values.length,'no alternative '+name);
      await select(sel,values[0]);await snap(name+' 변경',sel);
    }
    if(await loc('#liveInfoOverlayToggle').isVisible())await click('#liveInfoOverlayToggle');
    if(a.id==='CLIENT-021')await click(a.control);
    if(a.id==='CLIENT-010'){
      const path=/^\/client\/api\/preferences\/live-layout$/;
      await snap('저장 요청 전','#liveGridSize');
      await ctx.response(()=>click('#liveSaveLayoutPreference'),path,'PUT');
      await snap('저장 응답 후','#liveGridSize');
      // 로컬 설정 잔존과 서버 복원을 구별하기 위해 저장 뒤 다른 값을 선택하고 저장하지 않는다.
      const density='#liveDensity',saved=await loc(density).inputValue();
      await select(density,saved==='compact'?'comfortable':'compact');
      await snap('미저장 밀도',density);
      await ctx.response(reload,path);
      await see('#liveAllStop');
      await snap('서버 설정 복원','#liveGridSize');
    }else if(['CLIENT-009','VMS-LIVE'].includes(a.id))await click('#liveSaveLayoutPreference');
    await snap('레이아웃');
  });
  if(a.id==='CLIENT-010')return;
  await click('#liveAllStop');
  await snap('정지',video);
  await reload();await see('#liveAllStop');await snap('레이아웃 재조회','#liveGridSize');
  if(a.id==='CLIENT-005'){
    await key(source,'Enter');await attempt('재접속',()=>frames(ctx,video));
    await ctx.go('/client/dashboard');
    await click('form[action="/logout"] button');
    await ctx.go('/client/live');await snap('세션 종료 후 접근');
  }
}
const extract=(a,k)=>new RegExp('(?:^|[, ])'+k+'=([^, ·]+)').exec(a.conditions[0].input)?.[1];
// 화면을 떠나기 전에 같은 문서에 표시된 설정값을 남긴다.
async function internalRuleForm(ctx,stage){
  const form=await ctx.page.locator('#opsRulesComposerSave').evaluate(button=>{
    const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible';
    return {enabled:!button.disabled,fields:[...document.querySelectorAll('input,select')].filter(e=>e.type!=='password'&&
      /^ops(VaRule|Profile|EventRule)/.test(e.id)&&visible(e)).map(e=>({
      id:e.id,value:e.value,checked:e.checked,disabled:e.disabled,validation:e.validationMessage
    }))};
  });
  ctx.log.forms??=[];
  ctx.log.forms.push({stage,at:now(),action:ctx.log.actions.length,...form});
}
async function rules(ctx,a){
  const {page,click,fill,select,see,snap,loc,attempt,reload}=ctx;
  const n=a.id.startsWith('RULE-')?Number(a.id.slice(-3)):0;
  const profile=n===3||(n>=22&&n<=33),event=n===2||n>=17&&n<=21||n>=41&&n<=91||[102,103].includes(n)||a.id==='VMS-SCENARIOS';
  const type=profile?'Profile':event?'EventRule':'VaRule';
  const save='#opsRulesComposerSave',close='#opsRulesComposerClose',edit='#opsRulesComposerEdit';
  await click('#opsAdd'+type+'Btn');
  await see('#ops'+type+'Rows');
  const concept=profile?'profile':event?'event-template':'va';
  const view='[data-ops-rule-action="view-'+concept+'"]';
  if([1,2,3,7,14,15,21,25,40].includes(n)){
    if(n===14||n===15){
      const id=await loc(view).getAttribute('data-ops-rule-id');
      assert(/^\d+$/.test(id));
      const group='[data-ops-rule-copy-id="'+id+'"]';
      const selected=await loc(group).getAttribute('data-ops-rule-copy-view');
      for(const kind of ['rtsp','whep','client'])await attempt('복사 '+kind,async()=>{
        const button=group+'[data-ops-rule-copy-view="'+selected+'"][data-ops-rule-copy-kind="'+kind+'"]:visible';
        await click(button);
        await page.getByText((kind==='client'?'WebRTC':kind.toUpperCase())+' URL 복사 완료',{exact:true}).first().waitFor({state:'visible'});
        await snap('복사 '+kind,button);
      });
    }
    await click(view);await snap('저장 항목 상세');
    return;
  }
  if([93,94,95,96,98,100,101].includes(n))return validationPanel(ctx,n);
  if([92,97,103,104,111].includes(n)||(!n&&!a.id.startsWith('VMS-'))){
    await click('#opsRulesRefresh');
    if(a.id==='UI-049')await select('#opsScenarioBuilderType','re-entry');
    if(a.control&&await loc(a.control).isVisible()){
      await loc(a.control).scrollIntoViewIfNeeded();
      if(await loc(a.control).evaluate(el=>el.matches('a,button:enabled')))await click(a.control);
    }
    await snap('검증과 구성',a.control);
    await fill('#opsRulesFilterInput','존재하지 않는 항목 776631');
    await snap('없음');await fill('#opsRulesFilterInput','');
    return;
  }
  const previous=await page.locator(view).evaluateAll(rows=>rows.map(el=>el.dataset.opsRuleId));
  await click('#opsCreate'+type+'Btn');
  const idSel='#ops'+type+'IdInput';
  if(profile){
    await fill('#opsProfileFpsInput','0');
    await snap('하한 미만','#opsProfileFpsInput');
    await fill('#opsProfileFpsInput',extract(a,'fps')||'7');
    if(extract(a,'detector'))await select('#opsProfileDetectorSelect',extract(a,'detector'));
    for(const [k,id] of Object.entries({maxQueue:'Queue',minConfidence:'Confidence',nms:'Nms',inputWidth:'InputWidth',inputHeight:'InputHeight'})){
      const field='#opsProfile'+id+'Input';
      if([29,30,31,32].includes(n)){
        const original=await loc(field).inputValue();
        await fill(field,['Confidence','Nms'].includes(id)?'1.01':'0');
        await snap('범위 밖 '+k,field);await fill(field,original);
      }
      if(extract(a,k))await fill(field,extract(a,k));
    }
    if(n===33){await click('#opsProfileClassesClearBtn');await snap('클래스 없음');await click('#opsProfileClassesDefaultBtn');}
  }else if(event){
    const scenario=extract(a,'eventMode')==='scenario'||n===102||a.id==='VMS-SCENARIOS';
    await select('#opsEventRuleModeSelect',scenario?'scenario':'event');
    await select('#opsEventRuleTypeSelect',extract(a,'eventType')||(scenario?'re-entry':'line-crossing'));
    if(extract(a,'preset'))await select('#opsEventRulePresetSelect',extract(a,'preset'));
    if(extract(a,'direction')){
      const dir=extract(a,'eventType')==='intrusion-after-line-crossing'?'Trigger':'Line';
      await select('#opsEventRule'+dir+'DirectionSelect',extract(a,'direction'));
    }
    for(const [k,id] of Object.entries({cooldownMs:'Cooldown',candidateTimeMs:'Candidate',dwellTimeMs:'Dwell',reEntryWindowMs:'ReEntryWindow',
      lineDelayMs:'LineDelay',loiteringRadius:'LoiteringRadius',loiteringPoints:'LoiteringPoints',zoneThreshold:'ZoneThreshold',zoneDwellMs:'ZoneDwell'})){
      const v=extract(a,k),field='#opsEventRule'+id+'Input';
      if(v&&await loc(field).isVisible()){
        await fill(field,'-1');await snap('범위 밖 '+k,field);
        if(n===69&&k==='cooldownMs'){
          for(const value of ['0','500']){
            await fill(field,value);
            await snap('간격 '+value,field);
          }
        }
        await fill(field,v);
      }
    }
    if(extract(a,'reEntryMode'))await select('#opsEventRuleReEntryModeSelect',extract(a,'reEntryMode'));
    for(const [key,field] of [['restrictedZoneIds','RestrictedZones'],['targetZoneIds','TargetZones'],['reEntryZoneIds','ReEntryZones']]){
      const list=new RegExp('(?:^|[, ])'+key+'=\\[([^\\]]+)\\]').exec(a.conditions[0].input)?.[1];
      if(!list)continue;
      const entry='#opsEventRule'+field+'Input';
      await see(entry);await fill(entry,list);await snap('설정 구역 '+key,entry);
    }
    if(n===87){
      const toggle='#opsEventRuleLoiteringGroundPlaneToggle';
      await snap('반경 기준 변경 전',toggle);
      await ctx.key(toggle,'Space');
      await snap('반경 기준 변경 후',toggle);
      assert.equal(await loc(toggle).isChecked(),extract(a,'groundPlane')==='true');
    }
    if(await loc('#opsEventRuleConfidenceInput').isVisible()){
      await fill('#opsEventRuleConfidenceInput','1.01');await snap('상한 초과','#opsEventRuleConfidenceInput');
      await fill('#opsEventRuleConfidenceInput',extract(a,'minConfidence')||'0.37');
    }
  }else{
    await fill('#opsVaRuleNameInput',a.id+' 사용자 입력');
    for(const [field,id] of [['Channel','9001'],['Profile','9101'],['TemplateSeed',(a.id==='VMS-RULES'||n===13)?'9204':'9201']]){
      const selector='#opsVaRule'+field+'Select';
      await attempt('선택 '+field,async()=>{
        if(await loc(selector+' option[value=""]').count())await select(selector,'');
        await snap('선택 전 '+field,selector);
        const values=await page.locator(selector+' option').evaluateAll(els=>els.filter(e=>e.value&&!e.disabled).map(e=>e.value));
        assert(values.length);
        assert(values.includes(id),'필수 참조 없음 '+field);
        await select(selector,id);
      });
    }
    if(a.id==='VMS-RULES')await attempt('실영상 위 선분',()=>drawLine(ctx));
    if(extract(a,'tracker'))await select('#opsVaRuleTrackerSelect',extract(a,'tracker'));
    if(extract(a,'reid')){
      const sel='#opsVaRuleReidSelect';
      if(await loc(sel).isDisabled()){
        await snap('추적 방식에 따른 잠금',sel);
        assert.equal(await loc(sel).inputValue(),extract(a,'reid'));
      }else await select(sel,extract(a,'reid'));
    }
    if(n===8)await select('#opsVaRuleEnabledInput','false');
    if(a.id!=='VMS-RULES')await attempt('도형',async()=>{
      await click('#opsVaRuleGeometryClearBtn');await snap('점 없음');
      // 좌표가 지정된 시험은 기본 도형으로 바꾸지 않고 실제 영상 위에서 순서대로 점을 찍는다.
      const input=a.conditions[0].input;
      if(input.includes('polygon=')){
        const points=JSON.parse(/polygon=(\[\[.*?\]\])/.exec(input)?.[1]);
        assert(points.length>=3&&points.every(p=>Array.isArray(p)&&p.length===2&&
          p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)));
        await drawLine(ctx,points);
      }else await click('#opsVaRuleGeometryDefaultBtn');
      if(n===12||n===13){await click('#opsVaRuleGeometryDeleteLastBtn');await snap('최소점');await click('#opsVaRuleGeometryUndoBtn');}
    });
  }
  await snap('저장 직전',save);
  await internalRuleForm(ctx,'저장 직전');
  if(await loc(save).isDisabled()){await click(close);return;}
  await click(save);
  await see(edit);
  const created=await loc(idSel).inputValue();
  assert(/^\d+$/.test(created)&&!previous.includes(created));
  await snap('저장 '+created);
  if([5,8,19,23].includes(n)){
    await click(edit);
    if(profile)await fill('#opsProfileFpsInput','8');
    else if(event){
      await select('#opsEventRuleTypeSelect','enter');
      await fill('#opsEventRuleConfidenceInput','0.43');
    }
    else if(n===8)await select('#opsVaRuleEnabledInput','true');
    else await fill('#opsVaRuleNameInput','저장 후 수정 '+created);
    await click(save);await see(edit);
  }
  await reload();await click('#opsAdd'+type+'Btn');
  const item=view+'[data-ops-rule-id="'+created+'"]';
  await click(item);
  await see(edit);
  await snap('재조회 '+created);
  await internalRuleForm(ctx,'목록 복귀 후');
  await ctx.key(close,'Enter');
  // 이 화면에서 직접 생성한 등록만 삭제 대상으로 삼는다.
  const del='[data-ops-rule-action="delete-'+concept+'"][data-ops-rule-id="'+created+'"]';
  await click(del);
  const endpoint=profile?'profiles':event?'rules':'va-rules';
  await ctx.response(()=>click(del),new RegExp('^/lab/analysis/'+endpoint+'/'+created+'$'),'DELETE');
  await loc(item).waitFor({state:'detached',timeout:4000});
  await snap('삭제 요청 이후',item);
}


async function inspectTarget(ctx,a){
  const {loc,snap,click,log}=ctx;
  if(!a.control)return;
  await ctx.see(a.control,1400);
  const c=loc(a.control);
  await c.scrollIntoViewIfNeeded();
  await snap('대상',a.control);
  if(await c.evaluate(el=>el.matches('summary,a[href^="/ops/"],a[href^="/client/"],button[type=button][aria-expanded]'))){
    await click(a.control);
    await snap('상세 이동',a.control);
  }else log.targetRead=await c.innerText();
}
async function incident(ctx,a,roleTab){
  const {click,loc,select,fill,snap,attempt,see,reload}=ctx;
  await attempt('사건 자료 로드',()=>see('[data-event-review-save]',1800));
  if(['UI-014','UI-037','EVT-021','EVT-037','EVT-061','EVT-068','VMS-EVENTS','VMS-REVIEW','UI-035'].includes(a.id)){
    const field=k=>'[data-event-review-field="'+k+'"]';
    const id=await loc('[data-event-review-save]').getAttribute('data-event-review-save');
    const note='검토 '+a.id;
    await select(field('reviewStatus'),'reviewing');
    await select(field('classification'),a.id==='EVT-068'?'duplicate':'needs-tuning');
    if(['UI-037','EVT-037','EVT-021'].includes(a.id)){
      await select(field('incidentStatus'),'in-progress');await fill(field('actionTarget'),'operator-triage-'+a.id);
    }
    if(a.id==='EVT-061'){
      await fill(field('correctedFeatureLabel'),'가방');
      await fill(field('featureAliases'),'배낭, backpack');
      if(!await loc(field('reanalysisRequested')).isChecked())await click(field('reanalysisRequested'));
      await fill(field('reanalysisReason'),'특징 재확인');
    }
    if(a.id==='UI-035'){
      await select(field('vlmAction'),'review-needed');
      await select(field('vlmActionTarget'),'summary');
      await fill(field('vlmActionNote'),note);
    }
    await fill(field('note'),note);
    if(await loc(field('incidentId')).isVisible())await fill(field('incidentId'),'incident-'+a.id);
    await snap('저장 전');
    await ctx.response(()=>click('[data-event-review-save]'),/\/events\/reviews\//,'PUT');
    await reload();await see('[data-event-review-save]');
    await snap('같은 사건 재조회','[data-event-review-save="'+id+'"]');
  }
  if(a.id==='EVT-017')await attempt('종류와 활성 필터',async()=>{
    for(const kind of ['email','webhook','slack']){
      await select('#alertDeliveryKindFilter',kind);await select('#alertDeliveryEnabledFilter','enabled');await snap(kind+' 필터');
    }
  });
  if(['UI-039','EVT-022'].includes(a.id))await attempt('사건 복합 검색',async()=>{
    for(const [key,value] of [['RuleFilter','9301'],['SourceFilter','9001'],['StartTime','1'],['EndTime','2000000000000']])
      await fill('#opsIncidentSearch'+key,value);
    await select('#opsIncidentSearchStatusFilter',{index:1});await snap('시각과 상태 필터');
  });
  if(a.id==='EVT-018')await attempt('알림 대상 신규 저장과 시도',()=>alerts(ctx));
  if(a.id==='EVT-038')await attempt('모의 경계',async()=>{
    const btn='#alertDeliveryDryRun';
    await see(btn);
    if(await loc(btn).isEnabled())await click(btn);
    await snap('알림 테스트',btn);
  });
  if(a.id==='EVT-049')await select('#eventRecordsEvidenceSelect',{index:1});
  if(['UI-043','UI-044','UI-052','EVT-052','UI-059','UI-060','EVT-049'].includes(a.id)){
    const bundleOnly=['UI-043','UI-044','UI-052','EVT-052'].includes(a.id);
    await eventActions(ctx,bundleOnly);
    if(a.role==='operator')await attempt('별도 관리자 자료 열기',async()=>{
      const admin=await roleTab('admin','운영자 제한과 구분한 관리자 자료 확인');
      await admin.go('/ops/events');
      await eventActions(admin,bundleOnly);
    });
  }
  await attempt('사건 화면 대상',()=>inspectTarget(ctx,a));
  if(new URL(ctx.page.url()).pathname!==a.route){
    await ctx.go(a.route);await see('#opsIncidentSearchInput');
    await snap('상세 이동 뒤 사건 목록 복귀');
  }
  const search='#opsIncidentSearchInput';
  await fill(search,'없는사건-'+a.id);await snap('일치 없음',search);
  await fill(search,'9001');await snap('필터',search);
  await fill(search,'');
}
async function vlm(ctx,a){
  const {click,fill,loc,select,see,snap,attempt,reload}=ctx;
  await see('#opsVlmPrivacyMode');
  await attempt('설치 후보',()=>see('[data-vlm-option-id]'));
  if(ctx.log.observationOnly==='cloud-guard'){
    // 설정을 바꾸면 결과가 숨겨진다. 해당 조건의 새 요청과 화면 복귀를 모두 기다린다.
    const choice=async(sel,value,privacyMode,cloudOptIn)=>{
      await ctx.response(()=>select(sel,value),/^\/ops\/api\/vlm\/install-connection\/dry-run$/,'GET',{privacyMode,cloudOptIn});
      await see('[data-vlm-option-id]');
    };
    const local='local-only',external='cloud-allowed',no='not-acknowledged',yes='acknowledged';
    const cloud='[data-vlm-option-id^="cloud-"]',guard='#opsVlmPrivacyGuardList';
    const privacy='#opsVlmPrivacyMode',consent='#opsVlmCloudOptIn';
    await click('[data-vlm-option-id^="local-"]:enabled');
    await snap('로컬',guard);
    await choice(privacy,external,external,no);await see(cloud);
    await snap('동의 전',cloud);
    await choice(consent,yes,external,yes);await see(cloud);
    await snap('동의 후 선택 전',cloud);
    await click(cloud);
    await snap('동의 후 검토 전',guard);
    await click('#opsVlmExternalTransferWarningAck');await snap('경고 확인',guard);
    await click('#opsVlmProviderLoggingReviewed');await snap('제공자 검토',guard);
    await choice(consent,no,external,no);await snap('동의 해제',cloud);
    await choice(privacy,local,local,no);await snap('로컬 복귀',guard);
    return;
  }
  await select('#opsVlmPrivacyMode','local-only');await snap('로컬',a.control);
  if(['SAFE-024','UI-022','UI-024','UI-027','UI-111','VMS-INTEGRATIONS'].includes(a.id)){
    await select('#opsVlmPrivacyMode','cloud-allowed');
    await select('#opsVlmCloudOptIn','not-acknowledged');
    await snap('동의 전');
    await select('#opsVlmCloudOptIn','acknowledged');
    const check='#opsVlmExternalTransferWarningAck';
    await snap('동의 후 검토 전',check);
    if(await loc(check).isEnabled())await click(check);
    await snap('경고 확인',check);
    await select('#opsVlmPrivacyMode','local-only');
  }
  if(['UI-023','UI-025','UI-026','UI-028','UI-029','UI-030','UI-034','VMS-INTEGRATIONS'].includes(a.id)){
    const id='user-'+a.id.toLowerCase();
    await attempt('로컬 모델 선택',()=>click('[data-vlm-option-id^="local-"]:enabled'));
    await fill('#opsVlmProfileId',id);
    await fill('#opsVlmDisabledReason','evaluation-not-run');
    if(a.id==='UI-034')await attempt('평가 대상',()=>click('[data-vlm-evaluation-candidate-id]:enabled'));
    await snap('입력 보존',a.control);
    const enabled=loc('#opsVlmProfileEnabled');
    if(!await enabled.isChecked()&&await loc('#opsVlmProfileId').inputValue()===id&&await loc('#opsVlmSaveProfile').isEnabled()){
      await click('#opsVlmSaveProfile');
      const remove='[data-delete-vlm-profile="'+id+'"]';
      await see(remove);await reload();await see(remove);await snap('비활성 프로필 재조회',remove);
      await click(remove);await snap('삭제 확인',remove);
      if(await loc(remove).isVisible())await click(remove);
    }
  }
}
async function expiredInvitation(admin,guest,name,password){
  const form='#invite-create-form ';
  await admin.go('/ops/users');
  await admin.fill(form+'[name=username]',name);
  await admin.select(form+'[name=role]','operator');
  await admin.fill(form+'[name=ttlSeconds]','60');
  await admin.click(form+'[type=submit]');
  await admin.see('#invite-create-output');
  const token=/[?&]token=([^\s]+)/.exec(await admin.loc('#invite-create-output').innerText())?.[1];
  assert(token);
  guest.mark('만료 대기 시작',name,60);
  // 사용자에게 허용된 최소 유효기간을 실제로 경과시킨다.
  await new Promise(resolve=>setTimeout(resolve,61000));
  guest.mark('만료 후 열기',name);
  await guest.page.goto(guest.base+'/invite/setup?token='+token);
  await guest.fill('[name=password]',password);await guest.fill('[name=confirm]',password);
  await guest.click('[data-testid=auth-invite-setup-form] [type=submit]');await guest.snap('만료 토큰 제출');
  await login(guest.page,guest.base,name,password);
  await guest.go('/ops/dashboard');await guest.snap('만료 후 접근');
}
async function roleBoundary(admin,a,roleTab,name,pwd,view){
  const index=Number(a.id.slice(-3));
  if(index===24||index===16){
    for(const path of ['/ops/rules','/ops/sources','/ops/users']){
      await admin.go(path);await admin.snap('관리자 '+path);
    }
    if(index===16){
      await admin.click('form[action="/logout"] button');
      await admin.go('/ops/users');await admin.snap('로그아웃 후 사용자 관리');
    }
    return;
  }
  const role=index===26||index===30?'viewer':index===27?'integrator':'operator';
  const scope=index===29?['source:write','rule:write']:index===28?['읽기']:['역할 기본'];
  for(const [i,value] of scope.entries())await admin.attempt('권한 범위 '+value,async()=>{
    const id=name+i,form='#user-form [name=';
    await admin.go('/ops/users');await admin.click('#add-user-btn');
    await admin.fill(form+'username]',id);await admin.fill(form+'displayName]',id);
    await admin.select(form+'role]',role);
    if(role!=='operator')await admin.click('[data-assignment-view][value="'+view+'"]');
    if(index===28||index===29)await admin.fill('#user-scopes-input',index===28?'ops:read':'ops:read\n'+value);
    await admin.fill(form+'password]',pwd);await admin.fill(form+'confirmPassword]',pwd);
    if(await admin.loc(form+'mustChangePassword]').isChecked())await admin.click(form+'mustChangePassword]');
    await admin.click('#user-save-selected');await admin.see('[data-user-view="'+id+'"]');
    try{
      const tab=await roleTab('anonymous',role+' '+value);
      tab.mark('로그인',id);await login(tab.page,tab.base,id,pwd);
      if(index===28||index===29)await writing(tab,id,value);
      for(const route of ['/client/live','/ops/users','/ops/sources','/ops/rules','/lab']){
        await tab.go(route);
        const target={'/client/live':'#liveAllStop','/ops/sources':'#add-channel','/ops/rules':'#opsAddVaRuleBtn','/ops/users':'#add-user-btn'}[route];
        await tab.snap(value+' '+route,target);
        if(target&&await tab.loc(target).isVisible()&&await tab.loc(target).isEnabled()){
          await tab.click(target);await tab.snap('조작 가능 범위 '+route,target);
        }
      }
    }finally{await retire(admin,id);}
  });
}
// 같은 검색 결과를 그대로 둔 채 폭·언어 전환 직후와 글꼴·배치 안정 뒤를 각각 관측한다.
async function searchWidths(ctx,input){
  const {page,log,select,loc,see,click,fill,response,mark}=ctx;
  const language='header .language-select:visible';
  const original=page.viewportSize(),previous=await loc(language).inputValue(),theme=await loc('html').getAttribute('data-theme');
  log.searchWidths=[];
  const setTheme=async expected=>{
    if(await loc('html').getAttribute('data-theme')!==expected)await click('#themeToggleBtn:visible');
  };
  try{
    await query(ctx,input,'track-pages');
    for(const visual of [false,true])await ctx.attempt(visual?'장면 폭 대조':'목록 폭 대조',async()=>{
      if(visual){
        await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
        await fill('#opsVisualThreshold','-1');
        await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      }
      const panel=visual?'#opsVisualRows':'#opsSearchRows';
      const button=panel+' [data-hit-id]',row=button+'[aria-pressed="true"]',title=panel+' [data-search-detail] h3';
      await see(button);await click(button);await see(title);
      const hit=await loc(row).getAttribute('data-hit-id');
      const read=()=>page.evaluate(([row,title])=>{
        const box=selector=>{
          const el=document.querySelector(selector);
          if(!el)return null;
          const {x,y,width,height}=el.getBoundingClientRect();
          const points=[0.1,0.5,0.9].map(t=>el.contains(document.elementFromPoint(x+width*t,y+height/2)));
          return {x,y,width,height,points,text:el.innerText,hit:el.dataset.hitId,clipped:el.scrollWidth>el.clientWidth+1};
        };
        return {width:innerWidth,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,
          scroll:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,row:box(row),title:box(title)};
      },[row,title]);
      const capture=async(stage,width,lang,expected)=>{
        const before=await read(),at=now();
        const shot=log.save('png',await page.screenshot({timeout:3500}));
        log.searchWidths.push({stage,visual,hit,width,lang,expected,before,at,shot,after:await read(),end:now(),action:log.actions.length});
      };
      for(const [width,lang,color] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]){
        await ctx.attempt('폭 '+width,async()=>{
          mark('폭',panel,width);await page.setViewportSize({width,height:1000});
          await setTheme(color);await select(language,lang);
          await capture('전환',width,lang,color);
          await page.waitForFunction(([l,c])=>document.documentElement.lang.startsWith(l)&&
            document.documentElement.dataset.theme===c&&document.fonts.status==='loaded',[lang,color],{timeout:1800});
          // 실제 휠 이동 전에 같은 배치가 연속으로 관측되는지 저장한다.
          const pair=async stage=>{
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
            await capture(stage,width,lang,color);
          };
          await pair('안정');
          for(const [part,sel] of [['선택 행',row],['상세 제목',title]]){
            const bounds=await loc(sel).boundingBox();
            assert(bounds);
            const delta=Math.round(bounds.y+bounds.height/2-500);
            mark('휠',sel,delta);await page.mouse.move(3,500);await page.mouse.wheel(0,delta);
            await pair(part);
          }
        });
      }
    });
  }finally{
    await page.setViewportSize(original);await select(language,previous);await setTheme(theme);
  }
}

async function appearance(ctx,label){
  const {page,select,mark,snap,loc}=ctx;
  const original=page.viewportSize();
  const language='header .language-select:visible';
  await ctx.see(language);
  const previous=await loc(language).inputValue();
  const before=await loc('html').getAttribute('data-theme');
  try{
    for(const [width,lang] of [[390,'en'],[320,'ko'],[1366,'en']]){
      mark('폭',label,width);await page.setViewportSize({width,height:844});
      if(await loc('#themeToggleBtn:visible').isVisible())await ctx.click('#themeToggleBtn:visible');
      await select(language,lang);
      await page.waitForFunction(l=>document.documentElement.lang.startsWith(l),lang,{timeout:1800});
      await snap(label+' '+width+' '+lang,language);
    }
  }finally{
    await page.setViewportSize(original);await select(language,previous);
    if(before!==await loc('html').getAttribute('data-theme')&&await loc('#themeToggleBtn:visible').isVisible())await ctx.click('#themeToggleBtn:visible');
  }
}
async function drawLine(ctx,points=[[0.19,0.21],[0.82,0.73]]){
  const player='#opsVaRulePreviewVideo';
  const {page,click,snap,loc,mark,attempt}=ctx;
  await click('#opsVaRulePreviewStartBtn');
  try{
    await attempt('편집 영상 재생',()=>frames(ctx,player));
    // 다각형 초안이 이미 비어 있으면 두 번째 비우기는 비활성이다. 그린 점 수는 매번 표시에서 확인한다.
    const counter=loc('#opsVaRuleGeometryPointCountText');
    if(!await loc('#opsVaRuleGeometryClearBtn').isDisabled())await click('#opsVaRuleGeometryClearBtn');
    assert.match((await counter.innerText()).trim(),/^0\//);
    await loc('#opsVaRuleGeometryPreview').scrollIntoViewIfNeeded();
    const bounds=await loc(player).evaluate(v=>{
      const b=v.getBoundingClientRect(),scale=Math.min(b.width/v.videoWidth,b.height/v.videoHeight);
      const w=v.videoWidth*scale,h=v.videoHeight*scale;
      return [b.x+(b.width-w)/2,b.y+(b.height-h)/2,w,h];
    });
    assert(bounds.every(Number.isFinite)&&bounds[2]>0&&bounds[3]>0);
    for(const [index,[u,v]] of points.entries()){
      mark('영상 좌표',player,{u,v,bounds});
      await page.mouse.click(bounds[0]+u*bounds[2],bounds[1]+v*bounds[3]);
      assert.equal((await counter.innerText()).trim().split('/')[0],String(index+1));
      await snap(points.length>2?'영상 위 다각형':'영상 위 선분','#opsVaRuleGeometryPointCountText');
    }
  }finally{await click('#opsVaRulePreviewStopBtn');}
}
async function scenarioDraft(ctx){
  const {fill,select,click,snap,see,go,reload}=ctx;
  await go('/ops/rules');await fill('#opsScenarioBuilderClasses','person');
  await select('#opsScenarioBuilderPreset','default');
  for(const type of ['intrusion-dwell','re-entry','wrong-direction','intrusion-after-line-crossing','loitering','zone-occupancy']){
    await select('#opsScenarioBuilderType',type);await snap(type,'#opsScenarioBuilderDraft');
  }
  await select('#opsScenarioBuilderPreset','doorway');await click('#opsScenarioBuilderApply');
  const threshold='#opsEventRuleZoneThresholdInput',save='#opsRulesComposerSave',edit='#opsRulesComposerEdit';
  await see(threshold);await fill(threshold,'0');await snap('인원 하한 밖',save);
  await fill(threshold,'3');await fill('#opsEventRuleZoneDwellInput','3000');await fill('#opsEventRuleCooldownInput','8000');
  await click(save);await see(edit);await snap('저장 후 점유 조건',threshold);
  const id=await ctx.loc('#opsEventRuleIdInput').inputValue();
  await click(edit);await fill(threshold,'5');await click(save);await see(edit);
  await reload();await click('#opsAddEventRuleBtn');
  await click('[data-ops-rule-action="view-event-template"][data-ops-rule-id="'+id+'"]');
  await snap('점유 변경 재조회',threshold);
}
async function concurrentTiles(ctx,source){
  const {page,select,loc,click,snap,mark}=ctx;
  const grid='#liveGridSize';
  const options=await page.locator(grid+' option').evaluateAll(options=>options.filter(x=>!x.disabled).map(x=>x.value));
  await select(grid,options.find(v=>/^4|2x2/.test(v))||options.at(-1));
  if(!await loc('[data-tile="0"] video').isVisible())await ctx.key(source,'Enter');
  await click('[data-tile="1"]');
  const count=await page.locator(source).count();
  assert(count>1,'두 번째 배정 채널 없음');mark('두 번째 소스 선택',source,1);
  await page.locator(source).nth(1).press('Enter');
  await Promise.all([0,1].map(i=>frames(ctx,'[data-tile="'+i+'"] video')));
  await snap('동시 두 타일');
}
async function changeRequired(admin,roleTab,name,initial){
  const {go,click,fill,select,see,loc,log}=admin;
  const replacement=trialSecret();
  await go('/ops/users');
  await click('#add-user-btn');
  const f='#user-form [name=';
  await fill(f+'username]',name);await select(f+'role]','operator');
  await fill(f+'displayName]',name);
  await fill(f+'password]',initial);await fill(f+'confirmPassword]',initial);
  if(!await loc(f+'mustChangePassword]').isChecked())await click(f+'mustChangePassword]');
  await click('#user-save-selected');await see('[data-user-view="'+name+'"]');
  try{
    const first=await roleTab('anonymous','변경 전 세션'),next=await roleTab('anonymous','변경 의무');
    for(const tab of [first,next]){
      tab.mark('최초 로그인',name);
      await login(tab.page,tab.base,name,initial);
      await tab.see('[name=currentPassword]');
      await tab.snap('변경 의무');
    }
    for(const confirm of [replacement+'x',replacement]){
      await next.fill('[name=currentPassword]',initial);
      await next.fill('[name=password]',replacement);
      await next.fill('[name=confirm]',confirm);
      await next.click('[data-testid=auth-password-change-form] [type=submit]');
      await next.snap(confirm===replacement?'변경 후':'확인 불일치');
    }
    await first.go('/ops/users');await first.snap('기존 세션 변경 후 재접속');
    for(const [value,title] of [[initial,'이전 암호'],[replacement,'변경한 암호']]){
      const probe=await roleTab('anonymous',title);
      probe.mark('재로그인',title);
      const status=await login(probe.page,probe.base,name,value);
      log.reauth??=[];log.reauth.push({name,title,status,tab:tabIds.get(probe.page)});
      await probe.go('/ops/dashboard');await probe.snap(title+' 접근');
    }
  }finally{await retire(admin,name);}
}
async function retire(admin,name){
  await admin.go('/ops/users');
  const prefix='[data-user-action-username="'+name+'"]';
  const button=prefix+'[data-user-set-enabled=false]';
  await admin.see(button);await admin.click(button);await admin.click(button);
  await admin.see(prefix+'[data-user-set-enabled=true]');await admin.snap('실습 계정 중지');
}
async function acceptInvite(tab,issuer,output,name,pwd){
  await issuer.see(output);tab.log.accessPoint?.('초대 발급');
  const token=/[?&]token=([^\s]+)/.exec(await issuer.loc(output).innerText())?.[1];
  assert(token);
  const enter=async()=>{
    tab.mark('발급한 초대 열기',name);
    await tab.page.goto(tab.base+'/invite/setup?token='+token);
  };
  for(const confirm of [pwd+'y',pwd]){
    await enter();await tab.fill('[name=password]',pwd);await tab.fill('[name=confirm]',confirm);
    await tab.click('[data-testid=auth-invite-setup-form] [type=submit]');
    await tab.snap(confirm===pwd?'초대 사용':'초대 확인 불일치');
  }
  tab.log.accessPoint?.('초대 사용');
  await enter();
  const different=trialSecret();
  await tab.fill('[name=password]',different);await tab.fill('[name=confirm]',different);
  await tab.click('[data-testid=auth-invite-setup-form] [type=submit]');await tab.snap('이미 사용한 초대 재제출');
  tab.log.accessPoint?.('재제출');
  tab.mark('두 번째 설정값 거부 확인',name);await login(tab.page,tab.base,name,different);await tab.snap('두 번째 설정값 로그인');
  tab.mark('초대 사용자 로그인',name);
  const status=await login(tab.page,tab.base,name,pwd);
  tab.log.invited??=[];tab.log.invited.push({name,status,tab:tabIds.get(tab.page)});
  await tab.go('/client/live');await tab.see('#liveAllStop');await tab.snap('초대 후 채널 범위');
}
// 초대와 승인 요청은 다시 만들지 않는다. 새 격리 계정의 채널 범위만 변경하고 각 로그인 결과를 분리한다.
async function assignmentScope(admin,roleTab,view){
  const {click,fill,select,loc,see,snap}=admin;
  const name='auditscope'+crypto.randomBytes(4).toString('hex'),pwd=trialSecret(),form='#user-form [name=';
  const prefix='[data-user-action-username="'+name+'"]';
  const enabled=prefix+'[data-user-set-enabled=false]',disabled=prefix+'[data-user-set-enabled=true]';
  await click('#add-user-btn');
  await fill(form+'username]',name);await fill(form+'displayName]',name);
  await select(form+'role]','viewer');
  await click('[data-assignment-view][value="'+view+'"]');
  await click('#apply-view-scope-template');
  await fill(form+'password]',pwd);await fill(form+'confirmPassword]',pwd);
  if(await loc(form+'mustChangePassword]').isChecked())await click(form+'mustChangePassword]');
  try{
    await click('#user-save-selected');
    await see('[data-user-view="'+name+'"]');
    const before=await roleTab('anonymous','채널 배정 확인');
    before.mark('새 세션',name);await login(before.page,before.base,name,pwd);
    await before.go('/client/live');await before.see('[data-source-view="'+view+'"]');await before.snap('배정 확인');
    await scopes(admin,roleTab,name,pwd,view,true);
    const target=await roleTab('anonymous','중지 전 세션');
    target.mark('새 세션',name);await login(target.page,target.base,name,pwd);await target.go('/client/live');
    await target.see('[data-source-view="'+view+'"]');await target.snap('중지 전');
    await click(enabled);await click(enabled);await see(disabled);
    await target.go('/client/live');await target.snap('중지한 계정의 이전 세션');
    await click(disabled);await see(enabled);
    const fresh=await roleTab('anonymous','재활성 세션');
    fresh.mark('새 세션',name);await login(fresh.page,fresh.base,name,pwd);await fresh.go('/client/live');
    await fresh.see('[data-source-view="'+view+'"]');await fresh.snap('재활성 후 채널');
  }finally{
    // 첫 행 관찰이 실패해도 소유 계정의 중지를 시도한다. 정리 오류로 앞선 오류를 대체하지 않는다.
    await admin.attempt('배정 실습 계정 중지',async()=>{
      await admin.go('/ops/users');
      await see('[data-user-view="'+name+'"]');
      if(await loc(enabled).count()){
        await click(enabled);await click(enabled);
      }
      await see(disabled);await snap('실습 계정 중지');
    });
  }
}
async function scopes(admin,roleTab,name,pwd,view,assignmentOnly=false){
  const {see,click,select,reload,snap,loc}=admin;
  const row='[data-user-view="'+name+'"]',assignment='[data-assignment-view][value="'+view+'"]';
  for(const state of assignmentOnly?['회수','복구']:['회수','복구','연동']){
    await reload();await see(row);await click(row);await click('#user-edit-selected');
    if(state==='연동'){
      await select('#user-form [name=role]','integrator');
      await click('#apply-view-scope-template');await snap('연동 권한 템플릿');
    }else{
      if(await loc(assignment).isChecked()===(state==='회수'))await click(assignment);
      // 선택 해제만으로는 이전에 저장한 명시 권한이 바뀌지 않는다. 변경된 채널 범위를 입력란에 적용한다.
      assert.equal(await loc(assignment).isChecked(),state==='복구');
      await click('#apply-view-scope-template');
      await snap(state+' 채널 범위 적용','#user-scopes-input');
    }
    await click('#user-save-selected');
    await loc('#user-detail-panel').waitFor({state:'hidden'});
    await reload();await see(row);await snap(state+' 사용자 재조회',row);
    const user=await roleTab('anonymous',state+' 확인');
    user.mark('새 세션',name);
    await login(user.page,user.base,name,pwd);await user.go('/client/live');
    if(assignmentOnly){
      // 회수 시 빈 상태와 복구 시 채널 표시를 기다리되 반대 결과도 그대로 보존한다.
      await user.attempt(state+' 결과 표시',()=>user.see('#detail a[href="/client/request-access"]:visible, #detail [data-source-view]:visible'));
    }
    await user.snap(state+' 후 채널');
    if(!assignmentOnly){
      await user.go('/ops/users');await user.snap(state+' 사용자 권한 경계');
    }
  }
}
async function alerts(tab){
  const {click,fill,select,see,snap,loc,response}=tab;
  const id='ui-local-fixture',row='[data-alert-delivery-id="'+id+'"]';
  await see('#alertDeliverySave');
  for(const [k,v] of Object.entries({Id:id,Label:'테스트 알림',RetryMax:2,RetryBackoff:750,Endpoint:''}))
    await fill('#alertDelivery'+k,v);
  await select('#alertDeliveryKind','webhook');
  await click('#alertDeliverySave');await snap('알림 주소 누락');
  await fill('#alertDeliveryEndpoint','https://alerts.example.invalid/'+id);
  await click('#alertDeliverySave');await see(row);
  await fill('#alertDeliveryFilter',id+'-absent');await loc(row).waitFor({state:'hidden'});await snap('알림 필터 없음');
  await fill('#alertDeliveryFilter',id);await select('#alertDeliveryKindFilter','webhook');
  await select('#alertDeliveryEnabledFilter','enabled');await see(row);
  await response(()=>click('#alertDeliveryDryRun'),/\/dry-run$/,'POST');
  await snap('전송 모의','#alertDeliveryPayloadPreview');
  await response(()=>click('#alertDeliveryTest'),/\/test$/,'POST');
  await snap('모의 전송 기록',row);await click('#alertDeliveryRefresh');await see(row);await snap('알림 재조회',row);
}
async function account(ctx,a,roleTab,creds,bootstrap){
  const {loc,click,fill,select,snap,see,go,log,attempt,reload}=ctx;
  const name='audit'+(a.account||a.id).replaceAll('-','').toLowerCase();
  const pwd=trialSecret();
  if(a.route==='/setup'){
    log.bootstrap=bootstrap;
    await snap('이미 설정된 서버');await go('/login');return;
  }
  if(a.route==='/login'&&a.id!=='AUTH-036'){
    await fill('[name=username]','invalid-'+name);
    await click('[type=submit]');await snap('빈 암호');
    log.denial=await login(ctx.page,ctx.base,'invalid-'+name,pwd);
    await snap('거부');
    log.login=await login(ctx.page,ctx.base,creds.operator.username,creds.operator.password);
    await snap('로그인 후');
    return;
  }
  if(a.route==='/password/change'){
    await changeRequired(await roleTab('admin','변경 의무 계정 준비'),roleTab,name,pwd);
    return;
  }
  if(a.route==='/client/request-access'||['AUTH-036','AUTH-037','AUTH-038','AUTH-039'].includes(a.id)){
    const visitor=a.role==='anonymous'?ctx:await roleTab('anonymous','신청자');
    await visitor.go('/client/request-access');
    await visitor.click('#request-form [type=submit]');
    await visitor.snap('필수값 없음');
    for(const [k,v] of Object.entries({username:name,viewId:creds.view,reason:'시험 시청'}))await visitor.fill('#request-form [name='+k+']',v);
    await visitor.click('#request-form [type=submit]');await visitor.snap('요청');
    const admin=a.role==='admin'?ctx:await roleTab('admin','요청 검토');
    await admin.go('/ops/users');
    const button='tr:has-text("'+name+'") [data-request-'+(a.id==='AUTH-038'?'reject':'approve')+']';
    await admin.see(button);log.accessPoint?.('신청 대기');await admin.snap('승인 전 대기',button);
    if(['AUTH-036','AUTH-039','VMS-AUTH-3','VMS-REQUEST'].includes(a.id)){
      const probe=await roleTab('anonymous','승인 전 세션 검사');
      await login(probe.page,probe.base,name,pwd);await probe.go('/client/live');await probe.snap('대기 중 로그인과 채널');
      return;
    }
    if(a.id==='AUTH-038')await admin.click(button);
    await admin.response(()=>admin.click(button),a.id==='AUTH-038'?/\/reject$/:/\/approve$/,'POST');
    if(a.account==='usersapprove'){
      await acceptInvite(visitor,admin,'#request-invite-output',name,pwd);
      try{await scopes(admin,roleTab,name,pwd,creds.view);}finally{await retire(admin,name);}
    }else if(a.id==='AUTH-038'){
      await admin.snap('신청 거부');await login(visitor.page,visitor.base,name,pwd);
      await visitor.go('/client/live');await visitor.snap('거부 후 접근');
    }else{
      await admin.see('#request-invite-output');await admin.snap('승인 범위');
      await admin.reload();await admin.snap('승인 재조회');
    }
    return;
  }
  if(a.route==='/invite/setup'){
    const admin=await roleTab('admin','초대 발급');
    await admin.go('/ops/users');
    await admin.fill('#invite-create-form [name=username]',name);
    await admin.select('#invite-create-form [name=role]','viewer');
    await admin.fill('#invite-create-form [name=viewId]',creds.view);
    await admin.click('#invite-create-form [type=submit]');
    if(a.id==='AUTH-035')await attempt('만료 확인',async()=>{
      const issuer=await roleTab('admin','별도 만료 초대');
      await expiredInvitation(issuer,await roleTab('anonymous','만료 초대 수신'),name+'x',pwd);
    });
    await acceptInvite(ctx,admin,'#invite-create-output',name,pwd);
    await retire(admin,name);
    return;
  }
  if(/^AUTH-(016|02[4-9]|030)$/.test(a.id))return roleBoundary(ctx,a,roleTab,name,pwd,creds.view);
  if(!['AUTH-018','AUTH-019','AUTH-020','AUTH-021','AUTH-022','AUTH-030','VMS-USERS'].includes(a.id)){
    await click('[data-user-view="admin"]');await snap('관리자 상세');
    if(a.id==='AUTH-023'){
      await click('#user-edit-selected');
      await snap('마지막 관리자 보호','#user-form [name=enabled]');
      await select('#user-form [name=role]','operator');
      // 두 요청 각각의 실제 응답과 상태 표시를 분리해 보관한다.
      const observeDenial=async(action,pattern,method,label)=>{
        const result=await ctx.response(action,pattern,method);
        const body=await bodyOf(result).catch(()=>null);
        const message=body&&JSON.parse(body.toString('utf8')).error;
        if(message)await attempt(label+' 표시 시점',()=>ctx.page.getByText(message,{exact:true}).first().waitFor({state:'visible'}));
        await snap(label);
      };
      await observeDenial(()=>click('#user-save-selected'),/^\/ops\/api\/users\/admin$/,'PUT','마지막 관리자 역할 변경 거부');
      await reload();
      const button='[data-user-action-username="admin"][data-user-set-enabled=false]';
      await click(button);
      await observeDenial(()=>click(button),/^\/ops\/api\/users\/admin\/disable$/,'POST','마지막 관리자 비활성화 거부');
      return;
    }
    await click('#user-close');await click('#user-audit-refresh');return;
  }
  await click('#add-user-btn');
  const form='#user-form [name=',save='#user-save-selected';
  await click(save);await snap('필수 필드',save);
  await fill(form+'username]',name);
  await fill(form+'displayName]',name+' 검토');
  await select(form+'role]','operator');
  if(await loc(form+'mustChangePassword]').isChecked())await click(form+'mustChangePassword]');
  await fill(form+'password]',pwd);await fill(form+'confirmPassword]',pwd);
  await click(save);
  const detail='[data-user-view="'+name+'"]';
  await see(detail);await reload();await click(detail);await snap('생성 재조회');
  await click('#user-edit-selected');
  await fill(form+'displayName]',name+' 변경');
  if(a.id==='AUTH-019'){
    await select(form+'role]','integrator');await click('[data-assignment-view][value="'+creds.view+'"]');
    await click('#apply-view-scope-template');
  }
  await click(save);await loc('#user-detail-panel').waitFor({state:'hidden'});
  await reload();await see(detail);await snap('계정 수정 후',detail);
  if(a.id==='AUTH-022'){
    const prior=await roleTab('anonymous','초기화 전 사용자');
    await login(prior.page,prior.base,name,pwd);await prior.go('/ops/dashboard');await prior.snap('초기화 전');
    await click('[data-user-reset-password="'+name+'"]');
    await fill('#user-reset-password',pwd);await fill('#user-reset-password-confirm',pwd);
    await ctx.response(()=>click('#user-reset-password-button'),/\/reset-password$/,'POST');await snap('암호 재사용');
    const temporary=trialSecret();
    await fill('#user-reset-password',temporary);await fill('#user-reset-password-confirm',temporary);
    await ctx.response(()=>click('#user-reset-password-button'),/\/reset-password$/,'POST');await snap('암호 초기화');
    await prior.reload();await prior.snap('기존 세션 회수');
    const next=await roleTab('anonymous','초기화 후 사용자');
    await login(next.page,next.base,name,pwd);await next.snap('이전 암호 거부');
    await login(next.page,next.base,name,temporary);await next.snap('임시 암호 변경 의무');
    const fresh=trialSecret();
    await next.fill('[name=currentPassword]',temporary);await next.fill('[name=password]',fresh);await next.fill('[name=confirm]',fresh);
    await next.click('[data-testid=auth-password-change-form] [type=submit]');await next.snap('초기화 후 변경');
    await login(next.page,next.base,name,fresh);await next.go('/ops/dashboard');await next.snap('새 암호 로그인');
    return retire(ctx,name);
  }
  const disable='[data-user-action-username="'+name+'"][data-user-set-enabled=false]';
  await click(disable);await click(disable);
  const restore='[data-user-action-username="'+name+'"][data-user-set-enabled=true]';
  await see(restore);
  const visitor=await roleTab('anonymous','비활성 검증');
  log.disabled=await login(visitor.page,ctx.base,name,pwd);
  await visitor.snap('비활성 로그인');
  if(a.id==='AUTH-021'){
    await click(restore);await see(disable);
    await attempt('활성화 후 로그인',async()=>{log.enabled=await login(visitor.page,ctx.base,name,pwd);await visitor.snap('재활성');});
    await click(disable);await click(disable);await see(restore);
  }
}


// 기본 운영자의 거부와 해당 채널만 추가 허용한 시험 계정의 접근 회수를 분리한다.
async function restrictedEvent(roleTab){
  const admin=await roleTab('admin','이벤트 접근 회수 담당');
  const name='auditphoto9001',pwd=trialSecret(),form='#user-form [name=';
  await admin.go('/ops/users');await admin.click('#add-user-btn');
  await admin.fill(form+'username]',name);await admin.fill(form+'displayName]',name);
  await admin.select(form+'role]','operator');
  await admin.fill('#user-scopes-input','ops:read\nsource:read:9001');
  await admin.fill(form+'password]',pwd);await admin.fill(form+'confirmPassword]',pwd);
  if(await admin.loc(form+'mustChangePassword]').isChecked())await admin.click(form+'mustChangePassword]');
  await admin.click('#user-save-selected');await admin.see('[data-user-view="'+name+'"]');
  const tab=await roleTab('anonymous','채널 읽기 운영자');
  let ready=false;
  try{
    tab.mark('로그인',name);
    tab.log.photoOperator={tab:tabIds.get(tab.page),status:await login(tab.page,tab.base,name,pwd)};
    await tab.go('/ops/events');
    await tab.fill('#eventFilter','desk-both');await tab.click('[data-open-event="desk-both"]');
    await tab.response(()=>tab.click('#eventSnapshot'),/^\/ops\/api\/events\/media$/,'GET',{
      kind:'snapshot',eventId:'desk-both',channelId:'9001'
    });
    await tab.see('#eventPreview img');
    await tab.snap('채널 권한 회수 전','#eventPreview img');
    ready=true;
  }finally{
    await retire(admin,name);
  }
  if(ready){
    await tab.attempt('권한 회수 후 사진과 화면 반환',async()=>{
      await tab.page.locator('#eventPreview img').waitFor({state:'detached',timeout:6500});
      await tab.snap('권한 회수 뒤 미디어');
    });
    await tab.reload();await tab.snap('권한 회수 뒤 재접속');
  }
}
async function channelExtra(ctx,a,roleTab){
  const {click,select,snap,fill,go,attempt}=ctx;
  if(['SRC-031','SRC-065','SRC-067','SRC-068','UI-047','UI-108','UI-109'].includes(a.id)){
    await attempt('ONVIF 초안 선택',async()=>{
      await go('/ops/sources');await click('#add-channel');await select('#channel-form [name=kind]','onvif');
      const field='#onvifProbeDraftInput';
      await fill(field,'{}');await snap('비어 있는 탐색 자료','#onvifProbeDraftStatus');
      const fixture=fs.readFileSync('test/fixtures/onvif_probe_result_stub.json','utf8');
      assert.equal(digest(fixture),'a11e153de1152a6f9886f552b3c47cb13037edbcba71b3e0b3d5f45f93b2e68e');
      await fill(field,fixture);await select('#onvifProbeProfileSelect','field-sub-h264');
      await click('#onvifProbeDraftApply');await snap('Probe 초안 적용','#onvifProbeDraftStatus');
      await snap('공급자 준비','#onvifCredentialGateStatus');
      await click('#onvifProbeDraftClear');await snap('초안 초기화');
      await go('/ops/sources');
    });
  }
  if(['SRC-023','SRC-025','SRC-026','SRC-028','SRC-018','SRC-020','AUTH-040','UI-013','RULE-097'].includes(a.id)){
    for(const role of ['viewer','admin','operator'])await attempt('범위 '+role,async()=>{
      const tab=await roleTab(role,'화면별 권한 대조');
      for(const path of ['/client/live','/client/events','/ops/dashboard','/ops/sources','/ops/rules','/ops/users']){
        await tab.go(path);await tab.snap(role+' '+path);
      }
    });
  }
}
async function validationPanel(ctx,n){
  const {snap,click,select,loc,go,attempt,page}=ctx;
  await click('#opsRulesRefresh');await snap('저장 원본 검증','#opsRulesValidationList');
  for(const field of ['Profile','TemplateSeed','Channel']){
    await attempt('참조 검증 '+field,async()=>{
      await go('/ops/rules');await click('#opsAddVaRuleBtn');await click('#opsCreateVaRuleBtn');
      const target='#opsVaRule'+field+'Select';
      const choices=await page.locator(target+' option').evaluateAll(els=>els.map(x=>({label:x.textContent,value:x.value,disabled:x.disabled})));
      ctx.log.choices??=[];ctx.log.choices.push({n,target,choices});
      const candidates=choices.filter(x=>!x.disabled&&
        (n===93?!x.value:n===94||n===96?/비활성|disabled|inactive/i.test(x.label):x.value));
      if(!candidates.length)throw new Error('선택 가능한 검증 참조 없음 '+n+' '+field);
      for(const item of candidates.slice(0,2)){
        await select(target,item.value);await snap('참조 상태 '+field,'#opsRulesComposerSave');
      }
      if(n===100||n===101){
        const profile='#opsVaRuleProfileSelect',seed='#opsVaRuleTemplateSeedSelect';
        for(const id of [profile,seed]){
          const choices=await page.locator(id+' option').evaluateAll(els=>els.filter(e=>!e.disabled&&e.value).map(e=>e.value));
          if(choices.length)await select(id,n===101&&id===profile?choices.at(-1):choices[0]);
        }
        await ctx.fill('#opsVaRuleNameInput','입력 경계 '+n);
        await snap(n===100?'중복 우선순위 시도':'객체 불일치 시도','#opsRulesValidationList');
      }
      if(await loc('#opsRulesComposerSave').isEnabled()){
        await click('#opsRulesComposerSave');await snap('저장 응답 및 검증','#opsRulesValidationList');
      }
    });
  }
}
async function dashboardRefresh(ctx,a){
  const {page,click,snap,attempt}=ctx;
  const button=a.route==='/ops/home'?'#opsHomeRefresh':'#opsDashboardRefresh';
  await snap('페이지 기준값',a.control);
  for(let i=0;i<3;i++)await attempt('상태 갱신 '+i,async()=>{
    const started=now();
    await new Promise(resolve=>setTimeout(resolve,250));
    await click(button);await snap('갱신 '+(i+1),a.control);
    ctx.log.refresh??=[];ctx.log.refresh.push({started,finished:now(),button,url:redact(page.url())});
  });
}
// 서버 기동 전 소유한 녹화 실습 사건에 로컬 검토 후보 하나만 연결한다. 설정 저장과 모델 호출은 하지 않는다.
function prepareManualDraft(folder){
  const dir=path.dirname(folder);
  assert(path.basename(folder).startsWith('screen-media-')&&fs.lstatSync(folder).isDirectory());
  const events=path.join(dir,'events.jsonl');
  assert(fs.lstatSync(events).isFile());
  const records=fs.readFileSync(events,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line));
  const matches=records.filter(e=>e.eventId==='desk-both'&&e.sourceId==='9001'&&e.channelId==='9001');
  assert.equal(matches.length,1);
  const {eventId,sourceId}=matches[0];
  const row={schema:'media-server.vlm-observation.v1',observationId:eventId+'-observation',eventId,sourceId,
    inputType:'event-record',inputEvidenceRefs:{},provider:'local-fixture',model:'none',privacyMode:'local-only',
    promptProfile:'user-audit',createdAt:Date.now(),summary:'수동 검토용 라인 통과',eventExplanation:'실습용 초안',
    storageScope:'vlm-observation-store-only',falsePositiveHints:[],operatorReviewQuestions:[],latencyMs:0,
    ruleSuggestion:{kind:'line-crossing',candidateId:eventId+'-candidate',manualReviewRequired:true,autoApply:false,
      targetRoute:'/ops/rules',suggestedAction:'manual-save-in-ops-rules',rationale:'운영자 확인 필요',
      draftRule:{eventType:'line-crossing',classes:['person'],minConfidence:0.8,minDurationMs:1000,direction:'any'}}};
  const bytes=JSON.stringify(row)+'\n';
  fs.writeFileSync(path.join(dir,'events.vlm-observations.jsonl'),bytes,{flag:'wx',mode:0o600});
  return {row,digest:digest(bytes),events:digest(fs.readFileSync(events))};
}
async function visitManualDraft(ctx,a){
  const {page,click,snap,go,see,loc,select,response,log}=ctx;
  const {eventId}=log.draftInput.row;
  if(a.id==='RULE-104'){
    const selector='[data-approval-gated-rule-draft-event="'+eventId+'"] '+a.control;
    await see(selector);
    const link=loc(selector);
    await link.scrollIntoViewIfNeeded();
    await snap('승인 전 사건',selector);
    const target=new URL(await link.getAttribute('href'),ctx.base);
    assert(target.origin===ctx.base&&target.pathname==='/ops/rules'&&target.searchParams.get('draftEventId')===eventId);
    await click(selector);
    await page.waitForURL(target.href,{waitUntil:'domcontentloaded'});
    await see('.ops-approval-gated-rule-draft-card');
    await snap('승인 대기 초안','.ops-approval-gated-rule-draft-card');
    return;
  }
  const draft='[data-vlm-rule-draft-index="0"]';
  await see(draft);
  if(a.id==='UI-036'){
    const route=/^\/ops\/api\/vlm\/rule-suggestion-drafts$/;
    await response(()=>click('#opsVlmRuleDraftRefresh'),route,'GET',{limit:'10'});
    await response(()=>select('#opsVlmRuleDraftKindSelect','line-crossing'),route,'GET',{limit:'10',suggestionKind:'line-crossing'});
  }
  await see(draft);
  await loc(draft).scrollIntoViewIfNeeded();
  await snap('폼 적용 전',draft);
  assert.equal(await page.locator(a.control).count(),1);
  assert((await loc('[data-vlm-rule-draft-card="0"]').innerText()).includes(eventId));
  await click(draft);
  await loc('#opsRulesStatus').filter({hasText:eventId}).waitFor({state:'visible',timeout:4000});
  await snap('폼 적용 뒤','#opsRulesDetailPanel');
  log.draftForm=await page.locator('#opsRulesDetailPanel').evaluate(panel=>
    ['TypeSelect','ConfidenceInput','MinDurationInput','LineDirectionSelect'].map(s=>{
      const control=panel.querySelector('#opsEventRule'+s);
      return {field:s,value:control?.value,visible:!!control?.getClientRects().length};
    }));
}
async function visit(ctx,a,env,newTab,roleTab,creds,bootstrap){
  const {go,attempt,snap,loc,click,see,page,mark}=ctx;
  await go(ctx.log.observationOnly==='display-binding'&&a.id==='RULE-104'?'/ops/events':a.route);
  if(a.route==='/ops/recordings')await attempt('최초 조회',()=>loc('#opsRecordingChannelFilter option[value="9001"]').waitFor({state:'attached'}));
  if(await loc('#themeToggleBtn:visible').isVisible()&&await loc('html').getAttribute('data-theme')!==a.theme)await click('#themeToggleBtn:visible');
  await snap('진입',a.control);
  if(ctx.log.observationOnly==='display-binding'){
    if(a.route==='/client/live'){
      await see('#liveAllStop');
      await snap('재생 전');
      await ctx.key('[data-source-view]:visible','Enter');
      try{
        await frames(ctx,'[data-tile="0"] video');
        await snap('수신 중','[data-tile="0"] video');
      }finally{
        await click('#liveAllStop');
      }
      await snap('정지 이후');
      await ctx.reload();await see('#liveAllStop');await snap('같은 사용자 재진입');
    }else if(a.route==='/ops/vlm'){
      // 선택 자체의 효과만 관찰한다. 사용 설정을 바꾸고 되돌릴 때도 저장이나 모델 호출은 하지 않는다.
      await see('[data-vlm-option-id]');
      await see(a.control);
      await snap('지정 입력 전',a.control);
      await click(a.control);
      await snap('지정 입력 후',a.control);
      if(a.control==='#opsVlmProfileEnabled'){
        await click(a.control);
        await snap('활성 입력 복원',a.control);
      }
    }else if(a.batch==='user-rules'){
      await visitManualDraft(ctx,a);
    }else if(a.id==='AUTH-006'){
      const admin=await roleTab('admin','설정 후 사용자 목록');
      await admin.go('/ops/users');await admin.see('[data-testid="ops-users-page"]');
      await admin.snap('설정된 관리자');
    }
    return;
  }
  if(ctx.log.observationOnly==='access-window')return;
  if(ctx.log.observationOnly==='control-followup'&&a.id==='VMS-SEARCH')return searchWidths(ctx,env.input);
  if(ctx.log.observationOnly==='control-followup'&&a.id.startsWith('VMS-'))return;
  if(a.id==='SAFE-042'){
    await go('/ops/events');
    // 통합 등록이나 시험 전송 없이 폼의 비전송 미리보기와 그 뒤 자동 조회만 수집한다.
    const host='[data-vms-integrations="alerts"][data-state="ready"]';
    await see(host+' [role="status"]');
    await ctx.select('#alertDeliveryKind','webhook');
    for(const [name,value] of Object.entries({Id:'local-preview',Label:'미리보기',RetryMax:2,RetryBackoff:750,
      Endpoint:'https://alerts.example.invalid/local-preview'}))await ctx.fill('#alertDelivery'+name,value);
    await snap('모의 전 이력','#alertDeliveryDryRun');
    await ctx.response(()=>ctx.response(()=>click('#alertDeliveryDryRun'),/^\/ops\/api\/alerts\/deliveries\/dry-run$/,'POST'),
      /^\/ops\/api\/alerts\/deliveries$/);
    await see(host+' [role="status"]');
    await snap('모의 후 이력','#alertDeliveryPayloadPreview');
    return;
  }
  if(ctx.log.observationOnly==='assignment-scope'){
    await assignmentScope(ctx,roleTab,creds.view);
    return;
  }
  if(ctx.log.observationOnly==='release-target'){
    if(a.route!=='/ops/events')await go('/ops/events');
    await eventActions(ctx,true);
    const peer=await roleTab(a.role==='operator'?'admin':'operator','별도 발급 권한 확인');
    await peer.go('/ops/events');
    await eventActions(peer,true);
    return;
  }
  if(a.batch==='user-rules'&&a.conditions[1].requirement.startsWith('전송 금지:')){
    await attempt('명시된 조회 전용 경로',async()=>{
      const reader=await roleTab(a.role,'변경 전 조회 전용');
      await reader.go(a.route);
      await reader.see('#opsRulesRefresh');
      await reader.click('#opsRulesRefresh');
      await reader.snap('읽기 전용 새로고침',a.control);
      await reader.reload();await reader.see('#opsRulesRefresh');
      await reader.snap('읽기 전용 재진입',a.control);
    });
  }
  if(a.batch==='user-media'){
    if(a.id==='VMS-TIMELINE')await timeline(ctx,env.input);
    else if(a.route==='/ops/search')await recording(ctx,env,a,newTab);
    else{
      const kind={'SRC-002':'rtsp','SRC-003':'http','SRC-004':'whep','SRC-005':'webrtc'}[a.id];
      for(const clip of kind==='whep'?['sample_h264.mp4','sample_h264_video_only.mp4']:['sample_h264.mp4'])
        await attempt(kind+' '+clip,()=>source(ctx,env,kind,clip,roleTab));
    }
  }else if(a.batch==='user-people')await account(ctx,a,roleTab,creds,bootstrap);
  else if(a.route==='/ops/sources')await camera(ctx,a,roleTab);
  else if(a.route==='/client/live')await live(ctx,a);
  else if(a.route==='/ops/events')await incident(ctx,a,roleTab);
  else if(a.route==='/ops/rules')await rules(ctx,a);
  else if(a.route==='/ops/vlm')await vlm(ctx,a);
  else if(a.id==='UI-005'){
    await click('form[action="/logout"] button');
    await page.waitForURL(ctx.base+'/login*',{waitUntil:'domcontentloaded'});
    await snap('로그아웃 직후');
    await go(a.route);
    await snap('같은 탭 보호 주소 재진입');
  }
  else{
    if(a.route==='/ops'){
      const k=Number(a.id.slice(-3));
      const extra=a.id==='SAFE-016'?'/__v390-undefined-route__':a.id==='SAFE-017'?'/lab':
        [24,33].includes(k)?'/ops/vlm':[54,69].includes(k)?'/ops/sources':
        /timeline|incident|사건|승인|alert|event|외부 전송/i.test(a.conditions[0].requirement)?'/ops/events':'/ops/dashboard';
      await go(extra);
      if(a.id==='SAFE-024')return vlm(ctx,a);
    }
    await attempt('표시와 확장',()=>inspectTarget(ctx,a));
    const filter='select:visible:not(:disabled):not(.language-select)';
    const button='button:visible:is([id*="Refresh"],[id*="refresh"]):enabled';
    if(await loc(filter).isVisible()&&await page.locator(filter).first().locator('option').count()>1)
      await ctx.select(filter,{index:1});
    if(await loc(button).isVisible())await click(button);
    if(a.id==='SAFE-050'){
      await go('/ops/events');await eventActions(ctx);
      const admin=await roleTab('admin','관리자 공개용 묶음 확인');
      await admin.go('/ops/events');await eventActions(admin);
    }
    await snap('필터와 새로고침',a.control);
    mark('좁은 화면','320×760');
    await page.setViewportSize({width:320,height:760});
    await snap('너비 경계',a.control);
  }
}
// 관측 전용으로 표시 프레임 시각을 구독한다. 재생·이동·선택은 제품의 사용자 동작에 맡긴다.
async function observeVideo(page){
  await page.addInitScript(()=>{
    const observations=new WeakMap();
    window.__observedVideoFrames=observations;
    document.addEventListener('loadedmetadata',e=>{
      const video=e.target;
      if(!(video instanceof HTMLVideoElement)||!video.requestVideoFrameCallback)return;
      const sample=(_,m)=>{
        observations.set(video,{pts:m.mediaTime,count:m.presentedFrames});
        if(video.isConnected)video.requestVideoFrameCallback(sample);
      };
      video.requestVideoFrameCallback(sample);
    },true);
  });
}
export function userSession(root,mode){
  const {areas,key}=criteria(root,mode);
  const bootstrap={};
  // 보완 묶음에서는 앞선 입력 오류·수정·역할 관측을 다시 소비하지 않는다.
  const subset=read(path.join(root,'approval.json')).supplement;
  let draftInput;
  const setupShots=subset?.observation==='display-binding'&&mode==='user-people'
    ?Object.assign([],{dir:path.join(root,mode),key}):undefined;
  if(setupShots)assert(fs.lstatSync(setupShots.dir).isDirectory());
  const sourceFollowup=!!subset&&mode==='user-media'&&areas.every(a=>a.id.startsWith('SRC-'));
  const privacyFollowup=!!subset&&(mode==='user-dashboard'||mode==='user-access');
  return {
    setup:mode==='user-people'?args=>setupAdmin(bootstrap,args,setupShots):undefined,
    prepareFiles(folder){
      if(subset?.observation==='display-binding'&&mode==='user-rules')draftInput=prepareManualDraft(folder);
      if(mode==='user-people')for(const id of ['auditauth0280','auditauth0290','auditauth0291'])
        fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,id+'.mp4'),fs.constants.COPYFILE_EXCL);
      for(const a of areas.filter(a=>['CLIENT-002','MEDIA-017','VMS-LIVE'].includes(a.id)))
        for(const i of [0,1])fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,a.id+'-'+i+'.mp4'),fs.constants.COPYFILE_EXCL);
      for(const a of areas.filter(a=>channelWrites.has(a.id))){
        const dest=path.join(folder,a.id+'.mp4');
        fs.copyFileSync(path.join(folder,'sample_h264.mp4'),dest,fs.constants.COPYFILE_EXCL);
      }
    },
    async collect(env){
      const {browser,handle,identity,dir,restrictNetwork,primaryPid}=env;
      const {runtime}=handle,base=runtime.httpBase;
      const journal=path.join(dir,'progress.jsonl');
      fs.writeFileSync(journal,'',{flag:'wx',mode:0o600});
      const secrets=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
      const creds={view:runtime.auth.defaultViewId};
      for(const role of ['admin','operator','viewer'])creds[role]={username:runtime.auth.usernames[role],password:secrets[role]};
      const records=[],startNs=now(),shared=new Map();
      const invocation=identity.invocation;
      try{
        for(const a of areas){
          const work=[],pages=[],temporary=[];
          const log={id:a.id,invocation,criteria:key,start:now(),keys:a.conditions.map(c=>c.key),role:a.role,viewport:a.viewport,
            actions:[],requests:[],correlations:[],errors:[],pageErrors:[],dialogs:[],screens:[],videos:[],internal:[],downloads:[],
            inputs:[],upstream:[],restore:[],files:[],tabs:[],assets:[],visits:[]};
          if(a.batch==='user-people')log.accessPoint=stage=>accessFacts(log,runtime,stage);
          log.progress=(stage,what)=>fs.appendFileSync(journal,JSON.stringify({id:a.id,invocation,stage,at:now(),keys:log.keys,what})+'\n');
          log.progress('시작',{role:a.role,route:a.route});
          log.save=(suffix,data)=>{
            const ref=file(dir,a.id+'-'+log.files.length+'.'+suffix,data);
            log.files.push(ref);return ref;
          };
          async function roleTab(role,title){
            const transient=role==='anonymous'||a.batch==='user-people'||a.id==='UI-005'||a.id==='CLIENT-005';
            let holder=transient?null:shared.get(role);
            if(!holder){
              const context=await browser.newContext({locale:'ko-KR',viewport:a.viewport,serviceWorkers:'block',acceptDownloads:true});
              holder={context,blocked:await restrictNetwork(context,base),role,loginId:a.id};
              if(transient)temporary.push(holder);
              else shared.set(role,holder);
            }
            const page=await holder.context.newPage();
            pages.push(page);
            page.setDefaultTimeout(mode==='user-media'?5500:1750);
            page.setDefaultNavigationTimeout(7500);
            await page.setViewportSize(a.viewport);
            if(mode==='user-media')await observeVideo(page);
            const tab=log.tabs.length+1;
            const item={tab,role,title,loginId:holder.loginId};
            log.tabs.push(item);
            tracePage(page,tab,log,work,terms(a));
            const ctx=notebook(log,page,base);
            if(role!=='anonymous'&&!holder.login){
              ctx.mark('로그인',role);
              holder.login=await login(page,base,creds[role].username,creds[role].password);
              holder.landing=new URL(page.url()).pathname;
            }
            item.status=holder.login;item.landing=holder.landing;
            return ctx;
          }
          let fatal;
          const release=async(target,fn)=>{
            const event={target,at:now()};
            try{await fn();event.returned=true;}
            catch(e){event.returned=false;event.error=failure(e);fatal??=e;}
            log.restore.push(event);log.progress('반환',event);
          };
          try{
            if(a.route==='/ops/search'){
              const {ownedSearchOriginal}=await import('./search_detail_browser.mjs');
              const bytes=fs.readFileSync(ownedSearchOriginal(env.input).file);
              assert.equal(digest(bytes),env.input.sha256);
              log.original=log.save('original',bytes);
            }
            if(draftInput)log.draftInput=draftInput;
            internal(log,runtime,'시작');
            const ctx=await roleTab(a.role,'주 화면');
            const privacyOnly=privacyFollowup&&(a.route==='/ops/vlm'||a.id==='SAFE-024');
            // 이전 신청 창의 제한으로 막힌 동작만 별도의 사전 결속된 묶음에서 관찰한다.
            if(['release-target','assignment-scope','control-followup'].includes(subset?.observation))log.observationOnly=subset.observation;
            if(subset?.observation==='access-window'&&a.id.startsWith('VMS-'))log.observationOnly=subset.observation;
            if(subset?.observation==='display-binding'){
              log.observationOnly=subset.observation;
              if(setupShots){
                // 하나의 설정 관측을 공유하는 조건은 같은 요청과 원본 지문을 참조한다.
                if(!bootstrap.screens)bootstrap.screens=setupShots.map(({entry,bytes})=>({...entry,shot:log.save('jpg',bytes)}));
                log.bootstrap=bootstrap;
              }
            }else if(sourceFollowup||privacyOnly)log.observationOnly=sourceFollowup?'source-return':'cloud-guard';
            await ctx.attempt('주 조작',()=>visit(ctx,a,env,name=>roleTab(a.role,name),roleTab,creds,bootstrap));
            if(!log.observationOnly&&/^VMS-(TIMELINE|SEARCH|SEARCH-DETAIL|EVIDENCE|SHELL|SCENARIOS|RULES)$/.test(a.id))
              await ctx.attempt('폭과 언어',()=>appearance(ctx,a.id));
            if(['CLIENT-002','MEDIA-017','VMS-LIVE'].includes(a.id))await ctx.attempt('다중 타일',()=>twoViews(roleTab,a));
            if(!log.observationOnly)await ctx.attempt('역할 및 초안',()=>channelExtra(ctx,a,roleTab));
            if(['EVT-024','EVT-048','VMS-OPS-DASHBOARD'].includes(a.id))await ctx.attempt('상태 추세',()=>dashboardRefresh(ctx,a));
            await ctx.attempt('표시 종료',()=>ctx.snap('조작 이후',a.control));
            const revisited=log.observationOnly==='display-binding'&&a.route==='/client/live';
            if(!revisited&&!['/login','/invite/setup','/password/change','/setup'].includes(a.route)){
              await ctx.attempt('다시 열기',async()=>{
                await ctx.reload();await ctx.snap('새로고침',a.control);
              });
            }
            internal(log,runtime,'새로고침 후');
            if(!log.observationOnly||log.observationOnly==='access-window'||log.observationOnly==='control-followup'&&['VMS-SHELL','VMS-BUNDLE'].includes(a.id))await extraVisits(a,ctx,roleTab,creds,bootstrap,env);
          }catch(e){
            log.errors.push({step:'준비 또는 종료',message:failure(e)});
            if(e.cleanup)fatal=e;
          }finally{
            for(const [tab,page] of pages.entries()){
              if(log.tabs[tab])log.tabs[tab].closing=now();
              await release('탭 '+(tab+1),async()=>{await page.close();assert(page.isClosed());});
            }
            for(const h of temporary)await release('격리 '+h.role,()=>h.context.close());
            await Promise.all(work);
            log.blocked=[...temporary,...shared.values()].flatMap(h=>h.blocked);
            log.end=now();
            log.observations=a.conditions.map(c=>({key:c.key,definition:digest(JSON.stringify(c)),judge:c.judge,
              actionCount:log.actions.length,screenCount:log.screens.length,requestCount:log.requests.length,
              stages:log.internal.map(x=>x.stage),firstError:log.errors[0],reason:log.errors.length?log.errors.map(e=>e.step):!log.screens.length?['화면 원본 없음']:[],restoration:log.restore.length,
              status:log.screens.length?'판정 대기':'선행 근거 부족'}));
            const json=JSON.stringify(log);
            for(const s of Object.values(secrets))assert(!json.includes(s),'account secret in user trace');
            const r=file(dir,a.id+'.json',log);
            records.push({id:a.id,sha256:r.sha256});log.progress('부분 원본',r);
          }
          if(fatal)throw fatal;
        }
      }finally{
        const closed=await Promise.allSettled([...shared.values()].map(h=>h.context.close()));
        for(const result of closed)if(result.status==='rejected')throw result.reason;
      }
      const batch=file(dir,mode+'.json',{mode,invocation,records,criteria:key,progress:digest(fs.readFileSync(journal))});
      return {...identity,primaryPid,iteration:1,features:{[mode]:{startNs,finishNs:now(),rawSha256:batch.sha256}}};
    }
  };
}

// 수신 페이지가 소유한 연결을 읽기 전용으로 열람한다. 제품의 연결 생성자와 이벤트 처리는 바꾸지 않는다.
async function receiver(page,video){
  const ids=await video.evaluate(v=>v.srcObject?.getTracks().filter(t=>t.readyState==='live').map(t=>({id:t.id,kind:t.kind})));
  if(!ids?.length)return [];
  const session=await page.context().newCDPSession(page);
  try{
    const {result}=await session.send('Runtime.evaluate',{expression:'RTCPeerConnection.prototype'});
    const {objects}=await session.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
    const reply=await session.send('Runtime.callFunctionOn',{objectId:objects.objectId,returnByValue:true,awaitPromise:true,
      arguments:[{value:ids}],functionDeclaration:(async function(ids){
        const result=[];
        for(const peer of this){
          if(!(peer instanceof RTCPeerConnection)||peer.connectionState!=='connected')continue;
          const targets=peer.getTransceivers().filter(t=>t.mid!=null&&t.receiver.track?.readyState==='live'&&
            ids.some(x=>x.kind===t.receiver.track.kind&&x.id===t.receiver.track.id));
          if(!targets.length)continue;
          const stats=await peer.getStats();
          for(const r of stats.values())if(r.type==='inbound-rtp'){
            if(!targets.some(t=>t.mid===r.mid&&t.receiver.track.kind===r.kind&&t.receiver.track.id===r.trackIdentifier))continue;
            const codec=stats.get(r.codecId);
            result.push({id:r.id,ssrc:r.ssrc,kind:r.kind,track:r.trackIdentifier,mid:r.mid,state:peer.connectionState,
              codec:codec?.mimeType,pt:codec?.payloadType,bytes:r.bytesReceived,packets:r.packetsReceived,
              frames:r.framesDecoded,samples:r.totalSamplesReceived,energy:r.totalAudioEnergy,timestamp:r.timestamp});
          }
        }
        return result;
      }).toString()});
    assert(!reply.exceptionDetails);
    return reply.result.value;
  }finally{await session.detach();}
}
async function checkAsset(ctx,selector,i){
  const el=ctx.page.locator(selector).nth(i);
  const details=await el.evaluate(async image=>{
    await image.decode();
    const c=new OffscreenCanvas(image.naturalWidth,image.naturalHeight),d=c.getContext('2d');
    d.drawImage(image,0,0);
    const pix=d.getImageData(0,0,c.width,c.height).data,raw=new Uint8Array(c.width*c.height*3);
    for(let j=0,n=0;j<pix.length;j++)if(j%4!==3)raw[n++]=pix[j];
    const hash=await crypto.subtle.digest('SHA-256',raw);
    return {url:image.src,width:c.width,height:c.height,rgbSha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')};
  });
  ctx.log.assets.push(details);
}
async function eventActions(ctx,bundleOnly=false){
  const {attempt,click,fill,see,snap,loc,select,page,log}=ctx;
  const admin=log.tabs[tabIds.get(page)-1].role==='admin';
  if(!bundleOnly)await attempt('사건 필터',async()=>{
    await fill('#eventFilter','desk-both');
    await click('[data-open-event="desk-both"]');await snap('선택 사건');
  });
  // 사진, 클립과 녹화 원본은 표시 요소와 권한 조건이 다르다. 거부와 재생은 별도로 수집한다.
  for(const sel of bundleOnly?[]:['#eventSnapshot','#eventClip','button[data-recording-kind="original"]']){
    await attempt(sel,async()=>{
      if(sel.startsWith('button')&&!admin&&!await loc(sel).isVisible()){
        await snap('녹화 목록 권한 응답','#eventMessage');
        return;
      }
      if(!await loc(sel).isEnabled()){await snap('열 수 없는 자료',sel);return;}
      if(sel.startsWith('button'))await click(sel);
      else await ctx.response(()=>click(sel),/^\/ops\/api\/events\/media$/,'GET',{
        kind:sel==='#eventSnapshot'?'snapshot':'clip',eventId:'desk-both'
      });
      await see('#eventMessage:is([data-state=ready],[data-state=denied],[data-state=error])');
      await snap(sel,'#eventMessage');
      if(await loc('#eventMessage').getAttribute('data-state')!=='ready')return;
      if(sel==='#eventSnapshot'){
        const img=loc('#eventPreview img');
        await see('#eventPreview img');
        await snap('선택 사건 사진','#eventPreview img');
        log.imageFacts??=[];
        log.imageFacts.push(await img.evaluate(i=>({width:i.naturalWidth,height:i.naturalHeight,complete:i.complete})));
      }else{
        const video='#eventPreview video';
        await see(video);
        if(await loc(video).evaluate(v=>v.paused))await ctx.key(video,'Space');
        await frames(ctx,video);
        await snap('선택 사건 재생',video);
      }
    });
  }
  if(!bundleOnly)await attempt('사진 없는 자료',async()=>{
    await fill('#eventFilter','');
    if(await loc('#eventEvidenceFilter').inputValue()!=='')await select('#eventEvidenceFilter','');
    await click('[data-open-event="desk-missing"]');
    await snap('사건 교체','#eventSnapshot');
  });
  // 같은 이름의 버튼이 두 목록에 있다. 사건을 지정하고 각 목록의 사용자 조작을 따로 기록한다.
  for(const parent of ['#opsOperationalActionPackRows','#eventRecordRows'])await attempt('공개용 묶음 받기 '+parent,async()=>{
    // 다른 사건도 같은 사진을 가리킬 수 있으므로 파일 경로가 아닌 사건 키의 정확한 값을 선택한다.
    const button=parent+' button[data-release-safe-evidence-bundle][data-evidence-bundle*=\'"eventId":"desk-both"\']:visible';
    await see(button);
    const target=loc(button);
    assert.equal(await page.locator(button).count(),1);
    const facts=JSON.parse(await target.getAttribute('data-evidence-bundle'));
    assert.equal(facts.eventId,'desk-both');assert.equal(String(facts.releaseSafe),'1');
    await target.scrollIntoViewIfNeeded();
    await snap('발급 전 '+parent,button.slice(0,-8));
    const download=page.waitForEvent('download',{timeout:7500}).catch(()=>null);
    const issued=await ctx.response(()=>click(button),/^\/lab\/analysis\/events\/evidence\/bundle-token$/,'GET',{eventId:'desk-both',releaseSafe:'1'});
    if(issued.ok()){
      await snap('발급 응답 '+parent);
      if(!await download)throw Error('공개용 다운로드 전달 미관측');
    }
    await snap('발급 후 '+parent);
  });
}
async function reviewPanel(ctx,env){
  const {go,select,click,fill,see,snap,attempt}=ctx;
  await go('/ops/search');
  await select('#opsEvidenceChannel','9001');
  await select('#opsEvidenceKind','A');
  for(const which of ['missing','normal'])await attempt('A 기록 '+which,async()=>{
    await click('[data-package-id="'+env.reviewInput[which].id+'"]');
    await snap('저장 대상 '+which);
    if(which==='missing')return;
    await fill('#opsAReviewQuestion','보존된 표본의 변화');
    await click('#opsAReviewPrepare');
    await see('#opsAReviewConfirm');await snap('실행 전 명세');
    await click('#opsAReviewConfirm');await click('#opsAReviewExecute');
    await see('#opsAReviewResult',8000);await snap('로컬 검토 결과');
    await ctx.reload();await select('#opsEvidenceChannel','9001');await select('#opsEvidenceKind','A');
    await click('[data-package-id="'+env.reviewInput.normal.id+'"]');
    await snap('이력 재접속');
    await fill('#opsAReviewQuestion','사용자 이탈 시점 확인');
    await click('#opsAReviewPrepare');await click('#opsAReviewConfirm');await click('#opsAReviewExecute');
    await ctx.go('/ops/home');await ctx.go('/ops/events');await snap('검토 이탈 후 재접속');
  });
}
async function extraVisits(a,ctx,roleTab,creds,bootstrap,env){
  const {attempt,log}=ctx;
  const visits=[...a.visit];
  if(a.role!=='anonymous'&&!visits.some(v=>v.role==='viewer'&&v.route===a.route))
    visits.push({role:'viewer',route:a.route.startsWith('/client')?'/ops/sources':a.route,control:'거부'});
  const accessOnly=log.observationOnly==='access-window';
  for(const [i,v] of visits.entries()){
    if(log.observationOnly==='control-followup'&&(i>=a.visit.length||a.id==='VMS-SHELL'&&v.role!=='operator'))continue;
    if(accessOnly&&!(a.id==='VMS-AUTH'&&[1,3].includes(i)||a.id==='VMS-USERS'&&i===0))continue;
    const item={index:i,role:v.role,route:v.route,control:v.control};
    log.visits.push(item);
    await attempt('역할 '+i+' '+v.role+v.route,async()=>{
      assert(['viewer','operator','admin','anonymous'].includes(v.role)&&/^\/[a-z/-]+$/.test(v.route));
      const primary=v.role===a.role&&v.route===a.route&&i<a.visit.length;
      // 로그인 오류와 복구를 관찰할 탭은 먼저 로그인하면 폼을 볼 수 없다.
      const loginForm=a.id==='VMS-AUTH'&&v.route==='/login'&&v.role==='viewer';
      const tab=primary?ctx:await roleTab(loginForm?'anonymous':v.role,'역할 전환 '+i);
      item.start=log.actions.length;
      if(!primary)await tab.go(v.route);
      const {loc,click,key,see,go,fill,snap,page}=tab;
      if(v.control==='거부'||v.control.startsWith('GET ')){
        if(v.route.startsWith('/ops/'))await snap('권한 거부',a.control);
      }else if(a.id==='VMS-SHELL'){
        await page.setViewportSize({width:390,height:844});
        const toggle='button.vms-nav-toggle';
        if(await loc(toggle).isVisible()){
          await key(toggle,'Enter');
          await page.keyboard.press('Escape');tab.mark('키보드','Escape');
          item.focus=await page.evaluate(()=>document.activeElement.className);
          await key(toggle,'Enter');
        }
        await see(v.control);
        await key(v.control,'Enter');
        if(v.role==='operator'){
          await page.waitForURL(tab.base+'/ops/search',{waitUntil:'domcontentloaded'});
          await see('#opsSearchSubmit');
          await snap('검색 도착','#opsSearchSubmit');
          await go('/ops/events');
        }
        if(v.role==='admin')await click('.account-menu .account-shortcut');
      }else if(a.id==='VMS-BUNDLE'){
        const link=loc(v.control);
        await link.waitFor({state:'attached'});
        // 특정 요소에 강제로 초점을 주지 않고 실제 키 입력이 도달한 링크를 관찰한다.
        await page.keyboard.press('Tab');tab.mark('키보드','Tab');
        item.link=await link.evaluate(el=>({focused:el===document.activeElement,href:el.getAttribute('href'),
          clip:getComputedStyle(el).clipPath,text:el.innerText}));
        await snap('탭으로 이동',v.control);
        if(!item.link.focused)throw Error('Tab did not focus the entry link');
        await page.keyboard.press('Enter');tab.mark('키보드','Enter');
        item.focus=await page.evaluate(()=>document.activeElement.id);
      }else if(a.id==='VMS-AUTH'){
        if(i===0)item.bootstrap=bootstrap;
        if(i===1){
          assert(loginForm);
          await fill('[name=username]',creds.viewer.username);
          await fill('[name=password]','Wrong#'+crypto.randomUUID());
          const submit='form[action="/login"] button[type=submit], [data-testid="auth-login-form"] button[type=submit]';
          const rejected=await tab.response(()=>click(submit),/^\/login$/,'POST');
          item.rejected=rejected.status();await snap('인증 실패 후');
          if(item.rejected!==401)return;
          await fill('[name=username]',creds.viewer.username);
          await fill('[name=password]',creds.viewer.password);
          const from=log.requests.length;
          const [reply]=await Promise.all([page.waitForResponse(r=>r.url()===ctx.base+'/login'&&
            r.request().method()==='POST'&&r.request().frame()===page.mainFrame()&&!r.request().redirectedFrom()),
            click(submit)]);
          const posts=log.requests.slice(from).filter(q=>q.tab===tabIds.get(page)&&q.method==='POST'&&q.url===ctx.base+'/login');
          assert.deepEqual(posts.map(q=>q.n),[requestIds.get(reply.request())]);
          item.recovered=reply.status();
          if(item.recovered===302)await page.waitForURL(ctx.base+'/client/live');
        }
        if(i>=2&&i<=4)await account(tab,{...v,id:'VMS-AUTH-'+i},roleTab,creds,bootstrap);
        if(i===5)await click(v.control);
      }else if(a.id==='VMS-CLIENT-DASHBOARD'){
        if(v.route==='/client/request-access'){
          const guest=await roleTab('anonymous','접근 신청');
          await account(guest,{...v,id:'VMS-REQUEST',role:'anonymous'},roleTab,creds,bootstrap);
        }else await click(v.control);
      }else if(a.id==='VMS-OPS-DASHBOARD')await click(v.control);
      else if(a.id==='VMS-EVENTS'){
        await eventActions(tab);
        if(v.role==='operator')await restrictedEvent(roleTab);
      }
      else if(a.id==='VMS-LIVE'&&v.role==='admin'){
        for(let n=0;n<2;n++){
          await click('[data-vms-ops-live] button[data-monitor-view]',n);
          const tile=page.frameLocator('[data-vms-ops-live] iframe').locator('video').first();
          await tile.waitFor();
          item.monitor??=[];
          item.monitor.push(await tile.evaluate(v=>({width:v.videoWidth,frames:v.getVideoPlaybackQuality().totalVideoFrames})));
          await snap('모니터 '+n);
        }
        await click('[data-vms-ops-live] .vms-monitor-head button');
      }else if(a.id==='VMS-REVIEW'&&primary)await reviewPanel(tab,env);
      else if(a.id==='VMS-INTEGRATIONS'&&v.role==='operator')await alerts(tab);
      else if(a.id==='VMS-USERS'&&i===0){
        const steps=[['AUTH-038','usersdeny'],['AUTH-037','usersapprove']];
        if(!accessOnly)steps.push(['AUTH-034','usersdirect']);
        for(const [id,accountId] of steps)
          await tab.attempt(accountId,async()=>{
            const guest=id==='AUTH-034'?await roleTab('anonymous','직접 초대'):tab;
            await account(guest,{id,account:accountId,role:v.role,route:guest===tab?'/ops/users':'/invite/setup'},roleTab,creds,bootstrap);
          });
      }else if(a.id==='VMS-SCENARIOS'){
        await scenarioDraft(tab);
      }else if(a.id==='VMS-RULES'){
        for(const id of ['RULE-022','RULE-018','RULE-004'])await attempt(id,async()=>{
          await go('/ops/rules');await rules(tab,{...a,id});
        });
      }else item.primaryEvidence=primary;
      await snap(v.role+' '+v.route,a.control);
      item.end=log.actions.length;
    });
  }
}
