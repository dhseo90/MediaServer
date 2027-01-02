// 파일 용도: 격리 저장소에서 정상 등록·변조·실행 권한·현행 판정을 실제 소비자로 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {buildExactDomAttributeBindingEvidence} from './v390_ui_exact_oracle_runtime.mjs';
import {domSnapshotDigest} from './v390_ui_completion_oracle_lib.mjs';
import {numericRuleFields,ruleControls,generatedIdFields,registeredExactCase,requireRuleControl,checkControlObservation} from './feature_observations.mjs';
import {metadataWriteErrors,receiverBytes,receiverAnswer} from './managed_api_observations.mjs';
import {verifyInstallReasons,verificationGateCommand,campaignRun,overlayRounds,compareLinkedMeasurement,verifyScreenLinks,verifyPrimaryAction,uiOwnedConditions,sharedSourceChecks,attachMeasurementReferences,reviewedRunDelta,stabilizationCommands,verifyDirectSupport,executionRequirement,verifyCampaignDuration,expectationsForArea,reviewReceipts,compareProductExits,compareSupplement,compareArea,compareChecks,readMeasurement,readOfficialArea,historicalApprovalFiles,attestationsFile,definitionsFile,digest,inventoryFile,manifestFile,projectRoot,splitInventory} from './current_feature_registry.mjs';
import {resolveValidationScope,delegatedAuthority,scopeDigest} from './validation_scope_lib.mjs';

import {evaluateLongrun120Decision} from './v390_longrun_evidence_measurement_lib.mjs';
import {parseFeatureRows} from './feature_implementation_manifest_lib.mjs';
import {validateReview4AppliedManifest} from './feature_semantic_evidence_lib.mjs';

const policyFile='test/fixtures/ui_fulltest_case_manifest_policy_v4.json';
const productBase='227fcb0c7372d7012bc831da35d5c72f33d28a67';
const baselinePaths=Object.keys(JSON.parse(fs.readFileSync(path.join(projectRoot,'test/fixtures/feature_registration_base_blobs.json'))).blobs);
// 운영 등록이 생긴 뒤에도 합성 저장소에는 역사 원장과 현행 표 헤더만 전달한다.
function fixtureInventory(text) {
  const {historical}=splitInventory(text);
  const header=text.slice(historical.length).split('\n').slice(0,5).join('\n');
  return historical+header+'\n';
}
const seed=fixtureInventory(fs.readFileSync(path.join(projectRoot,inventoryFile),'utf8'));
const base=JSON.parse(fs.readFileSync(path.join(projectRoot,manifestFile)));
const canonical=JSON.parse(fs.readFileSync(path.join(projectRoot,policyFile))).cases.map(c=>c.testId);
const fixtureOwner='fixture-implementer',reviewer='fixture-reviewer';
// 합성 로그의 명령은 실제 문서 예제가 아니다. 런처와 인수를 로그 작성 시 결합한다.
const fixtureCommand=name=>['./server.sh',name].join(' ');
function searchSamples(key,tag,recordingSha256){
  const anchor=1800000000000,segment='seed',httpPort=10100,origin='http://127.0.0.1:'+httpPort;
  const route='/ops/api/recordings/search',media='/ops/api/recordings/media/'+segment;
  const scope={httpPort,segment,anchor,recordingSha256};
  const row=(suffix,normal,error,boundary)=>({id:key+'-'+suffix,role:suffix==='DENY'?'viewer':'admin',
    result:'PASS',oracleSha256:digest('offline'),normal,error,boundary});
  const ids=Array.from({length:11},(_,i)=>digest(tag+'/'+key+'/'+i).slice(0,32));
  const body=Buffer.from('{"error":"search-snapshot-expired"}');
  if(key==='VMS-SEARCH'){
    const expected=[69,66,63,57,54,51,48,45,42,39,36,33,27,24,21,18,15,12,9,6,3].map(i=>'search-frame-'+i);
    const hits=[3,1,0,2].map(t=>({id:'frame:4:seed:'+t*1e9,timeNs:String(BigInt(anchor+t*1000)*1000000n),
      kind:'representative-frame',score:1,channelId:'9001'}));
    const pages=[0,1,2].map(i=>({snapshot:ids[i===2?1:0],cursor:i===1?'more':null,nextCursor:i===1?null:'more',
      applied:'9001 track-pages '+ids[i===2?1:0]+' '+new Date(anchor).toISOString()+' '+new Date(anchor+60000).toISOString(),
      hits:i===1?expected.slice(20):expected.slice(0,20)}));
    const files=(endpoint,id)=>[[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]
      .flatMap(([width,language,theme])=>['Form','Rows','Settled','Selected','Detail'].map(label=>{
        const file='search-'+endpoint+'-'+width+'-'+label+'.png';
        const box={x:10,y:90,w:80,h:20,text:'9001',clear:true};
        return {file,language,theme,sha256:digest(file),contrast:[87,101],
          view:{id,video:origin+media,row:box,heading:{...box,y:160},scrollY:0,listScroll:0,ready:2}};
      }));
    const decoded=t=>({expected:t,seen:{time:t,decoded:[t],url:origin+media},sha256:recordingSha256});
    const error={cancelled:true,injectedStatus:503};
    return {scope,rows:[row('PAGES',{expected,decoded:decoded(0.1)},error,
      {pages,files:files('search','or:14:search-frame-3'),sameSnapshot:true,previous:true}),
      row('SCENE',{hits,decoded:decoded(3),index:'seed-index',used:'Instance seed-index',applied:'A moving ball'},
        {...error,invalidRange:true,refreshFailureRecovered:true},{count:4,files:files('visual-search',hits[0].id)})]};
  }
  const query='channelIds=9001&startTimeMs='+anchor+'&endTimeMs='+(anchor+60000)+'&track=track-ui&object=ball&limit=50&includeUnplaced=false';
  const play=(sample,id)=>({sample,before:{time:sample/30,mediaTimes:[sample/30],url:origin+media,frames:3,
    width:640,height:360,loaded:true,seeked:true,paused:true,controls:true},advanced:sample/30+1,range:'bytes 1-49/50',
    seekUrl:origin+route+'/seek?'+query+'&snapshotId='+id+'&hitId=or%3A15%3Asearch-frame-'+sample+'&originalOnly=1'});
  const first=play(30,ids[0]),second=play(60,ids[0]),returned={removed:true,paused:true,noSource:true};
  const missing={snapshotId:ids[0],hitId:'or:15:search-frame-30',query:new URL(first.seekUrl).search,
    derived:'/ops/api/recordings/media/clip',derivedStatus:200,derivedSha256:digest('clip'),derivedTimeBasis:'verified-derived-file-presentation',
    status:200,playable:false,seekAvailable:false,playbackUrl:'',reason:'media-unavailable',state:'unavailable',requested:[]};
  const boundary={snapshotId:ids[1],hitId:missing.hitId,issued:ids.slice(2,10),valid:play(30,ids[1])};
  const response={request:boundary.valid.seekUrl,method:'GET',status:410,elapsedMs:700};
  const recovery={href:'/login',label:'Sign in again',warning:'Your session has ended.',language:'en'};
  const expiry={...boundary,...response,state:'expired',error:'search-snapshot-expired',bodySha256:digest(body),
    message:'These results expired. Run the search again.',returned,nextSnapshotId:ids[10],plays:0,media:[]};
  const records={boundary,response,dom:{phase:'expired',message:expiry.message,selected:missing.hitId,videos:0},returned,
    body:{transport:'finished',state:'received',base64:body.toString('base64'),bodySha256:digest(body)},
    requery:{query,snapshotId:ids[10],hitId:missing.hitId,details:0},'replacement-requests':{seeks:[response.request],media:[]},
    'replacement-playback':{plays:0},logout:{status:302},'logout-seek':{status:401},'logout-dom':{...recovery,restricted:0,leaksSegment:false}};
  scope.expiryLog=Object.entries(records).map(([stage,data])=>JSON.stringify({stage,at:new Date(anchor).toISOString(),...data})+'\n').join('');
  const captures=[[1600,'ko','light'],[320,'ko','dark'],[390,'en','light'],[760,'ko','light'],[1180,'en','dark'],[1600,'en','dark']]
    .map(([width,language,theme])=>{
      const file=['search',width,language,theme].join('-')+'.png';
      const rect=(left,top)=>({left,top,right:left+50,bottom:top+20});
      return {width,language,theme,file,sha256:digest(file),bounds:{width,scroll:width,header:rect(0,0),
        panel:rect(100,70),heading:rect(100,70),close:rect(155,70),video:rect(100,115),selected:rect(0,30)}};
    });
  return {scope,rows:[row('PLAY',{first,second,sha256:recordingSha256},{missing,restored:play(30,ids[0]),expiry,logout:401,recovery},
    {captures,stale:{aborted:true,lateMediaRequests:0},switched:returned,closed:returned,filtered:returned,left:{paused:true,noSource:true}}),
    row('DENY',{role:'viewer',routeStatus:403},[route,route+'/seek',media].map(path=>({path,status:403})),{noPlayer:true,noSearchData:true})]};
}

const scenarios=new Map();
function scenario(id,run) {scenarios.set(id,run);}
function write(root,file,data) {
  const dest=path.join(root,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,typeof data==='string'?data:JSON.stringify(data));
}
function copy(root,file) {
  const dest=path.join(root,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(path.join(projectRoot,file),dest,fs.constants.COPYFILE_FICLONE);
}
function git(root,...args) {
  return execFileSync('git',['-c','maintenance.auto=false','-c','gc.auto=0',...args],{cwd:root,encoding:'utf8',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:'/dev/null',GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
    GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}}).trim();
}
function proposed(id,ui=false) {
  return {id,version:'v4.6.0',owner:fixtureOwner,implemented:true,sources:['product/owner'],consumers:['product/reader'],
    runners:['tests/runner'],fixtures:['tests/fixture'],oracles:['tests/oracle'],action:'execute example readback',
    expect:{normal:'observed selected output',error:'observed refusal',boundary:'observed empty value'},
    areas:[ui?'actual-ui':'stabilization'],levels:['L0','L1','L3'],impacts:[ui?'ui':'contract'],changedPaths:[],
    uiCases:ui?[{id:id+'-CASE',role:'viewer',route:'/example',control:'submit',action:'read',oracle:'tests/oracle'}]:[]};
}
function scope(def,kind='new') {
  return {id:def.id,version:def.version,kind,longrun120:def.areas.includes('120min'),scope:'approved fixture operation',excluded:'all other operations'};
}
function inventory(scopes) {
  return seed+scopes.map(s=>'| `'+s.id+'` | '+s.version+' | '+s.kind+' | '+(s.longrun120?'필수':'비대상')+' | '+s.scope+' | '+s.excluded+' |\n').join('');
}
function store(root,defs,scopes=defs.map(d=>scope(d)),decisions=[]) {
  write(root,inventoryFile,inventory(scopes));
  write(root,definitionsFile,{schema:'media-server.current-feature-registry.v1',features:defs});
  write(root,attestationsFile,{schema:'media-server.current-feature-attestations.v2',decisions});
}
function approve(root,feature,evidence={},mutate=()=>{},reviewBase) {
  const {definition,scope,files}=feature;
  git(root,'add','-u','--','.',':(exclude)'+attestationsFile);
  git(root,'add','product','tests',inventoryFile,definitionsFile);
  if(git(root,'diff','--cached','--name-only')) git(root,'commit','-qm','Synthetic review candidate');
  const candidate=git(root,'rev-parse','HEAD'), base=reviewBase || git(root,'rev-list','--first-parent','--reverse',productBase+'..HEAD').split('\n')[0];
  const delta=execFileSync('git',['diff','--raw','--no-abbrev','--no-renames','--no-ext-diff','--ignore-submodules=none','-z',base,candidate,'--'],{cwd:root});
  const target={base,candidate,tree:git(root,'rev-parse','HEAD^{tree}'),diffSha256:digest(delta)};
  const provenance={reviewer,implementationContext:'fixture-author-context',reviewContext:'fixture-review-context',delivery:'fixture-task-result'};
  const item={id:feature.id,implementer:definition.owner,decision:'approved',expected:definition.expect,findings:[],evidence,
    rationale:'Synthetic result for offline contract tests',observations:{normal:'accepted',error:'refused',boundary:'empty'},files:{...files},
    definitionSha256:digest(JSON.stringify({scope,definition}))};
  const review={schema:'media-server.independent-feature-review.v2',origin:'separate-read-only-context',...provenance,target,features:[item]};
  mutate(review,item);
  const raw=JSON.stringify(review);
  write(root,'test/fixtures/feature-reviews/'+digest(raw)+'.json',raw);
  return {id:feature.id,review:digest(raw),target,...provenance};
}
function passingBaseline(){
  return {schema:'media-server.ui-fulltest-evidence-policy-evaluation.v4',policyValidationResult:'PASS',
    sourceEvidenceSchema:'media-server.ui-automation-evidence.v4',uiFulltestPass:true,sourceSummarySha256:'a'.repeat(64),
    qualification:{qualifiedCaseIds:canonical,qualifiedCaseCount:424,evidenceEligibility:'eligible',uiFulltestPass:true},
    suiteClosure:{requestedExactCases:424,actualBrowserExecution:true,pass:424,fail:0,notRun:0,unsupported:0,unapprovedExclusions:0,manualIntervention:0}};
}
scenario('A',({registry,root})=>{
  const populated=inventory([scope(proposed('TEST-EXISTING'))]);
  assert.equal(fixtureInventory(populated),seed);
  assert.deepEqual(registry(root),[]);
  assert.equal(base.items.length,986);
  assert.deepEqual(validateReview4AppliedManifest({rows:parseFeatureRows(seed),manifest:base}),[]);
  assert.equal(digest(splitInventory(seed).historical),'4fcaf8e5e1a3fd5e62fd4c4975229fa225e814b8ae61adfc491c06cb36381c78');
});
for (const [name,ui] of [['B',false],['C',true]]) scenario(name,({root,registry})=>{
  const def=proposed('TEST-'+name,ui);
  store(root,[def]);const [pending]=registry(root);
  const att=approve(root,pending);store(root,[def],[pending.scope],[att]);
  const [f]=registry(root);assert(f.reviewed && f.coverageComplete);assert.equal(f.definition.uiCases.length,ui?1:0);
  assert.deepEqual(f.evidence,{});
});
function compactReceipt(root,att,edit=()=>{}) {
  const dir='test/fixtures/feature-reviews/';
  const report=JSON.parse(fs.readFileSync(path.join(root,dir+att.review+'.json')));
  report.schema='media-server.independent-feature-review.v3';
  report.common='Shared source change reviewed once';
  delete report.target.candidate;
  const item=report.features[0];
  report.files=item.files;
  delete item.files;
  delete item.expected;
  Object.assign(item,{impact:'record',additionalObservation:null});
  edit(report,item);
  const raw=JSON.stringify(report);
  write(root,dir+digest(raw)+'.json',raw);
  // 판독 거부를 시험할 불완전한 원문도 생성한다. 실제 발행 검사는 아래 별도 시나리오에서 호출한다.
  return {...att,review:digest(raw),target:{...report.target,candidate:att.target.candidate}};
}
// 새 범위가 다른 표 변경보다 먼저 독립 판정을 받은 경우만 과거 판정과 연결한다.
scenario('appended-scope-history',({root,registry})=>{
  const commit=(name,...files)=>{
    git(root,'add','--',...files);
    git(root,'commit','-qm',name);
    return git(root,'rev-parse','HEAD');
  };
  const from=commit('Existing product inputs','product','tests');
  const one=proposed('TEST-FIRST'),two=proposed('TEST-SECOND'),three=proposed('TEST-THIRD');
  store(root,[one]);
  const [pending]=registry(root);
  const receipt=compactReceipt(root,approve(root,pending,{},undefined,from));
  store(root,[one],[pending.scope],[receipt]);
  commit('Publish only the first decision',attestationsFile,'test/fixtures/feature-reviews/'+receipt.review+'.json');
  store(root,[one,two],[scope(one),scope(two)],[receipt]);
  const second=commit('Second registration',inventoryFile,definitionsFile);
  const approved=reviewedRunDelta(root,from,second,[]);
  assert.equal(approved.get(inventoryFile).transitions.length,2);
  store(root,[one,two,three],[scope(one),scope(two),scope(three)],[receipt]);
  const late=commit('No intervening decision',inventoryFile,definitionsFile);
  assert.throws(()=>reviewedRunDelta(root,from,late,[]),/missing independent inventory addition/);
  const altered={...scope(one),scope:'another purpose'};
  write(root,inventoryFile,inventory([altered,scope(two),scope(three)]));
  const changed=commit('Rewrite earlier row',inventoryFile);
  write(root,inventoryFile,inventory([altered,scope(two),scope(three),scope(proposed('TEST-OTHER'))]));
  const mismatch=commit('Extra row without definition',inventoryFile);
  assert.throws(()=>reviewedRunDelta(root,late,mismatch,[]),/not append-only/);
  write(root,inventoryFile,inventory([altered,scope(two),scope(three),scope(proposed('TEST-OTHER')),scope(proposed('TEST-END'))]));
  const last=commit('Unrelated scope cannot supply approval',inventoryFile);
  assert.throws(()=>reviewedRunDelta(root,changed,last,[]),/scope and definition additions differ/);
});

scenario('successive-reviews',({root,registry})=>{
  const file='scripts/internal/owned-test.mjs',def=proposed('TEST-DELTA');
  def.runners.push(file);
  def.changedPaths.push(file);
  write(root,file,'one');store(root,[def]);
  git(root,'add',file,definitionsFile,inventoryFile,'product','tests');
  git(root,'commit','-qm','Original tool');
  const from=git(root,'rev-parse','HEAD');
  function publish(text) {
    const predecessor=git(root,'rev-parse','HEAD');
    store(root,[def]);write(root,file,text);
    const [pending]=registry(root);
    const att=compactReceipt(root,approve(root,pending,{},undefined,predecessor),(report,item)=>{
      report.transitions=[{file,link:{predecessor,required:[def.id],reason:'observed tool change'}}];
      item.transitions={[file]:0};
    });
    store(root,[def],[pending.scope],[att]);
    git(root,'add',attestationsFile,'test/fixtures/feature-reviews/'+att.review+'.json');
    git(root,'commit','-qm','Publish fixture decision');
    return git(root,'rev-parse','HEAD');
  }
  const intermediate=publish('two');
  const to=publish('three'),owners=registry(root);
  assert.equal(reviewedRunDelta(root,from,intermediate,owners).get(file).after,git(root,'rev-parse',intermediate+':'+file));
  const change=reviewedRunDelta(root,from,to,owners).get(file);
  assert.equal(change.transitions.length,2);
  assert.equal(change.before,git(root,'rev-parse',from+':'+file));
  assert.equal(change.after,git(root,'rev-parse',to+':'+file));
  assert.throws(()=>reviewedRunDelta(root,from,to,[]),/unreviewed/);
  const restored=publish('two');
  assert.throws(()=>reviewedRunDelta(root,from,restored,registry(root)),/restoration/);
});

scenario('compact',({root,registry,batch})=>{
  const def=proposed('TEST-COMPACT');
  store(root,[def]);
  const [f]=registry(root);
  const att=approve(root,f);
  const bind=edit=>store(root,[def],[f.scope],[compactReceipt(root,att,edit)]);
  for (const edit of [r=>{r.files={};},r=>{r.target.tree=r.target.base;},
    (_,i)=>{i.additionalObservation='pending';},(_,i)=>{i.transitions={'product/owner':0};},
    (_,i)=>{i.definitionSha256='0'.repeat(64);}]) {
    bind(edit);
    assert.throws(()=>registry(root));
  }
  bind((_,i)=>{i.decision='held';});
  assert.equal(registry(root)[0].reviewDecision,'held');
  // 동일 Tree와 raw diff를 가진 후손도 동결한 부모가 다르면 결속할 수 없다.
  git(root,'commit','--allow-empty','-qm','Same tree with a different parent');
  const moved=compactReceipt(root,att);
  moved.target.candidate=git(root,'rev-parse','HEAD');
  store(root,[def],[f.scope],[moved]);
  assert.throws(()=>registry(root),/frozen single parent/);
  bind();
  assert.throws(()=>batch(root,()=>{
    registry(root)[0].reviewed=false;
    assert(registry(root)[0].reviewed);
    fs.chmodSync(path.join(root,'product/owner'),0o755);
  }),/input changed/);
  assert.throws(()=>registry(root),/mode differs/);
});
scenario('separate-execution-source',({root,registry,byArea})=>{
  const definition=proposed('TEST-SEPARATE',true);
  store(root,[definition]);
  const [feature]=registry(root);
  const source=compactReceipt(root,approve(root,feature));
  store(root,[definition],[feature.scope],[source]);
  git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
  git(root,'commit','-qm','Publish independent source before the reserved run');
  const publication=git(root,'rev-parse','HEAD');
  const artifact=(file,data)=>{
    const raw=JSON.stringify(data);
    write(root,'evidence/'+file,raw);
    return {file,sha256:digest(raw)};
  };
  const tree=git(root,'rev-parse','HEAD^{tree}'), sourceId={commit:publication,tree};
  const invocationId='a'.repeat(32), prefix='VMS-BUNDLE/'+invocationId+'/';
  const identity=artifact(prefix+'identity.json',{id:invocationId,suite:'feature-ui',pid:17,pgid:17,...sourceId});
  const exited={pid:17,pgid:17,groupAbsent:true,exitCode:0,residualAtFinish:0,errors:[],signals:[]};
  const outcome=artifact(prefix+'exit.json',exited);
  const binary=digest('binary'),sdk=digest('sdk');
  const candidateBuild=artifact(prefix+'build.json',{source:sourceId,native:{binary,sdk},directory:'/fixture/native'});
  const configurationArtifact=artifact(prefix+'config.json',{selection:'--sample',candidateBuildSha256:candidateBuild.sha256,ids:[definition.id]});
  const cases=definition.uiCases.map(c=>({...c,result:'PASS',oracleSha256:feature.files[c.oracle]}));
  const checks=Object.fromEntries(Object.entries(definition.expect).map(([kind,expected])=>[kind,
    {result:'PASS',expected,observed:'sample observation '+kind,oracle:definition.oracles[0],oracleSha256:feature.files[definition.oracles[0]]}]));
  const observations=artifact(prefix+'observations.json',{invocationId,featureId:definition.id,area:'actual-ui',fixture:false,
    mode:'actual-product',result:'PASS',checks,cases});
  const summary=artifact(prefix+'summary.json',{schema:'media-server.current-feature-ui-run.v1',featureId:definition.id,mode:'actual-product',
    fixture:false,invocationId,result:'PASS',cleanup:{status:'PASS'},sourceProvenance:{commitSha:publication},actualBrowserExecution:true,
    runner:definition.runners[0],runnerSha256:feature.files[definition.runners[0]],ownerOutcomeSha256:outcome.sha256,observationsSha256:observations.sha256});
  const receipt=artifact(definition.id+'/actual-ui.json',{id:definition.id,area:'actual-ui',schema:'media-server.current-feature-execution.v1',
    mode:'actual-product',fixture:false,result:'PASS',cleanup:'PASS',firstFailure:null,...sourceId,invocationId,files:feature.files,
    binary,sdk,platform:'fixture 1 arm64',configuration:configurationArtifact.sha256,configurationArtifact,candidateBuild,
    expect:definition.expect,outcomes:{normal:'PASS',error:'PASS',boundary:'PASS'},actualBrowserExecution:true,cases,identity,outcome,summary,observations});
  const command=['node','test/vms/bundle_browser.mjs','--sample','/fixture/native/media_server',publication,'/fixture/sample'];
  const owner=artifact('sample-owner.json',{pid:16,candidate:publication,command});
  const host=artifact('sample-host.json',{candidate:publication,ownerPid:16,births:{16:1,17:2},command,
    exit:0,reason:'success',ownerOutcomes:[exited],residual:[],sent:[],requestedSignals:[]});
  const env=artifact('reuse.json',{execution:sourceId,platform:'fixture',release:'1',arch:'arm64',sdk});
  const approval=artifact('approval.json',{candidate:publication,tree,browser:['sample'],focused:[0,1]});
  const plan=artifact('aux-plan.json',{...sourceId,approvalFile:'/fixture/approval.json',approvalSha256:approval.sha256,
    tools:{'reuse.json':env.sha256},order:['sample'],priorL2:0,maxL2:1,roleActionPlans:{'--sample':[{feature:definition.id,actions:cases.map(c=>c.id)}]}});
  const row={cumulative:1,kind:'verification',approval:approval.sha256,collection:'same-candidate-auxiliary',mode:'sample',
    state:'reserved-start',startedAt:new Date().toISOString(),feature:'VMS-ACCEPTANCE',source:sourceId,buildSource:sourceId,
    binarySha256:binary,sdk,plan:plan.sha256,output:'/fixture/sample',owner:'/fixture/sample-owner.json'};
  const originals=[identity,outcome,configurationArtifact,candidateBuild,receipt,summary,observations];
  const pins=Object.fromEntries(originals.map(ref=>['sample/'+ref.file,ref.sha256]));
  for(const ref of originals)write(root,'evidence/sample/'+ref.file,fs.readFileSync(path.join(root,'evidence',ref.file),'utf8'));
  pins[host.file]=host.sha256;pins[owner.file]=owner.sha256;
  const refs={approval,plan,host,reservation:artifact('sample-reservation.json',{row}),map:artifact('sample-map.json',pins)};
  const bind=(mutate=()=>{})=>{
    const candidate=git(root,'rev-parse','HEAD');
    const att=approve(root,feature,{'actual-ui':receipt.sha256},()=>{},git(root,'rev-parse','HEAD^'));
    const result=compactReceipt(root,att,(report,item)=>{
      report.executionCandidate=candidate;
      report.reviewedSourceTree=att.target.tree;
      report.sourcePublication=publication;
      item.priorSourceReviewSha256=source.review;
      item.executionInputs={'actual-ui':refs};
      mutate(report,item);
    });
    store(root,[definition],[feature.scope],[result]);
  };
  bind();
  const [result]=registry(root);
  assert.deepEqual(result.reviewTarget,source.target);
  assert.equal(result.executionTarget.candidate,publication);
  const reasons=()=>byArea(root,registry(root),{uiOnly:true,evidenceRoot:path.join(root,'evidence')}).uiReasons;
  assert.deepEqual(reasons(),[]);
  for(const mutation of [{cumulative:0},{output:'/other/sample'},{startedAt:'1970-01-01'},{sdk:digest('other sdk')}]){
    refs.reservation=artifact('sample-reservation.json',{row:{...row,...mutation}});
    bind();
    assert(reasons().length,'foreign reservation accepted');
  }
  refs.reservation=artifact('sample-reservation.json',{row});
  const savedIdentity=JSON.parse(fs.readFileSync(path.join(root,'evidence',identity.file)));
  const wrong=artifact(identity.file,{...savedIdentity,tree:digest('wrong tree').slice(0,40)});
  const originalReceipt=JSON.parse(fs.readFileSync(path.join(root,'evidence',receipt.file)));
  const previousReceiptPin=receipt.sha256;
  receipt.sha256=artifact(receipt.file,{...originalReceipt,identity:wrong}).sha256;
  bind();
  assert.match(reasons().join(),/invocation identity/);
  artifact(identity.file,savedIdentity);
  receipt.sha256=artifact(receipt.file,originalReceipt).sha256;
  assert.equal(receipt.sha256,previousReceiptPin);
  delete pins['sample/'+receipt.file];
  refs.map=artifact('sample-map.json',pins);
  bind();
  assert(reasons().length,'missing runner-issued receipt accepted');
  pins['sample/'+receipt.file]=receipt.sha256;refs.map=artifact('sample-map.json',pins);
  fs.unlinkSync(path.join(root,'evidence/sample',receipt.file));
  bind();
  assert(reasons().length,'missing execution original accepted');
  for(const edit of [
    report=>{report.executionCandidate=source.target.candidate;},
    report=>{report.sourcePublication=source.target.candidate;},
    (_,item)=>{item.priorSourceReviewSha256=digest('another review');},
    (_,item)=>{item.executionInputs={};},
    (_,item)=>{item.inherited={'actual-ui':{}};},
  ]){
    bind(edit);
    assert.throws(()=>registry(root));
  }
  store(root,[definition],[feature.scope],[source]);
  write(root,'tests/runner','temporary change');
  git(root,'add','tests/runner');git(root,'commit','-qm','Change runner');
  git(root,'restore','--source='+publication,'--','tests/runner');
  git(root,'add','tests/runner');git(root,'commit','-qm','Restore runner bytes');
  bind();
  assert.throws(()=>registry(root),/intervening input/);
});
scenario('batch',({root,registry})=>{
  const defs=[proposed('TEST-ONE'),proposed('TEST-TWO')];
  defs[1].expect.normal='second feature readback';
  store(root,defs);
  const features=registry(root);
  const receipts=features.map(f=>approve(root,f));
  const reports=receipts.map(r=>JSON.parse(fs.readFileSync(path.join(root,'test/fixtures/feature-reviews/'+r.review+'.json'))));
  const batch={...reports[0],features:reports.map(r=>r.features[0])};
  batch.features[1].decision='held';
  const raw=JSON.stringify(batch), hash=digest(raw);
  write(root,'test/fixtures/feature-reviews/'+hash+'.json',raw);
  const deliveries=receipts.map(r=>({...r,review:hash}));
  store(root,defs,features.map(f=>f.scope),deliveries);
  assert.deepEqual(registry(root).map(f=>f.reviewDecision),['approved','held']);
  deliveries[1].target={...deliveries[1].target,base:deliveries[1].target.candidate};
  store(root,defs,features.map(f=>f.scope),deliveries);
  assert.throws(()=>registry(root),/dispatch target differs/);
});
scenario('D',({root,registry,readiness})=>{
  const def=proposed('TEST-D');def.implemented=false;def.sources=['product/future'];
  store(root,[def]);assert(!registry(root)[0].coverageComplete);assert.match(readiness(root,registry(root)).join(),/unimplemented/);
  def.implemented=true;def.sources=['product/owner'];store(root,[def]);assert.match(readiness(root,registry(root)).join(),/review-pending/);
  const f=registry(root)[0];store(root,[def],[f.scope],[approve(root,f)]);assert.match(readiness(root,registry(root)).join(),/not-run/);
});
scenario('E',({root,registry})=>{
  const d=proposed('TEST-E'),old=proposed('UI-020');
  for (const [defs,scopes] of [[[d,d],[scope(d)]],[[old],[scope(old)]],[[d],[]],[[],[scope(d)]],[[d],[scope(d),scope(d)]]]){
    store(root,defs,scopes);assert.throws(()=>registry(root));
  }
});
scenario('F',({root,registry})=>{
  const rows=parseFeatureRows(seed);
  assert(validateReview4AppliedManifest({rows:rows.slice(1),manifest:base}).length);
  const damaged={...base,review4ApprovalEnvelope:{...base.review4ApprovalEnvelope,approvalsDigest:'0'.repeat(64)}};
  assert(validateReview4AppliedManifest({rows,manifest:damaged}).length);
  const originalDecision='test/fixtures/v460_lifecycle_source_review.json';
  fs.appendFileSync(path.join(root,originalDecision),' ');
  assert.throws(()=>registry(root),/historical approval artifact drift/);
  git(root,'restore','--source='+productBase,'--',originalDecision);
  write(root,inventoryFile,seed.replace('| UI-020 |','| UI-99999 |'));assert.throws(()=>registry(root),/historical inventory/);
});
scenario('G',({root,registry})=>{
  const shared='src/ingress/product_ui_css.cpp';
  const affected=['UI-020','UI-021'].map(id=>proposed(id,true));
  for (const d of affected) {
    d.sources.push(shared);d.changedPaths=[shared];
  }
  // 격리 복제본에서 공유 소비자 한 개의 바이트를 교체한다.
  fs.unlinkSync(path.join(root,shared));write(root,shared,'synthetic changed shared source');
  const scopes=affected.map(d=>scope(d,'change'));
  store(root,[]);assert.throws(()=>registry(root),/requires affected historical review UI-020/);
  store(root,[proposed('TEST-UNRELATED')]);assert.throws(()=>registry(root),/requires affected historical review UI-020/);
  store(root,[affected[0]],[scopes[0]]);assert.throws(()=>registry(root),/affected historical review UI-021/);
  store(root,affected,scopes);assert.deepEqual(registry(root).map(f=>[f.id,f.reviewed]),[['UI-020',false],['UI-021',false]]);
  affected[0].changedPaths=['product/owner'];store(root,affected,scopes);assert.throws(()=>registry(root),/historical change omitted/);
  assert.equal(base.items.filter(i=>!affected.some(d=>d.id===i.id)).length,984);
});
scenario('removed-runner',({root,registry,legacy})=>{
  const old='scripts/internal/verify_v390_reid_readiness_consistency.mjs', replacement='tests/reid-readback';
  const defs=['LAB-125','SAFE-210','OPS-177'].map(id=>proposed(id));
  fs.unlinkSync(path.join(root,old));
  write(root,replacement,'corresponding synthetic oracle');
  const scopes=defs.map(d=>scope(d,'change'));
  for (const d of defs) {
    d.runners=[replacement];
    d.changedPaths=[old,replacement];
    d.replacements=[{from:old,to:replacement}];
  }
  store(root,defs,scopes);
  const features=registry(root);
  assert(features.every(f=>f.files[old]===null && f.files[replacement]===digest('corresponding synthetic oracle')));
  assert.equal(legacy(root)(old,null),false);
  const reviews=features.map(f=>approve(root,f));
  store(root,defs,scopes,reviews);
  assert.equal(legacy(root)(old,null),true);
  assert.equal(legacy(root)(old,'0'.repeat(64)),false);
  const held=approve(root,features[1],{},(r,i)=>{i.decision='held';});
  store(root,defs,scopes,[reviews[0],held,reviews[2]]);
  assert.equal(legacy(root)(old,null),false);
  const unbound=approve(root,features[0],{},(r,i)=>{delete i.files[old];});
  store(root,defs,scopes,[unbound,...reviews.slice(1)]);
  assert.throws(()=>registry(root),/reviewed inputs changed/);
  store(root,defs,scopes,reviews);
  write(root,old,'restored after review');
  assert.throws(()=>registry(root),/invalid predecessor replacement/);
  git(root,'add',old);git(root,'commit','-qm','Fixture candidate retained predecessor');
  const staleCandidate=approve(root,features[0]);
  fs.unlinkSync(path.join(root,old));
  store(root,defs,scopes,[staleCandidate,...reviews.slice(1)]);
  assert.throws(()=>registry(root),/candidate retained replaced input/);
  store(root,defs,scopes,reviews);
  fs.unlinkSync(path.join(root,replacement));
  assert.throws(()=>registry(root),/invalid predecessor replacement/);
});
scenario('ledger-successive-inputs',({root,registry,legacy})=>{
  const file='src/recording/recording_read_service.cpp';
  const original=digest(fs.readFileSync(path.join(root,file)));
  const a=proposed('TEST-READER'), b=proposed('TEST-CONSUMER');
  for (const def of [a,b]) {def.sources.push(file);def.changedPaths=[file];}
  const reviewed=(hash,anchor={original,features:[]})=>legacy(root,()=>anchor)(file,hash);
  const publish=()=>{
    git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
    git(root,'commit','-qm','Preserve independent decisions');
  };
  const bind=(defs,predecessor,required,reason='Reviewed source and all consuming paths')=>{
    store(root,defs);
    const rows=registry(root);
    const decisions=rows.map(f=>approve(root,f,{},(_,item)=>{
      item.sharedInputs={[file]:{required,predecessor,reason}};
    }));
    store(root,defs,rows.map(f=>f.scope),decisions);
  };
  const first=git(root,'rev-parse','HEAD');
  write(root,file,'first');
  bind([a],first,[a.id]);
  assert(reviewed(digest('first')));
  publish();
  const second=git(root,'rev-parse','HEAD');
  write(root,file,'second');
  bind([a,b],first,[a.id]);
  assert(!reviewed(digest('second')));
  bind([a,b],second,[b.id]);
  assert(!reviewed(digest('second')));
  bind([a,b],second,[a.id],'');
  assert(!reviewed(digest('second')));
  bind([a,b],second,[a.id]);
  assert(reviewed(digest('second')));
  assert(!reviewed(digest('first')));
  publish();
  const third=git(root,'rev-parse','HEAD');
  write(root,file,'first');
  bind([a,b],third,[a.id]);
  const frozen={original,current:digest('first'),features:[a.id]};
  assert(!reviewed(digest('first'),frozen));
  bind([a,b],third,[a.id,b.id]);
  assert(reviewed(digest('first'),frozen));
  assert(reviewed(digest('first')));
  // 게시하지 않은 독립 결정을 다음 변경의 선행 승인으로 사용할 수 없다.
  const skipped=git(root,'rev-parse','HEAD');
  write(root,file,'fourth');
  assert.throws(()=>bind([a,b],skipped,[a.id,b.id]),/incomplete consumer transition before next change|reviewed inputs changed/);
  assert(!reviewed(digest('fourth')));
  // 사전 거부를 거치지 않은 과거 이력의 최종 판독 반례도 보존한다.
  git(root,'add',file);git(root,'commit','-qm','Skip publication in fixture');
  bind([a,b],skipped,[a.id,b.id]);
  assert.throws(()=>reviewed(digest('fourth')),/reviewed inputs changed/);
});
scenario('ledger-additional-consumers',({root,registry,legacy})=>{
  const file='src/recording/recording_read_service.cpp',original=digest(fs.readFileSync(path.join(root,file)));
  const head=()=>git(root,'rev-parse','HEAD'),predecessor=head();
  const a=proposed('TEST-FIRST'),b=proposed('TEST-SECOND'),both=[a,b];
  for(const d of both){d.sources.push(file);d.changedPaths=[file];}
  const name=pin=>'test/fixtures/feature-reviews/'+pin+'.json';
  const read=row=>fs.readFileSync(path.join(root,name(row.review)));

  function publish(defs,rows){
    store(root,defs,defs.map(d=>scope(d)),rows);
    git(root,'add',attestationsFile,...rows.map(r=>name(r.review)));
    git(root,'commit','-qm','Publish ledger fixture');
    return head();
  }
  function delivery(defs,base,link){
    store(root,defs);
    const source=approve(root,registry(root)[0],{},undefined,base);
    return compactReceipt(root,source,(report,item)=>{
      report.transitions=[{file,link}];item.transitions={[file]:0};
      for(const def of defs.slice(1))report.features.push({...item,id:def.id,
        definitionSha256:digest(JSON.stringify({scope:scope(def),definition:def}))});
    });
  }
  const issue=raw=>reviewReceipts(raw,head(),undefined,root);
  const direct={predecessor,required:[a.id],reason:'First owner reads the recording'};
  write(root,file,'initial observed contents');
  const first=delivery([a],predecessor,direct);
  const sourceCommit=publish([a],issue(read(first)));
  const extra=delivery(both,sourceCommit,{...direct,sourceCommit});
  assert.equal(issue(read(extra)).length,2);
  const unregistered=JSON.parse(read(extra));
  unregistered.features[1].id='TEST-OUTSIDE';
  assert.throws(()=>issue(JSON.stringify(unregistered)),/unknown review consumer/);
  const partial=JSON.parse(read(extra));partial.features.pop();
  store(root,both,both.map(d=>scope(d)),[{...extra,id:b.id}]);
  assert.throws(()=>issue(JSON.stringify(partial)),/incomplete consumer transition/);
  const missing=JSON.parse(read(extra));delete missing.features[1].transitions;
  assert.throws(()=>issue(JSON.stringify(missing)),/incomplete consumer transition/);
  for(const change of [
    (l,r)=>{r.features[1].transitions[file]=42;},
    l=>{l.required=[b.id];},l=>{l.predecessor=sourceCommit;},l=>{l.reason='';},
    l=>{l.sourceCommit=predecessor;},(l,r)=>{r.files[file]=digest('another file');},
    (l,r)=>{r.features[1].definitionSha256=digest('other consumer');},
    (l,r)=>{r.features[1].decision='held';},(l,r)=>{r.features[0].decision='rejected';},
  ]){
    const bad=JSON.parse(read(extra));change(bad.transitions[0].link,bad);
    assert.throws(()=>issue(JSON.stringify(bad)),/consumer transition|transition reference|transition reason|inputs changed|definition differs/);
  }
  // 과거 결함 원문을 격리 이력에 넣어 다음 변경의 승인 발행도 막히는지 확인한다.
  const raw=JSON.stringify(missing),review=digest(raw);
  write(root,name(review),raw);
  const end=publish(both,both.map(d=>({...extra,id:d.id,review})));
  store(root,both); // 새 검토 초안이므로 작업 트리에는 변경 전 승인행이 없다.
  write(root,file,'next change');
  assert.throws(()=>registry(root),/incomplete consumer transition before next change/);
  git(root,'add',file);
  assert.throws(()=>registry(root),/incomplete consumer transition before next change/);
  // 등록 단계까지 생략한 이력도 승인 발행 시 다시 거부한다.
  git(root,'add',attestationsFile);
  git(root,'commit','-qm','Unreviewed interval fixture');
  const next=delivery(both,end,{...direct,predecessor:end,required:both.map(d=>d.id)});
  assert.throws(()=>issue(read(next)),/incomplete consumer transition/);
  assert(!legacy(root,()=>({original,features:[]}))(file,digest('next change')));
});
scenario('ledger-reason-publication',({root,registry,legacy})=>{
  const file='src/recording/recording_read_service.cpp',original=digest(fs.readFileSync(path.join(root,file)));
  const defs=[proposed('TEST-OWNER'),proposed('TEST-SECOND')],predecessor=git(root,'rev-parse','HEAD'),required=defs.map(d=>d.id);
  for(const d of defs){d.sources.push(file);d.changedPaths.push(file);}
  write(root,file,'changed input');store(root,defs);
  const first=approve(root,registry(root)[0],{},()=>{},predecessor);
  const check=()=>legacy(root,()=>({original,features:[]}))(file,digest('changed input'));
  const publish=rows=>{
    store(root,defs,defs.map(d=>scope(d)),rows);
    git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
    git(root,'commit','-qm','Publish fixture review');
    return git(root,'rev-parse','HEAD');
  };
  const reason='Verified both the readback and the owner of the changed input';
  let historical;
  const assign=(report,item,link)=>{
    report.transitions=[{file,link}];item.transitions={[file]:0};
    const definition=defs[1];
    report.features.push({...item,id:definition.id,definitionSha256:digest(JSON.stringify({scope:scope(definition),definition}))});
  };
  assert.throws(()=>compactReceipt(root,first,(report,item)=>{
    assign(report,item,{predecessor,required});historical=JSON.stringify(report);
    write(root,'test/fixtures/feature-reviews/'+digest(historical)+'.json',historical);
    reviewReceipts(historical,first.target.candidate,undefined,root);
  }),/missing transition reason/);
  const sourceCommit=publish(required.map(id=>({...first,id,review:digest(historical)})));
  assert(!check());
  const correction=JSON.parse(historical);
  correction.delivery='independent-followup';
  correction.transitions[0].link.reason=reason;
  for(const change of [r=>r.features[0].evidence={stabilization:digest('other')},r=>r.target.tree='b'.repeat(40),
    r=>r.transitions[0].link.required=[],r=>r.reviewer='other',r=>r.delivery=first.delivery]){
    const wrong=structuredClone(correction);change(wrong);
    assert.throws(()=>reviewReceipts(JSON.stringify(wrong),first.target.candidate,historical));
  }
  const invented=JSON.parse(historical);invented.delivery='not-published';
  assert.throws(()=>reviewReceipts(JSON.stringify(correction),first.target.candidate,JSON.stringify(invented),root),/unpublished reason original/);
  const partial=JSON.stringify({...correction,delivery:'incomplete-followup'});
  write(root,'test/fixtures/feature-reviews/'+digest(partial)+'.json',partial);
  const partialCommit=publish(reviewReceipts(partial,first.target.candidate,historical,root).slice(0,1));
  const raw=JSON.stringify(correction),reasonReview=digest(raw);
  write(root,'test/fixtures/feature-reviews/'+reasonReview+'.json',raw);
  const reasonCommit=publish(reviewReceipts(raw,first.target.candidate,historical,root));
  write(root,'tests/runner','later reviewed runner');
  store(root,defs);
  const later=approve(root,registry(root)[0],{},()=>{},reasonCommit);
  const bind=extra=>{
    const row=compactReceipt(root,later,(report,item)=>assign(report,item,{predecessor,required,sourceCommit,reason,...extra}));
    store(root,defs,defs.map(d=>scope(d)),required.map(id=>({...row,id})));
  };
  bind({});assert(!check());
  bind({reasonReview:digest(partial),reasonCommit:partialCommit});assert(!check());
  bind({reasonReview,reasonCommit:sourceCommit});assert(!check());
  bind({reasonReview:digest(historical),reasonCommit});assert(!check());
  bind({reasonReview,reasonCommit});assert(check());
});
scenario('ledger-restoration-and-inheritance',({root,registry,legacy,history,validateLedger})=>{
  const file='src/recording/recording_read_service.cpp', absolute=path.join(root,file);
  const bytes=fs.readFileSync(absolute), original=digest(bytes), d=proposed('TEST-RETURN');
  d.sources.push(file); d.changedPaths=[file];
  const reviewed=hash=>legacy(root,()=>({original,features:[]}))(file,hash);
  const first=git(root,'rev-parse','HEAD');
  assert(history(root).unchanged(file,original,'100644'));
  validateLedger(root);
  fs.chmodSync(absolute,0o755);
  assert.throws(()=>validateLedger(root));
  fs.chmodSync(absolute,0o644);
  const bind=(parent,base,sourceCommit)=>{
    store(root,[d]);
    const [f]=registry(root);
    const receipt=approve(root,f,{},(_,item)=>{
      item.sharedInputs={[file]:{required:[d.id],reason:'Review this exact change',predecessor:parent,sourceCommit}};
    },base);
    store(root,[d],[f.scope],[receipt]);
  };
  write(root,file,'intermediate');
  bind(first);
  assert(reviewed(digest('intermediate')));
  git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
  git(root,'commit','-qm','Publish direct decision');
  const approved=git(root,'rev-parse','HEAD');
  write(root,'tests/runner','later consumer');
  bind(first,approved);
  assert.throws(()=>reviewed(digest('intermediate')),/merge-base/);
  bind(first,approved,approved);
  assert(reviewed(digest('intermediate')));
  git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
  git(root,'commit','-qm','Publish inherited decision');
  const parent=git(root,'rev-parse','HEAD');
  fs.writeFileSync(absolute,bytes);
  bind(parent);
  assert(!history(root).unchanged(file,original,'100644'));
  assert(reviewed(original));
  store(root,[d]);
  assert(!reviewed(original));
  assert.throws(()=>validateLedger(root));
});
scenario('batch-head',({root,history})=>{
  const bound = history(root);
  bound.assertHead();
  git(root,'commit','--allow-empty','-m','same files, different revision');
  assert.throws(() => bound.assertHead(),/ledger history changed/);
  history(root).assertHead();
});

scenario('ledger-only-source',({root,registry,legacy,history})=>{
  const file='src/recording/recording_read_service.cpp', destination='src/recording/current_reader.cpp';
  const d=proposed('TEST-READER'), other=proposed('TEST-READER-CONSUMER');
  for (const def of [d,other]) {
    def.sources.push(destination);
    def.changedPaths=[file,destination];
    def.replacements=[{from:file,to:destination}];
  }
  const expected=path=>path===file ? [d.id,other.id] : [];
  fs.unlinkSync(path.join(root,file));
  write(root,destination,'synthetic reader input');
  git(root,'add',destination);
  store(root,[d]);
  const [first]=registry(root);
  store(root,[d],[first.scope],[approve(root,first)]);
  assert.equal(legacy(root,expected)(file,null),false);
  store(root,[d,other]);
  const features=registry(root), scopes=features.map(f=>f.scope), reviews=features.map(f=>approve(root,f));
  store(root,[d,other],scopes,reviews);
  assert.equal(legacy(root)(file,null),false);
  // 한 묶음의 전이 판독을 재사용해도 원본·삭제·실행 모드와 HEAD는 계속 대조한다.
  const review = legacy(root,expected);
  assert.equal(review(file,null),true);
  review.assertCurrent();
  const target = path.join(root,destination);
  const originalBytes = fs.readFileSync(target), mode = fs.statSync(target).mode;
  fs.chmodSync(target,mode ^ 0o100);
  assert.throws(() => review.assertCurrent(),/registered input changed/);
  fs.chmodSync(target,mode);
  write(root,file,"restored");
  assert.throws(() => review.assertCurrent(),/registered input changed/);
  fs.unlinkSync(path.join(root,file));
  for (const input of [destination,definitionsFile,attestationsFile,inventoryFile]) {
    const name = path.join(root,input), raw = fs.readFileSync(name);
    const changed = Buffer.from(raw);
    changed[0] ^= 1;
    fs.writeFileSync(name,changed);
    assert.throws(() => review.assertCurrent(),/registered input changed/);
    fs.writeFileSync(name,raw);
  }
  fs.unlinkSync(target);
  fs.symlinkSync(path.join(root,inventoryFile),target);
  assert.throws(() => review.assertCurrent(),/foreign registered file/);
  fs.unlinkSync(target);
  fs.writeFileSync(target,originalBytes,{mode});
  review.assertCurrent();

  assert.equal(legacy(root,expected)(file,'0'.repeat(64)),false);
  // 후속 소비자는 기존 독립 판정에 추가 근거가 있어야 한다. 필수 소유자를 대체하지 않는다.
  const original=()=>[d.id];
  assert.equal(legacy(root,original)(file,null),false);
  const extend=(required,reason='The reader now uses the replacement as a second consumer.')=>
    approve(root,features[1],{},(_,item)=>{item.sharedInputs={[file]:{required,reason}};});
  for (const invalid of [extend([other.id]),extend([]),extend([d.id,d.id]),extend([d.id],' ')]) {
    store(root,[d,other],scopes,[reviews[0],invalid]);
    assert.equal(legacy(root,original)(file,null),false);
  }
  const extra=extend([d.id]);
  store(root,[d,other],scopes,[extra]);
  assert.equal(legacy(root,original)(file,null),false);
  store(root,[d,other],scopes,[reviews[0],extra]);
  assert.equal(legacy(root,original)(file,null),true);
  assert.equal(legacy(root,original)(file,'0'.repeat(64)),false);
  const pinned=legacy(root,original);
  assert.equal(pinned(file,null),true);
  pinned.assertCurrent();
  git(root,'commit','--allow-empty','-m','same working inputs, different history');
  assert.throws(()=>pinned.assertCurrent(),/ledger history changed/);
  assert.equal(legacy(root)(file,null),false);
  write(root,file,'restored predecessor');
  assert.throws(()=>registry(root),/invalid predecessor replacement/);
});
scenario('unregistered-final-ledger',({root,eligibility})=>{
  const file=path.join(root,'include/ingress/http_auth.h');
  const evaluate=()=>eligibility({registryRoot:root,executionPassed:true,executionMode:'actual-ui-only',
    canonicalCaseIds:canonical,policyEvaluation:passingBaseline()});
  assert.equal(evaluate().finalEvidenceEligible,true);
  const mode=fs.statSync(file).mode & 0o777;
  fs.chmodSync(file,mode ^ 0o100);
  assert.equal(evaluate().finalEvidenceEligible,false);
  fs.chmodSync(file,mode);
  fs.appendFileSync(file,'\n');
  assert.equal(evaluate().uiFulltestPass,false);
});
scenario('protected-verifier',({root,registry,legacy})=>{
  const file='scripts/internal/verify_feature_inventory_coverage.mjs';
  const d=proposed('SAFE-200');
  d.runners=[file]; d.changedPaths=[file];
  fs.appendFileSync(path.join(root,file),'\n// Synthetic policy input change.\n');
  const scopes=[scope(d,'change')];
  store(root,[d],scopes);
  const [f]=registry(root);
  store(root,[d],scopes,[approve(root,f)]);
  assert(registry(root)[0].reviewed);
  assert.equal(legacy(root)(file,f.files[file]),false);
});
scenario('published-scope',({root,registry})=>{
  const def=proposed('TEST-PUBLISHED');
  store(root,[def]);
  const [feature]=registry(root), review=approve(root,feature);
  store(root,[def],[feature.scope],[review]);
  const injected={GIT_DIR:path.join(root,'foreign-git'),GIT_WORK_TREE:path.join(root,'foreign-worktree'),
    GIT_INDEX_FILE:path.join(root,'foreign-index'),GIT_OBJECT_DIRECTORY:path.join(root,'foreign-objects'),
    GIT_NAMESPACE:'foreign',GIT_REPLACE_REF_BASE:'refs/foreign/'};
  const previous=Object.fromEntries(Object.keys(injected).map(k=>[k,process.env[k]]));
  try {
    Object.assign(process.env,injected);
    assert.equal(registry(root)[0].reviewed,true);
  } finally {
    for (const [key,value] of Object.entries(previous)) {
      if (value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  }
  store(root,[def],[{...feature.scope,scope:'different operation'}]);
  assert.throws(()=>registry(root),/previously approved scope removed or redefined: TEST-PUBLISHED/);
  store(root,[]);
  git(root,'add',inventoryFile,definitionsFile,attestationsFile);
  git(root,'commit','-qm','Fixture omitted all registration records');
  assert.throws(()=>registry(root),/previously approved scope removed or redefined: TEST-PUBLISHED/);
});
// 게시된 설명을 되돌려도 최초 등록과 모든 판정은 원래 후보에 남아야 한다.
for (const mode of ['restore','decision','later-target','excluded','retained','no-anchor','partial','wrong-proof','sibling','wrong-reviewer','wrong-input']) {
  scenario('scope-recovery-'+mode,({root,registry})=>{
    const def=proposed('TEST-RECOVERY'), original=scope(def);
    const publish=()=>{
      git(root,'add',inventoryFile,definitionsFile,attestationsFile,'test/fixtures/feature-reviews');
      git(root,'commit','-qm','Synthetic scope transition');
      return git(root,'rev-parse','HEAD');
    };
    store(root,[def]);
    const review=approve(root,registry(root)[0]);
    if(mode==='wrong-proof')review.target.tree='0'.repeat(40);
    if(mode==='wrong-reviewer')review.delivery='different-delivery';
    if(mode==='wrong-input'){
      write(root,'product/owner','changed after review');
      git(root,'add','product/owner');
    }
    store(root,[def],[original],mode==='no-anchor'?[]:[review]);
    if(mode==='no-anchor')write(root,'test/fixtures/feature-reviews/fixture','pending');
    publish();
    const drift={...original,scope:'temporary wording'};
    if(mode==='excluded')drift.excluded='changed exclusions';
    store(root,[def],[drift],mode==='decision'?[review]:[]);
    const candidate=publish();
    const rejected=/previously approved scope removed or redefined/;
    assert.throws(()=>registry(root),rejected);
    if(mode==='retained'){
      write(root,'tests/fixture','unrestored intermediate change');
      git(root,'add','tests/fixture');git(root,'commit','-qm','Retain the changed description');
    }
    store(root,[def],[original]);
    if(mode==='partial')write(root,inventoryFile,inventory([original])+'\n');
    if(mode==='sibling'){
      // 같은 설명 이탈에서 갈라진 다른 경로가 원문을 즉시 복구하지 않았으면 거부한다.
      const tree=git(root,'rev-parse','HEAD^{tree}');
      const sibling=git(root,'commit-tree',tree,'-p',candidate,'-m','Unrestored sibling');
      publish();
      const merge=git(root,'commit-tree',git(root,'rev-parse','HEAD^{tree}'),'-p','HEAD','-p',sibling,'-m','Both paths');
      git(root,'merge','--ff-only',merge);
    }
    if(mode==='restore'||mode==='later-target'){
      assert.equal(registry(root)[0].reviewed,false);
      publish();
      assert.equal(registry(root)[0].reviewed,false);
      if(mode==='later-target'){
        store(root,[def],[original],[{...review,target:{...review.target,candidate}}]);publish();
        store(root,[def],[original]);publish();
        assert.throws(()=>registry(root),rejected);
      } else {
        store(root,[def],[drift]);assert.throws(()=>registry(root),rejected);
      }
    } else {
      const error={'wrong-proof':/review dispatch target differs/,'wrong-reviewer':/review delivery provenance differs/,
        'wrong-input':/reviewed inputs changed/}[mode] ?? rejected;
      assert.throws(()=>registry(root),error);
    }
  });
}
scenario('H',({root,registry,readiness})=>{
  const def=proposed('TEST-H');store(root,[def]);const f=registry(root)[0];
  for (const field of ['reviewer','reviewContext','implementationContext','delivery','review']) {
    const changed={...approve(root,f),[field]:'different'};
    store(root,[def],[f.scope],[changed]);assert.throws(()=>registry(root));
  }
  for(const change of [
    r=>{r.target.diffSha256='0'.repeat(64);}, r=>{r.target.tree=r.target.base;},
    (r,i)=>{i.files={};}, (r,i)=>{i.definitionSha256='1'.repeat(64);},
    (r,i)=>{i.findings=[{issue:'open',status:'open',disposition:'pending'}];},
    (r,i)=>{i.observations.error='';},
  ]) {
    const changed=approve(root,f,{},change);store(root,[def],[f.scope],[changed]);assert.throws(()=>registry(root));
  }
  for(const outcome of ['rejected','held']) {
    const changed=approve(root,f,{},(r,i)=>{i.decision=outcome;});
    store(root,[def],[f.scope],[changed]);
    assert.match(readiness(root,registry(root)).join(),new RegExp('review-'+outcome));
  }
  for (const self of [{reviewer:def.owner},{reviewContext:'fixture-author-context'},{reviewer:def.owner+' '},{reviewContext:'fixture-author-context '},{delivery:'bad\ncontext'}]) {
    const record=approve(root,f,{},r=>Object.assign(r,self));
    store(root,[def],[f.scope],[{...record,...self}]);assert.throws(()=>registry(root),/context missing/);
  }
  const raw=JSON.stringify({id:def.id,area:'stabilization',mode:'fixture',result:'PASS',fixture:true});
  write(root,'evidence/'+def.id+'/stabilization.json',raw);
  const signed=approve(root,f,{stabilization:digest(raw)});store(root,[def],[f.scope],[signed]);
  assert.match(readiness(root,registry(root),{evidenceRoot:path.join(root,'evidence')}).join(),/ineligible run/);
  write(root,'evidence/'+def.id+'/stabilization.json',raw+' ');
  assert.match(readiness(root,registry(root),{evidenceRoot:path.join(root,'evidence')}).join(),/receipt digest differs/);
  write(root,'product/reader','altered consumer');assert.throws(()=>registry(root),/reviewed inputs changed/);
});
for (const mode of ['I','inherit','inherit-tool','bounded-ui']) scenario(mode,({root,registry,eligibility,byArea})=>{
  const tool=mode==='inherit-tool', inherit=mode==='inherit'||tool, bounded=mode==='bounded-ui';
  // 격리 수집 예시는 기존 UI 전용 조작의 원래 소유자와 역할·컨트롤을 함께 사용한다.
  const item=registeredExactCase('CLIENT-018');
  const d=proposed(inherit?'TEST-I':item.caseId,true);
  const control=item.workflow.primaryControl, action=item.actions.find(a=>a.actionId===item.oracle.primaryActionId);
  if(!inherit){
    d.changedPaths=[d.runners[0]];
    Object.assign(d.uiCases[0],{id:d.id,role:control.accountRole,route:control.route,
      control:control.selector,action:action.kind});
  }
  if(tool){
    const file='scripts/internal/fixture_runner.mjs';
    d.runners=[file];d.changedPaths=[file];
    write(root,file,'original runner');git(root,'add',file);
  }
  const expected={...d.expect};
  if (bounded) {
    d.areas.push('stabilization','30min','120min');
    expected.normal='three matching bounded samples';
    d.normalByArea={'actual-ui':expected.normal};
    for (const invalid of [{},{'actual-ui':' '},{'actual-ui':d.expect.error},{'30min':expected.normal},
      {...d.normalByArea,'120min':expected.normal},{'actual-ui':expected}]) {
      store(root,[{...d,normalByArea:invalid}],[scope(d,'change')]);
      assert.throws(()=>registry(root),/unexpected record fields|invalid bounded UI expectation|invalid area responsibility/);
    }
    const duration={...d,normalByArea:{...d.normalByArea,'30min':'30분 단기 누적','120min':'120분 연속 복구'}};
    store(root,[duration],[scope(duration,'change')]);
    assert.deepEqual(registry(root)[0].definition.normalByArea,duration.normalByArea);
    for (const area of ['stabilization','30min','120min']) assert.deepEqual(expectationsForArea(d,area),d.expect);
  }
  store(root,[d],[scope(d,inherit?'new':'change')]);const f=registry(root)[0];
  git(root,'add',inventoryFile,definitionsFile,'product','tests');git(root,'commit','-qm','Synthetic focused candidate');
  const commit=git(root,'rev-parse','HEAD'),tree=git(root,'rev-parse','HEAD^{tree}'),invocationId='a'.repeat(32);
  const artifact=(file,data)=>{
    const raw=JSON.stringify(data);write(root,'evidence/'+file,raw);return {file,sha256:digest(raw)};
  };
  const evaluate=()=>eligibility({registryRoot:root,executionPassed:true,executionMode:'actual',canonicalCaseIds:canonical,policyEvaluation:passingBaseline()});
  assert.equal(evaluate().uiFulltestPass,false);
  const identity=artifact('identity.json',{id:invocationId,suite:'feature-ui',pid:17});
  const outcome=artifact('exit.json',{pid:17,pgid:17,exitCode:0,groupAbsent:true,errors:[],signals:[]});
  const checks=Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,{result:'PASS',expected:v,observed:'synthetic observation '+k,
    oracle:d.oracles[0],oracleSha256:f.files[d.oracles[0]]}]));
  // 격리된 합성 저장소에서만 적격 판정 알고리즘의 양성·음성 경계를 비교한다.
  for (const state of ['NOT_RUN','FAIL','PASS']) {
    const cases=d.uiCases.map(c=>({...c,result:state,oracleSha256:f.files[c.oracle]}));
    const observations=artifact('observations.json',{invocationId,featureId:d.id,fixture:false,mode:'actual-product',area:'actual-ui',result:'PASS',checks,cases});
    const summary=artifact('summary.json',{schema:'media-server.current-feature-ui-run.v1',featureId:d.id,mode:'actual-product',fixture:false,
      invocationId,result:'PASS',cleanup:{status:'PASS'},sourceProvenance:{commitSha:commit},actualBrowserExecution:true,
      runner:d.runners[0],runnerSha256:f.files[d.runners[0]],ownerOutcomeSha256:outcome.sha256,observationsSha256:observations.sha256});
    const receipt={id:d.id,area:'actual-ui',schema:'media-server.current-feature-execution.v1',mode:'actual-product',fixture:false,result:'PASS',
      cleanup:'PASS',firstFailure:null,commit,tree,invocationId,files:f.files,binary:'a'.repeat(64),sdk:'b'.repeat(64),configuration:'c'.repeat(64),
      platform:'synthetic-machine',expect:expected,outcomes:{normal:'PASS',error:'PASS',boundary:'PASS'},actualBrowserExecution:true,cases,
      identity,outcome,summary,observations};
    const pin=artifact(d.id+'/actual-ui.json',receipt);
    store(root,[d],[f.scope],[approve(root,f,{'actual-ui':pin.sha256})]);
    const result=evaluate();assert.equal(result.qualifiedCaseCount,424);
    assert.equal(result.uiFulltestPass,state==='PASS',result.reasons.join());
    assert.equal(result.finalEvidenceEligible,state==='PASS' && !bounded,result.reasons.join());
    if (state==='PASS' && bounded) {
      assert.deepEqual(result.reasons,['stabilization','30min','120min'].map(area=>d.id+'/'+area+':not-run'));
      const reject=(changed,reason)=>{
        const bad=artifact(d.id+'/actual-ui.json',changed);
        store(root,[d],[f.scope],[approve(root,f,{'actual-ui':bad.sha256})]);
        const verdict=evaluate();
        assert.equal(verdict.uiFulltestPass,false);
        assert.match(verdict.reasons.join(),reason);
      };
      reject({...receipt,expect:d.expect},/execution oracle differs/);
      const read=file=>JSON.parse(fs.readFileSync(path.join(root,'evidence',file)));
      const measured=read(observations.file);
      measured.checks.normal.expected=d.expect.normal;
      const wrong=artifact('wrong.json',measured);
      const producer=artifact('wrong-summary.json',{...read(summary.file),observationsSha256:wrong.sha256});
      reject({...receipt,observations:wrong,summary:producer},/missing direct oracle normal/);
      store(root,[d],[f.scope],[approve(root,f,{'actual-ui':pin.sha256})]);
      artifact(d.id+'/actual-ui.json',receipt);
    }
    if (state==='PASS') {
      const mixed=byArea(root,[...registry(root),{id:'OTHER',definition:{areas:['stabilization'],implemented:false}}]);
      assert.deepEqual(mixed,{reasons:[...result.reasons,'OTHER:unimplemented'],uiReasons:[]});
      if (inherit) {
        git(root,'add',attestationsFile,'test/fixtures/feature-reviews');
        git(root,'commit','-qm','Original decision');
        const publication=git(root,'rev-parse','HEAD');
        if(tool){
          const file=d.runners[0];
          write(root,file,'reviewed runner change');store(root,[d]);
          const current=registry(root)[0],att=approve(root,current,{'actual-ui':pin.sha256},()=>{},publication);
          const link={publication,equivalence:'Same action and Oracle, reviewed tool change',
            reviewSha256:JSON.parse(git(root,'show',publication+':'+attestationsFile)).decisions[0].review,
            toolDiffSha256:att.target.diffSha256,environment:[receipt.binary,receipt.sdk,receipt.configuration,receipt.platform]};
          const bind=value=>store(root,[d],[f.scope],[compactReceipt(root,att,(report,item)=>{
            report.transitions=[{file,link:{predecessor:publication,reason:'Changed logging only',required:[d.id]}}];
            item.transitions={[file]:0};item.inherited={'actual-ui':value};
          })]);
          bind(link);
          assert.notEqual(current.files[file],f.files[file]);
          const verdict=evaluate();
          assert.equal(verdict.finalEvidenceEligible,true,verdict.reasons.join());
          for(const change of [{reviewSha256:digest('unrelated')},{toolDiffSha256:digest('wrong')},{environment:[]}]){
            bind({...link,...change});assert.equal(evaluate().finalEvidenceEligible,false);
          }
          return;
        }
        write(root,'note','record only');
        git(root,'add','note');
        const att=approve(root,f,{'actual-ui':pin.sha256},()=>{},publication);
        const link={publication,equivalence:'Same product, environment and Oracle',
          environment:[receipt.binary,receipt.sdk,receipt.configuration,receipt.platform]};
        const bind=value=>store(root,[d],[f.scope],[compactReceipt(root,att,(_,i)=>{i.inherited={'actual-ui':value};})]);
        bind(link);
        assert.equal(evaluate().finalEvidenceEligible,true,evaluate().reasons.join());
        bind({...link,environment:[]});
        assert.match(evaluate().reasons.join(),/environment differs/);
        bind({...link,publication:commit});
        assert.equal(evaluate().finalEvidenceEligible,false);
        return;
      }
      // 수집 종료 후 같은 원본을 독립 검토한 경우만 별도 UI 판정에 사용한다.
      const purpose='collect-ui';
      const collectedIdentity=artifact('collected-id.json',{id:invocationId,suite:'ui',purpose});
      const producer=artifact('collected.json',{schema:'media-server.v390-test-acceptance-bundle.v1',
        invocationId,purpose,result:'COLLECTED',firstFailure:null,executionMode:'actual-ui-only',
        cleanup:{status:'PASS'},sourceProvenance:{commitSha:commit},uiFulltestPass:false,finalEvidenceEligible:false,
        policyV4Evaluation:{exactComplete:true,suiteClosure:{actualBrowserExecution:true}}});
      const closed=artifact('closed.json',{id:invocationId,purpose,result:'COLLECTED',firstFailure:null,
        reportedCleanup:'PASS',resourceHold:false,publishProducer:false,summaryErrors:[],summarySha256:producer.sha256,
        cleanup:{groupAbsent:true,exitCode:0,errors:[],signals:[],residualAtFinish:0}});
      const c=d.uiCases[0], value='measured fixture output';
      const completion=action.semanticCompletion,selector='.client-preview-redaction-strip';
      const sample={source:'fresh-browser-fetch',status:200,bodyDigest:digest(value),checkedKeys:[],matchedKeys:[]};
      const response={...sample,method:'GET',urlPath:'/client/live',sampleCount:1,sampleDigests:[sample.bodyDigest],
        inspectedSamples:[sample],requestCorrelationEvidence:{pass:true,requestObserved:true,expectedCaseId:c.id,
          expectedMethod:'GET',expectedPath:'/client/live'}};
      const dom=[[{name:'data-admin-preview-state',operator:'equals',value:'true'}],[]].map(requiredAttributes=>({
        selector,count:1,visibleCount:1,attributeOwnerEvidence:[],attributeEvidence:buildExactDomAttributeBindingEvidence({
          selector,requiredAttributes,nodeCount:1,fallbackAttributes:[{'data-admin-preview-state':'true'}]})}));
      const observation={value,actual:{exists:true,visible:true,exactRuntimeOracle:{caseId:c.id,responses:[response],dom}}};
      const child={caseId:c.id,role:c.role,route:c.route,actionId:action.actionId,traceSha256:digest('trace'),
        sha256:digest('child'),observed:{after:{value},
          semanticReadback:{schema:'media-server.v390-ui-semantic-readback.v2',identity:completion.readback.identity,
            correlationId:completion.correlationId,actionId:action.actionId,selector,observationSource:'browser-dom',
            expectedBehaviorSha256:completion.expectedBehaviorSha256,observation,observationSha256:domSnapshotDigest(observation)},
          action:{actionId:action.actionId,actionKind:c.action,controlSelector:c.control,
            correlationId:item.oracle.primaryActionCorrelationId}}};
      verifyPrimaryAction(item,child);
      for(const [alter,reason] of [
        [x=>x.dom.forEach(d=>d.visibleCount=0),/no visible registered DOM/],
        [x=>x.dom[0].attributeEvidence.attributes[0].observations[0].observedValueDigest=digest('false'),/wrong observed attribute/],
        [x=>x.responses[0].inspectedSamples[0].matchedKeys=['private'],/wrong or incomplete inspected response/],
        [x=>x.responses[0].requestCorrelationEvidence.expectedCaseId='other',/wrong request correlation/],
      ]){
        const copy=structuredClone(child),proof=copy.observed.semanticReadback;
        alter(proof.observation.actual.exactRuntimeOracle);
        proof.observationSha256=domSnapshotDigest(proof.observation);
        assert.throws(()=>verifyPrimaryAction(item,copy),reason);
      }
      const source={caseId:c.id,summarySha256:child.sha256,traceSha256:child.traceSha256,
        actionId:child.actionId,path:['after','value'],valueSha256:digest(JSON.stringify(value))};
      const binding={id:invocationId,commit,tree,identity:collectedIdentity.sha256,outcome:closed.sha256,summary:producer.sha256,
        binary:receipt.binary,sdk:receipt.sdk,platform:receipt.platform,configuration:receipt.configuration,
        children:new Map([[c.id,child]])};
      const rows=cases.map(row=>({...row,source}));
      const measured=artifact('collected-observations.json',{invocationId,featureId:d.id,fixture:false,
        mode:'actual-product',area:'actual-ui',result:'PASS',cases:rows,
        checks:Object.fromEntries(Object.entries(checks).map(([key,check])=>[key,{...check,source}]))});
      const bound=artifact(d.id+'/actual-ui.json',{...receipt,identity:collectedIdentity,outcome:closed,summary:producer,
        cases:rows,observations:measured});
      store(root,[d],[f.scope],[approve(root,f,{'actual-ui':bound.sha256})]);
      const post=collection=>eligibility({registryRoot:root,executionPassed:true,executionMode:'actual-ui-only',
        canonicalCaseIds:canonical,policyEvaluation:passingBaseline(),collection});
      assert.equal(post(binding).uiFulltestPass,true,post(binding).reasons.join());
      // 종료 후 UI 검토를 통과해도 수집 전용 자료는 종료 전 일반 인수로 승격되지 않는다.
      assert.equal(eligibility({registryRoot:root,executionPassed:true,executionMode:'actual',
        canonicalCaseIds:canonical,policyEvaluation:passingBaseline(),collection:binding}).finalEvidenceEligible,false);
      if (bounded) {
        // 종료한 UI 수집의 영수증을 인정해도 최종 인수에는 같은 후보의 장시간 원본이 필요하다.
        const campaign=byArea(root,registry(root),{collection:binding,requireCampaign:true});
        assert.deepEqual(campaign.uiReasons,[]);
        assert.deepEqual(campaign.reasons,['stabilization','30min','120min'].map(area=>d.id+'/'+area+':not-run'));
      }
      assert.equal(post(undefined).uiFulltestPass,false);
      for (const k of Object.keys(binding)) assert.equal(post({...binding,[k]:'foreign'}).uiFulltestPass,false,k);
      for (const key of Object.keys(child)) {
        const children=new Map([[c.id,{...child,[key]:'foreign'}]]);
        assert.equal(post({...binding,children}).uiFulltestPass,false,key);
      }
      for(const key of Object.keys(child.observed.action)){
        const changed=structuredClone(child);changed.observed.action[key]='foreign';
        assert.equal(post({...binding,children:new Map([[c.id,changed]])}).uiFulltestPass,false,key);
      }
      write(root,'evidence/closed.json','{}');
      assert.equal(post(binding).uiFulltestPass,false);
      const prior=git(root,'rev-parse','HEAD^');
      const stale=artifact(d.id+'/actual-ui.json',{...receipt,commit:prior,tree:git(root,'rev-parse',prior+'^{tree}')});
      store(root,[d],[f.scope],[approve(root,f,{'actual-ui':stale.sha256})]);
      assert.match(evaluate().reasons.join(),/execution differs from reviewed candidate/);
    }
  }
});
scenario('J',({root})=>{
  const d=proposed('TEST-J');d.impacts=['lifetime'];d.areas=['stabilization','120min'];
  store(root,[d]);git(root,'init','-q');
  write(root,'.git/info/exclude','*\n');write(root,'VERSION','4.6.0\n');
  const snapshot=()=>{git(root,'add','-f',inventoryFile,definitionsFile,'product/owner','product/reader','VERSION');git(root,'commit','-qm','Synthetic fixture');return git(root,'rev-parse','HEAD');};
  const before=snapshot();write(root,'product/owner','changed fixture resource');const candidate=snapshot();
  const mapping={id:d.id,files:['product/owner'],consumers:d.consumers,longrun120:true};
  const input={schema:'media-server.validation-scope.v1',base:before,candidate,features:[mapping],evidence:[],inherit:[],releaseGate:false,userDirective:false,approval120:null};
  const plan=resolveValidationScope(root,input);
  assert(plan.mappedFeatureIds.includes(d.id));
  assert.equal(evaluateLongrun120Decision({scope:plan,runRequested:false}).executionDecision,'hold-awaiting-approval');
  const ref='refs/heads/fixture';git(root,'update-ref',ref,candidate);git(root,'remote','add','origin',root);
  input.release={base:before,head:candidate,ref,inspectionCommit:candidate,tree:git(root,'rev-parse','HEAD^{tree}')};
  write(root,'approval.json',input);let dispatches=0;
  assert.throws(()=>{delegatedAuthority(root,path.join(root,'approval.json'),scopeDigest(input));dispatches++;},/delegated 120-minute approval missing/);
  assert.equal(dispatches,0);
  for(const wrong of [{...mapping,id:'SAFE-212'},{...mapping,longrun120:false},{...mapping,consumers:['product/owner']}]){
    assert.throws(()=>resolveValidationScope(root,{...input,features:[wrong]}));
  }
});
scenario('K',({root,registry})=>{
  const d=proposed('TEST-K');store(root,[],[scope(d)]);
  assert.throws(()=>registry(root),/missing approved registration/);
  for(const file of ['scripts/internal/verify_feature_scope_decision_gate.mjs','scripts/internal/documentation_contract_lib.mjs',
    'scripts/internal/script_arg_utils.mjs','scripts/internal/script_dispatch_parser.mjs','docs/development-backlog.md','docs/stream-verification.md',
    'server.sh','scripts/internal/verify_script_inventory.mjs']){
    if (!fs.existsSync(path.join(root,file))) copy(root,file);
  }
  const cli=spawnSync(process.execPath,[path.join(root,'scripts/internal/verify_feature_scope_decision_gate.mjs')],{cwd:root,encoding:'utf8'});
  assert.equal(cli.status,1);assert.match(cli.stdout,/missing approved registration TEST-K/);
  const ci=fs.readFileSync(path.join(projectRoot,'.github/workflows/preflight.yml'),'utf8');
  assert(ci.includes('./server.sh verify-feature-inventory-coverage'));
  const consumers=['verify_feature_inventory_coverage','verify_project_feature_test_inventory','verify_feature_implementation_evidence'];
  for(const name of consumers) assert(fs.readFileSync(path.join(projectRoot,'scripts/internal/'+name+'.mjs'),'utf8').includes('validateImplementationManifest({'));
  for(const name of ['verify_v390_test_acceptance_bundle','verify_v390_final_evidence_integrity']) {
    assert(fs.readFileSync(path.join(projectRoot,'scripts/internal/'+name+'.mjs'),'utf8').includes('evaluateV390FullSuiteEligibility({'));
  }
});
for (const [name,run] of scenarios) test('P1-4 '+name,async()=>{
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'media-server-feature-registry-'));
  const previous=process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
  try {
    copy(root,manifestFile);copy(root,policyFile);copy(root,'test/fixtures/feature_registration_base_blobs.json');
    const verifier='scripts/internal/current_feature_registry.mjs';
    copy(root,verifier);
    for (const lib of ['feature_semantic_evidence_lib','feature_semantic_review4_trust_lib','feature_observations','v390_ui_exact_oracle_catalog','v390_ui_exact_event_oracle_evaluator','v390_ui_exact_event_oracles','v390_ui_exact_client_safe_oracles','v390_ui_exact_core_oracles',
      'v390_ui_completion_oracle_lib','v390_longrun_evidence_measurement_lib','v390_ui_exact_oracle_runtime','v390_ui_browser_callback_boundary']) {
      copy(root,'scripts/internal/'+lib+'.mjs');
    }
    copy(root,'scripts/internal/v390_full_suite_eligibility_lib.mjs');
    const policy=fs.readFileSync(path.join(root,'scripts/internal/feature_semantic_evidence_lib.mjs'),'utf8');
    copy(root,'test/fixtures/feature-reviews/'+policy.match(/const successorDigest = '([0-9a-f]{64})'/)[1]+'.json');
    git(root,'init','-q');
    // 격리 Git은 실제 기준 Tree만 읽고 검토 후보·원장·결정은 자체 이력에서 작성한다.
    write(root,'.git/objects/info/alternates',git(projectRoot,'rev-parse','--path-format=absolute','--git-path','objects')+'\n');
    git(root,'update-ref','HEAD',productBase);
    const originals=historicalApprovalFiles(git(projectRoot,'ls-tree','-r','--name-only',productBase,'test/fixtures').split('\n'));
    const originalPolicy=git(projectRoot,'show',productBase+':scripts/internal/feature_semantic_evidence_lib.mjs');
    const ledger=JSON.parse(originalPolicy.match(/^const currentLedgerRegistration = (\{[\s\S]*?^\});$/m)[1]).files;
    git(root,'restore','--source='+productBase,'--staged','--worktree','--',...new Set([...baselinePaths,...originals,...Object.keys(ledger)]));
    store(root,[]);git(root,'add',inventoryFile,definitionsFile,attestationsFile,manifestFile,policyFile,'test/fixtures/feature_registration_base_blobs.json');
    git(root,'commit','-qm','Fixture predecessor inputs');
    store(root,[]);
    for(const file of ['product/owner','product/reader','tests/runner','tests/fixture','tests/oracle'])write(root,file,'synthetic input '+file);
    process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT=path.join(root,'evidence');
    const {readinessByArea:byArea,withRegistrySnapshot:batch,currentRegistry:registry,currentReadiness:readiness,createLegacyInputReviewer:legacy,ledgerHistory:history,validateLedgerChanges:validateLedger}=await import(pathToFileURL(path.join(root,verifier)));
    const {evaluateV390FullSuiteEligibility:eligibility}=await import(pathToFileURL(path.join(root,'scripts/internal/v390_full_suite_eligibility_lib.mjs')));
    await run({root,byArea,batch,registry,readiness,eligibility,legacy,history,validateLedger});
  } finally {
    if(previous===undefined)delete process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;else process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT=previous;
    fs.rmSync(root,{recursive:true});assert(!fs.existsSync(root));
  }
});

test('tool-only comparison rejects unreviewed changes, restoration and product changes',()=>{
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'registry-delta-'));
  try{
    git(root,'init','-q');
    const file='scripts/internal/example.mjs';
    function commit(file,content){
      write(root,file,content);git(root,'add','--',file);git(root,'commit','-qm','fixture change');
      return git(root,'rev-parse','HEAD');
    }
    commit('docs/development-backlog.md','existing plan');
    const first=commit(file,'original'), second=commit(file,'new');
    const owners=[{reviewed:true,files:{[file]:digest('new')},sharedInputs:{[file]:{predecessor:first}}}];
    assert.throws(()=>reviewedRunDelta(root,first,second,[]),/unreviewed/);
    assert.equal(reviewedRunDelta(root,first,second,owners).size,1);
    const review='independent source judgment';
    commit('test/fixtures/feature-reviews/'+digest(review)+'.json',review);
    const next=commit('docs/development-backlog.md','new collection plan');
    assert.deepEqual(reviewedRunDelta(root,first,next,owners),reviewedRunDelta(root,first,second,owners));
    assert.throws(()=>reviewedRunDelta(root,first,commit(file,'original'),owners),/intermediate/);
    const doc=commit('docs/development-backlog.md','note');
    const note=commit('docs/development-backlog.md','edited note');
    assert.equal(reviewedRunDelta(root,doc,note,owners).size,0);
    const before=commit('src/user.cpp','a');
    assert.throws(()=>reviewedRunDelta(root,before,commit('src/user.cpp','b'),owners),/product/);
  }finally{fs.rmSync(root,{recursive:true});}
});

// 공식 종료 원본과 기능별 관측의 독립 대조를 검사한다.
{
  const raw = Buffer.from('{"cases":[{"focus":"main","denied":401,"count":0}]}');
  const sha256 = digest(raw);
  const files = new Map([['child.json',sha256]]);
  const source = key => ({file:'child.json',sha256,path:['cases',0,key]});
  const read = () => raw;

  test('three independently selected measurements, including zero', () => {
    const checks = {
      normal:{sources:[source('focus')],observed:'["main"]'},
      error:{sources:[source('denied')],observed:'[401]'},
      boundary:{sources:[source('count')],observed:'[0]'},
    };
    compareChecks(read, files, {checks});
    assert.throws(() => compareChecks(read, new Map(), {checks}), /unbound/);
    assert.throws(() => compareChecks(() => Buffer.from('{}'), files, {checks}), /bytes differ/);
    assert.throws(() => readMeasurement(read,source('missing')), /missing measurement/);
    checks.error.sources = [source('count')];
    assert.throws(() => compareChecks(read, files, {checks}), /measurement differs: error/);
    delete checks.error.sources;
    assert.throws(() => compareChecks(read, files, {checks}), /missing sources/);
  });

  test('a measured repetition cannot cite a nested verdict or its parent',()=>{
    const bytes=Buffer.from(JSON.stringify({iterationEvidence:{ledger:{
      observedIterations:1,iterations:[{iteration:1,cases:[{caseId:'soak-1-va-events',result:'pass'}]}],
    }}}));
    const supervision={area:'30min',raw:bytes,sha256:digest(bytes)};
    const observe=tail=>{
      const path=['iterationEvidence','ledger',...tail];
      const ref={file:'summary.json',sha256:digest(bytes),path};
      const check={sources:[source('focus')],observed:'["main"]',
        supervision:[{source:ref,observed:readMeasurement(()=>bytes,ref)}]};
      compareChecks(read,files,{checks:{normal:check,error:check,boundary:check}},supervision);
    };
    observe(['observedIterations']);
    observe(['iterations',0,'iteration']);
    observe(['iterations',0,'cases',0,'caseId']);
    for(const tail of [[],['iterations'],['iterations',0],['iterations',0,'cases',0],
      ['iterations',0,'cases',0,'result']]) assert.throws(()=>observe(tail),/not a measured/);
  });

  test('UI ownership keeps independent functional and named measurements',()=>{
    const id='CASE',kind='error',definition={id,runners:[],areas:['actual-ui','stabilization'],uiCases:[{id}],
      stabilizationCommands:['verify-case'],expect:{error:'진입 화면의 독립 판독',boundary:'서버 상태'}};
    assert.deepEqual(stabilizationCommands([definition,definition]),['verify-case']);
    assert.deepEqual(stabilizationCommands([{stabilizationCommands:['verify-vlm-privacy-transfer-guard',
      'verify-vlm-runtime-opt-in-contract','verify-v360-field-evidence-simulation-adapter',
      'verify-v320-source-reliability-runtime-sample']}]),['verify-v230-vlm-opt-in-operational-evidence']);
    const gate={command:fixtureCommand('verify-case'),id:'case',exitCode:0,actualExitCode:0,status:'PASS',logPath:'/root/child.json'};
    const link={id,kind,area:'actual-ui',observationsSha256:sha256,observed:'excluded',reason:'entry screen'};
    const checks={normal:{sources:[source('focus')],observed:'["main"]'},
      error:{expected:definition.expect.error,observed:'excluded',supplements:[link]},
      boundary:{sources:[source('count')],observed:'[0]'}};
    const consume=()=>compareChecks(read,files,{checks,featureId:id},
      {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},definition);
    consume();
    assert.throws(()=>compareSupplement(link,new Map()),/unqualified/);
    for(const [id,reason] of [['UI-067',/access boundary/],['UI-093',/access boundary/],['LAB-038',/missing or ambiguous operator gate v230-vlm-opt-in-operational-evidence/],
      ['EVT-038',/managed POST/],['EVT-048',/managed POST/],['UI-004',/role gate/]]){
      assert.throws(()=>compareChecks(read,files,{checks,featureId:id},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},
        {...definition,id}),reason);
    }
    for(const change of [{actualExitCode:null},{signal:'SIGTERM'},{logPath:'/other.log'},{command:'other'}]){
      const original={...gate};Object.assign(gate,change);assert.throws(consume);
      delete gate.signal;Object.assign(gate,original);
    }
    link.id='foreign';assert.throws(consume);link.id=id;
    delete checks.boundary.sources;assert.throws(consume,/missing sources/);
  });

  test('a managed POST and static success alone cannot prove dashboard and dry-run transports',()=>{
    const file='feature-gates-54-ops-source-registry-api.log';
    const bytes=Buffer.from([{managedPost:{status:204}},...['runtime/status','source-health'].map(route=>
      ({method:'GET',role:'admin',route:'/ops/api/'+route,status:200,sha256}))].map(r=>JSON.stringify(r)).join('\n'));
    const pin=digest(bytes);
    const gate={command:fixtureCommand('verify-case'),id:'case',exitCode:0,actualExitCode:0,status:'PASS',logPath:file};
    const supervision={area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})};
    for(const id of ['EVT-038','EVT-048']){
      const normal={sources:[{file,sha256:pin,lines:[1,3]}],observed:JSON.stringify([bytes.toString()])};
      const def={id,runners:[],areas:['stabilization'],stabilizationCommands:['verify-case']};
      assert.throws(()=>compareChecks(()=>bytes,new Map([[file,pin]]),{featureId:id,checks:{normal}},
        supervision,def),/transport link/);
    }
  });

  test('owned static checks share only completed original output',()=>{
    const ids=['v390-onvif-credential-provider-status','v390-backup-recovery-handoff-validation','v390-conditional-field-ai-decisions'];
    const gates=ids.map(id=>({id,status:'PASS',actualExitCode:0,exitCode:0,command:fixtureCommand('verify-'+id),
      logPath:'/owned/feature-gates-09-'+id+'.log'}));
    const refs=sharedSourceChecks(gates,name=>Buffer.from(name));
    assert.deepEqual(Object.keys(refs),ids.map(id=>'verify-'+id));
    assert.throws(()=>sharedSourceChecks(gates,()=>Buffer.alloc(0)));
    for(const patch of [{id:'other'},{signal:'SIGTERM'},{command:'other'},{actualExitCode:null}]){
      assert.throws(()=>sharedSourceChecks([{...gates[0],...patch},...gates.slice(1)],()=>raw));
    }
  });

  // 판정 자료의 문자열이 일치해도 역할·조작·관측값이 원래 집중 세션과 다르면 거부한다.
  test('qualified focused supplement consumes the original ordered actions of all three conditions',()=>{
    const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id==='SRC-002');
    const {id}=def,kinds=['normal','error','boundary'],make=fn=>Object.fromEntries(kinds.map(k=>[k,fn(k)]));
    const cases=def.uiCases.map((c,i)=>({...c,result:'PASS',...make(k=>({source:1+i,value:k}))}));
    const checks=make(k=>({observed:JSON.stringify(cases.map(c=>({id:c.id,observed:c[k]})))}));
    const sha256=digest(JSON.stringify(checks)),common={id,commit:'base',tree:'tree',binary:digest('product'),sdk:digest('sdk')};
    const stage={receipt:{...common,invocationId:'api',platform:'darwin-arm64'},
      checks:make(k=>({supplements:[{id,area:'actual-ui',kind:k,observationsSha256:sha256,
        reason:'same fixture',observed:checks[k].observed}]}))};
    const ui={focused:true,checks,sha256,receipt:{...common,cases,platform:'darwin 25 arm64',invocationId:'ui',
      expect:expectationsForArea(def,'actual-ui')}};
    const consume=(v=ui)=>verifyScreenLinks(def,new Map([[id+'/stabilization',stage],[id+'/actual-ui',v]]));
    consume();
    for(const change of [c=>c.pop(),c=>c[0].role='another',c=>c[0].route='/other',c=>delete c[0].normal,
      c=>c[0].error=c[0].normal,c=>c[0].boundary.source++]){
      const v=structuredClone(ui);change(v.receipt.cases);
      assert.throws(()=>consume(v),/missing or reordered|incomplete focused|focused action evidence differs/);
    }
    for(const k of ['binary','tree','commit']){
      const v=structuredClone(ui);v.receipt[k]='different';assert.throws(()=>consume(v),/support execution differs/);
    }
  });

  // 실제 자식의 성공·실패 반환과 명령 로그를 같은 소비자에 전달한다.
  function mediaHandoff(media){
    return {owner:media.command,pid:media.pid,httpBase:media.httpBase,invocation:media.inputSha256,
      path:'/lab/runtime/status',idleGraceMs:10000,logicalAt:12,idleAt:12,samples:[{
        pid:media.pid,http:200,elapsedMs:12,sha256:digest('status'),idle:true,dataChannels:0,
        activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps:0,httpEgressSessions:0,
        clientSessionAliases:0,whipPublishSessions:0,activePublishSources:0,activeMetadataClients:0,
        resourceActiveStreams:0,registryActiveStreams:0,activity:{
          analysisTapCreatedCount:1,analysisTapAttachedCount:1,analysisTapDetachedCount:1,
          sharedStreamSubscriberAddedCount:1,sharedStreamSubscriberRemovedCount:1}}]};
  }

  test('owned LAB playback, directional counts and failed probes cannot be replaced by gate success',()=>{
    const definitions=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const gateId='v390-review4-lab-core-api',file='feature-gates-55-'+gateId+'.log';
    const gate={logPath:file,id:gateId,command:fixtureCommand('verify-'+gateId),status:'PASS',actualExitCode:0,exitCode:0};
    const verify=(id,rows,ranges)=>{
      const d=definitions.find(d=>d.id===id),lines=rows.map(o=>JSON.stringify(o)),data=Buffer.from(lines.join('\n')),sha256=digest(data);
      const checks=Object.fromEntries(['normal','error','boundary'].map((kind,i)=>{
        const [start,end]=ranges[i];
        return [kind,{expected:d.expect[kind],sources:[{file,sha256,lines:[start,end]}],
          observed:JSON.stringify([lines.slice(start-1,end).join('\n')])}];
      }));
      compareChecks(()=>data,new Map([[file,sha256]]),{featureId:id,area:'stabilization',checks},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},d);
    };
    const base={httpPort:12301,rtspPort:12302},ids=['11','12','13','14','15','16','17'];
    const aliases=['line-left','line-left-forward','line-left-reverse','line-right','line-right-forward','line-right-reverse','line-edge'];
    const line={tap:'tap1',run:'vaevt-123-1',origin:'http://127.0.0.1:12301',rules:Object.fromEntries(aliases.map((s,i)=>[s,ids[i]])),
      counts:{11:3,12:1,13:2,14:2,15:1,16:1,17:0},types:{'line-crossing':10,enter:1,exit:2}};
    const read=(patch={},extra={})=>verify('SAFE-006',[{command:'verify-va-events',args:[],exit:0,...base,before:[[],[]],after:[[],[]],
      stdout:['analysis tap 생성: tap1',...ids.map(id=>'rule 저장: '+id),JSON.stringify({lineControl:{...line,...patch}})].join('\n'),
      ...extra}],[[1,1],[1,1],[1,1]]);
    read();
    assert.throws(()=>read({counts:{...line.counts,17:1}}),/noncrossing/);
    assert.throws(()=>read({counts:{...line.counts,12:2}}),/direction mismatch/);
    assert.throws(()=>read({types:{...line.types,'line-crossing':9}}),/type totals/);
    assert.throws(()=>read({tap:'other'}),/tracking owner/);
    assert.throws(()=>read({}, {after:[['17'],[]]}),/owner not released/);
    const body=fs.readFileSync(path.join(projectRoot,'scripts/internal/verify_codec_matrix.sh'),'utf8');
    const extract=(name,end)=>body.slice(body.indexOf(name+'() {'),body.indexOf('\n}',body.indexOf(name+'() {'))+2);
    const mock=(output,status=0)=>spawnSync('bash',['-c',[
      'set -eu; PASS_COUNT=0; FAIL_COUNT=0; DIAG_DIR=""',
      ...['log_fail','log_pass','verify_rtsp_case','main'].map(extract),
      'probe_rtsp_url() { echo "$INPUT"; return "$STATUS"; }','main --owned-rtsp 12302',
    ].join('\n')],{encoding:'utf8',env:{...process.env,INPUT:output,STATUS:String(status)}});
    const streams='0|h264|video\n1|aac|audio',good=mock(streams);
    assert.equal(good.status,0,good.stderr);
    for(const [input,n,reason] of [[streams,1,/RTSP probe failed/],[streams.replace('aac','opus'),0,/expected h264\/aac/]]){
      const bad=mock(input,n);assert.equal(bad.status,1,bad.stderr);assert.match(bad.stdout,reason);
    }
    const probe={...base,command:'verify-codecs',args:['--owned-rtsp','12302'],stdout:good.stdout,exit:0};
    const raw=Buffer.from([1,2,3].map(i=>'0, '+i+', '+i+', 1, 1024, '+digest(String(i))).join('\n'));
    const counters=n=>({rtspEgressSessionStartedCount:n,rtspEgressSessionDestroyedCount:n,rtspAppsrcPushOkCount:n*5});
    const sample={file:'imports/va_tracking_event_1280x720_30fps_h264.mp4',transport:'tcp',framehashBase64:raw.toString('base64'),
      framehashSha256:digest(raw),before:counters(1),returned:counters(2),countersSeen:[{elapsedMs:500,...counters(2)}],
      lifecycle:{owner:'rtsp-lab',samples:[{idle:true,activeSessions:0,resourceActiveSessions:0,httpEgressSessions:0,
        activeAnalysisTaps:0,registryActiveStreams:0,resourceActiveStreams:0}]}};
    const lab={http:{egressSessions:0,publishSessions:0},sessions:{activeSessions:0},analysis:{activeTapCount:0},dataChannel:{}};
    const assets={durationObservations:{assetProbe:{samples:Array(3).fill({lab,ops:lab}),
      requests:['GET','HEAD'].map(method=>({route:'/ops/assets/a',method,contentLength:3,status:200,
        readBytes:method==='GET'?3:0,bodySha256:digest('abc')}))}}};
    const handoff=mediaHandoff({command:'verify-webrtc-va-metadata',pid:812,httpBase:'http://127.0.0.1:'+base.httpPort,
      inputSha256:digest('video')});
    const {pid,activity,sha256,dataChannels,http,elapsedMs,...initial}=handoff.samples[0];
    sample.initial=initial;
    sample.predecessor={handoff,boundary:{pid,http,invocation:handoff.invocation,initial,path:'/ops/api/runtime/status',
      sha256:digest('entry'),activity:structuredClone(activity)}};
    const watch=(patch={},played=sample)=>verify('MEDIA-001',[{playback:{...base,sample:played}},{...probe,...patch},assets],
      [[1,2],[1,2],[3,3]]);
    watch();
    const reactivated=structuredClone(sample);
    for(const key in reactivated.predecessor.boundary.activity)reactivated.predecessor.boundary.activity[key]++;
    assert.throws(()=>watch({},reactivated),/reactivated/);
    assert.throws(()=>watch({stdout:good.stdout.replace('h264','hevc')}),/wrong RTSP codecs/);
    assert.throws(()=>watch({exit:1}),/missing owned LAB/);
    assert.throws(()=>watch({rtspPort:12304}),/probe target/);
    assert.throws(()=>watch({}, {...sample,framehashSha256:digest('wrong')}),/strictly equal/);
  });

  // 실제 shell의 제품 응답·저장소 대조 본문에 비제품 입력을 전달한다.
  test('shared UI evidence keeps the original owner, condition, action and receipt across all registered areas',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const keys=['normal','error','boundary'];
    const make=fn=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
    for(const def of defs){
      const {id}=def,owned=uiOwnedConditions(def);
      if(!owned.length)continue;
      const checks=make(k=>({observed:id+' sealed '+k}));
      const raw=Buffer.from(JSON.stringify({checks})),sha256=digest(raw);
      const uiReceipt={id,area:'actual-ui',commit:'one',tree:'tree',observations:{sha256}};
      const approved=new Map([[id+'/actual-ui',{checks,sha256}]]);
      for(const area of def.areas.filter(area=>area!=='actual-ui')){
        const draft={featureId:id,area,checks:make(k=>({expected:expectationsForArea(def,area)[k]}))};
        const attached=attachMeasurementReferences(draft,def,area,{uiReceipt,uiObservations:raw,
          receipt:{id,area,commit:'one',tree:'tree'},sealed:{roles:new Map([[id,[{file:'fixture'}]]])}});
        for(const kind of owned){
          const row=attached.checks[kind],read=v=>compareSupplement(compareLinkedMeasurement(def,kind,v,'actual-ui'),approved);
          read(row);
          for(const patch of [{sources:[]},{expected:'wrong'},{observed:'elsewhere'},{supplements:[]}]){
            assert.throws(()=>read({...row,...patch}),/missing matching UI/);
          }
          const link=row.supplements[0];
          for(const patch of [{id:'FOREIGN'},{kind:'normal'},{area:'stabilization'},{observationsSha256:digest('another')}]){
            assert.throws(()=>read({...row,supplements:[{...link,...patch}]}),/unqualified|missing matching UI/);
          }
          assert.throws(()=>read({...row,observed:'foreign',supplements:[{...link,observed:'foreign'}]}),
            /supplemental observation differs/);
        }
      }
    }
  });

  test('session identity and view metadata bind denials to the original principal and sibling view',()=>{
    const script=fs.readFileSync(path.join(projectRoot,'scripts/internal/verify_auth_workflow.sh'),'utf8');
    const run=(name,...args)=>{
      const code=script.split('assert_'+name+'() {')[1].split("<<'PY'\n")[1].split('\nPY\n')[0];
      const result=spawnSync('python3',['-IB','-c',code,...args],{encoding:'utf8'});
      if(result.status!==0){assert.match(result.stderr,/AssertionError/);throw new Error('producer rejected the response');}
      return JSON.parse(result.stdout);
    };
    const who=(username='',role='',...scopes)=>JSON.stringify({username,role,scopes,authenticated:!!role,isAuthenticated:!!role});
    const a=who('viewer-smoke','viewer','view:read:1','metadata:read:1','dashboard:read:1','event:read:1');
    const b=who('operator-readonly','operator','ops:read');
    const deny='HTTP/1.1 401 Unauthorized\r\nCache-Control: no-store\r\n\r\n'+who();
    const cross='HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\n\r\ncross-origin requests are not allowed';
    const session=(body=deny,header=cross,after=a)=>run('identity_boundaries','session',a,body,header,after);
    for(const negative of [()=>session(deny.replace(who(),a)),()=>session(deny,cross.replace('Content-Type','Set-Cookie')),
      ()=>session(deny,cross,b),()=>run('viewer_whoami_exact_runtime',a,a,b)])assert.throws(negative,/producer rejected/);
    const view=JSON.stringify({ok:true,view:{viewId:'1',sourceId:'9',sourceKind:'file',sourceTags:[],ownerGroup:'',
      displayName:'View 1',sourceDisplayName:'Camera',showDashboard:true,showEvents:true,showMetadataSummary:true},
      metadata:{schema:'media-server.client.metadata-summary.v1',status:'unavailable',provided:false,ageMs:null,
        trackCount:null,timestampMs:null,activeEventCount:null,scenarioCount:null}});
    const refused='{"ok":false,"error":"metadata:read scope required"}\n403';
    const meta=(raw=view,other=refused,after=view)=>run('view_metadata_scope','9',raw,other,after);
    for(const negative of [()=>meta(view.replace('"1"','"2"')),()=>meta(view,view+'\n200'),
      ()=>meta(view,refused,view.replace('Camera','rtsp://camera'))])assert.throws(negative,/producer rejected/);
    const rows=[session(),run('viewer_whoami_exact_runtime',a,who(),b),meta()];
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const file='feature-gates-100-auth-routes.log';
    const gate={logPath:file,id:'auth-routes',command:fixtureCommand('verify-auth-routes'),status:'PASS',actualExitCode:0,exitCode:0};
    const supervision={area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})};
    for(const id of ['AUTH-017','UI-006','CLIENT-008','SRC-027']){
      const def=defs.find(x=>x.id===id);
      const verify=values=>{
        const bytes=Buffer.from(values.map(v=>JSON.stringify(v)).join('\n'));
        const read=()=>bytes,files=new Map([[file,digest(bytes)]]);
        const checks=Object.fromEntries(['normal','error','boundary'].map(k=>[k,{expected:def.expect[k]}]));
        const issued=attachMeasurementReferences({featureId:id,area:'stabilization',checks},def,'stabilization',{sealed:{files,read}});
        compareChecks(read,files,issued,supervision,def);
      };
      verify(rows);
      const copy=structuredClone(rows);
      if(['AUTH-017','UI-006'].includes(id))copy[1].values[2][1]='viewer-smoke';
      else copy[2].values[3]='200';
      assert.throws(()=>verify(copy),/missing authentication effect/);
      assert.throws(()=>verify(rows.slice(1,-1)),/missing operator measurement/);
    }
  });

  test('authentication producer and reader reject wrong target, success and setup-only rows',()=>{
    const script=fs.readFileSync(path.join(projectRoot,'scripts/internal/verify_auth_workflow.sh'),'utf8');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'invitation-readback-'));
    const store=path.join(dir,'users.json');
    const run=(name,...args)=>{
      const begin=script.indexOf('assert_invite_'+name+'_authoritative_runtime() {');
      assert(begin>=0);
      const start=script.indexOf("<<'PY'\n",begin)+7, end=script.indexOf('\nPY\n',start);
      assert(end>start);
      return JSON.parse(execFileSync('python3',['-IB','-c',script.slice(start,end),...args,store]));
    };
    try{
      const invite={inviteId:'fixture-id',username:'invite-smoke',tokenHash:'fixture-digest',used:false};
      const listed=JSON.stringify({invites:[{inviteId:invite.inviteId}]});
      fs.writeFileSync(store,JSON.stringify({invites:[invite]}));
      const rows=[run('hash_redaction',invite.inviteId,'not-stored',listed,'<main/>'),
        run('creation','{"status":"inviteCreated"}',invite.inviteId,'not-stored',listed)];
      invite.used=true;
      fs.writeFileSync(store,JSON.stringify({invites:[invite],users:[{username:invite.username,enabled:true}]}));
      rows.push(run('accept','302','302','{"role":"viewer","scopes":["view:read:1"]}','200'),
        run('invalid','401','410',invite.inviteId));
      assert(!JSON.stringify(rows).includes('fixture-digest'));
      const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
      for(const id of ['AUTH-011','AUTH-033']){
        const def=defs.find(d=>d.id===id),file='feature-gates-57-auth-users.log';
        const verify=(change=()=>{},ranges=[[4,5],[7,7],[4,4]],mode='users')=>{
          const copy=structuredClone(rows);change(copy);
          const lines=['server started','ice deferred','server healthy',...copy.map(r=>JSON.stringify(r))];
          const data=Buffer.from(lines.join('\n')),sha256=digest(data);
          const gate={logPath:file,id:'auth-users',command:fixtureCommand('verify-auth-'+mode),status:'PASS',actualExitCode:0,exitCode:0};
          const checks=Object.fromEntries(['normal','error','boundary'].map((kind,i)=>[kind,{
            expected:def.expect[kind],sources:[{file,sha256,lines:ranges[i]}],
            observed:JSON.stringify([lines.slice(ranges[i][0]-1,ranges[i][1]).join('\n')])}]));
          compareChecks(()=>data,new Map([[file,sha256]]),{featureId:id,area:'stabilization',checks},
            {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},{...def,uiCases:[]});
        };
        verify();
        for(const ranges of [[[1,1],[2,2],[3,3]],[[4,5],[6,6],[4,4]]])
          assert.throws(()=>verify(undefined,ranges),/outside selected/);
        assert.throws(()=>verify(r=>r[1].target='another'),/target or order/);
        assert.throws(()=>verify(r=>r[2].values[5]='admin'),/missing authentication effect/);
        assert.throws(()=>verify(r=>r[3].values[0]='200'),/missing authentication effect/);
        assert.throws(()=>verify(r=>r[0].authCheck='other'),/missing authentication effect/);
        assert.throws(()=>verify(r=>r.reverse()),/target or order/);
        assert.throws(()=>verify(undefined,undefined,'routes'),/another mode/);
      }
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
  });

  // 복합 로그도 전체 필드가 검증된 실제 단계만 한 줄에서 공유한다.
  test('installation choices distinguish setup warnings from disabled candidates and consent',()=>{
    const output=execFileSync(process.execPath,['scripts/internal/verify_vlm_install_connection_dry_run.mjs'],
      {cwd:projectRoot,encoding:'utf8'});
    const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(row=>row.id==='LAB-050');
    const name='vlm-install-connection-dry-run',file='feature-gates-145-'+name+'.log';
    const gate={id:name,command:fixtureCommand('verify-'+name),status:'PASS',actualExitCode:0,exitCode:0,logPath:file};
    const area='stabilization';
    const draft={featureId:def.id,area,checks:Object.fromEntries(Object.entries(def.expect).map(([k,expected])=>[k,{expected}]))};
    const sealed={files:new Map([[file,digest(output)]]),read:()=>Buffer.from(output)};
    const observations=attachMeasurementReferences(draft,def,area,{sealed});
    compareChecks(sealed.read,sealed.files,observations,{area,raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def);
    const rows=output.split(/\r?\n/).filter(l=>l.startsWith('{"dryRun":')).map(l=>JSON.parse(l));
    const by=(list,id)=>list.find(row=>row.dryRun===id);
    const missing=list=>by(list,'standard-missing-runtime-tools');
    const cloud=list=>by(list,'unsupported-cloud-allowed-without-opt-in');
    const run=(kind,list)=>verifyInstallReasons(kind,list.map(v=>JSON.stringify(v)).join('\n'));
    for(const kind of ['normal','error','boundary']){
      const slice=kind==='boundary'?rows.filter(r=>r.dryRun.startsWith('unsupported-cloud-')):rows;
      run(kind,slice);
      const negative=change=>{
        const altered=structuredClone(slice);change(altered);
        assert.throws(()=>run(kind,altered));
      };
      negative(list=>cloud(list).invariants.profileStored=true);
      negative(list=>cloud(list).privateFields[0]=true);
      negative(list=>cloud(list).options[0].execution.cloudProviderApiCalled=true);
      negative(list=>cloud(list).options[0].selectable=true);
      negative(list=>cloud(list).options[0].id='alternative-gemini-2.5-flash');
      negative(list=>cloud(list).options[0].disabledReasons=cloud(list).disabled[0]=['local-runtime-missing']);
      if(kind!=='error')negative(list=>by(list,'unsupported-cloud-allowed-with-opt-in').cloudOptIn='not-acknowledged');
      if(kind==='boundary')continue;
      negative(list=>by(list,'unsupported-local-only').blocked='local-runtime-missing');
      negative(list=>missing(list).options.reverse().map((o,i)=>{o.id=missing(list).selectableIds[i];}));
      negative(list=>missing(list).options[1].requiresRuntimeSetup=missing(list).setup[1]=false);
      negative(list=>missing(list).options[1].disabledReasons=missing(list).disabled[1]=['local-runtime-missing']);
      negative(list=>missing(list).options[1].execution.installPerformed=true);
      for(const name of ['local-runtime-missing','local-runtime-setup-required-before-activation'])
        negative(list=>missing(list).warnings=missing(list).warnings.filter(value=>value!==name));
    }
  });

  function receiverFixture(session='limited'){
    const ownerSha256=digest(session);
    const point=(atMs,frames,n)=>({ownerSha256,atMs,frames,open:atMs!==5,sent:4,connection:'connected',
      failed:n,skipped:14,dropped:n,interval:0,oversized:0,buffered:0,intervalMs:0,maxBytes:65536,peak:n?501:490});
    const writeErrors=metadataWriteErrors('[webrtc-metadata] send failed session='+session+' error=Requested to send a string that is too large');
    const closedGuard={sourceSha256:digest(fs.readFileSync(path.join(projectRoot,'src/ingress/webrtc_egress_session.cpp'))),staticReturn:false};
    return {limit:500,closedGuard,signaledMs:0.5,referenceReleaseMs:0,videoCodec:'video/H264',videoTrack:true,answerSha256:digest('answer'),ownerSha256,accepted:true,postedIce:1,acceptedIce:1,
      receivedMessage:{ownerSha256,atMs:1,sequence:4,bytes:490,toleranceMs:0,schema:'media-server.webrtc.va-metadata.v1'},
      before:point(2,12,0),failure:point(3,14,1),progress:point(4,20,1),after:point(5,22,1),
      writeErrors,traceSha256:digest(JSON.stringify(writeErrors)),
      childNs:'8000000',releaseMs:6,elapsedMs:6,reportSha256:digest('report'),deleteStatus:200,retiredStatus:404,
      productVideo:{session:ownerSha256,line:digest('start'),track:digest('video')},
      invocation:'duration',iteration:2,pid:123,startedNs:'10',returnedNs:'8000010'};
  }

  test('receiver constrains one active SCTP answer and recognizes only actual size refusal',()=>{
    const m='m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=sctp-port:5000\r\n';
    const video='m=video 9 UDP/TLS/RTP/SAVPF 96\r\n';
    const initial=m+'a=max-message-size:262144\r\n';
    const base={frameId:101,pts:3333333333,timestampMs:3333,metadataSequence:1111,frameWidth:1280,frameHeight:720,
      videoFramePtsMs:3333,analysisPtsMs:3333,syncStatus:'exact',syncDeltaMs:0,syncToleranceMs:0,events:[],tracks:[]};
    const limit=receiverBytes(base);
    assert.equal(Buffer.byteLength(JSON.stringify(base)),limit);
    assert(Buffer.byteLength(JSON.stringify({...base,syncStatus:'fallback-latest',syncDeltaMs:33}))>limit);
    for(const s of [m,initial])assert.equal(receiverAnswer(video+s+video,limit),video+m+'a=max-message-size:'+limit+'\r\n'+video);
    for(const s of [video,initial+initial,initial+'a=max-message-size:5\r\n',initial.replace('262144','50')])
      assert.throws(()=>receiverAnswer(s,limit));
    const prefix='[webrtc-metadata] send failed session=limited error=';
    const raw=prefix+'Requested to send a string that is too large';
    assert.deepEqual(metadataWriteErrors(prefix+'closed\n'+raw+'\n'+raw+' extra'),[
      {session:digest('limited'),ordinal:1,number:1,line:digest(prefix+'closed'),receiverLimit:false},
      {session:digest('limited'),ordinal:2,number:2,line:digest(raw),receiverLimit:true},
      {session:digest('limited'),ordinal:3,number:3,line:digest(raw+' extra'),receiverLimit:false}]);
  });

  test('compound observations distinguish login phases and media failure from playback',async()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    let receiverOriginal;
    const verify=(id,gateId,row)=>{
      const def=defs.find(d=>d.id===id),file='feature-gates-55-'+gateId+'.log';
      const text=JSON.stringify(row),raw=Buffer.from(text),sha256=digest(raw);
      const gate={id:gateId,command:fixtureCommand('verify-'+gateId),status:'PASS',actualExitCode:0,exitCode:0,logPath:file};
      const checks=Object.fromEntries(['normal','error','boundary'].map(kind=>[kind,{
        expected:def.expect[kind],sources:[{file,sha256,lines:[1,1]}],observed:JSON.stringify([text])}]));
      const originals=new Map([[file,raw]]);
      if(receiverOriginal)originals.set('managed-metadata-originals.json',receiverOriginal);
      compareChecks(f=>originals.get(f),new Map([...originals].map(([key,value])=>[key,digest(value)])),{area:'stabilization',featureId:id,checks},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def);
    };
    const script=fs.readFileSync(path.join(projectRoot,'scripts/internal/verify_auth_workflow.sh'),'utf8');
    const begin=script.indexOf('assert_auth_bootstrap_authoritative_runtime() {');
    const start=script.indexOf("<<'PY'\n",begin)+7,end=script.indexOf('\nPY\n',start);
    assert(begin>=0 && start>begin && end>start);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'setup-readback-')),store=path.join(dir,'users.json');
    try{
      const admin={username:'admin',role:'admin',enabled:true};
      fs.writeFileSync(store,JSON.stringify({users:[{...admin,passwordHash:'fixture-opaque'}]}));
      const input=['302:/setup','302:/setup','403','302:/login','401',
        JSON.stringify({...admin,authenticated:true,scopes:['*']}),'media_server_session',store,'200',
        '302:/login','302:/login','1','1','1',JSON.stringify({users:[admin]}),'fixture-secret'];
      const bootstrap=JSON.parse(execFileSync('python3',['-IB','-c',script.slice(start,end),...input]));
      verify('AUTH-001','auth-bootstrap',bootstrap);
      for(const i of [0,2,3,4,7,8,9]){
        const changed=structuredClone(bootstrap);changed.values[i]='unexpected';
        assert.throws(()=>verify('AUTH-001','auth-bootstrap',changed),/missing authentication effect: bootstrap/);
      }
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
    const media={command:'verify-webrtc-va-metadata',exit:0,signal:null,role:'development-off',
      httpBase:'http://127.0.0.1:3302',inputSha256:digest('input'),stdoutSha256:digest('out'),observed:{
        offerVideo:1,offerH264:true,answerVideo:1,answerAccepted:true,acceptedIce:2,postedIce:1,
        invalidIce:{status:400,error:'candidate and sdpMLineIndex are required'},decodedFrames:24,
        videoCodec:'video/H264',videoTrack:true,connectionState:'connected',deleteStatus:200,retiredStatus:404,
        dataChannelLabel:'va-metadata',metadataMessageCount:3,metadataSequence:2,
        metadataSchema:'media-server.webrtc.va-metadata.v1',metadataStalled:false,
        metadataFieldTypes:{schema:'string',tracks:'array',events:'array',syncStatus:'string',metadataSequence:'number',
          sentAtMs:'number',videoFramePtsMs:'number',analysisPtsMs:'number',syncDeltaMs:'number',
          syncToleranceMs:'number',coordinateSpace:'string'},
        isolation:{probe:receiverFixture()}}};
    media.observed.metadataSequenceLast=media.observed.metadataSequence;
    media.observed.isolation.writeErrors=structuredClone(media.observed.isolation.probe.writeErrors);
    media.pid=512;
    media.handoff=mediaHandoff(media);
    const timing='videoFramePtsMs analysisPtsMs syncDeltaMs syncStatus syncToleranceMs metadataSequence sentAtMs frameWidth frameHeight coordinateSpace';
    const metadataShape={forbidden:0,invalid:false,keys:('schema streamId channelId profileKey frameId pts timestampMs tracks events '+timing).split(' ').sort()};
    const track={track:digest('track'),line:digest('line'),session:digest('session')};
    for(const [id,terms,invalid,why] of [
      ['SAFE-002',{metadataShape,metadataStreamStable:true,metadataFrameFirst:8,metadataFrameLast:10,ownerSha256:track.session,productVideo:track,metadataSequenceFirst:1,metadataSequenceLast:2,tracksCount:0,eventsCount:1},
        [{metadataStreamStable:false},{metadataFrameLast:8},{metadataShape:{...metadataShape,invalid:true}},{metadataShape:{...metadataShape,forbidden:1}},{metadataShape:{...metadataShape,keys:metadataShape.keys.slice(1)}}],
        /private material|metadata wire fields|metadata owner|metadata shape/],
      ['SAFE-009',{productVideo:track,trackKinds:['video'],ownerSha256:track.session},
        [{trackKinds:['audio']},{productVideo:null},{ownerSha256:digest('different')}],/product track/],
      ['MEDIA-015',{offerH264Pts:[96,97],answerH264Pts:[97],videoPayloadType:97},
        [{offerH264Pts:[]},{answerH264Pts:[96]},{videoPayloadType:'97'},{videoPayloadType:96}],/negotiated H264/],
      ['CLIENT-003',{missingAnswer:{status:404,error:'unknown session'},
        emptyAnswer:{status:400,error:'failed to parse remote SDP answer'}},
        [{missingAnswer:null},{emptyAnswer:{status:200}},{missingAnswer:{status:404,error:'other'}}],/empty SDP/],
    ]){
      const read=patch=>verify(id,'v390-review4-lab-core-api',{...media,observed:{...media.observed,...terms,...patch}});
      read({});
      assert.throws(()=>verify(id,'v390-review4-lab-core-api',{...media,handoff:null,
        observed:{...media.observed,...terms}}),/missing media handoff/);
      for(const patch of invalid)assert.throws(()=>read(patch),why);
    }
    const {checkMediaCondition}=await import('./current_feature_registry.mjs');
    for(const kind of ['normal','error']){
      checkMediaCondition('CLIENT-004',kind,[media]);
      for(const patch of [{retiredStatus:200},{postedIce:0},{invalidIce:{status:200}}]){
        const changed=structuredClone(media);
        Object.assign(changed.observed,patch);
        assert.throws(()=>checkMediaCondition('CLIENT-004',kind,[changed]),/missing SDP, ICE/);
      }
    }
    media.observed.ownerSha256=track.session;
    const {productVideo,childNs,reportSha256,...childProbe}=media.observed.isolation.probe;
    const report=JSON.stringify({ok:true,sessionId:'session',metadataSequenceLast:media.observed.metadataSequenceLast,
      isolation:{probe:childProbe}});
    media.observed.isolation.probe.reportSha256=digest(report);
    const original={report,errors:[{number:1,raw:'[webrtc-metadata] send failed session=limited error=Requested to send a string that is too large'}]};
    receiverOriginal=Buffer.from(JSON.stringify(original));
    media.observed.isolation.originalSha256=digest(receiverOriginal);
    for(const id of ['MEDIA-018','MEDIA-020']){
      const read=row=>verify(id,'v390-review4-lab-core-api',row);
      read(media);
      const saved=receiverOriginal;
      receiverOriginal=undefined;
      assert.throws(()=>read(media),/unsealed metadata/);
      receiverOriginal=Buffer.from(JSON.stringify({...original,errors:[{number:1,raw:original.errors[0].raw+' extra'}]}));
      const changed=structuredClone(media);
      changed.observed.isolation.originalSha256=digest(receiverOriginal);
      assert.throws(()=>read(changed),/different original SDK/);
      receiverOriginal=saved;
      for(const change of [s=>{s.failure.dropped=0;},s=>{s.failure.buffered=1;},s=>{s.writeErrors=[];},
        s=>s.writeErrors[0].ordinal=2,s=>s.writeErrors[0].session=digest('another'),
        s=>s.failure.open=false,s=>s.failure.interval=1,s=>s.failure.oversized=1,
        s=>s.writeErrors[0].line=digest('unrelated'),
        s=>s.closedGuard.staticReturn=true,s=>s.receivedMessage.ownerSha256=digest('session'),s=>s.receivedMessage.atMs=0,
        s=>s.receivedMessage.sequence=2,s=>s.failure.atMs=s.before.atMs,s=>s.failure.peak=s.limit,s=>s.progress.frames=s.failure.frames,
        s=>s.receivedMessage.bytes=s.limit+1,s=>s.retiredStatus=200,s=>s.accepted=false]){
        const copy=structuredClone(media);change(copy.observed.isolation.probe);
        assert.throws(()=>read(copy));
      }
      for(const patch of [{open:true},{failed:0,skipped:40},{ownerSha256:digest('foreign')},{frames:14},{frames:12},{connection:'disconnected'},{failed:'1'}]){
        const copy=structuredClone(media);Object.assign(copy.observed.isolation.probe.after,patch);
        assert.throws(()=>read(copy),/missing separate metadata failure/);
      }
      for(const patch of [{retiredStatus:200},{acceptedIce:0},{postedIce:0},{invalidIce:{status:200}}]){
        const copy=structuredClone(media);Object.assign(copy.observed,patch);
        assert.throws(()=>read(copy),/missing SDP, ICE/);
      }
    }
  });

  test('duration transport cycles reject cross-owner samples, stalled tracks and unreturned sessions',async()=>{
    const {compareTransportCycle}=await import('./current_feature_registry.mjs');
    const hash=digest('sample_h264.mp4'), summary={ports:{http:12001,rtsp:12002}};
    const cycle={port:12001,iteration:2,pid:123,invocation:'duration',state:{monotonicNs:'5'},encoding:{begin:'9000000'}};
    const view=(id,seen=new Set(),previous)=>compareTransportCycle(id,cycle,summary,seen,previous);
    const frame=i=>({schema:'media-server.va.runtime-metadata.v1',stream:hash,frameId:i,pts:i*1000,sha256:digest(String(i)),
      tracks:0,events:0,scenarios:0});
    cycle.sse={deleted:200,absent:404,file:{route:'/lab/analysis/metadata/stream',samples:[frame(1),frame(2)]},
      tap:{route:'/lab/analysis/taps/id2/metadata/stream',samples:[frame(3),frame(4)]}};
    for(const id of ['LAB-015','LAB-020']){
      const seen=new Set();view(id,seen);assert.throws(()=>view(id,seen),/reused SSE owner/);
      cycle.sse.tap.samples.reverse();assert.throws(()=>view(id),/missing SSE stream progress/);cycle.sse.tap.samples.reverse();
    }
    const child=(command,observed)=>({command,observed,httpBase:'http://127.0.0.1:12001',
      inputSha256:hash,stdoutSha256:hash,exit:0,signal:null,role:'development-off'});
    const ws={target:'id3',temporary:frame(2),first:frame(3),selected:frame(4),
      filter:['loitering'],paused:false,status:false,resumed:true,reset:[],metrics:true,retiredStatus:404};
    cycle.transports=[child('verify-ws-metadata',ws)];
    view('LAB-016');ws.retiredStatus=200;assert.throws(()=>view('LAB-016'),/tap retained/);
    const accepted={offerVideo:1,offerH264:true,answerVideo:1,answerAccepted:true,acceptedIce:2,postedIce:1,
      invalidIce:{status:400,error:'candidate and sdpMLineIndex are required'},decodedFrames:24,
      videoCodec:'video/H264',videoTrack:true,trackKinds:['video'],connectionState:'connected',deleteStatus:200,retiredStatus:404,
      dataChannelLabel:'va-metadata',metadataMessageCount:3,metadataSequence:3,metadataSequenceFirst:1,metadataSequenceLast:3,
      metadataSchema:'media-server.webrtc.va-metadata.v1',metadataStalled:false,
      metadataFieldTypes:{schema:'string',tracks:'array',events:'array',syncStatus:'string',metadataSequence:'number',
        sentAtMs:'number',videoFramePtsMs:'number',analysisPtsMs:'number',syncDeltaMs:'number',
        syncToleranceMs:'number',coordinateSpace:'string'},ownerSha256:digest('rtc2'),
      offerH264Pts:[96],answerH264Pts:[96],videoPayloadType:96,
      missingAnswer:{status:404,error:'unknown session'},emptyAnswer:{status:400,error:'failed to parse remote SDP answer'},
      isolation:{probe:receiverFixture()}};
    cycle.transports.push(child('verify-webrtc-va-metadata',accepted));
    for(const id of ['MEDIA-016','MEDIA-018','MEDIA-019','MEDIA-020','SAFE-009']){
      const seen=new Set();view(id,seen);assert.throws(()=>view(id,seen),/repeated transport owner/);
      accepted.videoPayloadType=97;assert.throws(()=>view(id),/H264 PT/);accepted.videoPayloadType=96;
      accepted.emptyAnswer.status=200;assert.throws(()=>view(id),/missing rejected SDP/);accepted.emptyAnswer.status=400;
    }
    for(const id of ['MEDIA-018','MEDIA-020']){
      const probe=accepted.isolation.probe;
      for(const mutate of [s=>delete s.failure,s=>s.after.failed=0,s=>delete s.writeErrors,
        s=>s.writeErrors=[],s=>s.writeErrors[0].line=digest('unrelated'),
        s=>{s.writeErrors[0].receiverLimit=false;s.traceSha256=digest(JSON.stringify(s.writeErrors));},
        s=>{for(const p of [s.progress,s.after]){p.dropped++;p.failed++;}},
        s=>s.receivedMessage.ownerSha256=digest('first'),s=>s.receivedMessage.sequence=3,
        s=>s.failure.failed=0,s=>s.iteration=1,s=>s.invocation='other',s=>s.pid=321,
        s=>s.returnedNs='9000001',s=>s.startedNs='3',s=>s.progress.open=false]){
        const seen=new Set();
        cycle.iteration=1;
        accepted.ownerSha256=digest('first');
        accepted.isolation.probe={...receiverFixture('first-limit'),iteration:1};
        view(id,seen);
        cycle.iteration=2;
        accepted.ownerSha256=digest('rtc2');
        accepted.isolation.probe=structuredClone(probe);
        mutate(accepted.isolation.probe);
        assert.throws(()=>view(id,seen));
      }
      accepted.isolation.probe=probe;
      view(id);
    }
    accepted.whep={file:'sample_h264_video_only.mp4',owner:digest('whep'),offerSha256:digest('offer'),answerSha256:digest('answer'),
      offer:{mid:'video0',payload:96},created:201,malformed:400,before:0,after:1,deleted:200,repeated:404};
    view('MEDIA-003');accepted.whep.after=-1;assert.throws(()=>view('MEDIA-003'),/owned WHEP/);
    const counters=n=>({rtspEgressSessionStartedCount:n,rtspEgressSessionDestroyedCount:n,rtspAppsrcPushOkCount:n*10});
    const raw=Buffer.from('#tb 0: 1/30\n'+[1,2,3].map(i=>'0, '+i+', '+i+', 1, 1024, '+digest(String(i))).join('\n'));
    cycle.rtsp={iteration:2,httpPort:12001,rtspPort:12002,sample:{file:'imports/va_tracking_event_1280x720_30fps_h264.mp4',
      transport:'tcp',framehashBase64:raw.toString('base64'),framehashSha256:digest(raw),before:counters(1),returned:counters(2),
      countersSeen:[{elapsedMs:500,...counters(2)}],lifecycle:{owner:'rtsp-2',samples:[{idle:true,activeSessions:0,
        resourceActiveSessions:0,httpEgressSessions:0,activeAnalysisTaps:0,registryActiveStreams:0,resourceActiveStreams:0}]}}};
    view('MEDIA-001');assert.throws(()=>view('MEDIA-001',new Set(),{rtsp:counters(3)}),/RTSP cumulative progress/);
    cycle.rtsp.rtspPort++;assert.throws(()=>view('MEDIA-001'),/foreign RTSP cycle/);
    const retired={deleted:200,absent:404};
    cycle.trackingPolicies={before:[hash,hash],after:[hash,hash],rule:{id:'2',...retired},
      policies:['lite','kalman-lite','bytetrack'].map((tracker,i)=>{
        const reid=i===2?'assist':'off';
        return {iteration:2,template:'2',vaRule:String(10+i),...retired,tap:{id:'tap'+i,...retired},
          saved:{tracker,reid},effective:{tracker,effectiveTracker:tracker,reid},samples:[1,2].map(n=>({
            decodedFrames:n*3,analyzedPackets:n,totalTracks:1,appearanceProfiles:i===2?1:0}))};
      })};
    for(const id of ['RULE-035','RULE-036','RULE-037','RULE-039']){
      const seen=new Set();view(id,seen);assert.throws(()=>view(id,seen),/fresh template/);
      cycle.trackingPolicies.policies[1].samples.reverse();assert.throws(()=>view(id),/tracker progression/);
      cycle.trackingPolicies.policies[1].samples.reverse();
    }
    cycle.trackingPolicies.policies[2].samples[1].appearanceProfiles=0;
    assert.throws(()=>view('RULE-039'),/appearance observations/);
  });

  test('duration screen samples require the returned upstream',async()=>{
    const {compareDurationScreenCases:compare}=await import('./current_feature_registry.mjs');
    const h=digest('offline'),scope={invocation:'offline',iteration:1,primaryHttpPort:18001,primaryRtspPort:18554,recordingSha256:h};
    const locator=digest('duration-offline-1');
    const pub={sourceId:'duration-offline-1',active:true,hasDescriptor:true,hasVideo:true,hasAudio:true,created:201,deleted:200,absent:404,
      first:{videoPackets:1,bytes:100,frames:1,audioPackets:1,audioBytes:20,clock:0.1},
      progress:{videoPackets:4,bytes:380,frames:3,audioPackets:7,audioBytes:166,clock:0.3},
      tracks:[{kind:'video',codec:'video/h264',state:'live',mid:'0'},{kind:'audio',codec:'audio/opus',state:'live',mid:'1'}],
      returned:{peer:'closed',audio:'closed',tracks:['ended','ended']}};
    const av={complete:true,returned:'closed',signal:{closed:true,windows:[0.1,0.2].map(time=>({time,match:true,muted:false}))},
      first:{decoded:1,videoReceived:2,videoInBytes:200,receivedAudio:100,audioReceived:1,audioInBytes:10},
      progress:{decoded:3,videoReceived:6,videoInBytes:570,receivedAudio:340,audioReceived:3,audioInBytes:26}};
    const input={id:'SRC-005',role:'operator',result:'PASS',oracleSha256:h,error:{emptyLocatorWrites:0},
      boundary:{disabled:{source:true,view:true}},normal:{kind:'webrtc',saved:{sourceId:'91',viewId:'91',viewSource:'91',kind:'webrtc',enabled:true,locatorSha256:locator},
        registered:{id:'91',sourceDigest:h,viewDigest:h,mutations:[
          {method:'POST',route:'/ops/api/sources'},{method:'POST',route:'/ops/api/views'},{method:'PUT',route:'/ops/api/sources/91'}]},
        locatorSha256:locator,primaryHttp:'http://127.0.0.1:18001',primaryRtsp:18554,retirement:[{status:200,alias:h}],
        video:{observed:{frames:10,mediaTime:1,next:{frames:12,mediaTime:1.1},width:320,height:180},pair:{decoded:10,received:30,aliasSha256:h},sessionStatus:200,health:{sourceId:'91',status:'live'},
          created:1,returned:{status:200,staleIceStatus:404,deleteRequested:true},av},publisher:pub}};
    for(const id of ['SRC-005','MEDIA-004','MEDIA-009']){
      for(const edit of [x=>delete x.publisher.first,x=>delete x.publisher.progress,x=>delete x.publisher.tracks,
          x=>x.publisher.tracks[1].mid='0',x=>x.publisher.progress.frames=1,x=>x.video.av=true,
          x=>x.video.av.complete=false,x=>x.video.av.returned='running',x=>x.video.av.progress.decoded=1,
          x=>x.video.av.signal.windows.pop(),x=>x.publisher.progress.audioPackets='7']){
        const bad=structuredClone(input);edit(bad.normal);
        assert.throws(()=>compare(id,[bad],scope,new Set()),/publisher/);
      }
      const seen=new Set();compare(id,[input],scope,seen);assert.throws(()=>compare(id,[input],scope,seen));
      const changed=structuredClone(input);changed.normal.video.health.sourceId='other';assert.throws(()=>compare(id,[changed],scope,new Set()));
      changed.normal.video.health.sourceId='91';changed.normal.publisher.returned.tracks.pop();assert.throws(()=>compare(id,[changed],scope,new Set()));
    }
    const whep=structuredClone(input),n=whep.normal;
    whep.id='SRC-004';delete n.publisher;
    n.kind=n.saved.kind='whep';
    n.locatorSha256=n.saved.locatorSha256=digest(n.primaryHttp+'/whep?file=sample_h264_video_only.mp4&owner=duration-offline-1');
    n.rtp={pad:'src_0',payload:117,clock:90000,media:'video',encoding:'H264',sample:'video/h264',view:'91',alias:h,
      sourceSha256:digest('[whep-source] negotiated pad=src_0 payload=117 clock=90000 media=video encoding=H264')};
    for(const id of ['SRC-004','MEDIA-010']){
      compare(id,[whep],scope,new Set());
      for(const change of [x=>delete x.rtp,x=>x.rtp.media='audio',x=>x.rtp.payload=103,x=>x.rtp.view='92',
          x=>Object.assign(x.video.observed,{frames:'12',mediaTime:'12',next:{frames:'9',mediaTime:'9'}}),
          x=>x.video.observed.next.frames=10,x=>x.video.observed.next.mediaTime=1,x=>x.video.pair.aliasSha256=digest('foreign')]){
        const bad=structuredClone(whep);
        change(bad.normal);
        assert.throws(()=>compare(id,[bad],scope,new Set()),/negotiated video|frame progress/);
      }
    }
  });

  test('search steps, eviction response and playback must resolve to the selected recording',async()=>{
    const {verifyStoredCases,compareDurationScreenCases:compare}=await import('./current_feature_registry.mjs');
    for(const key of ['VMS-SEARCH','VMS-SEARCH-DETAIL']){
      const page=key==='VMS-SEARCH';
      const {scope,rows}=searchSamples(key,'offline',digest('recording'));
      const check=({scope,rows})=>{
        const files=new Map(),raws={},prefix='VMS-BUNDLE/invocation/';
        function add(name,value,bind=true){
          const raw=Buffer.from(typeof value==='string'?value:JSON.stringify(value));
          files.set(prefix+name,raw);
          if(bind)raws[name]=digest(raw);
        }
        const source={commit:'offline',tree:'offline'};
        const input={anchor:scope.anchor,segment:scope.segment,sha256:scope.recordingSha256};
        add('recording-before-start.json',input);
        add((page?'search':'detail')+'-before-cleanup.json',{source,cleanupPending:true,cases:rows});
        if(page)for(const [i,{normal,error,boundary}] of rows.entries())add('search-step-'+i+'.json',{normal,error,boundary});
        else add('search-detail-expiry.jsonl',scope.expiryLog);
        for(const file of page?rows.flatMap(r=>r.boundary.files):rows[0].boundary.captures){
          add(file.file,file.file,false);
          if(page || file.bounds)add(file.file+'.json',page?file:file.bounds,false);
        }
        add('configuration.json',{selection:'--search',auth:'auto',serverPid:100,ids:['VMS-SEARCH','VMS-SEARCH-DETAIL'],
          observationInputs:raws,httpPort:scope.httpPort,recordingInput:input},false);
        const receipt={...source,id:key,cases:rows,configuration:digest(files.get(prefix+'configuration.json')),invocationId:'invocation'};
        const checks=Object.fromEntries(['normal','error','boundary'].map(k=>[k,{observed:JSON.stringify(rows.map(r=>({id:r.id,observed:r[k]})))}]));
        verifyStoredCases(receipt,{checks},f=>files.get(f));
      };
      check({rows,scope});compare(key,rows,scope,new Set());
      const changes=page?[
        [a=>a.boundary.files[3].view.row.clear=false,/row obscured/],
        [a=>a.boundary.files[4].view.heading.text='9002',/search caption/],
        [a=>a.boundary.files[2].contrast[0]=0,/blank search text/],
        [a=>a.boundary.pages[1].nextCursor='unrelated',/navigation/],
        [a=>a.boundary.pages[1].applied=a.boundary.pages[1].applied.replace('track-pages','track-ui'),/applied search/],
        [a=>a.boundary.pages[2].applied=a.boundary.pages[0].applied,/applied search/],
        [a=>a.normal.expected.reverse(),/page order/],
        [a=>a.boundary.pages[1].snapshot=a.boundary.pages[2].snapshot,/navigation/],
        [a=>a.boundary.pages[2].hits.shift(),/visible search page/],
        [a=>a.error.injectedStatus=200,/selection or recovery/],
        [(_,b)=>b.normal.hits[0].id='foreign',/scene result/],
        [(_,b)=>b.normal.decoded.expected=b.normal.decoded.seen.time=1,/selection or recovery/],
        [(_,b)=>b.boundary.files[2].view.id='other',/visible search hit/],
      ]:[
        [a=>delete a.boundary.captures[0].bounds,/missing detail bounds/],
        [a=>a.boundary.captures[0].bounds.video.bottom=1200,/include the player/],
        [a=>a.normal.second.range='bytes 200-1/50',/byte range/],
        [a=>a.normal.first.seekUrl=a.normal.first.seekUrl.replace('limit=50','limit=20'),/wrong search limit/],
        [a=>a.normal.first.seekUrl=a.normal.first.seekUrl.replace('Unplaced=false','Unplaced=true'),/wrong search includeUnplaced/],
        [a=>a.normal.first.seekUrl+='&foreign=1',/unexpected search parameter/],
        [a=>a.normal.second.before.time=1,/decoded hit/],
        [a=>a.error.recovery.href='/ops/search',/wrong search logout/],
        [a=>a.error.recovery.label='Reopen with current permissions',/wrong search logout/],
        [a=>a.error.recovery.warning='Access changed or could not be verified.',/wrong search logout/],
        [a=>a.error.expiry.issued[1]=a.error.expiry.snapshotId,/reused search snapshot/],
        [a=>a.error.missing.playable=true,/missing original/],
        [a=>a.error.missing.requested.push(a.error.missing.derived),/replacement/],
        [a=>a.error.restored.before.frames=0,/decoded hit/],
        [a=>a.boundary.filtered.noSource=false,/unreleased search/],
        [a=>a.error.expiry.elapsedMs=300000,/eviction/],
        [a=>a.error.logout=403,/logout/],
        [(_,b)=>b.error.pop(),/viewer refusal/],
        [(_,b)=>b.role='admin',/search roles/],
        [(_,b,s)=>s.expiryLog=s.expiryLog.replace('finished','failed'),/wrong search body/],
        [(_,b,s)=>s.expiryLog=s.expiryLog.replace('"status":410','"status":200'),/wrong search response/],
        [(_,b,s)=>s.expiryLog=s.expiryLog.replace('"plays":0','"plays":1'),/replacement-playback/]
      ];
      for(const [change,reason] of changes){
        const x=structuredClone({rows,scope});
        change(...x.rows,x.scope);
        assert.throws(()=>check(x),reason);
        assert.throws(()=>compare(key,x.rows,x.scope,new Set()),reason);
      }
    }
  });

  test('duration POST recovery binds admitted events and actual video across a failed endpoint',async()=>{
    const {compareDurationDelivery:compare}=await import('./current_feature_registry.mjs');
    const dir='media_server_evtpost-12-34.suffix',name='soak-1-event-post-recovery',request='evtpost-12-34-dispatch-1';
    const summary={ports:{http:8010,rtsp:8551},storageEvidence:{pid:345}};
    const ledger=new Map(),write=(k,v)=>ledger.set(dir+'/'+k,Buffer.isBuffer(v)?v:Buffer.from(typeof v==='string'?v:JSON.stringify(v)));
    const frames=[1,2,3,4].map((n,i)=>{
      const data=Buffer.from([255,216,n,255,217]);write('media/00'+n+'.jpg',data);
      return {frame:n,savedMs:[100,132,133,150][i],bytes:data.length,sha256:digest(data)};
    });
    const step={receivedCount:4,mode:'recovery',file:'imports/va_tracking_event_1280x720_30fps_h264.mp4',httpBase:'http://127.0.0.1:8010',
      recoveryMedia:{invocation:'offline',case:name,pid:345,port:8551,frames,decoded:72}};
    const row={step:name,invocationId:'offline',sourceSha256:{},observed:{receivedCount:4,deliveryDirectory:dir}};
    const records=[],receipts=[],responses=[],events=[];
    for(let i=1;i<=4;i++){
      const obj={trackId:1,classId:2,class:'person'},ruleId=String(i),time=121,eventId='evt_'+time+'_'+i,httpStatus=i===4?204:500;
      records.push({receivedMs:130+i,path:'/flaky',body:JSON.stringify({eventId,timestampMs:time,source:{key:'k',clientId:'c',pts:99},
        rule:{id:ruleId},object:obj})});
      receipts.push({receivedOrdinal:i,requestIds:[request],eventIndex:i,eventId,receivedMs:130+i,ruleId,pts:99,endpoint:'/flaky',httpStatus});
      events.push({ruleId,object:{trackId:1,classId:2,label:'person'},action:{post:{url:'http://127.0.0.1:8011/flaky'}}});
      responses.push({eventId,httpStatus});
    }
    write('dispatch-1.json',{case:name,requestId:request,startedMs:119,endedMs:125});
    write('dispatch-1.body',{result:{sourceKey:'k',context:{clientId:'c'},pts:99},events});
    write('received.ndjson',records.map(x=>JSON.stringify(x)).join('\n'));
    responses[0].sentMs=134;
    responses[0].heldFrames=frames.slice(1,3).map(({frame,savedMs,sha256})=>({frame,savedMs,sha256}));
    write('case.txt',name+'\n');
    const check=()=>{
      write('received.ndjson.responses',responses.map(x=>JSON.stringify(x)).join('\n'));
      write('summary.json',step);write('delivery-binding.json',{requests:[request],errors:[],receipts});
      const files=new Map([...ledger].map(([k,b])=>[k,digest(b)]));
      row.sourceSha256={case:files.get(dir+'/case.txt'),summary:files.get(dir+'/summary.json')};
      compare(row,summary,k=>ledger.get(k),files,new Set());
    };
    check();receipts[1].eventIndex=1;assert.throws(check,/accepted event/);receipts[1].eventIndex=2;
    const held=frames.splice(1,2);assert.throws(check,/missing concurrent recovery video/);frames.splice(1,0,...held);
    responses[0].sentMs=132;assert.throws(check,/during failed POST/);responses[0].sentMs=134;
    frames[1].savedMs=130;assert.throws(check,/during failed POST/);frames[1].savedMs=132;
    responses[0].heldFrames.reverse();assert.throws(check,/held frame differs/);responses[0].heldFrames.reverse();
    write('media/002.jpg',Buffer.from('other'));assert.throws(check,/unsealed delivery source/);
  });

  test('duration screen conditions cite their own UI and retain direct runtime samples',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    // 같은 실행기의 Python 세션 회수·상태 투영을 호출한다. HTTP 경계만 메모리 응답이다.
    const produced=execFileSync('python3',['-B','-c',String.raw`
import json, os
from collections import defaultdict
import duration_observations as d
zero = defaultdict(int)
def request(method, route):
    if route == "/webrtc/session":
        return 200,json.dumps({"sessionId":str(iteration),"offer":"v=0\r\nm=video 9 RTP/AVP 96\r\n"}).encode()
    if method == "DELETE":
        deleted.add(route)
        return 200,b'{"ok":true}'
    if route.endswith("/ice"):
        if route == "/webrtc/session/"+str(iteration)+"/ice" and route[:-4] not in deleted:
            return 200,b'{"candidates":[]}'
        return 404,b"unknown source session" if route.startswith("/whip/") else b"unknown session"
    if route.endswith("/runtime/status"):
        result={"ok":True,"sourceLifecycle":{"idle":True,"clientSessionAliases":0,"activePublishSources":0,"activeMetadataClients":0},
                "debugCounters":{},"sessionManager":{},"webrtcHttp":{"metadataDataChannel":{"sessions":[]},"publishSources":[],"metadataSideChannel":{}},"analysisMatching":{}}
        result["sourceLifecycle"].update(dict.fromkeys("activeSessions resourceActiveSessions resourceActiveStreams registryActiveStreams activeAnalysisTaps httpEgressSessions whipPublishSessions".split(),0))
        result["debugCounters"].update(dict.fromkeys("sharedStreamSubscriberAddedCount sharedStreamSubscriberRemovedCount analysisTapCreatedCount analysisTapAttachedCount analysisTapDetachedCount".split(),0))
    elif route.endswith("/source-health"):
        result={"ok":True,"schema":"media-server.ops.source-health.v1","status":"source-health",
                "sourceHealth":[{"sourceId":"1","status":"offline","reason":"no-subscriber",
                                 "checkedAt":"2026-01-01T00:00:0%d.123Z"%next(times)}],
                "summary":dict(total=1,offline=1,live=0,connecting=0,stale=0,unknown=0)}
        result["generatedAt"]=result["sourceHealth"][0]["checkedAt"]
    else:
        result={"enabled":True,"sentCount":iteration,"enqueuedCount":iteration,"storedCount":iteration}
    return 200,json.dumps(result).encode()
# 누락 카운터는 실제 응답에서 거부한다. 여기서만 모의 응답에 필수 0 값을 채운다.
orig=d.counters
def fields(data,names):
    return orig({**dict.fromkeys(names.split(),0),**data},names)
d.counters=fields
deleted=set()
times=iter(range(4))
for iteration in (1,2):
    d.observe_iteration("offline",iteration,os.getpgrp(),12345,request)
`],{cwd:path.join(projectRoot,'scripts/internal'),encoding:'utf8'}).trimEnd().split('\n')
      .map(line=>JSON.parse(line.slice('duration-cycle '.length)));
    const pid=produced[0].pid;
    const first=produced[0].entry[0];
    produced[0].handoffs=[{owner:'integrated-smoke',pid,invocation:'offline',httpBase:'http://127.0.0.1:12345',
      path:first.route,idleGraceMs:10000,logicalAt:10,idleAt:10,samples:[{...first.sourceLifecycle,pid,http:200,
        elapsedMs:10,dataChannels:0,sha256:first.sha256,activity:first.debugCounters}]}];
    const storageEvidence={pid,cycles:2,hashes:{}};
    const returns=produced.map((cycle,i)=>{
      const file='storage/idle-'+(i+1)+'.json';
      const raw=Buffer.from(JSON.stringify({pid,monotonicNs:Number(cycle.finishedNs)+10,
        'event-post':{enabled:true,sentCount:i+2},'event-storage':{...cycle.state.storage,enqueuedCount:i+2,storedCount:i+2}}));
      storageEvidence.hashes[file.slice(8)]=digest(raw);
      return [file,raw];
    });
    for(const id of ['EVT-024','CLIENT-019']){
      const def=defs.find(d=>d.id===id);
      const receipt={id,commit:'a',tree:'b',area:'30min'};
      const checks={normal:{},error:{expected:def.expect.error},boundary:{expected:def.expect.boundary}};
      const uiObservations=Buffer.from(JSON.stringify({checks:{normal:{observed:'viewport'},
        boundary:{observed:'screen'},error:{observed:'excluded'}}}));
      const uiReceipt={...receipt,area:'actual-ui',observations:{sha256:digest(uiObservations)}};
      const sample={state:'idle',http:'200',curlExit:0,bytes:100,invalid:[],missing:[],responseSha256:sha256,
        fields:{activeSessions:0,resourceActiveStreams:0,registryActiveStreams:0,activeAnalysisTaps:0,
          egressSessions:0,publishSessions:0,publishSources:[]}};
      const steps=['va-events','event-post-schema','event-post-recovery','redaction','runtime-idle'];
      const iterations=[1,2].map(iteration=>({iteration,cases:steps.map(suffix=>({
        caseId:'soak-'+iteration+'-'+suffix,result:'pass'}))}));
      const ledger={schema:'media-server.predev-soak-iteration-ledger.v1',source:'explicit-step-ledger-not-max-inference',
        iterations,observedIterations:iterations.length};
      const delegatedSteps=[...iterations.flatMap(row=>row.cases.map(({caseId:name,result})=>({name,result}))),
        {name:'main-runtime-idle',result:'pass'}];
      const supervision={area:'30min',raw:JSON.stringify({delegatedSteps,storageEvidence,iterationEvidence:{ledger}})};
      const refs=attachMeasurementReferences({featureId:id,checks,invocationId:'offline'},def,'30min',{receipt,uiReceipt,uiObservations});
      let frames=12;
      const side={forward:2,reverse:1,any:3};
      const measure=(mutate=()=>{},owner=def,area='30min',extra=false,draft=refs)=>{
        const logs=new Map(returns),values=[],sources=[];
        for(const [i,{name}] of delegatedSteps.entries()){
          if(name.endsWith('runtime-idle')){
            const file=name.replaceAll('-','_')+'.ndjson';
            const text=JSON.stringify({...sample,monotonicNs:i+1});
            logs.set(file,Buffer.from(text));values.push(text);
            sources.push({file,lines:[1,1],sha256:digest(logs.get(file))});continue;
          }
          const file='measurements/'+name+'.json';
          const observed=name.endsWith('va-events')?{tracking:{decodedFrames:frames},analyzedPackets:2,
            directions:{edge:0,left:side,right:side}}:name.endsWith('redaction')?
            {overlay:{decodedFrames:1,analyzedPackets:2,jpegBytes:700},liveSeconds:3,fail:0}:
            {before:{failedCount:0,sentCount:0},after:{failedCount:1,sentCount:2},receivedCount:5,
              flakyReceived:4,schemaSha256:sha256};
          const row={schema:'media-server.longrun-step-measurements.v1',step:name,fixture:false,
            sourceSha256:{live:sha256,stdout:sha256,case:sha256,summary:sha256},invocationId:'offline',observed};
          if(name.endsWith('va-events'))observed.cycle=structuredClone(produced[Number(name.split('-')[1])-1]);
          mutate(row);
          if(observed.cycle)row.sourceSha256.cycle=digest(JSON.stringify(observed.cycle));
          const bytes=Buffer.from(JSON.stringify(row));
          logs.set(file,bytes);
          if(name.endsWith('va-events') && frames!==null){
            if(observed.cycle){
              values.push(observed.cycle);
              sources.push({file,path:['observed','cycle'],sha256:digest(bytes)});
            }
            values.push(frames);
            sources.push({file,path:['observed','tracking','decodedFrames'],sha256:digest(bytes)});
            if(extra){
              values.push(observed.analyzedPackets);
              sources.push({file,path:['observed','analyzedPackets'],sha256:digest(bytes)});
            }
          }
        }
        if(extra){
          const file='other.json',bytes=Buffer.from('{"status":"ok"}');
          logs.set(file,bytes);
          sources.push({file,path:['status'],sha256:digest(bytes)});
          values.push('ok');
        }
        draft.checks.normal={...draft.checks.normal,sources,observed:JSON.stringify(values)};
        compareChecks(name=>logs.get(name),new Map([...logs].map(([k,b])=>[k,digest(b)])),{...draft,featureId:owner.id},{...supervision,area},owner);
      };
      for(const other of defs)for(const area of other.areas.filter(a=>a.endsWith('min'))){
        const {durationProducer}=executionRequirement({id:other.id,definition:other},area);
        if(['MEDIA-004','VMS-SEARCH-DETAIL'].includes(other.id)){
          assert.match(durationProducer,/owned duration screen/);
          assert.throws(()=>measure(undefined,other,area),/fixed screen runtime/);
        }
        if(durationProducer===null){
          for(const extra of [true,false])assert.throws(()=>measure(()=>{},other,area,extra),/missing feature measurement/);
        }
        if(id==='EVT-024' && /^(GET |owned WebRTC )/.test(durationProducer)){
          const expected=expectationsForArea(other,area);
          const draft={area,featureId:other.id,invocationId:'offline',checks:{normal:{expected:expected.normal}}};
          for(const kind of ['error','boundary']){
            const source=uiOwnedConditions(other).includes(kind)?'actual-ui':'stabilization';
            const observed=source+' '+kind;
            draft.checks[kind]={expected:expected[kind],observed,supplements:[
              {id:other.id,kind,area:source,observed,observationsSha256:digest(observed)}]};
          }
          measure(undefined,other,area,false,draft);
          assert.throws(()=>measure(r=>{
            if(r.step==='soak-1-va-events')delete r.observed.cycle;
          },other,area,false,draft),/missing operation cycle/);
          if(other.id==='SRC-012'){
            // HTTP 원문과 회차 지문을 함께 갱신해도 다른 스냅샷의 시각을 사용할 수 없다.
            for(const phase of ['before','after'])for(const change of [
              a=>a.generatedAt='2011-01-01T00:00:00.000Z',a=>a.generatedAt='2030-01-01T00:00:00.000Z',
              a=>delete a.generatedAt,a=>a.sourceHealth[0].checkedAt=a.generatedAt.replace('.123','.124'),
              a=>a.generatedAt=a.sourceHealth[0].checkedAt='2026-02-30T00:00:00.000Z']){
              assert.throws(()=>measure(r=>{
                if(r.step!=='soak-2-va-events')return;
                const c=r.observed.cycle,h=c.sourceHealth[phase],doc=JSON.parse(h.raw);
                change(doc);h.raw=JSON.stringify(doc);
                if(phase==='before')c.state.responseSha256['/ops/api/source-health']=c.requests[2].sha256=digest(h.raw);
                else h.sha256=digest(h.raw);
              },other,area,false,draft),/different source health snapshot/);
            }
            for(const change of [v=>v.role='viewer',v=>delete v.after,v=>v.after.monotonicNs=v.before.monotonicNs,
              v=>{const a=JSON.parse(v.after.raw);a.sourceHealth[0].sourceId='11';v.after.raw=JSON.stringify(a);v.after.sha256=digest(v.after.raw);},
              v=>{v.after.raw=v.before.raw;v.after.sha256=digest(v.after.raw);}]){
              assert.throws(()=>measure(r=>{if(r.step==='soak-2-va-events')change(r.observed.cycle.sourceHealth);},other,area,false,draft),/health/);
            }
          }
          const replaced=structuredClone(draft);
          replaced.checks.error.sources=draft.checks.normal.sources.slice(-1);
          replaced.checks.error.observed=JSON.stringify([JSON.parse(draft.checks.normal.observed).at(-1)]);
          assert.throws(()=>measure(undefined,other,area,false,replaced),/missing matching UI observation: error/);
          if(!uiOwnedConditions(other).length && other.areas.includes('stabilization')){
            const raw=Buffer.from(JSON.stringify({checks:{normal:{observed:'initial'},error:{observed:'refused'},boundary:{observed:'returned'}}}));
            const receipt={id:other.id,area,commit:'offline',tree:'fixture'};
            const baseline={...receipt,area:'stabilization',observations:{sha256:digest(raw)}};
            const link=stabilizationReceipt=>attachMeasurementReferences({area,invocationId:'offline',checks:{normal:{expected:expected.normal},error:{expected:other.expect.error},
              boundary:{expected:other.expect.boundary}}},other,area,{receipt,stabilizationReceipt,stabilizationObservations:raw});
            assert.throws(()=>link({...baseline,commit:'other'}),/foreign duration baseline/);
            const linked=link(baseline);
            assert.equal(linked.checks.error.observed,'refused');
            assert.equal(linked.checks.boundary.observed,'returned');
            measure(undefined,other,area,false,linked);
          }
          draft.checks.boundary.supplements[0].id='unrelated';
          assert.throws(()=>measure(undefined,other,area,false,draft),/missing matching UI observation: boundary/);
        }
      }
      for(const [step,edit,reason] of [['redaction',r=>r.invocationId='other',/foreign duration sample/],
        ['event-post-schema',r=>r.fixture=true,/foreign duration sample/],
        ['event-post-recovery',r=>r.observed.after.failedCount=0,/missing failed delivery before recovery/],
        ['redaction',r=>r.observed.overlay.jpegBytes=0,/missing live overlay/],
        ['va-events',r=>r.observed.directions.edge=1,/missing direction controls/]])
        assert.throws(()=>measure(row=>{if(row.step==='soak-1-'+step)edit(row);}),reason);
      measure();
      for(const [change,reason] of [
        [v=>delete v.cycle,/missing operation cycle/],
        [v=>v.cycle.invocation='old',/foreign or missing/],
        [v=>v.cycle=structuredClone(produced[0]),/foreign or missing/],
        [v=>v.cycle.requests[1].route='/lab/runtime/status',/targeted status/],
        [v=>v.cycle.session.ownerSha256=produced[0].session.ownerSha256,/invalid codec owner/],
        [v=>v.cycle.session.steps.at(-1).status=200,/invalid codec lifecycle/],
        [v=>v.cycle.state.storage.storedCount=100,/inconsistent cumulative/],
        [v=>v.cycle.state.post.sentCount=3,/per-cycle/],
        [v=>v.cycle.pid++,/changed cycle owner/],
        [v=>v.cycle.startedNs=produced[0].startedNs,/out of order/],
      ])assert.throws(()=>measure(r=>{if(r.step==='soak-2-va-events')change(r.observed);}),reason);
      const [held]=returns.splice(0,1);
      assert.throws(measure,/missing cycle return/);returns.unshift(held);
      const link=refs.checks.boundary.supplements[0];
      for(const patch of [{kind:'normal'},{area:'stabilization'},{id:'other'},{observed:'other'}]){
        refs.checks.boundary.supplements=[{...link,...patch}];assert.throws(measure,/missing matching UI observation: boundary/);
      }
      refs.checks.boundary.supplements=[link];
      refs.checks.boundary.sources=refs.checks.normal.sources;assert.throws(measure,/missing matching UI observation: boundary/);
      delete refs.checks.boundary.sources;
      if(id==='EVT-024'){
        sample.fields.activeAnalysisTaps=1;
        assert.throws(measure,/runtime drift/);
      }else{
        frames=0;assert.throws(measure,/no decoding/);
        frames=null;assert.throws(measure,/no decoding/);
      }
    }
  });

  test('supervision ties the build to the actual return and keeps failure, skip and independent approval separate',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    let def=defs.find(d=>d.id==='SAFE-201');
    const id='longrun-rejection-contract',file='feature-gates-52-'+id+'.log';
    const command='node --test --test-reporter=tap --test-name-pattern=independent 120-minute reservation scripts/internal/validation_scope.test.mjs';
    const title='independent 120-minute reservation, dispatch and final area readback agree on one offline fixture';
    const phases=['preflight','build','seed','start-server','integrated-smoke','soak-case-loop','runtime-idle','cleanup','report']
      .map((id,n)=>[id,n===4?'FAIL':n===5||n===6?'not-run':'PASS']);
    const sample={fixture:true,first:'fixture-integrated-smoke',exit:1,phases,
      rejected:['reservation','failed','unconfirmed-cleanup','lost-approval','wrong-candidate','changed-bytes','residual','storage-substitution']};
    const gate={id,command,logPath:file,exitCode:0,status:'PASS',actualExitCode:0,durationMs:1};
    const buildSha256=digest('offline'),invocationId='supervised-offline';
    const stages=['preflight','build','feature-gates','cleanup'].map((id,n)=>({
      id,status:'PASS',exitCode:0,startedAt:new Date(n).toISOString(),endedAt:new Date(n+1).toISOString(),durationMs:1}));
    Object.assign(stages[1],{actualExitCode:0});
    Object.assign(gate,{startedAt:stages[2].startedAt,endedAt:stages[2].endedAt});
    Object.assign(stages[2],{checks:[gate],command:'1 current feature commands'});
    const summary={invocationId,suite:'stabilization',result:'PASS',releaseVerified:false,firstFailure:null,failures:[],
      uiBuildBinding:{buildSha256},stages,cleanup:{status:'PASS',childCleanupVerified:true,temporaryArtifactsRemoved:true}};
    function read(change){
      const row=structuredClone(sample),owner=structuredClone(summary);
      change(row,owner);
      const text='# longrun-contract-only '+JSON.stringify(row)+'\nok 1 - '+title;
      const raw=Buffer.from(JSON.stringify(owner)),sha256=digest(text);
      const checks=Object.fromEntries(['normal','error','boundary'].map(kind=>[kind,{expected:def.expect[kind],
        sources:[{file,sha256,lines:[1,2]}],observed:JSON.stringify([text])}]));
      checks.normal.supervision=[{source:{file:'summary.json',sha256:digest(raw),path:['uiBuildBinding','buildSha256']},observed:buildSha256}];
      compareChecks(()=>Buffer.from(text),new Map([[file,sha256]]),{featureId:def.id,invocationId,area:'stabilization',checks},
        {area:'stabilization',raw,sha256:digest(raw)},def);
    }
    read(()=>{});
    def=defs.find(d=>d.id==='SAFE-212');
    read(()=>{});
    assert.throws(()=>read((s,o)=>o.invocationId='other'),/supervised stabilization/);
    assert.throws(()=>read((s,o)=>o.cleanup.temporaryArtifactsRemoved=false),/supervised stabilization/);
    assert.throws(()=>read((s,o)=>o.stages.splice(0,2)),/missing supervised stage/);
    assert.throws(()=>read((s,o)=>delete o.stages[1].startedAt),/invalid measured stage order/);
    assert.throws(()=>read((s,o)=>o.stages[1].durationMs=86400000),/invalid measured stage/);
    assert.throws(()=>read((s,o)=>o.stages[2].checks[0].endedAt=o.stages[3].endedAt),/gate time/);
    assert.throws(()=>read((s,o)=>o.stages[2].durationMs=0),/gate measurements/);
    assert.throws(()=>read(s=>s.phases[6][1]='PASS'),/changed failure order/);
    assert.throws(()=>read(s=>s.rejected.pop()),/storage-substitution/);
  });

  test('each native action replays registered completion even after rehashing the wrong observation',async()=>{
    for(const caseId of ['RULE-002','RULE-092']){
      const item=registeredExactCase(caseId),primary=item.workflow.primaryControl;
      const action=item.actions.find(a=>a.actionId===item.oracle.primaryActionId);
      const {actionId,semanticCompletion:completion}=action;
      const correlationId=completion.correlationId;
      const observation=caseId==='RULE-002'?{actual:{exists:true,visible:true,recordCount:1,collectionKey:'rules',
        rendered:{rowCount:1,cellCount:6,labels:['ID','구분','종류','대상','조건','작업'],text:'9201 이벤트 감지 사람 기본 이벤트'}}}:
        {beforeSnapshots:{},snapshots:{
          '#opsRulesStatus':{selector:'#opsRulesStatus',text:'저장 전 검증 실패'},
          '#opsRulesReviewConflictDetail':{selector:'#opsRulesReviewConflictDetail',text:'이미 사용 중'}},
        rejectedActionReadback:{schema:'media-server.v390-ui-rejected-action-readback.v1',fixtureId:'9201',method:'POST',
          endpoint:'/lab/analysis/rules',httpStatus:400,errorMatched:true,registryUnchanged:true,beforeCount:1,afterCount:1}};
      const {scopeReadback}=await scopedPanelFixture(caseId);
      const check=()=>verifyPrimaryAction(item,{caseId,actionId,route:primary.route,role:primary.accountRole,
        observed:{scopeReadback,action:{actionId,actionKind:action.kind,controlSelector:primary.selector,correlationId},
        semanticReadback:{schema:'media-server.v390-ui-semantic-readback.v2',identity:completion.readback.identity,
          expectedBehaviorSha256:completion.expectedBehaviorSha256,correlationId,actionId,observationSource:'browser-dom',
          selector:primary.selector,observation,observationSha256:domSnapshotDigest(observation)}}});
      check();
      if(caseId==='RULE-002'){
        observation.actual.visible=false;
        assert.throws(check,/missing rendered catalog/);
        observation.actual.visible=true;
        const {rendered}=observation.actual;
        const {text}=rendered;
        for(const phrase of ['감지','기본 이벤트']){
          rendered.text=text.replace(phrase,'표시');
          assert.throws(check,/wrong rendered catalog fields/);
        }
        rendered.text=text;
        rendered.rowCount=2;
        assert.throws(check,/missing rendered catalog/);
      }else{
        observation.rejectedActionReadback.errorMatched=false;
        assert.throws(check,/missing duplicate rejection/);
        observation.rejectedActionReadback.errorMatched=true;
        observation.beforeSnapshots=structuredClone(observation.snapshots);
        assert.throws(check,/semantic-readback-observation-mismatch/);
      }
    }
  });

  test('each native action has one effective control, readback, correlation and cleanup',()=>{
    const items=JSON.parse(fs.readFileSync(path.join(projectRoot,'test/fixtures/v390_ui_native_exact_cases.json'))).cases;
    for(const item of items){
      verifyPrimaryAction(item);
      for(const mutate of [x=>x.workflow.primaryControl.selector='#foreign-control',x=>x.workflow.cleanup=[],
        x=>x.oracle.primaryActionCorrelationId='foreign',x=>x.workflow.independentReadback={},x=>x.workflow.cleanup=[{}],
        x=>x.workflow.primaryControl.accountRole='unbound',x=>x.workflow.primaryControl.route='/other',
        x=>x.actions.find(a=>a.actionId===x.oracle.primaryActionId).submitSelector='#other']){
        const copy=structuredClone(item);mutate(copy);assert.throws(()=>verifyPrimaryAction(copy),item.caseId);
      }
    }
  });

  test('rule numeric controls reject wrong targets, partial limits, writes and missing restoration',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    for(const [id,target] of Object.entries(ruleControls).filter(([,t])=>t.kind==='numeric-validation')){
      const def=defs.find(f=>f.id===id);
      requireRuleControl(def.uiCases.find(c=>c.id===id));
      const fields=numericRuleFields(id);
      assert.equal(fields.length,target.fields.length);
      if(['RULE-085','RULE-089'].includes(id))assert.deepEqual(fields[0].invalid,['-1','2.5']);
      const rows=fields.map(({selector,original,min,max,step,invalid,label})=>{
        const sample=(value,valid)=>({value,min,max,step,valid});
        return {selector,original,accepted:[min,...(max?[max]:[])].map(v=>sample(v,true)),
          denied:invalid.map(v=>({...sample(v,false),visible:true,label:v==='2.5'?label+'은(는) 정수여야 합니다.':label})),requests:[],restored:sample(original,true)};
      });
      checkControlObservation(id,rows);
      for(const mutate of [x=>x.pop(),x=>x[0].denied.pop(),x=>x[0].denied[0].label='other',
        x=>x[0].requests.push('PUT'),x=>x[0].restored.value='-1',x=>x[0].selector='#wrong',
        x=>x.at(-1).accepted.pop(),x=>x.at(-1).denied[0].valid=true]){
        const copy=structuredClone(rows);mutate(copy);assert.throws(()=>checkControlObservation(id,copy),id);
      }
      const wrong=structuredClone(registeredExactCase(id));
      wrong.workflow.inputs.find(x=>x.kind==='reversible-fixture-record').actualValue={id:'unrelated'};
      assert.throws(()=>numericRuleFields(id,wrong));
    }
  });

  test('registered rule controls require the correct role, actual VA input and visible persisted categories',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    for(const id of ['RULE-017','RULE-033']){
      const owner=defs.find(d=>d.id===id).uiCases.find(c=>c.id===id);
      requireRuleControl(owner);
      for(const patch of [{observation:undefined},{role:'viewer'},{control:'#other'},
        {observation:{...owner.observation,selector:'#opsEventRuleIdInput'}}])
        assert.throws(()=>requireRuleControl({...owner,...patch}));
    }
    const html='<input id="opsVaRuleIdInput" type="hidden" /><span id="opsVaRuleIdDisplay" data-generated-id="va-rule">';
    const target={count:1,labels:1,hidden:true,generated:true};
    assert.deepEqual(generatedIdFields(html),target);
    for(const bad of [html+html,html.replace('hidden','text'),html.replace('VaRule','EventRule'),'<script>'+html+'</script>'])
      assert.notDeepEqual(generatedIdFields(bad),target);
    const field={selector:'#opsVaRuleIdInput',display:'#opsVaRuleIdDisplay',count:1,labels:1,tag:'INPUT',type:'hidden',
      visible:false,editable:false,generated:'va-rule',labelEditable:false,labelTag:'SPAN',sameControl:true};
    checkControlObservation('RULE-017',field);
    for(const change of [{visible:true},{selector:'#opsEventRuleIdInput'},{editable:true},{sameControl:false}])
      assert.throws(()=>checkControlObservation('RULE-017',{...field,...change}));
    const id='RULE-033',input=registeredExactCase(id).workflow.inputs.find(i=>i.kind==='reversible-fixture-record').actualValue;
    const selected={id:input.id,trackingClasses:input.trackingClasses};
    const primary={semanticReadback:{observation:{runtimeMutationReadback:{values:{readback:{selected}}}}}};
    const control={selector:'#opsProfileClassesSummary',fixtureId:input.id,visible:true,selected:input.trackingClasses,
      labels:['사람','차량'],summary:'사람, 차량'};
    checkControlObservation(id,control,primary);
    for(const patch of [{summary:'차량'},{visible:false},{fixtureId:'other'},{selected:[]}]){
      assert.throws(()=>checkControlObservation(id,{...control,...patch},primary));
    }
    assert.throws(()=>checkControlObservation(id,undefined,primary));
    assert.throws(()=>checkControlObservation(id,control,{}));
    selected.trackingClasses=[];assert.throws(()=>checkControlObservation(id,control,primary));
  });

  test('assigned API gate excludes setup logs, foreign responses and incomplete bulk results',()=>{
    const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(f=>f.id==='SRC-013');
    const file='feature-gates-54-ops-source-registry-api.log';
    const gate={id:'ops-source-registry-api',command:fixtureCommand('verify-ops-source-registry-api'),
      logPath:file,status:'PASS',exitCode:0,actualExitCode:0};
    const supervision={area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})};
    const body={ok:true,schema:'media-server.ops.source-health.bulk.v1',operation:'check',status:'source-health-bulk',
      partialFailure:true,requestedCount:2,okCount:1,failCount:1,
      results:[{sourceId:'1',status:'offline',ok:true},{sourceId:'9',ok:false,reason:'not-found',status:'unknown'}]};
    const health={method:'POST',route:'/ops/api/source-health/bulk',role:'admin',status:200,
      request:{operation:'check',sourceIds:['1','9']},observed:body};
    const denied={method:'POST',route:'/ops/api/channels/bulk',status:403,role:'viewer',request:{dryRun:false}};
    const state={sources:['1'],views:['1'],visible:['1']};
    const readback=(patch={},ranges=[['normal',1,1],['error',2,4],['boundary',5,5]],command=gate.command)=>{
      const rows=[health,denied,{bulkStage:'denied',...state},{bulkStage:'restored',...state},health,'ok','done'];
      Object.assign(rows,patch);
      const lines=rows.map(r=>typeof r==='string'?r:JSON.stringify(r));
      const bytes=Buffer.from(lines.join('\n')),sha256=digest(bytes);
      const checks=Object.fromEntries(ranges.map(([kind,a,b])=>
        [kind,{expected:def.expect[kind],sources:[{file,sha256,lines:[a,b]}],
          observed:JSON.stringify([lines.slice(a-1,b).join('\n')])}]));
      const edited={...supervision,raw:JSON.stringify({stages:[{id:'feature-gates',checks:[{...gate,command}]}]})};
      compareChecks(()=>bytes,new Map([[file,sha256]]),{featureId:def.id,area:'stabilization',checks},edited,def);
    };
    readback();
    const padded=[['normal',1,5],['error',1,6],['boundary',1,7]];
    assert.throws(()=>readback({},padded),/one assertion reused/);
    const runtime={role:'admin',method:'GET',status:200,route:'/ops/api/runtime/status',sha256};
    assert.throws(()=>readback({5:runtime,6:{...runtime,route:'/ops/api/source-health'}},padded),/one assertion reused/);
    assert.throws(()=>readback({},undefined,fixtureCommand('verify-auth-users')),/mismatched API invocation/);
    for(const patch of [{0:'server ready'},{0:{...health,route:'/ops/api/channels/bulk'}},{1:{...denied,status:200}},
      {3:{...state,visible:[],bulkStage:'restored'}},{4:{...health,observed:{...body,okCount:2}}}])
      assert.throws(()=>readback(patch));
    const setup='server ready',foreign='feature-gates-34-project-inventory.log',noise='inventory only';
    const logs=new Map([[file,Buffer.from(setup)],[foreign,Buffer.from(noise)]]);
    const refs=[...logs].map(([file,bytes])=>({file,sha256:digest(bytes),lines:[1,1]}));
    const channel=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(f=>f.id==='SRC-015');
    assert.throws(()=>compareChecks(name=>logs.get(name),new Map(refs.map(s=>[s.file,s.sha256])),
      {featureId:channel.id,checks:{normal:{sources:refs,observed:JSON.stringify([setup,noise])}}},supervision,channel),
      /missing response or state/);
  });

  test('source registry edit requires the actual PUT and same-target list before its storage assertion',()=>{
    const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id==='SRC-009');
    const id='ops-source-registry-api',file='feature-gates-54-'+id+'.log';
    const gate={id,logPath:file,command:fixtureCommand('verify-'+id),status:'PASS',exitCode:0,actualExitCode:0};
    const route='/ops/api/sources',source={sourceId:'1',kind:'file',enabled:true,displayName:digest('File Source Updated'),zone:digest('South')};
    const response=(method,path,status,observed)=>({method,route:path,status,observed,role:'admin',
      sha256:digest(JSON.stringify(observed))});
    const edit={...response('PUT',route+'/1',200,{status:'updated',source}),request:source};
    const list=response('GET',route,200,{sources:[source]});
    const marker='[pass] SRC-009 source PUT/list/storage update readback';
    const verify=rows=>{
      const value=rows.map(r=>typeof r==='string'?r:JSON.stringify(r)).join('\n');
      const bytes=Buffer.from(value),sha256=digest(bytes);
      const checks={normal:{expected:def.expect.normal,sources:[{file,sha256,lines:[1,rows.length]}],
        observed:JSON.stringify([value])}};
      for(const kind of ['error','boundary']){
        const observed='offline UI reference '+kind;
        checks[kind]={expected:def.expect[kind],observed,supplements:[{area:'actual-ui',id:def.id,kind,
          observationsSha256:digest(observed),observed}]};
      }
      compareChecks(()=>bytes,new Map([[file,sha256]]),{featureId:def.id,area:'stabilization',checks},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def);
    };
    verify([edit,list,marker]);
    for(const field of ['zone','displayName']){
      const wrong={...source,[field]:digest('other')};
      assert.throws(()=>verify([{...edit,request:wrong},list,marker]),/wrong source edit fields/);
      assert.throws(()=>verify([edit,response('GET',route,200,{sources:[wrong]}),marker]),/wrong source edit fields/);
    }
    assert.throws(()=>verify([edit,list,marker.replace('009','010')]),/missing source registry assertion/);
    const create=response('POST',route,201,{status:'created',source});
    assert.throws(()=>verify([create,response('POST',route,400,{ok:false}),create,marker]),/wrong registry operation/);
    for(const change of [{method:'POST'},{route:route+'/2'},{role:'viewer'},{status:404}])
      assert.throws(()=>verify([{...edit,...change},list,marker]),/wrong registry operation/);
    assert.throws(()=>verify([list,edit,marker]),/wrong registry operation/);
    assert.throws(()=>verify([edit,marker]),/wrong registry operation/);
    assert.throws(()=>verify([edit,response('GET',route,200,{sources:[{...source,sourceId:'2'}]}),marker]),
      /missing unique registry target/);
    assert.throws(()=>verify([edit,response('GET',route,200,{sources:[{...source,enabled:false}]}),marker]),
      /wrong registry readback/);
  });

  test('API windows bind refusal and retrieval to the observed target',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const gateId='v390-review4-lab-core-api',file='feature-gates-55-'+gateId+'.log';
    const gate={id:gateId,logPath:file,command:fixtureCommand('verify-'+gateId),status:'PASS',exitCode:0,actualExitCode:0};
    const api=(method,route,status,observed)=>({method,route,status,observed,role:'development-off',
      sha256:digest(JSON.stringify(observed))});
    const verify=(id,groups)=>{
      const def=defs.find(f=>f.id===id);
      const lines=groups.flat().map(row=>JSON.stringify(row)),data=Buffer.from(lines.join('\n'));
      const sha256=digest(data),checks={};let start=0;
      for(const [index,kind] of ['normal','error','boundary'].entries()){
        const end=start+groups[index].length;
        checks[kind]={expected:def.expect[kind],sources:[{file,sha256,lines:[start+1,end]}],
          observed:JSON.stringify([lines.slice(start,end).join('\n')])};
        start=end;
      }
      compareChecks(()=>data,new Map([[file,sha256]]),{featureId:id,area:'stabilization',checks},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def);
    };
    const root='/lab/analysis/';
    const unrelated=['event-storage/status','events/records/compact','events/records/compactions']
      .map((suffix,i)=>[api(i===1?'POST':'GET',root+suffix,200,{ok:true})]);
    assert.throws(()=>verify('SRC-009',unrelated),/missing source registry assertion/);
    const compact=root+'events/records/compact',name='events.compact.1.jsonl',route=compact+'ions/'+name;
    const download={...api('GET',route,200,{eventId:'a'}),length:73};
    const list=api('GET',compact+'ions',200,{files:[{sizeBytes:73}]});
    const create=api('POST',compact,200,{retainedRecords:1}),remove=api('DELETE',route,200,{deleted:true});
    const selection={selected:'a',ids:['a','b'],name,removed:name,remaining:[],retained:['a','b'],
      compactSha256:download.sha256,before:[sha256],after:[sha256]};
    const scope=[[create,list,download],[download,selection],[remove,selection]];
    verify('EVT-008',scope);
    for(const patch of [{selected:'c'},{name:'other'},{remaining:[name]},{retained:['b']},{after:[]}]){
      const changed=structuredClone(scope);
      for(const group of changed)for(const row of group)if(row.selected)Object.assign(row,patch);
      assert.throws(()=>verify('EVT-008',changed),/compact selection or original preservation/);
    }
    for(const patch of [{sha256:digest('foreign')},{length:100},{route:route+'-other'}]){
      const changed=structuredClone(scope);Object.assign(changed[1][0],patch);
      assert.throws(()=>verify('EVT-008',changed),/matching compact request/);
    }
  });

  test('static contract rows alone cannot prove actual storage, delivery or a separate role action',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    for(const id of ['CLIENT-026','OPS-169','SAFE-202','EVT-034','LAB-051','EVT-063']){
      const def=defs.find(f=>f.id===id),name=stabilizationCommands([def])[0].slice(7);
      const file='feature-gates-100-'+name+'.log',bytes=Buffer.from('contract observation');
      const gate={id:name,logPath:file,status:'PASS',exitCode:0,actualExitCode:0};
      const supervision={area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})};
      const normal={observed:JSON.stringify([bytes.toString()]),sources:[{file,lines:[1,1],sha256:digest(bytes)}]};
      assert.throws(()=>compareChecks(()=>bytes,new Map([[file,digest(bytes)]]),{featureId:id,checks:{normal}},
        supervision,def),['EVT-034','LAB-051'].includes(id)
          ? /missing or ambiguous operator gate v390-review4-lab-core-api/ : /missing actual/);
      if(!['CLIENT-026','OPS-169','SAFE-202'].includes(id))continue;
      const target=id==='CLIENT-026'?'VMS-USERS':'AUTH-033',receipt={commit:'candidate',tree:'tree'};
      const uiObservations=Buffer.from(JSON.stringify({checks:{normal:{observed:'screen'}}}));
      const uiReceipt={...receipt,id:target,area:'actual-ui',observations:{sha256:digest(uiObservations)}};
      const attach=()=>attachMeasurementReferences({checks:{normal}},def,'stabilization',{receipt,uiReceipt,uiObservations});
      assert.equal(attach().checks.normal.supplements[0].id,target);
      uiReceipt.id='other';assert.throws(attach);
    }
  });

  test('an unrelated singleton cannot supply an entire registered area',()=>{
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const gate={id:'script-inventory',command:fixtureCommand('verify-script-inventory'),status:'PASS',
      actualExitCode:0,exitCode:0,logPath:'/example/child.json'};
    for(const [id,reason] of [['UI-006',/missing or ambiguous operator gate auth-routes/],['AUTH-008',/assigned completed gate/]]){
      const def=defs.find(d=>d.id===id);
      const checks=Object.fromEntries(['normal','error','boundary'].map((kind,i)=>
        [kind,{expected:def.expect[kind],sources:[source(['focus','count','denied'][i])],observed:['["main"]','[0]','[401]'][i]}]));
      assert.throws(()=>compareChecks(read,files,{featureId:def.id,area:'stabilization',checks},
        {area:'stabilization',raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def),reason);
    }
    for(const def of defs)for(const area of def.areas.filter(a=>a!=='actual-ui')){
      const checks=Object.fromEntries(Object.entries(expectationsForArea(def,area)).map(([kind,expected])=>
        [kind,{expected,observed:'[0]',sources:[source('count')]}]));
      const supervision={area,raw:JSON.stringify({stages:[{id:'feature-gates',checks:[]}],delegatedSteps:[]})};
      assert.throws(()=>compareChecks(read,files,{featureId:def.id,area,checks},supervision,def),def.id+' '+area);
    }
  });

  test('entry form, cooldown rejection and provider coverage are measured',()=>{
    const form={path:'/login',selector:'[data-testid="auth-login-form"]',count:1,visible:true,action:'/login',method:'post'};
    checkControlObservation('AUTH-036',form);
    assert.throws(()=>checkControlObservation('AUTH-036',{...form,path:'/client/request-access'}));
    const row={selector:'#opsEventRuleCooldownInput',original:'6000',invalid:'-1',restored:'6000',
      rejected:true,statusVisible:true,requests:[],
      samples:[['0','0','1000',false,false,true],['500','0','1000',false,true,false],
        ['-1','0','1000',true,true,false],['6000','0','1000',false,false,true]]};
    checkControlObservation('RULE-069',row);
    for(const delta of [{invalid:'0'},{samples:row.samples.slice(1)},{requests:['PUT']},{statusVisible:false},{restored:'-1'}])
      assert.throws(()=>checkControlObservation('RULE-069',{...row,...delta}));
    const items=['onvif-real-device','external-whep-turn','real-cloud-vlm-provider'].map((kind,i)=>({
      bridgeKind:kind,adapterId:'field-evidence-adapter:'+kind,simulationReadinessBlockerRef:'safe-apply:maintenance:9001:'+kind,
      notRunReason:'not-run: approved '+['ONVIF real device endpoint, credential','external WHEP endpoint, TURN relay credential',
        'cloud/VLM provider endpoint, credential'][i]+', and operator approval are required',
      conditionRefs:['endpoint','credential','operator-approval'].map(key=>'field-evidence:'+kind+':'+key),
      executionStatus:'not-run',conditionalNotRunEvidence:['ONVIF','external WHEP/TURN','cloud/VLM provider'][i]+' conditional-not-run evidence'}));
    const rows=items.map(r=>({kind:r.bridgeKind,id:r.adapterId,blocker:r.simulationReadinessBlockerRef,
      reason:r.notRunReason,conditions:r.conditionRefs.join(', '),status:r.executionStatus,visible:true,label:r.conditionalNotRunEvidence}));
    const values={rows,api:{path:'/ops/api/live-operations/simulation/field-evidence-adapter',status:200,
      responseSha256:digest('provider response'),items}};
    checkControlObservation('UI-093',values);
    for(const change of [x=>x.rows.pop(),x=>x.rows[1].status='ran',x=>delete x.api.responseSha256,
      x=>x.rows[1].blocker=x.rows[0].blocker,
      x=>x.rows.forEach(r=>{r.reason=x.rows[0].reason;r.conditions=x.rows[0].conditions;}),
      x=>{x.api.items[2].notRunReason=x.api.items[0].notRunReason;x.rows[2].reason=x.rows[0].reason;},
      x=>{x.api.items[1].conditionRefs=x.api.items[0].conditionRefs;x.rows[1].conditions=x.rows[0].conditions;}]){
      const sample=structuredClone(values);change(sample);assert.throws(()=>checkControlObservation('UI-093',sample));
    }
  });

  test('bounded log readback', () => {
    const log = Buffer.from('request\r\nresponse 403\r\ncleanup');
    const ref = {file:'gate.log',sha256:digest(log),lines:[2,2]};
    assert.equal(readMeasurement(() => log,ref),'response 403');
    assert.throws(() => readMeasurement(() => log,{...ref,lines:[2,4]}), /invalid/);
    assert.throws(() => readMeasurement(() => log,{...ref,path:['status']}), /ambiguous/);
  });

  test('overlay sampling requires both languages and the return of every leased map', () => {
    const lines=[1,2,3,4].map(n=>'[overlay] '+[n,n*10,n*10,2,2,2,0,0,156,264,39,24,78,24].join(' '));
    assert.deepEqual(overlayRounds(lines),lines);
    assert.throws(()=>overlayRounds(lines.slice(1)),/missing overlay rounds/);
    for(const [index,value] of [[1,2],[2,29],[3,29],[4,1],[5,3],[6,3],[7,1],[8,1],[9,0],[10,1],[11,1],[12,0],[13,0],[14,1]]){
      const samples=[...lines],fields=samples[2].split(' ');
      fields[index]=String(value);
      samples[2]=fields.join(' ');
      assert.throws(()=>overlayRounds(samples),index<9?/overlay usage/:/overlay pixels/);
    }
  });

  test('supervisor seals summary, cleanup and all stages are required', () => {
    const receipt = {area:'stabilization',summary:{sha256}};
    receipt.invocationId='owner';
    const outcome={id:'owner',result:'PASS',reportedCleanup:'PASS',firstFailure:null,resourceHold:false,
      summarySha256:sha256,summaryErrors:[],publishProducer:true,
      cleanup:{residualAtFinish:0,exitCode:0,groupAbsent:true,errors:[],signals:[]}};
    const stages = ['preflight','build','feature-gates','cleanup'].map(id => ({id,status:'PASS'}));
    Object.assign(stages[2],{sourceBinding:{pass:true},checks:[{status:'PASS',exitCode:0,logPath:'gate.log'}]});
    const producer = {invocationId:'owner',result:'PASS',cleanup:{status:'PASS'},firstFailure:null,stages};
    compareArea(receipt,outcome,producer);
    for(const patch of [{id:'other'},{firstFailure:{stage:'interrupted'}},{result:'COLLECTED'},{resourceHold:true},
      {cleanup:{...outcome.cleanup,exitCode:1}},{cleanup:{...outcome.cleanup,groupAbsent:false}}])
      assert.throws(()=>compareArea(receipt,{...outcome,...patch},producer),/different supervisor/);
    for(const patch of [{result:'FAIL'},{fixture:true},{invocationId:'other'},{cleanup:{status:'FAIL'}}])
      assert.throws(()=>compareArea(receipt,outcome,{...producer,...patch}),/different supervisor/);
    for (const failures of [[{stage:'feature-gates'}], 'unknown']) {
      assert.throws(()=>compareArea(receipt,{...outcome,failures},producer),/retained failures/);
      assert.throws(()=>compareArea(receipt,outcome,{...producer,failures}),/retained failures/);
    }
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'area-')));
    try {
      fs.writeFileSync(path.join(dir,'gate.log'),raw);
      receipt.summary.file='summary.json';
      Object.assign(receipt,{binary:sha256,sdk:sha256,configuration:sha256,platform:'test'});
      producer.uiBuildBinding={buildSha256:sha256};
      outcome.areaEvidence={binary:sha256,sdk:sha256,configuration:sha256,platform:'test',files:{'gate.log':sha256}};
      const owner='media_server_evtpost-100-200.abc';
      fs.mkdirSync(path.join(dir,owner));
      const delivery=['managed-post-originals.json',owner+'/case.txt',owner+'/summary.json'];
      for(const file of delivery){
        fs.writeFileSync(path.join(dir,file),raw);
        outcome.areaEvidence.files[file]=sha256;
      }
      const original=Buffer.from(JSON.stringify(producer));
      fs.writeFileSync(path.join(dir,'summary.json'),original);
      receipt.summary.sha256=outcome.summarySha256=digest(original);
      const {read,files,supervision}=readOfficialArea(dir,receipt,outcome,producer);
      assert.deepEqual(read('gate.log'),raw);
      const reference={file:'summary.json',path:['uiBuildBinding','buildSha256'],sha256:digest(original)};
      const checks=Object.fromEntries(['normal','error','boundary'].map(kind=>[kind,{
        sources:[{...source('count'),file:'gate.log'}],observed:'[0]',
        supervision:[{source:reference,observed:sha256}],
      }]));
      const consume=()=>compareChecks(read,files,{checks},supervision);
      consume();
      for (const change of [{sha256},{path:['stages',0,'status']},{file:'other.json'},{lines:[1,1]}]) {
        checks.normal.supervision[0].source={...reference,...change};
        assert.throws(consume,/supervis/);
      }
      checks.normal.supervision[0].source=reference;
      for(const file of delivery){
        assert.equal(files.get(file),digest(read(file)));
        checks.normal.sources=[{...source('count'),file}];
        assert.throws(consume,/delivery binding is not a direct measurement/);
      }
      checks.normal.sources=[reference];
      assert.throws(consume,/unbound/);
      assert.throws(()=>readOfficialArea(dir,receipt,outcome,{...producer,extra:true}),/content differs/);
      assert.throws(()=>readOfficialArea(dir,{...receipt,platform:'other'},outcome,producer),/environment/);
      fs.writeFileSync(path.join(dir,'gate.log'),'changed');
      assert.throws(()=>readOfficialArea(dir,receipt,outcome,producer),/sealed file differs/);
    } finally {
      fs.rmSync(dir,{recursive:true,force:true});
    }
    assert.throws(() => compareArea(receipt,{...outcome,summarySha256:null},producer), /unsealed/);
    assert.throws(() => compareArea(receipt,{...outcome,cleanup:{residualAtFinish:true}},producer));
    stages[2].checks[0].exitCode = 1;
    assert.throws(() => compareArea(receipt,outcome,producer));
  });

  test('claimed elapsed seconds cannot override a short monotonic interval', () => {
    const receipt = {area:'30min',summary:{sha256}};
    receipt.invocationId='owner';
    const outcome={id:'owner',result:'PASS',reportedCleanup:'PASS',firstFailure:null,resourceHold:false,
      summarySha256:sha256,summaryErrors:[],publishProducer:true,
      cleanup:{residualAtFinish:0,exitCode:0,groupAbsent:true,errors:[],signals:[]}};
    const producer = {invocationId:'owner',result:'PASS',cleanup:{status:'PASS'},exitCode:0,failure:null,durationEvidence:{
      requestedMinutes:30,runnerStartedMonotonicNs:'1',runnerEndedMonotonicNs:'2',
      eligibleRealDuration:true,runnerElapsedSeconds:1800,
    }};
    const monotonicDuration = {schema:'media-server.predev-monotonic-duration.v1',
      clockSource:'bash-SECONDS-monotonic',startedSeconds:0,endedSeconds:1800,
      elapsedSeconds:1800,durationSec:1800,requestedSoakSeconds:1800};
    assert.throws(() => compareArea(receipt,outcome,producer,{monotonicDuration}), /insufficient/);
  });
}

test('product shutdown retains each owned exit and rejects forced termination',()=>{
  const processes=[{pid:42}];
  const seal=record=>({...record,original:JSON.stringify(record),sourceSha256:digest(JSON.stringify(record))});
  const fields={pid:42,pgid:42,exitCode:0,groupAbsent:true,errors:[],signals:['SIGTERM']};
  const exit=seal(fields);
  assert.throws(()=>compareProductExits({processes,exits:[{...exit,signals:[]}]}),/fields differ/);
  const raw=value=>({text:JSON.stringify(value),sha256:digest(JSON.stringify(value))});
  const pidFile=raw(42);
  const stage={pid:42,bound:true,execRequested:true,productObserved:true,elapsedSeconds:1,'pid.json':pidFile.sha256};
  const start=raw({...stage,stage:'start',reason:'ready'});
  const cleanup=raw({...stage,stage:'cleanup',reason:'stop','exit.json':exit.sourceSha256,groupReturned:true,
    signal:null,signals:fields.signals,exitCode:0});
  const check=(phases,exitFile=raw(fields))=>compareProductExits({processes,exits:[exit],
    lifecycle:[{pid:42,pidFile,exitFile,phases}]});
  assert.throws(()=>check({start,cleanup},raw({...fields,exitCode:-6})),/unbound controller/);
  check({start,cleanup});
  for(const reason of ['pre-exec-exit','product-early-exit','health-timeout'])
    assert.throws(()=>check({start:raw({...JSON.parse(start.text),reason}),cleanup}));
  for(const change of [{groupReturned:false},{signal:6},{reason:'previous-exit'},{pid:44},{'exit.json':start.sha256}])
    assert.throws(()=>check({start,cleanup:raw({...JSON.parse(cleanup.text),...change})}));
  assert.throws(()=>check({start,cleanup,return:cleanup}));
  assert.throws(()=>compareProductExits({processes,exits:[exit]}));
  for (const change of [{signals:['SIGKILL']},{exitCode:1},{pgid:41},{groupAbsent:false}]) {
    assert.throws(()=>compareProductExits({processes,exits:[seal({...fields,...change})]}));
  }
  assert.throws(()=>compareProductExits({processes,exits:[]}));
});

test('supplement refers to a qualified observation and states applicability',()=>{
  const sha256=digest('observations');
  const qualified=new Map([['UI-001/actual-ui',{sha256,checks:{normal:{observed:'redirect'}}}]]);
  const link={id:'UI-001',area:'actual-ui',kind:'normal',observationsSha256:sha256,
    observed:'redirect',reason:'same candidate and anonymous navigation'};
  compareSupplement(link,qualified);
  for (const change of [{id:'UI-002'},{observationsSha256:digest('other')},{reason:''},{observed:'different'}]) {
    assert.throws(()=>compareSupplement({...link,...change},qualified));
  }
});

test('campaign duration uses the registered set and retains diagnostic scope boundaries',()=>{
  const defs=[{id:'A-001',areas:['120min']},{id:'B-002',areas:['120min']},{id:'C-003',areas:['actual-ui']}];
  const rows=defs.map(d=>({id:d.id,longrun120:d.areas.includes('120min')}));
  assert.deepEqual(verifyCampaignDuration(defs,rows.slice().reverse()),['A-001','B-002']);
  for(const altered of [rows.slice(1),[...rows,rows[0]],rows.map(r=>({...r,longrun120:true})),
    rows.map(r=>({...r,longrun120:r.id!=='A-001'}))])assert.throws(()=>verifyCampaignDuration(defs,altered));
  assert.throws(()=>executionRequirement({id:'C-003',definition:defs[2]},'120min'));
});

// 오프라인 판독만 수행한다. 사전 자료는 실행 영수증 경로에 기록하지 않는다.
test('invite and scoped API projections require a single sealed owner, ordered raw observations and exact disclosure',()=>{
  const invocationId='offline',viewId='1',otherViewId='2',eventId='users-scoped-offline',time=123;
  const sample=(sequence,role,route,status=200,method='GET')=>({role,method,route,status,sequence,atMs:sequence,bytes:14,sha256:digest(route)});
  const route=id=>'/client/api/views/'+id+'/events/search?q=event%3Apresence&limit=1';
  const inviteRef=digest('owned');
  const stored={inviteRef,sequence:4,atMs:4,bytes:300,targetCount:0,rawPresent:false,algorithm:'argon2id',sha256:digest('store')};
  const list=used=>({...sample(used?8:3,'admin','/ops/api/invites'),inviteRef,rawPresent:false,hashPresent:false,used});
  const hidden=['modelProviderDependency','runtimeProviderCallPerformed','vectorSearchPerformed',
    'sourceUrlIncluded','rawEvidenceIncluded','debugMaterialIncluded','providerMaterialIncluded','featureProvenanceIncluded',
    'internalEvidenceIncluded','encodedClipPathIncluded','ruleEditorIncluded','actionControlsIncluded','eventPostPayloadChanged',
    'webrtcDataChannelSchemaChanged','sseMetadataSchemaChanged','wsMetadataSchemaChanged','rtspOrWebrtcMediaPathChanged'];
  const disclosure={keys:['ok','schema','status','route','role','integratorOnly','publishedViewScoped','scopeGate','scope','query',
    'limit','offset','searchDslValid','rejectionReason','featureSearchIndexBacked','indexedEntries',
    ...hidden,'view','storage','hitCount','results'].sort(),
    viewKeys:['viewId','displayName','sourceId','sourceDisplayName','sourceKind','sourceTags','ownerGroup',
      'showDashboard','showEvents','showMetadataSummary'].sort(),
    viewId,sourceId:'one',storage:{provided:true,storageEnabled:true,hasMore:false,error:''},
    flags:Object.fromEntries(hidden.map(key=>[key,false]))};
  const search=sequence=>({...sample(sequence,'integrator',route(viewId)),disclosure,scope:'event:read:1',hitCount:1,
    schema:'media-server.integrator.scoped-event-search.v1',result:{eventId,viewId,digest:{digestId:'integrator-event-1',
      summaryText:'person / presence / ended',eventType:'presence',status:'ended',severity:'normal',timelineHint:'ended event',time}}});
  const invite={normal:{issuance:sample(2,'admin','/ops/api/access-requests/{id}/approve',200,'POST'),stored,accepted:302},
    error:{before:stored,invalid:sample(5,'anonymous','/invite/setup',401,'POST'),after:{...stored,atMs:6,sequence:6}},
    boundary:{pending:list(false),used:list(true)}};
  const scoped={normal:{principal:{...sample(9,'integrator','/auth/whoami'),scopes:['event:read:1','metadata:read:1']},
    input:{eventId,time,viewId,otherViewId,sourceId:'one',eventSha256:digest('one')},before:search(11)},
    error:{anonymous:sample(1,'anonymous',route(viewId),401),viewer:sample(7,'viewer',route(viewId),403),
      crossView:{...sample(10,'integrator',route(otherViewId),403),error:'event:read scope required'}},
    boundary:{before:search(11),asset:sample(12,'admin','/ops/assets/vms/ops-test.js'),after:search(13),
      returned:sample(14,'anonymous','/auth/whoami',401)}};
  const candidate={commit:'c',tree:'t'};
  function check(id,samples,patch={}) {
    const action='VMS-USERS-ACCESS';
    const record={schema:'media-server.users-direct.v1',serverPid:77,action,invocationId,features:{[id]:samples},...patch};
    const raw=Buffer.from(JSON.stringify(record));
    const cfg=Buffer.from(JSON.stringify({selection:'--users-scenarios-integrations',ids:['VMS-USERS'],auth:'auto',
      serverPid:77,observationInputs:{'users-direct.json':digest(raw)}}));
    const row={id:action,result:'PASS'};
    for(const kind of ['normal','error','boundary']) row[kind]={direct:{[id]:samples[kind]}};
    const support={focused:true,receipt:{...candidate,id:'VMS-USERS',invocationId,configuration:digest(cfg)},observations:{cases:[row]}};
    const read=name=>name.endsWith('/configuration.json')?cfg:raw;
    verifyDirectSupport(id,support,candidate,read);
    assert.throws(()=>verifyDirectSupport(id,support,{...candidate,tree:'different'},read));
    assert.throws(()=>verifyDirectSupport(id,support,candidate,name=>name.endsWith('users-direct.json')?Buffer.from(' '):read(name)));
  }
  for(const [id,value,changes] of [
    ['AUTH-011',invite,[s=>s.error.after.targetCount++,s=>s.normal.stored.rawPresent=true,s=>s.boundary.used.hashPresent=true,
      s=>s.boundary.pending.inviteRef=digest('other'),s=>s.error.invalid.status=200]],
    ['CLIENT-026',scoped,[s=>s.normal.principal.scopes.pop(),s=>s.boundary.after.result.debug=true,
      s=>s.boundary.after.disclosure.keys.push('rawEvidence'),s=>s.boundary.after.disclosure.viewKeys.push('sourceUrl'),
      s=>s.boundary.after.disclosure.flags.providerMaterialIncluded=true,s=>s.boundary.after.result.digest.time++,
      s=>s.error.crossView.route=route(viewId),s=>s.boundary.asset.sequence=15,s=>s.boundary.returned.status=200]],
  ]) {
    check(id,value);
    for(const patch of [{serverPid:42},{incomplete:true},{invocationId:'different'}])assert.throws(()=>check(id,value,patch));
    for(const change of changes) {const mutated=structuredClone(value);change(mutated);assert.throws(()=>check(id,mutated));}
  }
});

test('media supplements bind actual offer, owner, playback and retirement to the same source session',()=>{
  const candidate={commit:'c',tree:'t'};
  const video={sessionStatus:200,pair:{state:'succeeded'},observed:{frames:2,width:640,height:480},
    returned:{deleteRequested:true,status:200,staleIceStatus:404}};
  const exchange=[{route:'whep',method:'POST',status:201,owner:digest('owner'),
    sdp:{videoOffer:true,videoAnswer:true,offerSha256:digest('offer'),answerSha256:digest('answer')}},
    {route:'whep',method:'DELETE',status:200,owner:digest('owner'),completed:true,absent:404}];
  const publisher={locationBound:true,created:201,deleted:200,absent:404,tracks:['v','a'],
    returned:{tracks:['ended','ended'],audio:'closed',peer:'closed'},pair:{state:'succeeded'},first:{},progress:{}};
  function check(id,modify=()=>{}) {
    const whep=['MEDIA-003','MEDIA-010'].includes(id);
    const feature=whep?'SRC-004':'SRC-005';
    const input={id:'channel',field:whep?'whepUrl':'webrtcSourceId',sourceDigest:digest('s'),viewDigest:digest('v'),
      mutations:[{method:'POST',route:'/ops/api/sources'},{method:'POST',route:'/ops/api/views'},
        {method:'PUT',route:'/ops/api/sources/channel'}]};
    const error={blankNoWrites:true,[whep?'noSamples':'denied']:{status:400,sessionCount:0,
      sha256:digest('response'),errorSha256:digest('reason')}};
    const row={id:feature,result:'PASS',error,normal:whep?{input,video,exchange,sampleReady:true}:
      {input,published:{...video,av:{complete:true,returned:'closed'}}},
      boundary:whep?{}:{...publisher,channel:'channel',publishSourceId:'owned',
        state:{sourceId:'owned',hasAudio:true,hasVideo:true,active:true},return:{sessions:0,activeSources:0}}};
    const record=whep?{phase:'whep-retirement',requests:exchange}:{phase:'publisher-returned',audit:publisher};
    const data=structuredClone({row,record});
    modify(data);
    const raw=Buffer.from([data.record,data.row,{phase:'cleanup',mode:'--source-media',cleanup:[],faults:[]}].map(r=>JSON.stringify(r)).join('\n'));
    const config=Buffer.from(JSON.stringify({ids:[feature],auth:'auto',serverPid:77,selection:'--source-media',
      observationInputs:{'source-effects.jsonl':digest(raw)}}));
    const receipt={...candidate,invocationId:'offline',id:feature,configuration:digest(config)};
    verifyDirectSupport(id,{receipt,focused:true,observations:{cases:[data.row]}},candidate,
      name=>name.endsWith('configuration.json')?config:raw);
  }
  for (const id of ['MEDIA-003','MEDIA-004','MEDIA-009','MEDIA-010']){
    check(id);
    assert.throws(()=>check(id,d=>d.row.error.blankNoWrites=false),/missing input rejection/);
    assert.throws(()=>check(id,d=>d.row.normal.input.mutations.pop()),/wrong published view/);
  }
  for (const change of [d=>d.record.requests[1].emergency=true,d=>d.record.requests[1].owner=digest('other'),
    d=>d.record.requests[1].absent=200,d=>d.row.normal.video.observed.frames=0,d=>delete d.record.requests[0].sdp]) {
    assert.throws(()=>check('MEDIA-003',change));
  }
  for (const change of [d=>d.record.audit.deleted=400,d=>d.row.boundary.state.hasAudio=false,
    d=>d.row.normal.published.av.complete=false,d=>d.row.boundary.return.sessions++]) {
    assert.throws(()=>check('MEDIA-004',change));
  }
});

test('development projection retains only registered rule variants and source stream identity',async()=>{
  const {observeResponse}=await import('./managed_api_observations.mjs');
  const {compareLabDocument,checkMediaCondition}=await import('./current_feature_registry.mjs');
  const project=(method,route,status,body,request,role='development-off',cacheControl='no-store')=>{
    const prior=process.env.MEDIA_SERVER_API_OBSERVATIONS,log=console.log;
    const seen=[];
    try {
      process.env.MEDIA_SERVER_API_OBSERVATIONS='1';
      console.log=line=>seen.push(JSON.parse(line));
      observeResponse(method,route,status,JSON.stringify(body),{role,request,cacheControl,
        mime:method==='SSE'?'text/event-stream':'application/json'});
    } finally {
      console.log=log;
      if(prior===undefined)delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
      else process.env.MEDIA_SERVER_API_OBSERVATIONS=prior;
    }
    assert.equal(seen.length,1);
    return seen[0];
  };
  // 등록 명령이 정상이어도 실제 역할·허용 전이·저장 효과를 바꾼 응답을 거부한다.
  const route='/ops/api/actions/approval-decision-gate',schema='media-server.ops.v380-approval-decision-gate.v1';
  const body={ok:true,schema,status:'approval-decision-gate',decisionStates:
    ['approve','hold','reject','field-needed'].map((decision,i)=>({decision,requiredRole:'ops',reasonRequired:true,
      allowedNextStatuses:[['approved','readiness-required'],['blocked','approval-needed'],['rejected'],['field-needed','blocked']][i]})),
    approvalDecisionGate:{contractOnly:true,approvalGateContractOnly:true,reviewer:'ops-principal-ref',
      reason:'required-for-all-decisions',auditRef:'future-ops-audit-ref'},
    staleDecisionGuard:{enabled:true,staleDecisionBlocksReadiness:true,decisionWritePerformed:false},
    boundaries:{opsOnly:true,readOnly:true,approvalGateContractOnly:true,sourceRegistryWritePerformed:false,
      actionRequestPersisted:false,runbookInstancePersisted:false,rawLocatorExposedToClient:false,
      credentialMaterialExposed:false,readinessCheckExecuted:false,
      publishedViewWritePerformed:false,actionExecutionPerformed:false,sourceRecheckExecuted:false,clientNoticeSent:false,
      noticeQueueWritePerformed:false,eventRecordWritePerformed:false,opsAuditWritePerformed:false,
      ruleRegistryWritePerformed:false,viewerClientPayloadChanged:false,rtspOrWebrtcMediaPathChanged:false,
      eventRecordSchemaChanged:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,
      sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,decisionWritePerformed:false,approvalDecisionPersisted:false}};
  const permission='v380-approval-decision-gate',api='ops-source-registry-api',sha=digest('original');
  const d=JSON.parse(fs.readFileSync(definitionsFile)).features.find(x=>x.id==='LAB-114');
  for(const id of ['','v380-approval-decision-gat','ops-source-registry-api --wrong','x;true','v380-approval-decision-gate '])
    assert.throws(()=>verificationGateCommand(id),/verification gate/);
  const report='v230-vlm-opt-in-operational-evidence';
  assert.throws(()=>verificationGateCommand(report),/gate log/);
  assert.equal(verificationGateCommand(report,'/tmp/run/55.log'),'./server.sh verify-v230-vlm-opt-in-operational-evidence --json-report /tmp/run/vlm-operational.json');
  const gate=(id,i)=>({id,logPath:'feature-gates-'+i+'-'+id+'.log',command:verificationGateCommand(id),
    status:'PASS',exitCode:0,actualExitCode:0});
  const endpoints=[gate(api,54),gate(permission,105)];
  const contract=[
    'Ops server builds the v3.8 approval decision gate model',
    'approval decision gate preserves no-execution, no-persist, and no-schema-change boundaries',
    'Ops API exposes the approval decision gate as guarded no-store JSON',
    '현행 계약 식별자·기능 정의·검증 명령 연결',
    '현행 실행·등록 연결 1','SAFE-184 canonical bounded product boundary',
  ];
  const accept=(before,viewer='viewer',effect=sha,cacheControl='no-store',assertions=contract,
    totals=['- pass: '+assertions.length,'- fail: 0'])=>{
    const response=project('GET',route,200,before,null,'admin',cacheControl);
    assert(!JSON.stringify(response).includes('readiness-required'));
    const denied=project('GET',route,403,{error:'operator role and ops:read scope required'},null,viewer);
    const sample=(monotonicNs,auditSha256)=>({monotonicNs,effects:{auditSha256,files:{'sources.json':sha,'views.json':sha}}});
    const lines=[response,denied,{viewerDenied:route,fields:['error'],error:'operator role and ops:read scope required'},
      sample('1',sha),...Array.from({length:12},(_,i)=>({bundleAsset:'asset-'+Math.floor(i/2),
        method:i%2?'HEAD':'GET',bodyBytes:i%2?0:100,contentLength:100})),sample('2',effect),response,
      {comparedProjection:route,previous:sha,next:sha}];
    const raw=[Buffer.from(lines.map(x=>JSON.stringify(x)).join('\n')),
      Buffer.from([...assertions.map(s=>'[pass] '+s),'- schema: '+schema,...totals].join('\n'))];
    const src=(i,start,end)=>({file:endpoints[i].logPath,lines:[start,end],sha256:digest(raw[i])});
    const files=new Map(endpoints.map((e,i)=>[e.logPath,digest(raw[i])]));
    const get=file=>raw[endpoints.findIndex(e=>e.logPath===file)];
    const checks={};
    for(const [kind,sources] of Object.entries({normal:[src(1,1,assertions.length+1+totals.length),src(0,1,1)],error:[src(0,2,3)],boundary:[src(0,4,lines.length)]})){
      checks[kind]={expected:d.expect[kind],sources,observed:JSON.stringify(sources.map(s=>readMeasurement(get,s)))};
    }
    compareChecks(get,files,{featureId:d.id,checks},{area:'stabilization',
      raw:JSON.stringify({stages:[{id:'feature-gates',checks:endpoints}]})},d);
  };
  accept(body);
  for(const totals of [[],['- fail: 1'],['- pass: 6','- fail: 0','- fail: 1'],['- pass: 7','- fail: 0']])
    assert.throws(()=>accept(body,'viewer',sha,'no-store',contract,totals),/contract totals/);
  for(const wrong of [contract.slice(1),contract.toReversed(),contract.with(2,'unrelated assertion'),
    contract.with(1,contract[0]),['approval decision contract']])
    assert.throws(()=>accept(body,'viewer',sha,'no-store',wrong),/assertions differ from runner/);
  for(const cache of ['public',null])assert.throws(()=>accept(body,'viewer',sha,cache),/wrong action cache/);
  assert.throws(()=>accept(body,'admin'),/projection response/);
  assert.throws(()=>accept(body,'viewer',digest('write')),/projection effect window/);
  for(const edit of [b=>b.decisionStates[1].allowedNextStatuses=['approved'],b=>delete b.decisionStates[0].decision,
    b=>b.staleDecisionGuard.enabled=false,b=>b.staleDecisionGuard.decisionWritePerformed=true,
    b=>b.boundaries.decisionWritePerformed=true]){
    const copy=structuredClone(body);edit(copy);assert.throws(()=>accept(copy),{code:'ERR_ASSERTION'});
  }
  const base='/lab/analysis/rules',id='712345678',target=base+'/'+id;
  const file='55-v390-review4-lab-core-api.log';
  for(const edit of [false,true]){
    const key=edit?'LAB-008':'LAB-007',method=edit?'PUT':'POST',url=edit?target:base;
    const rule={id,ruleKind:'basic',name:edit?'review4-updated':'review4-created',enabled:true,event:{type:'presence'},
      analysis:{trackingPolicy:{tracker:'lite',reid:'off'}}};
    const denied={...rule,id:edit?id+'-wrong':id,name:edit?'review4-invalid':'review4-duplicate'};
    const list=project('GET',base,200,{rules:[rule,{name:'private',id:'1'}]});
    assert(!Object.hasOwn(list.observed.rules[1],'name'));
    const rows=[project(method,url,edit?200:201,{ok:true,status:edit?'updated':'created',rule},rule),
      project(method,url,400,{error:'invalid'},denied),...(edit?[project('GET',target,200,{rule})]:[]),list];
    const consume=r=>compareLabDocument(key,'normal',r,[{file,lines:[1,3]},...(edit?[{file,lines:[8,8]}]:[])]);
    consume(rows);
    for(const change of [r=>delete r[0].request.name,r=>delete r[1].request.name,
      r=>r[0].request.ruleKind=r[0].observed.rule.ruleKind=r.at(-1).observed.rules[0].ruleKind='scenario',
      r=>r[0].observed.rule.name=edit?'review4-created':'review4-updated',
      r=>delete r.at(-1).observed.rules[0].name]){
      const copy=structuredClone(rows);change(copy);assert.throws(()=>consume(copy),/rule|LAB list/);
    }
  }
  const source='/lab/analysis/metadata/stream',tap='/lab/analysis/taps/id3/metadata/stream';
  const stream=url=>[1,2].map(i=>project('SSE',url+'?file=sample_h264.mp4&va=1',200,
    {schema:'media-server.va.runtime-metadata.v1',tracks:[],events:[],frameId:i,pts:i*100},
    {inputSha256:digest('sample_h264.mp4'),va:true}));
  const denial=url=>[project('GET',url,403,{error:'lab scope required'},undefined,'viewer'),
    {viewerDenied:url,error:'lab scope required',fields:['error']}];
  for(const [key,url,other] of [['LAB-015',source,tap],['LAB-020',tap,source]]){
    checkMediaCondition(key,'normal',stream(url));
    checkMediaCondition(key,'error',denial(url));
    assert.throws(()=>checkMediaCondition(key,'error',denial(other)),/viewer denial/);
    for(const wrong of [stream(other),stream(url).reverse(),stream(url).slice(1)])
      assert.throws(()=>checkMediaCondition(key,'normal',wrong),/SSE progression/);
  }
  const foreign=stream(source);foreign[0].request.inputSha256=digest('foreign');
  assert.throws(()=>checkMediaCondition('LAB-015','normal',foreign),/source SSE/);
});

test('stabilization binds edit, restore and rejection to one registered operation',()=>{
  const def=JSON.parse(fs.readFileSync(definitionsFile)).features.find(d=>d.id==='SRC-011');
  const file='feature-gates-54-ops-source-registry-api.log',base='/ops/api/sources',client='/client/api/views/1';
  const source={sourceId:'1',kind:'file',enabled:false};
  const row=(method,route,status,observed,request)=>({method,route,status,role:'admin',observed,request,sha256:digest(JSON.stringify(observed))});
  const input=[row('DELETE',base+'/1',200,{status:'disabled',source}),
    row('GET',base,200,{sources:[source]}),row('GET',client,404,{ok:false}),
    row('POST',client+'/webrtc/session',404,{ok:false},{overlayMode:'raw'}),'[pass] SRC-010 disable source',
    row('PUT',base+'/1',200,{status:'updated',source:{...source,enabled:true}},{...source,enabled:true}),
    row('GET',client,200,{ok:true,view:{sourceId:'1',viewId:'1'}})];
  const stage=(rows,attempt)=>{
    const raw=Buffer.from(rows.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n'));
    const files=new Map([[file,digest(raw)]]),read=()=>raw,area='stabilization';
    const checks=Object.fromEntries(['normal','error','boundary'].map(k=>[k,{expected:def.expect[k]}]));
    const uiObservations=Buffer.from(JSON.stringify({checks:Object.fromEntries(Object.keys(checks).map(k=>[k,{observed:'offline '+k}]))}));
    const obs=attachMeasurementReferences({featureId:def.id,area,checks},def,area,{sealed:{files,read},receipt:{},uiObservations,
      uiReceipt:{id:def.id,area:'actual-ui',observations:{sha256:digest(uiObservations)}}});
    const gate={id:'ops-source-registry-api',command:'./server.sh verify-ops-source-registry-api',status:'PASS',
      exitCode:0,actualExitCode:0,logPath:file};
    attempt?.(obs,gate);
    compareChecks(read,files,obs,{area,raw:JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]})},def);
  };
  stage(input);
  for(const change of [rows=>rows[0].method='POST',rows=>rows[1].role='viewer',
    rows=>rows[2].route=client+'0',rows=>rows[3].status=200,rows=>rows[5].request.sourceId='9',
    rows=>rows[6].observed.view.sourceId='2',rows=>rows.reverse()]){
    const copy=structuredClone(input);change(copy);
    assert.throws(()=>stage(copy),/operator measurement|registry operation|operation after|restored view|registry input/);
  }
  assert.throws(()=>stage(input,obs=>obs.checks.normal.sources.pop()),/wrong operator source/);
  assert.throws(()=>stage(input,(_obs,g)=>g.actualExitCode=1),/assigned completed gate/);
  assert.throws(()=>stage(input,obs=>obs.checks.error.supplements[0].id='SRC-020'),/missing matching UI/);
});

// 선택 전 기본 대상과 비교 카드의 미리 읽기는 클릭 후 새 목록의 조회를 대신할 수 없다.
test('assigned viewer selects the newly saved pair and recovers the owned store on either exit',async t=>{
  const {observeAssignedDashboard,secondViewFixtureId}=await import('./v390_ui_case_runtime.mjs');
  const {fixtureViewerScopes,verifyScopeReadback}=await import('./feature_observations.mjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'assigned-view-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'users.json'),base='9001',target='4000115',assigned=[base,target];
  assert.equal(new Set(['MEDIA-017','SRC-011','SRC-020','SRC-023'].map(secondViewFixtureId)).size,4);
  const initial=JSON.stringify({scopes:fixtureViewerScopes(base)});
  fs.writeFileSync(file,initial,{mode:0o600});
  const item=registeredExactCase('SRC-017'),input=item.workflow.inputs.find(x=>x.actualValue?.operation).actualValue;
  const name=input.displayName,username='assigned',scopes=assigned.flatMap(fixtureViewerScopes);
  const list='/client/api/views',dashboard=id=>list+'/'+id+'/dashboard';
  const views=[{viewId:base,displayName:'Initial'},{viewId:target,displayName:name}];
  const load=async (interrupt,change='')=>{
    const wrong=views[0].displayName;
    const shown=field=>change==='all'||change===field?wrong:name;
    const get=path=>({method:'GET',path,status:200});
    const calls=[get(list),get(dashboard(base)),get(dashboard(target))];
    const button='#views .camera-row button.view';
    let active=base;
    return observeAssignedDashboard({file,target,assigned,username,
      assign:ids=>fs.writeFileSync(file,JSON.stringify({scopes:ids.flatMap(fixtureViewerScopes)})),
      login:async()=>{assert.deepEqual(JSON.parse(fs.readFileSync(file)).scopes,scopes);return username;},
      visit:async(state,route,read)=>{
        assert.equal(state,username);assert.equal(route,'/client/dashboard#view='+base);
        return read({calls,reply:async(path,after=0)=>{
          assert(calls.slice(after).some(c=>c.path===path),'missing post-click response');
          const response=path===list?{views:after?[views[0],{...views[1],displayName:shown('list')}]:views}:
            {view:active===target?{...views[1],displayName:shown('detail')}:views[0]};
          return JSON.parse(JSON.stringify(response));
        },page:{
          url:()=> 'http://fixture.invalid/client/dashboard#view='+active,
          waitForFunction:async(_,data)=>assert.equal(data.name,shown('detail')),
          evaluate:async fn=>String(fn).includes('whoami')?{username,role:'viewer',scopes}:'public',
          getByRole:(_role,options)=>options.name,
          locator:s=>({
            waitFor:async()=>{},
            and:name=>({
              and:()=>({waitFor:async()=>{}}),
              innerText:async()=>name,
              click:async()=>{
                assert.equal(s,button);
                assert.equal(name,views[1].displayName);
                if(interrupt)throw Error('before selection');
                active=target;
                if(change!=='missing-list')calls.push(get(list));
                if(change!=='prefetch')calls.push(get(dashboard(target)));
              },
            }),
            innerText:async()=>s.startsWith(button)?views.find(view=>view.viewId===active).displayName:shown('title'),
            allInnerTexts:async()=>views.map(view=>view.displayName),
            evaluateAll:async fn=>fn([]),
          }),
        }});
      }});
  };
  await assert.rejects(load(true),/before selection/);
  assert.equal(fs.readFileSync(file,'utf8'),initial);
  const viewer=await load(false);assert.equal(fs.readFileSync(file,'utf8'),initial);
  const source={sourceId:target,enabled:true,name:digest(name),kind:'file',zone:null};
  const view={...source,viewId:target,groups:[],rules:[]};
  const r={id:item.caseId,role:'operator',route:'/ops/sources',action:'case',forbidden:0,closed:true,
    target,viewer,sources:[source],views:[view],stored:{source,view},detail:{...view,id:target},
    rows:[{id:target,name:source.name,enabled:true}],
    unassigned:{path:dashboard(target),status:403},
    writes:['sources','views'].map(x=>({id:target,returned:target,method:'POST',status:201,path:'/ops/api/'+x,name:source.name}))};
  const check=scopeReadback=>verifyScopeReadback(item,{scopeReadback,action:{correlationId:'case'},
    semanticReadback:{observation:{runtimeMutationReadback:{method:'POST',changed:true,fixtureId:target}}}});
  const wire=data=>JSON.parse(JSON.stringify(data));
  check(wire(r));
  for(const change of ['list','detail','title','all']){
    const sample=wire({...r,viewer:await load(false,change)});
    assert.equal(sample.stored.view.name,digest(name));
    assert.throws(()=>check(sample),change==='all'?/saved view name/:/viewer/);
  }
  for(const change of ['missing-list','prefetch']){
    await assert.rejects(load(false,change),/missing post-click response/);
    assert.equal(fs.readFileSync(file,'utf8'),initial);
  }
  for(const field of ['before','selected','clicked','hash','restored','read','role','principal']){
    assert.throws(()=>check({...r,viewer:{...viewer,[field]:field==='before'?target:base}}),/viewer|dashboard|new view/);
  }
  assert.throws(()=>check({...r,unassigned:{path:dashboard(target),status:200}}),/unassigned/);
});

test('viewer source-status readback matches the selected camera and the displayed condition',async()=>{
  const {verifyScopeReadback}=await import('./feature_observations.mjs');
  const item=registeredExactCase('UI-072'),primary=item.workflow.primaryControl,target='9001',action='source-status';
  const items=[['offline','disconnected','unavailable','unavailable','summary','attention','source unavailable'].map(digest)];
  const read=page=>({page,target,path:'/client/api/views/'+target+'/'+(page==='dashboard'?'dashboard':'events'),
    status:200,safe:true,controls:0,forbidden:0,items});
  const pages=[
    {...read('live'),displayed:items},
    {...read('dashboard'),presentation:{language:'ko',status:'offline',reason:null,label:'대기',internal:false}},
    {...read('events'),presentation:{language:'en',status:'offline',reason:'no-subscriber',label:'Standby',internal:false}},
  ];
  const verify=pages=>verifyScopeReadback(item,{scopeReadback:{id:item.caseId,route:primary.route,role:primary.accountRole,
    action,target,forbidden:0,closed:true,pages},action:{correlationId:action},semanticReadback:{observation:{}}});
  verify(pages);
  for(const mutate of [p=>p[0].displayed=[],p=>p[1].presentation.label='온라인',
    p=>p[2].presentation.internal=true,p=>p[2].safe=false,p=>p[2].path='/client/api/views/9002/events']){
    const copy=structuredClone(pages);
    mutate(copy);
    assert.throws(()=>verify(copy),/wrong client/);
  }
});

// 표시 문구와 개수가 같아도 감사 버튼이 다른 채널로 안내하면 같은 이력이 아니다.
test('source audit navigation uses the displayed source in both the response and the actual link',async()=>{
  const {verifyScopeReadback,sourceDisplay}=await import('./feature_observations.mjs');
  const id='SRC-035',item=registeredExactCase(id),action=item.oracle.primaryActionCorrelationId;
  const {path,counters}=sourceDisplay(id);
  const link='/ops/sources#auditArea=channels&auditPreset=source-health-state-change&'+
    'auditAction=source-health-state-change&auditTarget=source%3A21';
  const name=digest('test'),summary=digest('current');
  const r={id,role:'operator',route:'/ops/sources',action,closed:true,forbidden:0,status:200,writes:0,path,
    summary:{sourceCount:1,live:0,stale:0,offline:1,warningSources:0,statusTransitionCount:0},
    counters:counters.map((k,i)=>[k,String(Number(i===2))]),
    items:[{key:'21',status:'offline',name,changes:0,warnings:0,audit:link,reconnect:0,
      history:[{sourceId:'21',type:'current-health',status:'offline',summary}]}],
    displayed:[['offline',name,0,summary,link,0]]};
  const check=()=>verifyScopeReadback(item,{action:{correlationId:action},semanticReadback:{observation:{}},scopeReadback:r});
  check();
  r.displayed[0][4]=link.slice(0,-1)+'2';
  assert.throws(check,/wrong timeline display/);
  r.items[0].audit=r.displayed[0][4];
  assert.throws(check,/wrong source audit target/);
});

// 독립 목록·편집기·네트워크 입력을 직렬화해 같은 객체를 바꿔 기대값까지 바뀌는 일을 막는다.
async function scopedPanelFixture(id,mutation){
  const {observeScope,preparePanelRecords,createV390UiCaseRuntime}=await import('./v390_ui_case_runtime.mjs');
  const item=registeredExactCase(id),key=id.toLowerCase()+'-review4-fixture';
  const fixture=name=>JSON.parse(fs.readFileSync(path.join('test/fixtures',name+'.json')));
  const seed=fixture('manual_ui_fulltest_va_seed_matrix');
  const raw=rows=>rows.map(r=>structuredClone(r.payload));
  const catalog={vaRules:raw(seed.vaRules),rules:raw(seed.eventTemplates),profiles:raw(seed.profiles)};
  const context={transientApiCleanup:[]};
  if(id==='RULE-016'){
    context.generatedRule={id:'1',label:'1',prior:catalog.vaRules.map(v=>v.id),type:'hidden',generated:'va-rule',visible:true};
    catalog.vaRules.push({...catalog.vaRules[0],id:'1'});
  }
  if(id==='RULE-022')catalog.profiles.push({...catalog.profiles[0],id:'3920022',fps:9,maxQueue:3});
  if(id==='RULE-092')context.duplicateConflict={id:'9201',shown:true,detail:'이벤트 템플릿 ID 9201는 이미 사용 중입니다.'};
  const vlm=fixture('v390_vlm_promotion_trust_boundary/cases');
  const axes=['latency','jsonStability','explanationQuality','hallucinationRisk','languageQuality'];
  const candidates=['passed','review','failed'].map((k,i)=>{
    const c=vlm.candidates[k],scores=['ppppp','ppppr','ffrfp'][i];
    const [total,p50,p95]=[[0.93,8200,9700],[0.82,6100,6100],[0.18,34000,34000]][i];
    return {...c,evaluation:{status:c.status},provenanceRef:{candidateDigest:c.digest},score:{total},
      latencyMs:{p50,p95},selection:{reason:'No benchmark PASS. 벤치마크 미실시'},
      dimensions:Object.fromEntries(axes.map((a,j)=>[a,({p:'passed',f:'failed',r:'review-required'})[scores[j]]]))};
  });
  const selected=candidates[0],profileRoot='/ops/api/vlm/profiles',stored=new Map();
  const request=async(method,path,payload,status)=>{
    const target=path.split('/').at(-1);
    if(path.endsWith('/catalog'))return {json:structuredClone(catalog)};
    if(path.endsWith('/evaluation-results'))return {json:{profileCandidates:candidates,catalogRevision:vlm.catalogRevision}};
    if(method==='PUT'){
      assert(!stored.has(target) && status.includes(200));
      const record=structuredClone(payload);
      if(path.startsWith(profileRoot)){
        const active=record.activation.enabled;
        record.evaluation={candidateId:record.evaluation.candidateId,status:active?'passed':'not-run',dimensions:active?selected.dimensions:{}};
      }else catalog.rules.push(record);
      stored.set(target,record);
    }
    assert(status.includes(stored.has(target)?200:404));
    return {json:{[path.startsWith(profileRoot)?'vlmProfile':'rule']:structuredClone(stored.get(target))}};
  };
  if(['UI-028','UI-030','UI-049','SAFE-056'].includes(id)){
    const runtime=createV390UiCaseRuntime({rootDir:process.cwd(),httpBase:'http://fixture.invalid'});
    await assert.rejects(runtime.prepareCase(item),/requires a self-contained runtime descriptor/);
  }
  await preparePanelRecords(id,request,context);
  assert.deepEqual(context.transientApiCleanup.map(x=>x.split('/').at(-1)),[...stored.keys()]);
  const el=(v='')=>({innerText:v,textContent:v,value:v,disabled:false,getClientRects:()=>[{}],dispatchEvent(){}});
  const labels=['감지','진입','이탈','라인 통과','라인 통과','라인 통과','침입 후 체류','재진입','역방향 이동',
    '라인 통과 후 영역 침입','배회','영역 점유'];
  const tables={
    opsVaRuleRows:catalog.vaRules.map(v=>[v.id,'Channel '+v.source.file,v.templateStart.ruleId+' 감지',v.analysis.profileId,
      ({none:'Tracking off',lite:'Lite tracker',bytetrack:'ByteTrack','kalman-lite':'Kalman-lite'})[v.analysis.trackingPolicy.tracker]+
        ' Re-ID '+v.analysis.trackingPolicy.reid,'영역 4점','출력',v.enabled?'활성':'비활성']),
    opsProfileRows:catalog.profiles.map(p=>[p.id]),
    opsEventRuleRows:catalog.rules.map((v,i)=>[v.id,v.scenario?'시나리오':'이벤트',labels[i]||'재진입']),
  };
  const nodes={};
  for(const [t,entries] of Object.entries(tables))nodes[t]={...el(),querySelectorAll:()=>entries.map(row=>({
    dataset:{opsRuleId:row[0]},closest:()=>({cells:row.map(el)})}))};
  const profile=catalog.profiles.find(p=>p.id===(id==='RULE-022'?'3920022':'9101'));
  const inputs={opsProfileIdDisplay:profile.id,opsProfileDetectorSelect:'yolo',opsProfileFpsInput:profile.fps,
    opsProfileQueueInput:profile.maxQueue,opsProfileInputWidthInput:640,opsProfileInputHeightInput:640,
    opsVaRuleIdDisplay:9301,opsVaRuleChannelSelect:9001,opsVaRuleTemplateSeedSelect:9201,opsVaRuleProfileSelect:9101,
    opsVaRuleEnabledInput:'true',opsVaRuleTrackerSelect:'none',opsVaRuleReidSelect:'off',
    opsVaRuleGeometryPointsInput:'0.18,0.18\n0.82,0.18\n0.82,0.78\n0.18,0.78',
    opsEventRuleIdDisplay:9249,opsEventRuleDetailSummary:'A→B 지정 영역 · 영역 zone-a · 재진입 zone-b',
    opsEventRulePresetSummary:'source zone 이탈 후 reEntryZoneIds destination 진입',
    opsRulesReviewEventTypeDetail:'저장 후 EventRecord eventType 후보는 re-entry입니다.'};
  for(const [k,v] of Object.entries(inputs))nodes[k]=el(String(v));
  nodes.opsEventRuleReEntryModeSelect={...el(),selectedOptions:[el('A→B')]};
  nodes.opsVaRuleTrackerSelect.dispatchEvent=()=>{
    const n=nodes.opsVaRuleReidSelect;n.disabled=nodes.opsVaRuleTrackerSelect.value==='none';if(n.disabled)n.value='off';
  };
  const lists=[catalog.vaRules,catalog.rules,catalog.profiles];
  nodes.opsRulesValidationList={querySelectorAll:()=>lists.flatMap((list,i)=>list.length===new Set(list.map(x=>x.id)).size?[]:
    [{...el(),querySelector:s=>el(s==='.chip'?'duplicate':['중복 채널 분석 설정 ID 9301','중복 이벤트 템플릿 ID 9201','중복 분석 프로파일 ID 9101'][i])}])};
  const dom={document:{getElementById:k=>nodes[k]??=el()},openOpsRulesEditor:()=>{},opsCatalogVaRules:lists[0],
    opsCatalogEventTemplates:lists[1],opsCatalogProfiles:lists[2],opsRulesRenderValidationIssues(){},opsRulesBuildValidationIssues(){},
    opsRulesFindChannelById:()=>({displayName:'Channel',source:{file:'va_four_scene_sample.mp4'}}),opsRulesUpdateReviewLoop(){},
    opsRulesBuildDraftReview:()=>({payload:id==='RULE-040'?catalog.vaRules[0]:stored.get('9249')})};
  const option='local-qwen3-vl-8b',cloud='cloud-gemini-2-5-flash',guard='not-applicable enforced';
  const disabledOptions=[['gemini-2.5-flash','no transfer','privacy-mode-disallows-cloud'],
    ['Gemma family','review required','custom-terms-license-review-required']].map(([model,reason,disabledReason])=>({model,reason,disabledReason}));
  const combined=['UI-023','UI-029'].includes(id);
  const prior={id:key,model:selected.model,selectedOptionId:option,promptProfile:selected.promptProfile,
    activation:{status:'disabled',enabled:false,fallbackProfileId:'',disabledReason:'review4-runtime-fixture'},
    evaluation:{status:'not-run'},runtimeContract:{runtimeCallAllowed:false,providerCallAllowed:false}};
  const saved={...prior,activation:{...prior.activation,status:'pending-evaluation',disabledReason:'evaluation-not-run'}};
  const cells=p=>profileOutput([p])[0].cells;
  function screen(route){
    let privacy='local-only',opt='not-acknowledged',choice=id==='UI-026'?'local-qwen3-vl-4b':option,ack=0;
    const calls=[];
    if(combined && route==='/ops/vlm'){
      const get=p=>({method:'GET',path:profileRoot,response:{json:()=>({profiles:p})}});
      calls.push(get([prior]),{method:id==='UI-023'?'PUT':'DELETE',path:profileRoot+'/'+key,status:200,
        request:{postDataJSON:()=>structuredClone(saved)},response:{json:()=>({vlmProfile:saved})}},get(id==='UI-023'?[saved]:[]));
    }
    const dry=()=>{
      const options=[option,'local-qwen3-vl-4b',...(privacy==='local-only'?[]:[cloud])].map((id,i)=>({id,
        actionType:i===2?'cloud-api-connection-dry-run':'local-model-install-dry-run',model:i===2?'gemini-2.5-flash':candidates[i].model,
        selectable:i!==2||opt==='acknowledged',impact:{localRuntimeReadiness:{status:'missing'}}}));
      return {options,disabledOptions,pcCapability:{hardwareClass:'local-standard'},privacy:{mode:privacy,cloudOptInState:opt},
        contractInvariants:Object.fromEntries('installPerformed connectionPerformed runtimeVlmCallPerformed profileStored sidecarStored cloudProviderApiCalled credentialsStored modelArtifactDownloaded viewerClientExposureAdded'.split(' ').map(k=>[k,false])),
        decision:{singleSelectionRequired:true,selectableOptionIds:options.filter(o=>o.selectable).map(o=>o.id)}};
    };
    const reply=async p=>{
      if(p.endsWith('/catalog'))return structuredClone(catalog);
      if(p.endsWith('/dashboard'))return {view:{viewId:'9001'}};
      if(p.endsWith('dry-run'))return dry();
      if(p===profileRoot)return {profiles:[...stored.values(),...(id==='UI-023'?[saved]:[])]};
      if(p.endsWith('guard'))return {workflowContract:{serverVerificationRequired:true}};
      if(p.endsWith('results'))return {profileCandidates:candidates,catalogRevision:vlm.catalogRevision};
      assert.fail('unexpected panel call '+p);
    };
    let technical=false;
    const page={url:()=>new URL(route,'http://fixture.invalid').href,waitForFunction:async()=>{},
      selectOption:async(s,v)=>{
        if(s==='#opsVlmPrivacyMode')privacy=v;else opt=v;
        const url='http://fixture.invalid/?privacyMode='+privacy+'&cloudOptIn='+opt;
        calls.push({method:'GET',path:'/ops/api/vlm/install-connection/dry-run',response:{url:()=>url}});
      },
      locator:s=>({waitFor(){},count:()=>s.includes('data-vlm-profile-row')?1:0,
        getAttribute:key=>s==='#vlm-tech'&&key==='open'&&technical?'':null,
        click(){if(s.includes(cloud))choice=cloud;if(s==='#vlm-tech > summary')technical=!technical;},isDisabled:()=>ack<2,
        check(){ack++;},isVisible:()=>true,
        locator:()=>({allInnerTexts:()=>cells(stored.get(s.split('"')[1])),
          evaluateAll:fn=>fn(profileOutput([stored.get(s.split('"')[1])])[0].parts)})}),
      evaluate:async(fn,arg)=>{
        const code=String(fn);
        if(code.includes('whoami'))return route.startsWith('/client')?'viewer':{role:item.accountRole,username:'user',authenticated:true};
        if(code.includes('document.body.innerText'))return 'scoped page';
        if(code.includes('opsVaRuleRows'))return Function(...Object.keys(dom),'id','return ('+code+')(id)')(...Object.values(dom),arg);
        if(code.includes('control("PrivacyGuardList")')){
          const remote=choice===cloud;
          const chip=innerText=>({...el(innerText),checked:false});
          const cards=[['외부 전송',remote?(ack?'acknowledged':'ack-required'):'not-applicable'],
            ['Provider logging',remote?(ack===2?'accepted':'review-required-before-activation'):'not-applicable'],['Redaction','enforced']]
            .map(([title,status])=>({...el(),querySelectorAll:s=>[chip(s.endsWith('strong')?title:s.endsWith('span')?status:
              title==='외부 전송'?(remote?'cloud provider 후보는 profile 저장 전 외부 전송 경고 확인과 provider policy 검토가 필요합니다.':'local 후보는 외부 provider 전송을 만들지 않습니다.'):
              title==='Redaction'?'credential, prompt, raw response, source URL, raw frame bytes는 profile, sidecar, viewer/client에 저장하거나 노출하지 않습니다.':
              remote?'provider logging/retention/terms 검토는 저장 payload의 privacyGuard에 accepted 상태로 남깁니다.':'local runtime 후보에는 provider logging review가 적용되지 않습니다.')]}));
          const nodes={PrivacyGuardList:{querySelectorAll:()=>cards},OptionRows:{querySelectorAll:()=>[
            {...chip('선택됨'),dataset:{vlmOptionId:choice}}]},PrivacyMode:el(privacy),CloudOptIn:el(opt),
            ExternalTransferWarningAck:{checked:ack>0,disabled:!remote},ProviderLoggingReviewed:{checked:ack>1,disabled:!remote},
            SaveProfile:{disabled:remote&&ack<2}};
          return Function('document','getComputedStyle','return ('+code+')()')({getElementById:id=>nodes[id.slice(6)]},()=>({visibility:'visible'}));
        }
        if(code.includes('opsVlmOptionRows')){
          assert(technical);
          const {options}=dry(),picked=options.find(o=>o.id===choice);
          return {hardware:'local-standard',transfer:privacy==='local-only'?'local only':'cloud allowed',guard,
            runtime:['user-supplied-local-runtime','missing-model','not-run','missing-model','local-only','default-off'],
            disabled:disabledOptions.map(x=>[x.model,x.reason,x.disabledReason]),
            rows:options.map(o=>[o.id,o.id,o.model,!o.selectable,choice===o.id?'선택됨':'선택',o.id===cloud?'클라우드':'이 장비','resources',true]),
            selection:picked.model+' · '+picked.actionType};
        }
        if(code.includes('FallbackProfileId'))return ['test','','reason','pending-evaluation',false,'a','b','c','d',false,false];
        if(code.includes('buildOpsVlmProfilePayload')){
          const rows=candidates.map(c=>{
            const b={dataset:{vlmEvaluationCandidateId:c.id},disabled:c.status==='failed'};
            const cells=[el(c.id===selected.id?'반영됨':'profile draft 반영'),el(c.model+'\n'+c.promptProfile.id+' · '+c.promptProfile.language),
              el(axes.map(k=>k+':'+c.dimensions[k]).join(' · ')+'\nscore '+c.score.total+' · latency P50 '+c.latencyMs.p50+'ms / P95 '+c.latencyMs.p95+'ms'),
              {...el(c.status+'\n'+c.selection.reason),querySelectorAll:()=>[el(c.status)]}];
            return {...el(),dataset:{vlmEvaluationRow:c.id},cells,querySelector:s=>s==='button'?b:el(c.model)};
          });
          const controls={EvaluationRows:{querySelectorAll:()=>rows},PromptProfile:el(selected.promptProfile.id),
            EvaluationStatus:{...el('passed (server catalog)'),readOnly:true},ActivationStatus:el('pending-evaluation'),
            EvaluationSelectionSummary:el(selected.model+' · event-review-default · passed'),ProfileEnabled:{checked:false},
            EvaluationPromotionGuardStatus:el('serverVerification=true / clientDeclaredEvaluationRejected=true / runtimeCall=false / providerCall=false')};
          return Function('document','buildOpsVlmProfilePayload','return ('+code+')()')({getElementById:id=>controls[id.slice(6)]},
            ()=>({selectedOptionId:option,evaluation:{candidateId:selected.id,expectedCatalogRevision:vlm.catalogRevision,expectedProvenanceDigest:selected.digest}}));
        }
        if(code.includes('tr.dataset.vlmProfileRow'))return [key,...cells(saved)];
        if(code.includes('missing VLM profile'))return structuredClone(stored.get(arg.split('/').at(-1)));
        if(code.includes('redirect'))return 403;
        if(code.includes('catalog reread'))return;
        assert.fail('unexpected screen evaluation '+code.slice(0,70));
      }};
    return {page,calls,reply,dry};
  }
  const main=screen(item.screenRoute);
  const browser={readCaseScreens:fn=>fn(main,async(_,route,visit)=>visit(screen(route)))};
  const deps={descriptor:{auth:{usernames:{[item.accountRole]:'user'},defaultViewId:'9001'}},
    requestEndpoint:async()=>({json:main.dry()}),freshRoleStorageState:async()=>'/owned'};
  const observed={action:{correlationId:item.oracle.primaryActionCorrelationId},
    semanticReadback:{observation:{runtimeMutationReadback:mutation}}};
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'scope-profile-'));
  try{
    deps.descriptor.registrySeedPayloadPaths={analysis:path.join(root,'analysis.json')};
    fs.writeFileSync(deps.descriptor.registrySeedPayloadPaths.analysis,JSON.stringify({vlmProfiles:[...stored.values()]}));
    observed.scopeReadback=JSON.parse(JSON.stringify(await observeScope(item,context,browser,observed,deps)));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
  return observed;
}

test('Rule and VLM panels bind the selected registration, displayed result and the independent stored owner',async()=>{
  const {verifyScopeReadback,scopeScreens}=await import('./feature_observations.mjs');
  const variants={
    'RULE-002':r=>r.panel.table[2][3]='generic',
    'RULE-007':r=>r.panel.detail.points='0,0',
    'RULE-015':r=>r.panel.table[6][8]='비활성',
    'RULE-016':r=>r.generated.prior.push('1'),
    'RULE-022':r=>r.panel.policy.fields[2]='1',
    'RULE-025':r=>r.panel.table[4][5]='ByteTrack Re-ID assist',
    'RULE-040':r=>r.panel.normalized[4]='assist',
    'RULE-092':r=>r.panel.duplicates.pop(),
    'UI-049':r=>r.panel.zone.summary='같은 영역',
    'SAFE-056':r=>r.panel.zone.destination=['zone-c'],
    'UI-022':r=>r.cloud.states[0].options[2][2]=true,
    'UI-023':r=>r.change.after[3]='different',
    'UI-024':r=>r.cloud.steps[1].blocked=false,
    'UI-025':r=>r.dry.cells.disabled[0][1]='',
    'UI-026':r=>r.dry.cells.rows[0][4]='선택됨',
    'UI-027':r=>r.cloud.writes++,
    'UI-028':r=>r.display[1].cells[3]='foreign',
    'UI-029':r=>r.change.after=r.change.before,
    'UI-030':r=>r.display[0].dimensions.jsonStability='failed',
    'UI-033':r=>r.dry.cells.runtime[1]='ready',
    'UI-034':r=>r.evaluation.view.rows[1][5]='passed',
    'UI-111':r=>r.evaluation.view.payload.status='passed',
  };
  assert.deepEqual(Object.keys(variants).sort(),[...scopeScreens].filter(([,g])=>g==='rules'||g==='vlm').map(([id])=>id).sort());
  for(const [id,mutate] of Object.entries(variants)){
    const key=id==='RULE-016'?'1':id==='RULE-022'?'3920022':id.toLowerCase()+'-review4-fixture';
    const observed=await scopedPanelFixture(id,{fixtureId:key,changed:true,method:'PUT',rendered:{list:{id:key},detail:{id:key}}});
    const check=o=>verifyScopeReadback(registeredExactCase(id),o);
    check(observed);
    for(const change of [mutate,r=>r.role='viewer',r=>r.closed=false,r=>r.action='foreign',
      ...(id==='RULE-015'?[r=>r.panel.table[1][3]='92020',r=>r.panel.table[1][4]='91020']:[]),
      ...(id==='UI-024'?[
        r=>r.cloud.steps[0].cards[1][1]=['review-required'],r=>r.cloud.steps[1].cards[1][1]=['review-required'],
        r=>r.cloud.steps[2].cards[1][1]=['review-required-before-activation'],r=>r.cloud.steps[2].cards[1][1]=['review-required'],r=>{r.cloud.steps[2].cards[0][1]=['ack-required'];r.cloud.steps[2].cards[1][1]=['review-required']},
        r=>r.cloud.steps[2].cards.reverse(),r=>r.cloud.steps[0].cards[0][3]=r.local.cards[0][3],r=>r.cloud.steps[2].cards[1][1].push('accepted'),
        r=>r.cloud.steps[2].cards[1][1]=[],r=>r.local.cards[0][1]=['ack-required'],r=>r.cloud.steps.reverse(),
        r=>r.cloud.steps[2].cards[1][1]=['not-accepted'],r=>r.cloud.steps[1].checks[0][0]=false,
        r=>r.cloud.selected.contractInvariants.credentialsStored=true,r=>r.cloud.selected.contractInvariants.cloudProviderApiCalled=true]:[]),
      ...(['UI-030','UI-034','UI-111'].includes(id)?[
        r=>r.evaluation.view.rows[0][5]+=' · jsonStability:failed',
        r=>r.evaluation.view.rows[0][5]=r.evaluation.view.rows[0][5].replace('latency:passed','jsonStability:passed'),
        r=>r.evaluation.view.rows[0][6]+=' benchmark PASS',r=>r.evaluation.view.rows[0][7].push('failed'),
        r=>{r.evaluation.catalog[0][4].latency='failed';r.evaluation.view.rows[0][5]=r.evaluation.view.rows[0][5].replace('latency:passed','latency:failed')},
        r=>r.evaluation.view.rows[0][0]+='0',r=>r.evaluation.view.rows[0][4]+=' other',r=>r.evaluation.catalog[0][6]=1]:[]),
      ...(id==='UI-034'?[r=>r.evaluation.after[0]=r.evaluation.after[1],r=>r.evaluation.view.selected='other']:[]),
      ...(['UI-028','UI-030'].includes(id)?[r=>r.display[0].saved[3]='en',r=>r.display[0].planning.pop(),r=>r.display[0].planning[2][2]=false,
        r=>r.display[0].planning[3][1]='languageQuality:failed',r=>r.display[0].cells[2]+=' benchmark PASS']:[]),
      ...(id==='UI-025'?[r=>r.dry.cells.rows[0][5]='local-model-install-dry-run',r=>r.dry.cells.rows[0][5]='클라우드']:[]),
      ...(id==='UI-028'?[r=>r.display[1].saved[9]='foreign',r=>r.display[2].saved[9]='foreign']:[]),
      ...(id==='UI-030'?[r=>r.display[0].cells[2]='passed active',r=>r.display[0].cells[2]+=' jsonStability:failed',r=>r.display[0].cells[1]+=' benchmark PASS',r=>r.display[0].cells[4]+=' benchmark PASS',r=>r.evaluation.view.rows[0][4]=r.evaluation.view.rows[0][4].replace('ko-en',''),
        r=>r.display[0].candidate=r.evaluation.catalog[1][0]]:[]),
      ...('dry' in observed.scopeReadback?[r=>r.viewer.denied=200,r=>r.exposed++,
        r=>{r.dry.options[0][1]=r.dry.cells.rows[0][2]='unrelated';}]:[])]){
      const x=structuredClone(observed);change(x.scopeReadback);
      assert.throws(()=>check(x),{code:'ERR_ASSERTION'},id);
    }
  }
});

// 정적 계약 또는 비어 있는 번들 목록이 실제 거부·복원과 운영자 동의 화면을 대신할 수 없다.
test('VLM profile refusals retain the same object and restore disabled state on errors',async()=>{
  const {observeVlmRefusals,bundleDispatch}=await import('./managed_api_observations.mjs');
  assert.match(bundleDispatch(projectRoot),/^[0-9a-f]{64}$/);
  const initial={id:'owned',selectedOptionId:'local-qwen3-vl-8b',activation:{enabled:false},
    runtimeContract:{mode:'disabled',status:'disabled',runtimeCallAllowed:false}};
  for(const fault of ['','rejection','readback','restore']){
    let state=structuredClone(initial),rejected=0,restored=0;
    const request=async(method,path,value,status)=>{
      if(path.includes('dry-run?'))return {json:{options:[{id:initial.selectedOptionId,impact:{localRuntimeReadiness:{status:'missing'}}}]}};
      assert.equal(path,'/ops/api/vlm/profiles/owned');
      if(method==='GET'){
        if(fault==='readback'&&state.runtimeContract.status==='missing-model')throw Error('lost readback');
        return {json:{vlmProfile:structuredClone(state)}};
      }
      assert.equal(method,'PUT');
      if(status===400){
        rejected++;
        if(fault==='rejection')state.id='changed';
      }else if(value.runtimeContract.status==='disabled'){
        restored++;
        if(fault!=='restore')state=structuredClone(value);
      }else state=structuredClone(value);
      return {status};
    };
    const run=()=>observeVlmRefusals(request,initial);
    if(!fault)await run();
    else await assert.rejects(run,({rejection:/modified profile/,readback:/lost readback/,restore:/restoration failed/})[fault]);
    if(fault!=='rejection'){assert.equal(rejected,8);assert.equal(restored,1);}
    if(!fault||fault==='readback')assert.deepEqual(state,initial);
  }
});

// 홈 주 조작을 보조로 쓰는 운영 명령도 같은 후보에서 수집한 세 조건을 확인한다.
test('operations cannot borrow home readbacks from a different campaign',()=>{
  const items=JSON.parse(fs.readFileSync(definitionsFile)).features;
  for(const id of ['SAFE-130','SAFE-132','CLIENT-041']){
    const d=items.find(r=>r.id===id),sha256=digest(id),checks={},links={};
    for(const kind of ['normal','error','boundary']){
      checks[kind]={observed:id+kind};
      links[kind]={supplements:[{id,area:'actual-ui',kind,reason:'same entry',observationsSha256:sha256,observed:id+kind}]};
    }
    const receipt={id,commit:'same',tree:'tree',platform:'darwin-arm64',binary:'same',sdk:'sdk',invocationId:'official-ui',
      expect:expectationsForArea(d,'actual-ui')};
    const stage={receipt:{...receipt,invocationId:'stabilization'},checks:links};
    const verify=(patch={})=>verifyScreenLinks(d,new Map([[id+'/actual-ui',{checks,receipt:{...receipt,...patch},sha256}],
      [id+'/stabilization',stage]]));
    verify();
    for(const key of ['commit','tree','binary','sdk','platform','invocationId'])assert.throws(()=>verify({[key]:'stabilization'}));
    for(const kind of ['normal','error','boundary']){
      const link=links[kind].supplements.pop();
      assert.throws(()=>verify(),/missing qualified UI link/);
      links[kind].supplements.push(link);
    }
  }
});

test('privacy transfer acceptance needs the guard screen from the same UI invocation',()=>{
  const d=JSON.parse(fs.readFileSync(definitionsFile)).features.find(x=>x.id==='SAFE-024');
  const base={id:d.id,binary:'fixture',sdk:'fixture',platform:'offline',commit:'fixture',tree:'tree'};
  const sha256=digest('screen'),checks={},links={};
  for(const kind of ['normal','error','boundary']){
    checks[kind]={observed:kind};
    links[kind]={supplements:[{id:d.id,area:'actual-ui',kind,reason:'same screen',observationsSha256:sha256,observed:kind}]};
  }
  const receipt={...base,invocationId:'screen',observations:{sha256},expect:expectationsForArea(d,'actual-ui')};
  const qualified=new Map([[d.id+'/actual-ui',{receipt,checks,sha256}],[d.id+'/stabilization',
    {checks:links,receipt:{...base,invocationId:'stage'}}]]);
  const check=()=>verifyScreenLinks(d,qualified);
  assert.throws(check,/provider guard screen/);
  const guard={sha256,receipt:{...receipt,id:'UI-024'}};
  qualified.set('UI-024/actual-ui',guard);
  check();
  guard.receipt.invocationId='other';
  assert.throws(check,/provider guard screen/);
  guard.receipt.invocationId=receipt.invocationId;
  guard.receipt.commit='other';
  assert.throws(check,/support execution differs/);
});

// 실제 내장 JS만 추출한다. DOM·서버 응답은 비제품 입력이며 전송과 저장 진입점은 제공하지 않는다.
// 실제 저장 행 렌더러로 생성된 각 셀의 텍스트와 계획 항목을 읽는다.
function profileOutput(records){
  const source=fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8');
  const code=source.slice(source.indexOf('      const renderOpsVlmProfiles ='),source.indexOf('\n      };',source.indexOf('      const renderOpsVlmProfiles ='))+9);
  const body={rows:[]};
  Function('document','opsVlmProfiles','escapeHtml','badge','opsVlmWritable',code+';renderOpsVlmProfiles();')(
    {getElementById:()=>body},records,x=>String(x).replaceAll('<','&lt;'),s=>'<span>'+s+'</span>',true);
  return Array.from(body.innerHTML.matchAll(/<tr [^>]*>([\s\S]*?)<\/tr>/g),([,row])=>{
    const cells=Array.from(row.matchAll(/<td[^>]*>(.*?)<\/td>/g),([,v])=>v.replaceAll('<br>','\n').replace(/<[^>]+>/g,''));
    const parts=Array.from(row.matchAll(/data-profile-plan="([^"]+)">([^<]*)</g),
      ([,profilePlan,innerText])=>({dataset:{profilePlan},innerText,checkVisibility:()=>true}));
    return {cells,parts};
  });
}

test('Saved VLM evaluation fields come from the owning row even when the model is shared',()=>{
  const a={id:'a',model:'local',promptProfile:{id:'review',language:'ko'},activation:{status:'active'},evaluation:{
    status:'passed',dimensions:{jsonStability:'passed',languageQuality:'review-required'}}};
  const [first,other]=profileOutput([a,{...a,id:'b',evaluation:{status:'not-run'},promptProfile:{}}]);
  assert.equal(other.cells[2],'not-run active\nprompt: - · language: - · jsonStability: - · languageQuality: -');
  for(const field of ['id','language','jsonStability','languageQuality']){
    const b=structuredClone(a);
    (field in b.promptProfile?b.promptProfile:b.evaluation.dimensions)[field]='<other>';
    const [one,two]=profileOutput([a,b]);
    assert.deepEqual(one.cells,first.cells);
    assert.match(two.cells[2],/&lt;other>/);
    assert.equal(one.cells.length,5);
  }
});

function offlineProduct(source) {
  const definitions=source.split(/(?=^      (?:async )?(?:function|const|let) \w+)/m);
  const bind=(names,globals)=>{
    const code=names.map(n=>definitions.find(s=>s.startsWith('      function '+n+'(')||s.startsWith('      const '+n+' ='))??'').join('\n');
    return Function(...Object.keys(globals),code+'\nreturn {'+names.filter(n=>code.includes(n)).join(',')+'}')(...Object.values(globals));
  };
  const inputs={},node=id=>inputs[id]??={value:'',dataset:{},checked:false,setAttribute(){}};
  const document={getElementById:node,querySelectorAll:()=>[]};
  const seed=JSON.parse(fs.readFileSync('test/fixtures/manual_ui_fulltest_va_seed_matrix.json'));
  const va=seed.vaRules[0].payload;
  node('opsVaRuleTemplateSeedSelect').value=va.templateStart.ruleId;
  const rules=bind(('StoredVaGeometry GeometryHtml FillVaGeometryForm VaGeometryTypeFromItem FormatGeometryPoints '+
    'DefaultPolygonPoints DefaultLinePoints ReadVaRuleForm CurrentGeometryPoints ParseGeometryPoints IsLineEventType')
    .split(' ').map(n=>'opsRules'+n),{document,escapeHtml:String,OPS_RULES_POLYGON_MAX_POINTS:12,OPS_RULES_LINE_MAX_POINTS:2,
    opsVaRuleStartMeta:item=>({templateRuleId:item?.templateStart?.ruleId}),
    findOpsEventTemplateById:id=>seed.eventTemplates.find(x=>x.id===id)?.payload,opsRulesClearGeometryUndo(){},
    opsRulesRenderVaGeometryPreview(){},opsRulesClone:structuredClone,opsRulesFindChannelById:()=>({source:va.source}),
    opsRulesSourcePayload:structuredClone,opsRulesCurrentTrackingPolicy:()=>({}),opsRulesPreferredProfileId:()=>va.analysis.profileId});
  const data=JSON.parse(fs.readFileSync('test/fixtures/v390_vlm_promotion_trust_boundary/cases.json'));
  const profileCandidates=Object.values(data.candidates).map(c=>({...c,evaluation:{status:c.status},provenanceRef:{candidateDigest:c.digest},
    selection:{profileDraftAllowed:c.status!=='failed',enabledDefault:false,activationDefault:'pending-evaluation'}}));
  const options=profileCandidates.slice(0,2).map(c=>({id:c.selectedOptionId,model:c.model,selectable:true}));
  const payload={options,decision:{selectableOptionIds:options.map(x=>x.id)}};
  const vlm=bind(('applyOpsVlmEvaluationCandidate resetVlmSelection syncOpsVlmProfileDraft renderOpsVlmOptions '+
    'opsVlmSelectedOption opsVlmOptionUsesExternalTransfer opsVlmSelectedEvaluationCandidate opsVlmEvaluationCandidates '+
    'opsVlmSlug opsVlmControlValue opsVlmRuntimeForOption buildOpsVlmProfilePayload buildOpsVlmRuntimeContract '+
    'renderOpsVlmPrivacyTransferGuard renderOpsVlmEvaluationResults opsVlmEvaluationDimensionText').split(' '),
    {document,opsVlmLastPayload:payload,opsVlmEvaluationPayload:{profileCandidates,catalogRevision:data.catalogRevision},
      opsVlmProfiles:[],opsVlmSelectedOptionId:'',opsVlmSelectedEvaluationCandidateId:'',opsVlmPendingDelete:'',opsVlmWritable:true,
      opsVlmProfileStatus(){},setText:(id,v)=>node(id).innerText=v,renderBadges(){},badge:v=>'<span>'+v+'</span>',
      renderOpsVlmEvaluationPromotionGuard(){},opsVlmResourceText:()=>'',escapeHtml:String});
  node('opsVlmActivationStatus').value='pending-evaluation';
  vlm.renderOpsVlmOptions(payload);
  return {node,va,vlm,rules,payload,profileCandidates};
}

test('Stored VA geometry survives inspection, unrelated edits, explicit edits and template readback',()=>{
  const {node,va,rules:r}=offlineProduct(fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8'));
  const points=node('opsVaRuleGeometryPointsInput'),copy=structuredClone(va);
  const line={type:'line',direction:'reverse',points:va.geometry.points.slice(0,2)};
  for(const value of [va,{event:{region:line}},{...va,event:{region:line}},{...va,geometry:line}]){
    const wanted=value.event?.region??value.geometry;
    r.opsRulesFillVaGeometryForm(value);
    assert.match(r.opsRulesGeometryHtml(value),wanted===line?/역방향/:/4점/);
    assert.equal(points.value,wanted.points.map(p=>p.x+','+p.y).join('\n'));
    node('opsVaRuleNameInput').value='renamed';
    const save=()=>r.opsRulesReadVaRuleForm(value,'9301').payload;
    const payload=save();
    assert.equal(payload.templateStart.ruleId,'9201');assert(!('geometry' in payload));
    assert.deepEqual(payload.event.region.points,wanted.points);
    if(wanted===line)assert.equal(payload.event.region.direction,'reverse');
    points.value='0.32,0.46\n'+points.value.split('\n').slice(1).join('\n');
    r.opsRulesFillVaGeometryForm(save());
    assert.match(points.value,/^0\.32,0\.46\n/);
  }
  assert.deepEqual(va,copy);
  r.opsRulesFillVaGeometryForm({});assert.match(points.value,/^0\.2,0\.22/);
  for(const geometry of [{},{type:'line',points:[{}]},{...line,type:'other'},{...line,points:[{x:2,y:1},line.points[1]]}]){
    r.opsRulesFillVaGeometryForm({geometry});assert.equal(points.value,'');assert.match(r.opsRulesGeometryHtml({geometry}),/오류/);
  }
});

test('Server evaluation changes the reference and prompt only, without resetting draft, consent or activation',()=>{
  const {node,profileCandidates:cs,vlm:v,payload}=offlineProduct(fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8'));
  const fields='ProfileId FallbackProfileId DisabledReason ActivationStatus ProfileEnabled HardwareClass RuntimeReadiness PrivacyMode CloudOptIn ExternalTransferWarningAck ProviderLoggingReviewed'.split(' ');
  const state=()=>fields.map(k=>{const el=node('opsVlm'+k);return [el.value,el.checked]});
  const apply=c=>v.applyOpsVlmEvaluationCandidate(c);
  const build=()=>v.buildOpsVlmProfilePayload();
  assert.equal(build().id,'vlm-local-qwen3-vl-8b');
  for(const c of [cs[0],cs[0],cs[1]]){
    const before=state();apply(c);assert.deepEqual(state(),before);
    assert.deepEqual(build().evaluation,{candidateId:c.id,expectedCatalogRevision:'v390-add1-03-2026-07-10',expectedProvenanceDigest:c.digest});
    assert.equal(build().promptProfile.id,c.promptProfile.id);assert.equal(build().model,c.model);
    node('opsVlmProfileId').value='custom';node('opsVlmDisabledReason').value='operator';
  }
  for(const c of [cs[2],{...cs[2],evaluation:{status:'passed'}},null]){
    const original=build();apply(c);assert.deepEqual(build(),original);
  }
  for(const k of ['ProfileEnabled','ProviderLoggingReviewed','ExternalTransferWarningAck']){
    const el=node('opsVlm'+k);el.checked=true;const before=state();apply(cs[0]);
    assert.deepEqual(state(),before);assert.equal(build().evaluation.candidateId,cs[1].id);el.checked=false;
  }
  v.resetVlmSelection();v.renderOpsVlmOptions(payload);
  assert.equal(build().evaluation.candidateId,'');assert.equal(build().id,'vlm-local-qwen3-vl-8b');
});

// 실제 관측기의 입력 경계에서만 Playwright와 로컬 JSON 응답을 대역으로 바꾼다.
// 공개용 ZIP은 기존 projection의 적격 결과를 실제 바이트로 만들고 필드 단위 변형에도 사용한다.
function publicFixture(eventId,expiresAtMs,createdAtMs){
  const compaction=eventId.startsWith('compaction-');
  const summaryText=compaction?'intrusion-dwell person':'presence person';
  const terms=compaction?[eventId.split('-')[1],'active','channelid','classname','compaction','dwell','event','eventid','eventrecord','eventtype','incident','incidentid']:
    [eventId.split('-')[1],'channelid','classname','event','eventid','eventrecord','eventtype','fixture','incident','incidentid','open','person'];
  return {schema:'media-server.v250.redacted-incident-evidence-bundle.v1',releaseSafe:true,createdAtMs,expiresAtMs,
    eventId,scope:'release-safe-redacted-incident-evidence',bundleFormat:'zip',inputEvidence:{snapshotProvided:true,clipProvided:false},
    searchResults:[{eventId,summaryText,terms}],timelineSummary:[{stage:'event-record',summaryText},
      {stage:'release-safe-export',summaryText:'raw evidence files excluded'}],
    retentionExportHardening:{schema:'media-server.v310.retention-export-hardening.v1',implementedInStep:'V310-S08',
      releaseSafeExportExcludesEncodedMedia:true,encodedClipLifecycleCleanup:'event-retention-cleanup',auditAction:'export-bundle',
      bundleExpiry:'signed-token-expiresAtMs',expiredBundleCleanup:'token-expiry-no-server-file'},
    redactionPolicy:{redactedFields:['restricted-material'],excludedMaterials:['raw-evidence','snapshot-file','clip-frame-file',
      'source-url','developer-url','credential','debug-counters','provider-prompt-response']},
    ...Object.fromEntries('rawEvidenceIncluded sourceLocatorIncluded credentialIncluded providerMaterialIncluded debugMaterialIncluded eventPostPayloadChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged encodedClipIncluded encodedClipManifestIncluded encodedClipPathIncluded encodedClipMediaIncluded'.split(' ').map(k=>[k,false]))};
}

function syntheticZip(manifest,extra='',raw){
  return execFileSync('python3',['-IB','-c',`
import io,sys,json,zipfile
b=io.BytesIO()
with zipfile.ZipFile(b,'w') as z:
    z.writestr('manifest.json',sys.stdin.buffer.read())
    if sys.argv[1]: z.writestr(sys.argv[1],'extra')
    if sys.argv[2]:
        row=json.loads(sys.argv[2])
        z.writestr('event-record.json',sys.argv[2])
        z.write(row['snapshotPath'],'evidence/snapshot/'+row['eventId']+'.ppm')
data=bytearray(b.getvalue())
if not sys.argv[1] and not sys.argv[2]:
    cd=int.from_bytes(data[-6:-2],'little')
    data[10:14]=data[cd+12:cd+16]=bytes(4)
    data[cd+5]=0
    data[cd+38:cd+42]=bytes(4)
sys.stdout.buffer.write(data)
`,extra,raw?JSON.stringify(raw):''],{input:JSON.stringify(manifest),stdio:['pipe','pipe','pipe']});
}

const unsafeExports=[
  m=>m.redactionPolicy.redactedFields=[],m=>m.providerMaterial={prompt:'DUMMY_CANARY'},m=>m.inputEvidence.snapshotBytes=[80,54,10,50,32,49,10,50,53,53,10,0,0,0,255,255,255],
  m=>m.searchResults[0].rawEvidence={clipBytes:[1,2,3]},m=>m.providerMaterialIncluded=true,
  m=>m.timelineSummary[0].summaryText=m.searchResults[0].summaryText='different event',
  m=>m.searchResults[0].terms[0]='unrelated',m=>m.retentionExportHardening.raw={data:['dummy']}];

// #55와 동일한 발급, 파일, 거부 순서로 별개의 raw/public ZIP 바이트를 만든다.
const foreignBytes=Buffer.from('P3\n1 1\n255\n255 0 0\n');
// 중앙 디렉터리와 manifest는 유지한 채 로컬 전용 필드나 간격에 별도 자료를 삽입한다.
function insertUnlisted(zip,extra){
  const cd=zip.readUInt32LE(zip.length-6),at=extra?43:cd;
  const payload=extra?Buffer.concat([Buffer.from([1,2,19,0]),foreignBytes]):foreignBytes;
  const out=Buffer.concat([zip.subarray(0,at),payload,zip.subarray(at)]);
  out.writeUInt32LE(cd+payload.length,out.length-6);
  if(extra)out.writeUInt16LE(payload.length,28);
  return out;
}
const unsafeLayouts=[z=>Buffer.concat([z,foreignBytes]),z=>insertUnlisted(z,true),
  z=>Buffer.concat([z,Buffer.from('{"providerMaterial":{"prompt":"dummy"}}')]),
  z=>insertUnlisted(z,false),z=>Buffer.concat([foreignBytes,z]),
  z=>{z.writeUInt16LE(8,8);return z;},z=>{z.writeUInt32LE(z.readUInt32LE(18)+1,18);return z;}];

async function ownedBundle(compact,alter=()=>{},attachment='',layout=z=>z){
  const {observeEvidenceAccess}=await import('./managed_api_observations.mjs');
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'event-export-'));
  try{
    const rows=compact.ids.map(eventId=>({eventId,streamId:'test',channelId:'test',snapshotPath:path.join(root,eventId+'.ppm')}));
    for(const row of rows)fs.writeFileSync(row.snapshotPath,'P3\n1 1\n255\n255 0 0\n');
    return await observeEvidenceAccess({rows},async(route,method)=>{
      const u=new URL(route,'http://offline'),q=u.searchParams;
      if(method==='DELETE')return Response.json({error:'evidence file deletion is disabled by policy'},{status:403});
      const eventId=q.get('eventId'),releaseSafe=q.has('releaseSafe'),expiresAtMs=Number(q.get('expiresAtMs'));
      if(u.pathname.endsWith('bundle-token')){
        const token=releaseSafe?'limited':'opaque';q.set('token',token);
        return Response.json({releaseSafe,token,status:'event-evidence-bundle-token',expiresAtMs,maxAgeMs:60000,
          cleanupPolicy:'token-expiry-no-server-file',bundleUrl:'/lab/analysis/events/evidence/bundle?'+q});
      }
      if(!u.pathname.endsWith('/bundle'))return new Response(fs.readFileSync(q.get('path')));
      if(!q.has('token')||q.get('token')==='invalid')return Response.json({error:expiresAtMs===1?'evidence bundle link has expired':
        'evidence bundle token is invalid'},{status:400});
      if(releaseSafe){
        const value=publicFixture(eventId,expiresAtMs,expiresAtMs-59000);
        alter(value);
        return new Response(layout(syntheticZip(value,attachment)));
      }
      const snapshotPath=q.get('snapshotPath');
      return new Response(syntheticZip({schema:'media-server.va.event-evidence-bundle.v1',eventId,snapshotPath,clipPath:'',
        entries:['event-record.json','evidence/snapshot/'+eventId+'.ppm'],expiresAtMs,exportPolicy:{bundleSignedToken:true},
        deletePolicy:{evidenceFileDelete:false}},'',rows[0]));
    });
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}

test('Public export rejects extra material before projection and on independent sealed readback',async()=>{
  const {validateBundle}=await import('./current_feature_registry.mjs');
  const ids=['compaction-123456789-1','compaction-123456789-2'],before=[digest('before')];
  const compact={ids,selected:ids[0],before,after:before,retained:ids,policy:{compactionDelete:true,
    evidenceFileDelete:false,evidenceFileDeletePermission:'blocked-for-all-roles'}};
  const original=JSON.parse(JSON.stringify(await ownedBundle(compact)));
  validateBundle(compact,original);
  for(const alter of unsafeExports){
    await assert.rejects(()=>ownedBundle(compact,alter),/unexpected release projection/);
    const mixed=structuredClone(original),r=mixed.release;
    alter(r.manifest);
    const bytes=syntheticZip(r.manifest);
    r.zip=bytes.toString('base64');
    mixed.responses[7].bytes=bytes.length;
    mixed.responses[7].sha256=r.digest=digest(bytes);
    assert.throws(()=>validateBundle(compact,mixed),/unexpected release projection/);
  }
  for(const layout of unsafeLayouts){
    await assert.rejects(()=>ownedBundle(compact,undefined,'',layout),/release ZIP/);
    const mixed=structuredClone(original),r=mixed.release;
    const bytes=layout(Buffer.from(r.zip,'base64'));
    r.zip=bytes.toString('base64');
    mixed.responses[7].bytes=bytes.length;
    mixed.responses[7].sha256=r.digest=digest(bytes);
    assert.throws(()=>validateBundle(compact,JSON.parse(JSON.stringify(mixed))),/release ZIP/);
  }
  for(const file of ['manifest.json','extra.bin'])await assert.rejects(()=>ownedBundle(compact,undefined,file),/release ZIP/);
});

async function incidentPanelFixture(id,mutation,alter=()=>{}){
  const j=await import('./v390_ui_case_runtime.mjs');
  const {reviewFields}=await import('./v390_ui_completion_oracle_lib.mjs');
  const item=registeredExactCase(id),target=id.toLowerCase()+'-review4-fixture';
  const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'owned-review-')),write=(key,v)=>{
    const file=path.join(temp,key);fs.writeFileSync(file,JSON.stringify(v));return file;
  };
  const descriptor={temporaryRoot:temp,artifactPaths:{snapshots:temp+'/snapshots'},eventStoragePath:temp+'/events',
    auth:{usernames:{operator:'op'},defaultViewId:'9001'},registrySeedPayloadPaths:{
      views:write('views',{views:[{viewId:'9001',sourceId:'1'}]}),sources:write('sources',{sources:[{sourceId:'1',canonicalSourceKey:'sample'}]})}};
  fs.mkdirSync(temp+'/snapshots');
  const context={fixtureId:target,snapshots:[{path:descriptor.eventStoragePath}],eventRecordFixtureArtifacts:[]};
  const calls=[],status={records:{records:[]}},reviews=[],map=new Map(),params=new URLSearchParams();
  const reviewPath='/ops/api/events/reviews',data={records:reviews},tabs=[],store=new Map();
  const reply=async key=>key===reviewPath?data:status;
  const fixture={status,data,map,calls,store,tabs};
  const body=k=>store.get(k)||Buffer.alloc(0);
  const controls={'#alertDeliveryDryRunResult':'dry-run true · attempts 1 | external delivery not performed | attempt log recorded · audit alert-delivery-dry-run'};
  const lookup=(selector,values)=>map.set(selector,values);
  let location='/ops/events',time=10,count=0;
  const dashboard=()=>{
    location='/ops/dashboard';
    const values=[1+count,1,0,0,0,0,0,1,1],score=2+count++;
    for(const path of ['/ops/api/runtime/status','/ops/api/source-health','/ops/api/events/status'])calls.push({path,status:200,method:'GET'});
    tabs.push({time,route:location,bars:count===1?[['1: 2','100%']]:[['1: 2','67%'],['2: 3','100%']],
      badges:['sample '+count+'/12','page-session-only','longrun evidence 아님'],
      delta:'세션 '+(count===1?'변동 없음':'+1')+' · 스트림 변동 없음 · 분석 변동 없음 · 메타데이터 변동 없음',
      baseline:'baseline 1/1/0 · latest '+(score-1)+'/1/0 · source 1/1 · EventRecord 0'});
    status.runtime={sessionManager:{activeSessions:values[0],registryActiveStreams:1,activeAnalysisTaps:0},webrtcHttp:{}};
  };
  function preview(){
    const draft={id:target,kind:'webhook',label:'review4 preview',enabled:true,retryBackoffMs:2000,retryMax:3,
      endpoint:'https://alerts.example.invalid/hook',webhookUrl:'https://alerts.example.invalid/hook'};
    const eventId='alert-dry-run-12345',deliveryId=target,endpointMasked='[redacted-alert-target]';
    const v={schema:'media-server.ops.alert-delivery-payload-preview.v1',deliveryId,kind:'webhook',label:draft.label,endpointMasked,
      payloadRedacted:true,body:{endpoint:endpointMasked},event:{eventId,eventType:'intrusion',sourceId:'sample'},
      externalDeliveryPerformed:false,eventPostPayloadChanged:false};
    const a={status:'dry-run',transport:'dry-run',deliveryId,dryRun:true,eventId,payloadPreview:v,
      externalDeliveryPerformed:false,eventPostPayloadChanged:false,attemptedAtMs:12346};
    const p={schema:'media-server.ops.alert-delivery-dry-run.v1',dryRun:true,externalDeliveryPerformed:false,eventPostPayloadChanged:false,
      audit:{action:'alert-delivery-dry-run'},contract:{separateFromEventPostPayload:true},payloadPreviews:[v],attempts:[a]};
    store.set('alert_delivery_attempts',Buffer.from(JSON.stringify(a)+'\n'));
    controls['#alertDeliveryPayloadPreview']='schema '+v.schema+' | target '+target+' · webhook · '+endpointMasked+
      ' | event '+eventId+' · intrusion · sample | payload redacted yes · Event POST 변경 없음';
    calls.push({method:'POST',path:'/ops/api/alerts/deliveries/dry-run',status:200,request:{postDataJSON:()=>draft},response:{json:()=>p}});
    alter(fixture);
  }
  const locator=(key,root='')=>{
    if(key==='#opsOpenDiagnostics')return {getAttribute:()=> 'true'};
    if(key==='#opsDiagnosticSection')return {waitFor(){},inputValue:()=> 'dashRuntimeTrendSparkline'};
    if(key==='#dashRuntimeTrendSparkline')return {first(){return this;},evaluate:()=> 'dashRuntimeTrendSparkline'};
    if(key.startsWith('[data-ops-diagnostic-section'))return {locator:()=>({waitFor(){},count:()=>0})};
    const get=()=>map.get(root+key)??map.get(key);
    const input=value=>{
      const name=({Input:'q',StartTime:'startTimeMs',EndTime:'endTimeMs',SourceFilter:'sourceId',RuleFilter:'ruleId',
        StatusFilter:'incidentStatus'})[key.slice('#opsIncidentSearch'.length)];
      if(!name)return;
      params.set(name,value);
      calls.push({path:reviewPath,method:'GET',status:200,response:{url:()=>String(new URL('http://offline'+reviewPath+'?'+params))}});
    };
    return {waitFor(){},nth(){return this;},count:()=>1,getAttribute:()=>target,
      fill:input,selectOption:input,click:()=>key==='#opsDashboardRefresh'?dashboard():preview(),locator:k=>locator(k,key),
      innerText:()=>controls[key]??get(),allInnerTexts:get,evaluateAll:get,evaluate:get};
  };
  const page={url:()=>'http://offline'+location,locator,waitForFunction(){},goto(url){
    time+=10;location=new URL(url).pathname;
    if(location==='/ops/dashboard'){count=0;dashboard();}
    return {status:()=>200};
  },evaluate:fn=>{
    const src=String(fn);
    if(src.includes('performance.timeOrigin'))return src.includes('Sparkline')?tabs.at(-1):{time,route:location};
    if(src.includes('zip')||src.includes('bundle-token')||src.includes('missing release grant'))return fixture.zip;
    return '';
  }};
  const screen={page,calls,reply:async k=>k.endsWith('runtime/status')?status.runtime:
    k.endsWith('source-health')?{summary:{total:1,live:1}}:reply(k)};
  try{
    let result;
    if(['UI-048','SAFE-055'].includes(id)){
      dashboard();alter(fixture);result={trend:await j.observePageTrend(screen)};
    }else if(['SAFE-042','UI-038'].includes(id))result={preview:await j.observeDelivery(screen,id,body)};
    else{
      const seeds=new Map();
      if(!id.startsWith('EVT-'))await j.prepareIncidentScope(item,context,descriptor,async(route,value)=>{
        seeds.set(route.split('/').at(-1),value);return {status:200};
      });
      else for(const eventId of id==='EVT-030'?[target,target+'-related-1']:[target]){
        j.seedEventRecordFixture(descriptor.eventStoragePath,{eventId,sourceId:'1',streamId:'sample',status:'open'});
      }
      const events=fs.readFileSync(descriptor.eventStoragePath,'utf8').trim().split('\n').map(JSON.parse);
      status.records.records=structuredClone(events);
      data.operatorOutcomeMemory={items:[]};
      for(const [i,e] of events.entries()){
        const eventId=e.eventId,proof=id==='EVT-028',review=seeds.get(eventId)||{reviewStatus:'reviewing',incidentStatus:'in-progress'};
        const vlmReview={eventId,eventRecordPresent:true,observationPresent:!i,observationStoreExists:true,
          observationQueryOk:true,observationError:'',evidence:{snapshotPathPresent:proof,clipPathPresent:proof}};
        reviews.push({event:structuredClone(e),review,vlmReview});
        if(proof||id==='EVT-030'){
          const row='[data-event-review-row][data-event-id="'+eventId+'"]';
          const original=i?null:j.seedVlmRuleSuggestionFixture(temp+'/events.vlm-observations.jsonl',
            {eventId,sourceId:'1',searchTerm:target,reviewHints:proof});
          const summary=original?.summary??'VLM explanation pending for this EventRecord';
          const reason=original?.eventExplanation??'Ops review shows EventRecord evidence first; VLM observation text appears here when the side storage has a matching eventId.';
          const hint=i?'Check snapshot and clip evidence before classifying this event.':
            original.falsePositiveHints[0]??'No false-positive hint was attached to the matching VLM observation.';
          const question=i?'Does the snapshot and short clip support the rule/scenario decision?':
            original.operatorReviewQuestions[0]??'No operator question was attached to the matching VLM observation.';
          vlmReview.explanation={summary,eventExplanation:reason,falsePositiveHints:[hint],operatorReviewQuestions:[question]};
          lookup(row+'[data-testid="ops-vlm-event-review-card"]',['EventRecord',proof?'snapshot':'snapshot 없음',proof?'short clip':'clip 없음',
            i?'VLM 대기':'VLM 설명',summary,reason,'오탐: '+hint,'확인: '+question]);
        }
        if(id==='EVT-037'){
          const input=item.workflow.inputs.find(x=>x.actualValue?.reviewStatus)?.actualValue;
          Object.assign(review,{classification:'unclassified',correctedFeatureLabel:'',featureAliases:[],reanalysisRequested:false,reanalysisReason:''},input);
          if(!mutation){
            const req=reviewFields(review),chain={caseId:id,eventId,role:'operator',path:reviewPath+'/'+target,method:'PUT',status:200,
              requestId:'owned',actionInvocationId:'go',correlationId:'selected',caseRequestIdentity:id+':request-1',
              beforeStatus:'new',expected:req,auditAction:'incident-action-update',eventBefore:digest('event'),eventAfter:digest('event'),auditIdSha256:digest('audit')};
            for(const k of ['selected','submitted','request','response','storage','file','audit'])chain[k]=structuredClone(req);
            mutation={reviewChain:chain};
          }
        }
        if(['UI-054','SAFE-062'].includes(id)){
          const currentOutcome=['accept','dismiss','review-needed'][i],hint=['accepted outcome history exists; prioritize confirmed operator action pattern',
            'dismissed outcome history exists; inspect false-positive or tuning context before action',
            'review-needed outcome remains; keep incident in operator triage lane'][i];
          data.operatorOutcomeMemory.items.push({eventId,sourceId:'1',currentOutcome,reviewStateBasis:{...review,updatedAtMs:12,operatorNoteIncluded:false},
            deterministicHistoryHint:{deterministicHistoryHint:hint},outcomeCounts:{acceptedCount:1,dismissedCount:1,reviewNeededCount:1},
            auditActionRefs:{area:'events',eventReviewUpdate:'event-review-update',incidentActionUpdate:'incident-action-update',rawAuditBodyIncluded:false}});
          const root='[data-operator-outcome-memory-event="'+eventId+'"]';
          lookup(root+'.badge-row .chip',[currentOutcome,'accepted 1','dismissed 1','review-needed 1']);
          lookup(root+'.operator-outcome-memory-hint span',[hint,review.reviewStatus+' · new · unclassified · not-reviewed',
            'event-review-update','incident-action-update']);
        }
      }
      const frame=events[0].snapshotPath,none='not-available',derived='ops-v300-ui-derived:'+target;
      const base={eventId:target,sourceId:'1',reviewState:'reviewing',eventType:'presence'};
      const features=[['evidenceManifest',derived],['evidence.eventFrame','present'],['evidence.representativeImage','present'],
        ['featureSetId','ops-v300-ui-'+target],['featureRevision','1'],['event.eventType','presence'],['event.status','open'],
        ['scene.source','1'],['scene.scenario',target],['action.rule','1']];
      const steps=[['eventFrame','present',frame,'trigger-time evidence'],['representativeImage','selected',frame,'better VLM input only when available'],
        ['bboxCrop','missing',none,'object-local review evidence'],['frameBundle','missing',none,'pre/event/post FrameRef context']];
      const timeline=[['eventFrame','present',frame,'trigger-time event frame'],['representativeImage','selected',frame,'representative image for evidence review'],
        ['frameBundle','missing',none,'pre/event/post FrameRef bundle'],['encodedClip','missing',none,'bounded encoded clip timeline']];
      data.eventEvidenceSearch={featureSearchIndexBacked:true,items:[{...base,scenario:target,featureRevision:1,evidenceRefs:[derived],
        evidenceTimeline:steps.map(([phase,status,ref,reason])=>({phase,status,ref,reason})),
        featureReasons:features.map(([field,value])=>({field,value,basis:'local Feature/Search Index projection'})),
        retryActions:{status:'retryable',retryWritePerformed:false,manualOnly:true,providerCallPerformed:false,blockedReason:''},
        pinStatus:{pinned:false,pinWritePerformed:false,pinActionAvailable:true,pinEligible:true,status:'eligible-not-pinned'},
        retentionStatus:{status:'seven-day-window',retentionCleanupExecuted:false,defaultRetentionDays:7,pinnedExcludesAutomaticCleanup:true,cleanupExecutionRequired:false}}]};
      const stamp=events[0].updateTime;
      data.replayTimeline={items:[{...base,evidenceManifestPath:none,timelinePoints:timeline.map(([phase,status,ref,label])=>({phase,status,ref,label})),
        ...Object.fromEntries(timeline.slice(0,3).map(([role,status,storageKey],i)=>[role,{role,status,storageKey,available:i<2,selected:i<2,
          basis:['EventRecord snapshotPath','EvidenceManifest representativeImage','vlmEvidenceRefs.temporalContext.frameBundleManifest'][i]}])),
        encodedClip:{schema:'media-server.encoded-event-clip-contract.v1',status:'missing',available:false,
          encodedClipManifestPath:none,encodedClipMediaPath:none,clipManifestPath:events[0].clipPath,format:'webm',codec:'vp8',
          boundedShortSegment:true,continuousRecording:false,archiveApi:false},
        frameRefPtsMapping:{eventClipPtsMs:null,sourceFrameRefBasis:'unavailable',timescale:1000,startMs:stamp,eventMs:stamp,endMs:stamp}}]};
      lookup('.table-cell-main span',target+' · 1 · review reviewing');
      lookup('[data-v300-evidence-phase]',steps.map(([phase,status,,reason])=>[phase,status,reason]).map(([label,...values])=>[label.toUpperCase(),...values]));
      lookup('[data-v310-replay-phase]',timeline.map(([phase,status,,label])=>[phase,status,label]).map(([label,...values])=>[label.toUpperCase(),...values]));
      lookup('[data-v300-feature-reason]',structuredClone(features).map(([label,...values])=>[label.toUpperCase(),...values]));
      lookup('.v300-retention-status-grid span',['retryable · write not-run','eligible · write not-run','seven-day-window · cleanup not-run']);
      lookup('[data-v310-replay-artifact]',timeline.map(v=>v.slice(0,3)).map(([label,...values])=>[label.toUpperCase(),...values]));
      lookup('p.ops-rule-note','FrameRef/PTS eventClipPtsMs - · encodedClipMediaPath not-available · sourceUrlExposed false · rawJsonExposed false · debugMaterialExposed false');
      data.memorySearch={query:target,modelProviderDependency:false,viewerClientExposureAdded:false,hits:[{documentId:'event-record:'+target,
        sourceKind:'event-record',sourceId:'sample',matchedTerms:['fixture'],highlightFragments:[target],score:2}]};
      lookup('[data-event-semantic-field="matchedTerms"]',['fixture']);lookup('.incident-memory-fragments p',[target]);lookup('mark',['fixture']);
      const related=[1,2].map(n=>({eventId:target+'-related-'+n,score:n===1?96:71,explanationTerms:['rule',...(n===1?['scenario']:[]),'source','event-status','incident-status']}));
      data.similarIncidents={groups:[{baseEventId:target,baseSourceId:'1',related}]};
      lookup('[data-similar-incident-related]',related.map(v=>[v.eventId,String(v.score),structuredClone(v.explanationTerms)]));
      data.incidentBrief={briefs:[{eventId:target,title:'brief'}]};lookup('.table-cell-main strong','brief');
      data.timelineGraph={nodes:[{id:'incident-timeline:'+target+':event-record',stage:'event-record',title:'event presence'}]};
      lookup('[data-incident-timeline-node]',[['incident-timeline:'+target+':event-record','event-record','event presence']]);
      if(['SAFE-050','UI-043','UI-044'].includes(id)){
        const args={eventId:target,snapshotPath:events[0].snapshotPath,expiresAtMs:'123',download:'1'};
        lookup('#eventRecordRows tr[data-event-semantic-event-id="'+target+'"] .event-evidence-actions [data-evidence-bundle]',
          [{label:'signed bundle zip',args,release:false},{label:'release-safe bundle',args:{...args,releaseSafe:'1'},release:true}]);
        const root='/lab/analysis/events/evidence/bundle',params=new URLSearchParams({...args,releaseSafe:'1'});
        const grant={status:'event-evidence-bundle-token',token:'fixture',releaseSafe:true,expiresAtMs:123,
          cleanupPolicy:'token-expiry-no-server-file',bundleUrl:root+'?'+params+'&token=fixture'};
        const manifest=publicFixture(target,123,100);
        Object.assign(fixture,{manifest,grant});
        const locate=page.locator;
        let clicked=false,deleted=false;
        page.locator=key=>key.endsWith('[data-release-safe-evidence-bundle]')?
          {count:()=>1,isVisible:()=>true,click(){clicked=true;}}:locate(key);
        page.waitForResponse=predicate=>{
          const response={url:()=> 'http://offline'+root+'-token?'+params,status:()=>200,request:()=>({method:()=>'GET'}),
            json:()=>{assert(clicked);return grant;}};
          assert(predicate(response));return response;
        };
        const link='http://offline'+grant.bundleUrl;
        page.waitForEvent=name=>{assert.equal(name,'download');return {url:()=>link,failure:()=>null,
          createReadStream:()=>[(fixture.layout??(z=>z))(syntheticZip(manifest,fixture.extra))],delete:()=>{deleted=true;}}};
        fixture.cleaned=()=>deleted;
      }
      const saved={...structuredClone(reviews[0].review),eventId:target,updatedAtMs:stamp};
      Object.assign(reviews[0].review,saved);
      alter(fixture);
      try{
        result={incident:await j.observeIncident(screen,id,target,events,descriptor.eventStoragePath,()=>Buffer.from(JSON.stringify(saved)),context)};
      }finally{if(fixture.cleaned)assert(fixture.cleaned());}
    }
    const scopeReadback={...result,id,action:item.oracle.primaryActionCorrelationId,route:item.workflow.primaryControl.route,
      role:item.accountRole,forbidden:0,closed:true,viewer:{role:'viewer',target:'9001',path:'/client/dashboard',exposed:0,denied:403,writes:0},exposed:0};
    return JSON.parse(JSON.stringify({action:{correlationId:scopeReadback.action},scopeReadback,semanticReadback:{observation:{runtimeMutationReadback:mutation}}}));
  }finally{fs.rmSync(temp,{force:true,recursive:true});}
}

test('Event, evidence, delivery and trend producers bind each registered screen to the selected operation',async()=>{
  const {scopeScreens,verifyScopeReadback}=await import('./feature_observations.mjs');
  const ids=[...scopeScreens].filter(([,k])=>['incidents','delivery','trend'].includes(k)).map(([id])=>id);
  assert.equal(ids.length,18);
  for(const id of ids){
    const input=await incidentPanelFixture(id);
    const verify=value=>verifyScopeReadback(registeredExactCase(id),value);
    verify(input);
    const reject=mutate=>{
      const v=structuredClone(input),s=v.scopeReadback;
      mutate(s,s.incident);
      assert.throws(()=>verify(v),e=>e.code==='ERR_ASSERTION',id);
    };
    reject(r=>r.viewer.denied=200);reject(r=>r.action='foreign');reject(r=>r.closed=false);
    if(input.scopeReadback.preview){
      reject(r=>r.preview.attempt[1]='other');reject(r=>r.preview.target[4]='secret');
      reject(r=>r.preview.payload[2]=true);reject(r=>r.preview.after[0]='other');
      await assert.rejects(()=>incidentPanelFixture(id,null,({store})=>store.set('alert_delivery_attempts',Buffer.from('{}'))),/missing exact attempt/);
    }else if(input.scopeReadback.trend){
      reject(r=>r.trend.samples[2].indices=[1,2,3]);reject(r=>r.trend.samples[2].display.time=10);
      reject(r=>r.trend.samples[0].values[0]++);reject(r=>r.trend.samples[2].display.bars.push(['old','100%']));
    }else{
      reject((r,v)=>v.detail[0]+='1');reject((r,v)=>v.source[4]++);reject((r,v)=>v.seed[1]='2');
      const v=input.scopeReadback.incident;
      if(v.history)reject((r,v)=>v.history[2].audit.area='other');
      if(v.cards){
        reject((r,v)=>v.cards.at(-1).flags[1]=!v.cards.at(-1).flags[1]);
        reject((r,v)=>v.cards[0].sidecars[0][1]='foreign');
        for(const index of v.cards.keys())reject((r,v)=>{
          const c=v.cards[index];
          c.explanation[0]=c.expected[0]=c.displayed[0]=digest('foreign');
        });
      }
      if(v.review)reject((r,v)=>v.review.incidentId='foreign');
      if(v.panel){
        reject((r,v)=>v.panel.shown.pop());
        reject((r,v)=>{const p=v.panel;p.review=p.confirmed[1]='dismissed';p.header=p.header.replace('reviewing','dismissed');});
        if(id==='UI-059'){
          reject((r,v)=>v.panel.reasons[5].value=v.panel.shown[5][1]='intrusion');
          reject((r,v)=>delete v.panel.pin.pinned);
        }else{
          reject((r,v)=>{for(const i of [0,1])v.panel.artifacts[i].storageKey=v.panel.shown[i][2]='/other/event.ppm';});
          reject((r,v)=>{v.panel.mapping.eventClipPtsMs=-123;v.panel.note=v.panel.note.replace('Ms -','Ms -123');});
          reject((r,v)=>v.panel.mapping.eventMs++);
        }
      }
      if(v.release){
        for(const layout of unsafeLayouts){
          await assert.rejects(()=>incidentPanelFixture(id,null,fixture=>fixture.layout=layout),/release ZIP/);
          reject((r,v)=>{
            const bytes=layout(Buffer.from(v.release.zip,'base64'));
            v.release.zip=bytes.toString('base64');v.release.digest=digest(bytes);
          });
        }
        for(const change of unsafeExports)
          await assert.rejects(()=>incidentPanelFixture(id,null,fixture=>change(fixture.manifest)),/unexpected release projection/);
        await assert.rejects(()=>incidentPanelFixture(id,null,fixture=>fixture.grant.bundleUrl+='x'),/different release download/);
        reject((r,v)=>{v.release.manifest.providerMaterial={prompt:'dummy'};});
      }
      if(v.release)reject((r,v)=>v.release.manifest.searchResults[0].eventId='foreign');
      if(v.search)reject((r,v)=>v.search.marks=[]);
      if(v.similar)reject((r,v)=>{v.similar.related[0][1]++;v.similar.shown[0][1]='97';});
    }
  }
});

// 기본 탭 반환 뒤 새 탭에서 자산을 읽는다. 자산 양쪽의 같은 탭 표본만 사용할 수 있다.
test('SSE asset interval uses the selected tap, not the retired tap or a repeated frame',async()=>{
  const id='SAFE-003',area='stabilization',gateId='v390-review4-lab-core-api';
  const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id===id);
  const file='feature-gates-55-'+gateId+'.log';
  const gate={id:gateId,command:fixtureCommand('verify-'+gateId),status:'PASS',exitCode:0,actualExitCode:0,logPath:file};
  const raw=JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]});
  const {metadataShape}=await import('./managed_api_observations.mjs');
  const sample=(tap,frameId)=>{
    const observed={schema:'media-server.va.runtime-metadata.v1',frameId,pts:10*frameId,streamId:tap,channelId:'1',
      profileKey:'one',timestampMs:90,source:{},scenarios:[],tracks:[],events:[],metrics:{},trackingIssueReport:{}};
    return {role:'development-off',method:'SSE',route:'/lab/analysis/taps/'+tap+'/metadata/stream',
      status:200,mime:'text/event-stream',stream:digest(tap),observed,sha256:digest(JSON.stringify(observed)),metadata:metadataShape(observed)};
  };
  const tap='analysis-tap-3',old=sample('retired',6);
  const mark=({metadata,stream,observed:{frameId,pts,schema}})=>({metadata,stream,frameId,pts,schema});
  const state={tapId:tap,stream:digest(tap),vaRuleId:'831545933'};
  const value=n=>{
    const row=sample(tap,n);
    row.observed.source.vaRuleId=state.vaRuleId;
    const raw=JSON.stringify(row.observed);
    return {...row,sha256:digest(raw),length:raw.length};
  };
  const ok=assertion=>({assertion,matched:true});
  const progress=(first,last)=>[ok('LAB-020 metadata stream response contract failed'),
    ...[first,first,last].flatMap(n=>[value(n),ok('LAB-020 incomplete stream sample')]),
    ok('LAB-020 stream did not advance'),{streamFrames:[first,last],pts:[first*10,last*10]}];
  const requests=[];
  for(const role of ['ops','client']){
    const dir=path.join(projectRoot,'frontend/dist',role);
    const [entry]=Object.values(JSON.parse(fs.readFileSync(path.join(dir,'.vite/manifest.json'))));
    for(const name of [entry.file,...entry.css,'THIRD_PARTY_NOTICES.txt']){
      const bytes=fs.readFileSync(name.endsWith('.txt')?path.join(projectRoot,'frontend',name):path.join(dir,name));
      const route='/'+role+'/assets/vms/'+path.basename(name),mime='text/'+({js:'javascript',css:'css',txt:'plain'})[name.split('.').pop()];
      for(const method of ['GET','HEAD']){
        const body=method==='GET'?bytes:Buffer.alloc(0);
        requests.push({method,route,mime,status:200,role:'development-off',sha256:digest(body),length:body.length},
          {method,bundleAsset:route,contentLength:bytes.length,bodyBytes:body.length});
      }
    }
  }
  const assets={activeTapAssets:{before:state,after:state,requests:12,first:mark(value(4)),last:mark(value(8))}};
  const route='/lab/analysis/taps/'+tap;
  const returned=(method,route,status,observed)=>({method,route,status,observed,role:'development-off',sha256:digest(JSON.stringify(observed))});
  const end=[assets,ok('LAB-020 asset request changed active state'),returned('DELETE',route,200,{ok:true,activeTaps:0}),
    returned('GET',route,404,{}),returned('GET','/lab/analysis/taps',200,{activeTaps:0,taps:[]}),
    ok('LAB-019 selected tap was not returned independently')];
  const before=progress(1,4),after=progress(5,8);
  const read=rows=>{
    const data=Buffer.from(rows.map(r=>JSON.stringify(r)).join('\n')),files=new Map([[file,digest(data)]]),read=()=>data;
    const checks=Object.fromEntries(Object.entries(def.expect).map(([kind,expected])=>[kind,{expected}]));
    const issued=attachMeasurementReferences({featureId:id,area,checks},def,area,{sealed:{files,read}});
    compareChecks(read,files,issued,{area,raw},def);
  };
  const rows=[old,...before,...requests,...after,...end];
  read(rows);
  read([old,...before,...requests,...progress(4,8),...end]);
  //  매 반례에서 전체 로그와 참조 지문을 다시 만든다.
  const reject=change=>{const data=structuredClone(rows);change(data);assert.throws(()=>read(data));};
  for(const i of [1,2,6,8,10,12,33,34,36,42,43,44,45,46,47])reject(r=>r.splice(i,1));
  reject(r=>r.splice(1,before.length));
  reject(r=>r[4].metadata.forbidden=1);
  reject(r=>r[4].sha256=digest('other'));
  reject(r=>r[3].matched=false);
  reject(r=>r[6].stream=digest('other'));
  reject(r=>r[9].streamFrames[1]=5);
  reject(r=>r[10].sha256=digest('other'));
  reject(r=>r[12].sha256=digest('other'));
  reject(r=>r[13].contentLength++);
  reject(r=>r[17].bundleAsset=r[13].bundleAsset);
  reject(r=>r.splice(34,after.length,...progress(3,8)));
  reject(r=>r.at(-6).activeTapAssets.first=mark(value(5)));
  reject(r=>r.at(-5).matched=false);
  reject(r=>r.at(-4).route+='/other');
  reject(r=>r.at(-3).status=200);
  reject(r=>r.at(-2).observed.activeTaps=1);
  reject(r=>r.at(-1).matched=false);
});

// 실제 게시본의 대시보드 렌더러에서 대역 서버 응답과 별도로 표시 행을 읽는다.
function operationFixture(id,f,alter=()=>{}){
  const {route,schema,field,panel,attr,guards}=f.operationPanel(id);
  const row={readOnly:true,releaseSafe:true,vlmProviderCallPerformed:false,executionObserved:false,defaultEnabled:false,approvalState:'approval-required',
    executionStatus:'not-run',fieldSmokeStatus:'not-run',deliveryState:'preview-only',connectorEvidenceState:'conditional-not-run',
    pilotExecutionStatus:'approval-gated-not-run',endpointRequired:true,credentialRequired:true,operatorApprovalRequired:true,required:true};
  for(const key of [
    'planId drillRunId operatorNote diffFromPreviousRun bundleItemId itemType summary evidenceId bridgeKind redactedFieldEvidence',
    'notRunReason explanationId title commandPlanBlockerSummary incidentSourceRelationSummary operatorReviewHint simulationBlockerSummary',
    'impactDiffSummary noticePreviewId noticeStatus viewerSafeTitle viewerSafeBody timelineHint bundleSection redactionPolicy siteId',
    'sourceGroup viewGroup sourceId viewId ruleCandidateId ruleThresholdCandidate scenarioCandidate readinessState fieldEvidenceAttachmentId',
    'siteRunbookEvidenceRef conditionalNotRunEvidence runbookId approvalTicketId pilotActionId actionKind sourceRecheckRef noticeQueueRef',
    'approvalGateState idempotencyKey reconciliationId preSimulationRef postExecutionRef sourceImpactBeforeRef sourceImpactAfterRef sourceImpactDiff',
    'bundleId handoffStatus nextOperatorRole type description receiptBundleRef actionRequestRef readinessRef connectorEvidencePackageId',
    'connectorKind fieldAttachmentRef defaultOffActionExplanationId explanationKind approvalBlockerSummary readinessReasonSummary outcomeHint',
    'writeBoundary policy decision runtimeMeaning externalMetadataBoundary commandPlanRefs drillLedgerRefs fieldEvidenceRefs clientImpactForecastRefs',
    'evidenceRefs simulationInputRefs simulationOutputRefs readinessBlockerRefs siteRefs runbookRefs approvalRefs outcomeRefs',
  ].join(' ').split(' '))row[key]=key.endsWith('Refs')?[key+'-2']:key+'-2';
  if(id==='UI-085')Object.assign(row,{bundleItemId:'bundle:command-plan',itemType:'command-plan',drillLedgerRefs:[],fieldEvidenceRefs:[],clientImpactForecastRefs:[]});
  if(id==='UI-087')row.commandPlanBlockerSummary='blockedReason manual';
  if(id==='UI-090')Object.assign(row,{noticePreviewId:'notice-preview:example',candidateId:'example',evidenceRefs:['example'],
    noticeStatus:'maintenance',viewerSafeTitle:'Maintenance preview',viewerSafeBody:'viewerSafeClientNoticePreview: maintenance notice preview generated without client notice delivery'});
  if(id==='UI-092')row.simulationInputRefs=['sample@/ops/api/live-operations/graph'];
  if(id==='UI-094')row.simulationBlockerSummary='simulationBlockerSummary manual';
  if(id==='UI-095'){
    delete row.sourceId;delete row.viewId;
    Object.assign(row,{viewGroups:[row.viewGroup],viewIds:['9001'],sourceIds:['source-2'],sourceCount:1,publishedViewCount:1});
  }
  if(id==='UI-096')Object.assign(row,{noticePreviewId:'client-notice-by-site-view-group:siteId-2:sourceGroup-2:viewGroup-2',
    viewerSafeTitle:'Available preview for siteId-2 / viewGroup-2',noticeStatus:'available',deliveryQueueState:'delivery-queue-preview',
    viewerSafeBody:'viewerSafeClientNoticeBySiteViewGroup: available notice preview for site/view group without client notice delivery',
    affectedViewIds:['9001'],affectedClientRefs:['viewGroup:viewGroup-2','PublishedView:9001']});
  if(id==='UI-097')row.whatIfBySiteId='siteRuleVaWhatIfBySite:siteId-2:sourceGroup-2:ruleCandidateId-2';
  if(id==='UI-098')Object.assign(row,{fieldEvidenceAttachmentId:'fieldEvidenceAttachment:siteId-2:sourceGroup-2:bridgeKind-2',approvalTicketId:'approval-ticket:runbookId-2:1',siteRunbookEvidenceRef:'siteRunbookEvidenceRef:siteId-2:sourceGroup-2:runbookId-2:bridgeKind-2'});
  if(id==='UI-099')Object.assign(row,{pilotActionId:'limitedSafeExecutionPilot:siteId-2:sourceGroup-2:source-recheck:1',
    sourceRecheckRef:'sourceRecheckRef:siteId-2:sourceGroup-2:sourceId-2',noticeQueueRef:'noticeQueueRef:not-selected',
    actionKind:'source-recheck-pilot',approvalGateState:'field-needed',approvalTicketId:'approval-ticket:runbookId-2:1',
    idempotencyKey:'idempotencyKey:limitedSafeExecutionPilot:siteId-2:sourceGroup-2:source-recheck:1:preview'});
  if(id==='UI-100')row.sourceImpactAfterRef='sourceRecheckRef:siteId-2:sourceGroup-2:sourceId-2';
  if(id==='UI-106')Object.assign(row,{receiptBundleRef:'/ops/api/actions/receipt-bundle#receiptBundle:v380:1',
    connectorEvidencePackageId:'fieldConnectorEvidencePackage:'+row.connectorKind+':1',actionRequestRef:'request-to-receipt:actionRequestId'});
  if(id==='UI-107')row.actionRequestRef='request-to-receipt:actionRequestId';
  if(id==='UI-114')row.status='not-run';
  const body={ok:true,schema,boundaries:{opsOnly:true,readOnly:true,...Object.fromEntries(guards.map(g=>[g,false]))},[field]:[row]};
  if(id==='UI-082'){
    const previous={...row,drillRunId:'drill-run:sourceId-2:previous-1',status:'previous-observed',accumulatedRunCount:1,
      stagedPlanId:'plan',commandPlanCandidateId:'candidate'};
    body[field]=[previous,{...previous,drillRunId:'drill-run:sourceId-2:current-1',previousRunId:previous.drillRunId,
      comparedToRunId:previous.drillRunId,status:'blocked',blocker:'waiting',accumulatedRunCount:2,
      diffFromPreviousRun:'blockerDelta=waiting; evidenceRefDelta=graph/command/staged refs'}];
  }
  if(id==='UI-081')Object.assign(body,{graphNodes:[{type:'source',sourceId:'s-2',summary:'source'}],
    viewerSafeImpactSummary:'summary',items:[{eventId:'evt-21'}]});
  if(id==='UI-088')Object.assign(body,{simulationInputPackItems:[{inputId:'input-2',inputType:'graph',
    sourceRoute:'/ops/api/live-operations/graph',recordCount:1,snapshotStatus:'ready',writeGuard:'read-only'}],
    sourceRuleImpactDiffs:[{candidateId:'candidate-2',diffId:'impact-2',candidateType:'recovery',clientImpactDiff:'unchanged',
      beforeState:'pending',afterState:'simulated',blockers:[]}],
    safeApplyReadinessItems:[{candidateId:'candidate-2',readinessId:'ready-2',readinessState:'review',candidateType:'recovery',
      operatorApprovalRequired:true,fieldEvidenceRequired:false,blockers:[]}]});
  const site='/ops/api/site-operations/',sim='/ops/api/live-operations/simulation/';
  const scope={siteId:row.siteId,sourceGroup:row.sourceGroup};
  const run={...scope,runbookId:'runbook-9',runbookTemplateId:'template-9',candidateId:'candidate-9'};
  const prior={};
  const intake={bridgeKind:'bridgeKind-2',evidenceId:'field-evidence:gate',executionStatus:'not-run',notRunReason:'disabled',
    resultSummary:'not run',redactedFieldEvidence:'redacted field',evidenceRefs:['gate:not-run']};
  if(id==='UI-097'){
    Object.assign(row,{ruleThresholdCandidate:'thresholdCandidate:confidence+0.05',scenarioCandidate:'scenarioCandidate:loitering-by-site',
      eventRecordRef:'EventRecord:aggregate:siteId-2:sourceGroup-2',vaFixtureRef:'vaFixtureRef:manual_ui_fulltest_va_seed_matrix',
      changedFields:['ruleThresholdDelta','scenarioDelta','siteImpactDelta'],affectedClientRefs:[],readinessState:'not-run',
      beforeMatchState:'current',afterMatchState:'next via siteRuleVaWhatIfBySite',siteImpactSummary:'viewer-safe',
      whatIfResultDelta:'ruleThresholdDelta=thresholdCandidate:confidence+0.05; scenarioDelta=scenarioCandidate:loitering-by-site; event; client'});
    Object.assign(prior,{siteRegistryProjection:[{...scope,sourceIds:[row.sourceId],viewIds:[]}],
      siteImpactGraphNodes:[{sourceId:row.sourceId,nodeType:'EventRecord',viewerSafeImpactSummary:'viewer-safe'}],
      sourceRuleImpactDiffs:[{candidateId:row.ruleCandidateId,beforeState:'current',afterState:'next',eventRiskDiff:'event',clientImpactDiff:'client'}],
      commandPlanDryRunResults:[{candidateId:row.ruleCandidateId,sourceId:row.sourceId,candidateType:'ruleFollowUp'}],
      crossSiteSafeApplyReadinessItems:[{candidateId:row.ruleCandidateId,readinessState:'not-run',affectedClientRefs:[]}]});
  }
  if(id==='UI-098')Object.assign(row,{conditionRefs:['condition:gate'],redactedFieldEvidence:'redacted field',
    notRunReason:'disabled',conditionalNotRunEvidence:'conditionalNotRunEvidence: not run',
    evidenceRefs:['gate:not-run',site+'source-registry-projection',site+'runbook-instance-ledger',site+'approval-ticket-workflow',
      sim+'field-evidence-adapter',row.siteRunbookEvidenceRef,'runbookLedgerRef:runbookId-2:conditional-field-evidence',
      'approvalTicketRef:approval-ticket:runbookId-2:1:field-needed']});
  if(id==='UI-099')Object.assign(row,{executionRequestPreview:'executionRequestPreview: source recheck only after approval; no request is executed by this read model',
    expectedOutcomeRef:'expectedOutcomeRef: source-health-recheck-result:not-run',blockerRefs:['field-needed'],
    evidenceRefs:['run',site+'runbook-instance-ledger',site+'approval-ticket-workflow',site+'field-evidence-attachment','attachment']});
  if(id==='UI-102'){
    Object.assign(body,{actionRequestLedgerContract:{idempotencyKey:'siteId:actionKind:requestFingerprint'},
      approvalDecisionGate:{reason:'required-for-all-decisions'},readinessPreflight:{defaultReadinessState:'not-run'},
      sourceRecheckActionPilot:{pilotCandidate:'source-health-recheck'}});
    Object.assign(prior,structuredClone(body));
  }
  if(id==='UI-106'){
    prior.fieldEvidenceAttachments=[{...scope,bridgeKind:'onvif-real-device',fieldEvidenceAttachmentId:'attachment',conditionRefs:['condition'],
      evidenceRefs:['attachment'],fieldSmokeStatus:'not-run',redactedFieldEvidence:'redacted field'}];
    Object.assign(row,{connectorKind:'onvif-connector-evidence',connectorEvidencePackageId:'fieldConnectorEvidencePackage:onvif-connector-evidence:1',
      endpointApprovalRef:'endpoint-approval-required:onvif-connector-evidence',credentialApprovalRef:'credential-approval-required:onvif-connector-evidence',
      fieldAttachmentRef:site+'field-evidence-attachment#attachment',outcomeRef:'outcome',redactedConnectorEvidence:'redactedConnectorEvidence: redacted field',
      conditionRefs:['condition','credential-approval-required','endpoint-approval-required','not-run'],evidenceRefs:['attachment',
        '/ops/api/actions/readiness-preflight','/ops/api/actions/source-recheck-pilot','/ops/api/actions/outcome-reconciliation',
        '/ops/api/actions/receipt-bundle',site+'field-evidence-attachment','onvif-connector-evidence','external-whep-turn-connector-evidence','cloud-provider-connector-evidence']});
  }
  if(id==='UI-095'){
    row.zone='zone-2';
    const node=(nodeType,key,sourceId='')=>({...scope,sourceId,nodeType,nodeId:'siteImpactGraph:'+key,publishedViewIds:['9001']});
    Object.assign(body,{siteHealthRollup:[{...scope,zone:row.zone,sourceIds:['source-2'],sourceCount:1,
      rollupState:'healthy',healthySourceCount:1,offlineSourceCount:0,degradedSourceCount:0,recoveringSourceCount:0,fieldNeededSourceCount:0}],
      runbookInstanceLedgerEntries:[run],approvalTicketWorkflowItems:[{...run,approvalTicketId:'approval-ticket:runbook-9:1'}],
      siteImpactGraphNodes:[{...node('site','site:'+row.siteId),sourceGroup:'all-source-groups'},
        node('sourceGroup','sourceGroup:'+row.siteId+':'+row.sourceGroup),node('sourceRegistry','source:source-2','source-2'),
        node('sourceHealth','sourceHealth:source-2','source-2'),node('EventRecord','eventRecord:source-2','source-2'),
        node('clientImpact','clientImpact:source-2','source-2'),node('PublishedView','publishedView:9001','source-2')]});
  }
  if(id==='UI-100'){
    const pilotActionId='pilot-9';
    Object.assign(prior,{limitedSafeExecutionPilotActions:[{...scope,pilotActionId,sourceId:row.sourceId,actionKind:'source-recheck-pilot',
      pilotExecutionStatus:'approval-gated-not-run',sourceRecheckRef:row.sourceImpactAfterRef,noticeQueueRef:'noticeQueueRef:not-selected',evidenceRefs:['pilot']}],
      siteSimulationInputPackItems:[{...scope,inputType:'SourceRegistry',packId:'source-pack-9'}],siteImpactGraphNodes:[],
      sourceRuleImpactDiffs:[],clientNoticeBySiteViewGroupItems:[]});
    Object.assign(row,{pilotActionId,actionKind:'source-recheck-pilot',reconciliationId:'outcomeReconciliation:siteId-2:sourceGroup-2:1',
      preSimulationRef:'source-pack-9',postExecutionRef:'postExecutionRef:not-run:'+pilotActionId,sourceImpactBeforeRef:'source-pack-9',
      sourceImpactDiff:'source-reconciliation: pending impact diff',eventImpactAfterRef:'EventRecord:postExecution:not-run:'+pilotActionId,
      eventImpactBeforeRef:'EventRecord:aggregate:pending',clientImpactBeforeRef:'clientImpact:PublishedView:pending',
      clientImpactAfterRef:'noticeQueueRef:not-selected',reconciliationStatus:'pending-execution',
      eventImpactDiff:'event-reconciliation: pending EventRecord impact diff',clientImpactDiff:'client-reconciliation: pending client impact diff',
      pendingReason:'pilotExecutionStatus=approval-gated-not-run; executionObserved=false; postExecutionRef=not-run',
      evidenceRefs:[site+'limited-safe-execution-pilot',site+'simulation-input-pack',sim+'impact-diff',site+'impact-graph',
        site+'client-notice-by-site-view-group',pilotActionId,'source-pack-9','pilot'],
      driftSignals:['source-reconciliation:pending','event-reconciliation:pending','client-reconciliation:pending']});
  }
  if(id==='UI-085'){
    const order=['command-plan','drill-ledger','field-evidence','client-impact-forecast'];
    Object.assign(prior,{commandPlanCandidates:[{candidateId:'commandPlanRefs-2'}],drillRunLedgerEntries:[{drillRunId:'drill-run:current-1'}],
      fieldEvidenceIntakeRecords:[intake],graphNodes:[{nodeType:'publishedView',nodeId:'publishedView:9001'}]});
    body[field]=order.map((itemType,i)=>({...row,itemType,bundleItemId:'bundle:'+itemType,
      releaseSafe:true,status:i===2?'condition-gated':'release-safe',
      summary:['release-safe commandPlanRefs only; command plan execution is not performed',
        'drillLedgerRefs include run ids and evidence refs without creating a run',
        'fieldEvidenceRefs are redacted condition gate keys; field smoke remains not-run',
        'clientImpactForecastRefs point to viewer-safe digest projections only'][i],
      label:['Command Plan refs','Drill Ledger refs','Field Evidence refs','Client Impact Forecast refs'][i],
      blockedReason:i===2?'field-smoke-conditions-not-run':'operator-review-required',
      route:['/ops/api/live-operations/'+'command-plan','/ops/api/live-operations/'+'drill-run-ledger','/ops/api/source-registry/field-bridge-condition-gates','/client/api/views'][i],
      evidenceRefs:[['/ops/api/live-operations/'+'graph','/ops/api/live-operations/'+'command-plan'],['/ops/api/live-operations/'+'drill-run-ledger'],
        ['/ops/api/source-registry/field-bridge-condition-gates'],['/client/api/views','/client/api/views/{id}/events']][i],
      drillLedgerRefs:i?['drill-run:current-1']:[],
      fieldEvidenceRefs:i===2?['gate:not-run']:[],clientImpactForecastRefs:i===3?['clientImpactForecast:9001']:[]}));
    body.handoffMapEntries=order.slice(1).map((to,i)=>{
      const from=order[[0,1,0][i]];
      return {handoffEntryId:'handoff:'+from+':'+to,fromBundleItemId:'bundle:'+from,toBundleItemId:'bundle:'+to,
        handoffStatus:['operator-review-required','blocked','viewer-safe-review'][i],releaseSafe:true,
        blockedReason:['operator-note-required','field-smoke-conditions-not-run','client-notice-not-sent'][i],
        nextOperatorRole:['ops-operator','field-operator','client-ops-reviewer'][i],
        evidenceRefs:[['/ops/api/live-operations/command-plan','/ops/api/live-operations/drill-run-ledger'],
          ['/ops/api/live-operations/drill-run-ledger','/ops/api/source-registry/field-bridge-condition-gates'],
          ['/ops/api/live-operations/command-plan','/client/api/views','/client/api/views/{id}/events']][i]};
    });
  }
  if(id==='UI-092'){
    const bundleItemRefs=['input-output','blocker','handoff-map'].map(k=>'simulation-export-bundle:'+k);
    Object.assign(prior,{simulationRunSchema:{simulationRunId:'run-1'},simulationResultEnvelope:{simulationRunId:'run-1',resultStatus:'not-run',blockers:['blocked']},
      simulationInputPackItems:[{inputId:'sample',sourceRoute:'/ops/api/live-operations/graph'}],simulationRunLedgerEntries:[{simulationRunId:'run-2'}],
      sourceRuleImpactDiffs:[],safeApplyReadinessItems:[],whatIfReplayCandidates:[],clientNoticePreviewItems:[],commandPlanDryRunResults:[]});
    body[field]=bundleItemRefs.map((bundleItemId,i)=>({...row,bundleItemId,
      releaseSafe:true,readOnly:true,redactionPolicy:'redacted-release-safe',
      summary:['redacted release-safe bundle of simulation input refs and computed output refs',
        'redacted release-safe blocker map for simulation handoff review',
        'redacted release-safe handoff map for operator review and release notes'][i],
      bundleSection:['simulation input/output','readiness blocker','handoff map'][i],
      evidenceRefs:[['input-pack','run-contract','run-ledger','command-plan-dry-run','impact-diff'],['safe-apply-readiness','impact-diff'],
        ['rule-va-what-if-replay-pack','client-notice-preview','safe-apply-readiness']][i].map(k=>sim+k),
      simulationInputRefs:[...row.simulationInputRefs],
      simulationOutputRefs:['run-1','simulationResultEnvelope:not-run',sim+'command-plan-dry-run',sim+'impact-diff','run-2'],
      readinessBlockerRefs:['blocked'],handoffMapRefs:[i===1?'handoff:blocker-review':'handoff:operator-review-required']}));
    body.simulationHandoffMapEntries=[{bundleItemRefs,handoffId:'simulation-handoff:pending',candidateId:'candidate:pending',
      handoffStatus:'operator-review-required',nextOperatorRole:'operator',blockedReason:'simulation-not-executed',
      evidenceRefs:[sim+'export-bundle',sim+'safe-apply-readiness'],readOnly:true,releaseSafe:true}];
  }
  if(id==='UI-101'){
    Object.assign(prior,{siteRegistryProjection:[{...scope,sourceIds:['src'],viewIds:[]}],fieldEvidenceAttachments:[],
      runbookInstanceLedgerEntries:[run],approvalTicketWorkflowItems:[{...run,approvalTicketId:'approval-ticket:runbook-9:1',reason:'hold',reviewer:'ops-reviewer'}],
      outcomeReconciliationItems:[{...scope,reconciliationId:'rec',preSimulationRef:'pre',postExecutionRef:'post',
        pendingReason:'not run',reconciliationStatus:'pending-execution',evidenceRefs:['evidence']}]});
    Object.assign(row,{siteRefs:[site+'source-registry-projection','site:siteId-2','sourceGroup:sourceGroup-2','source:src'],
      runbookRefs:[site+'runbook-instance-ledger','runbook-9'],approvalRefs:[site+'approval-ticket-workflow','approval-ticket:runbook-9:1'],
      evidenceRefs:[site+'field-evidence-attachment','fieldEvidenceAttachment:pending','evidence'],
      outcomeRefs:[site+'outcome-reconciliation','rec','pre','post'],releaseSafeLabel:'redacted-release-safe',
      redactionReview:['rawLocatorIncluded=false','rawEndpointIncluded=false','credentialMaterialIncluded=false',
        'rawProviderResponseIncluded=false','rawDiagnosticJsonIncluded=false','clientViewerRawMaterialIncluded=false'],
      bundleId:'exportHandoffBundle:siteId-2:sourceGroup-2:1',nextOperatorRole:'ops-reviewer',blockedReason:'hold; not run',handoffStatus:'pending-handoff'});
    row.handoffMapRefs=[site+'export-handoff-bundle',row.bundleId,row.handoffStatus,row.nextOperatorRole,row.releaseSafeLabel];
    body.exportHandoffMapEntries=[{...structuredClone(row),bundleRefs:[...row.handoffMapRefs],handoffId:'exportHandoffMap:siteId-2:sourceGroup-2:1',
      releaseSafetyRefs:['redacted-release-safe','redactionReview','artifactExportExecuted=false','fileWritePerformed=false','handoffWritePerformed=false']}];
  }
  if(id==='UI-114')Object.assign(body,{fieldEvidenceBridgeDecisionSummary:{fieldPassClaimed:false,releasePassClaimed:false,
      decisionStatus:'approval-only-minimal-field-evidence-bridge'},fieldConnectorEvidencePackageRoute:'/ops/api/actions/field-connector-evidence-package',
      fieldEvidenceIntakeRoute:'/ops/api/live-operations/field-evidence-intake',fieldEvidenceAttachmentRoute:'/ops/api/site-operations/field-evidence-attachment'});
  if(id==='UI-115'){
    body.reidAssistRuntimeGate={modelBackedPreflightReady:false,modelSessionLoadValidated:false,modelBackedExecutionReady:false,
      readinessAuthority:'analysis::InspectAppearanceModelReadiness',readinessReason:'not-configured',fallbackMode:'no-op-visible',
      appearanceEnabled:false,onnxReidExtractorSelected:false,modelFileExists:false,modelFileRegular:false,modelChecksumFormatValid:false,
      modelChecksumReadable:false,modelChecksumMatches:false,modelProvenanceConfigured:false,openSslRuntimeAvailable:true,onnxRuntimeAvailable:false};
    body.reidAssistDecisionSummary={decisionStatus:'explicit-opt-in-provenance-gated-assist',modelBackedPreflightReady:false,
      modelSessionLoadValidated:false,modelBackedExecutionReady:false,noOpFallbackVisible:true};
    body.policyDecisions=['tracker-with-reid-assist','tracker-none-with-reid-assist','model-backed-assist'].map((policy,i)=>({...row,
      policy,decision:['allowed-when-explicitly-selected','forced-off','provenance-gated'][i]}));
  }
  if(id==='UI-088'){
    body.simulationRunSchema={simulationRunId:'simulation',simulationRouteFamily:['a','b','c','d','e']};
    body.simulationResultEnvelope={simulationRunId:'simulation',resultStatus:'not-run',readyStatus:'pending',summary:'simulation',blockers:['blocked']};
  }
  if(id==='UI-102')body[field]='actionRequestId siteId runbookId requestedBy status createdAt idempotencyKey'.split(' ').map(field=>({...row,field}));
  if(['UI-104','UI-105'].includes(id))body[field]=Array.from({length:6},(_,i)=>({...row,...f.actionReferences(id==='UI-105',i,true)}));
  const source=fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8');
  alter(body,body[field][0],prior);
  const script=source.slice(source.indexOf('let v350CommandWorkspaceState'),source.indexOf('const refreshV370SiteOperationsWorkspace'))
    .replace(/\)OPSSCRIPT";[^]*?R"OPSSCRIPT\(/g,'');
  const panels={},text={};
  const document={getElementById:k=>panels['#'+k]??={setAttribute(){}}};
  const renderer=[...script.slice(0,script.indexOf("'"+panel.slice(1)+"'")).matchAll(/const (renderV\d+\w+) =/g)].at(-1)[1];
  const payload=new Proxy({},{get:(_,key)=>key==='projectionRoute'?route:key==='error'||key==='receiptPlaceholder'||key.endsWith('Route')?undefined:body});
  Function('document','payload','display','escapeHtml','opsSafeSourceLabel','setText','renderBadges',script+'\n'+renderer+'(payload)')(
    document,payload,String,String,String,(id,value)=>{text[id]=value;},()=>{});
  const nodesFor=(root,attr)=>[...root.innerHTML.matchAll(/<p [^>]*>([^]*?)<\/p>/g)].filter(([html])=>html.includes(attr+'="')).map(([html,content])=>({
    checkVisibility:()=>true,childNodes:[],getAttribute:key=>html.split(key+'="')[1]?.split('"')[0],
    children:[...content.matchAll(/<(strong|span|small)[^>]*>(.*?)<\//g)].map(([,tag,text])=>({
      innerText:text,tagName:tag.toUpperCase(),children:[],checkVisibility:()=>true}))}));
  const screen={calls:[{path:route,method:'GET',status:200}],reply:async path=>{
      if(path!==route&&Object.keys(prior).length)return structuredClone(prior);
      if(id==='UI-090'&&path!==route)return {commandPlanDryRunResults:[{candidateId:'example',candidateType:'maintenance',sourceId:'sourceId-2'}]};
      if(['UI-098','UI-099'].includes(id)&&path!==route){
        const run={siteId:'siteId-2',sourceGroup:'sourceGroup-2',runbookId:'runbookId-2',status:'field-needed',statusHistory:['field-needed'],evidenceRefs:['run']};
        return {runbookInstanceLedgerEntries:[run],approvalTicketWorkflowItems:[{...run,approvalTicketId:'approval-ticket:runbookId-2:1'}],
          fieldEvidenceIntakeRecords:[intake],fieldEvidenceExecutionConditions:[{evidenceId:intake.evidenceId,conditionId:'condition:gate'}],
          fieldEvidenceAttachments:[{...run,sourceId:'sourceId-2',fieldEvidenceAttachmentId:'attachment'}],
          clientNoticeBySiteViewGroupItems:[]};
      }
      if(id==='UI-096'&&path!==route)return operationFixture('UI-095',f).body;
      if(!['UI-081','UI-088','UI-095'].includes(id))assert.equal(path,route);return body;},
    page:{url:()=> 'https://fixture.invalid/ops/dashboard',evaluate:async()=>({role:'operator',authenticated:true}),
      locator:key=>{
        if(key.slice(1) in text)return {innerText:async()=>text[key.slice(1)],waitFor:async()=>{}};
        assert(key.endsWith(']'));
        return {first:()=>({waitFor:async()=>{}}),evaluateAll:(read,name)=>read(nodesFor(panels[key.split(' ')[0]],name),name)};}}};
  return {body,screen,panels,request:async(method,path,data,status,role)=>{
    if(path===site+'simulation-input-pack'||path===site+'cross-site-safe-apply-readiness')return {json:structuredClone(prior)};
    assert.equal(path,route);assert.equal(method,'GET');
    return role?.roleOverride==='viewer'?{status:403}:{json:structuredClone(body)};}};
}

test('Operation screens use the selected product rows, refetch, permissions and execution boundaries',async()=>{
  const f=await import('./feature_observations.mjs'),j=await import('./v390_ui_case_runtime.mjs');
  const failures=[];
  for(const [id,group] of f.scopeScreens)if(group==='operations')try{
    const {body,screen,request}=operationFixture(id,f);
    const operation=await j.observeOperation(screen,id,request);
    const item=registeredExactCase(id),{route,accountRole:role}=item.workflow.primaryControl;
    const check=op=>f.verifyScopeReadback(item,{action:{correlationId:'owner'},semanticReadback:{observation:{}},
      scopeReadback:{id,role,action:'owner',route,forbidden:0,closed:true,operation:JSON.parse(JSON.stringify(op))}});
    check(operation);
    if(id==='UI-096'){
      const wrong=structuredClone(operation);
      wrong.refs[0].viewIds=['9002'];
      assert.throws(()=>check(wrong));
    }
    // 등록된 하위 화면 이름은 관측 대상 산출과 독립적으로 고정한다.
    const required={'UI-097':['SiteRuleVaWhatIfImpactList','SiteRuleVaWhatIfFixtureList'],
      'UI-098':['SiteFieldEvidenceAttachmentConditionList'],'UI-099':['SiteLimitedSafeExecutionPilotGateList'],
      'UI-102':['ActionControlWorkspaceFlow'],'UI-106':['FieldConnectorConditionList']};
    for(const name of required[id]||[]){
      assert(operation.details[name]?.length,name);
      const empty=operationFixture(id,f);
      empty.panels['#dash'+name].innerHTML='';
      await assert.rejects(j.observeOperation(empty.screen,id,empty.request),/different operation subpanel/);
      const other=structuredClone(operation);
      other.details[name][0][1]=f.panelCell('different owner');
      assert.throws(()=>check(other),/missing side panels/);
    }
    // 실제 제품 표시와 권한·재조회를 통과한 후에만 과거의 잘못된 HTML을 따로 대입한다.
    if(id==='UI-095'){
      for(const [offline,degraded,fieldNeeded,state] of [[0,0,0,'healthy'],[1,0,0,'offline'],[0,1,0,'degraded'],
        [0,0,1,'field-needed'],[1,2,3,'field-needed']]){
        const sample=operationFixture(id,f,(b,site)=>{
          const roll=b.siteHealthRollup[0],nodes=b.siteImpactGraphNodes;
          const count=offline+degraded+fieldNeeded;
          for(let n=1;n<count;n++){
            const source='extra-'+n;
            for(const target of [site,roll]){
              target.sourceCount++;
              target.sourceIds.push(source);
            }
            for(const node of nodes.slice(2,6))nodes.push({...node,sourceId:source,publishedViewIds:[],
              nodeId:node.nodeId.replace('source-2',source)});
          }
          Object.assign(roll,{rollupState:state,healthySourceCount:count?0:1,offlineSourceCount:offline,
            degradedSourceCount:degraded,fieldNeededSourceCount:fieldNeeded,offlineCount:9,degradedSources:9,fieldNeededCount:9});
          if(count>1){
            const copy=v=>JSON.parse(JSON.stringify(v).replaceAll('siteId-2','siteId-3').replaceAll('source-2','source-3')
              .replaceAll('extra-','another-').replaceAll('9001','9002'));
            b.siteRegistryProjection.push(copy(site));
            b.siteHealthRollup.push({...copy(roll),offlineSourceCount:3,degradedSourceCount:2,fieldNeededSourceCount:1});
            nodes.push(...copy(nodes));
          }
        });
        const panel=sample.panels['#dashSiteOperationsHealthList'];
        const expected='offline='+offline+' · degraded='+degraded+' · fieldNeeded='+fieldNeeded;
        assert(panel.innerHTML.includes(expected),panel.innerHTML);
        check(await j.observeOperation(sample.screen,id,sample.request));
        const wrong=offline+degraded+fieldNeeded===6?'offline=3 · degraded=2 · fieldNeeded=1':
          'offline='+(state==='healthy'?1:0)+' · degraded=0 · fieldNeeded=0';
        panel.innerHTML=panel.innerHTML.replace(expected,wrong);
        await assert.rejects(j.observeOperation(sample.screen,id,sample.request),/different operation subpanel/);
      }
    }
    if(id==='UI-092'){
      const ready=operationFixture(id,f,(b,p,prior)=>{
        prior.safeApplyReadinessItems=[{readinessId:'ready-7',candidateId:'candidate-7',blockers:[],
          readinessState:'ready',fieldEvidenceRequired:false,operatorApprovalRequired:true}];
        for(const v of b[f.operationPanel(id).field]){
          v.readinessBlockerRefs.push('ready-7');
          v.handoffMapRefs=['handoff:candidate-7'];
        }
        const link=b.simulationHandoffMapEntries[0];
        Object.assign(link,{candidateId:'candidate-7',handoffId:'simulation-handoff:candidate-7',
          handoffStatus:'ready-for-operator-review',blockedReason:'none'});
        link.evidenceRefs.push('ready-7');
      });
      const accepted=await j.observeOperation(ready.screen,id,ready.request);
      check(accepted);
      accepted.refs.ready[0].candidateId='other';
      assert.throws(()=>check(accepted));
    }
    const wrong={
      'UI-085':[(b,p)=>p.releaseSafe=false,(b,p)=>p.evidenceRefs=[],
        b=>b.handoffMapEntries[0].evidenceRefs=['plan:foreign'],b=>b.operationsExportBundle[2].drillLedgerRefs=['drill-run:current-11']],
      'UI-092':[(b,p)=>p.releaseSafe=false,(b,p)=>p.readOnly=false,(b,p)=>p.redactionPolicy='include-raw-material',
        (b,p)=>p.evidenceRefs.reverse(),b=>Object.assign(b.simulationHandoffMapEntries[0],{candidateId:'absent',handoffId:'simulation-handoff:absent'}),
        (b,p)=>p.simulationInputRefs=['sample@/ops/api/site-operations/approval-ticket-workflow'],
        (b,p)=>p.simulationOutputRefs[0]='other',(b,p)=>p.handoffMapRefs=['handoff:foreign'],(b,p)=>p.readinessBlockerRefs=[]],
      'UI-095':[b=>b.approvalTicketWorkflowItems[0].runbookId='runbook-99',b=>b.siteImpactGraphNodes[2].sourceId='other',
        b=>b.siteHealthRollup[0].sourceIds=['unrelated']],
      'UI-097':[(b,p)=>p.eventRecordRef+='0',(b,p)=>p.siteImpactSummary='other'],
      'UI-098':[(b,p)=>p.conditionRefs=['other']],'UI-099':[(b,p)=>p.expectedOutcomeRef='success'],
      'UI-100':[(b,p)=>p.preSimulationRef=p.postExecutionRef,(b,p,prior)=>prior.siteSimulationInputPackItems[0].siteId='other'],
      'UI-101':[(b,p)=>p.redactionReview[3]='rawProviderResponseIncluded=true',(b,p)=>p.redactionReview[2]=p.redactionReview[0],
        (b,p)=>{p.releaseSafeLabel=p.handoffMapRefs[4]=b.exportHandoffMapEntries[0].bundleRefs[4]=
          b.exportHandoffMapEntries[0].releaseSafetyRefs[0]='raw';},(b,p)=>p.approvalRefs[1]='other'],
      'UI-102':[b=>b.approvalDecisionGate.reason='approved'],
      'UI-106':[(b,p)=>p.credentialApprovalRef='approved']};
    for(const change of wrong[id]||[]){
      const altered=operationFixture(id,f,change);
      await assert.rejects(async()=>check(await j.observeOperation(altered.screen,id,altered.request)),e=>e.code==='ERR_ASSERTION'||e.message==='different operation subpanel');
    }
    for(const patch of [{denied:200},{writes:1},{role:'viewer'},{shown:[]},{confirmed:[]}]){
      assert.throws(()=>check({...operation,...patch}));
    }
    if(id==='UI-098')for(const changes of [{siteId:'other'},{approvalTicketId:'approval-ticket:runbookId-2:999999'},
      {siteRunbookEvidenceRef:'siteRunbookEvidenceRef:siteId-2:sourceGroup-2:other:other'}]){
      const other=structuredClone(operation);
      Object.assign(other.model.fieldEvidenceAttachments[0],changes);
      assert.throws(()=>check(other));
    }
    if(id==='UI-099'){
      const both=structuredClone(operation),row=both.model.limitedSafeExecutionPilotActions[0];
      const noticePreviewId='client-notice-by-site-view-group:siteId-2:sourceGroup-2:public-views';
      both.refs.notices.push({siteId:'siteId-2',sourceGroup:'sourceGroup-2',viewGroup:'public-views',noticePreviewId,deliveryState:'preview-only',deliveryQueueState:'pending',evidenceRefs:['notice']});
      const pilotActionId=row.pilotActionId.replace('source-recheck','notice-queue');
      const pilot={...row,pilotActionId,actionKind:'notice-queue-pilot',idempotencyKey:'idempotencyKey:'+pilotActionId+':preview',
        sourceRecheckRef:'sourceRecheckRef:not-selected',noticeQueueRef:'noticeQueueRef:'+noticePreviewId+':preview-only',
        executionRequestPreview:'executionRequestPreview: notice queue preview only; no send or queue write is performed',
        expectedOutcomeRef:'expectedOutcomeRef: notice-queue-delivery:not-run',blockerRefs:['pending','preview-only'],
        evidenceRefs:['notice','/ops/api/site-operations/client-notice-by-site-view-group','/ops/api/site-operations/approval-ticket-workflow']};
      both.model.limitedSafeExecutionPilotActions.push(pilot);
      const reproject=()=>{
        both.details=f.operationDetails(id,both.model);
        both.shown=both.reply=both.confirmed=f.operationRows(id,both.model);
        check(both);
      };
      reproject();
      for(const patch of [{noticeQueueRef:pilot.noticeQueueRef.replace('siteId-2','other-site')},
        {sourceId:'another'},{sourceRecheckRef:row.sourceRecheckRef},{noticeQueueRef:pilot.noticeQueueRef.replace('public-views','other')}]){
        both.model.limitedSafeExecutionPilotActions[1]={...pilot,...patch};
        assert.throws(reproject);
      }
    }
    const forged=structuredClone(operation);
    forged.shown[0][2]=forged.reply[0][2]=digest('wrong target');
    assert.throws(()=>check(forged));
    forged.confirmed[0][2]=forged.shown[0][2];
    assert.throws(()=>check(forged));
    body.boundaries[f.operationPanel(id).guards[0]]=true;
    await assert.rejects(j.observeOperation(screen,id,request));
  }catch(error){failures.push([id,error.message.slice(0,95),error.stack.split('\n')[1]]);}
  assert.deepEqual(failures,[]);
});

// 사건 API와 보이는 값은 별도로 구성한다. 저장 단계·후속 조회·화면을 동시에 바꿔도 원래 입력은 보존한다.
function decisionFixture(id,f,stored){
  const kind=f.decisionCases.get(id),eventId=registeredExactCase(id).workflow.setup.find(x=>x.kind==='seed-reviewed-state')?.fixtureId||
    id.toLowerCase()+'-fixture';
  const {time,updated,sourceId} = stored??{time:1700000000000,updated:1700000000100,sourceId:'9001'};
  const query=registeredExactCase(id).actions.find(a=>a.kind==='fill-control')?.value||eventId;
  const origin={time,updated,sourceId,eventId,summary:stored?.summary??'REVIEW4 candidate '+eventId+' '+query};
  if(kind==='graph')origin.graphTime=time;
  const event={eventId,eventType:'presence',sourceId,channelId:sourceId,status:'recorded',startTime:time,endTime:time,updateTime:time,
    clipPath:'',snapshotPath:''};
  const item={eventId,sourceId},tag='candidate-only-manual-rule-save',review={incidentStatus:'new',reviewStatus:'reviewing',
    classification:'unclassified',updatedAtMs:updated},prefix='incident-timeline:'+eventId+':';
  const draft={eventType:'line-crossing',classes:['person'],minConfidence:0.8,minDurationMs:1000};
  const ruleSuggestion={draftRule:draft,manualReviewRequired:true,autoApply:false,candidateId:eventId+'-candidate'};
  const record={event,review,incidentRuleSuggestionReview:{matchingRuleSuggestionPresent:true,manualDraftRoute:'/ops/rules',candidateStatus:tag,
    matchingRuleSuggestion:ruleSuggestion,contract:{autoRuleApplied:false,ruleRegistryWritePerformed:false}}};
  const body={records:[record]},values=[];
  const route='/ops/api/events/reviews',manual='/ops/rules?draftEventId='+eventId,link=manual+'&whatIfPreview=1';
  const guard={opsOnly:true,viewerClientExposureAdded:false,runtimeVlmCallPerformed:false,autoRuleApplied:false,externalDeliveryPerformed:false,
    sourceHealthWritePerformed:false,ruleRegistryWritePerformed:false};
  if(kind==='graph'){
    const nodes=[],edges=[];
    for(const [i,stage] of ['source-state','event-record','operator-action','alert-dry-run','close-state'].entries()){
      const title=['source state '+sourceId,'event presence','operator action operator-triage','alert dry-run pending','incident new'][i];
      nodes.push({stage,title,status:['scoped','recorded','reviewing','pending','new'][i],id:prefix+stage,timeMs:[time,time,updated,0,updated][i]});
      values.push([title]);
      if(i){
        const label=nodes[i-1].stage+'->'+stage;
        edges.push({from:nodes[i-1].id,to:prefix+stage,label});values.push([label]);
      }
    }
    body.timelineGraph={nodes,edges,auditLinkage:{separateFromEventPostPayload:true}};
  }else if(kind==='brief'){
    const row={...item,...review,incidentId:'incident:'+eventId};
    for(const [key,value] of Object.entries({action:'operator-triage',object:'tracked object',context:'source '+sourceId+' rule unmapped-rule status recorded',
      environment:'local EventRecord/review state only; VLM enrichment default-off'})){
      row[key+'Slot']={key,value};values.push([value]);
    }
    body.incidentBrief={briefs:[row],defaultVlmEnrichmentEnabled:false,modelProviderDependency:false};
  }else if(kind==='triage'){
    body.incidentTriageBoard={cards:[{...item,lane:'in-progress',priority:'high',priorityRank:47,priorityReasons:['lane:in-progress','vlm-candidate'],
      eventTimeMs:time,reviewUpdatedAtMs:updated,reviewState:'reviewing',incidentStatus:'new',vlmCandidateStatus:tag,ruleId:'unmapped-rule',
      scenario:'presence',similarIncidentKey:sourceId+'|unmapped-rule|presence|new'}]};
    values.push([sourceId+' · unmapped-rule · presence'],['high','reviewing','new','lane:in-progress','vlm-candidate']);
  }else if(kind==='score'){
    const similarIncidentKey=sourceId+'|unmapped-rule|presence|new';
    const reasons=['event-record:recorded','offline','similar:'+similarIncidentKey,'vlm-summary:no-candidate','vlm-rule:'+tag,'operator-review-age:recent'];
    body.incidentDecisionScorecard={scorecards:[{...item,eventRecordBasis:{eventType:'presence',status:'recorded',eventTimeMs:time},
      operatorReviewAgeMs:0,score:55,scoreRank:1,sourceHealthBasis:{sourceId,status:'offline',sourceUrlExposed:false},
      similarIncidentBasis:{score:0,similarIncidentKey,scenario:'presence',ruleId:'unmapped-rule'},vlmSummaryCandidateCount:0,
      vlmSummaryCandidateStatus:'no-candidate',vlmRuleCandidateStatus:tag,rawJsonExposed:false,sourceUrlExposed:false,
      priorityReasonChips:reasons.map(label=>({label}))}]};
    body.unifiedResolutionWorkspace={resolutionQueue:[{...item,sourceReliability:{sourceHealthStatus:'offline'}}]};
    values.push(['score 55 · rank 1',...reasons]);
  }else if(kind==='summary'){
    body.memorySearch={vlmSummaryCandidateReview:{opsOnly:true,query,manualReviewRoute:'/ops/events',contract:guard,
      sourceCandidateReport:{matchedCandidates:1,candidates:[{...item,summary:origin.summary,matchedTerms:[query]}]}}};
    values.push([origin.summary],[query]);
  }else if(kind==='form'||kind==='suggestion'){
    values.push([tag],['룰 draft 검토']);
  }else if(kind==='handoff'){
    const boundaries={...guard,readOnly:true,draftOnly:true,operatorApprovalRequired:true,commandPlanExecuted:false,sourceRecheckExecuted:false,
      recoveryExecuted:false,clientNoticeSent:false};
    body.unifiedResolutionWorkspace={resolutionQueue:[{...item,incidentSourceCorrelation:{...item,sourceCauseCategory:'offline',sourceRecheckRequired:false},
      incidentCommandHandoff:{...item,boundaries,
      sourceCause:'offline',continuityDrillCandidate:'continuity-drill-ready',commandPlanDraft:'/ops/api/live-operations/command-plan'}}]};
    values.push(['offline','continuity-drill-ready','/ops/api/live-operations/command-plan']);
  }else{
    const model={items:[item],contract:guard};
    if(kind==='pack'){
      item.actions={releaseSafeEvidenceBundle:{available:false,releaseSafe:true,rawEvidenceIncluded:false,bundlePayload:{eventId}},
        ruleDraftRoute:{available:true,route:manual,mode:'manual-draft-only',ruleRegistryWritePerformed:false},
        alertDryRunRoute:{route:'/ops/api/alerts/deliveries/dry-run',available:true,externalDeliveryPerformed:false},sourceHealthRecheck:{route:'/ops/api/source-health',sourceId,available:true,dryRunOnly:true,sourceHealthWritePerformed:false}};
      body.operationalActionPack=model;
      values.push(['new','release-safe','manual draft only','dry-run only','source check only']);
    }else if(kind==='queue'){
      values.push(['readinessStatus blocked','fieldSmokeRequired false','manual approval required','autoActionWritePerformed false','externalDeliveryPerformed false']);
      values.push(['release-safe-evidence-missing']);
      const followUps=['release-safe-evidence-bundle','manual-rule-draft','alert-dry-run','source-health-recheck'].map((type,i)=>{
        const status=i?'ready':'blocked',route=['/lab/analysis/events/evidence/bundle',manual,'/ops/api/alerts/deliveries/dry-run','/ops/api/source-health'][i];
        const blocker=i?'':'snapshot-or-clip-evidence-missing';
        values.push([status+' · '+route,'field smoke not required · external delivery 미수행 · auto action write 없음',...(blocker?[blocker]:[])]);
        return {type,status,route,blocker,fieldSmokeRequired:false,operatorApprovalRequired:true,externalDeliveryPerformed:false,autoActionWritePerformed:false};
      });
      Object.assign(item,{...review,readinessStatus:'blocked',blockerReasons:['release-safe-evidence-missing'],fieldSmokeRequired:false,
        manualApprovalRequired:true,autoActionWritePerformed:false,externalDeliveryPerformed:false,followUps});
      body.incidentActionReadinessQueue=model;
    }else if(kind==='intake'){
      Object.assign(item,{evidenceIntakeStatus:'blocked',sourceHealthReadiness:'not-run',fieldSmokeStatus:'not-run',endpointCredentialRequired:false,
        releaseSafeEvidenceIntake:{snapshotPathPresent:false,clipPathPresent:false,rawEvidenceIncluded:false,credentialMaterialExposed:false,
          sourceUrlMaterialExposed:false,rawEvidenceMaterialExposed:false,providerMaterialExposed:false},
        preconditions:['redacted-evidence-intake','source-health-recheck','field-smoke-precondition'].map((type,i)=>({type,status:i?'not-run':'blocked'}))});
      body.evidenceIntakeFieldReadiness=model;
      values.push(['evidenceIntakeStatus blocked','sourceHealthReadiness not-run','fieldSmokeStatus not-run','endpointCredentialRequired false','not-required']);
    }else if(kind==='window'){
      item.runtimeWindowStatus='bounded';
      item.runtimeEvidencePacket={eventTimeMs:time,eventRecordPresent:true,eventWindowMs:15000,windowStartMs:time-15000,windowEndMs:time+15000,
        boundedLocalBuffer:true,pageSessionOnly:true,longrunSubstitute:false,persistentArchiveCreated:false,thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false};
      body.runtimeEvidenceWindow=model;
      values.push(['runtimeWindowStatus bounded','boundedLocalBuffer true','pageSessionOnly true','longrunSubstitute false','persistentArchiveCreated false'],
        ['15000 · '+(time-15000)+' → '+(time+15000)]);
    }else if(kind==='preview'){
      item.preview={eventId,sourceId,draftOnly:true,matchingRuleSuggestionPresent:true,manualDraftRoute:link,candidateStatus:tag,manualSaveRequired:true,
        autoRuleApplied:false,ruleRegistryWritePerformed:false,draftComparison:{sourceEventType:'presence',comparisonResult:'candidate-ready',fullReplayEngineExecuted:false},
        conditionPreview:draft};
      body.ruleWhatIfPreview={...model,schema:'media-server.ops.rule-what-if-preview.v1',status:'ops-rule-what-if-preview',workflow:'selected-incident-draft-only'};
      values.push([tag,'draft-only','manual save','no full replay','rule write 없음'],['line-crossing · person · confidence 0.8 · duration 1000']);
    }else{
      Object.assign(item,{candidateStatus:tag,approvalState:'approval-required',validationState:'ready-for-approval',manualApprovalRequired:true,
        validationSummary:{matchingRuleSuggestionPresent:true,fullReplayEngineExecuted:false},stagedDraft:{...draft,noAutoApply:true,noAutoSave:true,
          manualSaveRequired:true,ruleRegistryWritePerformed:false,manualDraftRoute:link+'&approvalDraft=1&approvalState=approval-required'}});
      body.approvalGatedRuleDraftReadiness=model;
      values.push(['approvalState approval-required','validationSummary ready-for-approval','manual approval required','noAutoSave true','noAutoApply true','ruleRegistryWritePerformed false']);
    }
  }
  const calls=[];
  const request=async(method,path,data,status,opts)=>opts?.roleOverride==='viewer'?{status:403}:{json:structuredClone(body)};
  const reply=async()=>{calls.push({path:route,method:'GET',status:200,response:{url:()=> 'https://fixture.invalid'+route+'?q='+query}});return body;};
  let offset=0;
  const screen={calls,reply,page:{locator:css=>{
    assert(css.includes(eventId)||css==='#opsIncidentSearchInput');
    const node={first:()=>node,waitFor:async()=>{},count:async()=>1,inputValue:async()=>css.includes('field="classification"')?'unclassified':
        css.includes('field="reviewStatus"')?'reviewing':query,
      getAttribute:async()=>link+'&approvalDraft=1&approvalState=approval-required',
      evaluateAll:async fn=>fn(values[offset++].map(innerText=>({innerText,checkVisibility:()=>true})))};
    return node;
  }}};
  const visit=async(path,read)=>{
    const inputs=['line-crossing','0.8','1000','any'];
    const locator=css=>({first:()=>locator(css),locator,inputValue:async()=>inputs.shift(),
      waitFor:async()=>{},innerText:async()=>eventId,getAttribute:async()=>'approval-required',
      allInnerTexts:async()=>kind==='form'?['kind',eventId]:['manual approval required','noAutoSave true','noAutoApply true','ruleRegistryWritePerformed false','fullReplayEngineExecuted false']});
    return read({page:{locator,waitForFunction:async()=>{}},reply:async()=>({sourceCandidateReport:{candidates:[{eventId,ruleSuggestion}]}})});
  };
  return {screen,origin,request,visit,body,values};
}

test('Decision displays bind the owning incident, stored state, scores, derived actions and drafts',async()=>{
  const f=await import('./feature_observations.mjs'),j=await import('./v390_ui_case_runtime.mjs');
  for(const [id,kind] of f.decisionCases){
    const {screen,origin,request,visit}=decisionFixture(id,f);
    const decision=await j.observeDecision(screen,id,origin,request,visit);
    const before=digest(JSON.stringify(origin,Object.keys(origin).sort()));
    Object.assign(decision,{target:origin.eventId,before,after:before});
    if(id==='UI-046')decision.link=['/ops/events',origin.eventId,origin.eventId+'-candidate','/ops/rules'];
    const item=registeredExactCase(id),{route,accountRole:role}=item.workflow.primaryControl;
    const check=p=>f.verifyScopeReadback(item,{action:{correlationId:'primary'},semanticReadback:{observation:{}},
      scopeReadback:{id,role,action:'primary',route:id==='UI-046'?'/ops/rules':route,forbidden:0,closed:true,decision:JSON.parse(JSON.stringify(p))}});
    check(decision);
    if(kind!=='handoff'){
      assert.throws(()=>check({...decision,reviewFields:['reviewing','needs-review']}),/displayed review/);
      assert.throws(()=>check({...decision,reviewFields:['new','unclassified']}),/displayed review/);
    }
    for(const patch of [{after:digest('other')},{target:'other'},{writes:1},{denied:200},{displayed:[]},{confirmed:[]}]){
      assert.throws(()=>check({...decision,...patch}));
    }
    if(kind==='suggestion'||kind==='form'){
      const other=structuredClone(decision);
      other.evidence.data.records[0].incidentRuleSuggestionReview.matchingRuleSuggestion.candidateId='another-candidate';
      assert.throws(()=>check(other));
    }
    const changed=structuredClone(decision);
    for(const name of ['first','displayed','confirmed'])changed[name][0][1][0]=digest('foreign');
    assert.throws(()=>check(changed));
    const altered=decisionFixture(id,f);
    altered.body.records[0].event.updateTime++;
    await assert.rejects(j.observeDecision(altered.screen,id,origin,altered.request,visit),/updateTime/);
    const {body,values}=decisionFixture(id,f);
    const mutate={
      graph:()=>body.timelineGraph.edges[2].to='other',brief:()=>body.incidentBrief.briefs[0].contextSlot.value='source 999',
      triage:()=>body.incidentTriageBoard.cards[0].priorityRank++,score:()=>body.incidentDecisionScorecard.scorecards[0].score++,
      queue:()=>body.incidentActionReadinessQueue.items[0].followUps[0].status='ready',
      pack:()=>body.operationalActionPack.items[0].actions.alertDryRunRoute.externalDeliveryPerformed=true,
      intake:()=>body.evidenceIntakeFieldReadiness.items[0].evidenceIntakeStatus='passed',
      window:()=>body.runtimeEvidenceWindow.items[0].runtimeEvidencePacket.windowEndMs++,
      summary:()=>body.memorySearch.vlmSummaryCandidateReview.sourceCandidateReport.candidates[0].summary='other',
      preview:()=>body.ruleWhatIfPreview.items[0].preview.conditionPreview.minConfidence=0.9,
      approval:()=>body.approvalGatedRuleDraftReadiness.items[0].approvalState='approved',
      handoff:()=>body.unifiedResolutionWorkspace.resolutionQueue[0].incidentCommandHandoff.boundaries.recoveryExecuted=true,
    };
    if(mutate[kind])mutate[kind]();else body.records[0].incidentRuleSuggestionReview.contract.autoRuleApplied=true;
    values[0][0]='different decision';
    assert.throws(()=>f.decisionCells(id,origin,JSON.parse(JSON.stringify(body)),Date.now()),{code:'ERR_ASSERTION'});
  }
});

test('Linux resource reservation keeps the original deployment separate from the new gate',async t=>{
  const {campaignResource}=await import('./current_feature_registry.mjs');
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'gate-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'v460-vms/VMS-ACCEPTANCE/measurement'),output=path.join(dir,'actual-copy');
  fs.mkdirSync(output,{recursive:true});
  const put=(name,value)=>{const raw=JSON.stringify(value);fs.writeFileSync(path.join(dir,name+'.json'),raw);return digest(raw);};
  const commit='a'.repeat(40),tree='b'.repeat(40),gateHead='c'.repeat(40),gateTree='d'.repeat(40);
  const deployed={image:'sha256:'+digest('manifest'),binary:digest('elf'),sdk:digest('sdk'),oci:digest('tar'),source:digest('product')};
  const binding={productHead:commit,productTree:tree,gateHead,gateTree,deployment:digest('review'),...deployed};
  const run={feature:'VMS-ACCEPTANCE',source:{head:commit,tree,gateHead,gateTree},state:'observed',
    kind:'verification',cumulative:2,output,binarySha256:deployed.binary,sdkBindingSha256:deployed.sdk,
    result:'PASS',exit:0,cleanup:'returned',resourceHold:false};
  const prior={...run,cumulative:1,source:{head:commit,tree,gateHead:commit},output:dir+'/previous/actual-copy',result:'FAIL'};
  const read=(...runs)=>campaignResource(root,{focusedU7:[prior,...runs]},{commit,tree},deployed,binding);
  for(const file of ['product-owner','product-start','product-exit'])put('actual-copy/'+file,{});
  fs.mkdirSync(path.join(dir,'review'));
  fs.writeFileSync(path.join(dir,'reserve.py'),'offline');
  const seal=value=>{
    const inputs={'gate-binding.json':put('gate-binding',value),'reserve.py':digest('offline'),
      'review/preflight.json':put('review/preflight',{binding,reviewer:'fixture',decision:'offline',runtimeEligible:true,
        head:gateHead,tree:gateTree,deployment:binding.deployment,deploymentReview:binding.deployment,
        currentFocused:1,nextFocused:2,resourceOrdinal:1})};
    run.number=1;
    run.probeSha256=put('sealed',inputs);
    run.planSha256=put('actual-copy/plan',{inputs});
  };
  seal(binding);
  // 새 예약이 없거나 둘이면 이전 실패를 대체할 수 없다. 정상 결속만 다음 kit 입력 검사에 도달한다.
  assert.throws(()=>read(),/missing or ambiguous/);
  assert.throws(()=>read(run,run),/missing or ambiguous/);
  assert.throws(()=>read({...run,result:'FAIL'}),/unqualified resource run/);
  assert.throws(()=>read({...run,source:{...run.source,head:gateHead}}),/unqualified resource run/);
  assert.throws(()=>read({...run,source:{...run.source,gateTree:tree}}),/foreign resource gate/);
  assert.throws(()=>read(run),/wrong Linux resource inputs/);
  assert.throws(()=>read({...run,probeSha256:digest('other')}),/changed measurement seal/);
  assert.throws(()=>read({...run,cumulative:3}),/wrong measurement reservation/);
  put('gate-binding',{...binding,oci:digest('substitute')});
  assert.throws(()=>read(run),/unsealed resource gate/);
  for(const name of Object.keys(binding)){
    seal({...binding,[name]:'0'.repeat(binding[name].length)});
    assert.throws(()=>read(run),/different resource gate or deployed image/);
  }
});

// 종료된 등록 범위와 실제 수집 원본을 따로 바꿔도 다른 캠페인에 합쳐지지 않아야 한다.
test('campaign binds a single reservation to the approved candidate, return and original hashes',async()=>{
  const {readMonotonicSample}=await import('./v390_longrun_evidence_measurement_lib.mjs');
  for(const value of ['9007199254740993','"9007199254740993"'])
    assert.equal(readMonotonicSample('{"monotonicNs":'+value+'}').monotonicNs,9007199254740993n);
  const commit='a'.repeat(40),tree='b'.repeat(40),ref='refs/heads/test',area='stabilization';
  const raw=Buffer.from(JSON.stringify({candidate:commit,release:{head:commit,tree,inspectionCommit:commit,ref}}));
  const base={area,head:commit,tree,ref,scopeSha256:digest(raw)};
  const receipt={invocationId:'current',identity:{sha256:digest('identity')},outcome:{sha256:digest('outcome')},
    summary:{sha256:digest('summary')}};
  const evidence={invocation:'current',sourceVerified:true,status:'collected',cleanup:'returned',firstFailure:null,
    identitySha256:receipt.identity.sha256,summarySha256:receipt.summary.sha256,sha256:receipt.outcome.sha256};
  const row={...base,run:'run',plan:'plan',number:1,started:'2026-01-02',ended:'2026-01-03',approval:'decision',
    status:'collected',cleanup:'returned',invocation:'current',evidence};
  const approval={...base,decision:row.approval,cap:1,at:'2026-01-01',scopeFile:'scope.json'};
  const producer={invocationId:'current',stages:[{startedAt:'2026-01-02T01:00:00Z',endedAt:'2026-01-02T02:00:00Z'},
    {status:'not-run',startedAt:'',endedAt:''},{startedAt:'2026-01-02T02:00:00Z',endedAt:'2026-01-02T03:00:00Z'}]};
  const check=(patch={},rows=[],a=approval,data=raw,summary=producer)=>campaignRun({feature:'VMS-ACCEPTANCE',
    executionApprovals:[a],acceptanceRuns:[{...row,...patch},...rows]},area,{commit,tree},receipt,()=>data,summary);
  assert.deepEqual(check(),row);
  for(const stages of [[],producer.stages.slice().reverse(),[producer.stages[1]]])
    assert.throws(()=>check({},[],approval,raw,{...producer,stages}));
  for(const patch of [{started:'2026-01-04',ended:'2026-01-05'},{ended:'2026-01-02T02:59:59.999Z'}])
    assert.throws(()=>check(patch),/outside reservation/);
  for(const patch of [{area:'actualUI'},{head:tree},{tree:commit},{number:2},{cleanup:'unconfirmed'},
    {status:'interrupted'},{invocation:'prior'},{evidence:{...evidence,firstFailure:{stage:'report'}}},
    {evidence:{...evidence,summarySha256:digest('other')}}])assert.throws(()=>check(patch));
  assert.throws(()=>check({},[row]));
  assert.throws(()=>check({},[],{...approval,at:'2026-01-04'}));
  assert.throws(()=>check({},[],approval,Buffer.concat([raw,Buffer.from(' ')])));
  const next={area:'120min',head:'c'.repeat(40),tree:'d'.repeat(40),ref,scopeSha256:digest('bound')};
  const active={unit:'VMS-ACCEPTANCE',featureFile:'v460-vms/VMS-ACCEPTANCE/feature-run.json',invocationId:'f'.repeat(32),
    approval:{...next,decision:'new',scopeFile:'new-scope.json'},
    reservation:{...next,approval:'new',status:'reserved',number:2,run:'next'}};
  const original={...row,area:'actualUI'};
  const ledger={feature:active.unit,ownedRun:'next',executionApprovals:[{...approval,area:'actualUI'},active.approval],
    acceptanceRuns:[original,active.reservation]};
  const replay=(owner,feature=ledger)=>campaignRun(feature,'actualUI',{commit,tree},receipt,
    file=>file==='scope.json'?raw:Buffer.from('bound'),producer,owner);
  assert.deepEqual(replay(active),original);
  for(const status of ['reserved','failed'])assert.throws(()=>replay(active,{...ledger,
    acceptanceRuns:[...ledger.acceptanceRuns,{...original,number:2,status,invocation:'later',run:'later'}]}),/superseded/);
  assert.throws(()=>replay(),/still owned/);
  assert.throws(()=>replay(active,{...ledger,ownedRun:'other'}));
  assert.throws(()=>replay(active,{...ledger,acceptanceRuns:[...ledger.acceptanceRuns,active.reservation]}));
  assert.throws(()=>replay(active,{...ledger,acceptanceRuns:[{...original,cleanup:'unconfirmed'},active.reservation]}));
});

// 양쪽 서버에 동일하게 잘못 배포된 경우도 후보의 Vite 진입점·CSS 전체·고지 파일과 대조한다.
test('deployment assets are distinct, ordered, role-bound and measured against the candidate',async()=>{
  const {compareDeploymentAssets}=await import('./current_feature_registry.mjs');
  const files=new Map(),normal=[],error=[],boundary=[];
  for(const surface of ['ops','client']){
    const ops=surface==='ops',role=ops?'operator':'viewer',id='VMS-BUNDLE-'+surface.toUpperCase();
    const root='frontend/dist/'+surface+'/',prefix='/'+surface+'/assets/vms/';
    const entry={src:'src/'+surface+'.tsx',isEntry:true,file:'assets/'+surface+'-v1.js',
      css:['assets/base-v1.css','assets/'+surface+'-v2.css']};
    files.set(root+'.vite/manifest.json',JSON.stringify({[entry.src]:entry}));
    const assets=[],transfers=[],denied=[];
    for(const file of [entry.file,...entry.css,'THIRD_PARTY_NOTICES.txt']){
      const url=prefix+path.basename(file),bytes=Buffer.from(file);
      const type=file.endsWith('.txt')?'plain':file.endsWith('.css')?'css':'javascript';
      files.set((type==='plain'?'frontend/':root)+file,bytes);
      assets.push({url,sha256:digest(bytes),mime:'text/'+type+'; charset=utf-8',cache:'private, no-store'});
      transfers.push({url,getBytes:bytes.length,headLength:String(bytes.length),headBytes:0});
      denied.push({url,role:'anonymous',status:401});
      if(ops)denied.push({url,role:'viewer',status:403});
    }
    for(const name of [surface+'-previous.js','manifest.json','nested/'+surface+'-v1.js',(ops?'client':'ops')+'-v1.js'])
      denied.push({url:prefix+name,role,status:404});
    const rotation=[ops?'/ops/home':'/client/live',...assets.map(a=>a.url)].map(url=>({url,role,passwordChangeRequired:true,
      get:{status:302,location:'/password/change'},head:{status:302,location:'/password/change',bodyBytes:0},
      post:{status:403,error:'password change is required'}}));
    normal.push({id,assets,focus:'vms-main-content',labels:['본문으로 건너뛰기','Skip to main content']});
    error.push({id,denied});boundary.push({id,transfers:[...rotation,...transfers,{method:'POST',status:405,allow:'GET, HEAD'}]});
  }
  const check=edit=>{
    const docs=structuredClone({normal,error,boundary});
    if(edit)edit(docs.normal[0].assets,docs.error[0].denied,docs.boundary[0].transfers,docs.normal[1].assets);
    return compareDeploymentAssets(Object.fromEntries(Object.entries(docs).map(([k,v])=>[k,{observed:JSON.stringify(v)}])),
      file=>files.get(file));
  };
  assert.equal(check().length,8);
  for(const change of [a=>a[0]=a[1],a=>a.splice(1,1),a=>a[2]=a[1],a=>a[0].sha256=digest('another build'),
    (a,e,t,b)=>a[0]=b[0],a=>a[0].mime='text/plain',(a,e)=>e.fill(e.at(-3),-4),(a,e)=>e[0].role='operator',
    (a,e,t)=>t.at(-1).allow='POST',(a,e,t)=>t.at(-2).headBytes=1,
    (a,e,t)=>Object.assign(t.at(-5),{getBytes:777,headLength:'777'}),(a,e,t)=>t[0].get.status=200])
    assert.throws(()=>check(change));
});

// 독립적인 Bash·Runner 경과와 승인 구간의 포함 관계를 나노초 원문으로 검사한다.
test('campaign duration contains the delegated load and fits the same reservation',async()=>{
  const {buildMonotonicDurationEvidence,readRunnerSummary,validateRunnerWindow}=await import('./v390_longrun_evidence_measurement_lib.mjs');
  const commit='a'.repeat(40),tree='b'.repeat(40),ref='refs/heads/fixture';
  const raw=Buffer.from(JSON.stringify({candidate:commit,release:{head:commit,tree,inspectionCommit:commit,ref}}));
  const date=ms=>new Date(Date.UTC(2026,0,1)+ms).toISOString();
  for(const minutes of [30,120]){
    const area=minutes+'min',seconds=minutes*60,start=9007199254740993n,ns=BigInt(seconds)*1000000000n;
    const check=(elapsed,load,wall,edit=()=>{},lead=1000,tail=1000)=>{
      const durationEvidence=buildMonotonicDurationEvidence({requestedMinutes:minutes,fixtureMode:false,
        runnerStartedNs:start,runnerEndedNs:start+elapsed,delegated:{schema:'media-server.predev-monotonic-duration.v1',
          clockSource:'bash-SECONDS-monotonic',startedSeconds:10,endedSeconds:10+load,elapsedSeconds:load,
          durationSec:load,requestedSoakSeconds:seconds}});
      const sample=(offset,raw)=>{
        const ns=BigInt(offset)*1000000n;
        return {rawBeforeNs:String(raw-1n),beforeNs:String(start+ns-1n),utcNs:String(BigInt(Date.parse(date(offset)))*1000000n),
          afterNs:String(start+ns+1n),rawAfterNs:String(raw+1n)};
      };
      const s={invocationId:'observed',durationMinutes:minutes,runStartedAt:date(1000),runEndedAt:date(wall+1000),durationEvidence,
        wallSamples:{start:sample(1000,start-1n),end:sample(wall+1000,start+elapsed+1n)}};
      edit(s);
      const encoded=JSON.stringify(s).replace('"'+start+'"',String(start)),sum=digest(encoded);
      const p=readRunnerSummary(encoded);
      assert.equal(p.durationEvidence.runnerStartedMonotonicNs,String(start));
      const base={area,head:commit,tree,ref,scopeSha256:digest(raw)},approval={...base,decision:'bound',at:date(1000-lead),cap:1,scopeFile:'scope'};
      const receipt={invocationId:'observed',identity:{sha256:digest('identity')},outcome:{sha256:digest('outcome')},summary:{sha256:sum}};
      const evidence={invocation:'observed',sourceVerified:true,status:'collected',cleanup:'returned',firstFailure:null,
        identitySha256:receipt.identity.sha256,summarySha256:sum,sha256:receipt.outcome.sha256};
      const row={...base,run:'one',plan:'plan',number:1,started:date(1000-lead),ended:date(wall+1000+tail),approval:'bound',
        status:'collected',cleanup:'returned',invocation:'observed',evidence};
      campaignRun({feature:'VMS-ACCEPTANCE',executionApprovals:[approval],acceptanceRuns:[row]},area,{commit,tree},receipt,()=>raw,p);
      assert.deepEqual(validateRunnerWindow(p,minutes),[]);
    };
    const ms=seconds*1000;
    check(ns,seconds,ms);
    check(ns+1n,seconds+1,ms,s=>{
      s.wallSamples.end.utcNs=String(BigInt(s.wallSamples.end.utcNs)+1n);
    });
    check(ns+500000000n,seconds+1,ms+500);
    check(ns,seconds,ms+4);
    check(ns+10000000000n,seconds,ms+9950);
    // 현행 후보는 시계 표본을 없애거나 과거 원본이라고 선언해도 호환 자격이 생기지 않는다.
    const omit=s=>delete s.wallSamples;
    for(const drift of [-3962,51])assert.throws(()=>check(ns+10000000000n,seconds,ms+10000+drift,omit),/missing runner wall samples/);
    for(const drop of [omit,s=>{omit(s);s.historical=true;s.legacy=true;}])
      assert.throws(()=>check(ns,seconds,ms,drop),/missing runner wall samples/);
    // Runner와 바깥 raw 경과를 함께 늘려도 보정 시계 구간을 벗어난다.
    assert.throws(()=>check(2n*ns,seconds,ms+120000),/contradicts measured clocks/);
    check(ns+120000000000n,seconds,ms+120000-26);
    for(const drop of [false,true]){
      assert.throws(()=>check(2n*ns,seconds,ms+120000,s=>{
        s.wallSamples.end.rawBeforeNs=String(start+ns+120000000000n);
        s.wallSamples.end.rawAfterNs=String(start+ns+120000000002n);
        if(drop)omit(s);
      }),drop?/missing runner wall samples/:/contradicts measured clocks/);
    }
    for(const side of ['start','end']){
      assert.throws(()=>check(ns,seconds,ms,s=>delete s.wallSamples[side]),/nanoseconds invalid/);
      for(const key of ['rawBeforeNs','beforeNs','utcNs','afterNs','rawAfterNs']){
        assert.throws(()=>check(ns,seconds,ms,s=>delete s.wallSamples[side][key]),/nanoseconds invalid/);
        assert.throws(()=>check(ns,seconds,ms,s=>s.wallSamples[side][key]=[s.wallSamples[side][key]]),/nanoseconds invalid/);
      }
    }
    // 두 시계는 각각 자기 축 안에서만 비교한다. 표본 내부 같은 눈금은 허용한다.
    for(const [left,right] of [['beforeNs','afterNs'],['rawBeforeNs','rawAfterNs']]){
      check(ns,seconds,ms,s=>s.wallSamples.start[left]=s.wallSamples.start[right]);
      for(const change of [
        (a,b)=>b[left]=String(BigInt(a[left])-1000000n),
        (a,b)=>a[right]=String(BigInt(b[right])+1000000n),
        (a,b)=>b[left]=a[left],
        (a,b)=>b[left]=String(BigInt(b[right])+1n),
      ])assert.throws(()=>check(ns,seconds,ms,s=>change(s.wallSamples.start,s.wallSamples.end)),/overlapping|unordered/);
    }
    assert.throws(()=>check(ns,seconds,ms,s=>s.wallSamples.end.afterNs=String(start+ns*2n)),/contradicts/);
    for(const side of ['start','end'])for(const both of [true,false]){
      assert.throws(()=>check(ns,seconds,ms,s=>{
        const sample=s.wallSamples[side],first=side==='start',delta=(first?-3n:3n)*ns;
        for(const key of [first?'rawBeforeNs':'rawAfterNs',...(both?[first?'beforeNs':'afterNs']:[])])
          sample[key]=String(BigInt(sample[key])+delta);
      }),/outside reservation/);
    }
    // 90초 선점은 그 표본이 속한 쪽에 여유가 있을 때만 허용한다.
    for(const first of [true,false])for(const rawOnly of [true,false]){
      const expand=s=>{
        const sample=s.wallSamples[first?'start':'end'];
        const fields=[first?'rawBeforeNs':'rawAfterNs'];
        if(!rawOnly)fields.push(first?'beforeNs':'afterNs');
        for(const key of fields)sample[key]=String(BigInt(sample[key])+(first?-90n:90n)*1000000000n);
      };
      const lead=first?180000:1000,tail=first?1000:180000;
      check(ns,seconds,ms,expand,lead,tail);
      assert.throws(()=>check(ns,seconds,ms,expand,tail,lead),/outside reservation/);
    }
    assert.throws(()=>check(ns,seconds+1,ms));
    assert.throws(()=>check(ns-1n,seconds,ms));
    assert.throws(()=>check(ns+120000000000n,seconds*2,ms+120000));
    assert.throws(()=>check(ns,seconds,10000));
    assert.throws(()=>check(ns,seconds,10000,s=>delete s.wallSamples));
    assert.throws(()=>check(ns,seconds,ms,s=>s.runEndedAt=date(ms+11000)));
    assert.throws(()=>check(ns,seconds,ms,s=>s.durationMinutes=minutes===30?120:30));
    assert.throws(()=>check(ns,seconds,ms,s=>s.wallSamples.end.rawBeforeNs=String(start)));
    assert.throws(()=>check(ns,seconds,ms,s=>s.wallSamples.end.afterNs=s.wallSamples.start.afterNs));
    assert.throws(()=>check(ns,seconds,ms,s=>s.durationEvidence.runnerElapsedSeconds++));
    assert.throws(()=>check(ns,seconds,ms,s=>s.wallSamples.start.beforeNs=String(start+ns)));
  }
});

test('review inputs survive product normalization, storage and display without exposing material',async()=>{
  const {verifyPreparedReview,restrictedMaterial}=await import('./v390_ui_case_runtime.mjs');
  const {publicIncidentText,measureExactDomText}=await import('./v390_ui_exact_oracle_runtime.mjs');
  const source=fs.readFileSync('src/ingress/webrtc_http_server_ops_foundation.cpp','utf8');
  const rule=source.split('bool OpsEventReviewClassificationAllowed(')[1].split('return kAllowed.count')[0];
  const values=[...rule.matchAll(/"([a-z-]+)"/g)].map(m=>m[1]);
  assert.deepEqual(values,['unclassified','true-positive','false-positive','duplicate','needs-tuning']);
  assert(source.includes('return OpsEventReviewClassificationAllowed(value) ? value : "unclassified";'));
  const row={eventId:'one',reviewStatus:'reviewing',classification:'unclassified',updatedAtMs:20};
  const check=(...parts)=>verifyPreparedReview('one',...parts);
  check(row,row,row,row);
  for(const patch of [{classification:'needs-review'},{classification:'needs-tuning'},{reviewStatus:'unclassified'}]){
    const wrong={...row,...patch};
    assert.throws(()=>check(wrong,row,row,row));
    for(const i of [0,1,2]){
      const parts=[row,row,row];parts[i]=wrong;
      assert.throws(()=>check(row,...parts));
    }
  }
  assert.throws(()=>check(row,row,row,{...row,updatedAtMs:21}));
  assert.throws(()=>check(row,row,{...row,eventId:'two'},row));
  const policy='rawProviderResponseIncluded=false · rawDiagnosticJsonIncluded=false';
  assert.equal(restrictedMaterial(policy,['rawProviderResponse']),0);
  for(const added of ['rawProviderResponseIncluded=true','rawProviderResponse=private','rawProviderResponseIncluded=false!'])
    assert.equal(restrictedMaterial(policy+' · '+added,['rawProviderResponse']),1);
  const base='sourceUrlExposed false · rawJsonExposed false · debugMaterialExposed false';
  const checkText=text=>measureExactDomText({text:publicIncidentText(text)},[],['sourceUrl','rawJson'],[]).forbidden;
  assert.deepEqual(checkText(base),[false,false]);
  const folded="sourceUrlExposed false\nno-warning-context rawJsonExposed false\nsaved view".replace(/\s+/g," ");
  assert.deepEqual(checkText(folded),[false,false]);
  assert.deepEqual(checkText(folded+" rawJson=x"),[false,true]);
  assert.equal(restrictedMaterial("rawProviderResponseIncluded=false\nnext",["rawProviderResponse"]),0);
  for(const suffix of ['sourceUrlExposed true','sourceUrl: dummy','rawJsonExposed false!','rawJson=sample'])
    assert(checkText(base+' · '+suffix).some(Boolean));
});

test('UI-032 allows the same Ops summary only in the owned search candidate paragraph',async()=>{
  const {outsideReviewText}=await import('./v390_ui_case_runtime.mjs');
  const {runInNewContext}=await import('node:vm');
  const source=fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8');
  const renderer=source.slice(source.indexOf('function renderVlmSummaryCandidateReview('),
    source.indexOf('function renderIncidentTriageBoard('));
  const root={},owner='ui-032-review4-fixture',summary='REVIEW4 exact owned',sourceId='9001',query='ui-032-exact';
  const wrapper={manualReviewRoute:'/ops/events',opsOnly:true,contract:{viewerClientExposureAdded:false},query,
    sourceCandidateReport:{candidates:[{eventId:owner,sourceId,summary}]}};
  runInNewContext(renderer+';renderVlmSummaryCandidateReview(wrapper)',{wrapper,renderBadges(){},setText(){},
    display:String,escapeHtml:String,document:{getElementById:key=>key==='opsVlmSummaryCandidateRows'?root:null}});
  const event=root.innerHTML.match(/data-vlm-summary-candidate-event="([^"]+)" data-event-semantic-event-id="([^"]+)"/);
  const paragraph={textContent:root.innerHTML.match(/<p>([^<]+)<\/p>/)[1],
    parentElement:{dataset:{vlmSummaryCandidateEvent:event[1],eventSemanticEventId:event[2]}}};
  const displays=[{owner,sourceId,summary,expected:[summary,'first explanation','오탐: hint','확인: review question']},
    {owner:'other',sourceId:'9002',summary:'other event',expected:['other event','next explanation','오탐: hint','확인: other question']}];
  const input={displays,query,wrapper,values:[summary,'review question','other event','hint','other question']};
  function leaks(change,extra=''){
    const arg=structuredClone(input),p=structuredClone(paragraph);
    const cards=displays.map(({owner,expected})=>{
      const fields=['summary','eventExplanation','falsePositiveHints','operatorReviewQuestions'];
      const nodes=expected.map(textContent=>({textContent,remove(){this.textContent='';}}));
      return {nodes,closest:()=>({dataset:{eventId:owner}}),querySelector:s=>nodes[fields.indexOf(s.split('"')[1])]};
    });
    change?.(arg,p,cards);
    p.remove=()=>{p.textContent='';};
    const copy={get textContent(){return cards.flatMap(c=>c.nodes.map(n=>n.textContent)).join(' ')+p.textContent+extra;},
      querySelectorAll:s=>s==='#opsVlmSummaryCandidateRows > article.vlm-summary-candidate-card > p:not(.form-note)'?[p]:
        s==='[data-testid="ops-vlm-event-review-card"]'?cards:[]};
    return runInNewContext('('+outsideReviewText+')(arg)',{arg,document:{body:{cloneNode:()=>copy}}});
  }
  assert.equal(leaks((a,p,cards)=>cards[1].nodes[0].textContent=summary),1);
  assert.equal(leaks((a,p,cards)=>cards[0].nodes[3].textContent='확인: other question'),1);
  assert.equal(leaks(),0);
  assert.equal(leaks(null,'review question'),1);
  assert.equal(leaks(null,summary),1);
  for(const change of [a=>a.wrapper.opsOnly=false,a=>a.wrapper.contract.viewerClientExposureAdded=true,
    a=>a.wrapper.query='other',a=>a.wrapper.sourceCandidateReport.candidates[0].sourceId='9002',
    (_,p)=>p.parentElement.dataset.vlmSummaryCandidateEvent+='0',(_,p)=>p.textContent+=' other'])
    assert.equal(leaks(change),1);
});

test('duration evidence binds the event clip to its selected hit, package and next read',async()=>{
  const {selectedClip,checkPackageAssets}=await import('../../test/vms/evidence_browser.mjs');
  const {compareDurationScreenCases}=await import('./current_feature_registry.mjs');
  const prefix='/ops/api/recordings/media/',input={segment:'s1'},event='search-derived';
  const original={segmentId:'s1',playable:true,selectionReason:'original',playbackUrl:prefix+'s1'};
  const hit={...original,preferredEventId:event,selectionReason:'event-priority',playbackUrl:prefix+'c1'};
  assert.equal(selectedClip(original,input,false),null);
  const chosen=selectedClip(hit,input,true);
  assert.deepEqual(chosen,{id:'c1',event});
  for(const change of [original,{segmentId:'foreign'},{preferredEventId:'other'},{playbackUrl:prefix+'s1'},{playable:false}])
    assert.throws(()=>selectedClip({...hit,...change},input,true));
  const png={contentType:'image/png'},sha256=digest('clip');
  const clip={kind:'clip',state:'preserved',id:'c1',reason:'event-priority',sha256,assetIndex:1,derivationId:'j1'};
  const manifest={assets:[png,{name:'asset-1',contentType:'video/mp4',sha256,sizeBytes:30}],eventIds:[event],
    references:[{kind:'event',id:event,state:'referenced'},clip]};
  const saved=checkPackageAssets(manifest,chosen);
  const visual={assets:[png],references:[{kind:'clip',state:'not-applicable'}]};
  checkPackageAssets(visual,null);
  assert.throws(()=>checkPackageAssets(visual,chosen));
  assert.throws(()=>checkPackageAssets(manifest,null));
  for(const change of [{id:'other'},{assetIndex:0},{sha256:digest('foreign')},{derivationId:''}])
    assert.throws(()=>checkPackageAssets({...manifest,references:[manifest.references[0],{...clip,...change}]},chosen));
  const item={source:digest('media'),decoded:{width:640,height:360,rgb:digest('pixels')},png:digest('image')};
  const role=(id,role)=>({id:'VMS-EVIDENCE-'+id,role,result:'PASS',oracleSha256:digest(id)});
  const path='/ops/api/recordings/search/evidence',list='/ops/api/recordings/evidence';
  const selection=(kind,hit,pts)=>{
    const id='ep-'+digest(kind);
    return {...item,id,kind,hit,pts,file:list+'/'+id+'/assets/0'};
  };
  const structured={...selection('structured','or:15:search-frame-30',1e9),assets:2,clip:saved};
  const scene={...selection('visual','frame:2:s1:2000000000',2e9),assets:1};
  const rejected={hit:structured.hit,path,packages:0,status:400,originalOnly:'1',responseSha256:digest('refused')};
  const denied=[list+'?channelId=9001',list+'/'+scene.id,scene.file].map(pathname=>({pathname,status:403}));
  const get=(pathname,status=200)=>({method:'GET',pathname,status}),post=(pathname,status)=>({method:'POST',pathname,status});
  const view=item=>[get(list+'/'+item.id),get(item.file)];
  const wire=[get('/ops/api/recordings/search'),post(path,400),get(list),get(list),post(path,503),get(list),
    ...view(structured),get('/ops/api/recordings/visual-search'),post('/ops/api/recordings/visual-search/evidence',201),
    get(list+'/'+scene.id),get(list),...view(scene),...view(structured),...view(scene),get(list,401)];
  const encode=items=>items.map(r=>JSON.stringify(r)).join('\n');
  const rows=[{...role('PRESERVE','admin'),normal:{structured,scene},error:{rejected,logout:401,uncertainAfterCommit:true,evidenceLog:encode(wire)},
    boundary:{writes:[path,path,'/ops/api/recordings/visual-search/evidence'],readback:true}},
    {...role('DENY','viewer'),normal:{role:'viewer'},error:{denied},boundary:{assetDenied:true}}];
  const read=()=>compareDurationScreenCases('VMS-EVIDENCE',JSON.parse(JSON.stringify(rows)),
    {iteration:1,recordingSha256:item.source,segment:input.segment},new Set());
  read();
  for(const i of [2,5,6,7,10,12,13,14,15,16,17,18]){
    rows[0].error.evidenceLog=encode(wire.toSpliced(i,1));
    assert.throws(read,/wrong evidence exchange/);
  }
  delete rows[0].error.evidenceLog;
  assert.throws(read,/missing evidence HTTP/);
  const mp4=list+'/'+structured.id+'/assets/1';
  for(const [i,asset] of [[6,get(mp4)],[8,get(mp4,404)],[8,get(list+'/'+scene.id+'/assets/1')]]){
    rows[0].error.evidenceLog=encode(wire.toSpliced(i,0,asset));
    assert.throws(read,/wrong evidence/);
  }
  rows[0].error.evidenceLog=encode(wire.toSpliced(16,0,get(mp4)).toSpliced(8,0,get(mp4,206),get(mp4,206)));
  read();
  rows[0].error.evidenceLog=encode(wire.toSpliced(11,0,get(scene.file)).toSpliced(15,0,get(list),get(list)));
  read();
  rows[0].normal.structured.assets=1;
  assert.throws(read,/asset count/);
  rows[0].normal.structured.assets=2;
  rows[0].normal.structured.clip.sha256=item.source;
  assert.throws(read,/derived duration/);
});

test('duration screen order excludes an overlapping second timeline and a premature third entry',async()=>{
  const {durationScreenEnd}=await import('./current_feature_registry.mjs');
  const raw=fs.readFileSync(path.join(projectRoot,'scripts/internal/official_run.py'),'utf8');
  const ids=JSON.parse(raw.match(/DURATION_SCREENS = (\[[^\]]+\])/)[1].replaceAll("'",'"'));
  const cycle=offset=>Object.fromEntries(ids.map((id,i)=>[id,{startNs:String(offset+2*i+1),finishNs:String(offset+2*i+2)}]));
  const first=durationScreenEnd(cycle(0)),second=cycle(32);
  assert.equal(durationScreenEnd(second,first),'64');
  second['VMS-TIMELINE'].finishNs='67';
  assert.throws(()=>durationScreenEnd(second,first),/screen time overlap/);
  assert.throws(()=>durationScreenEnd(cycle(31),first),/screen time overlap/);
  assert.throws(()=>durationScreenEnd({...cycle(32),'SRC-005':{startNs:63,finishNs:'64'}},first),/screen time overlap/);
  delete second['VMS-SEARCH'];
  assert.throws(()=>durationScreenEnd(second,first),/wrong screen suite/);
});

test('두 화면의 시간 조회 뒤 선택한 바이트 구간과 거부 근거를 원본까지 판독한다',async()=>{
  const {compareDurationScreenCases}=await import('./current_feature_registry.mjs');
  const path='/ops/api/recordings/timeline',original='/ops/api/recordings/media/demo';
  const role=(id,role)=>({id:'VMS-TIMELINE-'+id,role,result:'PASS',oracleSha256:digest(id)});
  const scope={httpPort:9019,anchor:1800000000000,recordingSha256:digest('recording'),segment:'demo'};
  const base='http://127.0.0.1:9019'+path,channelId='9002',segment='second',binding=digest('binding');
  const utcNs='1800000001016000000',seek=base+'/seek?channelId=9002&utcNs='+utcNs;
  const media=base+'/media?channelId=9002&utcNs='+utcNs+'&binding='+binding;
  scope.timeline={anchor:scope.anchor,channelId,segment,sha256:scope.recordingSha256,snapshots:[2,1],
    utcStartNs:'1800000000000000000',utcEndNs:'1800000004000000000',uncertaintyNs:'2001000',
    mixed:{channelId:'9001',segment:'demo',sha256:scope.recordingSha256,derived:'clip',derivedSha256:digest('clip'),mapping:'unknown'}};
  const list=(id,file,selected,count)=>['/ops/recordings','/ops/events'].map(page=>({page,segment:file,
    original:original.replace('demo',file),selected:original.replace('demo',selected),
    count,unplaced:0,bodySha256:digest('list'),url:base+
      '?channelId='+id+'&startTimeMs=1800000000000&endTimeMs=1800000060000&offset=0&limit=100'}));
  const ranges=list('9001','demo','clip',31),dedicated=list(channelId,segment,segment,1);
  const normal={range:'bytes 0-99/100',sha256:scope.recordingSha256,ranges,dedicated,
    statuses:ranges.map(()=>({channels:['9001','9002'],total:3,sha256:digest('status')})),
    selection:{channelId,segment,binding,utcNs,frame:30,seekSha256:digest(seek),mediaSha256:digest(media)},
    frame:{time:1,pts:1,width:640,height:360},uncertaintyNs:'2001000'};
  const error={unknown:{reason:'timeline-unknown',notice:'The time mapping is incomplete.',channelId:'9001',utcNs},
    gap:{channelId,utcNs:'1800000030000000000',reason:'timeline-gap',notice:'원본이 없습니다.'},endExcluded:true,opened:0,
    stale:{channelId,segment,utcNs,cancelled:true,uncertain:{channelId,utcNs:'1800000001000000000',
      reason:'timeline-uncertain',notice:'uncertainty interval'}},
    fractional:{channelId,status:400,utcNs:'1800000030000000000.5',bodySha256:digest('{"error":"timeline-query"}')}};
  const boundary={eventsWithoutClock:true,switched:{released:true,file:{path:dedicated[0].original,time:0,paused:true}}};
  const viewer={...role('DENY','viewer'),normal:{routeStatus:403},boundary:{noPlayer:true,noRecordingData:true,
    denials:[dedicated[0].url,seek,media,ranges[0].url,seek.replace('9002','9001')].map(digest)},
    error:['','/seek','/media'].map(suffix=>({path:path+suffix,status:403}))};
  const run=(edit=()=>{})=>{
    const rows=structuredClone([{...role('SEEK','admin'),normal,error,boundary},viewer]);
    edit(...rows);
    compareDurationScreenCases('VMS-TIMELINE',JSON.parse(JSON.stringify(rows)),JSON.parse(JSON.stringify(scope)),new Set());
  };
  run();
  run(a=>a.error.fractional.utcNs='1800000030499000000.5');
  for(const edit of [a=>a.normal.selection.segment='demo',a=>a.normal.selection.channelId='9001',
    a=>a.normal.selection.binding=digest('next'),a=>a.normal.selection.frame=31,a=>a.normal.selection.utcNs+='1',
    a=>a.error.unknown.reason='timeline-gap',a=>a.error.gap.reason='timeline-unknown',a=>a.error.stale.segment='demo',
    a=>a.error.fractional.channelId='9001',a=>a.normal.statuses[1].channels.pop(),a=>a.normal.dedicated[0].selected=original,
    a=>a.normal.ranges[0].selected=original,(_,b)=>b.boundary.denials.pop(),a=>a.normal.range='bytes 200-1/50',a=>a.normal.ranges[1].page='/ops/recordings',
    a=>a.error.fractional.utcNs='0.5',a=>a.error.fractional.utcNs='1800000030500000000.5',
    a=>a.error.gap.notice=a.error.stale.uncertain.notice,
    a=>a.normal.ranges[0].url+='&offset=1',a=>a.boundary.switched.file.path+='.other',
    a=>a.error.stale.uncertain.reason='timeline-gap',(_,b)=>b.error.pop(),(_,b)=>b.error[1]=b.error[0]])
    assert.throws(()=>run(edit));
});

test('안정화 저장·발행·전송은 같은 대상과 구간에서 원본으로 대조한다',async()=>{
  const {verifyEventPrivacy,verifyMaintenanceWindow,verifyMetadataWindow,protectedReadback}=
    await import('./current_feature_registry.mjs');
  const unsafe=(verify,input,change)=>{
    const changed=structuredClone(input);
    change(changed);
    assert.throws(()=>verify(changed));
  };
  const rows=[0,1].map(i=>({event:'queued-'+i,referenceSha256:digest(String(i)),
    referencePrivacy:{rawMediaEmbedded:false,sourceUrlExposed:false,credentialMaterialExposed:false},
    evidence:{privacy:[{rawPromptStored:false,rawResponseStored:false,providerRequestBodyStored:false},
      {rawPromptStored:false,rawProviderResponseStored:false,providerCredentialStored:false}]}}));
  for(const row of rows){
    const files=Object.fromEntries(['manifest.json','frame-bundle-manifest.json','evidence-manifest.json','encoded/encoded-manifest.json']
      .map(f=>[f,digest(row.event+f)]));
    row.evidence.privacyScan={event:row.event,fields:21,rawFields:0,files};
    row.evidence.manifestDigests=structuredClone(files);
  }
  for(const id of ['EVT-027','SAFE-084']){
    const read=data=>verifyEventPrivacy(id,data);
    read(rows);
    if(id==='EVT-027'){
      unsafe(read,rows,r=>{r[1].referenceSha256=r[0].referenceSha256;});
      for(const key of Object.keys(rows[0].referencePrivacy))unsafe(read,rows,r=>{r[1].referencePrivacy[key]=true;});
    }else{
      unsafe(read,rows,r=>{r[0].evidence.privacy[0].rawPromptStored=true;});
      unsafe(read,rows,r=>{r[0].evidence.rawPrompt='x';});
      unsafe(read,rows,r=>{delete r[0].evidence.privacyScan;});
      unsafe(read,rows,r=>{r[0].evidence.privacyScan.files=r[1].evidence.manifestDigests;});
    }
  }
  const sample={exportCount:1,publishCount:0,auditCount:2,auditSha256:digest('summary'),
    storage:{enqueuedCount:4},post:{enqueuedCount:2}};
  const view={role:'viewer',route:'/client/api/views/1/dashboard',status:200,exposed:false,
    data:{selected:{events:{maintenanceDigest:{viewerSafe:true}}}}};
  const measured=[{roleWindow:'before',sample},{roleWindow:'response',sample:view},
    {roleWindow:'after',sample:structuredClone(sample)}];
  verifyMaintenanceWindow(measured);
  for(const field of ['exportCount','publishCount']){
    unsafe(verifyMaintenanceWindow,measured,r=>{r[2].sample[field]++;});
    unsafe(verifyMaintenanceWindow,measured,r=>{delete r[0].sample[field];});
  }
  const shape=['schema','tracks'],point=n=>({frameId:n,pts:n*10,sequence:n,shape});
  const asset={url:'/ops/assets/vms/entry.js',sha256:digest('entry')};
  const rtc={metadataFrameFirst:3,metadataSequenceFirst:3,metadataFrameLast:8,metadataSequenceLast:8,
    metadataShape:shape,isolation:{assetWindow:{...asset,first:point(3),received:point(5),last:point(6)}}};
  const read=r=>verifyMetadataWindow(r,asset);
  read(rtc);
  unsafe(read,rtc,r=>{r.isolation.assetWindow.last=point(5);});
  unsafe(read,rtc,r=>{r.isolation.assetWindow.last={...point(5),sequence:6};});
  unsafe(read,rtc,r=>{r.isolation.assetWindow.last.pts=10;});
  unsafe(read,rtc,r=>{r.isolation.assetWindow.last.shape=['unexpected'];});
  unsafe(read,rtc,r=>{r.isolation.assetWindow.sha256=digest('other');});
  const denial=[{route:'/ops/api/events/reviews',role:'viewer',status:403,method:'GET',sha256:digest('403')},
    {viewerDenied:'/ops/api/events/reviews',error:'operator role and ops:read scope required',fields:['error']}];
  protectedReadback('SAFE-095','error',denial);
  assert.throws(()=>protectedReadback('SAFE-039','error',denial));
});

test('SRC-032 역할과 판독이 정상이어도 별도 준비 계약 전체가 필요하다',()=>{
  const id='SRC-032',area='stabilization',source='ops-source-registry-api',gate='v280-evidence-intake-field-readiness';
  const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id===id);
  const api='feature-gates-54-'+source+'.log',log='feature-gates-85-'+gate+'.log';
  const model={schema:'media-server.ops.evidence-intake-field-readiness.v1',readinessCounts:{passed:0,failed:0,blocked:3,notRun:6},
    items:['1','900000','999999'].map(sourceId=>({eventId:'source-proof-'+sourceId,sourceId,
      preconditions:[{type:'source-health-recheck',status:'not-run',operatorFollowUpRequired:true}],
      releaseSafeEvidenceIntake:{credentialMaterialExposed:false,rawEvidenceIncluded:false}}))};
  const reviews={role:'admin',method:'GET',route:'/ops/api/events/reviews',status:200,sha256:digest('reviews'),
    observed:{evidenceIntakeFieldReadiness:model}};
  const bytes=Buffer.from([reviews,{roleWindow:'before'},{roleWindow:'response',sample:{role:'operator',route:'/ops/sources',
    method:'GET',status:200}},{roleWindow:'after'},reviews].map(r=>JSON.stringify(r)).join('\n'));
  const expected=[
    '[pass] 현행 계약·기능 정의·검증 명령 연결',
    '[pass] Ops events API exposes redacted evidence intake and field precondition status',
    '[pass] /ops/events UI renders evidence intake field readiness and redaction markers',
    '[pass] smoke, inventory, manual UI, coverage, and command catalog track S04',
    '[pass] S04 keeps forbidden field PASS, secret exposure, provider/schema/media side effects absent','',
    '[scope] uiFulltest: not-run-by-this-command; longrun30Or120: not-run-by-this-command',
    '== v2.8.0 S04 evidence intake field readiness 통과 =='];
  function run(lines,edit=()=>{}){
    const data=Buffer.from(lines.join('\n')+'\n'),files=new Map([[api,digest(bytes)],[log,digest(data)]]);
    const read=f=>f===api?bytes:data,ref=n=>({file:api,sha256:files.get(api),lines:[n,n]});
    const roleSources=[2,3,4].map(ref),roles=new Map([[id,roleSources]]);
    const gates=[source,gate].map((id,i)=>({id,command:fixtureCommand('verify-'+id),logPath:i?log:api,
      status:'PASS',exitCode:0,actualExitCode:0}));
    const sources=[ref(3),{file:log,sha256:files.get(log),lines:[1,lines.length]},ref(1)];
    edit(sources,gates);
    const checks={normal:{expected:def.expect.normal,sources,observed:JSON.stringify(sources.map(s=>readMeasurement(read,s)))}};
    for(const kind of ['error','boundary'])checks[kind]={expected:def.expect[kind],observed:kind,
      supplements:[{id,kind,area:'actual-ui',observed:kind,observationsSha256:digest(kind)}]};
    compareChecks(read,files,{featureId:id,area,roleSources,checks},{area,roles,raw:JSON.stringify({stages:[{id:'feature-gates',checks:gates}]})},def);
  }
  run(expected);
  for(const i of [0,4,6,7])assert.throws(()=>run(expected.with(i,'[SKIP]')));
  assert.throws(()=>run(expected,s=>s.splice(1,1)),/intake contract coordinates/);
  assert.throws(()=>run(expected,s=>s[2].lines=[5,5]),/intake contract coordinates/);
  assert.throws(()=>run(expected,(_,g)=>g[1].actualExitCode=1),/missing rule gate coordinate/);
});

test('LAB-018 선택 탭의 생성과 실제 반환을 모두 발급하고 부분 영수증을 거부한다',()=>{
  const id='LAB-018',area='stabilization',name='v390-review4-lab-core-api',file='feature-gates-55-'+name+'.log';
  const def=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id===id);
  const gate={id:name,command:fixtureCommand('verify-'+name),logPath:file,status:'PASS',exitCode:0,actualExitCode:0};
  const raw=JSON.stringify({stages:[{id:'feature-gates',checks:[gate]}]});
  const base='/lab/analysis/taps',tapId='analysis-tap-3',tap=base+'/'+tapId,old=base+'/analysis-tap-1';
  const ok=assertion=>({assertion,matched:true});
  const reply=(method,route,status,observed={})=>({method,route,role:'development-off',status,observed,sha256:digest(JSON.stringify(observed))});
  const get=(route,data)=>reply('GET',route,200,data),empty=get(base,{activeTaps:0,taps:[]});
  const retire=key=>[reply('DELETE',key,200,{ok:true,activeTaps:0}),reply('GET',key,404),empty];
  const state={tapId,vaRuleId:'801',profileId:'601',stream:digest(tapId)};
  const item={tapId,refCount:1,profileSelection:{ruleId:'801',priority:20},targetFps:7};
  const detail=[get(base,{activeTaps:1,taps:[item]}),get(tap,{tap:item}),ok('LAB-018 selected rule or detail differs')];
  const sse={...reply('SSE',tap+'/metadata/stream',200,{source:{vaRuleId:'801'}}),stream:state.stream};
  const rows=[...retire(old),ok('LAB-019 tap detach/cleanup readback failed'),reply('POST',base,400),empty,
    ok('LAB-018 failed creation changed state'),get('/lab/analysis/va-rules/801',{vaRule:{id:'801',source:{kind:'file'},analysis:{profileId:'601'}}}),
    ok('LAB-018 selected rule input differs'),reply('POST',base,200,{tapId,activeTaps:1}),ok('LAB-018 no selected tap'),
    get(tap+'/metadata',{tapId,hasResult:true,result:{pts:1}}),ok('LAB-018 selected metadata absent'),
    sse,sse,...detail,...Array.from({length:12},()=>({bundleAsset:'fixture'})),...detail,sse,sse,
    {activeTapAssets:{before:state,after:state,requests:12}},ok('LAB-020 asset request changed active state'),
    ...retire(tap),ok('LAB-019 selected tap was not returned independently')];
  function run(samples,change=()=>{}){
    const data=Buffer.from(samples.map(r=>JSON.stringify(r)).join('\n')),read=()=>data,files=new Map([[file,digest(data)]]);
    const checks=Object.fromEntries(Object.entries(def.expect).map(([kind,expected])=>[kind,{expected}]));
    const result=attachMeasurementReferences({area,featureId:id,checks},def,area,{sealed:{files,read}});
    const c=result.checks.boundary;
    assert.equal(c.sources.length,2);
    change(c.sources);
    c.observed=JSON.stringify(c.sources.map(s=>readMeasurement(read,s)));
    compareChecks(read,files,result,{area,raw},def);
  }
  run(rows);
  run(rows.toSpliced(11,0,get(tap+'/metadata',{tapId,hasResult:false})));
  for(const i of [-5,-4,-3,-2,-1])assert.throws(()=>run(rows.with(i,{status:'SKIP'})),/tap/);
  assert.throws(()=>run(rows.with(-3,reply('GET',old,404))),/missing tap return/);
  assert.throws(()=>run(rows.with(16,get(old,{tap:item}))),/list or detail/);
  for(const result of [null,[],{}])
    assert.throws(()=>run(rows.with(11,get(tap+'/metadata',{tapId,hasResult:true,result}))),/missing selected tap metadata/);
  for(const at of [14,-7]){
    assert.throws(()=>run(rows.with(at,{...sse,observed:{source:{vaRuleId:'802'}}})),/missing selected tap metadata/);
    assert.throws(()=>run(rows.with(at,{...sse,stream:digest('other')})),/missing selected tap metadata/);
    assert.throws(()=>run(rows.toSpliced(at-1,2)),/missing selected tap metadata/);
  }
  assert.throws(()=>run(rows,s=>s.pop()),/wrong operator source/);
  assert.throws(()=>run(rows,s=>s[1]=s[0]),/wrong operator source/);
  const cleanup=(wrong,edit=()=>{})=>{
    const resources=[['va-rules','vaRule','801','LAB-013 vaRule'],['rules','rule','701','LAB-009 rule'],
      ['profiles','profile','601','LAB-005 profile']];
    const records=[...resources.map(([name,key,id])=>reply('POST','/lab/analysis/'+name,201,{[key]:{id}})),
      ...rows,...resources.flatMap(([name,key,id,label])=>{
        const list='/lab/analysis/'+name,deleted=list+'/'+(wrong===key?'999':id);
        return [reply('DELETE',deleted,200,{ok:true}),reply('GET',deleted,404),get(list,{[key+'s']:[]}),
          ok(label+' delete/cleanup readback failed')];
      })];
    edit(records);
    const data=Buffer.from(records.map(r=>JSON.stringify(r)).join('\n')),read=()=>data,files=new Map([[file,digest(data)]]);
    const other=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features.find(d=>d.id==='LAB-019');
    const checks=Object.fromEntries(Object.entries(other.expect).map(([kind,expected])=>[kind,{expected}]));
    const result=attachMeasurementReferences({area,featureId:other.id,checks},other,area,{sealed:{files,read}});
    compareChecks(read,files,result,{area,raw},other);
  };
  cleanup();
  for(const key of ['vaRule','rule','profile'])assert.throws(()=>cleanup(key),/wrong selected cleanup/);
  // 반환한 탭의 거부는 같은 역할·상태·대상이어야 하고 마지막 자원의 삭제 재조회도 필요하다.
  const refused=records=>records.findIndex(r=>r.method==='GET' && r.route===old && r.status===404);
  for(const patch of [{role:'admin'},{status:200},{route:base+'/analysis-tap-2'}])
    assert.throws(()=>cleanup(undefined,records=>{const at=refused(records);records[at]={...records[at],...patch};}),/missing tap return/);
  for(const patch of [{role:'admin'},{status:200}])
    assert.throws(()=>cleanup(undefined,records=>{records[records.length-3]={...records.at(-3),...patch};}),/wrong selected cleanup: profiles/);
  assert.throws(()=>cleanup(undefined,records=>records.splice(-3,1)),/wrong selected cleanup: profiles/);
  assert.throws(()=>cleanup(undefined,records=>records.splice(-4)),/missing or ambiguous tap assertion LAB-005/);
});
