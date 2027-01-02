// 파일 용도: 허용 채널과 상세 응답의 교집합, 공개 요약, 빈 기록과 제공 불가의 차이를 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {eligibleViews,projectSummary} from '../../frontend/src/client-dashboard-data.ts';


test('viewer scope retains selector, response, navigation and structured form observations', async()=>{
  const {observeViewerScope,verifyViewerScope}=await import('./client_dashboard_browser.mjs');
  const owner={files:['source-private.mp4'],other:'Unassigned'};
  const menus=['/client/live','/client/dashboard'];
  const form={id:'sourceUrl',name:'',dataset:{},getAttribute:()=>'',value:'masked'};
  const sample=async ({menu=menus,input=form,key='',response={views:[]},text='Live'}={})=>{
    const document={
      body:{innerText:text,getAttribute:name=>name==='data-client-preview'?'false':null},
      querySelectorAll(selector){
        if(selector==='nav.image-nav-tabs a[href]')return menu.map(path=>({getAttribute:()=>path}));
        if(selector==='input,select,textarea')return [input];
        return selector===key?[{}]:[];
      }
    };
    const page={evaluate:(fn,selectors)=>JSON.parse(JSON.stringify(runInNewContext('('+fn+')(selectors)',{selectors,document})))};
    return verifyViewerScope(await observeViewerScope(page,response,owner));
  };
  await sample();
  for(const key of ['a[href^="/ops"]','a[href^="/lab"]','pre.raw-json','[data-debug-counter]',
    '[data-bbox-diagnostics]','[data-rule-editor]','[data-profile-editor]','iframe[src^="/lab"]','[data-vlm-model]']){
    await assert.rejects(sample({key}),/viewer editor/);
  }
  for(const field of ['sourceUrl','rawJson','bboxDiagnostics','password','prompt','rawProviderResponse']){
    await assert.rejects(sample({response:{views:[{[field]:'leak'}]}}),/form or response/);
  }
  for(const value of ['private','[masked]'])await assert.rejects(sample({input:{...form,value}}),/form or response/);
  await assert.rejects(sample({text:'Unassigned'}),/unassigned or private/);
  await assert.rejects(sample({menu:menus.concat('/ops/home')}),/unexpected client navigation/);
});

const view={viewId:'lobby',displayName:'Lobby',showDashboard:true,showEvents:true,showMetadataSummary:true};
const assigned=eligibleViews({views:[view]},'dashboard')[0];
const digest={viewerSafe:true,provided:true,digestItems:[{summaryText:'Door',severity:'info'}]};
const events={provided:true,recent:[{eventId:'entry',eventType:'presence',updateTime:6}],
  countsByType:[{eventType:'presence',count:1}],latestEventTime:6,eventDigest:digest,sourceStatusDigest:digest};
const data={ok:true,view,events,health:{status:'offline',metadataAgeMs:12},analysis:{trackCount:0,latestEventTime:99}};
const project=(raw,allowed=assigned,page='dashboard')=>projectSummary(raw,allowed,page);

test('only explicit per-page assignments are eligible',()=>{
  const views=[view,{...view,viewId:'archive',showDashboard:false},{viewId:'missing'},{...view,viewId:'',showEvents:true}];
  assert.deepEqual(eligibleViews({views},'dashboard').map(v=>v.viewId),['lobby']);
  assert.deepEqual(eligibleViews({views},'events').map(v=>v.viewId),['lobby','archive']);
  assert.deepEqual(eligibleViews({views:[]},'dashboard'),[]);
  for(const value of [null,{}, {views:{}},{ok:false,views}])assert.throws(()=>eligibleViews(value,'dashboard'));
});

test('identity, response status and both page grants must agree',()=>{
  for(const raw of [null,{...data,ok:false},{...data,health:{}},{...data,view:{...view,viewId:'other'}},
    {...data,view:{...view,showDashboard:false}}])assert.throws(()=>project(raw));
  assert.throws(()=>project(data,{...assigned,showDashboard:false}));
  assert.throws(()=>project({...data,view:{...view,showEvents:false}},assigned,'events'));
  assert.throws(()=>project(data,{...assigned,showEvents:false},'events'));
  assert.equal(project({...data,health:undefined},assigned,'events').events.recent[0].eventId,'entry');
});

test('zero tracks and empty history are real values, frame time cannot stand in for an event',()=>{
  const normal=project(data);
  assert.equal(normal.analysis.trackCount,0);assert.equal(normal.analysis.latestEventTime,6);
  assert.deepEqual(normal.events.countsByType,events.countsByType);
  assert.equal(normal.events.eventDigest.digestItems[0].summaryText,'Door');
  const empty=project({...data,events:{provided:true,recent:[],countsByType:[],latestEventTime:null}});
  assert.equal(empty.events.provided,true);assert.deepEqual(empty.events.recent,[]);
  assert.equal(empty.analysis.latestEventTime,null);
});

test('withheld or incomplete history cannot populate recent rows, counts, warnings or copy digests',()=>{
  for(const [raw,allowed] of [
    ...[{provided:false},{error:'unavailable'},{recent:[null]},{countsByType:null}].map(patch=>
      [{...data,events:{...events,warning:true,...patch}},assigned]),
    [data,{...assigned,showEvents:false}],[{...data,view:{...view,showEvents:false}},assigned],
  ]){
    const result=project(raw,allowed).events;
    assert.equal(result.provided,false);assert.equal(result.warningBadge,'unavailable');
    assert.deepEqual(result.recent,[]);assert.deepEqual(result.countsByType,[]);
    assert.equal(result.eventDigest,undefined);assert.equal(result.latestEventTime,null);
    assert.equal(result.sourceStatusDigest.digestItems[0].summaryText,'Door');
  }
});

test('display and copy keep public fields and drop unavailable metadata and unrelated material',()=>{
  const raw={...data,view:{...view,sourceUrl:'private-marker',sourceTags:['Lobby','rtsp://private-marker']},
    health:{...data.health,summary:'{"private-marker":true}'},
    events:{...events,recent:[{...events.recent[0],scenarioName:'/lab/private-marker',extra:'private-marker'}],
      eventDigest:{...digest,viewerSafe:false},incidentDigest:{...digest,rawEvidenceIncluded:true},
      resolutionDigest:{...digest,sourceLocatorIncluded:true},followUpDigest:{...digest,encodedClipPathIncluded:true}}};
  for(const [input,allowed] of [[raw,{...assigned,showMetadataSummary:false}],
    [{...raw,view:{...raw.view,showMetadataSummary:false}},assigned]]){
    const result=project(input,allowed);
    assert.equal(result.analysis.trackCount,undefined);assert.equal(result.health.metadataAgeMs,undefined);
    assert.deepEqual(result.view.sourceTags,['Lobby']);
    assert(!JSON.stringify(result).includes('private-marker'));
    for(const key of ['eventDigest','incidentDigest','resolutionDigest','followUpDigest'])assert.equal(result.events[key],undefined);
  }
});

test('client and operator navigation keep every direct denial, including anonymous search',async()=>{
  const {verifyShellAccess}=await import('./shell_browser.mjs');
  const ops=['/ops/home','/ops/live','/ops/recordings','/ops/search','/ops/dashboard','/ops/sources','/ops/rules'];
  const denied=(role,route)=>({role,route,status:403,location:null});
  const login=route=>({role:'anonymous',route,status:302,location:'/login'});
  const row=(role,route,visits,links,error)=>({id:'VMS-SHELL-'+role.toUpperCase(),role,route,result:'PASS',
    normal:{visits,links:links.map(path=>({path,label:path,current:path===route?'page':null})),
      access:{direct:{route:role==='admin'?'/ops/users':'/ops',status:role==='viewer'?403:200,location:null},embedded:[0,0]}},
    error:[login(route),...error],boundary:[320,390,760,1180,1600].map(width=>({width}))});
  const restricted=['/ops/recordings','/ops/search','/ops/events'];
  const rows=[
    row('admin','/ops/home',['/client/live','/ops/home'],[...ops,'/ops/users','/client/live'],[]),
    row('operator','/ops/recordings',restricted,[...ops,'/client/live'],[login('/ops/search'),denied('operator','/ops/users'),
      denied('integrator','/ops/recordings'),denied('integrator','/ops/search')]),
    row('viewer','/client/live',['/client/dashboard'],['/client/live','/client/dashboard'],restricted.map(p=>denied('viewer',p))),
  ];
  rows[1].normal.access.debug={route:'/ops/vlm',details:1,raw:1,outside:0,open:false};
  verifyShellAccess(rows);
  for(const r of rows)for(const response of [...r.error]){
    r.error.push({...response,status:200,location:null});
    assert.throws(()=>verifyShellAccess(rows),/route refusal/);
    r.error.pop();
  }
  rows[1].error.splice(1,1);
  assert.throws(()=>verifyShellAccess(rows),/route refusal/);
});

test('client request history must contain restoration, rejected submission, creation, preview failure and logout',async()=>{
  const {verifyDashboardRequests}=await import('./client_dashboard_browser.mjs');
  const list='/client/api/views',home='/client/dashboard',events='/client/events',live='/client/live';
  const first=list+'/9001/dashboard',second=list+'/9002/dashboard',history=list+'/9001/events',form='/client/api/access-requests';
  const samples=[{route:home,endpoint:first},{route:events,endpoint:history+'?limit=20'},{route:live,endpoint:history+'?limit=6'}];
  const log=[],view=(route,status=200)=>log.push({role:'viewer',route,status});
  const admin=(route,status=200)=>log.push({role:'admin',route,status});
  view(home);view(first);view(first,503);view(first);view(first);view(first);
  view(events);view(history);view(live);view(history);view(events);view(history);view(home);view(first);
  view('/client/request-access');view(form,400);view(form,201);
  admin(home);admin(second,503);admin(second);admin(home);admin(first);admin(list,401);
  const replay=rows=>verifyDashboardRequests(samples,rows.map(r=>JSON.stringify(r)).join('\n'));
  replay(log);
  for(const [i,item] of log.entries()){
    const copy=structuredClone(log);
    if(item.status===200)copy.splice(i,1);else copy[i].status=200;
    assert.throws(()=>replay(copy),/wrong dashboard error|missing viewer request order/);
  }
  assert.throws(()=>replay([...log,log.at(-2)]),/after logout/);
});

test('viewer clock permits only an equivalent Korean day period for the seeded instant',async()=>{
  const {viewerClock}=await import('./client_dashboard_browser.mjs');
  const time=Date.UTC(2026,11,24,9,45,41);
  for(const [at,token,wrong] of [[time,'PM','AM'],[time-43200000,'AM','PM']]){
    const stamp='2026. 12. 24. '+token+' 6:45:41';
    const format=(s,z='Asia/Seoul')=>viewerClock(at,'ko-KR',z,s);
    assert.equal(format(stamp),stamp);
    for(const altered of [stamp.replace(token,wrong),stamp.replace('24.','23.'),stamp.replace('41','42'),stamp+' UTC'])
      assert.notEqual(format(altered),altered);
    assert.notEqual(format(stamp,'UTC'),stamp);
  }
});

test('viewer notices reject duplicates, old internal prose, hidden controls and altered timestamps',async()=>{
  const {verifyViewerPresentation,verifyViewerWords}=await import('./client_dashboard_browser.mjs');
  const time=Date.UTC(2026,11,24,9,45,41),zone='Asia/Seoul',name='North camera';
  const owner={id:'9001',second:'9002',event:'client-summary-example',privateIds:['owned-source-id']};
  const variants=[
    ['ko','대기','안내','감지','기록됨','2026. 12. 24. 오후 6:45:41',
      ['이벤트 검토가 필요합니다.','이벤트가 기록되었습니다.']],
    ['en','Standby','Notices','Detection','Recorded','12/24/2026, 6:45:41 PM',
      ['An event needs review.','An event was recorded.']],
  ];
  for(const [language,condition,noticeTitle,event,status,stamp,notices] of variants){
    const dom={noticeCount:1,noticeVisible:true,noticeTitle,listCount:1,controls:0,notices,condition,
      eventCount:1,eventAttribute:'',iso:'2026-12-24T09:45:41.000Z',time:stamp,eventText:[event,name,status].join(' ')};
    const verify=input=>verifyViewerPresentation(input,{time,language,zone,name,dashboard:true});
    verify(dom);
    verifyViewerWords([condition,...notices,dom.eventText].join('\n'),owner);
    for(const change of [{noticeCount:2},{noticeVisible:false},{controls:1},{notices:[...notices,notices[0]]},
      {notices:[]},{condition:'Live'},{iso:'2026-12-24T09:45:42.000Z'},{time:stamp.replace(':41',':42')},
      {eventAttribute:'client-summary-example'},{eventText:[event,'Other camera',status].join(' ')}]){
      assert.throws(()=>verify({...dom,...change}));
    }
    for(const text of ['viewer-safe','클라이언트 범위','presence','updated resolution','Dashboard observation',
      'data-view-id="9001"','/client/events#view=9002','client-summary-example','owned-source-id']){
      assert.throws(()=>verifyViewerWords(text,owner),/internal viewer/);
    }
  }
});
