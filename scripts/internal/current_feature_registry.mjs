// 파일 용도: 승인된 현행 기능 집합과 개별 정의·독립 결정·실행 원자료를 각각 대조한다.
import {actionReferences,scopeScreens,providerRoute,verifyProviderStatus,verifyScopeReadback,pendingEventCases,verifyPublicationWindow,verifyUnpublishedMedia,registeredExactCase,ruleControls,requireRuleControl,checkControlObservation,gateWindows,incidentViews,readGateWindow,uiWindows,verifyWindow,verifyDomOwner,verifyEventProjection,verifyRetainedEventFields,verifyMeasuredSelection,verifyViewerProjection} from './feature_observations.mjs';
import {createRequire} from "node:module";
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import fs from 'node:fs';
import {readRunnerSummary,validateRunnerWindow,readMonotonicSample,assertOwnedSession,assertClipSeries,assertStorageSeries,validateCleanupMeasurement,validateIterationLedger,buildMonotonicDurationEvidence,verifyStorageEvidence} from './v390_longrun_evidence_measurement_lib.mjs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {ledgerInputReviewer,publicationOwners,validateProductReviewPolicy} from './feature_semantic_evidence_lib.mjs';
import {fileURLToPath} from 'node:url';

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
export const inventoryFile = 'docs/project-feature-test-inventory.md';
export const definitionsFile = 'test/fixtures/current_feature_registry.json';
export const attestationsFile = 'test/fixtures/current_feature_attestations.json';
export const manifestFile = 'test/fixtures/project_feature_implementation_evidence.json';
const marker = '\n## 현행 기능 등록 승인 범위\n';
const header = '| 기능 ID | 대상 버전 | 등록 종류 | 120분 | 승인 범위 | 비범위 |';
const separator = '| --- | --- | --- | --- | --- | --- |';
const idPattern = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;
const hashPattern = /^[0-9a-f]{64}$/;
const areas = ['stabilization','30min','120min','actual-ui'];
const groups = ['sources','consumers','runners','fixtures','oracles'];
const legacyInventoryHash = '4fcaf8e5e1a3fd5e62fd4c4975229fa225e814b8ae61adfc491c06cb36381c78';
const baseBlobsHash = 'f83ff77d575d3b2f8cd8157ef36202de7a2da132338831820f4bc3e768309538';
const manifestHash = '849b41f73e18ed2cc2f5115f61db919940b9b2c260db2381a89eada1924ddab8';
// 제품 착수 직전의 고정 Git 객체에는 P0-3 이후 별도 승인된 검증 도구 변경도 포함된다.
const productBase = '227fcb0c7372d7012bc831da35d5c72f33d28a67';
const baseIndex = 'test/fixtures/feature_registration_base_blobs.json';
export const digest = value => createHash('sha256').update(value).digest('hex');
const message = v => typeof v === 'string' && v.trim().length > 0;
const unique = values => Array.isArray(values) && values.every(message) && new Set(values).size === values.length;
function keys(value, allowed) {
  assert(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => allowed.includes(key)), 'unexpected record fields');
}
function index(items, name) {
  assert(Array.isArray(items), name+' list missing');
  const out = new Map();
  for (const item of items) {
    assert(idPattern.test(item?.id) && !out.has(item.id), name+' invalid or duplicate ID '+item?.id);
    out.set(item.id,item);
  }
  return out;
}
function safeFile(relative) {
  return message(relative) && /^[\w./-]+$/.test(relative) && relative.split('/').every(p => p && p !== '.' && p !== '..' && p !== '.git');
}
function bytes(root, file) {
  assert(safeFile(file), 'unsafe registered file');
  const absolute = path.resolve(root,file);
  assert(fs.realpathSync(absolute) === absolute && fs.statSync(absolute).isFile(), 'foreign registered file '+file);
  return fs.readFileSync(absolute);
}
const read = (root,file) => JSON.parse(bytes(root,file));
// Git 환경이 가리키는 다른 checkout·index·namespace·object store에서 파일 신원을 읽지 않는다.
function repositoryReader(root) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('GIT_')));
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_REPLACE_OBJECTS:'1',
    GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'});
  const git=(...args)=>execFileSync('git',args,{cwd:root,env,maxBuffer:128*1024*1024});
  assert.equal(fs.realpathSync(git('rev-parse','--show-toplevel').toString().trim()),root,'foreign Git worktree');
  return git;
}
// 각 호출에서만 byte·mode와 Git Tree를 재사용한다. 이후 검사에 작업 트리의 판정을 넘기지 않는다.
function inputSnapshot(root) {
  const sources = new Map(), trees = new Map(), comparisons = new Map(), reports = new Map();
  const git = repositoryReader(root);
  const head=git('rev-parse','HEAD').toString().trim();
  const ancestors=new Set(), hashes=new Map(), parents=new Map();
  const definitions=new Map(), definitionBlobs=new Map(), publications=new Map();
  function ancestor(base,end) {
    const key=base+'/'+end;
    if (ancestors.has(key)) return;
    git('merge-base','--is-ancestor',base,end);
    ancestors.add(key);
  }
  function blobHash(blob) {
    if (!hashes.has(blob)) hashes.set(blob,digest(git('cat-file','blob',blob)));
    return hashes.get(blob);
  }
  function parentOf(commit) {
    if (!parents.has(commit)) parents.set(commit,git('rev-parse',commit+'^1').toString().trim());
    return parents.get(commit);
  }
  function defs(commit) {
    if (!definitions.has(commit)) {
      const blob=trees.get(commit)?.get(definitionsFile)?.blob ??
        git('rev-parse',commit+':'+definitionsFile).toString().trim();
      if (!definitionBlobs.has(blob)) definitionBlobs.set(blob,JSON.parse(git('cat-file','blob',blob)).features);
      definitions.set(commit,definitionBlobs.get(blob));
    }
    return definitions.get(commit);
  }
  function publishedDefinitions(commit) {
    if (!publications.has(commit)) {
      const decisions=JSON.parse(git('show',commit+':'+attestationsFile)).decisions;
      const ids=new Set(decisions.map(row=>row.id));
      publications.set(commit,defs(commit).filter(def=>ids.has(def.id)));
    }
    return publications.get(commit);
  }
  let ledgerFiles;
  function originalLedger() {
    if (!ledgerFiles) {
      // 이 리터럴의 구조는 고정된 착수 커밋의 Git 바이트로 결정된다.
      const original=git('show',productBase+':scripts/internal/feature_semantic_evidence_lib.mjs').toString();
      const match=original.match(/^const currentLedgerRegistration = (\{[\s\S]*?^\});$/m);
      assert(match, 'product base ledger unavailable');
      ledgerFiles=JSON.parse(match[1]).files;
    }
    return ledgerFiles;
  }
  function source(file) {
    if (!sources.has(file)) {
      assert(safeFile(file),'unsafe registered file');
      let cursor = path.resolve(root);
      for (const part of file.split('/')) {
        cursor = path.join(cursor,part);
        const stat = fs.lstatSync(cursor,{throwIfNoEntry:false});
        if (!stat) {
          assert.equal(fs.realpathSync(path.dirname(cursor)),path.dirname(cursor),'foreign registered parent '+file);
          sources.set(file,null);
          return null;
        }
        assert(!stat.isSymbolicLink(),'foreign registered file '+file);
      }
      const stat = fs.statSync(cursor);
      assert(stat.isFile() && fs.realpathSync(cursor)===cursor,'foreign registered file '+file);
      const content = fs.readFileSync(cursor);
      sources.set(file,{hash:digest(content),blob:createHash('sha1').update('blob '+content.length+'\0').update(content).digest('hex'),
        mode:stat.mode & 0o100 ? '100755' : '100644'});
    }
    return sources.get(file);
  }
  function tree(commit) {
    if (!trees.has(commit)) {
      const entries = new Map();
      for (const row of git('ls-tree','-z','-r','-t',commit).toString().split('\0').filter(Boolean)) {
        const tab = row.indexOf('\t');
        const [mode,,blob] = row.slice(0,tab).split(' ');
        entries.set(row.slice(tab+1),{mode,blob});
      }
      trees.set(commit,entries);
    }
    return trees.get(commit);
  }
  // 등록·판정 JSON도 검토에 사용한 바이트와 같은 source 신원에 묶는다.
  function reviewBytes(file) {
    const raw = bytes(root,file);
    assert.equal(source(file)?.hash,digest(raw),'registered input changed: '+file);
    return raw;
  }
  function assertCurrent() {
    const fresh = inputSnapshot(root);
    assert.equal(fresh.head,head,'ledger history changed during validation');
    for (const [file,expected] of sources) {
      assert.deepEqual(fresh.source(file),expected,'registered input changed: '+file);
    }
  }
  return {git,head,ancestor,blobHash,parentOf,defs,publishedDefinitions,priorReviews:new Map(),
    source,tree,comparisons,reports,originalLedger,reviewBytes,assertCurrent};
}
export function splitInventory(text) {
  const parts = text.toString().split(marker);
  assert(parts.length <= 2, 'duplicate current scope appendix');
  if (parts.length === 1) return {historical:parts[0], scopes:[]};
  const lines = parts[1].trim().split('\n');
  assert(lines.shift() === header && lines.shift() === separator, 'invalid current scope table');
  const scopes = lines.map(line => {
    assert(line.startsWith('| `') && line.endsWith(' |'), 'invalid current scope row');
    const cells = line.split('|').slice(1,-1).map(v => v.trim());
    const [raw,version,kind,longrun,scope,excluded] = cells;
    assert(cells.length === 6 && /^`[A-Z0-9-]+`$/.test(raw) && /^v\d+\.\d+\.\d+$/.test(version) &&
      ['new','change'].includes(kind) && ['필수','비대상'].includes(longrun) && message(scope) && message(excluded), 'incomplete current scope');
    return {id:raw.slice(1,-1), version,kind,longrun120:longrun==='필수',scope,excluded};
  });
  index(scopes,'scope');
  return {historical:parts[0],scopes};
}
export function historicalInventoryBytes(text) {
  const {historical} = splitInventory(text);
  return digest(historical) === legacyInventoryHash ? historical : text;
}
function fileIdentity(snapshot, def) {
  const values = {};
  for (const group of groups) {
    assert(unique(def[group]) && def[group].length && def[group].every(safeFile), def.id+' missing '+group);
    if (def.implemented) {
      for (const file of def[group]) {
        const current = snapshot.source(file);
        assert(current,def.id+' current input missing: '+file);
        values[file] = current.hash;
      }
    }
  }
  return values;
}
function exactCases(def, baselineIds) {
  assert(Array.isArray(def.uiCases) && def.areas.includes('actual-ui') === Boolean(def.uiCases.length), def.id+' UI domain differs');
  for (const c of def.uiCases) {
    keys(c,['id','role','route','control','action','oracle','observation']);
    requireRuleControl(c);
    assert(idPattern.test(c.id) && !baselineIds.has(c.id) && [c.role,c.control,c.action,c.oracle].every(message) &&
      c.route?.startsWith('/') && def.oracles.includes(c.oracle), def.id+' UI exact case conflict or incomplete');
    baselineIds.add(c.id);
  }
}
// 공식 주 조작에 붙이는 별도 Playwright 관측이다. 실제 화면 바이트와 역할별 읽기 구간을 함께 검증한다.
export function verifyRuleReview(row, readArtifact) {
  const {normal:n,error:e,boundary:b} = row;
  const control = '[data-testid="ops-rules-page"]';
  assert(row.id==='RULE-102' && row.result==='PASS' && row.role==='operator' && row.route==='/ops/rules' && row.control===control);
  assert.deepEqual(b,{role:'operator',status:200,visible:true,control});
  assert.equal(n.source,'playwright-chromium');
  assert.match(n.browserVersion,/^\d+(\.\d+)+$/);
  assert.deepEqual(n.interactions,['ops-rules-generated-id-displays','v240-s05-rule-scenario-review-loop']);
  assert.deepEqual(n.navigation,['/ops/rules','/ops/users','/ops/rules','/ops/sources']);
  assert.deepEqual(n.generated.map(g=>g.kind),['Profile','EventRule','VaRule']);
  for (const [i,g] of n.generated.entries()) {
    const saved=n.ids[['profile','template','rule'][i]];
    assert.match(saved,/^[1-9]\d*$/);
    assert.match(g.value,/^[1-9]\d*$/);
    assert(g.value!==saved && g.display===g.value && g.type==='hidden' && g.visible===true);
  }
  for (const [review,type] of [[n.ready,'line-crossing'],[n.scenario,'loitering']]) {
    assert.match(review.summary,/EventRecord coverage/);
    assert.equal(review.event,'저장 후 EventRecord eventType 후보는 '+type+'입니다.');
    assert.equal(review.conflicts,'0개');
    assert.match(review.conflict,/충돌이 없습니다/);
    assert.equal(review.missingCount,'0개');
    assert.equal(review.href,'/ops/events#eventType='+type+'&from=ops-rules-review');
    assert(review.coverage.includes(review.href) && review.coverage.includes('verify-va-event-coverage-report'));
  }
  assert.match(n.ready.missing,/PublishedView.*참조가 준비됐습니다/);
  assert.match(n.ready.preset,/preset.*line 2점/);
  assert.match(n.scenario.missing,/참조 누락이 없습니다/);
  assert.match(n.scenario.preset,/문 앞 정체 preset.*15000ms.*0\.05.*경로점 3/);
  for (const [k,v] of Object.entries({presetId:'doorway',dwell:'15000',radius:'0.05',points:'3',cooldown:'8000'})) {
    assert.equal(n.scenario[k],v);
  }
  assert.equal(e.invalid.conflicts,'1개');
  assert.equal(e.invalid.missingCount,'1개');
  assert.match(e.invalid.conflict,/이벤트 템플릿 .*찾을 수 없습니다/);
  assert.match(e.invalid.missing,/이벤트 템플릿 .*reference 없음/);
  assert.match(e.invalid.saveError,/이벤트 템플릿을 선택하세요/);
  assert.match(e.before,hashPattern);
  assert.equal(e.after,e.before);
  assert.deepEqual(e.denied,[{role:'operator',path:'/ops/users',status:403,exposed:false},
    {role:'viewer',path:'/ops/rules',status:403,exposed:false}]);
  const names=['profile','event','va','invalid','ready','scenario','events','admin','users','return','sources'];
  assert.deepEqual(n.screens.map(s=>s.file),names.map(name=>'rule-review-'+name+'.png'));
  const required=[...e.denied,{role:'operator',path:'/ops/api/rules/catalog',status:200}];
  for (const [i,s] of n.screens.entries()) {
    assert.equal(s.role,i<7?'operator':'admin');
    assert.equal(s.route,i<6?'/ops/rules':i===6?'/ops/events':n.navigation[i-7]);
    assert(s.visible===true && s.width===1600 && s.height===900 && Number.isInteger(s.overflow) && s.overflow>=0 && s.overflow<=1);
    const bytes=readArtifact(s.file);
    assert(Buffer.isBuffer(bytes) && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a');
    assert(bytes.toString('ascii',12,16)==='IHDR' && bytes.includes(Buffer.from('IDAT')) &&
      bytes.subarray(-12).toString('hex')==='0000000049454e44ae426082');
    assert(bytes.readUInt32BE(16)===s.width && bytes.readUInt32BE(20)===s.height);
    assert.equal(digest(bytes),s.sha256);
    required.push({role:s.role,path:s.route,status:200});
  }
  assert(new Set(n.screens.slice(0,7).map(s=>s.sha256)).size===7);
  for (const r of e.requests) {
    assert(['admin','operator','viewer'].includes(r.role) && message(r.method) && r.path.startsWith('/'));
    assert.equal(new URL(r.path,'http://localhost').pathname,r.path);
    assert(/^[A-Z]+$/.test(r.method));
    assert(!(/^\/lab\/analysis\//.test(r.path) && !['GET','HEAD','OPTIONS'].includes(r.method)));
  }
  for (const r of e.responses) {
    assert(e.requests.some(q=>q.role===r.role && q.method===r.method && q.path===r.path));
    assert.match(r.sha256,hashPattern);
    assert.deepEqual(r.excluded,['literalPassword','plaintextCredential','unredactedTokenHash','genericPassSubstitution']);
  }
  for (const r of required) {
    const sameRoute=q=>q.role===r.role && q.method==='GET' && q.path===r.path;
    const responses=e.responses.filter(sameRoute);
    assert(responses.length && responses.length===e.requests.filter(sameRoute).length &&
      responses.every(q=>q.status===r.status),'검토 응답 불일치 '+r.role+' '+r.path);
  }
  assert.deepEqual(e.requests.filter(r=>r.role==='admin' && n.navigation.includes(r.path)).map(r=>r.path),n.navigation);
}

// 역할과 조작이 지정된 UI 조건은 동일 ID의 직접 관측을 한 번만 판정한다.
// API 거부·미디어·세대·부하 조건과 별도 집중 동작은 이 분기에 들어오지 않는다.
export function uiOwnedConditions(def) {
  if(!def?.areas.includes('actual-ui') || !def.areas.some(a=>a!=='actual-ui') ||
     !def.uiCases.some(c=>c.id===def.id))return [];
  const kinds=[];
  if(/^(진입 화면의 독립 판독|전송 금지: (POST|PUT)|응답에서 제외:)/.test(def.expect.error))kinds.push('error');
  if(/(화면에서 |화면 판독 |주 조작 )/.test(def.expect.boundary))kinds.push('boundary');
  return kinds;
}

// 이미 같은 자식 명령을 실행하는 게이트의 봉인 로그에서 종료와 실제 출력을 함께 읽는다.
const ownedGates=new Set(['verify-ops-source-registry-api','verify-v390-review4-lab-core-api']);
const insideGate=new Map([
  ['verify-v320-source-reliability-runtime-sample','verify-v390-review4-lab-core-api'],
  ['verify-v360-field-evidence-simulation-adapter','verify-ops-source-registry-api'],
  ['verify-vlm-runtime-opt-in-contract','verify-v230-vlm-opt-in-operational-evidence'],
  ['verify-vlm-privacy-transfer-guard','verify-v230-vlm-opt-in-operational-evidence'],
]);
// 등록된 정적 계약 중 server.sh가 인자 없이 직접 실행하는 항목만 계획한다.
// 담당 UI의 실제 조작은 별도 원본으로 대조한다.
const staticRunners=new Map([
  'verify-client-saved-views-layout-presets','verify-ops-event-action-incident-workflow',
  'verify-ui-fulltest-evidence-policy-v4-contract','verify-v250-client-safe-incident-digest',
  'verify-v250-explainable-incident-brief','verify-v250-ops-events-semantic-search-ui',
  'verify-v250-similar-incident-lookup','verify-v260-rule-suggestion-review',
  'verify-v260-scenario-cross-zone-reentry','verify-v270-incident-decision-scorecard',
  'verify-v270-incident-triage-board','verify-v270-operational-action-pack',
  'verify-v270-operator-outcome-memory','verify-v270-rule-what-if-preview',
  'verify-v280-client-safe-followup-digest','verify-v300-ops-events-ui',
  'verify-v310-replay-timeline-ui','verify-v310-scoped-integrator-search-api',
  'verify-v320-resolution-state-contract','verify-v340-ops-continuity-drill-workspace-ui',
  'verify-v350-client-impact-forecast','verify-v350-client-safe-operations-notice',
  'verify-v360-ops-simulation-workspace-ui','verify-v360-simulation-run-ledger-comparison',
  'verify-v370-export-handoff-bundle','verify-v370-field-evidence-attachment',
  'verify-v370-site-operations-workspace-ui','verify-v380-client-safe-action-notice-preview',
  'verify-v380-field-connector-evidence-package','verify-vlm-event-explanation-hints',
  'verify-vlm-install-connection-dry-run','verify-vlm-observation-sidecar',
  'verify-vlm-profile-storage',
].map(name=>['scripts/internal/'+name.replaceAll('-','_')+'.mjs',name]));
function staticCommands(def){
  return def.areas?.includes('stabilization')?(def.runners??[]).map(path=>staticRunners.get(path)).filter(Boolean):[];
}
// 실제 조작이 있는 계약은 안정화의 별도 원본과 현재 기능의 화면 참조를 함께 요구한다.
const clientRoleUi=new Set('SAFE-015 SAFE-019 SAFE-020 SAFE-031 SAFE-033 SRC-029'.split(' '));
const clientRoles=new Set([...clientRoleUi,...'CLIENT-012 CLIENT-013 CLIENT-014 CLIENT-015 CLIENT-016 CLIENT-017'.split(' ')]);
const clientSummaryUi=new Set('CLIENT-023 CLIENT-024 CLIENT-025 CLIENT-027 CLIENT-028 CLIENT-029 CLIENT-031 CLIENT-032 CLIENT-040 SAFE-049 SAFE-069 UI-016 UI-017 UI-068 UI-077 UI-083 UI-084 UI-103'.split(' '));
const clientSummaries=new Set([...clientSummaryUi,'OPS-098','SAFE-096','SAFE-190']);
const operatorScreens=new Set(['SRC-065','SAFE-140','UI-010',...clientSummaryUi,'SRC-029','UI-018','UI-079','UI-108','UI-109','UI-112','EVT-061','SRC-036','SRC-037']);
const recoveryScreens=new Set(['SRC-036','SRC-037']);
// 계정과 채널의 저장 단언은 같은 후보의 실제 화면을 보조로 사용한다.
const scopedSources=new Set('AUTH-012 AUTH-013 AUTH-018 AUTH-019 SRC-023 SRC-001 SRC-006 SRC-009 SRC-016 SRC-017 SRC-018'.split(' '));
function needsUiNormal(def){
  return Boolean(def.uiCases?.length && (operationGroups.has(def.id) || assertionOwners.has(def.id))) ||
    scopedSources.has(def.id) || ['vlm','rules'].includes(scopeScreens.get(def.id)) || operatorScreens.has(def.id) || def.normalByArea?.['actual-ui'] || inactiveRuleFeatures.includes(def.id) || staticCommands(def).length>0 ||
    pairedScreens.has(def.id) || accountScreens.has(def.id);
}
// 화면이 없는 계약도 별도 실행에서 확인해야 하는 동작을 정적 판정으로 대체하지 않는다.
const supportingScreen=new Map([['LAB-072','UI-048'],['SAFE-202','AUTH-033'],['OPS-169','AUTH-033']]);
const supportingApi=new Map([['EVT-034',['ops-source-registry-api','v390-review4-lab-core-api']],
  ['EVT-063',['ops-source-registry-api']],['LAB-051',['v390-review4-lab-core-api']]]);

// 주 명령은 한 번만 계획하고, 결과는 해당 기능별로 서로 다른 실제 좌표에서 읽는다.
export function stabilizationCommands(definitions) {
  return [...new Set(definitions.flatMap(def=>[...(def.stabilizationCommands??[]),...staticCommands(def)])
    .map(name=>insideGate.get(name)??name))].filter(name=>!ownedGates.has(name)).sort();
}

export function expectationsForArea(def, area) {
  assert(def.areas.includes(area),def.id+' unregistered execution area');
  if (!def.normalByArea || !Object.hasOwn(def.normalByArea,area)) return def.expect;
  return {...def.expect,normal:def.normalByArea[area]};
}
function validateDefinition(snapshot, def, scope, baselineIds, predecessorPaths) {
  keys(def,['id','version','owner','implemented','sources','consumers','runners','fixtures','oracles','action','expect','normalByArea','stabilizationCommands','areas','levels','impacts','changedPaths','uiCases','replacements']);
  assert(def.version===scope.version && message(def.owner) && typeof def.implemented==='boolean' && message(def.action), def.id+' incomplete definition');
  keys(def.expect,['normal','error','boundary']);
  assert(['normal','error','boundary'].every(k=>message(def.expect[k])) && new Set(Object.values(def.expect)).size===3, def.id+' independent expected outcomes missing');
  assert(unique(def.areas) && def.areas.length && def.areas.every(a=>areas.includes(a)) && unique(def.levels) && def.levels.includes('L0') &&
    def.levels.every(l=>['L0','L1','L2','L3'].includes(l)) && (!def.areas.length || def.levels.includes('L3')), def.id+' validation levels or domains differ');
  if (Object.hasOwn(def,'normalByArea')) {
    keys(def.normalByArea,['actual-ui','stabilization','30min','120min']);
    assert(Object.keys(def.normalByArea).length && Object.entries(def.normalByArea).every(([area,text])=>
      def.areas.includes(area) && message(text) && !Object.values(def.expect).includes(text) &&
      (area==='actual-ui'||(area==='stabilization' ? def.areas.some(a=>a!=='stabilization') :
        (def.areas.includes('stabilization') || def.uiCases.some(c=>c.id===def.id)) && text.includes(parseInt(area)+'분')))) &&
      unique(Object.values(def.normalByArea)),def.id+' invalid area responsibility');
    const normal=def.normalByArea['actual-ui'];
    if(normal!==undefined)
    assert(def.areas.includes('actual-ui') && (def.areas.some(area=>area==='30min' || area==='120min') ||
      (def.areas.includes('stabilization') && def.uiCases.some(c=>c.id===def.id))) &&
      message(normal) && !Object.values(def.expect).includes(normal),def.id+' invalid bounded UI expectation');
  }
  if (def.stabilizationCommands!==undefined) {
    assert(def.areas.includes('stabilization') && unique(def.stabilizationCommands) && def.stabilizationCommands.length &&
      def.stabilizationCommands.every(c=>/^verify-[a-z0-9-]+$/.test(c) &&
        (Object.values(def.expect).some(text=>text.includes(c)) || def.runners.includes('scripts/internal/'+c.replaceAll('-','_')+'.sh') ||
         def.runners.includes('scripts/internal/'+c.replaceAll('-','_')+'.mjs'))),def.id+' invalid stabilization command');
  }
  assert(unique(def.impacts) && def.impacts.every(i=>['media','resource','lifetime','ui','contract','documentation'].includes(i)), def.id+' invalid impact');
  assert(def.areas.includes('120min')===scope.longrun120 && (scope.longrun120 || !def.impacts.some(i=>['media','resource','lifetime'].includes(i))), def.id+' required duration omitted');
  const active = new Set(groups.flatMap(group=>def[group]));
  const replacements = def.replacements === undefined ? [] : def.replacements;
  assert(Array.isArray(replacements) && unique(replacements.map(r=>r?.from)),def.id+' invalid replacements');
  for (const replacement of replacements) {
    keys(replacement,['from','to']);
    assert((predecessorPaths.has(replacement.from) || Object.hasOwn(snapshot.originalLedger(),replacement.from)) && !active.has(replacement.from) && active.has(replacement.to) &&
      def.changedPaths.includes(replacement.from) && def.changedPaths.includes(replacement.to) &&
      snapshot.source(replacement.from)===null && snapshot.source(replacement.to),def.id+' invalid predecessor replacement');
  }
  assert(unique(def.changedPaths) && def.changedPaths.every(p=>active.has(p) || replacements.some(r=>r.from===p)) &&
    (scope.kind!=='change' || def.changedPaths.length),def.id+' changed dependencies missing');
  exactCases(def,baselineIds);
  const files=fileIdentity(snapshot,def);
  for (const replaced of replacements) files[replaced.from]=null;
  return files;
}
function historicalPaths(item) {
  const proof = item.semanticEvidence.review4Proof;
  return new Set([proof.verifier.file,...Object.values(proof.roles).map(r=>r.file),...(proof.trustBindings.dispatch.connectedFiles || []),
    item.sourceEvidence?.file,item.uiEvidence?.file,item.verifierEvidence?.file].filter(Boolean));
}
// Git 원시 diff는 경로·모드·전후 blob을 포함한다. 원본 코드 검토는 같은 두 커밋에서 수행한다.
function verifyReviewTarget(snapshot, target, scope, definition, files) {
  const oid = /^[0-9a-f]{40}$/;
  assert(oid.test(target.base) && oid.test(target.candidate) && target.base !== target.candidate, 'invalid review commits');
  const {git,comparisons} = snapshot;
  const pair = target.base+'/'+target.candidate;
  if (!comparisons.has(pair)) {
    snapshot.ancestor(target.base,target.candidate);
    snapshot.ancestor(target.candidate,snapshot.head);
    const delta = git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff','--ignore-submodules=none','-z',
      target.base,target.candidate,'--');
    assert(delta.length,'review diff is empty');
    comparisons.set(pair,{tree:git('rev-parse',target.candidate+'^{tree}').toString().trim(),diff:digest(delta),
      scopes:index(splitInventory(git('show',target.candidate+':'+inventoryFile)).scopes,'candidate scope'),
      definitions:index(snapshot.defs(target.candidate),'candidate definition')});
  }
  const compared = comparisons.get(pair);
  assert.equal(compared.tree,target.tree,'review tree differs');
  assert.equal(compared.diff,target.diffSha256,'review diff differs');
  assert.deepEqual(compared.scopes.get(scope.id),scope,'candidate scope differs');
  assert.deepEqual(compared.definitions.get(scope.id),definition,'candidate definition differs');
  const candidate = snapshot.tree(target.candidate);
  for (const [file,hash] of Object.entries(files)) {
    const current = snapshot.source(file), entry = candidate.get(file);
    if (hash===null) {
      assert(!entry && current===null,'candidate retained replaced input: '+file);
      continue;
    }
    assert(current && current.hash===hash && entry?.blob===current.blob,'candidate input differs: '+file);
    assert.equal(entry.mode,current.mode,'reviewed file mode differs');
  }
}

// 별도 맥락에서 반환한 원문과 호출자가 관측한 전달 정보를 대조한다. 출처 진위는 운영자가 확인한다.
function contextId(value) {
  return message(value) && value===value.trim() && !/\p{Cc}/u.test(value);
}
// 게시 전에는 부모·Tree·raw diff를 동결한다. 게시 뒤에는 단일 부모와 후보를 추가 대조한다.
// 기존 수신 행을 유지하므로 과거 전이 조회도 같은 원본을 읽는다.
const compactSchema='media-server.independent-feature-review.v3';
function receiptRows(raw,candidate,original) {
  const report=JSON.parse(raw);
  assert.equal(report.schema,compactSchema);
  for(const {link} of report.transitions??[]){
    assert(message(link.reason),'missing transition reason');
    assert(Object.hasOwn(link,'reasonCommit')===Object.hasOwn(link,'reasonReview') &&
      (!Object.hasOwn(link,'reasonCommit') || (/^[a-f0-9]{40}$/.test(link.sourceCommit) &&
        /^[a-f0-9]{40}$/.test(link.reasonCommit) && hashPattern.test(link.reasonReview))),
      'incomplete transition reason reference');
  }
  if(original!==undefined){
    // 독립 검토자가 당시 누락한 근거만 추가할 수 있다. 이미 있던 근거와 모든 판정·대상은 불변이다.
    const before=JSON.parse(original);
    assert(contextId(report.delivery) && report.delivery!==before.delivery,'same review delivery');
    before.delivery=report.delivery;
    let added=0;
    for(const [i,{link}] of before.transitions.entries()){
      if(Object.hasOwn(link,'reason'))continue;
      const reason=report.transitions[i]?.link?.reason;
      assert(message(reason),'missing transition reason');
      link.reason=reason;
      added++;
    }
    assert(added>0,'no missing transition reason');
    assert.deepEqual(report,before,'only a new delivery and missing reasons may differ');
  }
  const {reviewer,implementationContext,reviewContext,delivery,target}=report;
  return [...index(report.features,'review result').keys()].map(id=>({
    id,review:digest(raw),reviewer,implementationContext,reviewContext,delivery,target:{...target,candidate},
  }));
}

// 원문을 쓰기 전 실제 게시 후보 위에 승인행만 합성한다. 동결 소유자와
// 구간 판독은 최종 원장과 공유하고, 입력이 달라지면 이 호출의 비교를 폐기한다.
export function reviewReceipts(raw,candidate,original,root=projectRoot) {
  const rows=receiptRows(raw,candidate,original);
  root=fs.realpathSync(root);
  const live=inputSnapshot(root);
  let at=live.head, priorPin;
  if(original!==undefined){
    priorPin=digest(original);
    const path='test/fixtures/feature-reviews/'+priorPin+'.json';
    const posts=live.git('rev-list','--first-parent',live.head,'--',path).toString().trim().split('\n');
    assert(posts.length===1 && posts[0] && live.tree(posts[0]).get(path)?.mode==='100644' &&
      live.blobHash(live.tree(posts[0]).get(path).blob)===priorPin,'unpublished reason original');
    at=posts[0];
  }else assert.equal(candidate,at,'review delivery outside current candidate');
  const snapshot=publishedSnapshot(live,at);
  const history=ledgerHistory(root), ledger=snapshot.originalLedger();
  const {git,tree,defs,reviewBytes}=snapshot, next=defs(candidate), base=snapshot.parentOf(candidate);
  const affected=new Set(rows.map(r=>r.id));
  const paths=def=>[...def.changedPaths,...groups.flatMap(g=>def[g])];
  const changed=new Set(git('diff','--name-only','--no-renames',base,candidate,'--').toString().trim().split('\n'));
  const before=index(defs(base),'prior consumer'),after=index(next,'current consumer');
  for(const id of new Set([...before.keys(),...after.keys()])){
    const prior=before.has(id)?paths(before.get(id)):[], current=after.has(id)?paths(after.get(id)):[];
    if(affected.has(id) || !isDeepStrictEqual(prior,current))for(const file of [...prior,...current])changed.add(file);
  }
  const files=[...changed].filter(file=>{
    if(file===inventoryFile || !Object.hasOwn(ledger,file))return false;
    const entry=tree(candidate).get(file);
    return !entry || !history.unchanged(file,snapshot.blobHash(entry.blob),entry.mode);
  });
  const trust=JSON.parse(reviewBytes(attestationsFile));
  const active=index(trust.decisions,'published decision');
  for(const row of rows){
    assert(after.has(row.id),'unknown review consumer: '+row.id);
    if(priorPin){
      const published=active.get(row.id);
      assert(published?.review===priorPin && isDeepStrictEqual(published.target,row.target),
        'unpublished original consumer: '+row.id);
    }
    active.set(row.id,row);
  }
  const draft=Buffer.from(JSON.stringify({...trust,decisions:[...active.values()]}));
  const name='test/fixtures/feature-reviews/'+digest(raw)+'.json';
  snapshot.reviewBytes=file=>file===attestationsFile?draft:file===name?Buffer.from(raw):reviewBytes(file);
  snapshot.proposal=true;
  registered(root,snapshot);
  const check=files.length && legacyReviewer(root,publicationOwners(root),snapshot);
  const incomplete=files.filter(file=>{
    const entry=tree(candidate).get(file), value=snapshot.source(file);
    if(!entry)return value!==null || !check(file,null);
    return value?.blob!==entry.blob || value.mode!==entry.mode || !check(file,value.hash);
  });
  assert(!incomplete.length,'incomplete consumer transition before publication: '+incomplete.join(', '));
  history.assertHead();
  snapshot.assertCurrent();
  return rows;
}

function expandDecision(report,item,def,files) {
  assert(message(report.common) && item,'missing common judgment or feature');
  assert(['product','verification','evidence','record'].includes(item.impact),'missing feature impact');
  assert(item.additionalObservation===null || message(item.additionalObservation),'missing observation disposition');
  assert(item.decision!=='approved' || item.additionalObservation===null,'pending observation');
  // 정의 지문에 고유 기대값을 포함한다. 연결 집합은 실제 정의에서 복원하고 지문표와 대조한다.
  const selected=Object.fromEntries(Object.keys(files).map(file=>{
    assert(Object.hasOwn(report.files,file),'missing common input: '+file);
    return [file,report.files[file]];
  }));
  const sharedInputs={};
  keys(item.transitions ?? {},Object.keys(files));
  for (const [file,id] of Object.entries(item.transitions ?? {})) {
    assert(Number.isSafeInteger(id) && report.transitions?.[id]?.file===file,'invalid transition reference');
    sharedInputs[file]=report.transitions[id].link;
  }
  for (const key of ['expected','files','sharedInputs']) assert(!Object.hasOwn(item,key),'ambiguous compact review');
  return {...item,expected:def.expect,files:selected,sharedInputs};
}

function productReview(root, snapshot, def, scope, receipt, files) {
  if (!receipt) return {decision:'pending', evidence:{}};
  keys(receipt,['id','review','reviewer','implementationContext','reviewContext','delivery','target']);
  assert(hashPattern.test(receipt.review) && def.implemented,'review requires an implemented target');
  if (!snapshot.reports.has(receipt.review)) {
    const path = 'test/fixtures/feature-reviews/'+receipt.review+'.json';
    const raw = snapshot.reviewBytes ? snapshot.reviewBytes(path) : bytes(root,path);
    assert.equal(digest(raw),receipt.review,'review response digest differs');
    const report = JSON.parse(raw);
    snapshot.reports.set(receipt.review,{report,items:index(report.features,'review result')});
  }
  const {report,items} = snapshot.reports.get(receipt.review);
  const compact=report.schema===compactSchema;
  assert((compact || report.schema==='media-server.independent-feature-review.v2') && report.origin==='separate-read-only-context' &&
    contextId(def.owner) && contextId(receipt.reviewer) && receipt.reviewer!==def.owner &&
    [receipt.implementationContext,receipt.reviewContext,receipt.delivery].every(contextId) &&
    receipt.implementationContext!==receipt.reviewContext, 'independent review context missing');
  for (const key of ['reviewer','implementationContext','reviewContext','delivery'])
    assert.equal(report[key],receipt[key],'review delivery provenance differs');
  const {candidate,...frozen}=receipt.target;
  assert.deepEqual(report.target,compact ? frozen : receipt.target,'review dispatch target differs');
  const item=compact ? expandDecision(report,items.get(def.id),def,files) : items.get(def.id);
  assert(item && ['approved','rejected','held'].includes(item.decision) && message(item.rationale) &&
    item.implementer===def.owner && item.definitionSha256===digest(JSON.stringify({scope,definition:def})), 'feature decision or definition differs');
  assert.deepEqual(item.files,files,'reviewed inputs changed');
  verifyReviewTarget(snapshot,receipt.target,scope,def,files);
  if (compact) {
    const comparison=snapshot.comparisons.get(receipt.target.base+'/'+candidate);
    comparison.parents ??= snapshot.git('show','-s','--format=%P',candidate).toString().trim();
    assert.equal(comparison.parents,receipt.target.base,'review requires the frozen single parent');
  }
  assert.deepEqual(item.expected,def.expect,'review expectations differ');
  for (const kind of ['normal','error','boundary']) assert(message(item.observations?.[kind]),'missing review observation');
  assert(Array.isArray(item.findings) && item.findings.every(f=>message(f.issue) && message(f.disposition) &&
    ['resolved','open'].includes(f.status) && (item.decision!=='approved' || f.status==='resolved')), 'unresolved review finding');
  keys(item.evidence,def.areas);
  for (const pin of Object.values(item.evidence)) assert(hashPattern.test(pin),'invalid evidence pin');
  const inherited=compact ? item.inherited ?? {} : {};
  keys(inherited,Object.keys(item.evidence));
  // 소스 소유권과 공유 전이는 실제 동결 시점에 이미 게시된 원문에서만 복구한다.
  if (Object.hasOwn(report,'sourcePublication')) {
    const publication=report.sourcePublication;
    assert(compact && /^[0-9a-f]{40}$/.test(publication) && report.executionCandidate===candidate &&
      report.reviewedSourceTree===receipt.target.tree && item.decision==='approved' &&
      !Object.keys(inherited).length && !Object.keys(item.sharedInputs).length, 'invalid separate execution target');
    snapshot.ancestor(publication,candidate);
    const sourceAt=revision=>index(JSON.parse(snapshot.git('show',revision+':'+attestationsFile)).decisions,'source decision').get(def.id);
    const published=sourceAt(publication);
    assert(published && hashPattern.test(item.priorSourceReviewSha256) && published.review===item.priorSourceReviewSha256 &&
      published.review!==receipt.review,'source decision was not published at freeze');
    const sourceReport=JSON.parse(snapshot.git('show',publication+':test/fixtures/feature-reviews/'+published.review+'.json'));
    assert(sourceReport.schema===compactSchema && !Object.hasOwn(sourceReport,'sourcePublication') &&
      !Object.keys(sourceReport.features.find(row=>row.id===def.id)?.evidence??{}).length,'original source decision required');
    const prior=priorInputReviews(root,snapshot,publication,[def]).get(def.id);
    assert(prior.reviewed,'source decision was held');
    assert.deepEqual(snapshot.defs(publication).find(d=>d.id===def.id),def);
    assert.deepEqual(prior.scope,scope);
    assert.deepEqual(prior.files,files);
    const source=published.target.candidate;
    snapshot.ancestor(source,publication);
    // 구간 끝 지문만 같아도 삭제·복원, 실행 모드 변경이나 승인 철회는 허용하지 않는다.
    const revisions=snapshot.git('rev-list','--reverse','--ancestry-path',source+'..'+candidate)
      .toString().trim().split('\n').filter(Boolean);
    let previous=source;
    let firstPublication;
    for (const revision of [source,...revisions]) {
      if (revision!==source) {
        assert.equal(snapshot.git('show','-s','--format=%P',revision).toString().trim(),previous,'unreviewed source ancestry');
        const entries=snapshot.tree(revision), before=snapshot.tree(previous);
        const paths=snapshot.git('diff','--name-only','--no-renames','-z',previous,revision,'--').toString().split('\0').filter(Boolean);
        for (const file of paths) {
          const entry=entries.get(file);
          if (file===attestationsFile && before.get(file)?.mode==='100644' && entry?.mode==='100644') continue;
          const name=/^test\/fixtures\/feature-reviews\/([a-f0-9]{64})\.json$/.exec(file);
          assert(name && !before.has(file) && entry?.mode==='100644' && snapshot.blobHash(entry.blob)===name[1],
            'intervening input change outside review publication: '+file);
        }
      }
      const attestation=sourceAt(revision);
      if (attestation?.review===published.review) firstPublication ??= revision;
      if (firstPublication) assert.deepEqual(attestation,published,'source decision superseded before execution');
      previous=revision;
    }
    assert.equal(firstPublication,publication,'original source publication required');
    const bindings=item.executionInputs;
    assert.deepEqual(Object.keys(item.evidence),['actual-ui'],'separate execution requires focused UI evidence');
    assert.deepEqual(Object.keys(bindings),['actual-ui']);
    for (const key of ['approval','reservation','plan','host','map']) {
      const ref=bindings['actual-ui'][key];
      assert(safeFile(ref?.file) && hashPattern.test(ref.sha256),'missing original reservation');
    }
    return {decision:item.decision,evidence:item.evidence,target:prior.reviewTarget,sharedInputs:prior.sharedInputs,
      executionTarget:receipt.target,executionInputs:bindings,inherited:{}};
  }
  return {decision:item.decision,evidence:item.evidence,target:receipt.target,sharedInputs:item.sharedInputs,inherited,campaign:compact?item.campaign:undefined};
}
// 버전 이력에서 이미 승인한 행은 세 파일을 같이 삭제하거나 다른 범위로 덮어써도 사라지지 않는다.
// 모든 과거 행과 비교하되, 판정 없이 한 커밋에 잘못 적은 설명을 정확히
// 복원할 수 있게 한다. 임시 설명 자체와 그 후보의 판정은 승계할 수 없다.
function restoredDescription(root,snapshot,commit,prior,current,working,decisions) {
  const {git}=snapshot;
  if (!current || !isDeepStrictEqual({...prior,scope:current.scope},current)) return false;
  const lines=(...args)=>git(...args).toString().trim().split('\n').filter(Boolean);
  const parents=lines('show','-s','--format=%P',commit)[0]?.split(' ') ?? [];
  if (parents.length!==1) return false;
  const [parent]=parents;
  const at=(ref,file)=>git('show',ref+':'+file);
  const original=at(parent,inventoryFile);
  const anchor=splitInventory(original).scopes.find(row=>row.id===prior.id);
  if (!isDeepStrictEqual(anchor,current)) return false;
  const field='| '+current.scope+' |';
  const before=original.toString().split('\n');
  const row=before.findIndex(line=>line.startsWith('| `'+prior.id+'` |') && line.includes(field));
  if (row<0) return false;
  before[row]=before[row].replace(field,()=> '| '+prior.scope+' |');
  if (!at(commit,inventoryFile).equals(Buffer.from(before.join('\n')))) return false;

  // 부모의 실제 승인 원문과 그 판단 대상에서 동일한 범위를 확인한다.
  const records=ref=>JSON.parse(at(ref,attestationsFile)).decisions.filter(d=>d.id===prior.id);
  const approvals=records(parent);
  if (approvals.length!==1 || records(commit).length) return false;
  const definition=index(JSON.parse(at(parent,definitionsFile)).features,'prior definition').get(prior.id);
  if (!definition || !priorInputReviews(root,snapshot,parent,[definition]).get(prior.id)?.reviewed) return false;
  git('merge-base','--is-ancestor',approvals[0].target.candidate,parent);

  // 경로 필터로 부모가 생략되지 않도록 전체 DAG에서 바로 다음 커밋을 확인한다.
  const range=commit+'..HEAD';
  const children=lines('rev-list','--parents','--ancestry-path',range)
    .map(line=>line.split(' ')).filter(([, ...ids])=>ids.includes(commit));
  if (children.length===0) {
    if (lines('rev-parse','HEAD')[0]!==commit || !original.equals(working)) return false;
  } else if (children.some(([id])=>!original.equals(at(id,inventoryFile)))) return false;

  // 복원 뒤 별도 게시했다가 철회한 판정도 원래 대상에 남는다.
  const targets=d=>d.id===prior.id && d.target?.candidate===commit;
  if (decisions.some(targets)) return false;
  return !lines('log','--full-history','-m','--format=%H','-G'+commit,range,'--',attestationsFile)
    .some(ref=>records(ref).some(targets));
}
function requirePriorScopes(root,snapshot,scopeMap,working,decisions) {
  const {git}=snapshot;
  git('merge-base','--is-ancestor',productBase,'HEAD');
  const revisions=git('rev-list','--full-history','--ancestry-path',productBase+'..HEAD','--',inventoryFile)
    .toString().trim().split('\n').filter(Boolean);
  for (const commit of revisions) {
    const prior=splitInventory(git('show',commit+':'+inventoryFile));
    assert(digest(prior.historical)===legacyInventoryHash,'historical inventory prefix changed at '+commit);
    for (const scope of prior.scopes) {
      const current=scopeMap.get(scope.id);
      assert(isDeepStrictEqual(current,scope) || restoredDescription(root,snapshot,commit,scope,current,working,decisions),
        'previously approved scope removed or redefined: '+scope.id);
    }
  }
}
// 제품 착수 Tree에 있는 역사 결정·승인 원본의 소스 파일 집합이다. 운영 runner는 별도로 이관한다.
export function historicalApprovalFiles(paths) {
  const decisions = new Set([
    'ci296_current_source_review_v1', 'ops174_current_source_review_v1', 'ops179_current_verifier_review_v1',
    'v450_events_access_review', 'v450_search_scope_display_review', 'v460_validation_scope_review',
    'v460_lifecycle_source_review', 'v460_feature_registry_source_review', 'v460_ci_source_review',
    'v460_product_review_policy_decision',
  ]);
  return Array.from(paths).filter(file => {
    if (!file.startsWith('test/fixtures/') || !file.endsWith('.json')) return false;
    const name = file.slice('test/fixtures/'.length, -'.json'.length);
    return name.startsWith('v390_review4_') || name.startsWith('v450_review4_') || decisions.has(name);
  });
}
// 동기 판정 한 번에만 공유한다. 최종 재대조 전에는 판정을 외부에 게시하지 않는다.
const activeSnapshots=new Map();
function snapshotFor(root) {
  return activeSnapshots.get(fs.realpathSync(root)) ?? inputSnapshot(root);
}
export function withRegistrySnapshot(root, callback) {
  root=fs.realpathSync(root);
  const outer=activeSnapshots.get(root);
  const snapshot=outer ?? inputSnapshot(root);
  activeSnapshots.set(root,snapshot);
  try {
    const check=()=>{
      snapshot.ledgerReviewer?.assertCurrent();
      snapshot.assertCurrent();
    };
    const result=callback(check);
    assert(!result?.then,'registry snapshot requires synchronous validation');
    if (!outer) check();
    return result;
  } finally {
    if (!outer) activeSnapshots.delete(root);
  }
}
function registered(root,snapshot) {
  return snapshot.registry ??= readRegistry(root,snapshot);
}

// 986개 역할을 제품 착수 Tree에 대조한다. 현행 표가 비어 있어도 배정 누락을 찾아야 한다.
export function currentRegistry(root=projectRoot) {
  root=fs.realpathSync(root);
  const snapshot=snapshotFor(root);
  const result=registered(root,snapshot);
  checkClosingInputs(root,snapshot);
  return structuredClone(result);
}

function readRegistry(root,snapshot) {
  const text=snapshot.reviewBytes(inventoryFile).toString();
  const {historical,scopes}=splitInventory(text);
  assert(text!==historical && digest(historical)===legacyInventoryHash,'historical inventory bytes or approved scope missing');
  const scopeMap=index(scopes,'scope');
  const registry=JSON.parse(snapshot.reviewBytes(definitionsFile));
  const trust=JSON.parse(snapshot.reviewBytes(attestationsFile));
  assert(registry.schema==='media-server.current-feature-registry.v1' && trust.schema==='media-server.current-feature-attestations.v2','feature registry schema');
  const defs=index(registry.features,'definition'), decisions=index(trust.decisions,'decision');
  requirePriorScopes(root,snapshot,scopeMap,Buffer.from(text),trust.decisions);
  for (const id of defs.keys()) assert(scopeMap.has(id),'outside approved scope '+id);
  for (const id of decisions.keys()) assert(defs.has(id),'orphan independent decision '+id);
  const legacyBytes=snapshot.reviewBytes(manifestFile);
  assert(digest(legacyBytes)===manifestHash,'historical implementation/approval bytes differ');
  const original=JSON.parse(legacyBytes).items;
  const reserved=new Set([...historical.matchAll(/^\| `?([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)`? \|/gm)].map(m=>m[1]));
  const exact=new Set(JSON.parse(snapshot.reviewBytes('test/fixtures/ui_fulltest_case_manifest_policy_v4.json')).cases.map(c=>c.testId));
  for (const existing of reserved) exact.add(existing);
  for (let n=27;n<=34;n++) exact.add('V410-S06-I'+n);
  const baseBytes=snapshot.reviewBytes(baseIndex);
  assert(digest(baseBytes)===baseBlobsHash,'historical source index differs');
  const {blobs}=JSON.parse(baseBytes);
  const baseline=snapshot.tree(productBase);
  for (const file of historicalApprovalFiles(baseline.keys())) {
    const originalFile=baseline.get(file), actual=snapshot.source(file);
    assert(actual?.blob===originalFile.blob && actual.mode===originalFile.mode,'historical approval artifact drift: '+file);
  }
  const originalPaths=snapshot.originalPaths ??= new Map(original.map(item=>[item.id,historicalPaths(item)]));
  const changed=new Set();
  for (const file of Object.keys(blobs)) {
    const before=baseline.get(file), current=snapshot.source(file);
    assert(before && ['100644','100755'].includes(before.mode),'missing predecessor role in product base: '+file);
    if (current?.blob!==before.blob || current?.mode!==before.mode) changed.add(file);
  }
  for (const [id,paths] of originalPaths) {
    for (const file of paths) {
      assert(Object.hasOwn(blobs,file),'unindexed predecessor role: '+file);
      if (changed.has(file)) {
        assert(scopeMap.get(id)?.kind==='change','requires affected historical review '+id+': '+file);
        assert(defs.get(id)?.changedPaths?.includes(file),id+' historical change omitted: '+file);
      }
    }
  }
  const out=[];
  for (const scope of scopes) {
    const def=defs.get(scope.id);
    assert(def,'missing approved registration '+scope.id);
    assert((scope.kind==='change')===reserved.has(scope.id),scope.id+' historical ID reuse or unknown change');
    const predecessor=original.find(item=>item.id===def.id);
    if (predecessor) {
      const domains={'안정화':'stabilization','30분':'30min','120분':'120min','UI':'actual-ui'};
      assert(predecessor.testAreas.every(area=>def.areas.includes(domains[area])),def.id+' historical validation area omitted');
      if (predecessor.manualUiCaseId===def.id) exact.delete(def.id);
    }
    const files=validateDefinition(snapshot,def,scope,exact,originalPaths.get(def.id) || new Set());
    if (predecessor?.manualUiCaseId===def.id) exact.add(def.id);
    if (predecessor) {
      for (const file of originalPaths.get(def.id)) {
        const current=snapshot.source(file);
        assert(current || def.replacements?.some(r=>r.from===file),def.id+' missing replacement for '+file);
        files[file]=current?.hash ?? null;
      }
    }
    const review=productReview(root,snapshot,def,scope,decisions.get(scope.id),files);
    const coverageComplete=groups.every(group=>def[group].every(file=>snapshot.source(file)!==null));
    out.push({id:scope.id,coverageComplete,scope,definition:def,files,reviewed:review.decision==='approved',reviewDecision:review.decision,reviewTarget:review.target,evidence:review.evidence,sharedInputs:review.sharedInputs,campaign:review.campaign,inherited:review.inherited,executionTarget:review.executionTarget,executionInputs:review.executionInputs});
  }
  for (const feature of out) {
    for (const other of out) {
      if (feature.id === other.id) continue;
      const shared=feature.definition.changedPaths.filter(f=>groups.some(g=>other.definition[g].includes(f)));
      if (shared.length) assert(other.scope.kind==='new' || shared.every(f=>other.definition.changedPaths.includes(f)),
        feature.id+' requires shared consumer review '+other.id);
    }
    if (!feature.definition.changedPaths.length) continue;
    for (const item of original) {
      const affected=originalPaths.get(item.id);
      if (feature.definition.changedPaths.some(f=>affected.has(f))) {
        assert(scopeMap.get(item.id)?.kind==='change' && feature.definition.changedPaths.filter(f=>affected.has(f)).every(f=>defs.get(item.id).changedPaths.includes(f)),feature.id+' requires affected historical review '+item.id);
      }
    }
  }
  return out;
}
// 실제 증거는 별도로 승인한 원본 바이트와 후보 입력, 실제 실행·종료·정리·개별 oracle 판독에 결속한다.
// 원래 바이트로 돌아온 경우도 변경 이력과 모드를 양쪽 검증 진입점에서 확인한다.
export function ledgerHistory(root) {
  const snapshot=snapshotFor(root), {git}=snapshot;
  const pin=snapshot.originalLedger(), baseline=snapshot.tree(productBase);
  const head=git('rev-parse','HEAD').toString().trim();
  const changed=new Set(git('log','--first-parent','--format=','--name-only','--no-renames','-z',
    productBase+'..'+head,'--',...Object.keys(pin)).toString().split('\0'));
  let policy;
  function assertHead() {
    assert.equal(git('rev-parse','HEAD').toString().trim(),head,'ledger history changed during validation');
  }
  return {head,assertHead,unchanged(file,hash,mode) {
    const before=baseline.get(file);
    assert(before && Object.hasOwn(pin,file),'missing ledger predecessor: '+file);
    if (mode!==before.mode) {
      policy ??= validateProductReviewPolicy(root).current;
      const impact=policy.ledgerOwners?.[file];
      assert(impact?.previous===pin[file] && impact.current===hash &&
        impact.previousMode===before.mode && impact.currentMode===mode,'unreviewed ledger mode: '+file);
      return false;
    }
    return hash===pin[file] && !changed.has(file);
  }};
}

export function validateLedgerChanges(root) {
  root=fs.realpathSync(root);
  if (!activeSnapshots.has(root)) return withRegistrySnapshot(root,()=>validateLedgerChanges(root));
  const snapshot=snapshotFor(root);
  if (snapshot.ledgerReviewer) return;
  const history=ledgerHistory(root), reviewed=ledgerInputReviewer(root);
  for (const file of Object.keys(snapshot.originalLedger())) {
    const actual=snapshot.source(file);
    if (actual && history.unchanged(file,actual.hash,actual.mode)) continue;
    if (file===inventoryFile && actual?.mode===snapshot.tree(productBase).get(file).mode) {
      assert.equal(digest(splitInventory(bytes(root,file)).historical),legacyInventoryHash,'historical inventory drift');
      continue;
    }
    assert(reviewed(file,actual?.hash ?? null),'unreviewed ledger input: '+file);
  }
  snapshot.ledgerReviewer=reviewed;
}
// source.file과 좌표는 독립 검토한 observations 지문 아래에서만 해석한다.
export function readMeasurement(readBytes, source) {
  const raw = readBytes(source.file);
  assert.equal(digest(raw), source.sha256, 'measurement bytes differ');
  const text = new TextDecoder('utf-8', {fatal:true}).decode(raw);
  let value;
  if (source.lines !== undefined) {
    assert.equal(source.path, undefined, 'ambiguous measurement');
    assert(Array.isArray(source.lines) && source.lines.length === 2);
    const [first, last] = source.lines;
    const lines = text.split(/\r?\n/);
    assert(Number.isSafeInteger(first) && Number.isSafeInteger(last) &&
      first >= 1 && last >= first && last <= lines.length, 'invalid measurement lines');
    value = lines.slice(first - 1, last).join('\n');
  } else {
    assert(Array.isArray(source.path) && source.path.length, 'missing measurement path');
    value = JSON.parse(text);
    for (const key of source.path) {
      assert(value && typeof value === 'object' && Object.hasOwn(value, key), 'missing measurement');
      if (Array.isArray(value)) assert(Number.isSafeInteger(key) && key >= 0);
      else assert.equal(typeof key, 'string');
      value = value[key];
    }
  }
  assert(value !== null && (typeof value !== 'string' || value.trim()), 'empty measurement');
  return value;
}

// 개별 명령과 기존 묶음 안에서 같은 제품 경로를 호출하는 생산자를 구분한다.
// 명령 귀속은 원본 선택의 필요조건이며 성공 문구가 기능별 판정을 대신하지 않는다.
export function stabilizationProducers(definition){
  const ids=new Set();
  for(const name of operationGates(definition.id))ids.add(name);
  if(clientSummaries.has(definition.id) || clientRoles.has(definition.id))ids.add('ops-source-registry-api');
  if(supervisedOperations.has(definition.id))ids.add('longrun-rejection-contract');
  if(['OPS-179','VMS-ACCEPTANCE'].includes(definition.id))ids.add('v450-registration');
  if(definition.id==='VMS-ACCEPTANCE'){
    ids.add('analysis-state');
    ids.add('release-metadata');
  }
  if(definition.id==='VMS-INTEGRATIONS')ids.add('v390-event-storage-application-boundary');
  if(definition.id==='SAFE-029')ids.add('v390-review4-lab-core-api');
  for(const gate of supportingApi.get(definition.id)??[])ids.add(gate);
  for(const command of definition.stabilizationCommands??[])ids.add((insideGate.get(command)??command).slice(7));
  const source='ops-source-registry-api',lab='v390-review4-lab-core-api',storage='storage-application-contracts';
  if(['SAFE-056','UI-049','EVT-034'].includes(definition.id))ids.add('analysis-state');
  if(['SAFE-025','SAFE-024','LAB-038','LAB-051'].includes(definition.id)){ids.add(source);ids.add(lab);}
  if(registryMedia.has(definition.id))ids.add(source);
  if(definition.id==='MEDIA-004')ids.add(lab);
  if(gateWindows.has(definition.id) || projectionContracts.has(definition.id))ids.add(source);
  if(['EVT-059','RULE-018'].includes(definition.id))ids.add(lab);
  if(definition.id==='OPS-177')ids.add('v390-conditional-field-ai-decisions');
  if(dispatchOwners.has(definition.id))ids.add('v390-event-post-application-boundary');
  if(mediaOperations.has(definition.id) || ['MEDIA-001','MEDIA-002','MEDIA-003','MEDIA-008','SAFE-006'].includes(definition.id))ids.add(lab);
  if(mediaOperations.has(definition.id) && definition.id.startsWith('LAB-'))ids.add(source);
  for(const runner of definition.runners??[]){
    const name=path.basename(runner).split('.')[0].replaceAll('_','-');
    if(name==='verify-project-feature-test-inventory')ids.add('project-inventory');
    if(name==='verify-release-metadata-consistency')ids.add('release-metadata');
    if(name.startsWith('verify-'))ids.add((insideGate.get(name)??name).slice(7));
    if(['verify-auth-routes','verify-auth-workflow','verify-auth-users'].includes(name)){
      ids.add(source);
    }
    if(['bundle-browser','verify-ops-ui-click-e2e','verify-ops-client-ui-smoke','verify-ops-event-records-scope',
      'verify-ops-event-review-inbox','verify-ops-source-lifecycle','verify-ops-rules-roundtrip',
      'verify-ops-rule-relationships','verify-v390-analysis-registry-durable-write','verify-v310-event-clip-contract',
      'verify-v390-review4-lab-core-api'].includes(name)){
      ids.add(source);ids.add(lab);
    }
    if(['verify-v390-onvif-credential-provider-status','verify-ops-source-registry-api',
      'verify-v340-recovery-candidate-package','verify-v350-live-operations-graph-contract',
      'verify-v350-operations-command-plan-contract','verify-v360-command-plan-dry-run-simulator',
      'verify-v360-simulation-input-contract','verify-v360-source-rule-impact-diff',
      'verify-v360-vlm-assisted-simulation-explanation','verify-v370-cross-site-safe-apply-readiness',
      'verify-v370-limited-safe-execution-pilot','verify-v370-outcome-reconciliation','verify-v370-site-impact-graph',
      'verify-v370-site-simulation-input-pack','verify-v380-default-off-action-explanation'].includes(name))ids.add(source);
    if(['recording-search-application-smoke','event-clip-reuse-smoke','verify-analysis-state-review4-wrapper',
      'verify-v300-event-evidence-contract','verify-v310-event-clip-contract','verify-vlm-event-evidence-extraction',
      'verify-ops-event-records-scope','duration-observations'].includes(name))ids.add(storage);
    if(name==='verify-v390-server-longrun-runner-contract')ids.add('longrun-rejection-contract');
    if(runner.startsWith('test/vms/') && runner.endsWith('.test.mjs'))ids.add('vms-ui-boundary-contracts');
  }
  for(const gate of ['auth-users','auth-routes','auth-bootstrap','auth-workflow'])ids.delete(gate);
  if(authOperations.has(definition.id))ids.add(authOperations.get(definition.id).gate);
  return ids;
}

// 제품 API·저장소 단언 직후 출력한 값만 쓴다. 자격 자료는 원본에도 남기지 않는다.
const identityCases=new Set(['CLIENT-008','SRC-027','AUTH-003','AUTH-042','UI-006','AUTH-017']);
const authOperations=new Map();
for(const [mode,groups] of Object.entries({
  users:{
    password_hash:['AUTH-008',3,true,true,true,false],
    password_history:['UI-004 AUTH-009','400',2,false],
    user_projection:['AUTH-012 AUTH-013','viewer',true,2,[],0],
    user_creation:['AUTH-014 AUTH-018','created','viewer-smoke','400',[]],
    user_update:['AUTH-019','updated','operator',['ops:read'],false,'400'],
    user_enabled:['AUTH-020 AUTH-021'],
    password_reset:['AUTH-022',true,true,'401','302:/password/change'],
    last_admin:['AUTH-023','409','409',true,'admin'],
    invite_hash_redaction:['AUTH-011 AUTH-015',true,false,false,false,false],
    invite_creation:['AUTH-033','inviteCreated',true,true,false,false],
    invite_accept:['UI-007 AUTH-034','302','302','200',true,true,'viewer',true],
    invite_invalid:['AUTH-035','401','410',true],
    access_request_pending:['UI-008 AUTH-036 AUTH-039','pending','pending','401',0,false],
    access_request_approved:['AUTH-037','approved','2',true],
    access_request_rejected:['AUTH-038','rejected',0,0],
  },
  routes:{
    client_projection:['SAFE-018',true,false,false],
    timeline:['SAFE-095',false,[]],
    field_bridge:['SAFE-039',false,false,false,false,0],
    bearer:['AUTH-003 AUTH-010 AUTH-025','401','401','200','200','403','operator'],
    off:['AUTH-002','302:/setup','302:/ops/home','200','admin'],
    admin:['AUTH-024','200','200','200','200','201','200','201','403',true],
    metadata_scope:['CLIENT-008 SRC-027','1','media-server.client.metadata-summary.v1','2','403',['error','ok'],true,true],
    session_identity:['UI-006 AUTH-017',[true,'viewer-smoke','viewer',['dashboard:read:1','event:read:1','metadata:read:1','view:read:1']],
      [false,'','',[]],[true,'operator-readonly','operator',['ops:read']]],
    viewer:['AUTH-026 AUTH-030 SRC-023','302:/client/live','403','403',['1']],
    integrator:['AUTH-027','302:/auth/whoami','403',[],'200','200','403'],
    readOnly:['AUTH-028','200','403','403'],
    operator:['AUTH-029','created','30','200','403','403'],
    lab:['AUTH-031 AUTH-032','200','403',false],
    crossView:['AUTH-040','403','403','403'],
    protected:['AUTH-041','401','403',false],
    cors:['AUTH-042','403','403',''],
  },
  bootstrap:{
    bootstrap:['AUTH-001 UI-002 UI-003 UI-005 AUTH-004 AUTH-005 AUTH-006 AUTH-007',
      '302:/setup','302:/setup','403','401','302:/login','admin',['*'],'200','302:/login','302:/login'],
  },
}))for(const [op,[ids,...values]] of Object.entries(groups))for(const id of ids.split(' '))
  authOperations.set(id,{gate:'auth-'+mode,op,values});

function authObservation(id,kind,gate,source,readBytes){
  const required=authOperations.get(id);
  assert(required && required.gate===gate.id && gate.command===['./server.sh','verify-'+required.gate].join(' '),
    'authentication operation belongs to another mode');
  const lines=readBytes(source.file).toString().split(/\r?\n/);
  const records=lines.flatMap((line,i)=>line.startsWith('{"authCheck":')?[{...JSON.parse(line),line:i+1}]:[]);
  const single=({op,values})=>{
    const rows=records.filter(row=>row.authCheck===op);
    assert(rows.length===1 && isDeepStrictEqual(rows[0].values,values),'missing authentication effect: '+op);
    return rows[0];
  };
  let fact;
  if(required.op==='user_enabled'){
    const changes=records.filter(row=>row.authCheck===required.op);
    assert.deepEqual(changes.map(r=>r.values),[[false,false,'401','401'],[true,true,'302','200']],'wrong enable transition');
    fact=changes[Number(id==='AUTH-021')];
  }else if(required.op.startsWith('invite_')){
    const sequence=['AUTH-011','AUTH-033','AUTH-034','AUTH-035'].map(key=>single(authOperations.get(key)));
    assert(sequence.every((r,i)=>message(r.target) && r.target===sequence[0].target &&
      (!i || r.line>sequence[i-1].line)),'invitation target or order differs');
    fact=kind==='error'?sequence[3]:kind==='boundary'?sequence[0]:sequence.find(r=>r.authCheck===required.op);
  }else fact=single(required);
  assert(source.lines && source.lines[0]<=fact.line && fact.line<=source.lines[1],
    'authentication assertion outside selected measurement: '+kind);
  if(identityCases.has(id) && required.op!=='metadata_scope'){
    const token=id==='AUTH-003';
    const row=single({op:token?'identity_token':'identity_session',
      values:[401,false,[],403,token?'operator-smoke':'viewer-smoke',token?'operator':'viewer',true]});
    assert(row.line<fact.line && source.lines[0]<=row.line,'missing initial denial and recovery');
  }
  if(required.op.startsWith('access_request_'))assert(message(fact.target),'missing access request target');
  // 같은 줄에 기록한 경우에도 실제로 대조한 요청·거부·사후 상태를 구분한다.
  // 전체 값과 서버 모드를 검증한 뒤에만 해당 제품 단언의 필드를 선택한다.
  const [a,b,c,d,e,f,g,h,i,j]=fact.values;
  if(required.op==='user_projection')assert.equal(fact.target,'viewer-smoke','wrong projected account');
  if(required.op==='user_update')assert.equal(fact.target,'edit-smoke','wrong edited account');
  if(id==='SRC-023' && kind==='normal'){
    const refused=single(authOperations.get('AUTH-040'));
    assert(refused.line>fact.line && source.lines[1]>=refused.line,'missing unassigned view refusal');
    return {landing:a,assigned:d,refused:refused.values};
  }
  const parts={
    field_bridge:[{endpoint:a,credential:b},{materialLeaks:e},{sourceWrite:c,viewWrite:d}],
    timeline:[{viewerExposure:a},{forbidden:b},{viewerExposure:a,forbidden:b}],
    user_projection:[{target:fact.target,role:a},{keys:d,values:e},{hash:b,history:c}],
    bootstrap:[{before:a,after:e,principal:f,scopes:g},{emptyStore:b,hashless:c,passwordless:d},
      {authorized:h,denied:i,logout:j}],
    bearer:id==='AUTH-025'?[{sources:c,rules:d},{users:e},{role:f,anonymous:a,mutated:b}]:
      [{sources:c,rules:d,role:f},{anonymous:a,mutated:b},{users:e}],
    off:[{landing:b},{auto:a},{users:c,principal:d}],
    admin:[{users:a,rules:b,sources:c,usersApi:d,usersDom:i},{operatorAdmin:h},{source:e,rule:f,admin:g}],
    protected:[{anonymous:a,forbidden:b},{anonymous:a,exposure:c},{forbidden:b,exposure:c}],
    password_hash:[{count:a,encoded:b},{plaintext:e},{separateHashes:c,separateSalts:d}],
    password_history:[{history:b},{reuse:a},{plaintext:c}],
    user_creation:[{status:a,stored:b},{invalid:c},{exposed:d}],
    user_enabled:[{stored:a,listed:b},{login:c},{protected:d}],
    password_reset:[{stored:a,listed:b},{priorSession:c},{landing:d}],
    last_admin:[{enabled:c,role:d},{disable:a},{demote:b}],
    access_request_pending:[{created:a,stored:b},{login:c},{createdUsers:d,issued:e}],
    metadata_scope:[{view:a,schema:b},{sibling:c,status:d,keys:e},{restored:f,source:g}],
    session_identity:[{viewer:a},{loggedOut:b},{otherSession:c}],
    viewer:[{landing:a},{ops:b,lab:c},{views:d}],
    client_projection:[{view:a},{forbidden:b},{clientHtml:c}],
    integrator:[{landing:a,events:d,metadata:e},{client:b,dashboard:f},{views:c}],
    readOnly:[{read:a},{sourceWrite:b},{ruleWrite:c}],
    operator:[{created:a,source:b},{readOnlySource:d,readOnlyRule:e},{rule:c}],
    crossView:[{dashboard:a},{webrtc:b},{ops:c}],
    cors:[{actual:a,preflight:b},{actual:a,allowOrigin:c},{preflight:b,allowOrigin:c}],
  }[required.op];
  if(parts)return parts[['normal','error','boundary'].indexOf(kind)];
  return fact;
}

// 같은 권한 검사를 이미 실행한 토큰 서버에서도 요청·거부·부작용 원본을 확인한다.
function checkScopeResponse(op,kind,rows){
  const sample=(role,route,status)=>rows.some(({roleWindow,sample:r})=>roleWindow==='response' &&
    r.role===role && r.route===route && r.method==='GET' && r.status===status && r.type==='application/json' &&
    r.bytes>0 && hashPattern.test(r.sha256) && r.exposed===false);
  if(op==='lab'){
    const route='/lab/analysis/rules';
    assert(kind==='error'?sample('viewer',route,403):
      sample('operator',route,200) && (kind==='normal'?sample('operator','/lab/analysis/profiles',200):
        rows.some(r=>r.method==='GET' && r.role==='admin' && r.status===200 &&
          r.route?.startsWith('/ops/assets/') && hashPattern.test(r.sha256))),'missing LAB authorization comparison');
  }else if(op==='protected'){
    const route='/client/api/views/1/events/search';
    if(kind!=='boundary'){
      assert(sample('anonymous',route,401) && (kind==='normal'?sample('viewer',route,403):
        sample('anonymous','/auth/whoami',401)),'missing separate anonymous and forbidden responses');
      return;
    }
    const denied=rows.find(r=>r.bulkStage==='denied'),restored=rows.find(r=>r.bulkStage==='restored');
    assert(denied?.sources?.length && isDeepStrictEqual(denied.sources,restored?.sources) &&
      rows.some(r=>r.method==='POST' && r.role==='viewer' && r.status===403 && r.route==='/ops/api/channels/bulk' &&
        r.request?.operation==='disable' && r.request.dryRun===false && hashPattern.test(r.sha256)) &&
      rows.some(r=>r.viewerDenied==='/ops/api/channels/bulk' && isDeepStrictEqual(r.fields,['error'])),
      'missing rejected operation or state comparison');
  }else assert.fail('missing assigned authentication assertion: '+op);
}

function checkSignaling(kind,gate,text){
  assert.equal(gate.command,'./server.sh verify-whep-local-signaling --run','missing WHEP runtime');
  const phases=[...text.matchAll(/^\[pass\] WLR(\d\d) /gm)].map(m=>Number(m[1]));
  const required={normal:[4,5,6,7,8],error:[9,10],boundary:[11,12]}[kind];
  assert.deepEqual(phases.filter(p=>required.includes(p)),required,'missing ordered WHEP exchange: '+kind);
}

// 반복 단계가 직접 제공하는 사실만 연결한다. 임의의 로그를 하나 더 인용해도
// 시청·검색·설정 변경 등 실제로 수행하지 않은 동작의 생산자가 생기지 않는다.
const screenOrder=['VMS-INTEGRATIONS','VMS-CLIENT-DASHBOARD','VMS-EVIDENCE','VMS-REVIEW','VMS-EVENTS',
  'VMS-CHANNELS','VMS-RULES','VMS-LIVE','VMS-OPS-DASHBOARD','VMS-TIMELINE','VMS-SEARCH',
  'VMS-SEARCH-DETAIL','SRC-002','SRC-003','SRC-004','SRC-005'];
const screenDurationOwner=id=>{
  if(['MEDIA-004','MEDIA-009'].includes(id))return 'SRC-005';
  if(id==='MEDIA-010')return 'SRC-004';
  if(screenOrder.includes(id))return id;
  if(['CLIENT-002','CLIENT-004','CLIENT-005','SRC-024','UI-015','CLIENT-021'].includes(id))return 'VMS-LIVE';
  if(id==='RULE-099')return 'VMS-RULES';
  if(id==='CLIENT-003' || id==='MEDIA-017')return 'VMS-LIVE';
  if(id==='EVT-026')return 'VMS-OPS-DASHBOARD';
  return null;
};

// 실제 회차의 역할별 미디어·화면·복구·반환을 원본에서 다시 판독한다.
// 집중 원본과 장시간 원본 모두에 남은 화면 선택과 접근 거부를 같은 기록 입력으로 확인한다.
function timelineSelection(rows,s){
  const {assertSearchRange}=loadOperator('../../test/vms/search_detail_browser.mjs');
  const [a,b]=rows,{normal:n,error:e,boundary:q}=a;
  const path='/ops/api/recordings/timeline';
  assertSearchRange(n.range);
  const midpoint=/^(\d+)000000\.5$/.exec(e.fractional.utcNs);
  assert(Number.isSafeInteger(s.anchor) && midpoint && Math.abs(Number(midpoint[1])-s.anchor-30000)<500 &&
    /원본이 없습니다|No original covers/.test(e.gap.notice) &&
    /오차 범위|uncertainty interval/.test(e.stale.uncertain.notice),'wrong timeline refusal time or display');
  assert(rows.length===2 && a.id==='VMS-TIMELINE-SEEK' && a.role==='admin' && b.id==='VMS-TIMELINE-DENY' &&
    b.role==='viewer' && b.normal.routeStatus===403 && b.boundary.noPlayer===true && b.boundary.noRecordingData===true &&
    hashPattern.test(s.recordingSha256) && n.sha256===s.recordingSha256 && Math.abs(n.frame.pts-1)<0.001 &&
    Math.abs(n.frame.time-1)<0.001 && n.frame.width===640 && n.frame.height===360 && n.uncertaintyNs==='2001000' &&
    e.endExcluded===true && e.gap.reason==='timeline-gap' && e.fractional.status===400 &&
    e.fractional.bodySha256===digest('{"error":"timeline-query"}') && e.stale.cancelled===true &&
    e.stale.uncertain.reason==='timeline-uncertain' && e.opened===0 && q.eventsWithoutClock===true &&
    q.switched.released===true && message(s.segment),'wrong timeline selection');
  assert.deepEqual(q.switched.file,{path:'/ops/api/recordings/media/'+s.segment,time:0,paused:true},'wrong timeline original');
  assert.deepEqual(b.error,['','/seek','/media'].map(suffix=>({path:path+suffix,status:403})),'wrong timeline viewer requests');
}
// 혼합 채널의 이벤트 선택과 원본 전용 채널의 위치 탐색은 같은 바이트라도 서로 대체할 수 없다.
function durationTimeline(rows,s){
  const [{normal:n,error:e},viewer]=rows,t=s.timeline,m=t?.mixed;
  const ns=ms=>String(BigInt(s.anchor+ms)*1000000n);
  assert(t?.channelId==='9002' && t.anchor===s.anchor && t.uncertaintyNs==='2001000' &&
    t.utcStartNs===ns(0) && t.utcEndNs===ns(4000) && m?.channelId==='9001' && m.mapping==='unknown' &&
    m.segment===s.segment && hashPattern.test(m.sha256) && m.sha256===s.recordingSha256 &&
    hashPattern.test(m.derivedSha256) && [t.segment,s.segment,m.derived].every(id=>message(id) && /^[\w.:-]+$/.test(id)) &&
    new Set([t.segment,s.segment,m.derived]).size===3,'foreign timeline catalog');
  assert.deepEqual(t.snapshots,[2,1]);
  timelineSelection(rows,{anchor:t.anchor,segment:t.segment,recordingSha256:t.sha256});
  const base='http://127.0.0.1:'+s.httpPort,api=base+'/ops/api/recordings/timeline',media='/ops/api/recordings/media/';
  const at=(id,ms)=>'?channelId='+id+'&utcNs='+ns(ms);
  const seek=api+'/seek'+at(t.channelId,1016),binding=n.selection.binding;
  const url=api+'/media'+at(t.channelId,1016)+'&binding='+binding;
  assert(hashPattern.test(binding));
  assert.deepEqual(n.selection,{channelId:t.channelId,segment:t.segment,utcNs:ns(1016),binding,frame:30,
    seekSha256:digest(seek),mediaSha256:digest(url)},'wrong original seek or transfer');
  assert(e.unknown?.reason==='timeline-unknown' && e.unknown.channelId===m.channelId && e.unknown.utcNs===ns(1016) &&
    /시각이나 구간 대응을 알 수 없습니다|The time mapping is incomplete/.test(e.unknown.notice) &&
    e.gap.channelId===t.channelId && e.gap.utcNs===ns(30000) && e.fractional.channelId===t.channelId &&
    e.stale.channelId===t.channelId && e.stale.utcNs===ns(1016) && e.stale.segment===t.segment &&
    e.stale.uncertain.channelId===t.channelId && e.stale.uncertain.utcNs===ns(1000),'wrong timeline refusal owner');
  assert.equal(n.statuses.length,2);
  for(const status of n.statuses){
    assert.deepEqual(status.channels,['9001','9002']);
    assert(Number.isSafeInteger(status.total) && status.total>=2 && hashPattern.test(status.sha256));
  }
  for(const [ranges,source,selected,count] of [[n.ranges,m,m.derived,31],[n.dedicated,t,t.segment,1]]){
    assert.deepEqual(ranges.map(v=>v.page),['/ops/recordings','/ops/events']);
    for(const range of ranges){
      const request=new URL(range.url);
      assert(request.origin+request.pathname===api && range.count===count && range.unplaced===0 &&
        range.segment===source.segment && range.original===media+source.segment &&
        range.selected===media+selected && hashPattern.test(range.bodySha256),'foreign timeline list');
      assert.deepEqual([...request.searchParams].sort(),Object.entries({channelId:source.channelId,startTimeMs:String(s.anchor),
        endTimeMs:String(s.anchor+60000),offset:'0',limit:'100'}).sort(),'wrong timeline query');
    }
  }
  assert.deepEqual(viewer.boundary.denials,[n.dedicated[0].url,seek,url,n.ranges[0].url,api+'/seek'+at(m.channelId,1016)]
    .map(v=>digest(v)),'foreign viewer requests');
}
function evidenceSelection(rows,s,log){
  const [a,b]=rows,{structured,scene}=a.normal;
  const root='/ops/api/recordings/',list=root+'evidence',create=root+'search/evidence';
  assert(rows.length===2 && a.id==='VMS-EVIDENCE-PRESERVE' && a.role==='admin' && b.id==='VMS-EVIDENCE-DENY' &&
    b.role==='viewer' && b.normal.role==='viewer' && b.boundary.assetDenied===true &&
    message(s.segment) && hashPattern.test(s.recordingSha256) && structured.id!==scene.id,'missing evidence selection');
  for(const [i,item] of [structured,scene].entries()){
    assert(/^ep-[a-f0-9]{64}$/.test(item.id) && item.file===list+'/'+item.id+'/assets/0' &&
      item.source===s.recordingSha256 && item.kind===(i?'visual':'structured') && item.pts===(i+1)*1000000000 &&
      item.hit===(i?'frame:'+s.segment.length+':'+s.segment+':2000000000':'or:15:search-frame-30') &&
      hashPattern.test(item.png) && item.decoded?.width===640 && item.decoded.height===360 &&
      hashPattern.test(item.decoded.rgb),'wrong evidence hit, frame or asset');
  }
  const reject=a.error.rejected;
  assert(reject.hit===structured.hit && reject.path===create && reject.status===400 && reject.originalOnly==='1' &&
    hashPattern.test(reject.responseSha256) && a.error.uncertainAfterCommit===true && a.error.logout===401 &&
    a.boundary.readback===true,'wrong evidence rejection or readback');
  assert.deepEqual(a.boundary.writes,[create,create,root+'visual-search/evidence'],'wrong evidence writes');
  assert.deepEqual(b.error.denied,[list+'?channelId=9001',list+'/'+scene.id,scene.file].map(pathname=>({pathname,status:403})),
    'wrong evidence viewer requests');
  // 두 번째 생성 때 자동으로 열린 상세와 화면 전환 뒤의 세 번의 명시적 재조회를 구분한다.
  assert(Buffer.isBuffer(log) || message(log),'missing evidence HTTP log');
  // 보존 영상은 이미지 로드 뒤 브라우저가 여러 구간으로 미리 읽을 수 있다.
  // 이 응답을 이미지 GET이나 별도로 확인하는 파생 파일 전체 지문으로 대체하지 않는다.
  let loaded=false,loggedOut=false;
  const requests=log.toString().trimEnd().split('\n').map(line=>JSON.parse(line)).filter(r=>{
    if(r.pathname===structured.file)loaded=true;
    if(r.pathname===list && r.status===401)loggedOut=true;
    if(r.pathname===list+'/'+structured.id+'/assets/1'){
      assert(loaded && !loggedOut && structured.assets===2 && structured.clip && r.method==='GET' &&
        [200,206].includes(r.status),'wrong evidence clip prefetch');
      return false;
    }
    return r.pathname===list || r.pathname.startsWith(list+'/') || r.pathname.endsWith('/evidence') ||
      [root+'search',root+'visual-search'].includes(r.pathname);
  });
  let at=0;
  const take=(pathname,status=200,method='GET')=>{
    const r=requests[at++];
    assert(r?.method===method && r.status===status && r.pathname===pathname,'wrong evidence exchange '+at);
  };
  const pages=(minimum=1)=>{
    for(let i=0;i<minimum;i++)take(list);
    while(requests[at]?.pathname===list && requests[at].status===200)take(list);
  };
  const detail=item=>{take(list+'/'+item.id);take(item.file);};
  take(root+'search');
  take(create,400,'POST');
  // 거부 뒤 조회와 서버 확정 후 응답 전달 전 조회가 모두 선행한다.
  pages(2);
  take(create,503,'POST');
  pages();
  detail(structured);
  take(root+'visual-search');
  take(root+'visual-search/evidence',201,'POST');
  take(list+'/'+scene.id);
  // 즉시 화면 이동 시 자동 상세의 이미지 요청은 취소될 수 있다.
  if(requests[at]?.pathname===scene.file)take(scene.file);
  pages();
  detail(scene);
  for(const item of [structured,scene]){
    if(requests[at]?.pathname===list)pages();
    detail(item);
  }
  take(list,401);
  assert.equal(at,requests.length,'unexpected evidence exchange');
}

// 운영 목록은 두 선택에서 모두 두 채널을 보인다. 시청자와 미리보기는 선택 채널만 허용한다.
export function assertConsoleEvents(lists,viewer,preview,viewerSeeds,opsSeeds,views) {
  const names=['UI Fulltest Playback','UI Fulltest VA Visual Matrix'];
  const check=(v,seed,i,ops)=>{
    const view=views[i];
    const {id,channelId,updateTime}=seed;
    assert(channelId===view && Number.isSafeInteger(updateTime) && updateTime>0);
    const href=ops?'/ops/events#'+new URLSearchParams({channel:channelId,eventId:id,updateTime:String(updateTime)}):
      '/client/events#'+new URLSearchParams({view,event:id});
    assert(v?.view===view && v.fixtureEvent===id && v.href===href && v.updateTime===updateTime &&
      v.text===names[i] && ['ko','en'].includes(v.lang) && v.title===(v.lang==='en'?'Person detected':'사람 감지') &&
      v.visible===true && v.nonExposure===true && v.otherEventPresent===false,'wrong live event or audience');
  };
  assert.equal(lists.length,2);
  for(const list of lists) {
    assert(Array.isArray(list) && list.length===2);
    for(const [i,item] of list.entries())check(item,opsSeeds[i],i,true);
  }
  check(viewer,viewerSeeds[0],0,false);
  check(preview,opsSeeds[1],1,false);
}

export function compareDurationScreenCases(id,rows,s,owners){
  const key=screenDurationOwner(id);
  const role=(r,suffix,role)=>r?.id===key+'-'+suffix && r.role===role && r.result==='PASS' && hashPattern.test(r.oracleSha256);
  const [a,b,d]=rows,n=a?.normal,e=a?.error,q=a?.boundary;
  if(/^SRC-00[2-5]$/.test(key)){
    const kind={'SRC-002':'rtsp','SRC-003':'http','SRC-004':'whep','SRC-005':'webrtc'}[key];
    const item=n.registered,video=n.video,expected='/ops/api/';
    assert(rows.length===1 && a.id===key && a.role==='operator' && a.result==='PASS' && hashPattern.test(a.oracleSha256) &&
      n.kind===kind && /^\d+$/.test(item.id) && !owners.has('src/'+item.id) &&
      [item.sourceDigest,item.viewDigest,n.locatorSha256].every(x=>hashPattern.test(x)) &&
      e.emptyLocatorWrites===0 && q.disabled.source===true && q.disabled.view===true &&
      n.primaryHttp==='http://127.0.0.1:'+s.primaryHttpPort && n.primaryRtsp===s.primaryRtspPort,'foreign input or missing retirement');
    assert.deepEqual(n.saved,{sourceId:item.id,viewId:item.id,viewSource:item.id,kind,enabled:true,locatorSha256:n.locatorSha256});
    owners.add('src/'+item.id);
    assert.deepEqual(item.mutations.map(x=>x.method+' '+x.route),['POST '+expected+'sources','POST '+expected+'views','PUT '+expected+'sources/'+item.id]);
    assert(video.observed.frames>1 && video.observed.width>0 && video.observed.height>0 && video.pair.decoded>0 && video.pair.received>0 &&
      video.sessionStatus===200 && video.health.sourceId===item.id && video.health.status==='live' &&
      video.created===1 && video.returned.status===200 && video.returned.staleIceStatus===404 &&
      n.retirement.length===1 && n.retirement[0].status===200 && hashPattern.test(n.retirement[0].alias) &&
      !owners.has(n.retirement[0].alias),'missing owned playback');
    owners.add(n.retirement[0].alias);
    const label='duration-'+s.invocation+'-'+s.iteration;
    if(kind==='rtsp')assert.equal(n.locatorSha256,digest('rtsp://127.0.0.1:'+n.primaryRtsp+'/dhseo?file=sample_h264.mp4&owner='+label));
    const shown=video.observed;
    assert([shown,shown.next].every(point=>Number.isSafeInteger(point?.frames) &&
      Number.isFinite(point.mediaTime) && point.mediaTime>=0) &&
      [shown.width,shown.height,video.pair.decoded,video.pair.received].every(Number.isSafeInteger) &&
      shown.next.frames>shown.frames && shown.next.mediaTime>shown.mediaTime &&
      video.pair.aliasSha256===n.retirement[0].alias && video.returned.deleteRequested===true,'missing same-session frame progress');
    if(kind==='whep'){
      assert.equal(n.locatorSha256,digest(n.primaryHttp+'/whep?file=sample_h264_video_only.mp4&owner='+label));
      const r=n.rtp;
      assert(r && typeof r.pad==='string' && /^\w+$/.test(r.pad) && Number.isInteger(r.payload) && r.payload>=0 && r.payload<=127 &&
        r.media==='video' && r.encoding==='H264' && r.clock===90000 && r.sample==='video/h264' &&
        r.view===item.id && r.alias===video.pair.aliasSha256 &&
        r.sourceSha256===digest('[whep-source] negotiated pad='+r.pad+' payload='+r.payload+' clock=90000 media=video encoding=H264'),
        'foreign or missing negotiated video');
    }
    if(kind==='http')assert(hashPattern.test(n.file.sha256) && n.file.requests.some(r=>r.method==='GET' && r.bytes>0 && [200,206].includes(r.status)));
    if(kind==='webrtc'){
      // 게시자가 보낸 두 트랙과 같은 시청 세션에서 확인한 수신 진척을 각각 검증한다.
      const pub=n.publisher,av=video.av;
      const advanced=(result,keys)=>keys.every(key=>{
        const first=result?.first?.[key],last=result?.progress?.[key];
        const valid=key==='clock'?Number.isFinite:Number.isSafeInteger;
        return valid(first) && valid(last) && first>=0 && last>first;
      });
      assert(n.locatorSha256===digest(label) && pub?.sourceId===label &&
        [pub.active,pub.hasDescriptor,pub.hasVideo,pub.hasAudio].every(v=>v===true) &&
        pub.created===201 && pub.deleted===200 && pub.absent===404 && pub.returned?.peer==='closed' &&
        pub.returned.audio==='closed' && Array.isArray(pub.returned.tracks) && pub.returned.tracks.length===2 &&
        pub.returned.tracks.every(t=>t==='ended') && pub.tracks?.length===2 &&
        ['video/h264','audio/opus'].every((codec,i)=>{
          const track=pub.tracks[i];
          return track?.codec===codec && track.kind===codec.split('/')[0] && track.state==='live' &&
            typeof track.mid==='string' && track.mid.length>0;
        }) && pub.tracks[0].mid!==pub.tracks[1].mid &&
        advanced(pub,['videoPackets','bytes','frames','audioPackets','audioBytes','clock']) &&
        av?.complete===true && !av.error && !av.contextError && !av.disconnectError &&
        av.returned==='closed' && av.signal?.closed===true && av.signal.windows?.length===2 &&
        av.signal.windows.every(w=>w.match===true && w.muted===false && Number.isFinite(w.time)) &&
        av.signal.windows[1].time>av.signal.windows[0].time &&
        advanced(av,['decoded','videoReceived','videoInBytes','receivedAudio','audioReceived','audioInBytes']) &&
        (!Object.hasOwn(av.first,'unconcealed') || advanced(av,['unconcealed'])),'missing publisher and consumer retirement');
    }
  }else if(key==='VMS-LIVE'){
    assert(rows.length===2 && role(a,'VIEWER','viewer') && role(b,'PREVIEW','admin'));
    for(const row of rows){
      const aliases=row.boundary.ownerSessions;
      assert(aliases.length>=3 && aliases.every(x=>hashPattern.test(x.aliasSha256) && hashPattern.test(x.offerKey)),'unknown live sessions');
      for(const x of aliases){
        assert(!owners.has(x.aliasSha256) && !owners.has(x.offerKey),'reused live alias or offer');
        owners.add(x.aliasSha256);owners.add(x.offerKey);
      }
      const plays=row.role==='viewer'?[row.normal.frames,row.normal.reconnect,row.boundary.logout.frames]:[...row.normal.frames,row.normal.previewFrames];
      const returns=row===a?[q,q.detailRelease,q.logout]:[...row.boundary.retired.slice(0,2),row.boundary.retired.at(-1)];
      assert(plays.length===3 && new Set(plays.map(f=>f.pair.aliasSha256)).size===3,'reused live frames');
      for(const [i,f] of plays.entries())assert(hashPattern.test(f.fileSha256) && f.width>0 && f.height>0 && f.track==='live' && !f.muted &&
        f.fit==='contain' && f.last>f.first && f.endTime>f.startTime && f.pair.decoded>0 && f.pair.received>0 && f.pair.state==='succeeded' &&
        returns[i].aliasSha256===f.pair.aliasSha256 && returns[i].deleteRequested===true &&
        aliases.some(x=>x.confirmed && x.deleteObserved && x.aliasSha256===f.pair.aliasSha256 && x.offerKey===f.pair.offerKey &&
          x.path==='/client/api/views/'+f.view+'/webrtc/session' &&
          x.wire.some(v=>/^POST answer 20[04]$/.test(v)) && x.wire.includes('GET ice 200')),'missing negotiated frames or returned alias');
      assert(row.boundary.subscription.priorPolls>1 && row.boundary.subscription.afterExit===0 &&
        Object.values(row.boundary.releasedSubscriptions).every(v=>v===0));
      assert.equal(row.boundary.eventSeeds.length,2);
      for(const [i,seed] of row.boundary.eventSeeds.entries())assert(seed.id==='vms-live-'+(s.iteration==null?s.invocation:s.invocation+'-'+s.iteration)+'-'+row.role+'-'+i &&
        s.afterSeeds.some(item=>item.id===seed.id && item.sha256===seed.sha256),'foreign cycle event');
    }
    assert(n.analysis.sent>0 && n.analysis.activeAnalysisTaps>0 && n.info.inside && n.info.width>0 && n.info.height>0 &&
      n.events.visible && !n.events.otherEventPresent && n.events.fixtureEvent===q.eventSeeds[0].id && n.active.aliases===1 &&
      n.active.peers===1 && n.distinctAlias && q.staleIceStatus===404 && q.detailRelease.staleIceStatus===404 &&
      q.logout.whoStatus===401 && q.logout.authenticated===false && q.logout.returned.aliases===0 && q.logout.returned.peers===0 &&
      e.filter(v=>v.status===403).length>=3 && new Set(b.normal.frames.map(f=>f.view)).size===2 &&
      b.boundary.retired.length>=3 && b.boundary.retired.every(r=>r.deleteRequested && r.staleIceStatus===404));
    const [first,second]=b.normal.frames;
    assertConsoleEvents(b.normal.events,n.events,b.normal.previewEvents,q.eventSeeds,b.boundary.eventSeeds,
      b.normal.frames.map(frame=>frame.view));
    assert(first.view==='9001' && n.frames.view===first.view && n.frames.fileSha256===first.fileSha256 &&
      first.fileSha256!==second.fileSha256 && b.normal.frames.every((v,i)=>v.source?.file===
        ['sample_h264.mp4','va_four_scene_sample.mp4'][i] && v.source.sha256===v.fileSha256 &&
        v.source.activeTaps>0 && b.normal.viewIds.includes(v.view)) &&
      n.detail==='/client/events#'+new URLSearchParams({view:first.view,event:q.eventSeeds[0].id}) &&
      n.back==='/client/live#view='+first.view,'wrong assigned camera or selected event');
    const denied='/client/api/views/'+second.view;
    assert.deepEqual(e,[{route:'/ops/home',status:403},{route:denied+'/events?limit=6',status:403},
      {method:'POST',route:denied+'/webrtc/session',status:403}],'missing denial for the unassigned view');
    const after=n.info.after;
    assert([n.reconnect,q.logout.frames].every(f=>f.view===n.frames.view && f.fileSha256===n.frames.fileSha256) &&
      b.normal.frames.some(f=>f.view===n.frames.view && f.fileSha256===n.frames.fileSha256) &&
      b.normal.previewFrames.view===b.normal.frames[1].view && b.normal.previewFrames.fileSha256===b.normal.frames[1].fileSha256,
      'unexpected live camera change');
    assert(n.info.hidden===true && message(n.info.title) && after?.pair.aliasSha256===n.frames.pair.aliasSha256 &&
      after.pair.offerKey===n.frames.pair.offerKey && after.pair.decoded>=n.frames.pair.decoded &&
      after.fileSha256===n.frames.fileSha256 && after.view===n.frames.view && after.track==='live' &&
      after.muted===false && after.width>0 && after.height>0 && after.fit==='contain' && after.first>n.frames.last &&
      after.last>after.first && after.endTime>after.startTime && after.endTime>n.frames.endTime,
      'missing continuing video after overlay');
    if(id==='MEDIA-017'){
      const t=q.twoViews;
      assert(t?.role==='viewer' && t.active.aliases===2 && t.active.peers===2 && t.accountReturned &&
        t.frames.length===2 && new Set(t.frames.map(f=>f.view)).size===2 && t.frames.every(f=>f.last>f.first && f.endTime>f.startTime &&
          f.width>0 && f.height>0 && f.track==='live' && !f.muted && f.fit==='contain' && f.pair.decoded>0 && f.pair.received>0) &&
        t.retired.length===2 && t.retired.every(r=>r.deleteRequested && r.staleIceStatus===404) && t.layout.length===4 &&
        t.layout.every((r,i)=>r.right>r.left && r.bottom>r.top && t.layout.slice(i+1).every(b=>r.right<=b.left || b.right<=r.left || r.bottom<=b.top || b.bottom<=r.top)),
        'missing concurrent tiles or retirement');
      assert.equal(t.aliases.length,2);
      for(const [i,alias] of t.aliases.entries()){
        const f=t.frames[i],key=f.pair.offerKey,owner=t.owners?.[i];
        assert(t.owners?.length===2 && owner?.aliasSha256===alias && owner.offerKey===key &&
          owner.path==='/client/api/views/'+f.view+'/webrtc/session','wrong concurrent camera');
        assert(hashPattern.test(alias) && !owners.has(alias) && alias===f.pair.aliasSha256 && alias===t.retired[i].aliasSha256 &&
          hashPattern.test(key) && !owners.has(key) && f.pair.state==='succeeded' &&
          b.normal.frames.some(r=>r.view===f.view && r.fileSha256===f.fileSha256),'unowned concurrent tile');
        owners.add(alias);owners.add(key);
      }
    }
    if(id==='CLIENT-003')assert(a.boundary.ownerSessions.filter(x=>x.confirmed).every(x=>
      x.answers?.empty===400 && x.answers.emptyError==='failed to parse remote SDP answer' && x.answers.accepted===200 && x.answers.ok===true),'missing owned viewer answer');
    if(id==='CLIENT-004')assert(a.boundary.ownerSessions.some(x=>
      [n.frames,n.reconnect,q.logout.frames].some(f=>x.aliasSha256===f.pair.aliasSha256 && x.offerKey===f.pair.offerKey) &&
      x.wire.some(v=>/^POST ice 20[04]$/.test(v))),'missing viewer POST ice');
  }else if(key==='VMS-CHANNELS' || key==='VMS-RULES'){
    const channel=key==='VMS-CHANNELS',sourceId=channel?n.id:n.sourceId,restoration=channel?q.restoration:q.restoration.channels;
    assert(rows.length===1 && role(a,channel?'REGISTER':'EDIT','admin') && /^\d+$/.test(sourceId) && !owners.has('channel/'+sourceId));
    owners.add('channel/'+sourceId);
    for(const [group,ids] of [['sources',channel?[sourceId,q.distinct.id]:[sourceId]],['views',channel?[sourceId,q.distinct.viewId]:[n.viewId]]]){
      const state=restoration[group];
      assert(hashPattern.test(state.priorSha256) && state.priorCount>0 && state.afterCount===state.priorCount+ids.length &&
        state.disabled.length===ids.length && state.disabled.every((r,i)=>r.id===ids[i] &&
          (r.status===200 || group==='sources' && channel && i===1 && r.status===null)),'unrestored channel binding');
    }
    if(channel)assert(n.confirmed==='confirmed' && e.partial==='partial' && n.preview.frames.last>n.preview.frames.first &&
      n.preview.frames.endTime>n.preview.frames.startTime && n.preview.retired.staleIceStatus===404 &&
      e.attempts.filter(w=>w==='POST /ops/api/sources').length===1 && e.attempts.filter(w=>w==='POST /ops/api/views').length===2 &&
      q.distinct.id!==q.distinct.viewId && e.denied.writes===0 && e.conflict.writes===0,'channel retry, media or restoration differs');
    else{
      assert(n.video.frames>0 && n.video.retired.staleIceStatus===404 && n.video.pair.decoded>0 &&
        n.reentry.points.length===2 && e.recovery.interrupted===503 && e.recovery.linkAttempts===2 &&
        e.recovery.ruleWrites===1 && q.restoration.removed.length===3,'rule preview or saved recovery differs');
      if(id==='RULE-099'){
        const m=q.restoration.existing;
        assert(m?.restored && m.rule==='882202' && /^\d+$/.test(m.view) && hashPattern.test(m.aliasSha256) && !owners.has(m.aliasSha256) &&
          message(m.before.tap) && hashPattern.test(m.before.session) && m.before.counts.clientSessionAliases===1 &&
          m.before.counts.activeAnalysisTaps===1 && isDeepStrictEqual(m.after,m.before),'missing existing rule session');
        owners.add(m.aliasSha256);
        for(const [key,status] of Object.entries({removed:200,icePost:200,iceGet:200,denied:400,deleted:200,absent:404})){
          const request=m[key];assert(message(request?.id) && !owners.has(request.id) && request.status===status && hashPattern.test(request.sha256),'missing rule operation');
          owners.add(request.id);
        }
      }
      for(const [i,r] of q.restoration.removed.entries())assert(r.group===['vaRules','rules','profiles'][i] &&
        r.id===[n.ids.rule,n.ids.template,n.ids.profile][i] && r.absent===404,'rule restoration owner differs');
    }
  }else if(key==='VMS-INTEGRATIONS'){
    const owner='settings-'+digest(s.invocation+'-'+s.iteration).slice(0,12);
    assert(rows.length===3 && role(a,'VLM','admin') && role(b,'ALERT','operator') && role(d,'ACCESS','viewer') &&
      n.id===owner && n.deleted===404 && n.activation==='pending-evaluation' && q.superseded && e.logout===401 &&
      e.readback===503 && e.recovered && b.normal.id===owner && b.normal.attempts===2 && b.normal.retry.maxAttempts===2 &&
      b.normal.retry.backoffMs===750 && b.normal.primary.stored.length===3 &&
      b.normal.primary.stored.every(x=>x.deliveryId===owner && !x.externalDeliveryPerformed) &&
      b.normal.history.before.attempts===(s.iteration-1)*3 && b.normal.history.after.attempts===s.iteration*3 &&
      b.normal.history.before.integrations===s.iteration-1 && b.normal.history.after.integrations===s.iteration &&
      b.boundary.externalDeliveryPerformed===false && d.error.status===403,'wrong integration owner, history or delivery');
  }else if(key==='VMS-CLIENT-DASHBOARD'){
    assert(rows.length===3 && role(a,'VIEWER','viewer') && role(b,'REQUEST','viewer') && role(d,'PREVIEW','admin') &&
      n.event==='client-summary-'+s.invocation+'-'+s.iteration && n.assigned.length===1 && n.digestRows>0 &&
      e.otherDashboard===403 && e.otherEvents===403 && q.focusedEvent && q.returned &&
      b.normal.pending===1 && b.normal.readback && b.normal.requestUsername==='summary_'+digest(s.invocation+'-'+s.iteration).slice(0,12) &&
      message(b.normal.requestId) && !owners.has(b.normal.requestId) && b.error.invalid===400 && b.error.unassigned===403 &&
      b.boundary.unchanged && !b.boundary.newAccount && d.normal.preview && d.normal.returned && d.error.logout===401 &&
      d.error.injectedPeer===503,'missing dashboard request, selection, reentry or scope');
    owners.add(b.normal.requestId);
  }else if(key==='VMS-EVENTS'){
    assert(rows.length===3 && role(a,'REVIEW','admin') && role(b,'WITHDRAW','operator') && role(d,'DENY','viewer') &&
      n.original===s.recordingSha256 && n.range===206 && n.link.items.length===1 && n.link.items[0].kind==='original' &&
      [n.clip,n.snapshot].every(h=>hashPattern.test(h)) && n.saved.saved===200 && n.saved.readback===200 &&
      n.saved.noteSha256===digest('Reviewed original and event clip '+s.invocation+'-'+s.iteration) && n.saved.noteMatched &&
      n.saved.reviewStatus==='reviewing' && e.missing===404 && e.conflicts.length===2 && q.focusReturned && q.mediaReleased && q.filterReleased &&
      b.normal.opened===n.snapshot && b.error.withdrawn===401 && b.error.defaultRecording===403 && b.error.defaultSnapshot===403 &&
      b.boundary.released && b.boundary.restored && d.normal.routeStatus===403,'missing event linkage, restore or owned save');
  }else if(key==='VMS-REVIEW'){
    assert(rows.length===2 && role(a,'CONFIRM','admin') && role(b,'DENY','viewer') && n.history.prior===(s.iteration-1)*2 &&
      n.original.id===n.history.original && /^ep-[a-f0-9]{64}$/.test(n.original.id) && n.original.track==='track-77' &&
      n.original.frames.length===8 && n.original.frames.every((r,i)=>r.index===i && hashPattern.test(r.png) && r.state===([0,7].includes(i)?'matched':'missing')) &&
      n.good.packageId===n.original.id && n.good.verdict==='supported' && n.good.question.endsWith(s.invocation+'-'+s.iteration) &&
      e.gaps.verdict==='insufficient' && e.gaps.packageId!==n.good.packageId && e.logout===401 && n.readback && q.images===8 &&
      q.recovery.writes===1 && ['completed','cancelled'].includes(q.race.final) && b.error.denied.length===5 &&
      b.error.denied.every(r=>r.status===403) && b.boundary.assetAndWriteDenied,'missing review job, original or access');
    for(const id of [n.good.id,n.good.job,e.gaps.id,e.gaps.job,q.recovery.job,q.recovery.review,q.race.job]){
      assert(message(id) && !owners.has(id),'reused review job or result');owners.add(id);
    }
  }else if(key==='VMS-EVIDENCE'){
    evidenceSelection(rows,s,e.evidenceLog);
    if(s.timeline)assert(n.structured.clip?.id===s.timeline.mixed.derived &&
      n.structured.clip?.sha256===s.timeline.mixed.derivedSha256,'different evidence clip');
    assert(role(a,'PRESERVE','admin') && role(b,'DENY','viewer') &&
      e.rejected.packages===(s.iteration-1)*2,'missing evidence readback or returned permissions');
    for(const [i,item] of [n.structured,n.scene].entries()){
      assert(!owners.has(item.id),'reused or foreign evidence package');
      assert.equal(item.assets,i===0?2:1,'wrong duration evidence asset count');
      if(i===0){
        const clip=item.clip;
        assert(clip?.event==='search-derived' && message(clip.job) && message(clip.id) &&
          Number.isSafeInteger(clip.size) && clip.size>0 && hashPattern.test(clip.sha256) &&
          clip.sha256!==item.source && clip.sha256!==item.png,'missing derived duration clip');
      }else assert(!item.clip,'unexpected visual clip');
      owners.add(item.id);
    }
  }else if(key==='VMS-OPS-DASHBOARD'){
    loadOperator('../../test/vms/ops_dashboard_browser.mjs').assertDashboardSamples(rows);
    const limited=b?.boundary?.limited,operator=b?.normal,filters=operator?.filters;
    const counters=(row,fields)=>fields.every(field=>Number.isSafeInteger(row?.[field]) && row[field]>=0);
    assert(b?.route==='/ops/dashboard' && b.control==='#opsDashboardRefresh' &&
      counters(limited,['sessions','streams','taps','va','rules','channels']) && !Object.hasOwn(limited,'users') &&
      [operator?.direct,operator?.refreshed].every(snapshot=>counters(snapshot,
        ['sessions','streams','taps','events','published','sources','live','offline','stale']) &&
        snapshot.sources>0 && snapshot.live+snapshot.offline<=snapshot.sources) &&
      filters?.route===b.route && filters.query==='event' && filters.source==='event-record' &&
      hashPattern.test(filters.expectedSha256) && filters.copiedSha256===filters.expectedSha256 &&
      filters.restoredSha256===filters.expectedSha256,'missing operator counters, refresh or filter restoration');
    assert(rows.length===3 && role(a,'SUMMARY','admin') && role(b,'OPERATOR','operator') && role(d,'DENY','viewer') &&
      n.initial.channels>0 && n.initial.users>0 && n.preview.pairConfirmed && n.preview.during.sessions>0 && n.preview.during.taps>0 &&
      n.preview.retired.staleIceStatus===404 && n.after.sessions===0 && n.after.taps===0 && n.direct.sources>0 &&
      Number.isSafeInteger(n.direct.events) && e.logout===401 && b.error.users===403 && d.error.denied.length===6 &&
      d.error.denied.every(r=>r.status===403),'missing dashboard media, refresh or role result');
  }else if(key==='VMS-TIMELINE'){
    durationTimeline(rows,s);
    assert(role(a,'SEEK','admin') && role(b,'DENY','viewer'),'wrong timeline roles');
  }else if(key==='VMS-SEARCH' || key==='VMS-SEARCH-DETAIL'){
    const page=key==='VMS-SEARCH';
    assert(rows.length===2 && role(a,page?'PAGES':'PLAY','admin') &&
      role(b,page?'SCENE':'DENY',page?'admin':'viewer'),'wrong search roles');
    verifySearchPlayback(key,rows,s,owners);
    if(!page && s.timeline)assert(e.missing.derived==='/ops/api/recordings/media/'+s.timeline.mixed.derived &&
      e.missing.derivedSha256===s.timeline.mixed.derivedSha256,'different search clip');
  }else assert.fail('unknown duration screen');
}

// 집중과 장시간 모두 같은 녹화 Fixture를 사용한다. 검색 응답을 시간·대상 정답으로 쓰지 않는다.
function verifySearchPlayback(key,rows,s,owners){
  const [admin,other]=rows,{normal:n,error:e,boundary:q}=admin;
  const origin='http://127.0.0.1:'+s.httpPort,route='/ops/api/recordings/search';
  const media='/ops/api/recordings/media/'+s.segment;
  const frame=i=>'search-frame-'+i,hit=i=>'or:'+frame(i).length+':'+frame(i);
  const clock={channelIds:'9001',startTimeMs:String(s.anchor),endTimeMs:String(s.anchor+60000)};
  assert(Number.isSafeInteger(s.anchor) && s.anchor>0 && /^[\w.:-]+$/.test(s.segment) && hashPattern.test(s.recordingSha256),'wrong recording owner');
  function snapshot(value){
    assert(/^[a-f0-9]{32}$/.test(value) && !owners.has(value),'reused search snapshot');
    owners.add(value);
  }
  function query(text,extra){
    const params=new URLSearchParams(text);
    assert.equal(params.size,new Set(params.keys()).size,'duplicate search key');
    assert(!params.has('cursor'),'foreign search page');
    const expected={...clock,includeUnplaced:'false',limit:'50',...extra};
    for(const [k,v] of Object.entries(expected))assert.equal(params.get(k),v,'wrong search '+k);
    assert.equal(params.size,Object.keys(expected).length,'unexpected search parameter');
    return params;
  }
  if(key==='VMS-SEARCH'){
    const expected=Array.from({length:23},(_,i)=>69-3*i).filter(i=>i!==30 && i!==60).map(frame);
    assert.deepEqual(n.expected,expected,'wrong page order');
    const [first,last,back]=q.pages;
    assert(q.pages.length===3 && q.sameSnapshot && q.previous && first.nextCursor && last.cursor===first.nextCursor &&
      !first.cursor && !back.cursor && !last.nextCursor && last.snapshot===first.snapshot && first.applied.includes('track-pages'),'wrong search navigation');
    snapshot(first.snapshot);snapshot(back.snapshot);
    for(const [i,stage] of q.pages.entries()){
      assert.deepEqual(stage.hits,i===1?expected.slice(20):expected.slice(0,20),'wrong visible search page');
      assert(stage.applied.includes('track-pages') && stage.applied.includes('9001') &&
        stage.applied.includes(stage.snapshot) && [s.anchor,s.anchor+60000].every(t=>stage.applied.includes(new Date(t).toISOString())),'wrong applied search');
    }
    const scene=other.normal;
    assert(scene.applied.includes('A moving ball') && scene.index && scene.used.includes(scene.index) &&
      other.boundary.count===4 && other.error.invalidRange && other.error.refreshFailureRecovered,'wrong visual search');
    const offsets=scene.hits.map(item=>{
      const offset=BigInt(item.timeNs)-BigInt(s.anchor)*1000000n;
      assert(item.id==='frame:'+s.segment.length+':'+s.segment+':'+offset && item.channelId==='9001' &&
        item.kind==='representative-frame' && Number.isFinite(item.score),'foreign scene result');
      return Number(offset)/1e9;
    });
    assert.deepEqual([...offsets].sort(),[0,1,2,3],'wrong scene samples');
    const index=offsets.findIndex(t=>t>0);
    for(const [i,{normal,error,boundary}] of rows.entries()){
      const {expected,seen,sha256}=normal.decoded;
      const selected=i?scene.hits[index].id:hit(3);
      assert(expected===(i?offsets[index]:0.1) && sha256===s.recordingSha256 && seen.url===origin+media &&
        Math.abs(seen.time-expected)<=1/30 && seen.decoded.some(t=>Math.abs(t-expected)<=1/30) &&
        error.cancelled===true && error.injectedStatus===503,'wrong search selection or recovery');
      const endpoint=i?'visual-search':'search';
      const files=[[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]
        .flatMap(([width,lang,theme])=>['Form','Rows','Settled','Selected','Detail'].map(name=>['search-'+endpoint+'-'+width+'-'+name+'.png',lang,theme]));
      assert.deepEqual(boundary.files.map(f=>[f.file,f.language,f.theme]),files,'wrong search viewport');
      const {assertSearchCapture}=loadOperator('../../test/vms/search_browser.mjs');
      for(const [index,capture] of boundary.files.entries()){
        assert(hashPattern.test(capture.sha256),'missing search image');
        const step=index%5,width=Number(files[index][0].split('-').at(-2));
        assertSearchCapture(capture,selected,origin+media,width,step>=2,step===3?'row':step===4?'heading':undefined);
        if(step===2){
          const prior=boundary.files[index-1].view;
          assert.deepEqual([capture.view.scrollY,capture.view.listScroll],[prior.scrollY,prior.listScroll],'search layout shifted');
        }
      }
    }
    return;
  }
  const {assertSearchRange,assertDetailBounds}=loadOperator('../../test/vms/search_detail_browser.mjs');
  const {first,second}=n,{missing,restored,expiry:x,recovery}=e;
  assert.equal(n.sha256,s.recordingSha256,'foreign search media');
  const initial=new URL(first.seekUrl).searchParams.get('snapshotId');
  for(const id of [initial,x.snapshotId,...x.issued,x.nextSnapshotId])snapshot(id);
  const checkPlay=(play,sample,id)=>{
    const {before:v}=play,t=sample/30,url=new URL(play.seekUrl);
    assert(url.origin===origin && url.pathname===route+'/seek' && !url.hash,'wrong seek origin');
    const params=query(url.search,{track:'track-ui',object:'ball',snapshotId:id,hitId:hit(sample),originalOnly:'1'});
    assert(play.sample===sample && v.url===origin+media && v.paused && v.controls && v.loaded && v.seeked &&
      Math.abs(v.time-t)<=1/30 && v.mediaTimes.some(value=>Math.abs(value-t)<=1/30) &&
      v.frames>0 && v.width===640 && v.height===360 && play.advanced>=v.time+0.1,'wrong decoded hit');
    assertSearchRange(play.range);
    for(const k of ['hitId','snapshotId','originalOnly'])params.delete(k);
    return params.toString();
  };
  const filter=checkPlay(first,30,initial);
  assert.equal(checkPlay(second,60,initial),filter,'changed selection filter');
  assert.equal(checkPlay(restored,30,initial),filter);
  assert.equal(checkPlay(x.valid,30,x.snapshotId),filter);
  assert(restored.seekUrl===first.seekUrl && missing.snapshotId===initial && missing.hitId===hit(30) &&
    missing.query===new URL(first.seekUrl).search && missing.derived!==media && /^\/ops\/api\/recordings\/media\/[\w.:-]+$/.test(missing.derived) &&
    missing.derivedStatus===200 && hashPattern.test(missing.derivedSha256) && missing.derivedSha256!==n.sha256 &&
    missing.derivedTimeBasis==='verified-derived-file-presentation' && missing.status===200 && missing.playable===false &&
    missing.seekAvailable===false && missing.playbackUrl==='' && missing.reason==='media-unavailable' &&
    missing.state==='unavailable' && missing.requested.length===0,'wrong missing original or replacement');
  assert(x.issued.length===8 && x.elapsedMs>=0 && x.elapsedMs<300000 && x.request===x.valid.seekUrl && x.method==='GET' &&
    x.hitId===hit(30) && x.status===410 && x.error==='search-snapshot-expired' && x.state==='expired' &&
    x.message==='These results expired. Run the search again.' && x.plays===0 && x.media.length===0,'wrong search eviction');
  assert(e.logout===401 && recovery.href==='/ops/search' && recovery.label==='Reopen with current permissions' &&
    /Access changed or could not be verified/.test(recovery.warning) && /^en(?:-|$)/.test(recovery.language),'wrong search logout');
  assert(q.stale.aborted && q.stale.lateMediaRequests===0 && q.left.paused && q.left.noSource,'stale search media');
  for(const released of [q.closed,q.switched,q.filtered,x.returned])
    assert.deepEqual(released,{removed:true,paused:true,noSource:true},'unreleased search video');
  assert.deepEqual(q.captures.map(r=>[r.width,r.language,r.theme]),[[1600,'ko','light'],[320,'ko','dark'],
    [390,'en','light'],[760,'ko','light'],[1180,'en','dark'],[1600,'en','dark']],'wrong search layouts');
  assert(q.captures.every(r=>hashPattern.test(r.sha256) && r.file===['search',r.width,r.language,r.theme].join('-')+'.png'));
  for(const capture of q.captures)assertDetailBounds(capture.bounds,capture.width);
  assert(other.normal.role==='viewer' && other.normal.routeStatus===403 && other.boundary.noPlayer && other.boundary.noSearchData);
  assert.deepEqual(other.error,[route,route+'/seek',media].map(path=>({path,status:403})),'wrong viewer refusal');
  verifySearchExpiry(s.expiryLog,e,filter);
}

function verifySearchExpiry(raw,{expiry:x,logout,recovery},filter){
  assert(raw?.length && String(raw).endsWith('\n'),'missing expiry transcript');
  const events=String(raw).trimEnd().split('\n').map(line=>JSON.parse(line)),seen=new Map();
  for(const {stage,at,...record} of events){
    assert(!seen.has(stage) && Number.isFinite(Date.parse(at)),'duplicate or undated search phase');
    seen.set(stage,record);
  }
  // DOM·요소 반환과 HTTP 본문 완료는 서로 독립이지만 재검색은 둘 다 끝난 뒤다.
  const stages=[...seen.keys()];
  assert(stages[0]==='boundary' && stages.indexOf('response')<stages.indexOf('body'),'wrong expiry order');
  assert.deepEqual(stages.slice(1,5).sort(),['body','dom','response','returned']);
  assert.deepEqual(stages.slice(5),['requery','replacement-requests','replacement-playback','logout','logout-seek','logout-dom']);
  const take=(stage,fields)=>assert.deepEqual(seen.get(stage),fields,'wrong search '+stage);
  const {snapshotId,hitId,issued,valid,request,method,status,elapsedMs,bodySha256}=x;
  take('boundary',{snapshotId,hitId,issued,valid});take('response',{request,method,status,elapsedMs});
  const {base64}=seen.get('body'),body=Buffer.from(base64,'base64');
  take('body',{state:'received',transport:'finished',bodySha256,base64:body.toString('base64')});
  assert.equal(digest(body),bodySha256,'wrong expiry bytes');
  assert.deepEqual(JSON.parse(body),{error:x.error},'wrong expiry reason');
  take('dom',{phase:x.state,message:x.message,selected:hitId,videos:0});take('returned',x.returned);
  take('requery',{query:filter,snapshotId:x.nextSnapshotId,hitId,details:0});
  take('replacement-requests',{seeks:[valid.seekUrl],media:[]});take('replacement-playback',{plays:0});
  take('logout',{status:302});take('logout-seek',{status:logout});take('logout-dom',{...recovery,restricted:0,leaksSegment:false});
}

// 회차별 같은 화면의 수명과 전체 화면의 직렬 실행을 분리해 확인한다.
export function durationScreenEnd(features,previousEnd){
  assert.deepEqual(Object.keys(features).sort(),[...screenOrder].sort(),'wrong screen suite');
  let end=previousEnd??'0';
  for(const key of screenOrder){
    const {startNs,finishNs}=features[key];
    assert([startNs,finishNs].every(t=>typeof t==='string' && /^[1-9]\d*$/.test(t)) &&
      BigInt(startNs)>BigInt(end) && BigInt(finishNs)>BigInt(startNs),'screen time overlap: '+key);
    end=finishNs;
  }
  return end;
}

export function readDurationScreen(id,c,summary,previous,owners,read,files){
  const key=screenDurationOwner(id);
  if(!key)return;
  const s=c.screens,owned=summary.durationScreens,identity=owned?.identity,cleanup=owned?.cleanup;
  assert(identity && Object.entries(identity).every(([k,v])=>isDeepStrictEqual(s?.[k],v)) && s.primaryPid===c.pid &&
    s.pid!==c.pid && s.httpPort!==c.port && s.iteration===c.iteration && s.invocation===c.invocation &&
    hashPattern.test(s.binarySha256) && hashPattern.test(s.recordingSha256) && cleanup?.status==='PASS' && cleanup.serversStopped &&
    cleanup.portsClean && cleanup.temporaryArtifactsRemoved && cleanup.runtimeEvidence && !cleanup.fixtureMode &&
    cleanup.serverExit?.exitCode===0 && cleanup.serverExit.signalCode===null,'missing fixed screen runtime or cleanup');
  if(key==='VMS-TIMELINE' || key==='VMS-SEARCH-DETAIL' || key==='VMS-EVIDENCE'){
    assert(identity.timeline?.mixed?.segment===identity.segment && identity.timeline?.mixed?.sha256===identity.recordingSha256 &&
      identity.timeline?.anchor===identity.anchor && identity.timeline?.channelId==='9002','missing screen recording identity');
  }
  const proc=cleanup.measurement?.processes?.[0];
  assert(proc?.pid===s.pid && proc.aliveBefore && !proc.aliveAfter && [s.httpPort,s.rtspPort].every(port=>proc.ownedPorts.includes(port) &&
    cleanup.measurement.ports.some(p=>p.port===port && p.bindableAfter && p.listenerPidsAfter.length===0)),'foreign screen runtime');
  const feature=s.features[key],file='measurements/soak-'+c.iteration+'-va-events-'+key+'.json',raw=read(file);
  assert(raw && digest(raw)===feature.rawSha256 && files.get(file)===feature.rawSha256,'screen original differs');
  const idle={aliases:0,peers:0,sessions:0,resources:0,taps:0};
  assert.deepEqual(feature.before,idle);assert.deepEqual(feature.after,idle);
  assert.deepEqual(s.beforeSeeds,previous?.screen?.afterSeeds??[]);
  assert.equal(s.afterSeeds.length,s.beforeSeeds.length+4);
  assert.deepEqual(s.afterSeeds.slice(0,s.beforeSeeds.length),s.beforeSeeds);
  assert(c.iteration===1 ? !previous?.screen : previous?.screen?.cycleFinishNs,'missing preceding screen cycle');
  const cycleFinishNs=durationScreenEnd(s.features,previous?.screen?.cycleFinishNs);
  const rows=JSON.parse(raw);
  const expiryLog=key==='VMS-SEARCH-DETAIL'?rows[0].error.expiryLog:undefined;
  compareDurationScreenCases(id,rows,{...s,expiryLog,primaryHttpPort:c.port,primaryRtspPort:summary.ports.rtsp},owners);
  return {cycleFinishNs,afterSeeds:s.afterSeeds,startNs:previous?.screen?.startNs??feature.startNs,finishNs:feature.finishNs};
}

function durationProducer(id){
  if(screenDurationOwner(id))return 'owned duration screen '+screenDurationOwner(id);
  switch(id){
    case 'RULE-035':
    case 'RULE-036':
    case 'RULE-037':
    case 'RULE-039': return 'saved rule and advancing owned tracker tap';
    case 'MEDIA-003': return 'owned WHEP offer, rejection, ICE and retirement';
    case 'EVT-059': return 'same archive, fresh 42-event encoding and return';
    case 'MEDIA-001': return 'decoded RTSP frames and session return';
    case 'LAB-015':
    case 'LAB-020': return 'source and owned tap SSE progression';
    case 'LAB-016': return 'owned WebSocket controls, progression and retirement';
    case 'MEDIA-016':
    case 'MEDIA-018':
    case 'MEDIA-019':
    case 'MEDIA-020':
    case 'SAFE-009': return 'H264 and metadata on the same negotiated peer';
    case 'SAFE-014': return 'accepted POST order and concurrent recovery video';
    case 'VMS-ACCEPTANCE': return 'supervised phases and cleanup';
    case 'SRC-012':
    case 'EVT-003': return 'GET /ops/api/source-health';
    case 'EVT-001': return 'GET /ops/api/runtime/status';
    case 'EVT-006': return 'GET /lab/analysis/event-storage/status';
    case 'MEDIA-002':
    case 'MEDIA-008': return 'owned WebRTC offer, ICE and retirement';
    case 'EVT-002': return 'GET /lab/runtime/status';
    case 'EVT-024': return 'runtime-idle drift';
    case 'CLIENT-019': return 'va-events decoding and runtime-idle';
    case 'OPS-168': return 'iteration order and duration';
    case 'OPS-179':
    case 'SAFE-201': return 'supervised phases and cleanup';
    default: return null;
  }
}

export function compareTransportCycle(id,c,summary,owners,previous){
  if(['RULE-035','RULE-036','RULE-037','RULE-039'].includes(id)){
    const proof=c.trackingPolicies, doc=proof?.rule;
    assert(proof?.before?.length===2 && proof.before.every(v=>hashPattern.test(v)) &&
      isDeepStrictEqual(proof.before,proof.after) && doc?.deleted===200 && doc.absent===404 &&
      /^\d+$/.test(doc.id) && !owners.has('template/'+doc.id),'missing rule restoration or fresh template');
    owners.add('template/'+doc.id);
    assert(proof.policies?.length===3,'missing tracker policy trials');
    for(const [i,entry] of proof.policies.entries()){
      const tracker=['lite','kalman-lite','bytetrack'][i],reid=i===2?'assist':'off';
      assert(entry.iteration===c.iteration && entry.template===doc.id && /^\d+$/.test(entry.vaRule) &&
        message(entry.tap.id) && !owners.has('va/'+entry.vaRule) && !owners.has('tap/'+entry.tap.id) &&
        entry.deleted===200 && entry.absent===404 && entry.tap.deleted===200 && entry.tap.absent===404,
        'missing owned tracker closure');
      owners.add('va/'+entry.vaRule);owners.add('tap/'+entry.tap.id);
      assert(isDeepStrictEqual(entry.saved,{tracker,reid}) && entry.effective?.tracker===tracker &&
        entry.effective.effectiveTracker===tracker && entry.effective.reid===reid,'tracker selection differs');
      const [a,b]=entry.samples;
      assert(entry.samples.length===2 && [a,b].every(s=>['decodedFrames','analyzedPackets','totalTracks']
        .every(key=>Number.isSafeInteger(s[key]) && s[key]>0)) && b.decodedFrames>a.decodedFrames &&
        b.analyzedPackets>a.analyzedPackets,'missing tracker progression');
      if(id==='RULE-039' && reid==='assist')assert(Number.isSafeInteger(b.appearanceProfiles) &&
        b.appearanceProfiles>0,'missing appearance observations');
    }
    return;
  }
  if(id==='MEDIA-001'){
    const rtsp=c.rtsp,v=rtsp?.sample;
    assert(rtsp?.httpPort===c.port && rtsp.rtspPort===summary.ports?.rtsp && rtsp.httpPort===summary.ports.http &&
      rtsp.iteration===c.iteration && v?.file==='imports/va_tracking_event_1280x720_30fps_h264.mp4' &&
      v.transport==='tcp','foreign RTSP cycle');
    const raw=Buffer.from(v.framehashBase64,'base64');
    assert.equal(digest(raw),v.framehashSha256);
    const rows=raw.toString().split('\n').filter(line=>/^\d+,/.test(line.trim())).map(line=>line.split(',').map(s=>s.trim()));
    assert(rows.length===3 && rows.every(([stream,dts,pts,duration,bytes,hash],i)=>
      stream==='0' && [dts,pts,duration,bytes].every(n=>/^-?\d+$/.test(n) && Number.isSafeInteger(Number(n))) &&
      Number(bytes)>0 && hashPattern.test(hash) && (!i || Number(pts)>Number(rows[i-1][2]))) &&
      new Set(rows.map(row=>row[5])).size>=2,'RTSP decoded frames did not advance');
    assert(v.lifecycle?.owner==='rtsp-'+c.iteration && v.lifecycle.samples?.at(-1)?.idle===true &&
      ['activeSessions','resourceActiveSessions','httpEgressSessions','activeAnalysisTaps','registryActiveStreams','resourceActiveStreams']
        .every(k=>v.lifecycle.samples.at(-1)[k]===0),'RTSP resources retained');
    const {elapsedMs,...last}=v.countersSeen.at(-1);
    assert(Number.isFinite(elapsedMs) && elapsedMs>=0 && elapsedMs<=9000);
    assert.deepEqual(last,v.returned);
    for(const [k,increment] of [['rtspEgressSessionStartedCount',1],['rtspEgressSessionDestroyedCount',1],['rtspAppsrcPushOkCount',3]]){
      assert(Number.isSafeInteger(v.before[k]) && Number.isSafeInteger(v.returned[k]) &&
        v.before[k]>=(previous?.rtsp?.[k]??0) && (increment===1?v.returned[k]===v.before[k]+1:v.returned[k]>=v.before[k]+3),
        'RTSP cumulative progress or return differs');
    }
    return;
  }
  if(['LAB-015','LAB-020'].includes(id)){
    const sse=c.sse;
    assert(sse?.deleted===200 && sse.absent===404,'missing SSE tap retirement');
    assert(sse.file?.route==='/lab/analysis/metadata/stream' &&
      /^\/lab\/analysis\/taps\/[A-Za-z0-9_-]+\/metadata\/stream$/.test(sse.tap?.route),'foreign SSE stream');
    assert(!owners.has(sse.tap.route),'reused SSE owner');
    owners.add(sse.tap.route);
    for(const {samples} of [sse.file,sse.tap]){
      assert(samples?.length===2 && samples.every(v=>v.schema==='media-server.va.runtime-metadata.v1' &&
        hashPattern.test(v.sha256) && [v.frameId,v.pts].every(n=>Number.isSafeInteger(n) && n>=0)) &&
        hashPattern.test(samples[0].stream) && samples[1].stream===samples[0].stream &&
        samples[1].sha256!==samples[0].sha256 && samples[1].frameId>samples[0].frameId && samples[1].pts>samples[0].pts,
        'missing SSE stream progress');
    }
    return;
  }
  if(!['MEDIA-003','MEDIA-016','MEDIA-018','MEDIA-019','MEDIA-020','SAFE-009','LAB-016'].includes(id))return;
  const command=id==='LAB-016'?'verify-ws-metadata':'verify-webrtc-va-metadata';
  const rows=c.transports?.filter(r=>r.command===command);
  assert(rows?.length===1 && rows[0].httpBase==='http://127.0.0.1:'+c.port &&
    rows[0].inputSha256===digest('sample_h264.mp4'),'missing cycle media transport');
  const sample=rows[0].observed;
  const owner=id==='LAB-016'?sample.target:sample.ownerSha256;
  assert((id==='LAB-016'?message(owner):hashPattern.test(owner)) && !owners.has(owner),'foreign or repeated transport owner');
  owners.add(owner);
  if(id==='MEDIA-003'){
    const w=sample.whep;
    assert(w?.file==='sample_h264_video_only.mp4' && [w.owner,w.offerSha256,w.answerSha256].every(v=>hashPattern.test(v)) &&
      !owners.has(w.owner) && w.offerSha256!==w.answerSha256 && Number.isSafeInteger(w.offer?.payload) &&
      w.offer.payload>=0 && w.offer.payload<=127 && message(w.offer.mid) && w.created===201 && w.malformed===400 &&
      [w.before,w.after].every(n=>Number.isSafeInteger(n) && n>=0) && w.deleted===200 && w.repeated===404,
      'missing owned WHEP negotiation or return');
    owners.add(w.owner);
    return;
  }
  // 회차별 제품 세션의 순서와 고유성은 durationSamples에서 봉인된 시작 기록으로 확인한다.
  if(id==='SAFE-009'){
    checkTransport(command,rows);
    assert(sample.trackKinds?.includes('video'),'missing received video track');
  }else checkMediaCondition(id,'normal',rows);
  if(id==='MEDIA-018' || id==='MEDIA-020'){
    const probe=sample.isolation.probe;
    assert(!owners.has(probe.ownerSha256) && probe.iteration===c.iteration && probe.invocation===c.invocation &&
      probe.pid===c.pid && BigInt(probe.startedNs)>BigInt(c.state.monotonicNs) &&
      BigInt(probe.returnedNs)-BigInt(probe.startedNs)===BigInt(probe.childNs) &&
      BigInt(probe.returnedNs)<BigInt(c.encoding.begin),'foreign or repeated receiver cycle');
    owners.add(probe.ownerSha256);
  }
  if(id==='LAB-016')assert(sample.retiredStatus===404 && hashPattern.test(sample.first.stream) &&
    sample.selected.stream===sample.first.stream,'WS owner drift or tap retained');
  else {
    const pt=sample.videoPayloadType;
    assert(Number.isSafeInteger(pt) && pt>=0 && pt<=127 && sample.offerH264Pts?.includes(pt) &&
      sample.answerH264Pts?.includes(pt),'received H264 PT was not negotiated');
    assert(sample.missingAnswer?.status===404 && sample.missingAnswer.error==='unknown session' &&
      sample.emptyAnswer?.status===400 && sample.emptyAnswer.error==='failed to parse remote SDP answer',
      'missing rejected SDP before valid negotiation');
    assert(sample.metadataSequenceFirst>0 && sample.metadataSequenceLast>sample.metadataSequenceFirst &&
    sample.metadataMessageCount>=2,'missing continuing DataChannel delivery');
  }
}

// 회차마다 직전 회수 상태 → 새 세션 → 원래 VA/POST/복구/마스킹 → 같은 프로세스의 반환을 연결한다.
// 개발 인증을 끈 반복 부하의 기본 File Source 1이다. 권한과 dashboard 표시는 같은 후보의 기능 영수증이 맡는다.
function cycleHealth(c,previous){
  const {role,before,after}=c.sourceHealth??{},route='/ops/api/source-health';
  assert(role==='development-off' && after?.method==='GET' && after.route===route && after.status===200,'wrong source health role or return');
  let checked=previous?.checked??-1;
  for(const [sample,sha] of [[before,c.requests[2].sha256],[after,after.sha256]]){
    assert(typeof sample?.raw==='string'&&digest(sample.raw)===sha&&/^[1-9]\d*$/.test(sample.monotonicNs),'unsealed source health');
    const doc=JSON.parse(sample.raw),rows=doc.sourceHealth;
    assert(doc.status==='source-health'&&doc.ok===true&&doc.schema==='media-server.ops.source-health.v1'&&
      Array.isArray(rows)&&rows.length===doc.summary.total&&new Set(rows.map(r=>r.sourceId)).size===rows.length,'invalid source list');
    // FormatUnixMsUtc의 동일한 스냅샷 시각을 확인한 뒤에만 이전 측정과 진척을 비교한다.
    const stamp=doc.generatedAt;
    assert(typeof stamp==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(stamp)&&
      Number.isFinite(Date.parse(stamp))&&new Date(stamp).toISOString()===stamp&&rows.every(row=>row.checkedAt===stamp),
      'different source health snapshot');
    const target=rows.find(r=>r.sourceId==='1');
    const reasons={live:['receiving'],connecting:['initializing','no-egress-session'],stale:['last-frame-aged','metadata-aged'],
      offline:['unreachable','no-subscriber']};
    assert(target&&reasons[target.status]?.includes(target.reason)&&Date.parse(target.checkedAt)>checked,'wrong or stale source health');
    checked=Date.parse(target.checkedAt);
    const counts={total:rows.length,live:0,connecting:0,stale:0,offline:0,unknown:0};
    for(const row of rows){assert(Object.hasOwn(counts,row.status)&&row.status!=='total');counts[row.status]++;}
    assert.deepEqual(doc.summary,counts);
    if(sample===before)assert.deepEqual(c.state.health,counts);
  }
  assert(BigInt(c.startedNs)<BigInt(before.monotonicNs)&&BigInt(before.monotonicNs)<BigInt(c.state.monotonicNs)&&
    BigInt(c.state.monotonicNs)<BigInt(after.monotonicNs)&&BigInt(after.monotonicNs)<BigInt(c.finishedNs),'wrong health observation order');
  return checked;
}

function compareCycle(read,files,summary,row,iteration,owners,previous,id){
  const c=row.observed.cycle;
  assert(c && c.invocation===row.invocationId && c.iteration===iteration &&
    row.sourceSha256.cycle===digest(JSON.stringify(c)),'foreign or missing operation cycle');
  const {pid,port,state:s,session}=c;
  assert(pid===summary.storageEvidence?.pid && Number.isSafeInteger(pid) && pid>1 &&
    Number.isSafeInteger(port) && port>0 && port<65536 && (!previous || previous.port===port),'changed cycle owner');
  const routes=['/lab/runtime/status','/ops/api/runtime/status','/ops/api/source-health',
    '/lab/analysis/event-post/status','/lab/analysis/event-storage/status'];
  assert(c.requests?.length===routes.length && routes.every((route,i)=>{
    const r=c.requests[i];
    return r.method==='GET' && r.route===route && r.status===200 && hashPattern.test(r.sha256) &&
      r.sha256===s?.responseSha256?.[route];
  }),'missing targeted status readback');
  const {verifyHandoff}=loadOperator('../../test/vms/events_browser.mjs');
  const ownersExpected=iteration===1 ? ['integrated-smoke', ...(summary.delegatedSteps.some(
    r=>r.name==='external-turn-hard-gate' && r.result==='pass')?['external-turn-hard-gate']:[])] : [];
  assert.deepEqual((c.handoffs??[]).map(h=>h.owner),ownersExpected,'missing duration handoff');
  for(const proof of c.handoffs??[])verifyHandoff(proof,proof.owner,pid,'http://127.0.0.1:'+port,c.invocation);
  assert(c.entry?.length===2,'missing cycle entry');
  let prior=c.startedNs;
  for(const [index,entry] of c.entry.entries()){
    const life=entry.sourceLifecycle;
    assert(entry.pid===pid && entry.invocation===c.invocation && entry.port===port && entry.http===200 &&
      entry.route===routes[index] && entry.sha256===c.requests[index].sha256 &&
      BigInt(entry.monotonicNs)>BigInt(prior) && BigInt(entry.monotonicNs)<BigInt(s.monotonicNs) &&
      life.idle===true && ['activeSessions','resourceActiveSessions','resourceActiveStreams','registryActiveStreams',
        'activeAnalysisTaps','clientSessionAliases','httpEgressSessions','whipPublishSessions',
        'activePublishSources','activeMetadataClients'].every(k=>life[k]===0),'invalid immediate cycle entry');
    prior=entry.monotonicNs;
    for(const key of ['sharedStreamSubscriberAddedCount','sharedStreamSubscriberRemovedCount','analysisTapCreatedCount',
        'analysisTapAttachedCount','analysisTapDetachedCount']){
      assert(Number.isSafeInteger(entry.debugCounters[key]) && entry.debugCounters[key]===s.lab.activity[key] &&
        (iteration!==1 || entry.debugCounters[key]===c.handoffs.at(-1).samples.at(-1).activity[key]),'inconsistent cycle counters');
    }
  }
  assert.deepEqual(s.lab,s.ops,'different runtime projections');
  const idle=s.lab?.sessions;
  assert(['activeSessions','resourceActiveSessions','registryActiveStreams','resourceActiveStreams','activeAnalysisTaps']
    .every(k=>idle?.[k]===0) && s.lab.http?.egressSessions===0 && s.lab.http?.publishSessions===0,
    'sessions active at cycle boundary');
  const counts=['total','live','connecting','stale','offline','unknown'].map(k=>s.health?.[k]);
  assert(counts.every(n=>Number.isSafeInteger(n) && n>=0) &&
    counts[0]===counts.slice(1).reduce((x,y)=>x+y,0),'source state totals differ');
  assertOwnedSession(session,owners);
  const file='storage/idle-'+iteration+'.json',raw=read(file);
  assert(raw && files.get(file)===digest(raw) && summary.storageEvidence.hashes[file.slice(8)]===digest(raw),
    'missing cycle return');
  const end=readMonotonicSample(raw);
  assert(end.pid===pid && [c.startedNs,s.monotonicNs,c.finishedNs].every(t=>/^[1-9]\d*$/.test(t)) &&
    BigInt(c.startedNs)>BigInt(previous?.time??0) && BigInt(c.startedNs)<BigInt(s.monotonicNs) &&
    BigInt(s.monotonicNs)<BigInt(c.finishedNs) && BigInt(c.finishedNs)<BigInt(end.monotonicNs),
    'repeated or out of order cycle');
  const storage=end['event-storage'],post=end['event-post'];
  for(const [before,after,last,field] of [[s.storage,storage,previous?.storage,'enqueuedCount'],
    [s.post,post,previous?.post,'sentCount']]){
    assert(before?.enabled===true && after?.enabled===true &&
      [before[field],after[field]].every(v=>Number.isSafeInteger(v) && v>=0) &&
      before[field]>=(last?.[field]??0) && after[field]>before[field],'missing per-cycle storage or POST progress');
  }
  assert([s.storage,storage].every(v=>v.failedCount===0 && v.writeFailedCount===0 && v.droppedCount===0 &&
    Number.isSafeInteger(v.storedCount) && v.storedCount>=0 && v.storedCount<=v.enqueuedCount) &&
    storage.storedCount>=s.storage.storedCount && s.storage.storedCount>=(previous?.storage.storedCount??0),
    'inconsistent cumulative storage');
  if(id==='EVT-059'){
    const file='measurements/integrated-smoke.json',src=read(file);
    assert(src && files.get(file)===digest(src),'missing integrated clip owner');
    const primary=JSON.parse(src);
    assert(primary.invocationId===c.invocation && primary.step==='integrated-smoke' && primary.fixture===false,
      'foreign integrated clip owner');
    const trial=c.encoding,clip=trial?.eventClip,base=primary.observed.eventClip;
    assert(trial?.invocation===c.invocation && trial.iteration===iteration && trial.primaryPid===pid &&
      BigInt(trial.begin)>BigInt(s.monotonicNs) && BigInt(trial.returned)>BigInt(trial.begin) &&
      BigInt(c.finishedNs)>BigInt(trial.returned),'missing ordered clip operation');
    assertClipSeries(clip,true);
    assert(['sourceSha256','binarySha256','archiveSha256'].every(k=>clip[k]===base[k]),'different clip runtime');
    for(const [i,r] of clip.events.entries()){
      assert(r.manifestSha256!==base.events[i].manifestSha256 && !owners.has(r.manifestSha256),'reused clip sample');
      owners.add(r.manifestSha256);
    }
  }
  compareTransportCycle(id,c,summary,owners,previous);
  const screen=readDurationScreen(id,c,summary,previous,owners,read,files);
  const checked=id==='SRC-012'?cycleHealth(c,previous):undefined;
  return {time:end.monotonicNs,port,storage,post,rtsp:c.rtsp?.sample?.returned,screen,checked};
}

// 연속 부하의 공통 원본이다. 기능별 조작·독립 판정이나 같은 후보의 기준 동작을 대체하지 않는다.
export function compareDurationDelivery(row,summary,read,files,owners){
  const dir=row.observed.deliveryDirectory;
  assert(/^media_server_evtpost-[0-9]+-[0-9]+\.[A-Za-z0-9]+$/.test(dir) && !owners.has(dir),'foreign recovery case');
  owners.add(dir);
  const raw=(file,sha)=>{
    const name=dir+'/'+file,bytes=read(name);
    assert(bytes && digest(bytes)===files.get(name) && (!sha || files.get(name)===sha),'unsealed delivery source');
    return bytes;
  };
  assert.equal(raw('case.txt',row.sourceSha256.case).toString(),row.step+'\n');
  const step=JSON.parse(raw('summary.json',row.sourceSha256.summary)),binding=JSON.parse(raw('delivery-binding.json'));
  assert(step.receivedCount===row.observed.receivedCount && binding.receipts.length===step.receivedCount &&
    binding.requests.length>0 && binding.errors.length===0 && step.httpBase==='http://127.0.0.1:'+summary.ports.http);
  // 감독기가 결속한 요청과 수신 자료에서 기능의 접수 순서와 복구 구간을 읽는다.
  const wire=raw('received.ndjson').toString().trim().split('\n').map(line=>JSON.parse(line));
  const responses=new Map(raw('received.ndjson.responses').toString().trim().split('\n').map(line=>{
    const r=JSON.parse(line);return [r.eventId,r];
  }));
  const owner=dir.slice('media_server_'.length).split('.')[0];
  let previous=[0,0];
  assert.equal(wire.length,binding.receipts.length);
  for(const [i,r] of binding.receipts.entries()){
    const request=binding.requests.indexOf(r.requestIds[0])+1,body=JSON.parse(wire[i].body);
    assert(r.requestIds.length===1 && request>0 && r.requestIds[0]===owner+'-dispatch-'+request && r.eventIndex>0 &&
      (request>previous[0] || request===previous[0] && r.eventIndex>previous[1]) && r.receivedOrdinal===i+1 &&
      r.eventId===body.eventId && !owners.has(r.eventId) && r.receivedMs===wire[i].receivedMs && body.timestampMs<=r.receivedMs &&
      wire[i].path===r.endpoint && r.ruleId===String(body.rule.id) && r.pts===body.source.pts &&
      responses.get(r.eventId)?.httpStatus===r.httpStatus && !r.responseError,'foreign or reordered accepted event');
    const meta=JSON.parse(raw('dispatch-'+request+'.json')),sent=JSON.parse(raw('dispatch-'+request+'.body'));
    const e=sent.events[r.eventIndex-1],src=sent.result;
    assert(meta.case===row.step && meta.requestId===r.requestIds[0] && meta.startedMs<=body.timestampMs && body.timestampMs<=meta.endedMs &&
      src.sourceKey===body.source.key && src.context.clientId===body.source.clientId && src.pts===body.source.pts &&
      String(e?.ruleId)===r.ruleId && e.object.trackId===body.object.trackId && e.object.classId===body.object.classId &&
      e.object.label===body.object.class && new URL(e.action.post.url).pathname===r.endpoint,'wrong accepted payload');
    owners.add(r.eventId);previous=[request,r.eventIndex];
    if(step.mode==='recovery')assert(r.endpoint==='/flaky' && r.httpStatus===(i<3?500:204),'wrong recovery sequence');
    else assert(step.mode==='schema' && (r.endpoint==='/fail' && r.httpStatus===500 || r.endpoint==='/event' && r.httpStatus===204));
  }
  if(step.mode==='schema'){
    assert(new Set(binding.receipts.map(r=>r.endpoint)).size===2 && row.observed.after.suppressedCount>row.observed.before.suppressedCount);
    return;
  }
  const m=step.recoveryMedia,rs=binding.receipts;
  assert(step.file==='imports/va_tracking_event_1280x720_30fps_h264.mp4' && rs.length>=4 && m?.case===row.step && m.invocation===row.invocationId && m.pid===summary.storageEvidence.pid &&
    m.port===summary.ports.rtsp && m.decoded===72 && m.frames.length===4,'missing concurrent recovery video');
  const [a,first,second,b]=m.frames,held=responses.get(rs[0].eventId);
  assert(held.httpStatus===500 && Number.isSafeInteger(held.sentMs) && a.frame<first.frame && first.frame<second.frame &&
    second.frame<b.frame && first.sha256!==second.sha256 && rs[0].receivedMs<first.savedMs &&
    first.savedMs<second.savedMs && second.savedMs<=held.sentMs && held.sentMs<b.savedMs,
    'missing decoder progress during failed POST');
  assert.deepEqual(held.heldFrames,[first,second].map(({frame,savedMs,sha256})=>({frame,savedMs,sha256})),
    'held frame differs from response window');
  assert(a.savedMs<Math.min(...rs.map(r=>r.receivedMs)) && b.savedMs>Math.max(...rs.map(r=>r.receivedMs)) &&
    a.frame<b.frame && a.sha256!==b.sha256,'video does not cross failed and recovered deliveries');
  for(const f of m.frames){
    assert(Number.isInteger(f.frame) && f.frame>0 && f.frame<=m.decoded);
    const bytes=raw('media/'+String(f.frame).padStart(3,'0')+'.jpg',f.sha256);
    assert(bytes.length===f.bytes && bytes[0]===255 && bytes[1]===216 && bytes.at(-2)===255 && bytes.at(-1)===217);
  }
}

function durationSamples(read,files,invocation,summary,id,videoStarts){
  assert(summary?.iterationEvidence?.ledger && Array.isArray(summary.delegatedSteps),'missing sealed iteration ledger');
  const steps=summary.delegatedSteps,ledger=summary.iterationEvidence.ledger;
  assert.deepEqual(validateIterationLedger(ledger,steps),[]);
  assert(message(invocation) && steps.filter(s=>s.name==='main-runtime-idle' && s.result==='pass').length===1,
    'missing final runtime return');
  const idle=[],owners=new Set();
  const receiver=id==='MEDIA-018' || id==='MEDIA-020';
  const starts=id==='SAFE-009' || receiver?videoStarts?.():undefined;
  const failures=receiver?videoStarts('writeErrors'):undefined;
  let previousStart=-1;
  let previous;
  assert(ledger.iterations.length>=2 && summary.storageEvidence?.cycles===ledger.iterations.length,'missing repeated cycle count');
  for(const iteration of ledger.iterations)for(const {caseId:name,result} of iteration.cases){
    assert.equal(result,'pass','incomplete load phase');
    if(name.endsWith('-runtime-idle')){idle.push(name);continue;}
    const file='measurements/'+name+'.json',raw=read(file);
    assert(raw && digest(raw)===files.get(file),'missing sealed load measurement '+name);
    const row=JSON.parse(raw),v=row.observed;
    assert(row.schema==='media-server.longrun-step-measurements.v1' && row.invocationId===invocation &&
      row.fixture===false && row.step===name && hashPattern.test(row.sourceSha256.stdout),'foreign duration sample');
    if(name.endsWith('-va-events')){
      previous=compareCycle(read,files,summary,row,iteration.iteration,owners,previous,id);
      if(receiver || id==='SAFE-009'){
        const sample=v.cycle.transports.find(t=>t.command==='verify-webrtc-va-metadata').observed;
        const matches=starts?.filter(item=>item.session===sample.ownerSha256);
        assert(matches?.length===1 && hashPattern.test(matches[0].track) && hashPattern.test(matches[0].line) &&
          starts.indexOf(matches[0])>previousStart,'missing, repeated or reordered product video track');
        previousStart=starts.indexOf(matches[0]);
        if(receiver){
          const probe=sample.isolation.probe;
          const track=starts.filter(item=>item.session===probe.ownerSha256);
          assert(track.length===1 && starts.indexOf(track[0])>previousStart,'missing or reordered receiver track');
          previousStart=starts.indexOf(track[0]);
          assert.deepEqual(probe.writeErrors,failures.filter(e=>e.session===probe.ownerSha256),
            'unbound receiver failure trace');
        }
      }
      assert(v.tracking.decodedFrames>0 && v.analyzedPackets>0,'no decoding or analysis progress');
      assert(v.directions.edge===0 && [v.directions.left,v.directions.right].every(side=>
        side.forward>0 && side.reverse>0 && side.any===side.forward+side.reverse),'missing direction controls');
    }else if(name.endsWith('-redaction')){
      assert(v.fail===0 && v.overlay.decodedFrames>0 && v.overlay.analyzedPackets>0 &&
        v.overlay.jpegBytes>0 && v.liveSeconds>0 && hashPattern.test(row.sourceSha256.live),'missing live overlay');
    }else{
      assert(hashPattern.test(row.sourceSha256.summary) && hashPattern.test(row.sourceSha256.case) &&
        v.receivedCount>0 && v.after.sentCount>v.before.sentCount,'missing actual POST delivery');
      if(id==='SAFE-014')compareDurationDelivery(row,summary,read,files,owners);
      if(name.endsWith('-recovery'))assert(v.flakyReceived>=4 && v.after.failedCount>v.before.failedCount,
        'missing failed delivery before recovery');
      else assert(hashPattern.test(v.schemaSha256),'missing schema observation');
    }
  }
  if(previous?.screen)assert(BigInt(previous.screen.finishNs)-BigInt(previous.screen.startNs)>=
    BigInt(summary.durationMinutes)*60_000_000_000n,'screen observations do not span requested duration');
  return [...idle,'main-runtime-idle'];
}

// 서버 준비 문구나 PID 대신 각 API의 응답과 부작용을 보존한 행을 읽는다.
function gateRecords(sources,measured,assigned){
  const rows=[];
  for(const [i,source] of sources.entries()){
    if(!assigned.has(source) || !/-(ops-source-registry-api|v390-review4-lab-core-api)\.log$/.test(source.file))continue;
    for(const line of String(measured[i]).split(/\r?\n/)){
      if(!line.startsWith('{'))continue;
      const row=JSON.parse(line);
      if(row.method || row.vlmBundle || row.roleWindow || row.resolutionLifecycle || row.effects || row.command || row.bulkStage || row.bulkOperation ||
        row.managedPost || row.incidentRecovery || row.bundleAsset || row.activeTapAssets || row.comparedProjection ||
        row.viewerDenied || row.query || row.selected || row.reviewAction || row.draftSelection || row.evidenceAccess || row.durationObservations || row.signaling || row.playback)rows.push(row);
    }
  }
  return rows;
}

// 공식 안정화에서는 같은 후보의 실제 화면과 별도로 서버 측 전제나 경계의 원본이 필요하다.
// 화면 조작이 여러 개인 경우에도 정상·오류·경계마다 모든 조작을 원래 순서대로 읽는다.
const accountScreens=new Set(['AUTH-026','AUTH-030','AUTH-033']);
const intakeGate='v280-evidence-intake-field-readiness';
const tapLifecycle=new Set(['LAB-018','LAB-019']);
const intakeScreens=new Set(['RULE-104','SRC-032']);
const diagnosticScreens=new Set(['SRC-032','UI-076','UI-078','SAFE-129']);
const sourceScreens=new Set(['SRC-002','SRC-003','SRC-004','SRC-005','SRC-007','SRC-021','SRC-022']);
const pairedScreens=new Set([...sourceScreens,'VMS-LIVE','VMS-CHANNELS','VMS-RULES','VMS-TIMELINE',
  'VMS-EVENTS','VMS-SEARCH','VMS-SEARCH-DETAIL','VMS-REVIEW','VMS-EVIDENCE','VMS-INTEGRATIONS',
  'VMS-CLIENT-DASHBOARD','VMS-OPS-DASHBOARD']);
function screenConditions(def,area){
  return area==='stabilization' && (pairedScreens.has(def.id) || diagnosticScreens.has(def.id))?['error','boundary']:uiOwnedConditions(def);
}

// 단순 GET의 의미는 동일 후보 UI 조작이 소유한다. 안정화에는 그 역할·화면이 실제로
// 관측된 응답 좌표를 남긴다. 별도 인증 동작이나 정적 계약의 직접 원본은 추가로 보존한다.
function roleAnchor(def,kind){
  if(incidentViews.has(def.id))return true;
  return gateWindows.has(def.id) && def.uiCases?.length && !authOperations.has(def.id) &&
    !def.stabilizationCommands && (kind==='normal' || uiOwnedConditions(def).includes('boundary') && kind==='error');
}
function roleResponse(sources,readBytes,def,kind){
  const responses=sources.slice(1,-1).map(s=>({source:s,sample:JSON.parse(readMeasurement(readBytes,s)).sample}));
  if(incidentViews.has(def.id)){
    if(kind==='boundary')return sources.at(-1);
    const role=kind==='normal'?'operator':'viewer';
    const rows=responses.filter(({sample})=>sample.role===role && sample.route==='/ops/api/events/reviews');
    assert.equal(rows.length,1,'missing role-specific incident response');
    return rows[0].source;
  }
  const primary=def.uiCases.find(c=>c.id===def.id)??def.uiCases[0];
  const route=gateWindows.get(def.id)==='clientLive'?'/client/api/views':primary.route;
  const matching=responses.filter(({sample:r})=>r.role===primary.role && r.route===route);
  assert.equal(matching.length,1,'missing primary role response: '+def.id);
  return matching[0].source;
}

function verifyScreenBaseline(id,check,measured,assigned,rows,gates){
  if(!pairedScreens.has(id) || sourceScreens.has(id))return;
  const selected=(gateId,command)=>{
    const gate=gates.filter(g=>g.id===gateId);
    assert(gate.length===1 && gate[0].command===command,'wrong baseline command: '+id);
    const indices=check.sources.flatMap((s,i)=>assigned.has(s) &&
      path.basename(gate[0].logPath)===path.basename(s.file) && s.file.endsWith('-'+gateId+'.log')?[i]:[]);
    if(id==='VMS-INTEGRATIONS'){
      const storage=check.sources.filter(s=>assigned.has(s) && s.file.endsWith('-vlm-profile-storage.log'));
      assert(indices.length===1 && storage.length===1 && check.sources.length===2,'retry and profile storage required');
    }else assert(indices.length && indices.length===check.sources.length,'wrong baseline gate: '+id);
    return indices.flatMap(i=>measured[i].split(/\r?\n/));
  };
  if(id==='VMS-INTEGRATIONS'){
    const gate='v390-event-storage-application-boundary';
    verifyRetryReadback(selected(gate,['./server.sh','verify-'+gate].join(' ')));
    return;
  }
  const archive={
    'VMS-SEARCH':'original selection is not a search filter',
    'VMS-SEARCH-DETAIL':'missing original does not substitute an available event clip',
    'VMS-EVIDENCE':'evidence rejects playback selection',
    'VMS-TIMELINE':'timeline without supported file evidence has no seek target',
  }[id];
  if(archive){
    const lines=selected('storage-application-contracts','python3 -B scripts/internal/duration_observations.py --acceptance-contracts');
    assert.equal(lines.filter(l=>l==='[pass] '+archive || l.startsWith('[pass] '+archive+' ')).length,1,
      'missing original storage assertion: '+id);
    return;
  }
  const lab=id==='VMS-RULES',gate=lab?'v390-review4-lab-core-api':'ops-source-registry-api';
  selected(gate,['./server.sh','verify-'+gate].join(' '));
  const get=(route,check,role=lab?'development-off':'admin')=>rows.some(row=>{
    const r=role==='viewer' && row.roleWindow==='response'?row.sample:row;
    return r.role===role && r.method==='GET' && r.status===200 && r.route===route &&
      hashPattern.test(r.sha256) && (role==='viewer'?r.bytes>0 && r.type==='application/json' && r.exposed===false:
        r.observed && check(r.observed));
  });
  if(id==='VMS-CHANNELS')checkRegistryStage('SRC-009',check.sources,measured,assigned,id);
  else if(lab)assert(get('/lab/analysis/va-rules',v=>v.vaRules?.length>0) &&
    get('/lab/analysis/rules',v=>v.rules?.length>0),'missing stored VA rule or template');
  else if(id==='VMS-OPS-DASHBOARD')assert(get('/ops/api/runtime/status',v=>v.ok && v.sessionManager && v.sourceLifecycle),
    'missing dashboard runtime state');
  else if(id==='VMS-LIVE' || id==='VMS-CLIENT-DASHBOARD'){
    assert(get(id==='VMS-LIVE'?'/client/api/views':'/client/api/views/1/dashboard',null,'viewer'),
      'missing viewer response: '+id);
  }else assert(get('/ops/api/events/reviews',v=>v.records?.length>0 && v.records.every(r=>message(r.event?.eventId) &&
    (id==='VMS-EVENTS' || r.incidentRuleSuggestionReview?.eventId===r.event.eventId))),'missing incident source: '+id);
}

// runSourceRegistryContract는 변경 직후 목록과 디스크를 대조한 뒤 기능별 assertion을 출력한다.
// 한 원본 구간에서 해당 assertion 직전의 요청과 상태만 사용한다. 뒤의 재활성화 PUT은 편집 증거가 아니다.
const registryStages=new Map([
  ...['SRC-001','SRC-002','SRC-003','SRC-004','SRC-005','SRC-006','SRC-007'].map(id=>[id,'sources']),
  ['SRC-008','invalid'],['SRC-009','edit'],['SRC-010','disableSource'],
  ['SRC-016','views'],['SRC-017','views'],['SRC-019','disableView'],
  ...['SRC-018','SRC-021','SRC-022'].map(id=>[id,'mapping']),
]);
function checkRegistryStage(id,sources,measured,assigned,consumer=id){
  const stage=registryStages.get(id);
  if(!stage)return;
  const sections=[];
  for(const [index,source] of sources.entries()){
    if(!assigned.has(source) || !source.file.endsWith('-ops-source-registry-api.log'))continue;
    const lines=measured[index].split(/\r?\n/);
    const end=lines.findIndex(line=>line.startsWith('[pass] '+id+' '));
    if(end<0)continue;
    sections.push(lines.slice(0,end).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line)));
  }
  assert.equal(sections.length,1,'missing source registry assertion: '+id);
  const [rows]=sections;
  const call=(offset,method,route,status)=>{
    const row=rows.at(-offset);
    assert(row?.method===method && row.route===route && row.status===status && row.role==='admin' &&
      hashPattern.test(row.sha256) && row.observed,'wrong registry operation: '+id);
    return row.observed;
  };
  const sourcesPath='/ops/api/sources',viewsPath='/ops/api/views',client='/client/api/views';
  const single=(list,key,value)=>{
    const matches=list?.filter(row=>row[key]===value);
    assert(matches?.length===1,'missing unique registry target: '+id);
    return matches[0];
  };
  if(stage==='sources'){
    const list=call(1,'GET',sourcesPath,200);
    if(id==='SRC-006')assert.deepEqual(list.sources.map(s=>s.sourceId).sort(),['1','2','3','4','5','900000'],
      'wrong stored source population');
    for(const [i,kind] of ['file','rtsp','hls','whep','webrtc'].entries()){
      const write=call(6-i,'POST',sourcesPath,201);
      const sourceId=String(i+1),stored=single(list.sources,'sourceId',sourceId);
      assert(write.status==='created' && write.source?.sourceId===sourceId && write.source.kind===kind &&
        stored.kind===kind && stored.enabled===true,'wrong created source: '+id);
    }
  }else if(stage==='invalid'){
    assert.equal(call(1,'POST',sourcesPath,400).ok,false,'missing actual creation rejection');
  }else if(stage==='views'){
    const views=call(2,'GET',viewsPath,200).views,visible=call(1,'GET',client,200).views;
    if(id==='SRC-016'){
      assert.deepEqual(views.map(v=>v.viewId).sort(),['1','2','900000'],'wrong stored view population');
      assert.deepEqual(visible.map(v=>v.viewId).sort(),['1','2'],'wrong client view population');
    }
    for(const [i,viewId] of ['1','2'].entries()){
      const write=call(4-i,'POST',viewsPath,201);
      assert(write.status==='created' && write.view?.viewId===viewId && write.view.sourceId===viewId &&
        [views,visible].every(list=>single(list,'viewId',viewId).sourceId===viewId),'wrong created view: '+id);
    }
  }else if(stage==='mapping'){
    const write=call(2,'PUT',viewsPath+'/1',200),read=call(1,'GET',client+'/1',200);
    if(id==='SRC-018')assert(rows.at(-2).request?.sourceId==='2' &&
      isDeepStrictEqual(rows.at(-2).request.allowedRuleIds,['13','14']),'wrong requested view mapping');
    assert(write.status==='updated' && [write.view,read.view].every(v=>v?.viewId==='1' && v.sourceId==='2' &&
      isDeepStrictEqual(v.allowedRuleIds,['13','14'])),'wrong client mapping: '+id);
  }else{
    const edit=stage==='edit',key=stage==='disableView'?'view':'source',field=key+'Id';
    const path=key==='view'?viewsPath:sourcesPath;
    const write=call(edit?2:4,edit?'PUT':'DELETE',path+'/1',200);
    const listed=single(call(edit?1:3,'GET',path,200)[key+'s'],field,'1');
    assert(write.status===(edit?'updated':'disabled') && write[key]?.[field]==='1' &&
      [write[key],listed].every(r=>r.enabled===edit && (key==='view'?r.sourceId==='1':r.kind==='file')),
    'wrong registry readback: '+id);
    if(edit && consumer==='SRC-009')assert([rows.at(-2).request,write.source,listed].every(s=>
      s?.sourceId==='1' && s.displayName===digest('File Source Updated') && s.zone===digest('South')),
      'wrong source edit fields');
    if(!edit)assert(call(2,'GET',client+'/1',404).ok===false &&
      call(1,'POST',client+'/1/webrtc/session',404).ok===false,'missing disabled client and session refusal');
  }
}

// 세 조건 모두 API 창을 쓰면 대상이 일치하는 대조가 필요하다. 단순 성공 응답 세 개나
// 다른 요청의 거부를 조합할 수 없다. 구체적인 기능 효과는 해당 판독과 독립 검토에서 확인한다.
// 정적 계약과 실제 권한 응답은 별도 증거다. 동일 명령을 공유하는 세 외부 연동도
// 자신의 비활성 경계를 명시적으로 관측해야 한다.
const actionCatalog=[
  ['route-boundary','action-route-boundary','actionRouteBoundary','routeBoundaryOnly'],
  ['capability-contract','action-capability-contract','allowedActionCatalog','capabilityContractOnly'],
  ['request-ledger','action-request-ledger-contract','ledgerFields','ledgerContractOnly'],
  ['approval-decision-gate','approval-decision-gate','decisionStates','approvalGateContractOnly'],
  ['readiness-preflight','action-readiness-preflight','preflightBlockers','readinessPreflightContractOnly'],
  ['source-recheck-pilot','source-recheck-action-pilot','pilotCandidate','sourceRecheckPilotContractOnly'],
  ['client-notice-draft-queue','client-notice-draft-queue','viewerSafeNoticeDrafts','clientNoticeDraftQueueContractOnly'],
  ['rule-draft-package','rule-draft-action-package','draftPackage','ruleDraftActionPackageContractOnly'],
  ['outcome-reconciliation','outcome-observer-reconciliation','outcomeObserverItems','outcomeObserverOnly'],
  ['receipt-bundle','action-receipt-bundle','receiptBundleItems','receiptBundleOnly'],
];

// 응답의 공개 계약 필드도 임의 문자열을 남기지 않고 등록한 고정값의 지문으로 비교한다.
function compareActionProjection(body,list){
  const entries=body[list],f=body.boundaries;
  const index=actionCatalog.findIndex(([,schema])=>body.schema==='media-server.ops.v380-'+schema+'.v1');
  const off=(...names)=>assert(names.every(k=>f[k]===false),'unexpected action side effect');
  assert(f[actionCatalog[index][3]]===true && body.status===actionCatalog[index][1],'wrong action model');
  off('actionExecutionPerformed','sourceRecheckExecuted','clientNoticeSent','noticeQueueWritePerformed',
    'eventRecordWritePerformed','opsAuditWritePerformed','ruleRegistryWritePerformed','viewerClientPayloadChanged',
    'rtspOrWebrtcMediaPathChanged','eventRecordSchemaChanged','eventPostPayloadChanged',
    'webrtcDataChannelSchemaChanged','sseMetadataSchemaChanged','wsMetadataSchemaChanged');
  if(index<8)off('actionRequestPersisted','approvalDecisionPersisted','runbookInstancePersisted',
    'rawLocatorExposedToClient','credentialMaterialExposed');
  else off('ruleApplyPerformed','actionResultPersisted');
  if(index<=4)off('readinessCheckExecuted');
  if(index>=4 && index<8)off('readinessResultPersisted');
  if(index>=5 && index<8)off('sourceHealthWritePerformed');
  const fields=(model,enabled,disabled='')=>{
    for(const [keys,v] of [[enabled,true],[disabled,false]])for(const key of keys.split(' ').filter(Boolean))
      assert.equal(body[model]?.[key],v,'inconsistent '+model+' '+key);
  };
  const sequence=(obj,key,values)=>assert.deepEqual(obj[key],values.split(' ').map(value=>digest(value)),'wrong '+key);
  const states=(key,values)=>sequence(body,key,values);
  const names=(rows,key,expected)=>assert.deepEqual(rows.map(r=>r[key]),expected.map(value=>digest(value)),
    'wrong action catalog '+key);
  const required=(key,keys,optional)=>{
    names(entries,key,keys.split(' '));
    assert(entries.every(r=>r.required===(r[key]!==digest(optional))),'wrong action input policy');
  };
  const route=suffix=>'/ops/api/actions/'+suffix;
  // 같은 상태 목록을 반환해도 개별 행이 실행 허용으로 바뀔 수 있다.
  const matches=(model,expected)=>{
    for(const [key,value] of Object.entries(expected))
      assert.equal(body[model]?.[key],digest(value),'wrong '+model+' '+key);
  };
  const blocked=(values,reasons)=>{
    names(entries,list==='preflightBlockers'?'expectedState':'state',values.split(' '));
    names(entries,'blocker',reasons.split(' '));
  };
  // 관측·영수증은 동일한 순서의 요청, 승인, 준비 차원, 초안 및 결과를 연결한다.
  if(list==='outcomeObserverItems' || list==='receiptBundleItems'){
    const receipt=list==='receiptBundleItems';
    assert.equal(entries.length,6,'wrong action evidence population');
    for(const [i,row] of entries.entries()){
      const expected=actionReferences(receipt,i);
      for(const [k,v] of Object.entries(expected))assert.equal(row[k],digest(v),'wrong action reference '+k);
      if(receipt){
        sequence(row,'bundleSignals','request-to-receipt:present approval-to-receipt:present readiness-to-receipt:present candidate-to-receipt:not-run outcome-diff-to-receipt:pending release-safe-handoff:ready');
        const notice=['readinessRef','viewerSafeNoticeDraft','noticeDraft','queuePreview','deliveryBlocker','pilotRef'][i];
        const draft=['readinessRef','ruleThresholdCandidate','scenarioCandidate','draftPackage','reviewChecklist','noticeDraftRef'][i];
        sequence(row,'redactionReview','client-notice-redaction:'+notice+' rule-draft-redaction:'+draft+
          ' raw-locator-excluded credential-material-excluded raw-diagnostic-json-excluded');
      }else{
        assert(['sourceReconciled','eventRecordReconciled','clientReconciled','ruleReconciled','executionObserved']
          .every(key=>row[key]===false),'unobserved result reconciled');
        sequence(row,'observerSignals','readiness-to-outcome:pending candidate-to-observed-outcome:pending source-outcome-diff:not-run event-record-outcome-diff:not-run client-impact-outcome-diff:not-run rule-draft-outcome-diff:not-run');
      }
      const refs=['request-ledger',...(receipt?['approval-decision-gate']:[]),'readiness-preflight','source-recheck-pilot',
        ...(receipt?['outcome-reconciliation']:['client-notice-draft-queue','rule-draft-package'])].map(route);
      if(!receipt)refs.push('future-action-receipt');
      assert.deepEqual(receipt?row.handoffRefs:row.evidenceRefs,refs.map(v=>digest(v)),'wrong action reference chain');
    }
  }
  switch(list){
    case 'actionRouteBoundary':
      fields('routePolicy','separateFromV350LiveOperations separateFromV370SiteOperations writeEndpointsReservedForFutureApproval');
      names(entries,'route',[...actionCatalog.map(([s])=>s),'field-connector-evidence-package','default-off-explanation'].map(route));
      assert(entries.every((r,i)=>r.readOnly && r.opsOnly && r.method===digest('GET') &&
        r.stage===digest(i===8?'planned':'implemented-read-only')));
      states('legacyProjectionRefs','/ops/api/live-operations/command-plan /ops/api/live-operations/staged-change-plan-impact-preview '+
        '/ops/api/site-operations/runbook-template-contract /ops/api/site-operations/limited-safe-execution-pilot /ops/api/site-operations/export-handoff-bundle');
      break;
    case 'allowedActionCatalog': {
      fields('actionCapabilityContract','contractOnly');
      fields('immutableSchemaBoundary','','eventPostPayloadChanged eventRecordSchemaChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged');
      const denied=body.deniedActionCatalog;
      names(entries,'actionKind',['source-recheck','client-notice-draft','rule-draft-package','receipt-bundle']);
      names(denied,'actionKind',['direct-source-write','direct-rule-apply','direct-client-notice-send','media-path-change']);
      const write=['sources:write','rules:write','client:notice:send','media:write'];
      for(const rows of [entries,denied])rows.forEach((r,i)=>{
        const allowed=rows===entries;
        assert(r.allowed===allowed && r.requiredRole===digest((allowed?['ops','ops','admin','ops']:['admin','admin','ops','admin'])[i]) &&
          r.status===(allowed?'allowed-preview-only':'denied'),'wrong action grant');
        const scopes=allowed?['ops:actions:request',...(i===2?['rules:read']:[])]:[write[i]];
        assert.deepEqual(r.requiredScopes,['ops:read',...scopes].map(s=>digest(s)));
      });
      assert(body.idempotencyPolicy.required===true && body.idempotencyPolicy.requestWritePerformed===false);
      break;
    }
    case 'ledgerFields':
      states('statusModel','draft approval-needed approved blocked field-needed rejected expired completed');
      fields('appendOnlyPolicy','contractOnly appendRequiresIdempotencyKey','requestWritePerformed');
      fields('actionRequestLedgerContract','contractOnly appendOnly readOnlyProjection');
      required('field','actionRequestId siteId runbookId requestedBy status createdAt idempotencyKey','runbookId');
      assert(body.readOnlyProjection.enabled && body.readOnlyProjection.mutableFields.length===0);
      off('requestWritePerformed');
      break;
    case 'decisionStates':
      fields('approvalDecisionGate','contractOnly approvalGateContractOnly');
      fields('staleDecisionGuard','enabled staleDecisionBlocksReadiness','decisionWritePerformed');
      names(entries,'decision',['approve','hold','reject','field-needed']);
      assert(entries.every(r=>r.reasonRequired===true && r.requiredRole===digest('ops')));
      assert.deepEqual(entries.map(r=>r.allowedNextStatuses),[['approved','readiness-required'],['blocked','approval-needed'],
        ['rejected'],['field-needed','blocked']].map(row=>row.map(value=>digest(value))));
      off('decisionWritePerformed');
      const decision=body.approvalDecisionGate;
      assert(decision.reason==='required-for-all-decisions' && decision.reviewer===digest('ops-principal-ref') &&
        decision.auditRef===digest('future-ops-audit-ref'),'missing approval reviewer, reason or audit');
      break;
    case 'preflightBlockers':
      states('readinessStates','ready blocked approval-needed field-needed duplicate-request not-run');
      fields('readinessPreflight','contractOnly readinessPreflightContractOnly');
      required('dimension','capability approval fieldEvidence sourceHealth clientImpact duplicateRequest','fieldEvidence');
      names(entries,'field',['capability.allowed','approval.decision','fieldEvidence.status','sourceHealth.rollup',
        'clientImpact.safety','idempotencyKey']);
      blocked('ready approved ready-or-not-required healthy-or-recovering viewer-safe unique-or-existing-read-model',
        'missing-capability approval-missing field-evidence-required source-health-degraded client-impact-review-needed duplicate-request');
      matches('readinessPreflight',{defaultReadinessState:'not-run',readyState:'ready',blockedState:'blocked'});
      break;
    case 'pilotCandidate':
      states('pilotStates','ready blocked degraded field-needed not-run');
      fields('sourceRecheckActionPilot','contractOnly sourceRecheckPilotContractOnly');
      required('field','readinessRef recheckRequest sourceHealthRecheck dryExecutionResultEnvelope executionPreview','executionPreview');
      blocked('ready not-run not-run not-run blocked',
        'readiness-blocked operator-confirmation-required source-recheck-not-executed dry-result-only field-needed');
      matches('sourceRecheckActionPilot',{readinessRef:route('readiness-preflight'),sourceHealthRecheck:'not-run',
        pilotCandidate:'source-health-recheck',recheckRequest:'prepared-read-model'});
      matches('dryExecutionResultEnvelope',{resultState:'not-run',executionPreview:'dry-result-only',
        sourceHealthBefore:'source-health-rollup-ref',sourceHealthAfter:'not-collected',receiptRef:'future-action-receipt'});
      assert(body.dryExecutionResultEnvelope.actionResultPersisted===false);
      off('actionResultPersisted');
      break;
    case 'viewerSafeNoticeDrafts':
      states('draftStates','draft blocked redacted delivery-blocked not-run');
      fields('clientNoticeDraftQueue','contractOnly clientNoticeDraftQueueContractOnly');
      fields('queuePreview','','noticeDraftPersisted noticeQueueWritePerformed clientNoticeSent');
      fields('redactionBoundary','','operatorOnlyBlockerExposedToClient rawLocatorExposedToClient credentialMaterialExposed');
      required('field','readinessRef viewerSafeNoticeDraft noticeDraft queuePreview deliveryBlocker pilotRef','pilotRef');
      blocked('ready draft redacted not-run blocked not-run',
        'readiness-blocked redaction-review-required operator-detail-hidden delivery-blocked client-notice-send-disabled pilot-result-not-required');
      names(entries,'audience',['ops','viewer','viewer','ops','ops','ops']);
      matches('clientNoticeDraftQueue',{readinessRef:route('readiness-preflight'),pilotRef:route('source-recheck-pilot'),
        viewerSafeNoticeDraft:'prepared-read-model',noticeDraft:'maintenance-degraded-recovering-available',
        queuePreview:'delivery-blocked-not-run',deliveryBlocker:'client-notice-send-disabled',
        redactionBoundary:'viewer-safe-no-internal-blocker-detail'});
      matches('queuePreview',{queueState:'not-run',deliveryTarget:'viewer-safe-group-ref',deliveryBlocker:'client-notice-send-disabled'});
      off('noticeDraftPersisted','operatorOnlyBlockerExposedToClient');
      sequence(body.redactionBoundary,'viewerSafeStatuses','maintenance degraded recovering available');
      break;
    case 'draftPackage':
      states('packageStates','draft review-needed blocked apply-blocked not-run');
      fields('ruleDraftActionPackage','contractOnly ruleDraftActionPackageContractOnly');
      blocked('ready draft draft blocked review-needed not-run',
        'readiness-blocked threshold-review-required scenario-review-required apply-blocked operator-review-required client-notice-draft-not-required');
      matches('ruleDraftActionPackage',{readinessRef:route('readiness-preflight'),noticeDraftRef:route('client-notice-draft-queue'),
        ruleThresholdCandidate:'threshold-scenario-review-only',scenarioCandidate:'scenario-review-only',
        draftPackage:'prepared-read-model',reviewChecklist:'operator-review-required',applyBlocker:'rule-apply-disabled'});
      matches('reviewChecklist',{checklistState:'review-needed'});
      fields('reviewChecklist','manualReviewRequired');
      fields('applyBlocker','','ruleApplyPerformed scenarioApplyPerformed ruleDraftPersisted ruleRegistryWritePerformed profileRegistryWritePerformed');
      required('field','readinessRef ruleThresholdCandidate scenarioCandidate draftPackage reviewChecklist noticeDraftRef','noticeDraftRef');
      off('ruleDraftPersisted','ruleApplyPerformed','scenarioApplyPerformed','profileRegistryWritePerformed');
      assert(body.reviewChecklist.manualReviewRequired);
      sequence(body.reviewChecklist,'requiredChecks','approval-state readiness-state rule-threshold-review scenario-impact-review client-notice-redaction');
      break;
    case 'outcomeObserverItems':
      fields('observerPolicy','','executionObserved');
      for(const field of ['sourceDiffCount','eventRecordDiffCount','clientDiffCount','ruleDiffCount','observerCount','pendingCount','notRunCount'])
        assert.equal(body.outcomeObserverSummary[field],entries.length,'inconsistent outcome '+field);
      off('executionObserved');
      assert(f.readinessCompared && f.candidateCompared && f.observedOutcomeCompared && body.executionObserved===false &&
        body.outcomeObserverSummary.executionObservedCount===0 &&
        entries.every(r=>r.readOnly===true),'unverified outcome');
      break;
    case 'receiptBundleItems':
      fields('receiptPolicy','redacted releaseSafe handoffMapOnly requestApprovalReadinessCandidateOutcomeIncluded',
        'bundlePersisted artifactFileWritePerformed handoffWritePerformed');
      const counts=body.receiptBundleSummary;
      assert(counts.receiptCount===entries.length && counts.notRunCount===entries.length &&
        counts.handoffRefCount===entries.flatMap(r=>r.handoffRefs).length &&
        counts.redactionReviewCount===entries.flatMap(r=>r.redactionReview).length,'inconsistent receipt counts');
      off('artifactFileWritePerformed','bundlePersisted','handoffWritePerformed','credentialMaterialIncluded','rawLocatorIncluded','rawDiagnosticJsonIncluded');
      assert(f.redacted && f.releaseSafe && f.handoffMapOnly && body.receiptBundleSummary.releaseSafeCount===entries.length &&
        entries.every(r=>r.readOnly===true && r.releaseSafe===true),'unverified receipt');
      break;
  }
}

// #54의 순서와 실제 응답을 함께 사용한다. 표본 횟수와 줄 번호는 실행마다 달라진다.
function recoveryRange(records){
  const health='/ops/api/source-health',reviews='/ops/api/events/reviews',taps='/lab/analysis/taps';
  const ok=(row,route,method='GET')=>row?.method===method && row.role==='admin' &&
    row.route===route && row.status===200 && hashPattern.test(row.sha256);
  const end=records.findIndex(r=>r.incidentRecovery);
  assert(end>0 && records.findLastIndex(r=>r.incidentRecovery)===end,'missing or repeated recovery');
  const find=(predicate,stop=end)=>records.findIndex((r,i)=>i<stop && predicate(r,i));
  const reverse=(predicate,stop)=>records.findLastIndex((r,i)=>i<stop && predicate(r,i));
  const live=reverse((r,i)=>ok(r,health) && ok(records[i+1],reviews),end);
  const open=reverse(r=>ok(r,taps,'POST'),live);
  const offline=reverse((r,i)=>ok(r,health) && ok(records[i+1],reviews),open);
  const denied=reverse(r=>r.role==='viewer' && r.method==='GET' && r.route===reviews && r.status===403,end);
  const tapId=records[open]?.observed?.tapId;
  assert(offline>=0 && offline+1<open && open<live && live+1<denied && denied<end && message(tapId),
    'missing ordered source recovery requests');
  const route=taps+'/'+encodeURIComponent(tapId);
  const frame=reverse(r=>ok(r,route),live);
  const close=find((r,i)=>i>denied && ok(r,route,'DELETE'));
  const released=find((r,i)=>i>close && ok(r,taps));
  const audit=(start,stop)=>find((r,i)=>i>start && ok(r,'/ops/api/audit'),stop)>start;
  const sample=records[frame]?.observed?.tap;
  assert(frame>open && sample?.tapId===tapId && sample.decodedFrames>0 && sample.hasLatestFrame===true &&
    close>denied && released>close && records[close].observed?.activeTaps===0 &&
    records[released].observed?.activeTaps===0 && records[released].observed.taps?.length===0 &&
    audit(offline+1,open) && audit(live+1,close),'missing source decode, audit or tap return');
  const denial=records[denied+1];
  assert(denial?.viewerDenied===reviews && denial.error==='operator role and ops:read scope required' &&
    isDeepStrictEqual(denial.fields,['error']),'missing viewer denial');
  const result=records[end].incidentRecovery;
  assert(result.before?.length===3 && result.before.every(v=>hashPattern.test(v)) &&
    isDeepStrictEqual(result.before,result.after),'source recovery changed stored state');
  assert.deepEqual(result.audit,{action:'source-health-state-change',target:'source:1',
    from:['offline','no-subscriber'],to:['live','receiving']},'wrong source change');
  for(const [at,state] of [[offline,result.offline],[live,result.live]]){
    const queue=records[at+1].observed?.unifiedResolutionWorkspace?.resolutionQueue;
    const sources=records[at].observed?.sourceHealth;
    const count=at===live?2:3;
    assert(queue?.length===3 && Array.isArray(sources) && state?.rows?.length===3 &&
      state.queued===count && state.cleared===3-count && state.retries===count &&
      state.recheckRequired===count && state.sourceClear===3-count,'wrong failed-only queue totals');
    for(const sourceId of ['1','900000','999999']){
      const eventId='source-proof-'+sourceId;
      const item=queue.find(r=>r.eventId===eventId && r.sourceId===sourceId);
      const missing=sourceId==='999999',clear=sourceId==='1' && at===live;
      const status=missing?'not-registered':clear?'live':'offline';
      const reason=missing?'source-health-missing':clear?'receiving':sourceId==='1'?'no-subscriber':'disabled';
      const selected=sources.filter(r=>r.sourceId===sourceId);
      const r=item?.sourceReliability,c=item?.incidentSourceCorrelation,q=item?.operatorRecheckRecoveryQueue;
      assert((missing?!selected.length:selected.length===1 && selected[0].status===status &&
        selected[0].reason===reason && !selected[0].warnings?.length) && r?.sourceHealthPresent===!missing &&
        [r,c].every(x=>x?.sourceId===sourceId && x.sourceHealthStatus===status && x.sourceHealthReason===reason) &&
        c.eventId===eventId && c.sourceHealthAuditLinked===true && c.sourceRecheckRequired===!clear &&
        q?.sourceId===sourceId && q.eventId===eventId && q.failedOnlyRecheck===true &&
        [r,c,q].every(x=>x.sourceRegistryWritePerformed===false && x.sourceUrlExposed===false &&
          x.viewerClientExposureAdded===false) && [c,q].every(x=>x.credentialMaterialExposed===false) &&
        (!Object.hasOwn(r,'credentialMaterialExposed') || r.credentialMaterialExposed===false) &&
        q.recoveryQueueWritePerformed===false && q.autoRecoveryApplied===false,'wrong recovery response or side effect');
      const expected={eventId,sourceId,health:status,reason,present:!missing,
        cause:missing?'source-context-missing':clear?'source-clear':'source-health-degraded',
        required:!clear,queue:clear?'cleared':'queued-operator-note-required',
        retry:missing?'source-mapping-recheck':clear?'none':'source-health-recheck',
        available:!clear,dryRun:clear?'not-required':'blocked-not-run'};
      assert.deepEqual(state.rows.find(row=>row.eventId===eventId),expected,'wrong recheck selection');
      assert(q.queueStatus===expected.queue && q.retryCandidate===expected.retry &&
        q.retryCandidateAvailable===expected.available && q.dryRunResultStatus===expected.dryRun,
        'recheck response differs from recovery');
    }
  }
  return [[offline,live+1],[denied,denied+1],[live+2,end]];
}

// 전역 메타데이터와 보고서에는 편집·진단 권한이 필요하다. 개발 서버의 GET과
// 토큰 서버의 viewer 거부를 같은 게이트로 바꿔 쓰지 않는다.
const labQueries=new Map([['LAB-028','/lab/analysis/metadata'],['LAB-033','/lab/reports'],['LAB-034','/lab/reports/content']]);

function labQueryMeasurements(id,load){
  const route=labQueries.get(id);
  const parse=lines=>lines.map(s=>s.startsWith('{')?JSON.parse(s):{});
  const gate=load('ops-source-registry-api'),api=parse(gate.lines);
  const refused=api.findIndex(r=>r.method==='GET' && r.role==='viewer' && r.route===route && r.status===403);
  assert(refused>=0 && hashPattern.test(api[refused].sha256) && api[refused].length>0 &&
    api[refused].mime==='application/json' && api[refused+1]?.viewerDenied===route &&
    api[refused+1].error==='lab scope required' && isDeepStrictEqual(api[refused+1].fields,['error']),
    'missing LAB viewer rejection');
  gate.add('error',refused,refused+1);
  const asset=api.findIndex(r=>r.bundleAsset);
  const start=api.findLastIndex((r,i)=>i<asset && r.effects);
  const stop=api.findIndex((r,i)=>i>asset && r.effects);
  gate.add('boundary',start,stop);
  const lab=load('v390-review4-lab-core-api'),events=parse(lab.lines);
  const eq=(r,path,status=200,method='GET')=>r?.method===method && r.role==='development-off' &&
    r.route===path && r.status===status && r.mime==='application/json' && r.length>0 && hashPattern.test(r.sha256);
  const read=events.findIndex(r=>eq(r,route));
  assert(read>=0,'missing owned LAB read');
  if(id==='LAB-028'){
    const opened=events.findLastIndex((r,i)=>i<read && eq(r,'/lab/analysis/taps',200,'POST'));
    const tapId=events[opened]?.observed?.tapId;
    const selected=events[read].observed;
    const detail=events.findLastIndex((r,i)=>i<read && eq(r,'/lab/analysis/taps/'+tapId+'/metadata') &&
      r.observed?.tapId===tapId && r.observed.hasResult===true);
    const initial=events[detail]?.observed?.result?.pts;
    const matches=selected.taps?.filter(t=>t.tapId===tapId);
    assert(message(tapId) && detail>opened && selected.schema==='media-server.lab.analysis-metadata.v1' &&
      selected.activeTaps===selected.taps?.length && matches?.length===1 && matches[0].hasResult===true &&
      Number.isFinite(initial) && Number.isFinite(matches[0].result?.pts) && matches[0].result.pts>=initial &&
      Array.isArray(matches[0].result.tracks),'wrong global metadata owner or progress');
    for(const n of [opened,detail,read])lab.add('normal',n);
  }else{
    const list=events.findIndex(r=>eq(r,'/lab/reports'));
    const content=events.findIndex(r=>eq(r,'/lab/reports/content'));
    const guard=events.findIndex((r,i)=>i>content && eq(r,'/lab/reports/content',400));
    const proof=events.findIndex((r,i)=>i>guard && r.reportReadback);
    assert(list>=0 && list<content && content<guard && guard<proof,'missing report lifecycle');
    const {fixture,listed,index,body,bytes,expected,actual,outside}=events[proof].reportReadback;
    const item=events[content].observed;
    assert(hashPattern.test(fixture) && fixture===listed && body===listed && hashPattern.test(outside) &&
      outside!==body && hashPattern.test(expected) && actual===expected && Number.isSafeInteger(bytes) && bytes>0 &&
      Number.isSafeInteger(index) && index>=0 && item.kind==='artifact' &&
      events[list].observed.reports[index]?.kind===item.kind && events[list].observed.reports[index].sizeBytes===bytes &&
      item.sizeBytes===bytes && item.truncated===false && item.truncatedBytes===0,'report owner or bytes differ');
    lab.add('normal',list,proof);
  }
  lab.add('boundary',events.findIndex(r=>r.activeTapAssets));
}

// 기록된 원본에서 화면별 실제 측정 구간을 찾아 발급과 최종 판독에 사용한다.
const metadataOwners=new Set(['SAFE-002','SAFE-003','SAFE-004']);
function hasOperatorMeasurement(id){
  if(['SAFE-039','SAFE-095','EVT-027','SAFE-084','SAFE-217','LAB-050','VMS-INTEGRATIONS'].includes(id))return true;
  if(tapLifecycle.has(id)||id==='LAB-072'||metadataOwners.has(id))return true;
  return vlmWindows.has(id) || assertionOwners.has(id) || operationGroups.has(id) || ['LAB-007','LAB-008'].includes(id) ||
    id==='SRC-029' || clientSummaries.has(id) || operatorScreens.has(id) || id==='CLIENT-004' || id==='LAB-059' || id==='LAB-073' || labQueries.has(id) || identityCases.has(id) || registryRules.has(id);
}
// 응답 코드가 같은 서로 다른 동작을 구분한다. 반환되는 좌표는 봉인한 명령 원본에서만 고른다.
const operationGroups=new Map(Object.entries({
  evidence:'EVT-012 EVT-013 EVT-014 EVT-015 EVT-029 SAFE-050 UI-043',review:'EVT-035 LAB-060 SAFE-037 SAFE-041',
  dryRun:'LAB-036 LAB-037 SAFE-028 SAFE-035',draft:'LAB-044 SAFE-038 SAFE-052',suggestion:'LAB-070 SAFE-030 SAFE-053',
  registry:'SAFE-010 SAFE-011 SAFE-012',search:'SAFE-043 SAFE-044 SAFE-045 SAFE-097',trend:'SAFE-055',
  disabled:'SRC-011 SRC-020',health:'SRC-012 SRC-034 SRC-035 SRC-038 SRC-039 SRC-040',logs:'UI-010',
  profiles:'UI-023 UI-029',actions:'UI-094 UI-099 UI-100 UI-107',
}).flatMap(([group,ids])=>ids.split(' ').map(id=>[id,group])));
const apiProjections={
  'SRC-034':['source-registry/onboarding-quality','v330-source-onboarding-quality-summary','sourceOnboardingQuality','rawLocatorExposedToClient'],
  'SRC-035':['source-registry/reliability-timeline','v330-reliability-timeline-health-history','reliabilityTimeline','rawLocatorExposedToClient'],
  'SRC-039':['source-registry/reliability-search-metrics','v330-source-reliability-search-metrics','sourceReliabilitySearchResults','savedViewsPersisted'],
  'SRC-040':['source-registry/backup-recovery-handoff','v330-backup-recovery-source-handoff','sourceHandoffInputs','productionRestorePerformed'],
  'UI-094':['live-operations/simulation/vlm-assisted-explanation','v360-vlm-assisted-simulation-explanation','vlmAssistedSimulationExplanations','vlmProviderCallPerformed'],
  'UI-099':['site-operations/limited-safe-execution-pilot','v370-limited-safe-execution-pilot','limitedSafeExecutionPilotActions','pilotExecutionPerformed'],
  'UI-100':['site-operations/outcome-reconciliation','v370-outcome-reconciliation','outcomeReconciliationItems','executionObserved'],
  'UI-107':['actions/default-off-explanation','v380-default-off-action-explanation','defaultOffActionExplanations','vlmProviderCallPerformed'],
};
const storageGate='storage-application-contracts',atomicGate='v390-onvif-source-view-atomicity';
function operationInputs(group,id){
  if(id==='EVT-029')return [storageGate];
  const gates=[sourceGate];
  if(['profiles','dryRun','draft','suggestion','evidence','search'].includes(group) && id!=='SAFE-097')gates.push(labGate);
  if(group==='registry')gates.push(...(id==='SAFE-012'?[labGate,durableGate]:[atomicGate]));
  if(id==='SAFE-035'||id==='SAFE-028')gates.push(operationalGate);
  return gates;
}
function projectionDetails(id,body,values){
  const count=Number.isSafeInteger;
  const sources=['1','2','3','4','5','900000'];
  if(['SRC-034','SRC-035','SRC-039'].includes(id)){
    assert.deepEqual(values.map(r=>r.sourceId).sort(),sources,'wrong source population');
    assert(body.boundaries.credentialMaterialExposed===false && body.boundaries.rawLocatorExposedToClient===false);
  }
  if(id==='SRC-034'){
    assert(values.every(r=>typeof r.preSaveValidation?.ready==='boolean' && r.inputQuality?.kind &&
      r.preSaveValidation.issueCount===r.validationIssues.length) && body.onboardingQualitySummary.sourceCount===values.length);
  }else if(id==='SRC-035'){
    assert(body.auditLinkage.rawAuditBodyIncluded===false && body.reliabilityTimelineSummary.sourceCount===values.length);
    for(const row of values){
      const now=row.healthHistory.filter(h=>h.type==='current-health');
      const changes=row.healthHistory.filter(h=>h.type!=='current-health');
      assert(now.length===1 && now[0].sourceId===row.sourceId && message(now[0].status) && now[0].auditId===null &&
        row.statusTransitionCount===changes.length && changes.every(h=>h.sourceId===row.sourceId &&
          h.type==='audit-status-change' && h.auditId),'unverified health history');
    }
  }else if(id==='SRC-039'){
    assert(body.sourceReliabilitySearchMetricsSummary.matchedSourceCount===values.length &&
      values.every(r=>count(r.reconnectCount) && r.sourceWarningCount===r.warnings.length && count(r.attentionScore)));
  }else if(id==='SRC-040'){
    const summary=body.backupRecoverySourceHandoffSummary;
    assert(summary.sourceCount===sources.length && summary.publishedViewCount===3 && values.every(v=>
      v.sourceCount===summary.sourceCount && v.publishedViewCount===summary.publishedViewCount &&
      count(v.affectedSourceCount) && v.affectedSourceCount>=0 && v.affectedSourceCount<=summary.sourceCount));
  }else if(id==='UI-099'){
    const s=body.limitedSafeExecutionPilotSummary;
    assert(s.actionCount===values.length && s.approvalGatedCount===values.length &&
      s.sourceRecheckPilotCount+s.noticeQueuePilotCount===values.length &&
      values.every(v=>v.approvalGated && v.lowestRisk && v.readOnly && sources.concat('999999','pending-source').includes(v.sourceId)));
  }else if(id==='UI-100'){
    const summary=body.outcomeReconciliationSummary;
    assert(body.preSimulationCompared && body.postExecutionCompared && body.executionObserved===false &&
      ['reconciliationCount','sourceDiffCount','eventDiffCount','clientDiffCount','pendingCount'].every(k=>summary[k]===values.length) &&
      values.every(v=>v.readOnly && v.executionObserved===false && v.eventReconciled===false && v.clientReconciled===false &&
        v.evidenceRefs?.length),'wrong reconciliation scope');
  }else{
    const simulation=id==='UI-094';
    const summary=simulation?body.vlmAssistedSimulationExplanationSummary:body.defaultOffActionExplanationSummary;
    assert(summary.explanationCount===values.length && values.every(v=>v.defaultOff && v.defaultEnabled===false &&
      v.runtimeOptInRequired && v.evidenceRefs?.length && (simulation?v.vlmProviderCallPerformed===false &&
        v.vlmRuntimeCallPerformed===false && v.rawVlmPromptIncluded===false && v.rawProviderResponseIncluded===false:
        v.readOnly && v.releaseSafe && v.providerOptInRequired)),'wrong explanation or runtime state');
  }
}

// 정적 UI 계약에 포함되지 않는 서버 상태는 기존 실행의 별도 응답과 전후 효과로 확인한다.
const additionalAssertions=new Map([
  ['SAFE-116',[]],['SAFE-189',[]],['OPS-175',['v390-action-execution-deferral-decision']],
  ['OPS-176',['v390-conditional-field-ai-decisions']],
]);
function assertionContext(id,load){
  const gate=load(sourceGate),samples=gate.records();
  const snapshot=(kind,path)=>{
    const route='/ops/api/'+path;
    const calls=samples.flatMap((r,i)=>r.method==='GET' && r.route===route && hashPattern.test(r.sha256)?[i]:[]);
    const [a,b,c]=calls,prior=samples[a],after=samples[c],same=samples[c+1];
    assert(calls.length===3 && prior.role==='admin' && after.role==='admin' && prior.status===200 && after.status===200 &&
      samples[b].role==='viewer' && samples[b].status===403 && samples[b+1].viewerDenied===route &&
      same?.comparedProjection===route && hashPattern.test(same.previous) && same.previous===same.next,'unbound projection: '+path);
    for(const index of calls)gate.add(kind,index);
    gate.add(kind,c+1);
    for(const data of [prior.observed,after.observed]){
      const guard=data.boundaries;
      assert(data.ok && guard.opsOnly && guard.readOnly && data.schema===prior.observed.schema,'wrong Ops projection');
      if(id==='SAFE-116'){
        assert.equal(data.schema,'media-server.ops.v330-reliability-timeline-health-history.v1');
        projectionDetails('SRC-035',data,data.reliabilityTimeline);
      }else{
        const required=id==='OPS-176'?'fieldSmokeExecuted endpointProbePerformed credentialProbePerformed onvifDeviceContacted':
          'actionExecutionPerformed actionRequestPersisted approvalDecisionPersisted clientNoticeSent noticeQueueWritePerformed sourceRecheckExecuted';
        assert(required.split(' ').every(key=>guard[key]===false),'prohibited operation: '+path);
        if(id==='OPS-175')assert(guard.deferAllWrites && guard.approvalGatedExecutionEnabled===false);
        if(id==='SAFE-189')assert(guard.viewerClientPayloadChanged===false && guard.eventPostPayloadChanged===false);
      }
    }
  };
  for(const name of additionalAssertions.get(id)){
    const stage=load(name);stage.assertions();stage.add('normal',0,stage.lines.length-1);stage.add('error',0,stage.lines.length-1);
  }
  if(id==='SAFE-116')snapshot('error','source-registry/reliability-timeline');
  if(id==='OPS-175')snapshot('error','actions/execution-deferral-decision');
  if(id==='OPS-176')snapshot('error','field-evidence/bridge-decision');
  if(id==='SAFE-189'){
    snapshot('error','actions/approval-decision-gate');
    snapshot('boundary','actions/client-notice-draft-queue');
    assetMeasurements(load);
  }
}

export function validateBundle(compact,a){
  const {selected,ids,policy}=compact;
  assert(/^compaction-\d{9}-1$/.test(selected) && isDeepStrictEqual(ids,[selected,selected.slice(0,-1)+'2']) &&
    compact.before.length && compact.before.every(h=>hashPattern.test(h)) && isDeepStrictEqual(compact.before,compact.after) &&
    ids.every(key=>compact.retained.includes(key)) && policy.compactionDelete===true &&
    policy.evidenceFileDelete===false && policy.evidenceFileDeletePermission==='blocked-for-all-roles','wrong retained evidence');
  const root='/lab/analysis/events/evidence';
  assert(a.eventId===selected && a.other===ids[1] && a.role==='development-off' &&
    a.content===a.before && a.manifestEvent===selected && a.entry==='evidence/snapshot/'+selected+'.ppm' && a.expiresAtMs===a.now+60000 && a.maxAgeMs>=60000 &&
    hashPattern.test(a.before) && a.before===a.after && a.responses.length===8,'unbound evidence selection');
  const expected=[['/bundle-token',200],['/bundle',200],['',200],['/bundle',400,'evidence bundle token is invalid'],
    ['/bundle',400,'evidence bundle link has expired'],['',403,'evidence file deletion is disabled by policy'],
    ['/bundle-token',200],['/bundle',200]];
  for(const [j,[suffix,status,reason]] of expected.entries()){
    const r=a.responses[j];
    assert(r.route===root+suffix && r.method===(j===5?'DELETE':'GET') && r.status===status &&
      r.reason===reason && r.bytes>0 && hashPattern.test(r.sha256),'wrong evidence operation');
  }
  assert(a.release.eventId===selected && a.release.expiresAtMs===a.expiresAtMs &&
    a.responses[7].sha256!==a.responses[1].sha256,'unrelated release-safe bundle');
  assert.equal(a.responses[7].sha256,a.release.digest,'download owner mismatch');
  loadOperator('./managed_api_observations.mjs').verifyReleaseBytes(a.release,selected,a.expiresAtMs,'test','test',a.restricted);
  assert.equal(a.responses[2].sha256,a.before,'wrong evidence file');
}
function operationMeasurements(def,load){
  const {id}=def,group=operationGroups.get(id),delegated=screenConditions(def,'stabilization');
  const direct=kind=>!delegated.includes(kind);
  const whole=(name,kind='normal')=>{
    const g=load(name);
    g.assertions();
    g.add(kind,0,g.lines.length-1);
  };
  for(const c of stabilizationCommands([def])){
    const gate=load(c.slice(7));
    gate.add('normal',0,gate.lines.length-1);
  }
  if(id==='EVT-029'){
    const gate=load(storageGate),first=gate.lines.findIndex(s=>s.startsWith('storage-event '));
    verifyEventStorage(gate.lines);
    gate.add('normal',first,gate.lines.findLastIndex(s=>s.startsWith('storage-event ')));
    gate.add('error',gate.lines.findIndex(s=>s.startsWith('storage-series ')));
    gate.add('boundary',0,gate.lines.length-1);
    return;
  }
  const api=load(sourceGate),rows=api.records();
  const select=(gate,kind,predicate,after=-1)=>{
    const index=gate.records().findIndex((r,i)=>i>after && predicate(r));
    assert(index>=0,'missing '+id+' '+kind+' operation after '+(after+1));
    if(direct(kind))gate.add(kind,index);
    return index;
  };
  const match=(route,method,status,role)=>r=>r.route===route && r.method===method && r.status===status &&
    r.role===role && hashPattern.test(r.sha256);
  const call=(gate,kind,route,method='GET',status=200,after=-1,role=gate===api?'admin':'development-off')=>
    select(gate,kind,match(route,method,status,role),after);
  const role=(kind,route,who,status,after=-1)=>select(api,kind,r=>r.roleWindow==='response' &&
    r.sample?.exposed===false && match(route,'GET',status,who)(r.sample),after);
  const denial=(kind,route,after=-1)=>{
    const i=call(api,kind,route,'GET',403,after,'viewer');
    assert(rows[i+1]?.viewerDenied===route && isDeepStrictEqual(rows[i+1].fields,['error']),'missing viewer denial');
    if(direct(kind))api.add(kind,i+1);
    return i;
  };
  const clean=(object,keys)=>assert(keys.split(' ').every(k=>object?.[k]===false),'unexpected side effect '+id);
  const reviews='/ops/api/events/reviews',client='/client/api/views/1';
  if(apiProjections[id]){
    const [suffix,schema,key,forbidden]=apiProjections[id],route='/ops/api/'+suffix;
    const first=call(api,'normal',route),denied=denial('normal',route,first);
    const next=call(api,'normal',route,'GET',200,denied);
    for(const index of [first,next]){
      const body=rows[index].observed;
      assert(body.ok===true && body.schema==='media-server.ops.'+schema+'.v1' &&
        Array.isArray(body[key]) && body[key].length && body.boundaries?.opsOnly===true &&
        body.boundaries.readOnly===true,'wrong projection '+id);
      clean(body.boundaries,'sourceRegistryWritePerformed publishedViewWritePerformed '+forbidden);
      projectionDetails(id,body,body[key]);
    }
    assert.deepEqual(rows[first].observed[key],rows[next].observed[key],'changed projection response');
    const comparison=rows[next+1];
    assert(comparison?.comparedProjection===route && hashPattern.test(comparison.previous) &&
      comparison.previous===comparison.next,'projection changed');
    api.add('normal',next+1);
    return;
  }
  if(group==='health'){
    const dashboard=rows[call(api,'normal',client+'/dashboard')].observed;
    assert(dashboard.ok && dashboard.view?.viewId==='1' && dashboard.view.sourceId==='1' &&
      message(dashboard.health?.status) && typeof dashboard.health.live==='boolean','wrong dashboard source');
    if(id==='SRC-012'){
      const body=rows[call(api,'normal','/ops/api/source-health')].observed;
      assert(body.ok && body.schema==='media-server.ops.source-health.v1' && body.summary.total===body.sourceHealth.length &&
        body.sourceHealth.filter(r=>r.sourceId==='1' && r.status===dashboard.health.status).length===1,'wrong source health');
    }else{
      const body=rows[call(api,'normal',client+'/events')].observed;
      assert(body.ok && body.view.viewId==='1' && body.view.sourceId==='1' && body.events.provided && body.events.storageEnabled);
      role('normal',client+'/events','viewer',200);
    }
    return;
  }
  if(group==='logs' || group==='trend'){
    role('normal','/ops/dashboard','operator',200);
    const route='/ops/api/runtime/status',read=role('normal',route,'operator',200);
    role('error',route,'viewer',403,read);
    return;
  }
  if(id==='SAFE-097'){
    const route=client+'/events/search',at=role('normal',route,'integrator',200);
    const body=rows[at].sample.data.selected;
    assert(body.ok && body.integratorOnly && body.role==='integrator' && body.publishedViewScoped &&
      body.searchDslValid && body.schema==='media-server.integrator.scoped-event-search.v1','unscoped event search');
    clean(body,'modelProviderDependency runtimeProviderCallPerformed rawEvidenceIncluded');
    role('error',route,'viewer',403);role('boundary',route,'anonymous',401);
    return;
  }
  if(group==='disabled' || group==='registry' && id!=='SAFE-012'){
    const disabled=group==='disabled',view=id==='SRC-020' || id==='SAFE-011';
    const stage=disabled?(view?'SRC-019':'SRC-010'):(view?'SRC-018':'SRC-009');
    const end=api.lines.findIndex(s=>s.startsWith('[pass] '+stage+' '));
    const start=rows.findLastIndex((r,i)=>i<end && r.method===(disabled?'DELETE':'PUT') &&
      r.route==='/ops/api/'+(view?'views':'sources')+'/1');
    api.add('normal',start,end);
    checkRegistryStage(stage,[api],[api.lines.slice(start,end+1).join('\n')],new Set([api]),id);
    if(disabled){
      const restore=call(api,'normal',rows[start].route,'PUT',200,end);
      const item=view?'view':'source',value=rows[restore].observed[item];
      assert(value[item+'Id']==='1' && value.enabled && rows[restore].request[item+'Id']==='1' &&
        rows[restore].request.enabled===true && rows[restore].observed.status==='updated','wrong registry input');
      const back=rows[call(api,'normal',client,'GET',200,restore)].observed;
      assert(back.ok && back.view.viewId==='1' && back.view.sourceId==='1','wrong restored view');
    }else{
      const request=rows[start].request;
      assert(view?request?.viewId==='1' && request.sourceId==='2' && isDeepStrictEqual(request.allowedRuleIds,['13','14']):
        request?.sourceId==='1' && request.kind==='file' && request.enabled===true,'wrong registry input');
      whole(atomicGate,'error');assetMeasurements(load);
    }
    return;
  }
  if(group==='review'){
    const at=select(api,'normal',r=>r.reviewAction),a=rows[at].reviewAction;
    const action={persistent:true,separate:true,postChanged:false,eventId:'source-proof-1',action:'review-needed',target:'operatorReviewQuestions',
      schema:'media-server.ops.vlm-review-action-state.v1',note:'[redacted-review-note]',actionNote:'[redacted-review-note]'};
    assert(a.role==='admin' && a.method==='PUT' && a.route===reviews+'/'+action.eventId && a.read===reviews &&
      a.eventId===action.eventId && a.other==='source-proof-900000' && a.input.action===action.action &&
      a.input.target===action.target && a.separate===true && a.post===true &&
      hashPattern.test(a.prior) && a.prior===a.peer && hashPattern.test(a.before) && a.before===a.after,'wrong action scope');
    assert.deepEqual(a.actions,[action,action,action],'wrong review append or readback');
    const contract=load('vlm-review-action-workflow'),checks=contract.assertions();
    const fallback=contract.lines.indexOf(checks[0]),external=contract.lines.indexOf(checks.at(-1));
    assert(checks[0].includes('fallback, excluded actions') && checks.at(-1).includes('external event, metadata'));
    contract.add('error',id==='LAB-060'?fallback:external);
    if(direct('boundary'))contract.add('boundary',id==='LAB-060'?fallback:external);
    if(id==='LAB-060'){
      const fixture=JSON.parse(fs.readFileSync(path.join(projectRoot,'test/fixtures/vlm_review_action_workflow/cases.json')));
      assert(fixture.workflow.primaryAction==='accept' && fixture.workflow.fallbackAction===a.input.action &&
        fixture.fallback.action===a.input.action && fixture.fallback.target===a.input.target &&
        fixture.actions.some(item=>item.action===a.input.action && item.target===a.input.target) &&
        fixture.excluded.every(item=>item.id!==a.input.action && message(item.reason)) &&
        ['license','provenance','privacy','operation'].every(k=>message(fixture.review[k])),'wrong action fallback');
    }
    assert(a.later.auditCount>a.earlier.auditCount && a.earlier.files['events.jsonl']===a.before &&
      ['files','post','storage','sessions','activity'].every(k=>Object.keys(a.earlier[k]).length &&
        isDeepStrictEqual(a.earlier[k],a.later[k])),'review changed delivery or media');
    role('normal',reviews,'operator',200);
    role('error',reviews,'viewer',403);
    if(direct('boundary'))api.add('boundary',at);
    return;
  }
  const lab=load(labGate),samples=lab.records();
  if(group==='registry'){
    for(const [path,owner] of [['profiles','LAB-003'],['rules','LAB-007']]){
      const start=call(lab,'normal','/lab/analysis/'+path,'POST',201);
      lab.add('normal',start+1,start+2);
      compareLabDocument(owner,'normal',samples.slice(start,start+3),new Set([lab]));
    }
    whole(durableGate,'error');assetMeasurements(load);
    return;
  }
  if(group==='evidence'){
    const kind=k=>direct(k)?k:'normal';
    const at=select(lab,kind('boundary'),r=>r.selected),compact=samples[at],base='/lab/analysis/events';
    const root=base+'/evidence',i=select(lab,'normal',r=>r.evidenceAccess,at);
    validateBundle(compact,samples[i].evidenceAccess);
    const {selected}=compact;
    if(direct('error'))lab.add('error',i);
    if(roleAnchor(def,'normal'))role('normal',def.uiCases.find(x=>x.id===id).route,'operator',200);
    denial(kind('error'),root);denial(kind('boundary'),root+'/bundle-token');
    if(id==='EVT-015'){
      const path=base+'/records/compactions',item=path+'/'+compact.name;
      const read=call(lab,'normal',item),del=call(lab,'normal',item,'DELETE',200,read);
      const empty=call(lab,'boundary',path,'GET',200,del);
      assert(samples[read].sha256===compact.compactSha256 && samples[read].observed.eventId===selected &&
        samples[del].observed.deleted && samples[empty].observed.files.length===0 &&
        compact.removed===compact.name && empty<at,'wrong compaction removal');
    }
    return;
  }
  if(group==='profiles'){
    const path='/ops/api/vlm/profiles',first=call(lab,'normal',path,'POST',201);
    const key=samples[first].request.id,target=path+'/'+key;
    assert(/^review4-\d{9}$/.test(key),'wrong profile');
    const denied=call(lab,'normal',target,'PUT',400,first);
    const put=call(lab,'normal',target,'PUT',200,denied);
    const get=call(lab,'normal',target,'GET',200,put);
    for(const index of [first,put,get]){
      const item=samples[index].observed.vlmProfile;
      assert(item.id===key && item.promptProfile.id==='event-review-default' && item.activation.enabled===false &&
        item.evaluation.status==='not-run' && (index===get || samples[index].request.id===item.id),'wrong profile readback');
      clean(item.contractInvariants,'runtimeVlmCallPerformed eventPostPayloadChanged sidecarStored rtspOrWebrtcMediaPathChanged');
    }
    assert(samples[denied].request.id===key && samples[denied].request.schema==='invalid' &&
      samples[first].observed.vlmProfile.activation.disabledReason==='review4-created' &&
      [samples[put].request,samples[put].observed.vlmProfile].every(v=>v.activation.disabledReason==='review4-updated'),
      'profile change missing');
    assert.deepEqual(samples[put].observed.vlmProfile,samples[get].observed.vlmProfile,'different saved profile');
    const del=call(lab,'normal',target,'DELETE',200,get),gone=call(lab,'normal',target,'GET',404,del);
    const list=call(lab,'normal',path,'GET',200,gone);
    assert(samples[del].observed.ok && samples[list].observed.profiles.every(p=>p.id!==key),'profile still present');
    role('normal',path,'viewer',403);
    return;
  }
  if(group==='dryRun'){
    if(id==='SAFE-028'){
      role('normal','/ops','operator',200);
      role('error','/ops','operator',200);
    }
    const path='/ops/api/vlm/install-connection/dry-run';
    const local=call(lab,'normal',path),invalid=call(lab,'error',path,'GET',400,local);
    const cloud=call(lab,'error',path,'GET',200,invalid);
    for(const index of [local,cloud]){
      const body=samples[index].observed,guard=body.privacyTransferGuard;
      assert(body.schema==='media-server.vlm-install-connection-dry-run.v1' &&
        body.sourceRecommendation.schema==='media-server.vlm-recommendation.v1' &&
        body.decision.singleSelectionRequired===true && body.decision.automaticMultiInstallAllowed===false &&
        guard.externalTransfer===(index===cloud) && guard.gate.providerCallAllowed===false &&
        (index===local || guard.externalTransferWarningRequired && guard.gate.status==='blocked'),'wrong transfer gate');
      clean(guard.redaction,'credentialMaterialStored promptStored rawProviderResponseStored sourceUrlStored rawFrameBytesStored');
      clean(body.contractInvariants,'installPerformed connectionPerformed runtimeVlmCallPerformed profileStored sidecarStored cloudProviderApiCalled');
      if(id==='SAFE-028')clean(body.contractInvariants,'credentialsStored eventPostPayloadChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged viewerClientExposureAdded');
    }
    denial('error',path);
    if(direct('boundary'))assetMeasurements(load);
    return;
  }
  const policy='eventRecordSchemaChanged eventPostPayloadChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged '+
    'wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged viewerClientExposureAdded runtimeVlmCallPerformed cloudProviderApiCalled autoRuleApplied';
  const compact=samples.find(r=>r.selected);
  assert(compact?.ids?.length===2 && compact.ids[0]===compact.selected && compact.ids[1]===compact.selected.slice(0,-1)+'2' &&
    /^compaction-\d{9}-1$/.test(compact.selected),'wrong search inputs');
  if(group==='search' || id==='SAFE-052'){
    const read=call(lab,'normal',reviews),memory=samples[read].observed.memorySearch;
    assert(memory.schema==='media-server.ops.incident-memory-search-view.v1' &&
      memory.modelProviderDependency===false && memory.viewerClientExposureAdded===false,'wrong memory search view');
    const review=memory.vlmSummaryCandidateReview;
    assert(review.opsOnly===true && review.schema==='media-server.ops.vlm-summary-candidate-review.v1' &&
      review.sourceCandidateReport.candidates.some(c=>c.eventId===compact.selected),'unrelated summary candidate');
    let after=read;
    for(const [n,word] of ['review4','orchard','unmatchedterm'].entries()){
      after=select(lab,n===2?'error':n?'boundary':'normal',r=>r.query===word,after);
      const q=samples[after],ids=n<2?[compact.ids[n]]:[];
      assert.deepEqual(q.actual,ids,'wrong search selection');
      assert.deepEqual(q.terms,[word]);
      assert.deepEqual(q.candidates,compact.ids.map((eventId,k)=>({eventId,exactTerm:k===n,included:k===n})));
      clean(q.contract,policy);
      if(!direct(n===2?'error':'boundary') && n)lab.add('normal',after);
    }
    role('normal',reviews,'operator',200);role(direct('error')?'error':'normal',reviews,'viewer',403);
    return;
  }
  const draftRoute='/ops/api/vlm/rule-suggestion-drafts';
  const read=call(lab,'normal',draftRoute),body=samples[read].observed;
  const selected=select(lab,'normal',r=>r.draftSelection,read),draft=samples[selected].draftSelection;
  const contract=body.workflowContract;
  assert(selected===read+1 && body.status==='draft-only-manual-save-required' &&
    body.sourceCandidateReport.schema==='media-server.vlm-rule-suggestion-candidates.v1' &&
    contract.opsOnly && contract.manualSaveRequired && contract.draftOnly &&
    draft.eventId===compact.selected && draft.other===compact.ids[1] && draft.excluded===1 &&
    draft.candidate==='line-crossing-manual-review' && draft.kind==='line-crossing' &&
    draft.source==='vlm-observation-sidecar-rule-suggestion' && hashPattern.test(draft.before) && draft.before===draft.after,
    'wrong manual suggestion or registry write');
  clean(contract,policy+' ruleRegistryWritePerformed autoProfileApplied');
  role('normal',draftRoute,'operator',200);role(direct('error')?'error':'normal',draftRoute,'viewer',403);
  if(direct('boundary')){
    lab.add('boundary',selected);
    if(id==='LAB-044')assetMeasurements(load);
  }
}

// 역할 창과 다른 실행의 ID를 합치지 않는다. 격리 LAB 안에서만 저장·거부·복원·삭제 순서를 정한다.
const vlmWindows=new Set(['EVT-034','LAB-051','LAB-038','SAFE-025','SAFE-024','UI-111']);
function vlmMeasurements(def,load,result,files){
  const id=def.id;
  const whole=name=>{
    const gate=load(name);
    gate.add('normal',0,gate.lines.length-1);
  };
  if(id==='UI-111'){
    whole('v390-vlm-promotion-trust-boundary');
    return;
  }
  if(id==='EVT-034'||id==='LAB-051')whole(staticCommands(def)[0].slice(7));
  else{
    whole(operationalGate);
    const matches=[...files.keys()].filter(file=>path.basename(file)==='vlm-operational.json');
    assert.equal(matches.length,1,'missing operational report');
    const [file]=matches;
    result.normal.push({file,sha256:files.get(file),path:['runtimeEvidence',id==='SAFE-024'?'privacyTransferGuard':'runtimeOptInContract']});
  }
  const lab=load(labGate),rows=lab.records(),base='/ops/api/vlm/profiles';
  const locate=(from,method,route,status)=>rows.findIndex((r,i)=>i>from && r.method===method && r.role==='development-off' &&
    r.route===route && r.status===status);
  const start=locate(-1,'POST',base,201),key=rows[start]?.request?.id;
  assert(/^review4-\d{9}$/.test(key),'missing owned VLM profile');
  const url=base+'/'+key,end=locate(locate(start,'DELETE',url,200),'GET',url,404);
  const dry='/ops/api/vlm/install-connection/dry-run';
  const blocked=locate(locate(start,'PUT',url,200),'GET',dry,200);
  const cloud=locate(blocked,'GET',dry,200);
  if(id==='SAFE-024'){
    const first=locate(-1,'GET',dry,200),denied=locate(first,'GET',dry,400);
    lab.add('normal',first,denied);
    lab.add('normal',blocked);
    return;
  }
  const first=locate(start,'GET',url,200),prior=locate(blocked,'GET',url,200);
  const last=locate(cloud,'PUT',url,200);
  const missing=locate(last,'GET',url,200),restore=locate(missing,'PUT',url,200);
  const restored=locate(restore,'GET',url,200);
  const bundle=rows.findIndex(r=>r.vlmBundle),tap=rows.findIndex(r=>r.activeTapAssets);
  const deleted=locate(start,'DELETE',url,200);
  assert(start<first && first<blocked && blocked<prior && prior<cloud && cloud<last && last<missing && missing<restore && restore<restored &&
    restored<bundle && bundle<tap && tap<deleted && deleted<end,'missing VLM lifecycle');
  const api=load(sourceGate);
  if(id==='EVT-034'){
    const post=api.records().findIndex(r=>r.managedPost);
    api.add('normal',post);
    const state=load('analysis-state');
    const at=state.lines.indexOf('[pass] V300 S04 missing-runtime stays VLM-only');
    assert(at>0 && state.lines[at+1]==='[pass] V300 S04 timeout drops VLM task without media backpressure',
      'missing queue rejection or timeout');
    state.add('error',at,at+1);
  }
  if(id==='LAB-038'){
    const i=api.records().findIndex(r=>r.role==='viewer' && r.route===base && r.status===403);
    api.add('normal',i);
  }
  lab.add('normal',start,first);
  lab.add('normal',prior,restored);
  lab.add('normal',deleted,locate(end,'GET',base,200));
  if(id!=='LAB-051'){
    const denied=locate(start,'PUT',url,400);
    assert(denied>start && denied<first,'missing same-profile refusal');
    lab.add('error',denied);
  }
  lab.add('error',id==='LAB-051'?prior:cloud,id==='LAB-051'?cloud-1:missing);
  if(id==='EVT-034')lab.add('boundary',cloud,restored);
  else{
    assetMeasurements(load);
    lab.add('boundary',bundle,tap);
  }
}

// 동일 프로필의 실제 원본 좌표에서 잘못된 필드 한 개와 저장 전후의 동일성을 확인한다.
function verifyVlmWrites(id,kind,rows){
  const base='/ops/api/vlm/profiles';
  if(kind==='boundary' && id!=='EVT-034'){
    const data=rows.find(r=>r.vlmBundle)?.vlmBundle;
    const prior=data?.prior;
    assert(data?.requests===12 && /^review4-\d{9}$/.test(prior?.id) && hashPattern.test(prior.profile) &&
      prior.files.length && prior.files.every(x=>hashPattern.test(x)) && prior.registry===rows.find(r=>r.activeTapAssets)?.activeTapAssets.before.registry &&
      isDeepStrictEqual(prior,data.returnedProfile),'VLM bundle changed state');
    checkAssetReturn(rows,true,true);
    assert.deepEqual(data.dispatch,loadOperator('./managed_api_observations.mjs').bundleDispatch(projectRoot),
      'wrong VLM bundle dispatch');
    checkInactive(prior.runtime,'disabled');
    return;
  }
  const calls=rows.filter(r=>r.role==='development-off' && r.route?.startsWith('/ops/api/vlm/'));
  const key=calls.find(r=>r.observed?.vlmProfile)?.observed.vlmProfile.id;
  const url=base+'/'+key;
  assert(/^review4-\d{9}$/.test(key),'wrong profile owner');
  function checkInactive(runtime,status){
    assert(runtime?.status===status && runtime.defaultEnabled===false && runtime.runtimeCallAllowed===false &&
      runtime.providerCallAllowed===false && ['runtimeVlmCallPerformed','sidecarStored','cloudProviderApiCalled',
      'eventPostPayloadChanged','rtspOrWebrtcMediaPathChanged'].every(k=>runtime.sideEffects?.[k]===false),
      'unexpected VLM activity');
  }
  const take=(method,status,path=url)=>{
    const c=calls.shift();
    assert(c?.route===path && c.method===method && c.status===status && hashPattern.test(c.sha256) &&
      (!['PUT','POST'].includes(method)||c.request?.id===key),'wrong VLM transaction');
    return c;
  };
  const read=(c,state)=>{
    const p=c.observed.vlmProfile;
    assert(p?.id===key && p.promptProfile.id==='event-review-default' && p.activation.enabled===false &&
      p.evaluation.status==='not-run','wrong stored profile');
    checkInactive(p.runtimeContract,state);
    return p;
  };
  let valid;
  if(kind==='normal'){
    const created=read(take('POST',201,base),'disabled');
    assert(created.activation.disabledReason==='review4-created' && take('PUT',400).request.schema==='invalid','wrong profile create/reject');
    valid=take('PUT',200);
    const updated=read(valid,'disabled');
    assert.equal(updated.activation.disabledReason,'review4-updated');
    assert.deepEqual(read(take('GET',200),'disabled'),updated,'wrong saved profile');
  }
  if(kind==='normal'||(kind==='error'&&id==='LAB-051')){
    const original=take('GET',200);
    const before=read(original,'disabled');
    if(valid)assert.deepEqual(before,valid.observed.vlmProfile,'profile changed before refusal');
    const changes={provider:'unsupported',model:'unsupported',runtime:'unsupported',promptProfile:{id:''},
      evaluation:{},activation:{enabled:false,status:'unsupported',fallbackProfileId:'',disabledReason:'review4-updated'},
      privacyGuard:{schema:'invalid'}};
    let prior=valid?.profileInput;
    for(const field of [...Object.keys(changes),'runtimeContract']){
      const bad=take('PUT',400),after=take('GET',200);
      const fields=bad.profileInput;
      if(prior)assert.deepEqual([...new Set([...Object.keys(fields),...Object.keys(prior)])].filter(k=>fields[k]!==prior[k]),
        [field],'wrong profile refusal field');
      if(field==='runtimeContract')assert.equal(bad.request.runtimeContract.runtimeCallAllowed,true);
      else assert.equal(fields[field],digest(JSON.stringify(changes[field])),'wrong rejected profile value');
      assert.equal(original.sha256,after.sha256,'profile changed on refusal');
      assert.deepEqual(after.observed,original.observed,'profile refusal readback differs');
    }
  }
  if(kind==='error' && id!=='LAB-051')assert.equal(take('PUT',400).request.schema,'invalid');
  if(kind==='normal'||id!=='LAB-051'){
    const dry=take('GET',200,'/ops/api/vlm/install-connection/dry-run').observed;
    assert(dry.pcCapability?.runtimeReadiness==='missing' &&
      dry.options.some(o=>o.id==='local-qwen3-vl-8b' && o.impact?.localRuntimeReadiness?.status==='missing') &&
      dry.contractInvariants.runtimeVlmCallPerformed===false,'missing-model recommendation differs');
    const missing=take('PUT',200);
    if(valid)assert.deepEqual(Object.keys(valid.profileInput).filter(field=>valid.profileInput[field]!==missing.profileInput?.[field]),
      ['runtimeContract'],'missing model changed unrelated fields');
    const refused=read(missing,'missing-model');
    assert.deepEqual(read(take('GET',200),'missing-model'),refused,'missing-model readback differs');
    if(kind!=='error'){
      const reset=take('PUT',200);
      if(valid)assert.deepEqual(reset.profileInput,valid.profileInput,'wrong restored profile');
      const restored=read(take('GET',200),'disabled');
      assert.deepEqual(restored,read(reset,'disabled'),'wrong restored state');
      if(valid)assert.deepEqual(restored,valid.observed.vlmProfile,'restored different profile');
    }
  }
  if(kind==='normal'){
    take('DELETE',200);take('GET',404);
    assert(!take('GET',200,base).observed.profiles.some(x=>x.id===key),'deleted VLM profile remains');
  }
  assert.equal(calls.length,0,'unconsumed VLM write');
}

// 역할별 주 요청에 붙는 별도 명령도 같은 실행의 봉인 파일과 실제 연속 행으로 제한한다.
function ruleSupport(id,files,read){
  const result=[];
  function gate(name){
    const matches=[...files.keys()].filter(f=>f.endsWith('-'+name+'.log'));
    assert.equal(matches.length,1,'missing rule gate '+name);
    const [file]=matches,lines=read(file).toString().trimEnd().split(/\r?\n/);
    const add=(first,last)=>{
      assert(first>=0 && last>=first && last<lines.length,'missing rule observations');
      result.push({file,sha256:files.get(file),lines:[first+1,last+1]});
    };
    return {lines,add};
  }
  if(intakeScreens.has(id)){
    // 정적 준비 계약과 실제 관리자 조회는 서로 대체할 수 없다.
    if(id==='SRC-032'){
      const contract=gate(intakeGate);
      contract.add(0,contract.lines.length-1);
    }
    const api=gate(sourceGate);
    const matches=api.lines.flatMap((line,i)=>{
      if(!line.startsWith('{'))return [];
      const r=JSON.parse(line);
      return r.role==='admin' && r.method==='GET' && r.route==='/ops/api/events/reviews' && r.status===200?[i]:[];
    });
    // 해당 검사의 최초 읽기는 역할 전환과 이후 사건 편집보다 먼저 수행된다.
    assert(matches.length && matches[0]<api.lines.findIndex(line=>line.startsWith('{"roleWindow":')),
      'missing initial intake review response');
    api.add(matches[0],matches[0]);
  }
  if(id==='RULE-092'){
    const {lines,add}=gate(labGate),rows=lines.map(s=>s.startsWith('{')?JSON.parse(s):{});
    // 프로필 중복은 validation panel이 담당하며 서버 재생성 거부는 두 규칙 종류에 적용한다.
    for(const [collection,single] of [['rules','rule'],['va-rules','vaRule']]){
      const path='/lab/analysis/'+collection;
      const i=rows.findIndex(r=>r.route===path && r.method==='POST' && r.status===201);
      const [create,denied,list]=rows.slice(i,i+3);
      const key=create?.request?.id,item=create?.observed?.[single];
      assert(key && item?.id===key && denied.request?.id===key && denied.status===400 && denied.method==='POST' &&
        list.status===200 && list.method==='GET' && [create,denied,list].every(r=>r.role==='development-off'&&r.route===path) &&
        isDeepStrictEqual(list.observed?.[single+'s']?.filter(x=>x.id===key),[item]),'wrong duplicate rejection '+collection);
      add(i,i+2);
    }
  }
  if(id==='UI-049'||id==='SAFE-056'){
    const {lines,add}=gate('analysis-state'),prefix='[safe-056-cross-zone] ';
    const i=lines.findIndex(s=>s.startsWith(prefix));
    assert(i>=0 && lines[i+1]==='[pass] ReEntryScenario emits configured cross-zone re-entry candidate' &&
      lines[i+2]==='[pass] ReEntryScenario filters configured cross-zone destinations','missing configured re-entry');
    assert.deepEqual(JSON.parse(lines[i].slice(prefix.length)),{configuredZonesObserved:true,configuredZoneMode:'configured-zones',
      eventType:'re-entry',WebRTCSchemaChanged:false,schemaChanged:false,mediaPathChanged:false,viewerClientExposureAdded:false});
    add(i,i+2);
    const contract=gate('v260-scenario-cross-zone-reentry');
    contract.add(0,contract.lines.length-1);
  }
  return result;
}

function operatorMeasurements(def,{files,read}){
  const result={normal:[],error:[],boundary:[]},kinds=Object.keys(result);
  const load=name=>{
    const matches=[...files.keys()].filter(file=>path.basename(file).endsWith('-'+name+'.log'));
    assert.equal(matches.length,1,'missing or ambiguous operator gate '+name);
    const [file]=matches,sha256=files.get(file),bytes=read(file);
    assert.equal(digest(bytes),sha256,'operator source changed');
    const lines=bytes.toString('utf8').trimEnd().split(/\r?\n/);
    const add=(kind,start,last=start)=>{
      assert(start>=0 && last>=start && last<lines.length,'missing operator measurement: '+kind);
      result[kind].push({file,sha256,lines:[start+1,last+1]});
    };
    let parsed;
    const records=()=>parsed??=lines.map(s=>s.startsWith('{')?JSON.parse(s):{});
    const assertions=()=>{
      if(!verifiedOutputs.has(files))verifiedOutputs.set(files,new Map());
      const cache=verifiedOutputs.get(files),key=name+':'+sha256;
      if(!cache.has(key))cache.set(key,verifiedAssertions(name,lines));
      return cache.get(key);
    };
    return {lines,add,records,file,sha256,assertions};
  };
  if(tapLifecycle.has(def.id)){
    tapMeasurements(def.id,load(labGate));
    return result;
  }
  if(def.id==='VMS-INTEGRATIONS'){
    for(const name of ['v390-event-storage-application-boundary','vlm-profile-storage']){
      const g=load(name);g.add('normal',0,g.lines.length-1);
    }
    return result;
  }
  if(['SAFE-039','SAFE-095'].includes(def.id)){
    const bridge=def.id==='SAFE-039',auth=load('auth-routes'),api=load(sourceGate);
    const line=auth.records().findIndex(row=>row.authCheck===(bridge?'field_bridge':'timeline'));
    const route=bridge?'/ops/api/source-registry/field-bridge-condition-gates':'/ops/api/events/reviews';
    const rows=api.records(),first=rows.findIndex(row=>row.route===route && row.role==='admin' && row.status===200);
    const denied=rows.findIndex((row,i)=>i>first && row.route===route && row.role==='viewer' && row.status===403);
    const start=rows.findLastIndex((row,i)=>i<first && row.effects);
    const end=rows.findIndex((row,i)=>i>first && row.effects);
    for(const kind of kinds)auth.add(kind,line);
    api.add('normal',first);api.add('error',denied,denied+1);
    api.add('boundary',start);api.add('boundary',first);api.add('boundary',end);
    return result;
  }
  if(['EVT-027','SAFE-084'].includes(def.id)){
    const gate=load(storageGate),start=gate.lines.findIndex(l=>l.startsWith('storage-series '));
    const end=gate.lines.findLastIndex(l=>l.startsWith('storage-event '));
    verifyEventStorage(gate.lines);
    gate.add('normal',start,end);gate.add('error',start+1,end);gate.add('boundary',start,end);
    return result;
  }
  if(def.id==='SAFE-217'){
    const gate=load(durableGate);
    gate.assertions();gate.add('normal',0,gate.lines.length-1);
    const failure=gate.lines.findIndex(line=>line.includes('parent') && line.startsWith('[pass]'));
    gate.add('error',failure,gate.lines.length-1);
    const api=load(sourceGate),rows=api.records();
    const post=rows.findIndex(row=>row.managedPost);
    const first=rows.findLastIndex((r,i)=>i<post && r.bundleAsset && r.method==='GET' && r.bundleAsset.startsWith('/ops/') && r.bundleAsset.endsWith('.js'));
    assert(first>0,'missing asset window');
    const last=rows.findLastIndex((r,i)=>i<post && r.bundleAsset);
    api.add('boundary',first-1,last);api.add('boundary',post);
    return result;
  }
  if(def.id==='LAB-050'){
    const gate=load('vlm-install-connection-dry-run'),rows=gate.records();
    const start=rows.findIndex(r=>r.dryRun==='unsupported-local-only');
    gate.add('normal',0,gate.lines.length-1);gate.add('error',start,rows.findIndex(r=>r.dryRun==='standard-missing-runtime-tools'));
    gate.add('boundary',rows.findIndex(r=>r.dryRun==='unsupported-cloud-allowed-without-opt-in'),
      rows.findIndex(r=>r.dryRun==='unsupported-cloud-allowed-with-opt-in'));
    return result;
  }
  if(def.id==='LAB-072'){
    const gate=load('v260-runtime-dashboard-trends');
    gate.add('normal',0,gate.lines.length-1);
    for(const [kind,phrase] of [['error','page-local'],['boundary','without persistent storage']])
      gate.add(kind,gate.lines.findIndex(l=>l.startsWith('[pass] ') && l.includes(phrase)));
    return result;
  }
  if(metadataOwners.has(def.id)){
    const gate=load(labGate),rows=gate.records(),transport=mediaOperations.get(def.id);
    // 같은 명령에서 다른 스트림 또는 별도 자산 요청의 결과를 가져올 수 없다.
    let indices=rows.flatMap((v,i)=>v.command===transport?[i]:[]);
    if(transport==='SSE'){
      indices=selectedTapInterval(rows);
    }else assert.equal(indices.length,1,'missing owned metadata samples');
    for(const kind of kinds)for(const i of indices)gate.add(kind,i);
    return result;
  }
  if(vlmWindows.has(def.id)){
    vlmMeasurements(def,load,result,files);
    return result;
  }
  if(scopedSources.has(def.id)){
    const required=authOperations.get(def.id);
    if(required){
      const {records,add}=load(required.gate);
      const rows=records(),start=rows.findIndex(r=>r.authCheck===required.op);
      const end=def.id==='SRC-023'?rows.findIndex(r=>r.authCheck==='crossView'):start;
      for(const kind of kinds)if(!uiOwnedConditions(def).includes(kind))add(kind,start,end);
    }else{
      const {lines,add}=load(sourceGate);
      const count={sources:6,edit:2,views:4,mapping:2}[registryStages.get(def.id)];
      const end=lines.findIndex(s=>s.startsWith('[pass] '+def.id+' '));
      const positions=lines.flatMap((s,i)=>i<end && s.startsWith('{')?[i]:[]);
      add('normal',positions.at(-count),end);
    }
    return result;
  }
  if(def.id==='SRC-065'){
    const {lines,add}=load(sourceGate);
    const indexes=lines.flatMap((s,i)=>s.startsWith('{') && JSON.parse(s).route===providerRoute?[i]:[]);
    assert.equal(indexes.length,3,'missing provider exchange');
    add('normal',indexes[0],indexes[2]+1);
  }
  if(assertionOwners.has(def.id))assertionMeasurements(def,load);
  else if(operationGroups.has(def.id))operationMeasurements(def,load);
  else if(['LAB-007','LAB-008'].includes(def.id))ruleMeasurements(def,load);
  if(assertionOwners.has(def.id) || operationGroups.has(def.id) || ['LAB-007','LAB-008'].includes(def.id))return result;
  if(def.id==='CLIENT-004'){
    const {lines,add}=load('v390-review4-lab-core-api');
    const select=fn=>{
      const matches=lines.flatMap((line,i)=>line.startsWith('{') && fn(JSON.parse(line))?[i]:[]);
      assert.equal(matches.length,1,'ambiguous ICE measurement');
      return matches[0];
    };
    const session=select(r=>r.command==='verify-webrtc-va-metadata');
    add('normal',session);add('error',session);
    add('boundary',select(r=>r.durationObservations?.assetProbe));
    return result;
  }
  if(registryRules.has(def.id)){
    const {lines,add}=load('ops-source-registry-api');
    const start=lines.findIndex(s=>s.startsWith('[pass] SRC-017 '));
    const end=lines.findIndex(s=>s.startsWith('[pass] SRC-022 '));
    assert(start>=0 && end>start,'missing owned mapping assertions');
    const records=lines.map(line=>line.startsWith('{')?JSON.parse(line):{});
    const create=records.findLastIndex((r,i)=>i<start && r.method==='POST' && r.route==='/ops/api/views' && r.request?.viewId==='1');
    const saved=records.findIndex((r,i)=>i>end && r.method==='PUT' && r.route==='/ops/api/views/1');
    const restored=records.findIndex((r,i)=>i>saved && r.method==='GET' && r.route==='/client/api/views/1' && r.status===200);
    assert(create>=0 && saved>end && restored>saved,'missing view restoration after allowed rule update');
    const policy=(view,sourceId,rules)=>view?.viewId==='1' && view.sourceId===sourceId && isDeepStrictEqual(view.allowedRuleIds,rules);
    for(const [i,method,status,sourceId,rules] of [[create,'POST',201,'1',['12','13']],
      [records.findIndex((r,i)=>i>start && r.method==='PUT' && r.route==='/ops/api/views/1'),'PUT',200,'2',['13','14']],
      [saved,'PUT',200,'1',['12','13']]]){
      const r=records[i];
      assert(r?.role==='admin' && r.method===method && r.status===status && hashPattern.test(r.sha256) &&
        policy(r.request,sourceId,rules) && policy(r.observed.view,sourceId,rules),'wrong allowed rule mutation');
    }
    assert(records[restored].role==='admin' && hashPattern.test(records[restored].sha256) &&
      policy(records[restored].observed.view,'1',['12','13']),'wrong restored client rule policy');
    add('normal',create,restored);
  }
  if(labQueries.has(def.id))labQueryMeasurements(def.id,load);
  if(identityCases.has(def.id)){
    // 같은 요청 원본의 서로 다른 계정·거부·복구 필드는 authObservation이 선택한다.
    const {op,gate}=authOperations.get(def.id);
    const {lines,add}=load(gate);
    const line=action=>lines.findIndex(s=>s.startsWith('{"authCheck":') && JSON.parse(s).authCheck===action);
    const start=op==='metadata_scope'?line(op):line(def.id==='AUTH-003'?'identity_token':'identity_session');
    for(const k of kinds)add(k,start,line(op));
  }
  for(const command of stabilizationCommands([def])){
    if(identityCases.has(def.id) && command==='verify-auth-routes')continue;
    const {lines,add}=load(command.slice(7));
    if(command==='verify-vlm-evaluation-result-workflow'){
      add('error',lines.indexOf('[pass] Ops VLM script sends candidate references without client-owned result fields'));
      add('boundary',lines.indexOf('[pass] S06 workflow does not touch Event POST or client/viewer VLM exposure'));
    }
    if(command==='verify-v260-scenario-cross-zone-reentry'){
      add('error',lines.indexOf('[pass] ReEntryScenario separates source and destination zones for configured-zones'),
        lines.indexOf('[pass] analysis state and replay baselines include A-to-B re-entry evidence'));
      add('boundary',lines.indexOf('[pass] S05 keeps event type, external schema, media path, and client exposure side effects absent'));
    }
    add('normal',0,lines.length-1);
    if(command==='verify-v390-onvif-source-view-atomicity'){
      add('error',lines.indexOf('[pass] byte-exact-update-second-write-failure'));
      add('boundary',lines.indexOf('[pass] rollback-failure-restart-recovery'),lines.indexOf('[pass] restart-pair-consistency'));
    }
    if(command==='verify-v310-operator-feature-correction'){
      add('error',lines.indexOf('[pass] ops review state persists correction, aliases, and reanalysis request separately'));
      add('boundary',lines.indexOf('[pass] review update API accepts correction payload and writes correction audit'),
        lines.indexOf('[pass] ops review API returns V310 operator correction view model with boundary flags'));
    }
  }
  if(recoveryScreens.has(def.id) || projectionContracts.has(def.id)){
    const {lines,add}=load('ops-source-registry-api');
    const records=lines.map(line=>line.startsWith('{')?JSON.parse(line):{});
    if(recoveryScreens.has(def.id))recoveryRange(records).forEach(([a,b],i)=>add(kinds[i],a,b));
    else{
      const route='/ops/api/'+projectionContracts.get(def.id)[0];
      const match=(role,status)=>r=>r.route===route && r.role===role && r.method==='GET' && r.status===status;
      const denied=records.findIndex(match('viewer',403));
      const asset=records.findIndex(r=>r.bundleAsset);
      const before=records.findLastIndex((r,i)=>i<asset && r.effects);
      const after=records.findIndex((r,i)=>i>asset && match('admin',200)(r) && records[i+1]?.comparedProjection===route);
      assert(denied<before && before<asset && asset<after,'wrong operator projection sequence');
      add('normal',records.findIndex(match('admin',200)));
      add('error',denied,denied+1);
      add('boundary',before,after+1);
    }
  }
  if(clientSummaries.has(def.id) || def.id==='SRC-029'){
    const {lines,add}=load('ops-source-registry-api');
    const select=(kind,route,status=200)=>{
      const rows=lines.flatMap((line,i)=>{
        if(!line.startsWith('{"roleWindow":"response"'))return [];
        const r=JSON.parse(line).sample;
        return r?.role==='viewer' && r.route===route?[{r,i}]:[];
      });
      assert.equal(rows.length,1,'missing scoped measurement '+route);
      const [{r,i}]=rows;
      assert(r.status===status && r.bytes>0 && r.method==='GET' && r.type==='application/json' &&
        r.exposed===false && hashPattern.test(r.sha256),'wrong scoped viewer response '+route);
      add(kind,i);
      return r.data.selected;
    };
    const empty=select('normal','/client/api/views/1/events');
    const panel=select('normal','/client/api/views/1/dashboard');
    assert(empty.ok && panel.ok && empty.view.viewId==='1' && empty.view.sourceId==='1' &&
      empty.view.showDashboard && empty.view.showEvents && panel.health.status==='offline' &&
      !panel.health.live && panel.health.lastFrameAgeMs===null,'wrong offline dashboard');
    assert.deepEqual(panel.view,empty.view,'wrong viewer source');
    const values=empty.events;
    assert(values.provided && values.storageEnabled && !values.hasMore && !values.warning && values.recent.length===0,
      'wrong empty event baseline');
    for(const [key,schema] of Object.entries({
      incidentDigest:'incident-digest',eventDigest:'event-digest',followUpDigest:'follow-up-digest',
      resolutionDigest:'resolution-digest',sourceStatusDigest:'source-status-digest',
      maintenanceDigest:'v340-maintenance-digest',clientImpactForecast:'v350-impact-forecast',
      clientOperationsNotice:'v350-operations-notice',clientActionNoticePreview:'v380-action-notice-preview'
    })){
      const value=values[key],count=['incidentDigest','eventDigest','followUpDigest','resolutionDigest'].includes(key)?0:1;
      assert(value?.schema==='media-server.client.'+schema+'.v1' && value.viewerSafe===true &&
        value.itemCount===count && (value.digestItems??value.noticeItems)?.length===count &&
        value.eventPostPayloadChanged===false && Object.entries(value).every(([k,v])=>
          !/(?:Included|Performed|Persisted|Sent|Changed)$/.test(k) || v===false),'wrong scoped event baseline '+key);
      assert.deepEqual(value,panel.events[key],'dashboard digest mismatch '+key);
    }
    if(['UI-016','UI-017'].includes(def.id)){
      const route=def.uiCases[0].route;
      const index=lines.findIndex(l=>l.startsWith('{"roleWindow":"response"') &&
        JSON.parse(l).sample.role==='viewer' && JSON.parse(l).sample.route===route);
      add('normal',index);
    }
    if(!def.uiCases.length){
      select('error','/client/api/views/1/events/search',403);
      if(def.id==='OPS-098'){
        const at=phase=>lines.findIndex(l=>l.startsWith('{"roleWindow":"'+phase+'"'));
        add('boundary',at('before'));
        select('boundary','/client/api/views/1/dashboard');
        add('boundary',at('after'));
      }else select('boundary','/client/api/views/1/dashboard');
    }
  }
  return result;
}

const projectionContracts=new Map([
  ['UI-108',['onvif/credential-provider-status','v390-onvif-credential-provider-status','providerReadiness','credentialLookupPerformed']],
  ['UI-112',['source-registry/staging-restore-validation-handoff','v390-staging-restore-validation-handoff','stagingRestoreValidationChecklist','productionRestorePerformed']],
  ...actionCatalog.map(([suffix,model,key],i)=>['LAB-'+(111+i),['actions/'+suffix,'v380-'+model,key,'actionExecutionPerformed']]),
  ['SRC-033',['source-registry/snapshot','v330-source-registry-snapshot-identity','sourceIdentity','viewerClientExposureAdded']],
  ['RULE-109',['live-operations/simulation/rule-va-what-if-replay-pack','v360-rule-va-what-if-replay-pack','whatIfReplayCandidates','ruleRegistryWritePerformed']],
  ['RULE-110',['site-operations/rule-va-what-if-by-site','v370-rule-va-what-if-by-site','ruleVaWhatIfBySiteItems','ruleRegistryWritePerformed']],
  ['OPS-089',['source-registry/backup-recovery-handoff','v330-backup-recovery-source-handoff','sourceHandoffInputs','productionRestorePerformed']],
  ...[['LAB-091','vlmProviderCalled'],['MEDIA-022','externalWhepTurnContacted'],['SRC-043','onvifDeviceContacted']].map(
    ([id,guard])=>[id,['source-registry/field-bridge-condition-gates','v340-field-bridge-condition-gates','fieldBridgeConditionGates',guard]]),
  ['SRC-047',['live-operations/field-evidence-intake','v350-field-evidence-intake','fieldEvidenceIntakeRecords','onvifDeviceContacted']],
  ['SRC-048',['live-operations/vlm-assisted-explanation','v350-vlm-assisted-explanation','vlmAssistedOpsExplanations','vlmProviderCallPerformed']],
  ['SAFE-125',['source-registry/continuity-drill/contract','v340-continuity-drill-contract','v330HandoffInputs','automaticRecoveryPerformed']],
  ['CLIENT-034',['live-operations/simulation/client-notice-preview','v360-client-notice-preview','clientNoticePreviewItems','clientNoticeSent']],
  ['CLIENT-037',['site-operations/client-notice-by-site-view-group','v370-client-notice-by-site-view-group','clientNoticeBySiteViewGroupItems','clientNoticeSent']],
]);

// 같은 모델의 사건 참조는 화면 또는 규칙의 부속 로그가 아닌 같은 API 응답에 귀속한다.
for(const [id,base] of [['UI-079','SRC-043'],['EVT-076','SRC-048'],['EVT-078','RULE-109'],['EVT-082','RULE-110'],
  ['EVT-084','LAB-119'],['EVT-085','LAB-120']])projectionContracts.set(id,projectionContracts.get(base));

function compareProjection(id,windows){
  const [suffix,schema,list,guard]=projectionContracts.get(id),route='/ops/api/'+suffix;
  const {normal,error,boundary}=windows;
  const pick=(rows,role,status)=>{
    const matches=rows.filter(r=>r.route===route && r.method==='GET' && r.role===role && r.status===status &&
      r.mime==='application/json' && hashPattern.test(r.sha256) && r.length>0);
    assert(matches.length===1,'missing or repeated projection response: '+id+' '+role);
    return matches[0];
  };
  const before=pick(normal,'admin',200),denied=pick(error,'viewer',403),after=pick(boundary,'admin',200);
  const body=before.observed,flags=body?.boundaries??body?.drillBoundaries;
  const simulation=flags?.whatIfOnly===true;
  const snapshot=list==='sourceIdentity';
  const provider=list==='providerReadiness';
  assert(body?.ok===true && body.schema==='media-server.ops.'+schema+'.v1' &&
    (provider || Array.isArray(body[list]) && body[list].length>0) && (snapshot || flags?.readOnly===true) && flags?.opsOnly===true && flags[guard]===false,
    'wrong model or forbidden projection side effect: '+id);
  const rows=body[list];
  const unchanged=(object,keys)=>assert(keys.split(' ').every(k=>object[k]===false),'unexpected model effect: '+id);
  if(provider){
    assert(rows?.primaryProviderReady===false && rows.fallbackProviderReady===true && rows.statusSummaryOnly===true &&
      flags.statusSummaryOnly===true && body.redactionSummary?.referenceValueExposed===false,'wrong provider readiness');
    for(const row of [rows,flags])unchanged(row,'productPersistentSecretStoreEnabled externalSecretManagerEnabled');
    for(const row of [flags,body.redactionSummary])
      unchanged(row,'credentialLookupPerformed credentialReferenceValueIncluded credentialMaterialExposed secretMaterialStored sourceRegistrySecretFields publishedViewSecretFields clientViewerExposureAdded');
  }
  if(list==='stagingRestoreValidationChecklist'){
    assert(flags.stagingOnly===true && rows.every(r=>r.status==='operator-required' && r.requiredEvidence?.length) &&
      body.resultArtifactContract?.schema==='media-server.ops.v390-staging-restore-validation-result.v1' &&
      body.resultArtifactContract.requiredFields?.length,'missing staging handoff');
    unchanged(flags,'resultArtifactPersistedByRoute sourceRegistryWritePerformed publishedViewWritePerformed sourceHealthSnapshotPersisted productionRestorePerformed automaticRecoveryPerformed viewerScopeChanged viewerClientExposureAdded rawLocatorExposedToClient credentialMaterialExposed');
  }
  if(simulation || list==='vlmAssistedOpsExplanations' || snapshot)
    unchanged(flags,'eventRecordSchemaChanged eventPostPayloadChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged');
  if(snapshot)unchanged(flags,'ruleProfilePayloadChanged');
  if(list==='whatIfReplayCandidates' || list==='ruleVaWhatIfBySiteItems'){
    const site=list==='ruleVaWhatIfBySiteItems',counts=site?body.ruleVaWhatIfBySiteSummary:body.ruleVaWhatIfReplaySummary;
    unchanged(flags,site?'opsAuditWritePerformed sourceRegistryWritePerformed publishedViewWritePerformed simulationRunExecuted safeApplyPerformed clientNoticeSent viewerClientPayloadChanged sourceUrlIncluded rawLocatorIncluded rawJsonIncluded debugMaterialIncluded credentialMaterialIncluded':
      'clientNoticeSent viewerClientExposureAdded rawDiagnosticJsonIncluded');
    assert(simulation && flags.eventRecordWritePerformed===false && flags.ruleThresholdApplied===false &&
      flags.presetApplied===false && flags.scenarioApplied===false && flags.eventPostPayloadChanged===false &&
      counts.eventRecordRefCount===rows.length && counts.thresholdCandidateCount===rows.length &&
      counts.scenarioCandidateCount===rows.length && (site?flags.siteScoped && flags.vaFixtureReadOnly &&
        counts.vaFixtureRefCount===rows.length:counts.presetCandidateCount===rows.length),'unbound what-if summary');
    const fields=site?['ruleThresholdDelta','scenarioDelta','siteImpactDelta']:['ruleThresholdDelta','presetDelta','scenarioDelta'];
    const ids=['900000','1','2','3','4','5'];
    assert.deepEqual(rows.map(r=>r.sourceId),site?ids:ids.slice(0,4).flatMap(id=>[id,id,id]),'wrong what-if source');
    // 격리 원본의 세 사건과 소스별 재확인·복구·규칙 후보를 별도로 대조한다.
    for(const [i,row] of rows.entries()){
      const location=row.sourceId==='1'?'Site A':'unassigned-site',group='default-source-group';
      const rule=site || i%3===2;
      const owner=site?'ruleFollowUpDraft':['sourceHealthRecheck','recoveryCandidatePackage','ruleFollowUpDraft'][i%3];
      const ref=site?digest('EventRecord:aggregate:'+location+':'+group):'EventRecord:aggregate:'+(i%3+1);
      assert(row.readOnly===true && row.evidenceRefs.length>0 && row.eventRecordRef===ref &&
        row.ruleCandidateId===digest(owner+':'+row.sourceId) &&
        row.vaFixtureRef===digest('vaFixtureRef:manual_ui_fulltest_va_seed_matrix') &&
        (!site || (row.siteId===digest(location) && row.sourceGroup===digest(group))),'wrong EventRecord aggregate');
      const threshold='thresholdCandidate:'+(rule?'confidence+0.05':'sensitivity-review');
      const preset='presetCandidate:'+(site?'site-default':rule?'retail':'default');
      const scenario='scenarioCandidate:'+(rule?'loitering':'presence')+(site?'-by-site':'');
      const delta='ruleThresholdDelta='+threshold+(site?'':'; presetDelta='+preset)+'; scenarioDelta='+scenario+
        (site?'; eventRiskDiff: simulated rule follow-up may reduce repeat event risk; clientImpactDiff: viewer-safe summary only':'');
      assert(row.ruleThresholdCandidate===digest(threshold) && row.presetCandidate===digest(preset) &&
        row.scenarioCandidate===digest(scenario) && row.whatIfResultDelta===digest(delta),'wrong rule or scenario delta');
      assert.deepEqual(row.changedFields,fields.map(s=>digest(s)),'wrong what-if dimensions');
    }
  }else if(!provider){
    assert(flags.sourceRegistryWritePerformed===false && flags.publishedViewWritePerformed===false,
      'projection writes to registry');
    if(snapshot){
      const viewIds=rows.flatMap(r=>r.publishedViews.map(v=>v.viewId));
      assert(flags.rawLocatorExposedToClient===false && body.summary.sourceCount===rows.length &&
        body.summary.publishedViewCount===viewIds.length && new Set(viewIds).size===viewIds.length &&
        rows.every(r=>r.publishedViewCount===r.publishedViews.length && hashPattern.test(r.canonicalSourceKey) &&
          ['ownerGroup','site','group','floor','zone'].every(k=>hashPattern.test(r.ownerContext[k]))),'missing source identity');
      const expected=[['900000','file',false,['900000']],['1','file',true,['1']],['2','rtsp',true,['2']],
        ['3','hls',true,[]],['4','whep',true,[]],['5','webrtc',true,[]]];
      assert.deepEqual(rows.map(r=>[r.sourceId,r.sourceKind,r.enabled,r.publishedViews.map(v=>v.viewId)]),expected);
      const {httpPort,rtspPort}=before.fixturePorts??{};
      assert([httpPort,rtspPort].every(p=>Number.isSafeInteger(p) && p>0 && p<65536) &&
        httpPort!==rtspPort && isDeepStrictEqual(after.fixturePorts,before.fixturePorts),'missing projection ports');
      const keys=['file:__review4_managed_sentinel__.mp4','file:sample_h264.mp4',
        'rtsp:rtsp://127.0.0.1:'+rtspPort+'/dhseo?file=sample_h264.mp4','http:https://example.test/live/master.m3u8',
        'whep:http://127.0.0.1:'+httpPort+'/whep?file=sample_h264.mp4','webrtc:whip-published-5'];
      rows.forEach((r,i)=>{
        assert.equal(r.canonicalSourceKey,digest(keys[i]),'wrong canonical source');
        const owner={ownerGroup:'',group:'',site:i===1?'Site A':'',floor:i===1?'1F':'',zone:i===1?'South':''};
        for(const [key,value] of Object.entries(owner))assert.equal(r.ownerContext[key],digest(value),'wrong source '+key);
      });
    }
    if(suffix.startsWith('actions/')){
      assert([before,after].every(row=>row.cacheControlSha256===digest('no-store')),'wrong action cache policy');
      compareActionProjection(body,list);
    }
  }
  if(guard==='clientNoticeSent')assert(flags.viewerSafe===true && flags.previewOnly===true &&
    flags.clientNoticePersisted===false,'non-preview notice');
  if(schema.includes('field-'))assert(flags.fieldSmokeExecuted===false && flags.credentialProbePerformed===false &&
    body[list].every(r=>r.fieldSmokeExecuted===false && r.credentialMaterialIncluded===false &&
      r.operatorApprovalRequired===true),'unverified field execution or credentials');
  if(list==='vlmAssistedOpsExplanations'){
    const privacy='defaultEnabled vlmProviderCallPerformed vlmRuntimeCallPerformed rawVlmPromptIncluded rawProviderResponseIncluded credentialMaterialIncluded';
    for(const row of [flags,...rows]){
      unchanged(row,privacy);
      assert(row.defaultOff===true && row.runtimeOptInRequired===true,'missing explanation opt-in');
    }
    unchanged(flags,'opsAuditWritePerformed commandPlanExecuted operatorReviewWritePerformed clientNoticeSent viewerClientExposureAdded ruleProfilePayloadChanged');
    const plan='/ops/api/live-operations/command-plan',graph='/ops/api/live-operations/graph';
    assert.deepEqual(rows.map(r=>r.evidenceRefs),[[plan,graph,'sourceHealthRecheck:900000'],
      [graph,'sourceHealth:900000','eventRecord:recent'],[plan,graph,'/ops/api/events/reviews']].map(refs=>refs.map(v=>digest(v))),
      'wrong incident explanation references');
    assert(body.defaultOff===true && body.defaultEnabled===false &&
    flags.vlmRuntimeCallPerformed===false && flags.eventRecordWritePerformed===false &&
    rows.every(r=>r.sourceId==='900000' && r.defaultOff && r.defaultEnabled===false && r.vlmProviderCallPerformed===false && r.vlmRuntimeCallPerformed===false &&
      r.evidenceRefs.length>0),'missing default-off explanation');
  }
  assert.deepEqual(after.observed,body,'projection changed after assets');
  const reason=error[error.indexOf(denied)+1];
  assert(reason?.viewerDenied===route && isDeepStrictEqual(reason.fields,['error']) &&
    reason.error==='operator role and ops:read scope required','missing scope denial');
  const comparison=boundary[boundary.indexOf(after)+1];
  assert(comparison?.comparedProjection===route && hashPattern.test(comparison.previous) &&
    comparison.next===comparison.previous,'missing canonical projection comparison');
  const effects=boundary.filter(r=>r.effects);
  assert(effects.length===2 && BigInt(effects[0].monotonicNs)<BigInt(effects[1].monotonicNs) &&
    boundary.indexOf(effects[1])<boundary.indexOf(after) && hashPattern.test(effects[0].effects.auditSha256) &&
    hashPattern.test(effects[0].effects.files?.['sources.json']) && hashPattern.test(effects[0].effects.files?.['views.json']) &&
    isDeepStrictEqual(effects[0].effects,effects[1].effects),'missing projection effect window');
  const assets=boundary.slice(boundary.indexOf(effects[0])+1,boundary.indexOf(effects[1])).filter(r=>r.bundleAsset);
  assert(assets.length===12 && new Set(assets.map(row=>row.bundleAsset)).size===6 &&
    assets.every((r,i)=>i%2?r.method==='HEAD' && r.bodyBytes===0 && r.bundleAsset===assets[i-1].bundleAsset &&
      r.contentLength===assets[i-1].bodyBytes:r.method==='GET' && r.bodyBytes>0 && r.bodyBytes===r.contentLength),
    'incomplete asset reads');
}

const dispatchOwners=new Set(['SAFE-001','SAFE-014']);
function checkDispatcherLimits(text){
  assert(/(?:^| )cooldown-ms 1 0 2000 1 1\r?$/m.test(text) &&
    /^worker-stop 2 1 7 1 0 \[post-cooldown\] active=0 deadlines=0 expired=1 suppressed=7\r?$/m.test(text),
    'missing cooldown, idle expiry or dispatcher return');
}

function managedDelivery(proof,files,read){
  const name='managed-post-originals.json';
  assert(files.has(name),'missing managed POST original');
  const original=read(name);
  assert.equal(digest(original),files.get(name),'managed POST original differs');
  return loadOperator('./managed_post_observations.mjs').verifyManagedPostObservation(proof,original);
}

const compactActions=new Map([['EVT-008','create'],['EVT-009','list'],['EVT-010','delete'],['EVT-011','download']]);
function compareApiWindows(definition,{normal,error,boundary}){
  const action=compactActions.get(definition.id);
  if(action)assert(normal && error && boundary,'missing compaction API window');
  if(definition.id==='LAB-019')assert(normal && error && boundary,'missing tap return window');
  if(!normal || !error || !boundary)return;
  const response=r=>message(r.route) && message(r.role) && message(r.method) &&
    Number.isSafeInteger(r.status) && hashPattern.test(r.sha256);
  const success=r=>response(r) && r.status>=200 && r.status<300;
  const reads=[...normal,...boundary].filter(success);
  const denied=error.filter(r=>response(r) && r.status>=400 && r.status<500);
  if(action){
    const compact='/lab/analysis/events/records/compact',compactions=compact+'ions';
    const row=error.find(r=>r.selected);
    assert(message(row?.name) && message(row.selected) && row.ids?.includes(row.selected) &&
      row.removed===row.name && row.remaining?.length===0 && hashPattern.test(row.compactSha256) &&
      row.before?.length && row.before.every(hash=>hashPattern.test(hash)) && isDeepStrictEqual(row.before,row.after) &&
      row.ids.length===row.retained?.length && row.ids.every(id=>row.retained.includes(id)) &&
      boundary.some(r=>isDeepStrictEqual(r,row)),'missing compact selection or original preservation');
    const route=compactions+'/'+encodeURIComponent(row.name);
    const at=(r,method,path)=>r.method===method && r.route===path && r.role==='development-off' && success(r);
    const download=r=>at(r,'GET',route) && r.sha256===row.compactSha256 && r.observed?.eventId===row.selected;
    // 공개 투영에는 파일명이 없다. 목록 크기와 대상 GET의 바이트 수, 실제 파일 지문을 함께 읽는다.
    const file=error.find(download);
    const listed=r=>at(r,'GET',compactions) && r.observed?.files?.length===1 &&
      r.observed.files[0].sizeBytes===file.length;
    const remove=r=>at(r,'DELETE',route) && r.observed?.deleted===true;
    const create=r=>at(r,'POST',compact) && r.observed?.retainedRecords===1;
    assert(file?.length>0 && (action==='delete'?
      normal.some(remove) && normal.some(r=>at(r,'GET',compactions) && r.observed?.files?.length===0):
      normal.some(listed) && (action==='download'?normal.some(download) && boundary.some(create):
        normal.some(create) && boundary.some(remove) && (action==='list' || normal.some(download)))),
    'missing matching compact request, response or file');
    return;
  }
  if(definition.id==='LAB-019'){
    const owned=r=>response(r) && r.role==='development-off';
    const drop=normal.find(r=>owned(r) && r.method==='DELETE' && r.status===200 &&
      /^\/lab\/analysis\/taps\/[^/]+$/.test(r.route) && r.observed?.ok===true && r.observed.activeTaps===0);
    assert(drop && normal.some(r=>owned(r) && r.route==='/lab/analysis/taps' && r.status===200 &&
      r.method==='GET' && r.observed?.activeTaps===0 && isDeepStrictEqual(r.observed.taps,[])) &&
      denied.some(r=>owned(r) && r.route===drop.route && r.method==='GET' && r.status===404),
    'missing tap retirement and same-target refusal');
    for(const resource of ['va-rules','rules','profiles']){
      const index=boundary.findIndex(r=>owned(r) && r.method==='DELETE' && r.status===200 &&
        r.route.startsWith('/lab/analysis/'+resource+'/') && r.observed?.ok===true);
      assert(index>=0 && boundary.slice(index+1).some(r=>owned(r) && r.route===boundary[index].route &&
        r.method==='GET' && r.status===404),'missing separate deletion: '+resource);
    }
    return;
  }
  if(denied.some(r=>reads.some(q=>q.route===r.route && (
    (r.status===404 && q.method==='DELETE' && r.method==='GET' && q.role===r.role) ||
    (q.method===r.method && (![401,403].includes(r.status) || q.role!==r.role))))))return;
  // 같은 API의 성공 응답에 명시된 차단 상태나 저장 불변은 별도의 원본으로 대조한다.
  for(const {comparedProjection:route,previous,next} of boundary){
    if(!route || !hashPattern.test(previous) || previous!==next)continue;
    if(normal.some(n=>success(n) && n.method==='GET' && n.route===route &&
      [error,boundary].every(rows=>rows.some(r=>success(r) && r.method===n.method && r.role===n.role &&
        r.route===n.route && r.observed))))return;
  }
  assert.fail('missing correlated API refusal or state comparison');
}
// 같은 LAB 게이트의 다른 API·다른 전송이나 단순 종료 코드를 미디어 동작으로 읽지 않는다.
const mediaOperations=new Map([
  ...['CLIENT-003','CLIENT-004','MEDIA-005','MEDIA-006','MEDIA-007','MEDIA-015','MEDIA-016','MEDIA-018','MEDIA-019','MEDIA-020',
    'SAFE-002','SAFE-009'].map(id=>[id,'verify-webrtc-va-metadata']),
  ['LAB-016','verify-ws-metadata'],['SAFE-004','verify-ws-metadata'],['LAB-014','image'],
  ['SAFE-003','SSE'],['LAB-015','source-SSE'],['LAB-020','SSE'],
]);
// 임시 디렉터리 정리 뒤에도 봉인된 수신 요약과 실제 SDK 오류 행을 직접 재판독한다.
export function verifyReceiverOriginal(rtc,files,read){
  const name='managed-metadata-originals.json',probe=rtc.isolation.probe;
  assert(probe.productVideo?.session===probe.ownerSha256 && hashPattern.test(probe.productVideo.track) &&
    hashPattern.test(probe.productVideo.line),'missing product receiver track');
  const original=files.has(name) && read(name);
  assert(original && digest(original)===files.get(name) && files.get(name)===rtc.isolation.originalSha256,
    'missing or unsealed metadata original');
  const {report,errors}=JSON.parse(original);
  assert(typeof report==='string' && digest(report)===probe.reportSha256 && Array.isArray(errors),
    'different original receiver summary');
  const data=JSON.parse(report);
  const {productVideo,reportSha256,childNs,...child}=probe;
  assert(data.ok===true && !data.cleanupError && digest(data.sessionId)===rtc.ownerSha256 &&
    data.metadataSequenceLast===rtc.metadataSequenceLast &&
    isDeepStrictEqual(data.isolation.probe,child),'different receiver session or sample');
  assert(errors.every(e=>typeof e.raw==='string' && !/[\r\n]/.test(e.raw)),'invalid receiver log line');
  const rows=loadOperator('./managed_api_observations.mjs').metadataWriteErrors(errors.map(e=>e.raw).join('\n'));
  assert(rows.length===errors.length,'lost SDK error record');
  const actual=rows.map((entry,i)=>({...entry,number:errors[i].number}));
  assert.deepEqual(actual,probe.writeErrors,'different original SDK error');
  assert.deepEqual(actual,rtc.isolation.writeErrors,'different owned SDK error lines');
}

export function checkMediaCondition(id,kind,rows){
  const operation=mediaOperations.get(id);
  if(kind==='error' && id.startsWith('LAB-')){
    const denied=rows.find(r=>r.role==='viewer' && r.status===403 && r.method==='GET' && hashPattern.test(r.sha256) &&
      (operation==='source-SSE'?r.route==='/lab/analysis/metadata/stream':operation==='image'?r.route==='/lab/analysis/image':operation==='verify-ws-metadata'?r.route==='/ws/va-metadata':
        /^\/lab\/analysis\/taps\/[^/]+\/metadata\/stream$/.test(r.route)));
    assert(denied && rows.some(r=>r.viewerDenied===denied.route && r.error==='lab scope required' &&
      isDeepStrictEqual(r.fields,['error'])),'missing target-specific viewer denial');
    return [denied];
  }
  if(['MEDIA-002','MEDIA-008'].includes(id) || (kind==='error' && ['MEDIA-005','MEDIA-006','MEDIA-007','MEDIA-019'].includes(id))){
    const signaling=rows.find(r=>r.signaling)?.signaling;
    assert(signaling,'missing session error control');
    assertOwnedSession(signaling,new Set());
    return [signaling];
  }
  if(!operation)return rows;
  const samples=checkTransport(operation,rows);
  if(id==='SAFE-003' || id==='SAFE-004' || id==='SAFE-002' || id==='SAFE-009')
    return protectedTransport(id,kind,samples,rows);
  if(id==='MEDIA-015'){
    const {offerH264Pts:offer,answerH264Pts:answer,videoPayloadType:pt,videoCodec}=samples[0].observed;
    const valid=p=>Number.isSafeInteger(p) && p>=0 && p<=127;
    assert(valid(pt) && [offer,answer].every(l=>Array.isArray(l) && l.every(valid) &&
      l.includes(pt) && new Set(l).size===l.length),'missing negotiated H264 video payload');
    return [{normal:{offer,videoCodec},error:{offer,answer},boundary:{pt,answer}}[kind]];
  }
  if(id==='CLIENT-004'){
    const v=samples[0].observed;
    return [kind==='normal'?{posted:v.postedIce,accepted:v.acceptedIce,decoded:v.decodedFrames}:
      {invalid:v.invalidIce,deleted:v.deleteStatus,retired:v.retiredStatus}];
  }
  if(id==='CLIENT-003'){
    const v=samples[0].observed;
    assert(isDeepStrictEqual(v.missingAnswer,{status:404,error:'unknown session'}) &&
      isDeepStrictEqual(v.emptyAnswer,{status:400,error:'failed to parse remote SDP answer'}),
      'missing session and empty SDP refusals');
    return [{normal:{offer:v.offerVideo,answer:v.answerVideo},error:[v.missingAnswer,v.emptyAnswer],
      boundary:{ok:v.answerAccepted,decoded:v.decodedFrames,retired:v.retiredStatus}}[kind]];
  }
  if(['MEDIA-018','MEDIA-020'].includes(id)){
    const v=samples[0].observed,probe=v.isolation?.probe;
    const {receivedMessage:rx,before:a,failure:f,progress:p,after:b,ownerSha256:owner}=probe??{};
    // 일반 오류와 주기·크기·버퍼 거부를 세지 않는다. 닫기 전에 정상 전송, 실제 쓰기 실패와 영상 진척이 모두 있어야 한다.
    const writes=q=>q.dropped-q.interval-q.oversized-q.buffered;
    const count=n=>Number.isSafeInteger(n) && n>=0;
    assert(hashPattern.test(v.ownerSha256) && hashPattern.test(owner) && owner!==v.ownerSha256 &&
      hashPattern.test(probe.answerSha256) && hashPattern.test(probe.reportSha256) &&
      probe.videoTrack===true && probe.videoCodec?.toLowerCase()==='video/h264' &&
      probe.accepted===true && count(probe.acceptedIce) && probe.acceptedIce>0 && count(probe.postedIce) && probe.postedIce>0 &&
      probe.deleteStatus===200 && probe.retiredStatus===404 && count(probe.limit) && probe.limit>0 &&
      probe.limit<65536 && rx?.schema==='media-server.webrtc.va-metadata.v1' && rx.ownerSha256===owner &&
      count(rx.sequence) && count(v.metadataSequenceLast) && rx.sequence>v.metadataSequenceLast &&
      [probe.referenceReleaseMs,probe.signaledMs].every(t=>Number.isFinite(t) && t>=0) &&
      probe.referenceReleaseMs<=probe.signaledMs && probe.signaledMs<=rx.atMs &&
      rx.toleranceMs===0 && count(rx.bytes) && rx.bytes>0 && rx.bytes<=probe.limit &&
      [a,f,p,b].every((q,i,list)=>q?.ownerSha256===owner && q.connection==='connected' &&
        q.open===(i!==3) && q.intervalMs===0 && q.maxBytes===65536 && q.peak<=q.maxBytes &&
        ['sent','frames','failed','skipped','dropped','interval','oversized','buffered','peak'].every(key=>
          count(q[key]) && (!i || q[key]>=list[i-1][key])) && writes(q)>=0 && writes(q)<=q.failed &&
        (!i || writes(q)>=writes(list[i-1]) && writes(q)-writes(list[i-1])<=q.failed-list[i-1].failed)) &&
      [rx,a,f,p,b].every((q,i,all)=>Number.isFinite(q.atMs) && q.atMs>=0 &&
        (!i || (i===1?q.atMs>=all[i-1].atMs:q.atMs>all[i-1].atMs))) &&
      Number.isFinite(probe.releaseMs) && probe.releaseMs>=b.atMs && probe.releaseMs>=probe.elapsedMs &&
      probe.releaseMs-probe.referenceReleaseMs<=probe.elapsedMs && Number.isFinite(probe.elapsedMs) &&
      /^[1-9]\d*$/.test(probe.childNs) && probe.elapsedMs*1e6<=Number(probe.childNs) &&
      a.sent>0 && a.frames>0 && a.peak>=rx.bytes && f.peak>probe.limit && writes(f)>writes(a) &&
      f.failed>a.failed && p.frames>f.frames,'missing separate metadata failure and media progression');
    const errors=probe.writeErrors;
    assert(Array.isArray(errors) && errors.length===writes(b) && digest(JSON.stringify(errors))===probe.traceSha256 &&
      errors.every((e,i)=>e.session===owner && hashPattern.test(e.line) && e.ordinal===i+1 &&
      typeof e.receiverLimit==='boolean' &&
      count(e.number) && e.number>0 &&
      (!i || e.number>errors[i-1].number)) &&
      errors.some(e=>e.receiverLimit && e.ordinal>writes(a) && e.ordinal<=writes(f)),'missing actual session send failure trace');
    if(kind==='normal')return [{framesBefore:a.frames,framesAfter:p.frames,connection:p.connection}];
    assert(probe.closedGuard?.sourceSha256===digest(bytes(projectRoot,'src/ingress/webrtc_egress_session.cpp')) &&
      probe.closedGuard.staticReturn===false,'missing closed channel return contract');
    if(kind==='error')return [{closedGuard:probe.closedGuard,closedObserved:!b.open,
      openWriteFailure:{open:f.open,failedBefore:a.failed,failedAfter:f.failed,errors}}];
    return [{sentBefore:a.sent,accepted:probe.acceptedIce,posted:probe.postedIce,deleted:probe.deleteStatus,retired:probe.retiredStatus}];
  }
  return samples;
}

// 실제로 수신한 필드 목록을 동결된 전송별 규격에 맞춘다. 투영 이전의 비공개 필드도 거부한다.
function protectedTransport(id,kind,samples,rows){
  const data=id==='SAFE-002',ws=id==='SAFE-004';
  const value=samples[0].observed;
  if(id==='SAFE-009'){
    const product=value.productVideo;
    assert(hashPattern.test(value.ownerSha256) && product?.session===value.ownerSha256 &&
      hashPattern.test(product.track) && hashPattern.test(product.line) && value.trackKinds?.includes('video'),
      'missing product track or browser video kind');
    return [{normal:[value.videoCodec,value.decodedFrames],error:[value.videoTrack,value.trackKinds],
      boundary:[product,value.answerAccepted,value.decodedFrames]}[kind]];
  }
  const common='schema streamId channelId profileKey frameId pts timestampMs tracks events';
  const base=(common+(data?'':' source scenarios metrics trackingIssueReport')).split(' ');
  const timing='videoFramePtsMs analysisPtsMs syncDeltaMs syncStatus syncToleranceMs metadataSequence sentAtMs frameWidth frameHeight coordinateSpace';
  const shape=meta=>{
    assert(meta?.forbidden===0,'private material in metadata');
    assert(meta.invalid===false,'invalid metadata shape');
    const fields=data || meta.keys?.includes('metadataSequence') ? base.concat(timing.split(' ')):[...base];
    assert.deepEqual(meta.keys,fields.sort(),'wrong metadata wire fields');
    return meta.keys;
  };
  if(data){
    const keys=shape(value.metadataShape);
    assert(value.metadataMessageCount>=2 && value.metadataStreamStable===true &&
      value.metadataFrameLast>value.metadataFrameFirst && hashPattern.test(value.ownerSha256) &&
      value.productVideo?.session===value.ownerSha256,'foreign or stale metadata owner');
    assert(value.metadataSequenceFirst>0 && value.metadataSequenceLast>value.metadataSequenceFirst &&
      value.metadataSequenceLast===value.metadataSequence && value.tracksCount>=0 && value.eventsCount>=0,
      'incomplete receiver sequence');
    return [{normal:[value.metadataSchema,value.metadataFieldTypes],error:[keys,value.metadataShape.forbidden],
      boundary:[value.metadataSequenceFirst,value.metadataSequenceLast,value.tracksCount,value.eventsCount,value.retiredStatus]}[kind]];
  }
  const frames=ws?[value.temporary,value.first,value.selected]:samples;
  const keys=frames.map(frame=>shape(frame.metadata));
  if(ws)assert(value.first.stream===value.selected.stream && hashPattern.test(value.selected.stream),
    'foreign WebSocket stream');
  else assert(new Set(samples.map(s=>s.sha256)).size===samples.length,'replayed SSE frame');
  if(kind==='normal')return frames.map(row=>({schema:(ws?row:row.observed).schema,frameId:(ws?row:row.observed).frameId}));
  if(kind==='error')return keys;
  const window=ws?value.assetWindow:rows.find(row=>row.activeTapAssets)?.activeTapAssets;
  const before=ws?value.selected:window?.first,after=ws?window?.after:window?.last;
  assert(window?.requests===12 && (ws?window.target===value.target && value.retiredStatus===404:
    window.before?.tapId && window.before.tapId===window.after?.tapId && isDeepStrictEqual(window.before,window.after)) &&
    before?.schema==='media-server.va.runtime-metadata.v1' && after?.schema===before.schema &&
    hashPattern.test(before.stream) && after.stream===before.stream && after.frameId>before.frameId && after.pts>before.pts,
    'missing post-asset metadata on owned stream');
  if(!ws){
    const route='/lab/analysis/taps/'+encodeURIComponent(window.before.tapId)+'/metadata/stream';
    assert(samples.every(row=>row.route===route && row.stream===before.stream) &&
      [before,after].every(frame=>samples.some(row=>row.observed.frameId===frame.frameId &&
        row.observed.pts===frame.pts && isDeepStrictEqual(row.metadata,frame.metadata))),
      'foreign SSE tap or missing asset interval');
  }
  assert.deepEqual(shape(before.metadata),shape(after.metadata),'metadata changed after assets');
  return [before,after];
}

// 같은 LAB 서버의 ffprobe·프레임과 tap·규칙 원본을 구분한다. 명령 종료만으로 대체할 수 없다.
function checkLabPlayback(id,kind,rows){
  const line=id==='SAFE-006';
  if(!line && kind==='boundary'){
    checkAssetReturn(rows,false);
    return rows.filter(row=>row.durationObservations);
  }
  const commands=rows.filter(r=>r.command===(line?'verify-va-events':'verify-codecs'));
  const [probe]=commands;
  assert(commands.length===1 && probe.exit===0 && [probe.httpPort,probe.rtspPort].every(n=>
    Number.isInteger(n) && n>=1024 && n<=65535) && probe.httpPort!==probe.rtspPort,'missing owned LAB probe');
  if(line){
    assert.deepEqual(probe.args,[]);
    assert.deepEqual(probe.before,[[],[]],'foreign tracking rules');
    assert.deepEqual(probe.after,probe.before,'tracking owner not released');
    const samples=probe.stdout.split(/\r?\n/).filter(l=>l.startsWith('{"lineControl":'));
    assert.equal(samples.length,1,'missing line control');
    const {tap,run,origin,rules,counts,types}=JSON.parse(samples[0]).lineControl;
    assert(/^vaevt-\d+-\d+$/.test(run) && message(tap) && origin==='http://127.0.0.1:'+probe.httpPort &&
      probe.stdout.includes('analysis tap 생성: '+tap+'\n'),'different tracking owner');
    const aliases=['left','right'].flatMap(side=>['','-forward','-reverse'].map(s=>'line-'+side+s)).concat('line-edge');
    const ids=aliases.map(alias=>rules[alias]);
    assert(new Set(ids).size===7 && ids.every(k=>/^\d+$/.test(k) && probe.stdout.includes('rule 저장: '+k+'\n') &&
      Number.isSafeInteger(counts[k]) && counts[k]>=0),'missing tracking rule');
    const n=k=>counts[rules[k]];
    assert.equal(n('line-edge'),0,'noncrossing event counted');
    for(const side of ['line-left','line-right'])assert(n(side+'-forward')>0 && n(side+'-reverse')>0 &&
      n(side)===n(side+'-forward')+n(side+'-reverse'),'line direction mismatch');
    assert(types['line-crossing']===2*(n('line-left')+n('line-right')) &&
      [types.enter,types.exit].every(n=>Number.isSafeInteger(n)&&n>0),'wrong event type totals');
    return [kind==='normal'?types:kind==='error'?{edge:rules['line-edge'],count:n('line-edge')}:counts];
  }
  assert.deepEqual(probe.args,['--owned-rtsp',String(probe.rtspPort)],'wrong RTSP probe target');
  const streams=[...probe.stdout.matchAll(/^rtsp-streams\n([\s\S]*?)\nend-streams$/gm)];
  assert.equal(streams.length,1,'missing RTSP streams');
  const parsed=streams[0][1].split('\n').map(s=>s.split('|'));
  assert(parsed.length===2 && new Set(parsed.map(s=>s[0])).size===2 &&
    parsed.every(s=>s.length===3 && /^\d+$/.test(s[0])),'invalid RTSP probe');
  assert.deepEqual(parsed.map(([,codec,type])=>[codec,type]).sort(),[['aac','audio'],['h264','video']],'wrong RTSP codecs');
  const plays=rows.filter(r=>r.playback);
  assert.equal(plays.length,1,'missing RTSP playback');
  const {boundary,handoff}=plays[0].playback.sample.predecessor;
  loadOperator('../../test/vms/events_browser.mjs').verifyLabEntry(boundary,handoff,'http://127.0.0.1:'+probe.httpPort);
  assert.deepEqual(boundary.initial,plays[0].playback.sample.initial);
  compareTransportCycle(id,{rtsp:{...plays[0].playback,iteration:'lab'},iteration:'lab',port:probe.httpPort},
    {ports:{rtsp:probe.rtspPort,http:probe.httpPort}},new Set());
  return kind==='normal'?plays:[probe];
}

// 등록된 세 문서 종류마다 생성·중복, 변경·ID 오류, 삭제·목록 회수를 원래 순서로 판독한다.
const labDocuments=new Map([
  ['profiles','profile','6','LAB-003','LAB-004','LAB-005'],
  ['rules','rule','7','LAB-007','LAB-008','LAB-009'],
  ['va-rules','vaRule','8','LAB-011','LAB-012','LAB-013'],
].flatMap(([resource,field,prefix,...ids])=>ids.map((id,phase)=>[id,{resource,field,prefix,phase}])));

export function compareLabDocument(id,kind,rows,assigned){
  const {resource,field,prefix,phase}=labDocuments.get(id),base='/lab/analysis/'+resource;
  const lab='-v390-review4-lab-core-api.log',scope='-ops-source-registry-api.log';
  assert.deepEqual([...assigned].map(s=>s.file.endsWith(lab)?lab:s.file.endsWith(scope)?scope:null),
    kind==='boundary'?[scope,lab]:kind==='normal'&&phase===1?[lab,lab]:[kind==='normal'?lab:scope],'wrong LAB source');
  if(kind==='boundary'){
    checkAssetReturn(rows,true,id==='LAB-007' || id==='LAB-008');
    return rows;
  }
  const response=(r,method,route,status,role='development-off')=>{
    assert(r?.role===role && r.route===route && r.method===method && r.status===status &&
      r.mime==='application/json' && hashPattern.test(r.sha256) && r.length>0,'wrong LAB response or target');
    return r.observed;
  };
  if(kind==='error'){
    assert.equal(rows.length,2,'missing LAB denial');
    response(rows[0],'GET',base,403,'viewer');
    assert.deepEqual(rows[1],{viewerDenied:base,error:'lab scope required',fields:['error']},'wrong LAB denial');
    return rows;
  }
  assert.equal(rows.length,phase===1?4:3,'incomplete LAB lifecycle');
  if(phase===1)assert([...assigned][0].lines[1]<[...assigned][1].lines[0],'LAB list predates the update');
  const [action,negative,reread]=rows,key=phase===2?action.route.split('/').at(-1):action.request?.id;
  assert(new RegExp('^'+prefix+'[0-9]{8}$').test(key),'wrong LAB fixture');
  const target=base+'/'+key,collection=field+'s';
  if(phase===2){
    assert.equal(response(action,'DELETE',target,200).ok,true,'missing deletion');
    response(negative,'GET',target,404);
    const list=response(reread,'GET',base,200)[collection];
    assert(Array.isArray(list) && list.every(x=>x.id!==key),'deleted LAB document retained');
    return rows;
  }
  const method=phase?'PUT':'POST',route=phase?target:base;
  const saved=response(action,method,route,phase?200:201);
  assert(saved.ok===true && saved.status===(phase?'updated':'created'),'wrong LAB action');
  response(negative,method,route,400);
  assert.equal(negative.request?.id,phase?key+'-wrong':key,'wrong LAB negative input');
  if(field==='rule')assert(negative.request.ruleKind==='basic' && negative.request.name===(phase?'review4-invalid':'review4-duplicate'),
    'wrong rejected rule variant');
  const stored=response(reread,'GET',route,200);
  const values=(phase?response(rows[3],'GET',base,200):stored)[collection].filter(x=>x.id===key);
  if(phase)assert.deepEqual(stored[field],values[0],'LAB list differs from the edited document');
  assert.equal(values.length,1,'missing LAB document or duplicate');
  for(const v of [action.request,saved[field],values[0]]){
    assert(v?.id===key && v.enabled===true,'wrong LAB identity');
    if(field==='profile')assert(v.fps===(phase?7:5) && v.maxQueue===1,'wrong profile selection');
    if(field==='rule')assert(v.ruleKind==='basic' && v.name===(phase?'review4-updated':'review4-created') && v.event?.type==='presence' &&
      !v.scenario && v.analysis?.trackingPolicy?.tracker==='lite' &&
      v.analysis.trackingPolicy.reid==='off','wrong rule selection');
    if(field==='vaRule')assert(v.priority===(phase?20:10) && v.templateStart?.ruleId==='7'+key.slice(1) &&
      v.analysis?.profileId==='6'+key.slice(1),'wrong VA reference or priority');
  }
  return rows;
}

// 번들 원본의 GET/HEAD 묶음과 바로 앞뒤의 소유 상태를 대조한다.
function validateAssetEffects(rows,whole=true){
  const indices=rows.flatMap((r,i)=>r.effects?[i]:[]);
  assert.equal(indices.length,2,'missing asset baseline or return');
  const [a,b]=indices,before=rows[a],after=rows[b],{files,sessions}=before.effects;
  const counter=v=>Number.isSafeInteger(v) && v>=0;
  assert(files && sessions && ['sources.json','views.json','events.jsonl','analysis.json'].every(k=>
    Object.hasOwn(files,k) && (hashPattern.test(files[k]) || k==='analysis.json' && files[k]===null)) &&
    ['activeSessions','resourceActiveSessions','activeAnalysisTaps'].every(k=>counter(sessions[k])) &&
    /^\d+$/.test(before.monotonicNs) && /^\d+$/.test(after.monotonicNs) &&
    BigInt(before.monotonicNs)<BigInt(after.monotonicNs) && isDeepStrictEqual(before.effects,after.effects),
    'missing or changed asset counters/files');
  const calls=rows.slice(a+1,b).filter(r=>r.bundleAsset || r.route?.includes('/assets/'));
  // 개별 조회의 불변 조건은 지정된 관리자 GET과 본문 쌍으로 입증한다.
  // 자산 묶음 생산과 규칙 저장의 경계 판독에서는 여섯 자산 모두를 대조한다.
  const single=!whole && calls.length===2;
  assert(single || calls.length===24,'incomplete asset requests');
  for(let i=0;i<calls.length;i+=4){
    const [get,body,head,empty]=calls.slice(i,i+4);
    const surface=i<12?'ops':'client',leaf=get.route?.split('/').at(-1);
    const type=i%12===8?leaf==='THIRD_PARTY_NOTICES.txt':
      new RegExp('^'+surface+'-[\\w-]+\\.'+(i%12?'css':'js')+'$').test(leaf);
    assert(type && get.route==='/'+surface+'/assets/vms/'+leaf &&
      get.method==='GET' && get.role==='admin' && get.status===200 && hashPattern.test(get.sha256) &&
      counter(get.length) && get.length>0 && body.method==='GET' && body.bodyBytes===get.length &&
      body.bundleAsset===get.route && body.contentLength===get.length,'wrong asset target or byte count');
    if(!single)assert(head.method==='HEAD' && head.route===get.route && head.role==='admin' &&
      head.status===200 && hashPattern.test(head.sha256) && head.length===0 && empty.method==='HEAD' &&
      empty.bodyBytes===0 && empty.bundleAsset===get.route && empty.contentLength===get.length,
      'wrong asset HEAD or byte count');
  }
}
// 두 스트림 읽기가 각각 반환한 마지막 표본을 요청 전후의 경계로 쓴다.
// 좌표 생산과 최종 원본 재판독에서 요약에 생략된 중간 표본과 실제 반환까지 함께 확인한다.
function tapResponse(r,method,route,status){
  return r?.method===method && r.role==='development-off' && r.route===route && r.status===status && hashPattern.test(r.sha256);
}
function tapReturned(rows,i,tap){
  const [deleted,missing,returned]=rows.slice(i,i+3);
  assert(tapResponse(deleted,'DELETE',tap,200) && deleted.observed?.ok===true && deleted.observed.activeTaps===0 &&
    tapResponse(missing,'GET',tap,404) && tapResponse(returned,'GET','/lab/analysis/taps',200) &&
    returned.observed?.activeTaps===0 && isDeepStrictEqual(returned.observed.taps,[]),'missing tap return');
}
function selectedTapReturn(rows){
  const indices=test=>rows.flatMap((r,i)=>test(r)?[i]:[]);
  const marks=indices(r=>r.activeTapAssets);
  assert.equal(marks.length,1,'missing owned asset interval');
  const [end]=marks,{before,after,first,last,requests}=rows[end].activeTapAssets;
  assert(/^analysis-tap-\d+$/.test(before.tapId) && hashPattern.test(before.stream) &&
    before.vaRuleId && isDeepStrictEqual(before,after),'wrong asset tap');
  const tap='/lab/analysis/taps/'+before.tapId,route=tap+'/metadata/stream';
  const matched=(i,label)=>assert(rows[i]?.assertion===label && rows[i].matched===true,'missing tap assertion '+label);
  matched(end+1,'LAB-020 asset request changed active state');
  tapReturned(rows,end+2,tap);
  matched(end+5,'LAB-019 selected tap was not returned independently');
  return {before,first,last,requests,tap,route,end,matched,indices};
}

// 생성 거부와 선택한 탭의 수명을 분리한다. 메타데이터 대기 횟수로 행 번호를 고정하지 않는다.
function tapMeasurements(id,gate){
  const rows=gate.records(),{before,tap,route,end,matched,indices,requests}=selectedTapReturn(rows);
  const base='/lab/analysis/taps';
  const mark=label=>{
    const found=indices(r=>r.assertion===label);
    assert.equal(found.length,1,'missing or ambiguous tap assertion '+label);
    matched(found[0],label);
    return found[0];
  };
  const retired=mark('LAB-019 tap detach/cleanup readback failed')-3,old=rows[retired]?.route;
  assert(/^\/lab\/analysis\/taps\/analysis-tap-\d+$/.test(old) && old!==tap && retired<end,'wrong retired tap');
  tapReturned(rows,retired,old);
  if(id==='LAB-019'){
    // 같은 종류의 다른 객체를 삭제하고 404를 받은 경우를 구분한다.
    let last=end+5;
    for(const [resource,key,selected,label] of [
      ['va-rules','vaRule',before.vaRuleId,'LAB-013 vaRule'],
      ['rules','rule',null,'LAB-009 rule'],
      ['profiles','profile',before.profileId,'LAB-005 profile']]){
      const list='/lab/analysis/'+resource;
      const created=indices(r=>tapResponse(r,'POST',list,201));
      const owner=rows[created[0]]?.observed?.[key]?.id;
      const at=mark(label+' delete/cleanup readback failed')-3,route=list+'/'+owner;
      const entries=rows[at+2]?.observed?.[key+'s'];
      assert(created.length===1 && created[0]<retired && message(owner) && (selected===null || selected===owner) &&
        at>last && tapResponse(rows[at],'DELETE',route,200) && rows[at].observed?.ok===true &&
        tapResponse(rows[at+1],'GET',route,404) && tapResponse(rows[at+2],'GET',list,200) &&
        Array.isArray(entries) && !entries.some(item=>item.id===owner),'wrong selected cleanup: '+resource);
      last=at+2;
    }
    gate.add('normal',retired,retired+2);
    gate.add('error',retired,retired+2);
    gate.add('boundary',end+2,last);
    return;
  }
  const rejected=mark('LAB-018 failed creation changed state')-2,empty=rows[rejected+1];
  assert(rejected===retired+4 && tapResponse(rows[rejected],'POST',base,400) && tapResponse(empty,'GET',base,200) &&
    empty.observed?.activeTaps===0 && isDeepStrictEqual(empty.observed.taps,[]),'missing rejected tap creation');
  const start=mark('LAB-018 no selected tap')-1,rule=rows[start-2],created=rows[start];
  matched(start-1,'LAB-018 selected rule input differs');
  const {vaRuleId,profileId,tapId,stream}=before;
  assert(start===rejected+5 && tapResponse(rule,'GET','/lab/analysis/va-rules/'+vaRuleId,200) &&
    rule.observed?.vaRule?.id===vaRuleId && rule.observed.vaRule.source?.kind==='file' &&
    rule.observed.vaRule.analysis?.profileId===profileId && message(profileId) &&
    tapResponse(created,'POST',base,200) && created.observed?.tapId===tapId && created.observed.activeTaps===1,
    'wrong selected tap creation');
  const ready=mark('LAB-018 selected metadata absent')-1;
  const details=indices(r=>r.assertion==='LAB-018 selected rule or detail differs');
  assert.equal(details.length,2,'missing selected tap comparison');
  const last=details[0]-1;
  const assets=indices(r=>r.bundleAsset);
  assert(assets.length===requests && last<assets[0] && assets.at(-1)<details[1]-2 &&
    details[1]<end,'misplaced selected tap comparison');
  const result=rows[ready]?.observed?.result;
  const samples=indices(r=>r.method==='SSE' || r.route===route).filter(i=>i>ready && i<end);
  assert(ready>=start+2 && ready<last-2 && last<end && rows.slice(start+2,ready+1).every(r=>
    tapResponse(r,'GET',tap+'/metadata',200) && r.observed?.tapId===tapId) &&
    rows[ready].observed.hasResult===true && result && typeof result==='object' && !Array.isArray(result) &&
    Object.keys(result).length && samples.filter(i=>i<last-1).length>=2 && samples.filter(i=>i>details[1]).length>=2 &&
    samples.every(i=>(i<last-1 || i>details[1]) && tapResponse(rows[i],'SSE',route,200) &&
      rows[i].stream===stream && rows[i].observed?.source?.vaRuleId===vaRuleId),
    'missing selected tap metadata');
  for(const at of details){
    matched(at,'LAB-018 selected rule or detail differs');
    const listed=rows[at-2],detail=rows[at-1];
    assert(tapResponse(listed,'GET',base,200) && listed.observed?.activeTaps===1 && listed.observed.taps?.length===1 &&
      tapResponse(detail,'GET',tap,200) && [listed.observed.taps[0],detail.observed?.tap].every(t=>
        t?.tapId===tapId && t.refCount===1 && t.profileSelection?.ruleId===vaRuleId &&
        t.profileSelection.priority===20 && t.targetFps===7),'wrong selected tap list or detail');
  }
  gate.add('normal',start,last);
  gate.add('error',retired,rejected+1);
  gate.add('boundary',start,last);
  gate.add('boundary',end+1,end+4);
}
export function selectedTapInterval(rows){
  const {before,first,last,requests,route,end,matched,indices}=selectedTapReturn(rows);
  const hits=indices(r=>r.bundleAsset || r.route?.includes('/assets/vms/'));
  const expected=deploymentAssets(file=>bytes(projectRoot,file)).flatMap(s=>s.assets);
  assert(requests===12 && expected.length*2===requests && hits.length===2*requests &&
    hits.every((v,i)=>v===hits[0]+i),'missing selected tap asset requests');
  for(let i=0;i<requests;i++){
    const asset=expected[i>>1],method=i%2?'HEAD':'GET',at=hits[i*2],row=rows[at],body=rows[at+1];
    const size=i%2?0:asset.bytes;
    assert(tapResponse(row,method,asset.url,200) && row.mime===asset.mime && row.length===size &&
      row.sha256===(i%2?digest(Buffer.alloc(0)):asset.sha256) && body.bundleAsset===asset.url &&
      body.method===method && body.bodyBytes===size && body.contentLength===asset.bytes,'wrong asset response');
  }
  const samples=indices(r=>r.method==='SSE' && r.route===route);
  const read=(group,mark)=>{
    assert(group.length>=2,'missing SSE samples around assets');
    matched(group[0]-1,'LAB-020 metadata stream response contract failed');
    for(const [n,i] of group.entries()){
      const r=rows[i],v=r.observed;
      assert(i===group[0]+n*2 && tapResponse(r,'SSE',route,200) && r.mime==='text/event-stream' &&
        r.stream===before.stream && v?.source?.vaRuleId===before.vaRuleId && r.length>0 &&
        Number.isSafeInteger(v.frameId) && Number.isFinite(v.pts) &&
        v.schema==='media-server.va.runtime-metadata.v1' && Array.isArray(v.events) && Array.isArray(v.tracks),
        'foreign SSE tap or sample');
      protectedTransport('SAFE-003','error',[r],rows);
      matched(i+1,'LAB-020 incomplete stream sample');
      // 처음과 같은 표본이 재전송될 수 있지만 다른 내용과 역행은 허용하지 않는다.
      if(n && n<group.length-1)assert.deepEqual(r,rows[group[0]],'changed intermediate sample');
    }
    const i=group.at(-1),a=rows[group[0]].observed,r=rows[i],{frameId,pts,schema}=r.observed;
    assert(frameId>a.frameId && pts>a.pts && rows[group[0]].sha256!==r.sha256,'missing same-tap SSE progression');
    matched(i+2,'LAB-020 stream did not advance');
    assert.deepEqual(rows[i+3],{streamFrames:[a.frameId,frameId],pts:[a.pts,pts]},'wrong stream summary');
    assert.deepEqual(mark,{frameId,pts,schema,metadata:r.metadata,stream:r.stream},'wrong asset endpoint');
    return i;
  };
  const left=samples.filter(i=>i<hits[0]),right=samples.filter(i=>i>hits.at(-1) && i<end);
  assert.equal(samples.length,left.length+right.length);
  const a=read(left,first),b=read(right,last),next=rows[right[0]];
  assert(a+3<hits[0] && right[0]-1>hits.at(-1) && b+4===end &&
    (isDeepStrictEqual(next,rows[a]) || (next.observed.frameId>first.frameId && next.observed.pts>first.pts &&
      next.sha256!==rows[a].sha256)),'overlapping or regressed SSE reads');
  return [a,b,end];
}
function assetMeasurements(load,lab=false){
  const gate=load(sourceGate),rows=gate.records();
  const asset=rows.findIndex(r=>r.bundleAsset);
  const first=rows.findLastIndex((r,i)=>i<asset && r.effects);
  const last=rows.findIndex((r,i)=>i>asset && r.effects);
  gate.add('boundary',first,last);
  validateAssetEffects(rows.slice(first,last+1));
  if(lab){
    const gate=load(labGate),samples=gate.records();
    const end=samples.findIndex(r=>r.activeTapAssets);
    gate.add('boundary',end);
  }
}
const assetOwners=new Set(['LAB-042','LAB-126','OPS-172','OPS-173','OPS-175','OPS-184','SAFE-027','SAFE-029']);
function operationGates(id){
  const gates=[];
  if(['EVT-045','LAB-068'].includes(id))gates.push(sourceGate,labGate);
  if(assetOwners.has(id))gates.push(sourceGate);
  if(additionalAssertions.has(id))gates.push(sourceGate,...additionalAssertions.get(id));
  if(operationGroups.has(id))gates.push(...operationInputs(operationGroups.get(id),id));
  return gates;
}
function ruleMeasurements(def,load){
  const gate=load(labGate),rows=gate.records(),edit=def.id==='LAB-008';
  const first=rows.findIndex(r=>r.method===(edit?'PUT':'POST') && r.status===(edit?200:201) &&
    (edit?/^\/lab\/analysis\/rules\/7\d{8}$/.test(r.route):r.route==='/lab/analysis/rules'));
  gate.add('normal',first,first+2);
  if(edit)gate.add('normal',rows.findIndex((r,i)=>i>first+2 && r.route==='/lab/analysis/rules' && r.method==='GET'));
  const source=load(sourceGate),denied=source.records().findIndex(r=>r.role==='viewer' &&
    r.route==='/lab/analysis/rules' && r.status===403 && r.method==='GET');
  source.add('error',denied,denied+1);
  const tap=rows.find(r=>r.activeTapAssets)?.activeTapAssets.before;
  assert.equal(tap?.vaRuleId,'8'+rows[first].request.id.slice(1),'asset return belongs to a different rule');
  assetMeasurements(load,true);
}

function checkAssetReturn(rows,lab,whole=false){
  if(lab){
    validateAssetEffects(rows,whole);
    // 토큰 서버의 권한 있는 자산 조회와 LAB 서버의 활성 tap 전후를 각각 같은 실행 안에서 묶는다.
    const active=rows.find(r=>r.activeTapAssets)?.activeTapAssets;
    const a=active?.before;
    assert(active?.requests===12 && /^analysis-tap-\d+$/.test(a?.tapId) &&
      /^8\d{8}$/.test(a.vaRuleId) && a.selection?.ruleId===a.vaRuleId && a.profileId==='6'+a.vaRuleId.slice(1) && a.counts?.activeAnalysisTaps>0 &&
      ['activeSessions','resourceActiveSessions','activeAnalysisTaps'].every(k=>Number.isSafeInteger(a.counts[k]) && a.counts[k]>=0) &&
      a.documents?.length===3 && a.documents.every(h=>hashPattern.test(h)) && hashPattern.test(a.registry) &&
      isDeepStrictEqual(a,active.after),'missing active tap comparison');
    return;
  }
  const probe=rows.find(r=>r.durationObservations)?.durationObservations.assetProbe;
  const samples=probe?.samples;
  assert(Array.isArray(samples) && samples.length>1,'missing asset state comparison');
  const pairs=probe.requests.filter(r=>r.bodySha256);
  assert(pairs.length===samples.length-1 && pairs.length>=2 && !(pairs.length%2) && pairs.every((r,i)=>
    r.method===(i%2?'HEAD':'GET') && r.route===pairs[i-i%2].route && r.status===200 && r.contentLength>0 &&
    r.readBytes===(i%2?0:r.contentLength) && hashPattern.test(r.bodySha256)),'missing asset request pair');
  for(const s of samples){
    assert(s.lab?.http?.egressSessions===0 && s.lab.http.publishSessions===0 && s.lab.sessions?.activeSessions===0 &&
      s.lab.analysis?.activeTapCount===0 && s.lab.dataChannel && isDeepStrictEqual(s.lab,s.ops) &&
      isDeepStrictEqual(s.lab,samples[0].lab) && isDeepStrictEqual(s.post,samples[0].post) &&
      isDeepStrictEqual(s.storage,samples[0].storage),'asset caused runtime change');
  }
}

function checkTransport(operation,rows){
  if(operation==='image'){
    const r=rows.find(r=>r.command==='verify-redaction'),c=r?.comparison;
    assert(r?.role==='development-off' && r.exit===0 && r.signal===null && r.asset==='va-four-scene-sample.png' &&
      c?.image?.width>0 && c.image.height>0 && c.personDetections>0 && r.detections>=c.personDetections &&
      c.insidePixels>0 && c.insidePixels+c.outsidePixels===c.image.width*c.image.height &&
      c.minInsideDiff===2 && c.insideAvgDiff>=c.minInsideDiff && r.images?.length===3 &&
      r.images.every(i=>i.width===c.image.width && i.height===c.image.height && hashPattern.test(i.sha256)) &&
      r.images[1].sha256!==r.images[2].sha256,'missing image dimensions or redaction pixels');
    return [r];
  }
  if(operation==='SSE' || operation==='source-SSE'){
    const samples=rows.filter(r=>r.role==='development-off' && r.method==='SSE' && r.status===200 &&
      r.mime==='text/event-stream' && (operation==='source-SSE'?r.route==='/lab/analysis/metadata/stream' &&
        r.request?.inputSha256===digest('sample_h264.mp4') && r.request.va===true:
        /^\/lab\/analysis\/taps\/[^/]+\/metadata\/stream$/.test(r.route)));
    const a=samples[0],b=samples.at(-1);
    assert(samples.length>=2 && samples.every(s=>s.route===a.route && hashPattern.test(s.sha256) &&
      s.observed?.schema==='media-server.va.runtime-metadata.v1' && Array.isArray(s.observed.tracks) &&
      Array.isArray(s.observed.events)) && b.observed.frameId>a.observed.frameId && b.observed.pts>a.observed.pts,
      operation==='source-SSE'?'missing source SSE progression':'missing same-tap SSE progression');
    return samples;
  }
  const selected=rows.filter(r=>r.command===operation);
  const [child]=selected,v=child?.observed;
  assert(selected.length===1 && child.exit===0 && child.signal===null && child.role==='development-off' &&
    hashPattern.test(child.inputSha256) && hashPattern.test(child.stdoutSha256) &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(child.httpBase) && v,'missing owned media child');
  if(operation==='verify-ws-metadata'){
    assert(message(v.target) && v.selected?.frameId>v.first?.frameId && v.selected?.pts>v.first?.pts &&
      [v.temporary,v.first,v.selected].every(r=>r?.schema==='media-server.va.runtime-metadata.v1' &&
      [r.tracks,r.events,r.scenarios].every(n=>Number.isSafeInteger(n) && n>=0)) &&
      isDeepStrictEqual(v.filter,['loitering']) && v.paused===false && v.status===false &&
      v.resumed===true && isDeepStrictEqual(v.reset,[]) && v.metrics===true,'missing WS control transitions');
    return selected;
  }
  assert(v.offerVideo>0 && v.offerH264===true && v.answerVideo>0 && v.answerAccepted===true &&
    v.acceptedIce>0 && v.postedIce>0 && v.invalidIce?.status===400 &&
    v.invalidIce.error==='candidate and sdpMLineIndex are required' && v.decodedFrames>0 && v.videoCodec?.toLowerCase()==='video/h264' &&
    v.videoTrack===true && (['connected','completed'].includes(v.iceConnectionState) || v.connectionState==='connected') &&
    v.deleteStatus===200 && v.retiredStatus===404,'missing SDP, ICE, decoded video or retirement');
  assert(v.dataChannelLabel==='va-metadata' && v.metadataMessageCount>0 && v.metadataSequence>0 &&
    v.metadataSchema==='media-server.webrtc.va-metadata.v1' && v.metadataStalled===false &&
    digest(JSON.stringify(v.metadataFieldTypes))==='e11c527612491bf82f60f64015b9e4aadac7b96d81af51e475f8559bc008a76d',
    'missing independent DataChannel delivery');
  return selected;
}

function checkBulk(id,kind,rows){
  if(kind==='error'){
    assert(rows.some(r=>r.method==='POST' && r.route==='/ops/api/channels/bulk' && r.role==='viewer' &&
      r.status===403 && r.request?.dryRun===false),'missing actual bulk denial');
    const states=['denied','restored'].map(stage=>rows.find(r=>r.bulkStage===stage));
    for(const key of ['sources','views','visible']){
      assert(Array.isArray(states[0]?.[key]) && states[0][key].length>0,'missing bulk readback');
      assert.deepEqual(states[0][key],states[1]?.[key],'bulk state not restored');
    }
    return;
  }
  if(id==='SRC-015'){
    const posts=rows.filter(row=>row.method==='POST' && row.route==='/ops/api/channels/bulk' &&
      row.role==='admin' && row.status===200).map(row=>row.observed);
    const outcomes=[['disable',[['1',true],['2',false]]],['disable',[['2',true]]],
      ['rollback',[['1',true],['2',true]]]];
    if(kind==='normal'){
      assert(rows.some(row=>row.command==='verify-ops-channel-bulk' && row.exit===0 && !row.signal &&
        message(row.stdout)),'missing channel UI absence contract');
      assert(posts[0]?.operation==='validate' && posts[0].dryRun===true && posts[0].partialFailure===true,
        'missing validation before bulk writes');
      assert.deepEqual(posts.slice(1).map(r=>[r.operation,r.results.map(x=>[x.sourceId,x.ok])]),outcomes);
    }else{
      assert.deepEqual(rows.filter(r=>r.bulkOperation).map(r=>
        [r.bulkOperation,r.results.map(x=>[x.sourceId,x.ok])]),outcomes);
      assert.deepEqual(rows.filter(r=>r.bulkStage).map(r=>[r.bulkStage,r.visible]),
        [['partial',['2']],['retry',[]],['restored',['1','2']]]);
      assert(posts.some(r=>r.partialFailure),'missing actual partial batch');
    }
    for(const result of posts){
      const ok=result.results.filter(item=>item.ok===true).length;
      assert(result.dryRun===(result.operation==='validate') && result.okCount===ok &&
        result.failCount===result.results.length-ok && result.partialFailure===(ok>0 && ok<result.results.length),
        'channel bulk totals differ');
    }
    return;
  }
  const row=rows.find(r=>r.method==='POST' && r.route==='/ops/api/source-health/bulk' &&
    r.role==='admin' && r.status===200 && r.request?.operation==='check');
  const body=row?.observed,items=body?.results;
  assert(body?.ok===true && body.schema==='media-server.ops.source-health.bulk.v1' &&
    body.status==='source-health-bulk' && body.operation==='check' && Array.isArray(items) &&
    items.length===body.requestedCount && items.every(item=>typeof item.ok==='boolean' && message(item.status)),
    'missing source health response');
  assert.deepEqual(items.map(r=>r.sourceId),row.request.sourceIds,'wrong source health targets');
  const successes=items.filter(r=>r.ok).length;
  assert(successes>0 && successes<items.length && successes===body.okCount && body.failCount===items.length-successes &&
    body.partialFailure===true && items.some(r=>!r.ok && r.reason==='not-found'),'bulk outcomes differ');
}

// 정적 직접 명령은 Runner의 check 선언과 순서를 그대로 사용한다. 실행 파일별
// 요약이나 전체 PASS 줄 수가 같은 다른 로그로 개별 단언을 대체하지 않는다.
// 승인된 명령 전체를 한 번 읽고 조건별로 해당 단언의 원래 좌표를 남긴다.
// 같은 계약을 공유하는 화면 조작의 오류·경계는 기존 UI 원본에 귀속된다.
const assertionOwners=new Map([
  ['ops-alert-delivery-integrations','EVT-018 UI-038'],
  ['v230-vlm-opt-in-operational-evidence','LAB-042 SAFE-027 SAFE-029'],
  ['v250-redacted-incident-evidence-bundle','EVT-045 LAB-068'],
  ['v260-incident-memory-productization','LAB-069 UI-045'],
  ['v310-event-clip-contract','SAFE-094'],
  ['v310-operator-feature-correction','OPS-065'],
  ['v330-client-safe-source-status-digest','UI-072'],
  ['v330-incident-source-correlation-layer','UI-070'],
  ['v330-operator-recheck-recovery-queue','UI-071'],
  ['v330-ops-backup-recovery-source-handoff','UI-074'],
  ['v330-reliability-timeline-health-history','SAFE-116'],
  ['v330-source-reliability-search-metrics','UI-073'],
  ['v350-field-evidence-intake','OPS-176 UI-086'],
  ['v350-incident-to-command-handoff','UI-080'],
  ['v350-ops-command-workspace-ui','SAFE-140 UI-081'],
  ['v350-vlm-assisted-ops-explanation','UI-087'],
  ['v360-client-notice-preview','UI-090'],
  ['v370-client-notice-by-site-view-group','UI-096'],
  ['v370-rule-va-what-if-by-site','UI-097'],
  ['v340-approval-gated-recovery-checklist-audit','SAFE-130'],
  ['v340-drill-evidence-export-cleanup-manifest','SAFE-132'],
  ['v380-action-receipt-bundle','UI-105 CLIENT-042'],
  ['v380-ops-action-control-workspace-ui','OPS-175 SAFE-189 UI-102'],
  ['v380-outcome-observer-reconciliation','UI-104 CLIENT-041'],
  ['v390-analysis-registry-durable-write','OPS-184'],
  ['v390-conditional-field-ai-decisions','UI-114 UI-115'],
  ['v390-onvif-source-view-atomicity','SAFE-204 SRC-066'],
  ['v390-vlm-incident-rule-provenance','LAB-126 RULE-112'],
  ['v390-vlm-promotion-trust-boundary','OPS-173'],
  ['v390-vlm-rule-suggestion-draft-bridge','OPS-172'],
  ['vlm-rule-suggestion-draft-workflow','EVT-036 LAB-061 UI-036'],
].flatMap(([gate,ids])=>ids.split(' ').map(id=>[id,gate])));
const assertionParts=new Map(Object.entries({
  // 전체 단언 배열이 실행기와 일치한 뒤에만 사용하는 오류·경계 위치다.
  'EVT-045':[0,1],'LAB-068':[0,1],'LAB-061':[5,1],'LAB-069':[0,2],
  'LAB-042':[3,0],'SAFE-027':[2,3],'SAFE-029':[0,1],
  'OPS-065':[8,2],'OPS-172':[2,3],'OPS-173':[4,14],'OPS-175':[4,1],'OPS-176':[3,2],
  'SAFE-094':[5,7],'SAFE-116':[1,6],'SAFE-140':[4],'SAFE-189':[1,4],'SAFE-204':[4,8],
}));
const provenanceGate='v390-vlm-incident-rule-provenance',durableGate='v390-analysis-registry-durable-write';
const operationalGate='v230-vlm-opt-in-operational-evidence';
// 명령 조각은 증거가 아니다. 실제 dispatch 이름과 이 단계가 소유한 옵션만 복원한다.
export function verificationGateCommand(id,logPath){
  assert(typeof id==='string' && /^[a-z0-9][a-zA-Z0-9_.-]*$/.test(id),'invalid verification gate');
  const {parseServerDispatches}=createRequire(import.meta.url)('./script_dispatch_parser.mjs');
  const command='verify-'+id;
  assert(parseServerDispatches(fs.readFileSync(path.join(projectRoot,'server.sh'),'utf8'))
    .some(entry=>entry.command===command),'unregistered verification gate '+command);
  const args=['./server.sh',command];
  if(id===operationalGate){
    assert(typeof logPath==='string' && path.isAbsolute(logPath) && !/[\r\n]/.test(logPath),'missing gate log');
    args.push('--json-report',path.join(path.dirname(logPath),'vlm-operational.json'));
  }
  return args.join(' ');
}
const sourceGate='ops-source-registry-api',labGate='v390-review4-lab-core-api';
const durableFixture='test/fixtures/v390_analysis_registry_durable_write/cases.json';

// 두 동적 명령은 동작을 완료한 뒤에만 요약을 기록한다. 서버 세대와 회수도 함께 본다.
function completedRuns(log,count,crashes=0){
  const events=log.filter(s=>s.startsWith('[lifecycle] ')).map(s=>JSON.parse(s.slice(12)));
  const end=events.pop();
  assert(end?.phase==='artifacts' && end.status==='removed' && events.length===4*count,'incomplete command lifecycle');
  let faulted=0;
  for(let i=0;i<events.length;i+=4){
    const [start,ready,exit,close]=events.slice(i,i+4);
    assert(start.phase==='start' && Number.isSafeInteger(start.pid) && start.pid>0 &&
      ready.phase==='health' && ready.status===200 && exit.phase==='exit' && close.phase==='cleanup' &&
      [ready,exit,close].every(s=>s.pid===start.pid) && close.exitedObserved && close.archiveSafe &&
      close.ports?.length===2 && ['http','rtsp'].every(k=>close.ports.some(p=>p.kind===k)) &&
      start.ports.http!==start.ports.rtsp && close.ports.every(p=>p.closed && p.port===start.ports[p.kind]),'wrong command generation or cleanup');
    if(close.crashStage){
      assert(close.passed && close.streamsClosed && exit.code===86 && close.exitCode===86 &&
        !exit.signal && !close.signalCode,'unrecovered crash');
      faulted++;
    }
    else assert(exit.code===0 && !exit.signal && close.normalShutdownPass && close.normalExitPass,'abnormal command exit');
  }
  assert.equal(faulted,crashes,'wrong crash count');
}
function provenanceChecks(log){
  const lines=log.filter(s=>s.trim() && !s.startsWith('[lifecycle] '));
  assert.deepEqual(lines,[
    '== v3.9.0 VLM incident-to-rule provenance ==','- schema: media-server.vlm-incident-to-rule-provenance.v1',
    '- event/candidate/evaluation source mapped: true','- generated rule/save API binding validator: true',
    '- HTTP positive save/readback/restart cases: 3','- forged field no-write cases: 15',
    '- duplicate field no-write cases: 3','- nested-only provenance no-write cases: 1',
    '- reload valid/forged/duplicate/nested cases: 5','- reload deleted observation/EventRecord quarantine cases: 2',
    '- deleted observation/EventRecord no-write cases: 2','- generated rule binding no-write cases: 2','- failures: 0',
  ],'wrong provenance cases or outcomes');
  completedRuns(log,5);
  return lines;
}
function durableChecks(log){
  const f=JSON.parse(fs.readFileSync(path.join(projectRoot,durableFixture)));
  const ids=f.mutationCases.map(c=>c.id),fail=f.failureStages,crash=f.crashStages.map(c=>c.stage);
  assert(ids.length===12 && unique(ids) && fail.length===9 && unique(fail) && crash.length===4 && unique(crash));
  assert.deepEqual(f.retryableFailureStages,fail);
  const matrix=stage=>ids.map(id=>id+'-'+stage);
  const expected=['missing-target-mode-0640-restart-consistent','missing-target-directory-flush-rollback-retry',
    'existing-target-mode-0600-preserved','existing-target-mode-0644-preserved',...matrix('success'),
    'success-matrix-restart-consistent',...fail.flatMap(stage=>[...matrix(stage),...matrix(stage+'-retry'),
      stage+'-restart-consistent']),...crash.flatMap(matrix)].map(s=>'[pass] '+s);
  const summary=['== v3.9.0 Analysis Registry durable write ==',
    '- schema: '+f.schema+'; mutations/success: 12/12','- failure/retry/crash: 108/108/48',
    '- mode preserved/new: 0640/0640; commitPoint: parent-directory-fsync-and-commit-marker; HTTP 500=previous; restart rollback=true; retry once=true; artifacts=0; failures=0'];
  assert.deepEqual(log.filter(s=>/^\[(?:pass|fail(?:ed)?)\]|^== |^- /i.test(s)),[...expected,...summary],
    'wrong durable mutation/rollback/retry matrix');
  assert.deepEqual(log.filter(s=>!s.startsWith('[lifecycle] ')).slice(-4),summary,'incomplete durable summary');
  completedRuns(log,135,48);
  const stages=log.filter(s=>s.startsWith('[lifecycle] ')).map(s=>JSON.parse(s.slice(12)))
    .filter(r=>r.phase==='cleanup' && r.crashStage).map(r=>r.crashStage);
  assert.deepEqual(stages,crash.flatMap(stage=>ids.map(()=>stage)),'wrong durable crash order');
  return expected;
}
const verifiedOutputs=new WeakMap();
function verifiedAssertions(name,log){
  if(name===provenanceGate)return provenanceChecks(log);
  if(name===durableGate)return durableChecks(log);
  const command='verify-'+name,runner='scripts/internal/'+command.replaceAll('-','_')+'.mjs';
  return verifyContractOutput(command,contractAssertions(command,runner),log);
}
function assertionMeasurements(def,load){
  const {id}=def,name=assertionOwners.get(id),gate=load(name);
  const runner='scripts/internal/verify_'+name.replaceAll('-','_')+'.mjs';
  assert(def.runners.includes(runner),'unregistered assertion owner: '+id);
  const tests=gate.assertions();
  gate.add('normal',0,gate.lines.length-1);
  const part=(kind,a,b=a)=>{
    const index=at=>gate.lines.indexOf(tests[at]);
    gate.add(kind,index(a),index(b));
  };
  if(name===durableGate){
    assert(def.fixtures.includes(durableFixture),'unregistered durable fixture');
    const state=load('analysis-state');
    assert(state.lines[0].startsWith('[verify] build analysis state smoke: ') &&
      ['tracker','Re-ID mode'].every(k=>state.lines.includes('[pass] Rule-level tracking policy resolves profile '+k)) &&
      !state.lines.some(line=>/^\[fail/i.test(line)),'incomplete analysis smoke');
    state.add('normal',0,state.lines.length-1);
    part('error',1,241);part('boundary',242,289);
  }else if(name===provenanceGate){
    part('error',5,10);part('boundary',11);
  }else{
    const delegated=screenConditions(def,'stabilization');
    for(const [n,kind] of ['error','boundary'].entries()){
      if(!delegated.includes(kind))part(kind,assertionParts.get(id)?.[n]);
    }
  }
  if(['EVT-045','LAB-068'].includes(id)){
    const api=load(sourceGate),lab=load(labGate);
    const proof=lab.records().findIndex(r=>r.evidenceAccess);
    const evidence=lab.records()[proof]?.evidenceAccess;
    const target=lab.records().find(r=>r.selected);
    validateBundle(target,evidence);
    lab.add('normal',proof);lab.add('boundary',proof);
    const denied=api.records().findIndex(r=>r.viewerDenied==='/lab/analysis/events/evidence/bundle-token');
    assert(denied>0 && api.records()[denied-1].status===403 && api.records()[denied-1].role==='viewer');
    api.add('error',denied-1,denied);
  }
  if(assetOwners.has(id))assetMeasurements(load);
  if(id==='SAFE-029'){
    const api=load(sourceGate),lab=load(labGate),rows=lab.records();
    api.add('boundary',api.records().findIndex(r=>r.managedPost));
    for(const i of [...selectedTapInterval(rows),...['verify-ws-metadata','verify-webrtc-va-metadata'].map(c=>{
      const found=rows.flatMap((r,n)=>r.command===c?[n]:[]);
      assert.equal(found.length,1,'missing or repeated transport');
      return found[0];
    })])
      lab.add('boundary',i);
  }
  if(additionalAssertions.has(id))assertionContext(id,load);
}

function contractAssertions(command,runner){
  const script=fs.readFileSync(path.join(projectRoot,runner),'utf8');
  const title=script.match(/^console\.log\("(== [^"\n]+ 통과 ==)"\);/m)?.[1];
  const tag=script.includes('console.log(`[PASS] ')?'[PASS] ':'[pass] ';
  const declared=declaredAssertions(command,script).map(line=>tag+line.slice(7));
  const totals=title?[title]:script.includes('- failures:')?['- failures: 0']:['- pass: '+declared.length,'- fail: 0'];
  return {declared,totals};
}
function declaredAssertions(command,script){
  if(command==='verify-v390-vlm-promotion-trust-boundary'){
    const fixture='test/fixtures/v390_vlm_promotion_trust_boundary/cases.json';
    const {cases}=JSON.parse(fs.readFileSync(path.join(projectRoot,fixture)));
    return [...cases.map(c=>'[pass] '+c.id),'[pass] tampered-reload-profile-quarantined'];
  }
  if(command==='verify-v320-source-reliability-runtime-sample')
    return Array.from(script.matchAll(/^[ \t]*console\.log\("(\[pass\] [^"\n]+)"\);/gm),m=>m[1]);
  if(command==='verify-v390-onvif-source-view-atomicity'){
    const entries=script.matchAll(/^  (?:console\.log\("\[pass\] ([^"\n]+)"\)|await assertPrevalidationFailure\("([^"\n]+)")|^    \["(after-[a-z-]+)", (?:true|false)\]/gm);
    return Array.from(entries,m=>'[pass] '+(m[1]??m[2]??('crash-'+m[3]+'-recovery')));
  }
  let calls=['verify-ui-fulltest-evidence-policy-v4-contract','verify-v360-simulation-input-contract'].includes(command)?script.replace(/^  check\(/gm,'check('):script;
  if(['verify-ops-alert-delivery-integrations','verify-client-saved-views-layout-presets'].includes(command)){
    // UI의 label/snippet 반복도 최상위 단언과 동일한 순서로 실행된다.
    calls=calls.replace(/for \(const \[label, (?:snippet|forbidden)\] of \[([\s\S]*?)\n\]\) \{/g,
      (_,rows)=>Array.from(rows.matchAll(/^  \["([^"\n]+)",/gm),m=>'check("'+m[1]+'",').join('\n'));
  }
  return Array.from(calls.matchAll(/^check\("([^"\n]+)",/gm),m=>'[pass] '+m[1]);
}

function verifyContractOutput(command,{declared,totals},log){
  const tests=log.filter(s=>/^\[pass\] /i.test(s));
  assert(declared.length && !log.some(s=>/^\s*\[fail(?:ed)?\]/i.test(s)),
    'failed assertion or missing runner declarations: '+command);
  assert.deepEqual(tests,declared,'incident assertions differ from runner: '+command);
  const summaries=log.filter(s=>/^\s*-\s*(?:pass|fail(?:ures?)?)\s*:| (?:통과|실패) ==\s*$/i.test(s));
  assert.deepEqual(summaries,totals,'wrong contract totals: '+command);
  assert(log.indexOf(summaries[0])>log.lastIndexOf(tests.at(-1)),'premature contract totals: '+command);
  return tests;
}

// 이 묶음은 네 자식의 원래 출력과 별도 JSON 보고서를 함께 보존한다.
function checkVlmBundle(report,{commitSha:head,branch},output){
  // 실행별 표준 출력의 모든 요약 필드를 보존 JSON 및 해당 모드와 대조한다.
  const compareOutput=(lines,title,fields)=>{
    const actual=lines.filter(line=>line.trim() && !line.startsWith('[pass] '));
    const pass=lines.filter(line=>line.startsWith('[pass] ')).length;
    assert.deepEqual(actual,['== '+title+' summary ==',
      ...Object.entries({...fields,pass,fail:0}).map(([k,v])=>'- '+k+': '+v)],'wrong VLM output: '+title);
  };
  const parent='verify-v230-vlm-opt-in-operational-evidence';
  const declared=name=>contractAssertions(name,'scripts/internal/'+name.replaceAll('-','_')+'.mjs');
  const log=output.trim().split(/\r?\n/);
  assert(report.schema==='media-server.v230-vlm-opt-in-operational-evidence.v1' && report.status==='pass' &&
    report.head===head && report.branch===branch && message(branch) && report.targetStep==='V230-S05','wrong VLM report owner');
  const tests=verifyContractOutput(parent,declared(parent),log);
  compareOutput(log,'v2.3.0 VLM opt-in operational evidence',{schema:report.schema,targetStep:report.targetStep,branch,head});
  assert.deepEqual(report.checks,tests.map(line=>({name:line.slice(7),status:'pass'})),'VLM report differs from stdout');
  const {runtimeOptInContract:opt,localRuntimeSmoke:local,cloudProviderGate:cloud,privacyTransferGuard:guard}=report.runtimeEvidence;
  const names=['runtime-opt-in-contract','local-runtime-smoke','cloud-provider-field-smoke-gate','privacy-transfer-guard'];
  assert.equal(report.executions.length,names.length,'missing VLM child');
  for(const [i,part] of [opt,local,cloud,guard].entries()){
    const row=report.executions[i],command='verify-vlm-'+names[i];
    assert(row.script===command.replaceAll('-','_')+'.mjs' && row.exit===0 && row.signal===null &&
      part.status==='pass' && part.command==='./server.sh '+command,'wrong VLM child: '+command);
    const lines=row.stdout.trim().split(/\r?\n/);
    verifyContractOutput(command,declared(command),lines);
    if(part===opt || part===guard){
      assert.equal(part.schema,'media-server.vlm-'+names[i]+'.v1','wrong child schema');
      compareOutput(lines,part===opt?'VLM runtime opt-in contract':'VLM privacy/transfer guard',
        {uiFulltest:'not-run-by-this-command',longrun30Or120:'not-run-by-this-command'});
    }
    if(part===cloud || part===local)assert(part.cleanup?.status==='complete' &&
      isDeepStrictEqual(part.execution,row),'wrong VLM child or cleanup: '+command);
  }
  assert([opt.defaultEnabled,opt.runtimeCallAllowed,opt.providerCallAllowed,cloud.providerApiCalled,cloud.releasePassEligible,
    guard.credentialMaterialStored,guard.rawPromptStored,guard.rawProviderResponseStored,
    guard.sourceUrlStored,guard.rawFrameBytesStored].every(value=>value===false) &&
    cloud.fieldSmokeStatus==='not-run','VLM opt-in or disclosure changed');
  assert(local.connectedCases===3 && local.timeoutCases===1 && local.missingRuntimeCases===1 &&
    local.invalidOutputCases===1,'incomplete local runtime observations');
  // 보존한 하위 보고서를 같은 실행의 출력·요약과 원래 fixture의 각 사례로 검산한다.
  for(const [part,kind] of [[local,'local_runtime_smoke'],[cloud,'cloud_provider_field_smoke_gate']]){
    const file='test/fixtures/vlm_'+kind+'/cases.json';
    const fixture=JSON.parse(fs.readFileSync(path.join(projectRoot,file),'utf8'));
    const detail=part.report;
    assert(detail?.fixturePath===file && detail.targetStep===fixture.targetStep &&
      detail.schema==='media-server.vlm-'+kind.replaceAll('_','-')+'-report.v1','missing or wrong VLM child report');
    const passes=part.execution.stdout.split(/\r?\n/).filter(s=>s.startsWith('[pass] '));
    assert.deepEqual(detail.checks,passes.map(s=>({name:s.slice(7),status:'pass'})),'wrong VLM child checks');
    if(part===local){
      assert.equal(detail.status,'pass');
      compareOutput(part.execution.stdout.split(/\r?\n/),'VLM local runtime smoke',{
        schema:detail.schema,cases:detail.cases.length,'connected cases':local.connectedCases,
        'missing-runtime cases':local.missingRuntimeCases,'timeout cases':local.timeoutCases,
        'invalid-output cases':local.invalidOutputCases,'cleanup ok':detail.summary.cleanupOk});
      assert.deepEqual(detail.scope,{runtimeBoundary:'loopback-fixture-only',actualLocalHttpRoundtrip:true,
        actualUserModelQualityChecked:false,cloudProviderApiCalled:false,providerCredentialStored:false,
        sidecarWritten:false,eventOrMetadataSchemaChanged:false,mediaPathChanged:false},'wrong local runtime scope');
      assert.deepEqual(detail.summary,{cases:fixture.cases.length,connectedCases:local.connectedCases,
        missingRuntimeCases:local.missingRuntimeCases,timeoutCases:local.timeoutCases,
        invalidOutputCases:local.invalidOutputCases,cleanupOk:fixture.cases.length},'wrong local runtime summary');
      assert.deepEqual(detail.cases,fixture.cases.map(({id,endpointKind,responseKind,expected})=>({
        id,endpointKind,responseKind,...expected,expectedOutcome:expected.outcome,statusCode:expected.runtimeConnected?200:0,
        serverCleanup:'cleanup-ok',credentialHeaderSeen:false,sideEffects:[]})),'wrong local runtime or cleanup');
      assert(!/"(?:rawPromptStored|rawProviderResponseStored|rawLocatorStored)":true/.test(JSON.stringify(detail)),
        'local runtime material stored');
    }else{
      const field=detail.fieldSmoke;
      assert(detail.gateStatus==='pass' && field?.status===cloud.fieldSmokeStatus &&
        field.providerApiCalled===cloud.providerApiCalled && field.releasePassEligible===cloud.releasePassEligible &&
        field.manualApprovalFlag===false && typeof field.envApproval==='boolean' &&
        ['env','missing'].includes(field.credentialSource) && message(field.provider) && message(field.model) &&
        field.reason==='manual flag and env approval are both required' && field.httpStatus===null &&
        field.latencyMs===null && field.responseShape==='not-run','wrong cloud field status');
      compareOutput(part.execution.stdout.split(/\r?\n/),'VLM cloud provider field smoke gate',{
        schema:detail.schema,gateStatus:detail.gateStatus,provider:field.provider,model:field.model,
        fieldSmokeStatus:field.status,providerApiCalled:field.providerApiCalled,releasePassEligible:field.releasePassEligible});
      assert.deepEqual(detail.redaction,fixture.cases[0].redaction,'wrong cloud redaction');
      const cases=fixture.cases.map(({id,manualApprovalFlag,envApproval,credentialPresent,expected})=>{
        const {gateStatus,...values}=expected;
        return {id,status:gateStatus,manualApprovalFlag,envApproval,credentialPresent,...values};
      });
      assert.deepEqual(detail.cases,cases,'wrong cloud fixture cases');
      assert.deepEqual(detail.summary,{fixtureCases:cases.length,
        releaseEligibleFixtureCases:cases.filter(c=>c.releasePassEligible).length,
        notRunFixtureCases:cases.filter(c=>c.fieldSmokeStatus==='not-run').length,
        failNotEligibleFixtureCases:cases.filter(c=>c.fieldSmokeStatus==='fail' && !c.releasePassEligible).length},
      'wrong cloud fixture summary');
    }
  }
}

function registeredContracts(def,check,measured,assigned,gates,readBytes){
  const incident=incidentViews.has(def.id) || def.id==='EVT-063';
  const commands=new Set(stabilizationCommands([def]));
  // 이 화면은 주 실행기가 아닌 별도 명령으로도 준비 계약을 확인한다.
  if(def.id==='SRC-032')commands.add('verify-'+intakeGate);
  for(const command of commands){
    const name=command.slice(7),runner='scripts/internal/'+command.replaceAll('-','_')+'.mjs';
    if(!def.runners.includes(runner)){
      assert(!incident && name!==intakeGate,'unregistered feature contract: '+name);
      continue;
    }
    // 셸·중첩 실행 및 실제 HTTP 실행기는 각각의 원본 판독을 유지한다.
    if(command==='verify-whep-local-signaling' || command==='verify-v230-vlm-opt-in-operational-evidence')continue;
    const declared=contractAssertions(command,runner);
    const gate=gates.filter(g=>g.id===name && g.command==='./server.sh '+command);
    const refs=check.sources.filter(s=>assigned.has(s) && s.file.endsWith('-'+name+'.log'));
    assert(gate.length===1 && refs.length===1,'missing registered contract: '+name);
    const log=measured[check.sources.indexOf(refs[0])].trim().split(/\r?\n/);
    assert(refs[0].lines?.[0]===1 && readBytes(refs[0].file).toString('utf8').trim()===log.join('\n'),
      'partial incident contract: '+name);
    const tests=verifyContractOutput(command,declared,log);
    if(name===intakeGate){
      assert(gates.filter(g=>g.id===name).length===1 && path.basename(gate[0].logPath)===path.basename(refs[0].file) &&
        refs[0].lines[1]===log.length,'wrong intake contract owner or span');
      assert.deepEqual(log,[...tests,'','[scope] uiFulltest: not-run-by-this-command; longrun30Or120: not-run-by-this-command',
        ...declared.totals],'incomplete intake contract or scope');
    }
    if(def.id==='UI-111'){
      const lifecycle=log.filter(l=>l.startsWith('[lifecycle] ')).map(l=>JSON.parse(l.slice(12)));
      assert.deepEqual(lifecycle.map(l=>l.phase),['start','health','exit','cleanup','start','health','exit','cleanup','artifacts'],
        'wrong promotion lifecycle');
      assert(lifecycle[0].pid!==lifecycle[4].pid && lifecycle[8].shutdownConfirmed===true &&
        [0,4].every(i=>lifecycle[i+1].status===200 && lifecycle[i].pid===lifecycle[i+1].pid &&
          lifecycle[i].pid===lifecycle[i+2].pid && lifecycle[i+2].code===0 && !lifecycle[i+2].signal) &&
        ['HTTP cases: 14','structural save rejection cases: 7','reload quarantine cases: 13',
        'client declared passed accepted: false','server canonical provenance stored: true'].every(k=>log.includes('- '+k)),
        'missing promotion rejection or cleanup');
    }
    if(!incident)continue;
    assert.equal(new Set(tests).size,tests.length,'duplicate incident assertion');
    const schema={
      'v320-resolution-state-contract':'resolution-state',
      'v320-operator-resolution-flow':'v320-operator-resolution-flow',
      'v350-incident-to-command-handoff':'v350-incident-command-handoff',
    }[name];
    if(schema){
      assert(log.includes('- schema: media-server.ops.'+schema+'.v1') &&
        log.includes('- pass: '+tests.length) && log.includes('- fail: 0'),'wrong incident contract: '+name);
    }else{
      const title=log.at(-1).replace(/^== v[0-9.]+ S\d+ /,'').replace(/ 통과 ==$/,'').replaceAll(' ','-');
      assert(log.at(-1).endsWith(' 통과 ==') && name.slice(5)===title,
        'incomplete incident model: '+name);
    }
  }
}

// 역할별 읽기 직후의 격리 사건 변경은 같은 원본의 연속된 요청과 연결한다.
function resolutionSource(source,readBytes){
  const lines=readBytes(source.file).toString('utf8').split(/\r?\n/);
  const indexes=lines.flatMap((text,i)=>text.startsWith('{"resolutionLifecycle":')?[i+1]:[]);
  assert(indexes.length===1 && indexes[0]-8>source.lines[1],'missing resolution operation window');
  return {...source,lines:[indexes[0]-8,indexes[0]]};
}

function verifyResolutionCalls(rows){
  const actual=rows.filter(r=>r.resolutionLifecycle);
  assert(actual.length===1,'missing actual close and reopen');
  const proof=actual[0].resolutionLifecycle;
  loadOperator('./managed_api_observations.mjs').checkResolution(proof);
  const calls=rows.filter(r=>r.route===proof.route);
  assert.deepEqual(calls.map(r=>r.method),['GET','PUT','GET','PUT','GET'],'incomplete review readback');
  for(const [i,r] of calls.entries()){
    assert(r.role==='admin' && r.status===200 && hashPattern.test(r.sha256),'wrong resolution call');
    const step=i && proof.steps[(i-1)>>1];
    if(i%2)assert.deepEqual(r.request,step.input,'different resolution input');
    const review=i%2?r.observed.review:r.observed.records.find(row=>row.event.eventId===proof.eventId)?.review;
    const expected=!i?proof.open:i%2?step.response:step.readback;
    for(const key of ['present','eventId','resolutionStatus','resolutionReason','resolutionTransition',
      'resolutionNote','resolutionClosedAtMs','resolutionReopenedAtMs'])
      assert.equal(review[key],expected[key],'different review response: '+key);
  }
  const span=rows.slice(rows.indexOf(actual[0])-8,rows.indexOf(actual[0]));
  const route='/ops/api/events/reviews';
  assert.deepEqual(span.map(r=>r.route),[proof.route,route,proof.route,proof.route,route,proof.route,proof.route,route],
    'wrong resolution list order');
  for(const [i,n] of [1,4,7].entries()){
    const r=span[n],window=proof.windows[i];
    assert(r.method==='GET' && r.role==='admin' && r.status===200 && hashPattern.test(r.sha256) &&
      r.resolutionSha256===window.sha256,'wrong resolution list observation');
    const model=r.observed.unifiedResolutionWorkspace;
    assert.deepEqual(model.resolutionQueue.map(item=>[item.eventId,item.sourceId,item.resolutionSearchMetrics.queueStatus,
      item.resolutionSearchMetrics.eventTimeMs]),window.rows.map(item=>[item.eventId,item.sourceId,item.queueStatus,item.eventTimeMs]),
      'wrong resolution list projection');
  }
}

function verifyOperationalPart(def,check,rows,assigned){
  const id=def.id;
  const target=supportingScreen.get(id)??directActions.get(id)?.[0];
  if(!target && !supportingApi.has(id))return;
  const commands=staticCommands(def);
  if(!commands.length)return;
  assert(commands.every(c=>[...assigned].some(s=>s.file.endsWith('-'+c.slice(7)+'.log'))),
    'missing registered contract source');
  if(target){
    const links=check.supplements?.filter(x=>x.id===target && x.area==='actual-ui' && x.kind==='normal');
    assert(links?.length===1 && hashPattern.test(links[0].observationsSha256) && message(links[0].observed) &&
      message(links[0].reason),'missing actual role operation: '+target);
    return;
  }
  if(id==='EVT-063'){
    const states=rows.filter(r=>r.method==='GET' && r.route==='/ops/api/events/reviews' && r.role==='admin' &&
      r.status===200).map(r=>r.observed?.unifiedResolutionWorkspace?.selectedDetail?.resolutionState);
    assert(states.some(s=>s?.schema==='media-server.ops.resolution-state.v1' && message(s.reason) &&
      s.status==='open' && !s.closedAtMs),'missing actual open resolution');
    verifyResolutionCalls(rows);
    return;
  }
  const base='/ops/api/vlm/profiles';
  const profile=rows.find(r=>r.role==='development-off' && r.method==='POST' && r.status===201 && r.route===base)
    ?.observed?.vlmProfile;
  assert(message(profile?.id),'missing actual profile');
  const route=base+'/'+encodeURIComponent(profile.id);
  const result=(method,status)=>rows.find(r=>r.role==='development-off' && r.method===method &&
    r.route===route && r.status===status);
  const stored=result('GET',200)?.observed?.vlmProfile;
  assert(stored?.id===profile.id && result('DELETE',200) && result('GET',404),'missing profile readback and return');
  if(id==='LAB-051'){
    assert(result('PUT',400) && result('PUT',200),'missing actual profile refusal or recovery');
    return;
  }
  const runtime=stored.runtimeContract,post=rows.find(r=>r.managedPost)?.managedPost;
  assert(runtime?.status==='disabled' && runtime.runtimeCallAllowed===false && runtime.providerCallAllowed===false &&
    post?.cleanup?.receiverClosed && post.cleanup.portRebound,'missing disabled runtime and dispatch');
  for(const [phase,status] of [['failed',500],['recovered',204]]){
    const sample=post.phases[phase],{before,after}=sample.media;
    assert(sample.wire.length && sample.wire.every(row=>row.status===status) &&
      before.tapId===post.tapId && after.tapId===post.tapId && after.decodedFrames>before.decodedFrames &&
      after.receivedVideoPackets>before.receivedVideoPackets && after.decoderErrors===0,
      'missing media progress during managed POST');
  }
}

// runFiles는 감독 종료 시 봉인한 원본의 file → sha256이다.
// 같은 파일을 여러 조건에서 읽을 수 있다. 각 조건에서 무엇을 확인했는지는 독립 검토한다.
// 같은 프로세스에서 순차 import한 세 항목에는 개별 프로세스 종료값이 없다.
// 항목마다 확인한 닫힌 원본과 IPC 완료 위치, 실제 자식의 최종 종료를 각각 요구한다.
const inventoryBatch=[
  ['feature-implementation-evidence','verify_feature_implementation_evidence.mjs'],
  ['project-inventory','verify_project_feature_test_inventory.mjs'],
  ['feature-inventory-coverage','verify_feature_inventory_coverage.mjs'],
];
function completedGate(gate,gates,files){
  if(gate.status!=='PASS' || gate.exitCode!==0 || gate.signal || gate.error)return false;
  if(!gate.runner && !gate.batchCompletion)return gate.actualExitCode===0;
  const first=gates.findIndex(g=>g.id===inventoryBatch[0][0]);
  return first>=0 && inventoryBatch.some(([id])=>gate.id===id) &&
    inventoryBatch.every(([id,file],index)=>{
      const g=gates[first+index],r=g?.batchCompletion;
      if(!r || g.id!==id || gates.filter(row=>row.id===id).length!==1)return false;
      const raw=[...files].filter(([f])=>path.basename(f)===path.basename(g.logPath));
      return g.runner==='scripts/internal/inventory_gate_batch.mjs' && g.actualExitCode===null &&
        g.batchExitCode===0 && g.status==='PASS' && g.exitCode===0 && !g.signal && !g.error &&
        r.command==='verify-'+id && g.command==='./server.sh '+r.command && r.file===file && r.index===index &&
        r.logPath===g.logPath && raw.length===1 && raw[0][1]===r.logSha256 &&
        Number.isSafeInteger(r.pid) && r.pid>1 && r.pid===g.batchPid && r.pid===gate.batchPid &&
        Number.isSafeInteger(r.durationMs) && r.durationMs>=0 && r.durationMs===g.durationMs;
    });
}

// 기존 계약 자체의 독립 단언과 출력 값을 읽는다. 로컬 검사로 원격 발행이나
// 현장 장치 실행을 증명할 수 없으므로 미실행 표시도 계약의 일부다.
const contractGates=new Map([
  ['OPS-171','v390-onvif-source-view-atomicity'],['OPS-180','v390-vlm-incident-rule-provenance'],
  ['OPS-181','v390-deferred-product-owner-signoff'],
  ['LAB-125','v390-reid-readiness-consistency'],['SAFE-210','v390-reid-readiness-consistency'],
  ['OPS-041','release-metadata'],['SAFE-214','v390-deferred-product-owner-signoff'],
  ['SAFE-021','ui-blocking-dialog-policy'],['OPS-177','v390-reid-readiness-consistency'],
]);
function readContractFacts(def,kind,check,assigned,measured){
  const id=def.id,gate=contractGates.get(id);
  const read=name=>{
    const sources=check.sources.filter(s=>assigned.has(s) && s.file.endsWith('-'+name+'.log'));
    assert(sources.length===1,'missing specific contract: '+name);
    return measured[check.sources.indexOf(sources[0])].split(/\r?\n/);
  };
  const lines=read(gate);
  const requireValues=(list,expected)=>{
    for(const [key,value] of Object.entries(expected)){
      const prefix='- '+key+': ';
      assert.deepEqual(list.filter(line=>line.startsWith(prefix)),[prefix+value],'contract differs: '+key);
    }
  };
  const required=(list,...patterns)=>{
    for(const pattern of patterns)assert(list.some(line=>line.startsWith('[pass] ') && line.includes(pattern)),
      'missing specific assertion: '+pattern);
  };
  if(id==='OPS-180'){
    if(kind==='normal')provenanceChecks(lines);
    if(kind==='error'){
      const phases=lines.filter(l=>l.startsWith('[lifecycle] ')).map(l=>JSON.parse(l.slice(12)).phase);
      assert.deepEqual(phases,['exit','cleanup',...Array(3).fill(['start','health','exit','cleanup']).flat()]);
    }
    if(kind==='boundary'){
      requireValues(lines,{'reload valid/forged/duplicate/nested cases':5,'reload deleted observation/EventRecord quarantine cases':2});
      assert(lines.some(l=>l.startsWith('[lifecycle] ') && JSON.parse(l.slice(12)).shutdownConfirmed===true));
    }
  }else if(id==='OPS-171'){
    if(kind==='normal'){
      verifiedAssertions(gate,lines);
      completedRuns(lines,16,4);
      requireValues(lines,{cases:19,successfulRollbackPartialSave:false,crashRecoveryStages:4,restartConsistency:true,failures:0});
    }
    if(kind==='error')required(lines,'byte-exact-update-second-write-failure','rollback-failure-restart-recovery');
    if(kind==='boundary')required(lines,'crash-recovery-mode-preservation','restart-pair-consistency','transaction-artifacts-cleaned');
  }else if(id==='OPS-041'){
    const prior=/v\d+\.\d+\.\d+/.exec(def.expect.normal)?.[0];
    assert(prior && prior!==def.version,'missing independent prior version');
    if(kind==='normal')requireValues(lines,{'current version':def.version.slice(1),'current tag':def.version,'release target tag':def.version});
    if(kind==='error'){
      required(lines,'current release documents preserve version and publication boundaries');
      requireValues(lines,{'cut-prior published tag':prior,'release target tag':def.version});
    }
    if(kind==='boundary')requireValues(lines,{'published metadata':'external-not-checked',fail:0});
  }else if(id==='SAFE-214' || id==='OPS-181'){
    if(kind==='normal'){
      if(id==='OPS-181')verifiedAssertions(gate,lines);
      required(lines,'exact five decisions preserve truthful capability','decision evidence resolves to current source');
      requireValues(lines,{decisions:5});
    }
    if(kind==='error')required(lines,'reject role-only, field-smoke substitution, owner drift, future scheduling, and Re-ID false claims');
    if(kind==='boundary')requireValues(lines,{externalFieldSmoke:'separate conditional-not-run',
      'implementation/field/release/UI/longrun PASS claimed':false,followupAssignment:'post-v3.9-unassigned / scheduled=false'});
  }else if(id==='SAFE-021'){
    required(lines,'product UI native dialog APIs are forbidden','beforeunload handlers remain non-blocking cleanup only',
      'product modal usage is allowlisted and non-mutating','negative blocking dialog fixtures fail');
    requireValues(lines,{findings:0,fail:0});
  }else{
    if(kind==='normal'){
      required(lines,'complete-preflight: ready');
      requireValues(lines,{'C++ capability matrices':2,'actual HTTP cases':10,'server-owned shared readiness':true});
      if(id!=='OPS-177'){
        required(lines,'no-crypto readiness matrix','crypto-no-onnx readiness matrix');
        completedRuns(lines,10);
      }else required(read('analysis-state'),'NoOpAppearanceExtractor reports disabled runtime state');
      if(id==='OPS-177')required(read('reid-advanced-tracking'),'Re-ID appearance hook default is disabled');
    }
    if(kind==='error')required(lines,'checksum-mismatch: model-checksum-mismatch','file-missing: model-file-missing',
      'provenance-whitespace: model-provenance-missing');
    if(kind==='boundary'){
      requireValues(lines,{'preflight/session execution separated':true,'raw model material exposed':false,failures:0});
      if(id==='OPS-177')requireValues(read('v390-conditional-field-ai-decisions'),{fieldSmokeExecuted:false,providerCallPerformed:false,
        modelBackedExecutionPerformed:false,uiFulltest:'not-run-by-this-command'});
    }
  }
}

const inventoryFacts=new Map([
  ['SAFE-064',['V280-S00/S01','source `2.8.0`, latest published `v2.7.0`','`2.8.0`/`2.9.0`/`3.0.0` 경계 문서화 기준']],
  ['SAFE-071',['V290-S00','source `2.9.0`, latest published `v2.8.0`','v2.9.0 Final 2.x Closure & Compatibility Baseline']],
  ['SAFE-200',null],
]);
function inventoryObservation(def,kind,gate,value,total){
  const parts=inventoryFacts.get(def.id);
  assert.equal(gate.id,parts?'project-inventory':'feature-inventory-coverage','wrong inventory operation');
  assert(gate.batchCompletion,'missing inventory child completion');
  const rows=value.split(/\r?\n/).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));
  const facts=rows.filter(r=>r.inventoryCheck===def.id);
  assert.equal(facts.length,1,'missing inventory observation');
  const [fact]=facts;
  assert.equal(fact.execution,false,'definition promoted to execution');
  if(parts){
    assert.deepEqual(fact.parts,parts,'historical scope differs');
    assert.deepEqual(fact.missing,[true,true,true],'missing removal control');
    assert.equal(fact.current,def.version,'current release differs');
    return {normal:fact.parts,error:fact.missing,boundary:{current:fact.current,execution:fact.execution}}[kind];
  }
  const rejected=rows.filter(r=>r.rejectedCoverage).map(r=>r.rejectedCoverage);
  assert.deepEqual(rejected,['manifest missing feature ID UI-019','manifest contains duplicate feature IDs',
    'UI-001 REVIEW4 verifier evidence compatibility binding drift'],'coverage controls differ');
  assert(Number.isSafeInteger(total) && total>0 && fact.total===total && total===fact.covered && fact.missing===0,
    'incomplete coverage');
  return {normal:fact.covered,error:rejected,boundary:{pid:gate.batchPid,execution:fact.execution}}[kind];
}

// 영역이 나뉜 조건은 먼저 해당 조건의 원문과 좌표를 검사한다.
// 실제 승인 지문 대조는 모든 원본을 확보한 뒤 compareSupplement에서 수행한다.
export function compareLinkedMeasurement(definition,kind,check,target){
  const support=target==='actual-ui' && registryMedia.get(definition.id);
  const links=check.supplements?.filter(x=>x.id===(support||definition.id) && x.area===target && x.kind===kind);
  assert((support || definition.areas.includes(target)) && !Object.hasOwn(check,'sources') && !Object.hasOwn(check,'source') &&
    links?.length===1 && !Object.hasOwn(check,'supervision') &&
    message(check.observed) && hashPattern.test(links[0].observationsSha256) && check.observed===links[0].observed &&
    check.expected===definition.expect[kind], 'missing matching UI observation: '+kind);
  return links[0];
}

// 장시간 기능의 실패·경계는 기능별 원본을 참조한다. 감독 자체의 조건만 해당 실행에서 직접 읽는다.
function durationBaseline(def,area,kind){
  if(!def?.normalByArea?.[area] || !['30min','120min'].includes(area) || !def.areas.includes('stabilization'))return false;
  if(kind==='normal')return true;
  return !screenConditions(def,area).includes(kind) &&
    !['supervised phases and cleanup','iteration order and duration'].includes(durationProducer(def.id));
}

// macOS 정식 빌드의 분석 단위 원본. 전용 Linux 검사와 실제 연속 부하 측정은 별도로 남는다.
export function overlayRounds(lines){
  const samples=lines.filter(l=>l.startsWith('[overlay]'));
  assert.equal(samples.length,4,'missing overlay rounds');
  let reference;
  for(const [index,line] of samples.entries()){
    assert(/^\[overlay\](?: (?:0|[1-9]\d*)){14}$/.test(line),'invalid overlay sample');
    const [round,claims,releases,peak,created,alive,contexts,layouts,...pixels]=line.split(' ').slice(1).map(Number);
    assert(round===index+1 && claims===10*round && releases===claims && peak===2 && created===peak &&
      alive===created && !contexts && !layouts,'overlay usage, ownership or return changed');
    const [ko,en,kw,kh,ew,eh]=pixels;
    assert(pixels.every(n=>Number.isSafeInteger(n) && n>0) && kw<=720 && ew<=720 && kh<=64 && eh<=64 &&
      ko<=(kw+2)*(kh+2) && en<=(ew+2)*(eh+2) && (!reference || isDeepStrictEqual(pixels,reference)),
      'overlay pixels or measurements changed');
    reference=pixels;
  }
  return samples;
}

function acceptanceSmoke(lines){
  const version=lines('release-metadata',/^\.\/server\.sh verify-release-metadata$/);
  const fields=version.filter(line=>/^- (current version|current tag|release target tag|cut-prior published tag|published metadata|fail): /.test(line));
  assert.deepEqual(fields,['- current version: 4.6.0','- current tag: v4.6.0','- release target tag: v4.6.0',
    '- cut-prior published tag: v4.5.0','- published metadata: external-not-checked','- fail: 0'],'wrong candidate release');
  const analysis=lines('analysis-state',/^\.\/server\.sh verify-analysis-state$/);
  assert.deepEqual(analysis.filter(l=>l.startsWith('[jpeg]')),[
    ...[2,3,4,1].flatMap(format=>[1,32,33,34,35].map(width=>'[jpeg] '+format+'-'+width+' PASS')),
    '[jpeg] invalid-2147483647 PASS invalid packed JPEG frame byte count','[jpeg] invalid-0 PASS missing raw frame data'
  ],'missing JPEG plane or rejection');
  assert(analysis.includes('[pass] JPEG decoded pixels match packed RGB BGR GRAY8 and I420 including odd planes'),
    'missing JPEG readback');
  return overlayRounds(analysis);
}

const supervisedOperations=new Set(['SAFE-201','SAFE-212','OPS-168','OPS-179','VMS-ACCEPTANCE']);
function readDurationRejection(duration){
  requireExecutedTap(duration,'independent 120-minute reservation, dispatch and final area readback agree on one offline fixture');
  const failures=duration.filter(line=>line.includes('longrun-contract-only '));
  assert.equal(failures.length,1);
  const stopped=JSON.parse(failures[0].split('longrun-contract-only ')[1]);
  assert(stopped.fixture===true && stopped.first==='fixture-integrated-smoke' && stopped.exit===1 &&
    stopped.phases.some(row=>row[0]==='integrated-smoke' && row[1]==='FAIL') &&
    stopped.phases.some(row=>row[0]==='soak-case-loop' && row[1]==='not-run'));
  assert.deepEqual(stopped.rejected,['reservation','failed','unconfirmed-cleanup','lost-approval','wrong-candidate',
    'changed-bytes','residual','storage-substitution']);
  assert.deepEqual(stopped.phases,[['preflight','PASS'],['build','PASS'],['seed','PASS'],['start-server','PASS'],
    ['integrated-smoke','FAIL'],['soak-case-loop','not-run'],['runtime-idle','not-run'],['cleanup','PASS'],['report','PASS']],
    'changed failure order or unconfirmed cleanup');
  return stopped;
}

// 안정화에서 종료와 실패 보존을 확인한다. 실제 연속 시간은 각 장시간 영수증이 이 원본을 참조해 별도로 확인한다.
function supervisorFacts(id,kind,summary,observations,check,gates,assigned,measured){
  const lines=(name,command)=>{
    const gate=gates.filter(g=>g.id===name);
    const indexes=check.sources.flatMap((s,n)=>assigned.has(s) && s.file.endsWith('-'+name+'.log')?[n]:[]);
    assert(gate.length===1 && command.test(gate[0].command) && indexes.length===1,'missing supervisor contract '+name);
    return measured[indexes[0]].split(/\r?\n/);
  };
  const stopped=readDurationRejection(lines('longrun-rejection-contract',
    /^(?:\S+\/)?node --test --test-reporter=tap --test-name-pattern=independent 120-minute reservation scripts\/internal\/validation_scope\.test\.mjs$/));
  if(kind==='normal'){
    const build=summary.uiBuildBinding?.buildSha256;
    assert(summary.suite==='stabilization' && message(summary.invocationId) && observations.invocationId===summary.invocationId &&
      hashPattern.test(build) && check.supervision?.length===1 && check.supervision[0].observed===build &&
      summary.cleanup?.status==='PASS' && summary.cleanup.childCleanupVerified===true &&
      summary.cleanup.temporaryArtifactsRemoved===true && summary.stages.at(-1).id==='cleanup' &&
      summary.stages.at(-1).exitCode===0,'missing supervised stabilization build or return');
    const stages=summary.stages,group=stages[2];
    assert.deepEqual(stages.map(s=>s.id),['preflight','build','feature-gates','cleanup'],'missing supervised stage');
    assert(stages.every((s,i)=>Number.isSafeInteger(s.durationMs) && s.durationMs>=0 &&
      (i===2?Date.parse(s.endedAt)-Date.parse(s.startedAt)>=s.durationMs:
        Date.parse(s.endedAt)-Date.parse(s.startedAt)===s.durationMs) && (!i || Date.parse(s.startedAt)>=Date.parse(stages[i-1].endedAt)) &&
      (i===2 || s.status==='PASS' && s.exitCode===0)),'invalid measured stage order or outcome');
    assert(summary.releaseVerified===false && group.command===gates.length+' current feature commands' &&
      group.durationMs===gates.reduce((sum,g)=>sum+Number(g.durationMs||0),0) &&
      gates.every(g=>g.status==='not-run' || Number.isSafeInteger(g.durationMs) && g.durationMs>=0),
      'missing actual stabilization gate measurements');
    // 세 항목을 한 프로세스에서 순차 실행한 inventory에는 개별 프로세스 종료나 벽시계가 없다.
    // 이 검사는 집계의 일관성만 확인한다. 개별 성공의 근거는 completedGate에서 원본까지 대조한다.
    let end=Date.parse(group.startedAt);
    assert(stages[1].actualExitCode===0 && !stages[1].signal && !stages[1].error &&
      new Set(gates.map(g=>g.id)).size===gates.length,'wrong supervised build or duplicate gate');
    for(const gate of gates){
      if(gate.status==='not-run'){
        assert(gate.exitCode===null && !gate.logPath && message(gate.reason),'invalid skipped gate');
        continue;
      }
      const batched=gate.runner==='scripts/internal/inventory_gate_batch.mjs' &&
        inventoryBatch.some(([id])=>gate.id===id);
      assert(gate.status==='PASS'?gate.exitCode===0 && !gate.signal && !gate.error &&
        (batched?gate.actualExitCode===null:gate.actualExitCode===0):
        gate.status==='FAIL' && Number.isInteger(gate.exitCode) && gate.exitCode!==0 &&
        (gate.actualExitCode===gate.exitCode || gate.signal || gate.error || gate.interruption),
        'wrong supervised gate exit');
      if(batched){
        if(gate.batchCompletion)assert(gate.batchCompletion.pid===gate.batchPid && gate.batchExitCode===0 &&
          gate.batchCompletion.durationMs===gate.durationMs,'wrong completed batch');
        end+=gate.durationMs;
      }else{
        assert(Date.parse(gate.startedAt)>=end && Date.parse(gate.endedAt)-Date.parse(gate.startedAt)===gate.durationMs,
          'inconsistent supervised gate time');
        end=Date.parse(gate.endedAt);
      }
    }
    assert(end<=Date.parse(group.endedAt),'gate outside supervised stage');
    const failures=gates.filter(g=>g.status==='FAIL');
    if(failures.length){
      assert(summary.result==='FAIL' && group.status==='FAIL' && group.exitCode!==0 &&
        summary.firstFailure?.testcaseId===failures[0].id && summary.firstFailure.stage==='feature-gates' &&
        failures.every(g=>summary.failures.some(f=>f.testcaseId===g.id && f.exitCode===g.exitCode)),
        'lost first or subsequent stabilization failure');
    }else assert(summary.result==='PASS' && group.status==='PASS' && group.exitCode===0 &&
      summary.firstFailure===null && summary.failures?.length===0 && gates.every(g=>g.status==='PASS' && g.exitCode===0),
      'unconfirmed stabilization completion');
    const result=[build,summary.invocationId,summary.cleanup,stages.map(s=>[s.id,s.exitCode,s.durationMs])];
    if(id==='VMS-ACCEPTANCE')result.push(acceptanceSmoke(lines));
    return result;
  }
  if(id==='OPS-179' || id==='VMS-ACCEPTANCE'){
    const reported=lines('v450-registration',/^node scripts\/internal\/verify_v390_test_acceptance_bundle_contract\.mjs --v450-plan-only$/);
    const children=reported.filter(line=>line.startsWith('[registration] {')).map(line=>JSON.parse(line.slice(15)));
    assert.deepEqual(children.map(row=>[row.name,row.status]),[['registration',0],['plan',0],['fail',1],['quality',0]],
      'missing continuation or unexpected child exit');
    assert(children.every(c=>c.status===c.expected && c.signal===null && c.error===null) &&
      reported.includes('[pass] current release dry-run, multiple child failures and dependency-aware continuation; no product/longrun/model execution'),
      'missing collection or failure propagation checks');
    if(kind==='boundary')return [children[1],stopped.rejected];
  }
  return kind==='error'?[stopped.first,stopped.exit,stopped.phases]:[stopped.fixture,stopped.rejected];
}

// HTTP 역할과 본문, 동일 저장소 읽기 전후를 인증 서버 단언과 별도로 판독한다.
export function protectedReadback(id,kind,rows){
  const bridge=id==='SAFE-039';
  const route=bridge?'/ops/api/source-registry/field-bridge-condition-gates':'/ops/api/events/reviews';
  const calls=rows.filter(r=>r.route===route),[call]=calls;
  assert(calls.length===1 && call.method==='GET' && hashPattern.test(call.sha256),'missing protected response');
  if(kind==='error'){
    assert(call.status===403 && call.role==='viewer' && rows.some(r=>r.viewerDenied===route &&
      r.error==='operator role and ops:read scope required' && isDeepStrictEqual(r.fields,['error'])),'viewer denial missing');
    return call.sha256;
  }
  const body=call.observed,value=bridge?body.boundaries:body.replayTimeline;
  assert(call.status===200 && call.role==='admin' && value.opsOnly && value.viewerClientExposureAdded===false);
  const fields='eventPostPayloadChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged';
  assert(fields.split(' ').every(k=>value[k]===false),'transport contract changed');
  if(bridge){
    const policy=body.redactionPolicy;
    assert(value.readOnly && value.conditionalFieldSmokeOnly && policy.redacted &&
      ['sourceRegistryWritePerformed','publishedViewWritePerformed','sourceOnlyPassAccepted','fieldSmokeExecuted',
       'localVerifierPassSubstitutesFieldSmoke','endpointProbePerformed','credentialProbePerformed','externalWhepTurnContacted']
      .every(k=>value[k]===false) && ['endpointUrlIncluded','credentialMaterialIncluded','rawLocatorIncluded',
       'rawTurnCredentialsIncluded','rawJsonIncluded','clientViewerMaterialIncluded'].every(k=>policy[k]===false),
      'unprotected field bridge');
  }else{
    assert(value.schema==='media-server.ops.v310-replay-timeline-ui.v1' && value.frameRefPtsMappingRequired &&
      value.encodedClipTimelineRequired && value.sourceUrlExposed===false && value.rawJsonExposed===false &&
      value.debugMaterialExposed===false && !/"(?:rawJson|debugCounters|providerMaterial|providerCall|sourceUrl)"\s*:/.test(JSON.stringify(value)),
      'timeline disclosure');
  }
  if(kind==='normal')return value;
  const [a,b]=rows.filter(r=>r.effects);
  assert(rows.length===3 && a===rows[0] && b===rows[2] && BigInt(a.monotonicNs)<BigInt(b.monotonicNs));
  for(const name of ['sources.json','views.json'])assert(hashPattern.test(a.effects.files[name]) &&
    a.effects.files[name]===b.effects.files[name],'registry changed during read');
  return [a.effects.files,b.effects.files];
}

export function verifyMaintenanceWindow(rows){
  const [before,view,after]=rows;
  assert.deepEqual(rows.map(r=>r.roleWindow),['before','response','after']);
  const sample=view.sample;
  assert(sample.route==='/client/api/views/1/dashboard' && sample.role==='viewer' &&
    sample.status===200 && sample.data.selected.events.maintenanceDigest.viewerSafe && !sample.exposed);
  for(const field of ['exportCount','publishCount','auditCount']){
    const n=before.sample[field];
    assert(Number.isSafeInteger(n) && n>=0 && n<=before.sample.auditCount && n===after.sample[field],
      'missing or changed maintenance count '+field);
  }
  assert(before.sample.publishCount<=before.sample.exportCount && hashPattern.test(before.sample.auditSha256) &&
    before.sample.auditSha256===after.sample.auditSha256,'different export history');
  for(const name of ['storage','post']){
    assert(Number.isSafeInteger(before.sample[name]?.enqueuedCount) && before.sample[name].enqueuedCount>=0);
    assert.deepEqual(before.sample[name],after.sample[name],'event publication changed');
  }
}

export function verifyEventPrivacy(id,records){
  const pins=new Set();
  for(const [i,row] of records.entries()){
    assert.equal(row.event,'queued-'+i);
    if(id==='EVT-027'){
      assert.deepEqual(row.referencePrivacy,{rawMediaEmbedded:false,sourceUrlExposed:false,credentialMaterialExposed:false});
      assert(hashPattern.test(row.referenceSha256) && !pins.has(row.referenceSha256),'missing or mixed event references');
      pins.add(row.referenceSha256);
    }else{
      const {privacyScan:scan,manifestDigests}=row.evidence;
      assert(scan?.event===row.event && Number.isSafeInteger(scan.fields) && scan.fields>0 &&
        scan.rawFields===0 && isDeepStrictEqual(scan.files,manifestDigests) &&
        ['manifest.json','frame-bundle-manifest.json','evidence-manifest.json','encoded/encoded-manifest.json']
          .every(name=>hashPattern.test(scan.files[name])),'missing original manifest field scan');
      const [manifest,encoded]=row.evidence.privacy;
      assert(manifest.rawPromptStored===false && manifest.rawResponseStored===false &&
        manifest.providerRequestBodyStored===false && encoded.rawPromptStored===false &&
        encoded.rawProviderResponseStored===false && encoded.providerCredentialStored===false &&
        !/"(?:rawPrompt|rawResponse|providerRequestBody)"\s*:/i.test(JSON.stringify(row)),'raw prompt retention');
    }
  }
}

// 사전 진단과 공식 판독 모두 같은 게이트의 전송 자료와 실제 반환을 요구한다.
export function verifyAssetTransports(product){
  for(const channel of ['SAFE-002','SAFE-003','SAFE-004'])checkMediaCondition(channel,'boundary',product);
  const children=['verify-ws-metadata','verify-webrtc-va-metadata'].map(command=>product.find(c=>c.command===command));
  assert(children[0].pid===children[1].pid && children[0].httpBase===children[1].httpBase &&
    children.every(c=>c.inputSha256===digest('sample_h264.mp4')),'different metadata server or input');
  for(const child of children)loadOperator('../../test/vms/events_browser.mjs')
    .verifyHandoff(child.handoff,child.command,child.pid,child.httpBase,child.inputSha256);
  verifyMetadataWindow(children[1].observed,deploymentAssets(file=>bytes(projectRoot,file))[0].assets[0]);
}

export function verifyMetadataWindow(rtc,asset){
  const window=rtc.isolation?.assetWindow;
  assert(window && window.url===asset.url && window.sha256===asset.sha256,'different received entry');
  const {first,received,last}=window;
  const {assetProgress}=loadOperator('./managed_api_observations.mjs');
  assetProgress(first,received);
  assert(assetProgress(received,last) && first.frameId>=rtc.metadataFrameFirst && received.frameId>=first.frameId &&
    last.frameId>received.frameId && last.frameId<=rtc.metadataFrameLast &&
    first.sequence>=rtc.metadataSequenceFirst && received.sequence>=first.sequence &&
    last.sequence>received.sequence && last.sequence<=rtc.metadataSequenceLast,'missing asset interval progression');
  for(const point of [first,received,last])assert.deepEqual(point.shape,rtc.metadataShape,'changed channel after assets');
}

// 설치 준비 선택과 실제 활성화는 서로 다른 단계다. 전역 개수와 각 후보의 판정을 함께 대조한다.
export function verifyInstallReasons(kind,text){
  const records=text.split(/\r?\n/).filter(l=>l.startsWith('{"dryRun":')).map(l=>JSON.parse(l));
  assert(['normal','error','boundary'].includes(kind));
  const effects=['installPerformed','connectionPerformed','profileStored','cloudProviderApiCalled',
    'credentialsStored','sidecarStored','modelArtifactDownloaded'];
  for(const row of records){
    assert.deepEqual(row.privateFields,[false,false,false]);
    for(const key of [...effects,'runtimeVlmCallPerformed','modelArtifactBundled'])assert.equal(row.invariants[key],false);
    assert(row.single===true && row.automatic===false && Array.isArray(row.options));
    const ids=row.options.map(o=>o.id);
    assert.equal(new Set(ids).size,ids.length);
    assert.deepEqual(row.disabled,row.options.map(o=>o.disabledReasons));
    assert.deepEqual(row.setup,row.options.map(o=>o.requiresRuntimeSetup));
    const selected=row.options.filter(o=>o.selectable).map(o=>o.id);
    assert.deepEqual(row.selectableIds,selected);
    assert.equal(row.selectable,selected.length);
    assert.equal(row.status,selected.length?'ready-for-user-selection':'no-selectable-option');
    if(selected.length)assert.equal(row.blocked,'');
    for(const o of row.options){
      assert(o.id && o.model && Array.isArray(o.disabledReasons) && o.selectable===(o.disabledReasons.length===0));
      assert.equal(o.execution.dryRunOnly,true);
      for(const key of [...effects,'runtimeCallPerformed'])assert.equal(o.execution[key],false);
    }
  }
  const check=(id,privacy,consent,blocked,options)=>{
    const matches=records.filter(row=>row.dryRun===id);
    assert.equal(matches.length,1,'missing or repeated install choice '+id);
    const [row]=matches;
    assert.deepEqual([row.privacy,row.cloudOptIn,row.blocked],[privacy,consent,blocked]);
    assert.equal(row.options.length,options.length);
    for(const expected of options){
      const o=row.options.find(item=>item.id===expected[0]);
      assert(o,'missing install candidate');
      assert.deepEqual([o.id,o.model,o.selectable,o.requiresRuntimeSetup,o.disabledReasons],expected);
    }
    return row;
  };
  const no='not-acknowledged',refusal='cloud-explicit-opt-in-required';
  if(kind!=='boundary'){
    check('unsupported-local-only','local-only',no,'recommendation-engine-returned-no-supported-option',[]);
    const missing=check('standard-missing-runtime-tools','local-only',no,'',[
      ['primary-qwen3-vl-8b-instruct','Qwen/Qwen3-VL-8B-Instruct',true,true,[]],
      ['alternative-qwen3-vl-4b-instruct','Qwen/Qwen3-VL-4B-Instruct',true,true,[]]]);
    assert(Array.isArray(missing.warnings) && missing.warnings.includes('local-runtime-missing') &&
      missing.warnings.includes('local-runtime-setup-required-before-activation'),'missing runtime setup warnings');
  }
  const cloud=['primary-gemini-2.5-flash','gemini-2.5-flash'];
  check('unsupported-cloud-allowed-without-opt-in','cloud-allowed',no,refusal,[[...cloud,false,false,[refusal]]]);
  if(kind!=='error')check('unsupported-cloud-allowed-with-opt-in','cloud-allowed','acknowledged','',[[...cloud,true,false,[]]]);
}

// 원래 등록의 자식 계약과 같은 모델의 관리자 조회, 거부, 자산 전후 재조회를 결속한다.
// 승인된 공유 명령은 같은 실행의 선행 로그를 읽고 별도 자식은 실제 표준 출력을 읽는다.
const nestedProjections=new Set([
  'SRC-041','SRC-042','SRC-044','SRC-045','SRC-046','SRC-049','SRC-050','SRC-051','SRC-052','SRC-053','SRC-054',
  'SRC-055','SRC-056','SRC-057','SRC-058','SRC-059','SRC-060','SRC-061','SRC-062','SRC-063','SRC-064',
  'RULE-105','RULE-106','RULE-107','RULE-108','EVT-073','EVT-074','EVT-077','EVT-079','EVT-080','EVT-081','EVT-083','EVT-086',
  'CLIENT-030','CLIENT-033','CLIENT-035','CLIENT-036','CLIENT-038','CLIENT-039','OPS-120','OPS-135','OPS-170','OPS-174'
]);
function registryProjection(def,kind,product,window,gates,files,read){
  const command=def.expect.normal.match(/^`(verify-v\d+-[a-z0-9-]+)`/)?.[1];
  assert(command,'missing registered nested command');
  const api=r=>r?.role==='admin' && r.status===200 && r.method==='GET' && hashPattern.test(r.sha256) &&
    r.observed?.ok===true && r.observed.schema && r.route?.startsWith('/ops/api/');
  if(kind==='normal'){
    const [child,model]=product;
    assert(product.length===2 && child.command===command && api(model),'missing nested command or projection');
    let output;
    if(child.shared){
      const gate=gates.find(g=>g.id===command.slice(7));
      assert(gate && completedGate(gate,gates,files) && gate.command==='./server.sh '+command);
      const logs=[...files.keys()].filter(f=>path.basename(f)===path.basename(gate.logPath));
      assert.equal(logs.length,1);
      const raw=read(logs[0]);
      assert.deepEqual(child,{command,shared:{logPath:gate.logPath,sha256:digest(raw),exit:0}});
      assert.equal(files.get(logs[0]),child.shared.sha256);
      output=raw.toString('utf8');
    }else{
      assert(child.exit===0 && child.signal===null && message(child.stdout),'failed nested command');
      output=child.stdout;
    }
    const lines=output.trim().split(/\r?\n/);
    verifiedAssertions(command.slice(7),lines);
    assert(lines.includes('- schema: '+model.observed.schema) && lines.includes('- route: '+model.route),'different projection contract');
    window.projection=model;
  }else{
    const {route,observed}=window.projection;
    if(kind==='error'){
      const [denied,record]=product;
      assert(product.length===2 && denied.route===route && denied.method==='GET' && denied.role==='viewer' &&
        denied.status===403 && hashPattern.test(denied.sha256) && record.viewerDenied===route &&
        isDeepStrictEqual(record.fields,['error']),'wrong projection denial');
    }else{
      validateAssetEffects(product);
      const [last,comparison]=product.slice(-2);
      assert(api(last) && last.route===route && comparison.comparedProjection===route &&
        hashPattern.test(comparison.previous) && comparison.previous===comparison.next,'wrong projection readback');
      assert.deepEqual(last.observed,observed,'changed projection after assets');
    }
  }
}

// 부속 보고서의 후보와 실제 사건 두 건을 다시 대조한다. 빈 검색 결과와 응답 누락은 다르다.
function summarySelection(kind,rows,state){
  const route='/ops/api/events/reviews';
  const reviews=rows.filter(r=>r.method==='GET' && r.route===route && r.role==='development-off' && r.status===200);
  const count={normal:2,error:1,boundary:3}[kind];
  assert.equal(reviews.length,count,'missing summary search result');
  const ids=reviews.map(r=>{
    const review=r.observed.memorySearch.vlmSummaryCandidateReview,report=review.sourceCandidateReport;
    assert(hashPattern.test(r.sha256) && review.opsOnly===true && report.fileExists===true &&
      report.schema==='media-server.vlm-summary-search-candidates.v1' && report.skippedCorruptLines===0 &&
      report.candidates.length===report.matchedCandidates);
    for(const contract of [review.contract,report.contract])for(const name of [
      'runtimeVlmCallPerformed','cloudProviderApiCalled','autoRuleApplied','viewerClientExposureAdded',
      'eventRecordSchemaChanged','eventPostPayloadChanged','rtspOrWebrtcMediaPathChanged',
      'webrtcDataChannelSchemaChanged','sseMetadataSchemaChanged','wsMetadataSchemaChanged'
    ])assert.equal(contract[name],false,'unexpected summary search side effect');
    return report.candidates.map(c=>c.eventId);
  });
  if(kind==='normal'){
    assert(/^compaction-\d{9}-1$/.test(ids[0][0]));
    assert.deepEqual(ids,[[ids[0][0]],[ids[0][0].slice(0,-1)+'2']]);
    state.summary=reviews;
  }else if(kind==='error'){
    assert.deepEqual(ids,[[]]);
    assert(rows.some(r=>r.viewerDenied===route) && rows.some(r=>r.route===route && r.role==='viewer' && r.status===403));
    state.empty=reviews[0];
  }else{
    assert.deepEqual(reviews,[...state.summary,state.empty]);
    const draft=rows.at(-1);
    assert(draft.route==='/ops/api/vlm/rule-suggestion-drafts' && draft.status===200 &&
      draft.observed.workflowContract.autoRuleApplied===false && draft.observed.workflowContract.ruleRegistryWritePerformed===false);
  }
}

export function compareChecks(readBytes, runFiles, observations, supervision, definition) {
  const duration=['30min','120min'].includes(supervision?.area);
  const delegated=definition && (duration || supervision?.area==='stabilization')?
    screenConditions(definition,supervision.area):[];
  const registered=definition && supervision;
  const summary=registered?readRunnerSummary(supervision.raw):null;
  const coordinates=new Set();
  let finalReturn;
  const assertions=[];
  const apiWindows={};
  const producers=registered && !duration?stabilizationProducers(definition):null;
  if(registered){
    assert(observations.featureId===definition.id && definition.areas.includes(supervision.area) &&
      (observations.area===undefined || observations.area===supervision.area),'foreign feature or area');
    if(supervision.area==='stabilization' && hasOperatorMeasurement(definition.id)){
      const expected=operatorMeasurements(definition,{files:runFiles,read:readBytes});
      for(const kind of ['normal','error','boundary']){
        if(expected[kind].length)assert.deepEqual(observations.checks[kind].sources,expected[kind],
          'wrong operator source: '+definition.id+' '+kind);
        if(definition.id==='LAB-072'){
          const links=observations.checks[kind].supplements;
          assert(links?.length===1 && links[0].id==='UI-048' && links[0].kind===kind &&
            links[0].area==='actual-ui' && hashPattern.test(links[0].observationsSha256) && message(links[0].observed),
            'missing dashboard re-entry observation');
        }
        if(!operatorScreens.has(definition.id) &&
          !(kind==='normal' && definition.uiCases?.length && (operationGroups.has(definition.id) || assertionOwners.has(definition.id))))continue;
        const links=observations.checks[kind].supplements?.filter(l=>l.id===definition.id && l.area==='actual-ui' && l.kind===kind);
        assert(links?.length===1 && hashPattern.test(links[0].observationsSha256) && message(links[0].observed) &&
          message(links[0].reason),'missing operator screen observation: '+kind);
      }
    }
    if(supervision.area==='stabilization' && gateWindows.has(definition.id) && definition.uiCases){
      const files=[...runFiles.keys()].filter(file=>/^feature-gates-\d+-ops-source-registry-api\.log$/.test(path.basename(file)));
      assert.equal(files.length,1,'missing role gate');
      assert.deepEqual(observations.roleSources,
        (supervision.roles??roleCoordinates(files[0],runFiles.get(files[0]),readBytes(files[0]),[definition])).get(definition.id),
        'role measurements not connected to this feature');
    }
  }
  if(supervision?.area==='stabilization' && definition?.stabilizationCommands){
    const stage=summary.stages.find(s=>s.id==='feature-gates');
    for(const name of definition.stabilizationCommands){
      const command=insideGate.get(name)??name;
      const vlm=command==='verify-v230-vlm-opt-in-operational-evidence';
      const gates=stage.checks.filter(c=>c.command==='./server.sh '+command+
        (command==='verify-whep-local-signaling'?' --run':vlm?' --json-report '+path.join(path.dirname(c.logPath),'vlm-operational.json'):''));
      const gate=gates[0];
      assert(gates.length===1 && gate.id===command.slice(7) && completedGate(gate,stage.checks,runFiles),
        'required command not completed: '+name);
      const files=[...runFiles.keys()].filter(file=>path.basename(gate.logPath)===path.basename(file));
      if(vlm && files.length===1){
        const file=path.join(path.dirname(files[0]),'vlm-operational.json');
        const raw=readBytes(file);
        assert.equal(digest(raw),runFiles.get(file),'VLM evidence digest differs');
        const bytes=readBytes(files[0]);
        assert.equal(digest(bytes),runFiles.get(files[0]),'VLM log digest differs');
        checkVlmBundle(JSON.parse(raw),summary.sourceProvenance,bytes.toString('utf8'));
        if(command!==name)files[0]=file;
        else assert(observations.checks.normal.sources?.some(s=>s.file===files[0] && s.lines?.[0]===1 &&
          readMeasurement(readBytes,s).trim()===bytes.toString('utf8').trim()),'partial VLM contract');
      }else if(command!==name && files.length===1){
        const raw=readBytes(files[0]);
        assert.equal(digest(raw),runFiles.get(files[0]));
        const samples=raw.toString().split(/\r?\n/).filter(line=>line.startsWith('{"command":"'+name+'"')).map(line=>JSON.parse(line));
        assert(samples.length===1 && samples[0].exit===0 && !samples[0].signal &&
          message(samples[0].stdout),'unbound child command: '+name);
        const runner='scripts/internal/'+name.replaceAll('-','_')+'.mjs';
        assert(definition.runners.includes(runner),'unregistered child command: '+name);
        const child=raw.toString().split(/\r?\n/).findIndex(line=>line.startsWith('{"command":"'+name+'"'))+1;
        assert(observations.checks.normal.sources?.some(row=>row.file===files[0] &&
          row.lines?.[0]===child && row.lines[1]===child),'missing child command coordinate: '+name);
        verifyContractOutput(name,contractAssertions(name,runner),samples[0].stdout.trim().split(/\r?\n/));
      }
      assert(files.length===1 && Object.values(observations.checks).some(check=>
        check.sources?.some(source=>source.file===files[0])), 'required command has no measurement: '+name);
    }
  }
  for (const kind of ['normal', 'error', 'boundary']) {
    const check = observations.checks[kind];
    if(registered && definition.expect?.[kind] && observations.area){
      assert.equal(check.expected,expectationsForArea(definition,supervision.area)[kind],'wrong expected condition');
    }
    // 연속 부하 로그에는 화면이 없다. 화면 조건은 동일 역할의 적격 UI에서만 가져온다.
    if(registered && !duration && registryMedia.has(definition.id) && kind!=='normal' &&
       (kind==='error' || definition.id!=='MEDIA-004')){
      compareLinkedMeasurement(definition,kind,check,'actual-ui');
      continue;
    }
    if(delegated.includes(kind) || (duration && kind!=='normal' && durationBaseline(definition,supervision.area,kind))){
      const target=delegated.includes(kind)?'actual-ui':'stabilization';
      compareLinkedMeasurement(definition,kind,check,target);
      continue;
    }
    assert(Array.isArray(check.sources) && check.sources.length, 'missing sources: ' + kind);
    const assigned=new Set();
    if(registered){
      coordinates.add(JSON.stringify(check.sources.map(s=>[s.file,s.path,s.lines]).sort()));
      if(supervision.area==='stabilization'){
        const gates=summary.stages.find(s=>s.id==='feature-gates').checks;
        for(const s of check.sources)if(gates.some(g=>producers.has(g.id) && completedGate(g,gates,runFiles) &&
          (path.basename(g.logPath)===path.basename(s.file) ||
            (g.id==='v230-vlm-opt-in-operational-evidence' && path.basename(s.file)==='vlm-operational.json'))))assigned.add(s);
        assert(assigned.size,'missing assigned completed gate source: '+kind);
      }
    }
    const measured = check.sources.map(source => {
      // 송수신 결속에 필요한 봉인 파일은 남기되 요청 집계·보관 봉투를 제품 관측 대신 인용하지 않는다.
      assert(source.file!=='managed-post-originals.json' && source.file!=='managed-metadata-originals.json' &&
        !/^media_server_evtpost-[^/]+\/(?:case\.txt|summary\.json)$/.test(source.file),
        'delivery binding is not a direct measurement');
      assert(runFiles.has(source.file) && runFiles.get(source.file) === source.sha256,
        'unbound measurement: ' + kind);
      return readMeasurement(readBytes, source);
    });
    assert.equal(check.observed, JSON.stringify(measured), 'measurement differs: ' + kind);
    const product=registered && supervision.area==='stabilization'?gateRecords(check.sources,measured,assigned):null;
    if(product){
      if(['LAB-038','LAB-051','EVT-034','SAFE-025'].includes(definition.id))verifyVlmWrites(definition.id,kind,product);
      if(definition.id==='SAFE-024'){
        const [local,invalid,blocked]=product.filter(r=>r.role==='development-off' && r.route==='/ops/api/vlm/install-connection/dry-run');
        assert(local.status===200 && invalid.status===400 && blocked.status===200 &&
          local.observed.privacyTransferGuard.externalTransfer===false &&
          blocked.observed.privacyTransferGuard.externalTransfer===true &&
          blocked.observed.privacyTransferGuard.gate.status==='blocked' &&
          blocked.observed.privacyTransferGuard.gate.providerCallAllowed===false,'wrong privacy boundary');
      }
      if(kind==='normal')checkRegistryStage(definition.id,check.sources,measured,assigned);
      if(kind==='normal' && definition.id==='SRC-065'){
        const records=check.sources.flatMap((s,i)=>assigned.has(s) && s.file.endsWith('-ops-source-registry-api.log')?
          measured[i].split(/\r?\n/).filter(s=>s.startsWith('{')).map(s=>JSON.parse(s)):[]);
        const calls=records.filter(r=>r.route===providerRoute);
        assert.deepEqual(calls.map(r=>[r.method,r.role,r.status]),
          [['GET','admin',200],['GET','viewer',403],['GET','admin',200]],'wrong provider exchange');
        const [first,,last]=calls,comparison=records.at(-1);
        assert([first.sha256,last.sha256,comparison?.previous].every(h=>hashPattern.test(h)) &&
          comparison.comparedProjection===providerRoute && comparison.previous===comparison.next &&
          isDeepStrictEqual(first.observed,last.observed),'provider not restored');
        for(const r of [first,last])verifyProviderStatus(r.observed);
      }
      if(kind==='normal' && intakeScreens.has(definition.id)){
        const reviews=product.filter(r=>r.role==='admin' && r.method==='GET' &&
          r.route==='/ops/api/events/reviews' && r.status===200 && hashPattern.test(r.sha256));
        assert.equal(reviews.length,1,'missing intake review response');
        const draft=definition.id==='RULE-104';
        const model=reviews[0].observed?.[draft?'approvalGatedRuleDraftReadiness':'evidenceIntakeFieldReadiness'];
        assert.equal(model?.schema,draft?'media-server.ops.approval-gated-rule-draft-readiness.v1':
          'media-server.ops.evidence-intake-field-readiness.v1','wrong intake review model');
        assert.deepEqual(model.readinessCounts,draft?{readyForApproval:0,blocked:3,notRun:0}:
          {passed:0,failed:0,blocked:3,notRun:6},'wrong isolated readiness counts');
        assert.deepEqual(model.items.map(item=>[item.eventId,item.sourceId]).sort(),
          ['1','900000','999999'].map(id=>['source-proof-'+id,id]),'different intake source');
        for(const item of model.items){
          if(draft)assert(item.validationSummary?.status==='blocked' && item.validationSummary.issues?.length,
            'draft validation not blocked');
          else{
            const health=item.preconditions.filter(p=>p.type==='source-health-recheck');
            assert(health.length===1 && health[0].status==='not-run' && health[0].operatorFollowUpRequired===true &&
              item.releaseSafeEvidenceIntake?.credentialMaterialExposed===false &&
              item.releaseSafeEvidenceIntake.rawEvidenceIncluded===false,'wrong intake health or disclosure');
          }
        }
      }
      if(registryMedia.has(definition.id)){
        const owner=registryMedia.get(definition.id);
        if(kind==='normal'){
          checkRegistryStage(owner,check.sources,measured,assigned,definition.id);
          if(registryRules.has(definition.id)){
            const values=['normal','error','boundary'].map(key=>{
              const links=observations.checks[key].supplements?.filter(r=>r.area==='actual-ui' && r.id===owner && r.kind===key);
              assert(links?.length===1,'missing allowed rule action: '+key);
              const items=JSON.parse(links[0].observed);
              assert(items.length===1 && items[0].id===owner,'wrong allowed rule action: '+key);
              return items[0].observed;
            });
            const [allowed,rejected,boundary]=values,proof=boundary.ruleRemoval;
            assert(isDeepStrictEqual(allowed.allowed,['882202']) && allowed.applied?.ruleId==='882202' &&
              allowed.applied.tap===proof?.before?.tap && proof?.rule==='882202' && proof.restored &&
              rejected.refused==='882203' && rejected.status===400 &&
              isDeepStrictEqual(boundary.retained.allowedRuleIds,allowed.allowed) &&
              ['removed','icePost','iceGet','denied','deleted','absent'].every((k,i)=>
                proof[k]?.status===[200,200,200,400,200,404][i] && hashPattern.test(proof[k].sha256)),
            'wrong removal or retained connection');
          }
          const links=check.supplements?.filter(s=>s.id===owner && s.kind==='normal' && s.area==='actual-ui');
          assert(links?.length===1 && hashPattern.test(links[0].observationsSha256) &&
            message(links[0].observed) && message(links[0].reason),'missing owned source action');
        }else checkAssetReturn(product,false);
      }
      const gates=summary.stages.find(s=>s.id==='feature-gates').checks;
      if(kind==='normal')verifyScreenBaseline(definition.id,check,measured,assigned,product,gates);
      const auth=authOperations.get(definition.id);
      if(accountScreens.has(definition.id)){
        assert([...assigned].some(s=>s.file.endsWith('-'+auth.gate+'.log')),
          'missing account operation: '+definition.id);
      }
      const facts=[];
      if(tapLifecycle.has(definition.id) || assertionOwners.has(definition.id) || operationGroups.has(definition.id)){
        // 소비 시에도 같은 실행의 유일한 명령, 최초 종료와 승인된 원본 좌표를 요구한다.
        for(const source of check.sources){
          const matches=gates.filter(g=>path.basename(g.logPath)===path.basename(source.file));
          const [gate]=matches;
          assert(assigned.has(source) && matches.length===1 && gates.filter(g=>g.id===gate.id).length===1 &&
            gate.command===(gate.id===storageGate?'python3 -B scripts/internal/duration_observations.py --acceptance-contracts':
              verificationGateCommand(gate.id,gate.logPath)),'wrong or incomplete operation gate');
        }
        if(!tapLifecycle.has(definition.id))facts.push(...check.sources.map(s=>[s.file,s.lines]));
      }
      if(supervisedOperations.has(definition.id))
        facts.push(...supervisorFacts(definition.id,kind,summary,observations,check,gates,assigned,measured));
      if(roleAnchor(definition,kind)){
        const actual=roleResponse(observations.roleSources,readBytes,definition,kind);
        assert([...assigned].some(s=>isDeepStrictEqual(s,actual)),'unrelated role observation: '+kind);
        facts.push(actual);
        if(kind==='normal'){
          const supporting=ruleSupport(definition.id,runFiles,readBytes);
          if(intakeScreens.has(definition.id))assert.deepEqual(check.sources,[actual,...supporting],'wrong intake contract coordinates');
          for(const extra of supporting){
            assert([...assigned].some(s=>isDeepStrictEqual(s,extra)),'missing rule gate coordinate');
            const gate=gates.find(g=>path.basename(g.logPath)===path.basename(extra.file));
            assert(gate.command===verificationGateCommand(gate.id),'wrong rule gate command');
          }
        }
        if(kind==='normal' && definition.id==='RULE-018'){
          // 별도 사용자 동작은 기본 템플릿의 중복 거부·재조회와 같은 #55 원본을 참조한다.
          const sources=check.sources.filter(s=>assigned.has(s) && s.file.endsWith('-v390-review4-lab-core-api.log'));
          assert.equal(sources.length,1,'missing basic template creation');
          const rows=gateRecords(check.sources,measured,new Set(sources));
          compareLabDocument('LAB-007',kind,rows,sources);
          facts.push(...rows);
        }
        if(kind==='normal' && incidentViews.get(definition.id)==='unifiedResolutionWorkspace'){
          const link=resolutionSource(actual,readBytes);
          assert([...assigned].some(s=>isDeepStrictEqual(s,link)),'missing resolution write coordinates');
          verifyResolutionCalls(product);
          facts.push(link);
        }
      }
      let authMeasured=false,whepMeasured=false;
      for(const source of assigned){
        const matched=gates.filter(g=>path.basename(g.logPath)===path.basename(source.file));
        if(!matched.length && path.basename(source.file)==='vlm-operational.json')continue;
        assert.equal(matched.length,1,'ambiguous gate log');
        const [gate]=matched;
        if(inventoryFacts.has(definition.id)){
          assert.equal(check.sources.length,1,'ambiguous inventory sample');
          facts.push(inventoryObservation(definition,kind,gate,measured[0],supervision.inventoryTotal));
        }
        if(['auth-users','auth-routes','auth-bootstrap'].includes(gate.id)){
          facts.push(authObservation(definition.id,kind,gate,source,readBytes));
          authMeasured=true;
        }
        if(gate.id==='ops-source-registry-api' || gate.id==='v390-review4-lab-core-api' ||
            contractGates.has(definition.id) || gate.id==='v390-event-post-application-boundary'){
          assert(gate.command===['./server.sh','verify-'+gate.id].join(' ') &&
            path.basename(source.file).endsWith('-'+gate.id+'.log'),'mismatched API invocation');
        }
        if(gate.id==='whep-local-signaling'){
          checkSignaling(kind,gate,measured[check.sources.indexOf(source)]);
          whepMeasured=true;
        }
      }
      if(definition.id==='MEDIA-003')assert(whepMeasured,'missing owned WHEP signaling');
      if(auth && !authMeasured)checkScopeResponse(auth.op,kind,product);
      if([...assigned].some(s=>/-(ops-source-registry-api|v390-review4-lab-core-api)\.log$/.test(s.file)))
        assert(product.length,'missing response or state observation: '+kind);
      let used=facts.length?facts:product;
      const id=definition.id;
      if(nestedProjections.has(id))registryProjection(definition,kind,product,apiWindows,gates,runFiles,readBytes);
      if(id==='LAB-043')summarySelection(kind,product,apiWindows);
      if(id==='EVT-060'||id==='SAFE-083'){
        assert(assigned.size===1 && check.sources.length===1 && check.sources[0].file.endsWith('-'+storageGate+'.log'));
        const lines=measured[0].split(/\r?\n/);
        if(kind==='normal'){
          verifyEventStorage(lines);
          apiWindows.storage=lines;
        }else assert.deepEqual(lines,kind==='error'?apiWindows.storage.slice(0,1):apiWindows.storage.slice(1),
          'different storage series');
      }
      if(id==='SAFE-039'||id==='SAFE-095'){
        assert(authMeasured && assigned.size===check.sources.length,'missing independent auth measurement');
        used=[...facts,protectedReadback(id,kind,product)];
      }
      if(id==='SAFE-084'||id==='EVT-027'){
        assert(assigned.size===1 && check.sources[0].file.endsWith('-'+storageGate+'.log'));
        const records=measured[0].split(/\r?\n/).filter(l=>l.startsWith('storage-event ')).map(l=>JSON.parse(l.slice(14)));
        assert.equal(records.length,440);
        if(kind==='error')verifyEventPrivacy(id,records);
        used=[records.map(r=>kind==='normal'?r.event:kind==='error'?r.evidence.privacy:r.manifestSha256)];
      }
      if(id==='SAFE-217' && kind==='boundary'){
        const proof=product.filter(r=>r.managedPost);
        assert.equal(proof.length,1);
        managedDelivery(proof[0].managedPost,runFiles,readBytes);
        const window=proof[0].managedPost.registryAssets;
        assert(window && product.filter(r=>r.bundleAsset).length===window.requests,'missing persisted registry comparison');
        const assets=product.filter(r=>r.route?.includes('/assets/'));
        const expected=deploymentAssets(file=>bytes(projectRoot,file)).flatMap(s=>s.assets.flatMap(a=>
          ['GET','HEAD'].map(method=>[method,a.url,method==='GET'?a.sha256:digest(Buffer.alloc(0))])));
        assert(assets.length===window.requests && assets.every(r=>r.role==='admin' && r.status===200),'wrong asset owner');
        assert.deepEqual(assets.map(a=>[a.method,a.route,a.sha256]),expected,'unowned or duplicate asset');
        used=[window];
      }
      if(id==='SAFE-029' && kind==='boundary'){
        const post=product.filter(r=>r.managedPost);
        assert.equal(post.length,1);
        managedDelivery(post[0].managedPost,runFiles,readBytes);
        assert(post[0].managedPost.registryAssets,'missing POST asset interval');
        verifyAssetTransports(product);
      }
      if(id==='OPS-098' && kind==='boundary')verifyMaintenanceWindow(product);
      if(id==='LAB-050')verifyInstallReasons(kind,measured[0]);
      if(['SRC-013','SRC-015'].includes(definition.id)){
        used=product.filter(r=>r.bulkStage || r.bulkOperation || r.command==='verify-ops-channel-bulk' ||
          (r.method==='POST' && ['/ops/api/source-health/bulk','/ops/api/channels/bulk'].includes(r.route)));
        checkBulk(definition.id,kind,used);
      }
      if(mediaOperations.has(definition.id) || ['MEDIA-002','MEDIA-003','MEDIA-008'].includes(definition.id)){
        if(kind==='boundary' && /^(정적 자산 GET|권한이 있는 계정의 자산 조회)/.test(definition.expect.boundary))
          checkAssetReturn(product,definition.id.startsWith('LAB-'));
        else {
          used=checkMediaCondition(definition.id,kind,product);
          if(kind==='normal' && ['MEDIA-018','MEDIA-020'].includes(id)){
            const rtc=product.find(r=>r.command==='verify-webrtc-va-metadata').observed;
            verifyReceiverOriginal(rtc,runFiles,readBytes);
          }
          for(const child of product.filter(r=>['verify-ws-metadata','verify-webrtc-va-metadata'].includes(r.command))){
            loadOperator('../../test/vms/events_browser.mjs').verifyHandoff(child.handoff,child.command,
              child.pid,child.httpBase,child.inputSha256);
          }
        }
      }
      if(definition.id==='EVT-059'){
        const selected=product.filter(v=>v.durationObservations?.eventClip);
        assert(selected.length===1 && assigned.size===1 && [...assigned][0].file.endsWith('-v390-review4-lab-core-api.log'),
          'missing owned clip observation');
        const clip=selected[0].durationObservations.eventClip;
        assertClipSeries(clip,true);
        used=[kind==='normal'?clip.events:kind==='error'?clip.attempts:clip.counts];
      }
      if(kind==='boundary' && (labQueries.has(id) ||
          (id.startsWith('LAB-') && definition.expect?.boundary?.startsWith('권한이 있는 계정의 자산 조회') &&
           !mediaOperations.has(id) && !labDocuments.has(id))))checkAssetReturn(product,true);
      if(labDocuments.has(definition.id))used=compareLabDocument(definition.id,kind,product,assigned);
      if(['MEDIA-001','SAFE-006'].includes(definition.id))used=checkLabPlayback(definition.id,kind,product);
      if(contractGates.has(definition.id))readContractFacts(definition,kind,check,assigned,measured);
      if(dispatchOwners.has(definition.id)){
        if(kind==='boundary'){
          const limits=check.sources.findIndex(s=>assigned.has(s) && s.file.endsWith('-v390-event-post-application-boundary.log'));
          assert(limits>=0,'missing dispatcher contract');
          checkDispatcherLimits(measured[limits]);
        }else{
          const posts=product.filter(row=>row.managedPost);
          assert(posts.length===1,'missing managed delivery or recovery');
          const delivery=managedDelivery(posts[0].managedPost,runFiles,readBytes);
          used=kind==='normal'?[delivery.payload]:[delivery.recovery,delivery.decoderProgress];
        }
      }
      if(kind==='normal'){
        verifyOperationalPart(definition,check,product,assigned);
        if(!assertionOwners.has(definition.id))registeredContracts(definition,check,measured,assigned,gates,readBytes);
      }
      if(projectionContracts.has(definition.id)){
        const matches=check.sources.filter(s=>assigned.has(s) && s.file.endsWith('-ops-source-registry-api.log'));
        assert(matches.length===1 && matches[0].lines,'missing projection coordinate');
        if(kind==='normal')for(const command of definition.stabilizationCommands??[]){
          const contract=check.sources.findIndex(s=>assigned.has(s) && s.file.endsWith('-'+command.slice(7)+'.log'));
          const lines=contract<0?[]:measured[contract].split(/\r?\n/);
          assert(lines.includes('- schema: media-server.ops.'+projectionContracts.get(definition.id)[1]+'.v1'),
            'missing projection contract assertions: '+command);
        }
        apiWindows[kind]=product;
        apiWindows.order??=[];
        const last=apiWindows.order.at(-1);
        assert(!last || (last.file===matches[0].file && last.lines[1]<matches[0].lines[0]),'projection order or owner differs');
        apiWindows.order.push(matches[0]);
        if(kind==='boundary')compareProjection(definition.id,apiWindows);
      }else{
        if(!auth && used===product && product.some(row=>row.method && row.route))apiWindows[kind]=product;
        if(kind==='boundary')compareApiWindows(definition,apiWindows);
      }
      if(definition.id==='EVT-063'){
        // 같은 호출 묶음에서 최초 미해결과 마지막 재개 원본을 각각 가리켜야 한다.
        const name='-ops-source-registry-api.log';
        const sources=check.sources.filter(s=>assigned.has(s) && s.file.endsWith(name));
        if(kind==='normal'){
          const proof=sources.filter(s=>measured[check.sources.indexOf(s)].includes('{"resolutionLifecycle":'));
          assert(proof.length===1 && proof[0].lines?.[1]-proof[0].lines[0]===8,
            'missing consecutive review calls');
          apiWindows.review=proof[0];
        }else{
          const {file,lines}=apiWindows.review;
          const n=kind==='error'?lines[0]:lines[1];
          assert(sources.length===1 && sources[0].file===file && isDeepStrictEqual(sources[0].lines,[n,n]),
            'wrong resolution condition');
        }
      }
      // 안내문을 덧붙이거나 같은 응답을 중복 인용해 원본 좌표만 바꾼 경우를 구별한다.
      // 서로 다른 단계에서 확정한 복합 관측은 여러 조건이 함께 사용할 수 있다.
      if(used.length){
        assertions.push(JSON.stringify([...new Set(used.map(row=>JSON.stringify(row)))].sort()));
        if(assertions.length===3)assert(new Set(assertions).size>1,'one assertion reused for all conditions');
      }
    }
    if(registered && kind==='boundary' && Object.values(observations.checks).every(c=>c.sources)){
      // 한 좌표를 공유하려면 세 조건에서 각각 검증한 실제 필드가 모두 달라야 한다.
      assert(coordinates.size>1 || new Set(assertions).size===3,'one measurement reused for all conditions');
    }
    if(kind==='normal' && duration && registered){
      // 감독기가 봉인한 매 회차 runtime-idle 원본의 마지막 표본과 종료 후 기준을 대조한다.
      const steps=durationSamples(readBytes,runFiles,observations.invocationId,summary,definition.id,supervision.videoStarts);
      const expected=steps.map(name=>name.replaceAll('-','_')+'.ndjson');
      for(const name of steps.slice(0,-1)){
        const file='measurements/'+name.replace(/runtime-idle$/,'va-events')+'.json';
        assert(check.sources.some(s=>s.file===file && isDeepStrictEqual(s.path,['observed','tracking','decodedFrames'])),
          'missing decoding progress');
        assert(check.sources.some(s=>s.file===file && isDeepStrictEqual(s.path,['observed','cycle'])),
          'missing operation coordinate');
      }
      const producer=durationProducer(definition.id);
      assert(producer,'missing feature measurement beyond common load: '+definition.id);
      if(producer==='iteration order and duration' || producer==='supervised phases and cleanup'){
        assert(summary.durationEvidence?.eligibleRealDuration===true && summary.iterationEvidence.valid===true &&
          summary.durationEvidence.requestedMinutes===Number.parseInt(supervision.area,10),'unbound measured duration');
        assert.deepEqual(validateRunnerWindow(summary,Number.parseInt(supervision.area,10)),[]);
        const clock=summary.durationEvidence;
        const actual=buildMonotonicDurationEvidence({requestedMinutes:clock.requestedMinutes,fixtureMode:false,
          runnerStartedNs:clock.runnerStartedMonotonicNs,runnerEndedNs:clock.runnerEndedMonotonicNs,delegated:clock.delegated});
        assert(actual.eligibleRealDuration && isDeepStrictEqual(clock,actual) &&
          summary.iterationEvidence.ledger.observedIterations===steps.length-1,'wrong supervisor clock or iteration count');
      }
      if(definition.id==='VMS-ACCEPTANCE'){
        const ledger=summary.delegatedPhaseLedger;
        assert(summary.invocationId===observations.invocationId && summary.realDurationEvidence===true &&
          summary.result==='PASS' && summary.delegatedFirstFailContractSatisfied===true && ledger?.valid===true &&
          ledger.duplicateCaseIds?.length===0 && ledger.errors?.length===0 && summary.failures?.length===0 &&
          summary.iterationEvidence.ledger.observedIterations>=2,'unbound acceptance supervisor result');
        assert.deepEqual(ledger.observedCaseIds,summary.delegatedSteps.map(s=>s.name));
        assert.deepEqual(ledger.expectedCaseIds,ledger.observedCaseIds);
        assert.deepEqual(summary.phases.map(s=>s.id),
          ['preflight','build','seed','start-server','integrated-smoke','soak-case-loop','runtime-idle','cleanup','report']);
        assert(summary.phases.every(s=>s.status==='PASS' && s.exitCode===0),'missing acceptance phase outcome');
        compareProductExits(summary.cleanup.measurement);
      }
      if(producer==='supervised phases and cleanup'){
        assert(summary.failure===null && summary.exitCode===0 && summary.stopOnFirstFail===true &&
          summary.cleanup?.serverStopped && summary.cleanup.portsClean && summary.cleanup.temporaryArtifactsRemoved,
          'missing supervised outcome');
        assert.deepEqual(validateCleanupMeasurement(summary.cleanup.measurement),[]);
      }
      let previous=-1n;
      for(const name of expected){
        const files=[...runFiles.keys()].filter(f=>path.basename(f)===name);
        assert(files.length===1,'missing runtime source '+name);
        const raw=readBytes(files[0]);
        assert.equal(digest(raw),runFiles.get(files[0]));
        const lines=raw.toString().trimEnd().split(/\r?\n/);
        assert(check.sources.some(s=>s.file===files[0] && s.lines?.[1]===lines.length),'missing final idle sample');
        if(name==='main_runtime_idle.ndjson')finalReturn={file:files[0],line:lines.length};
        const sample=readMonotonicSample(lines.at(-1));
        assert(sample.state==='idle' && sample.http==='200' && sample.curlExit===0 &&
          sample.bytes>0 && hashPattern.test(sample.responseSha256) && sample.invalid.length===0 &&
          sample.missing.length===0 && sample.monotonicNs>previous,'runtime return differs');
        assert.deepEqual(sample.fields,{activeSessions:0,resourceActiveStreams:0,registryActiveStreams:0,
          activeAnalysisTaps:0,egressSessions:0,publishSessions:0,publishSources:[]},'runtime drift');
        previous=sample.monotonicNs;
      }
    }
    if(kind==='normal' && supervision?.area==='stabilization' && (definition?.stabilizationCommands || definition?.id==='EVT-024')){
      // 정적 명령 성공은 실제 서버의 성공·거부·저장·전송 좌표와 구분한다.
      const response=(role,route,status,method='GET')=>product.find(row=>row.role===role && row.method===method &&
        row.route===route && row.status===status && hashPattern.test(row.sha256));
      const {id}=definition;
      if(id==='EVT-024')assert(response('admin','/ops/api/runtime/status',200),'missing runtime baseline');
      if(id==='UI-067'||id==='UI-093'){
        const route=id==='UI-067'?'/ops/api/events/reviews':'/ops/api/live-operations/simulation/field-evidence-adapter';
        assert(response('admin',route,200)?.observed && response('viewer',route,403),'missing actual access boundary');
      }
      if(id==='EVT-038'||id==='EVT-048'){
        assert(product.some(row=>row.managedPost),'missing managed POST transport observation');
        const links=check.supplements?.filter(link=>link.id==='EVT-061' && link.area==='actual-ui' && link.kind==='normal');
        assert(links?.length===1 && hashPattern.test(links[0].observationsSha256) &&
          message(links[0].observed) && message(links[0].reason),'missing qualified event transport link');
        if(id==='EVT-048')assert(response('admin','/ops/api/runtime/status',200) &&
          response('admin','/ops/api/source-health',200),'missing dashboard API observations');
      }
      if(id==='LAB-038'){
        const role='development-off',root='/ops/api/vlm/profiles';
        const route=product.find(row=>row.method==='PUT' && row.route.startsWith(root+'/') && row.status===400)?.route;
        assert(route && response(role,root,201,'POST') && response(role,route,400,'PUT') &&
          response(role,route,200,'PUT') && response(role,route,200) && response(role,route,200,'DELETE') &&
          response(role,route,404) && response('viewer',root,403),'missing VLM profile lifecycle or refusal');
      }
      if(id==='UI-004'){
        const auth=measured.filter((_,i)=>check.sources[i].file.endsWith('-auth-users.log')).join('\n');
        for(const marker of ['password_history original password immediate history reuse rejected',
          'password history count rotation succeeds','original password restored after history count rotation',
          'SaveUsersFile-backed password change lifecycle final login succeeds'])
          assert(auth.includes(marker),'missing password history observation: '+marker);
      }
    }
    if(duration && registered && kind!=='normal' &&
      ['supervised phases and cleanup','iteration order and duration'].includes(durationProducer(definition.id))){
      const required=kind==='error'?[['phases',5,'exitCode'],['cleanup','measurement','exits',0,'exitCode']]:
        [['iterationEvidence','ledger','observedIterations'],['durationEvidence','runnerElapsedSeconds'],
          ['cleanup','measurement','ports',0,'bindableAfter']];
      assert(required.every(coord=>check.supervision?.some(r=>isDeepStrictEqual(r.source?.path,coord))),
        'missing duration supervisor facts: '+kind);
      // 종료 전 활성 표본까지 포함한 원본에서는 실제로 판독한 마지막 행을 인용한다.
      assert(finalReturn && check.sources.some(s=>s.file===finalReturn.file && s.lines?.[1]===finalReturn.line &&
        observations.checks.normal.sources.some(n=>isDeepStrictEqual(n,s))),'missing final return at duration verdict');
    }
    // 단계·시계·반환의 원본 좌표는 직접 측정에만 덧붙인다. PASS나 요청 분 수는 인용할 수 없다.
    if (Object.hasOwn(check,'supervision')) {
      assert(supervision && Array.isArray(check.supervision) && check.supervision.length,'missing supervision');
      for (const {source,observed} of check.supervision) {
        assert(source.file==='summary.json' && source.sha256===supervision.sha256 &&
          Array.isArray(source.path) && source.lines===undefined,'foreign supervision');
        const [field,key,...tail]=source.path;
        const clock=field==='durationEvidence' && ['runnerStartedMonotonicNs','runnerEndedMonotonicNs',
          'runnerElapsedNs','runnerElapsedMilliseconds','runnerElapsedSeconds'].includes(key) && !tail.length;
        const phase=field==='phases' && Number.isSafeInteger(key) && tail.length===1 && ['id','exitCode'].includes(tail[0]);
        const iterations=field==='iterationEvidence' && key==='ledger' &&
          ((tail.length===1 && tail[0]==='observedIterations') ||
           (tail[0]==='iterations' && Number.isSafeInteger(tail[1]) &&
            ((tail.length===3 && tail[2]==='iteration') || (tail.length===5 && tail[2]==='cases' &&
              Number.isSafeInteger(tail[3]) && tail[4]==='caseId'))));
        const returned=field==='cleanup' && key==='measurement' && ['exits','processes','ports','artifacts'].includes(tail[0]);
        const build=field==='uiBuildBinding' && key==='buildSha256' && !tail.length;
        assert(supervision.area==='stabilization' ? build : clock || phase || iterations || returned,
          'not a measured supervisor coordinate');
        assert.deepEqual(readMeasurement(()=>supervision.raw,source),observed,'supervision differs');
      }
    }
  }
}

// 기존 currentReadiness의 후보·환경·검토·정리·실행 종류 검사는 호출자가 유지한다.
export function compareArea(receipt, outcome, producer, predev) {
  assert.match(receipt.summary.sha256, /^[a-f0-9]{64}$/);
  assert.equal(outcome.summarySha256, receipt.summary.sha256, 'unsealed supervisor summary');
  assert.deepEqual(outcome.summaryErrors, []);
  assert.deepEqual(outcome.failures ?? [], [], 'supervisor retained failures');
  assert.deepEqual(producer.failures ?? [], [], 'producer retained failures');
  assert.equal(outcome.publishProducer, true);
  assert(message(receipt.invocationId)&&outcome.cleanup.exitCode===0&&outcome.cleanup.groupAbsent===true&&!outcome.cleanup.errors.length&&
    !outcome.cleanup.signals.length&&outcome.result==='PASS'&&outcome.firstFailure===null&&
    outcome.reportedCleanup==='PASS'&&outcome.resourceHold===false&&producer.invocationId===receipt.invocationId&&
    outcome.id===receipt.invocationId&&producer.result==='PASS'&&!producer.fixture&&!producer.fixtureMode&&
    producer.cleanup.status==='PASS','different supervisor and child result');
  assert.equal(outcome.cleanup.residualAtFinish,0);
  if (receipt.area === 'stabilization') {
    assert.equal(producer.firstFailure, null);
    assert.deepEqual(producer.stages.map(stage => stage.id), ['preflight','build','feature-gates','cleanup']);
    assert(producer.stages.every(stage => stage.status === 'PASS'));
    const gates = producer.stages[2];
    assert.equal(gates.sourceBinding.pass, true);
    assert(gates.checks.length && gates.checks.every(check =>
      check.status === 'PASS' && check.exitCode === 0 && check.logPath));
    return;
  }
  assert(['30min','120min'].includes(receipt.area));
  assert.equal(producer.exitCode, 0);
  assert.equal(producer.failure, null);
  assert.equal(producer.durationEvidence.requestedMinutes, Number.parseInt(receipt.area, 10));
  const duration = buildMonotonicDurationEvidence({
    requestedMinutes: Number.parseInt(receipt.area, 10),
    fixtureMode: false,
    runnerStartedNs: producer.durationEvidence.runnerStartedMonotonicNs,
    runnerEndedNs: producer.durationEvidence.runnerEndedMonotonicNs,
    delegated: predev.monotonicDuration,
  });
  assert(duration.eligibleRealDuration, 'insufficient measured duration');
  assert.deepEqual(producer.durationEvidence, duration);
  assert.deepEqual(validateRunnerWindow(producer,Number.parseInt(receipt.area,10)),[]);
  assert.deepEqual(producer.iterationEvidence.ledger, predev.soakIterationLedger);
  assert.deepEqual(validateIterationLedger(predev.soakIterationLedger, predev.steps), []);
  assert.deepEqual(producer.delegatedSteps, predev.steps.map(({name,result}) => ({name,result})));
  assert.equal(producer.stopOnFirstFail,true);
  assert.deepEqual(producer.phases.map(row=>row.id),
    ['preflight','build','seed','start-server','integrated-smoke','soak-case-loop','runtime-idle','cleanup','report']);
  assert(producer.phases.every(row=>row.status==='PASS' && row.exitCode===0),'incomplete phase');
  if (receipt.area==='120min') {
    assert.equal(producer.authorization.status,'approved');
    assert.equal(producer.authorization.candidate,receipt.commit,'120 minute approval candidate differs');
  }
  const cleanup=producer.cleanup;
  assert(cleanup.serverStopped && cleanup.portsClean && cleanup.temporaryArtifactsRemoved &&
    cleanup.verificationSource==='pid-port-artifact-before-after-observation','unmeasured cleanup');
  assert(cleanup.checks?.length && cleanup.checks.every(row=>row.status==='PASS'),'incomplete cleanup checks');
  assert.deepEqual(validateCleanupMeasurement(cleanup.measurement),[]);
  assert.deepEqual(cleanup.measurement.processes,predev.serverProcessLedger.processes);
  compareProductExits(cleanup.measurement);
}

// 감독기 자체의 무신호 종료와 제품에 요청한 정상 종료를 구분한다.
export function compareProductExits({processes,exits,lifecycle}) {
  assert(processes.length && exits.length===processes.length,'missing product exit');
  const pending=new Set(processes.map(row=>row.pid));
  for (const exit of exits) {
    const {original,sourceSha256,...fields}=exit;
    assert.equal(digest(original),sourceSha256,'product exit bytes differ');
    assert.deepEqual(JSON.parse(original),fields,'product exit fields differ');
    assert(Number.isSafeInteger(exit.pid) && exit.pid>1 && pending.delete(exit.pid) &&
      exit.pgid===exit.pid && exit.exitCode===0 && exit.groupAbsent===true && exit.errors?.length===0 &&
      hashPattern.test(exit.sourceSha256),'invalid product exit');
    assert(Array.isArray(exit.signals) && exit.signals.every(signal=>signal==='SIGTERM'),'forced product exit');
    const controller=lifecycle?.find(row=>row.pid===exit.pid);
    assert(lifecycle?.length===exits.length && controller,'missing controller lifecycle');
    assert(controller.exitFile?.text===exit.original && controller.exitFile.sha256===exit.sourceSha256,
      'unbound controller exit');
    const parse=raw=>{
      assert(raw && digest(raw.text)===raw.sha256,'changed controller input');
      return JSON.parse(raw.text);
    };
    assert.equal(parse(controller.pidFile),exit.pid);
    assert.deepEqual(Object.keys(controller.phases).sort(),['cleanup','start']);
    for(const phase of ['start','cleanup']){
      const record=parse(controller.phases[phase]);
      assert(record.stage===phase && record.pid===exit.pid && record.bound===true && record.execRequested===true &&
        record.productObserved===true && Number.isSafeInteger(record.elapsedSeconds) && record.elapsedSeconds>=0 &&
        record['pid.json']===controller.pidFile.sha256,'foreign controller stage');
      if(phase==='start')assert(record.reason==='ready' && !record['exit.json'],'unconfirmed startup');
      else assert(record.reason==='stop' && record['exit.json']===sourceSha256 && record.groupReturned===true &&
        record.exitCode===0 && record.signal===null && isDeepStrictEqual(record.signals,exit.signals),'abnormal cleanup');
    }
  }
  assert.equal(pending.size,0);
}

// 감독기 밖의 단일 예약 원본과 실행 전에 복사한 승인·범위 바이트를 함께 판독한다.
// 통합 인수의 승인 범위는 후보의 현행 표에서 산출한다. 일반 변경분 검사의 범위와 분리한다.
// 기존 execution-finish의 종료 행에서 승인 범위와 원문 지문을 다시 찾는다.
// 실제 UI는 COLLECTED 상태 그대로 참조한다. 독립 판정은 기능 영수증과 424개 조작을 모두 읽은 뒤에만 가능하다.
// 감독기가 두 잠금을 보유한 동기 사후 판독 동안에만 유효하다. 직렬화한 문맥은 재사용하지 못한다.
const focusedReturns=new WeakMap();
export function withFocusedReturn(root,planFile,plan,mode,source,scopeFile,input,pins,resolve){
  const area=path.join(root,'.media_server.test'), dir=path.dirname(planFile);
  const group='v460-vms/VMS-ACCEPTANCE/', relative=path.relative(area,dir);
  assert(relative.startsWith(group) && fs.realpathSync(dir)===dir && /^[a-z0-9-]+$/.test(mode) &&
    scopeFile===path.join(dir,'scope.json') && planFile===pins.planFile &&
    path.resolve(planFile)===planFile,'foreign focused path');
  // 비공개 입력에는 한글·공백도 허용한다. 사전 owned_file과 같은 실경로·소유자·단일 링크를 확인한다.
  const readPin=(base,name,pin)=>{
    const file=path.resolve(base,name);
    assert(file.startsWith(base+path.sep) && fs.realpathSync(file)===file,'foreign focused input');
    const info=fs.lstatSync(file);
    assert(info.isFile() && info.nlink===1 && info.uid===process.getuid() && !(info.mode & 0o022),'unowned focused input');
    const raw=fs.readFileSync(file);
    assert.equal(digest(raw),pin,'focused return input changed '+name);
    return raw;
  };
  const local=(name,pin)=>JSON.parse(readPin(dir,name,pin));
  const validate=()=>{
    const [basePin,featurePin]=pins.ledgers;
    const feature=JSON.parse(readPin(area,group+'feature-run.json',featurePin));
    const base=JSON.parse(readPin(area,'v460-vms/VMS-BUNDLE/correction-record.json',basePin));
    const pending=local('pending-reservation.json',pins.pending);
    const owner=local(mode+'-owner.json',pins.owner), host=local(mode+'-host.json',pins.host);
    // 사전 검사에서 소유권과 바이트를 확인한 실제 계획 경로를 사용한다. 일반 집중 계획의 이름은 다를 수 있다.
    assert.deepEqual(plan,local(path.basename(planFile),pins.plan));
    assert.deepEqual(input,local('scope.json',plan.tools['scope.json']));
    const approvalFile=path.resolve(root,plan.approvalFile);
    const grant=local(path.relative(dir,approvalFile),pins.approval);
    const row=feature.ownedRun;
    assert(row && row.state==='reserved-start' && row.feature===feature.feature && !feature.resourceHold &&
      !feature.hold && !base.resourceHold && Array.isArray(base.processOwnership) &&
      base.processOwnership.length===0 && row.mode===mode &&
      row.owner===path.join(dir,mode+'-owner.json') && row.officialAtReservation===feature.officialExecutions &&
      row.cumulative===base.executions.L2 && row.cumulative===plan.priorL2+plan.order.indexOf(mode)+1 &&
      plan.order.includes(mode) && row.cumulative<=plan.maxL2 && row.plan===pins.plan &&
      row.approval===pins.approval && plan.approvalSha256===pins.approval &&
      source.commit===plan.commit && source.tree===plan.tree &&
      grant.candidate===source.commit && grant.tree===source.tree,'foreign focused reservation');
    assert.deepEqual(row.source,source);
    assert.deepEqual(pending.before,pins.before);
    if(row.cumulative===plan.priorL2+1){
      assert.deepEqual(pins.before,[grant.initial[path.join(area,'v460-vms/VMS-BUNDLE/correction-record.json')],
        grant.initial[path.join(area,group,'feature-run.json')]]);
    }
    for(const [file,pin] of Object.entries(plan.tools))readPin(dir,file,pin);
    assert.deepEqual(pending.row,row);
    assert.deepEqual(base.finalAcceptanceFocused,[...feature.finalAcceptanceFocused,row]);
    assert(feature.finalAcceptanceFocused.every(x=>x.cumulative<row.cumulative && x.cleanup==='returned' && !x.resourceHold),
      'unreturned previous reservation');
    assert(row.supervisor===process.ppid && owner.supervisor===row.supervisor && owner.candidate===source.commit && host.candidate===source.commit &&
      owner.pid===host.ownerPid && owner.pid===host.cleanup.pid && host.writersDrained===true &&
      host.cleanup.groupAbsent===true && host.cleanup.residualAtFinish===0 && host.exit===host.cleanup.exitCode &&
      Number.isInteger(host.exit) && !host.cleanup.errors.length && !host.cleanup.signals.length &&
      !host.observerErrors.length && !host.residual.length,'foreign or unreturned focused owner');
    assert.deepEqual(host.command,owner.command);
    const independent=/^user-(media|cameras|people|rules|incidents|dashboard|access)$/.test(mode);
    if(independent||['webrtc-va-metadata','safe-029','duration-screens','src-004'].includes(mode)){
      assert.deepEqual(plan.order,[mode]);
      if(independent||mode==='duration-screens'||mode==='src-004'){
        assert.deepEqual(grant.conditional[mode],independent?[mode]:mode==='src-004'?['SRC-004']:screenOrder);
        if(independent)assert.equal(grant.userPaths,plan.tools['paths.json']);
        assert.deepEqual(Object.keys(grant.conditional),[mode]);
        assert.deepEqual(grant.media,[]);
      }else assert.deepEqual(grant.media,[mode]);
      assert.deepEqual(grant.diagnostic,row.diagnostic);
      assert(row.kind==='diagnostic' && grant.kind===row.kind && row.output===path.join(dir,mode) &&
        row.binarySha256===row.diagnostic.binary && row.sdk===row.diagnostic.sdk && row.platform===row.diagnostic.platform);
      assert.deepEqual(row.buildSource,row.diagnostic.buildSource);
    }
    return feature;
  };
  const key={};
  focusedReturns.set(key,{feature:validate(),source,root,mode});
  try{
    const result=resolve(key);
    assert(!result?.then,'focused scope must finish during return');
    validate();
    return result;
  }finally{focusedReturns.delete(key);}
}

// 공식 120분의 위임 승인과 집중 실행의 사후 원본 대조는 서로 대체할 수 없다.
// 현재 예약의 성공이나 반환을 대신하지 않으며 최종 판독에는 이 문맥이 없다.
function verifyReplayOwner(feature,active,source,readFile){
  const focused=focusedReturns.get(active);
  if(focused){
    assert.deepEqual(feature,focused.feature,'different focused replay owner');
    return;
  }
  const {approval,reservation,invocationId}=active;
  assert(active.unit===feature.feature && active.featureFile==='v460-vms/VMS-ACCEPTANCE/feature-run.json' &&
    /^[0-9a-f]{32}$/.test(invocationId) && feature.ownedRun===reservation.run && !feature.hold && !feature.resourceHold &&
    reservation.area==='120min' && reservation.status==='reserved' && !reservation.ended && reservation.head!==source.commit &&
    approval.area===reservation.area && approval.decision===reservation.approval &&
    approval.scopeSha256===reservation.scopeSha256 && approval.head===reservation.head && approval.tree===reservation.tree &&
    approval.ref===reservation.ref && digest(readFile(approval.scopeFile))===approval.scopeSha256,'foreign active reservation');
  assert.deepEqual(feature.executionApprovals.filter(a=>a.area==='120min'&&a.decision===approval.decision),[approval]);
  assert.deepEqual(feature.acceptanceRuns.filter(row=>row.run===reservation.run || row.invocation===invocationId ||
    row.area==='120min' && row.number===reservation.number),[reservation]);
}
export function campaignRun(feature,area,candidate,receipt,readFile,producer,active120){
  assert.equal(feature.feature,'VMS-ACCEPTANCE');
  const {commit,tree}=candidate;
  const rows=feature.acceptanceRuns.filter(v=>receipt?v.invocation===receipt.invocationId:
    v.area===area&&v.head===commit&&v.tree===tree&&v.status==='collected');
  assert.equal(rows.length,1,'missing or mixed campaign run '+area);
  const [row]=rows;
  if(feature.ownedRun){
    assert(active120 && ['actualUI','cleanMacOS','cleanLinux'].includes(area),'execution still owned');
    verifyReplayOwner(feature,active120,candidate,readFile);
  }
  assert(row.area===area&&row.head===commit&&row.tree===tree&&row.status==='collected'&&row.cleanup==='returned'&&
    !row.resourceHold&&!row.firstFailure&&message(row.plan)&&message(row.run)&&message(row.approval)&&
    feature.acceptanceRuns.filter(v=>v.run===row.run||v.area===area&&v.number===row.number).length===1,'incomplete campaign reservation');
  if(['actualUI','cleanMacOS','cleanLinux','stabilization'].includes(area)){
    const history=feature.acceptanceRuns.filter(r=>r.area===area);
    assert(history.at(-1)===row && history.every(r=>r===row || Number.isSafeInteger(r.number) &&
      r.number<row.number),'superseded campaign reservation');
  }
  const approvals=feature.executionApprovals.filter(v=>v.area===area&&v.decision===row.approval);
  assert.equal(approvals.length,1);
  const [a]=approvals;
  assert(a.head===commit&&a.tree===tree&&a.ref===row.ref&&a.scopeSha256===row.scopeSha256&&
    Number.isSafeInteger(a.cap)&&Number.isSafeInteger(row.number)&&row.number>0&&row.number<=a.cap&&
    Date.parse(a.at)<=Date.parse(row.started)&&Date.parse(row.started)<=Date.parse(row.ended),'different approval scope');
  const raw=readFile(a.scopeFile),scope=JSON.parse(raw);
  assert(digest(raw)===a.scopeSha256&&scope.candidate===commit&&scope.release.head===commit&&
    scope.release.tree===tree&&scope.release.inspectionCommit===commit&&scope.release.ref===row.ref,'unbound execution source');
  if(receipt){
    // 지문을 대조한 요약의 실제 실행 구간을 예약에 묶는다. 예정에 없는 UI 단계의 빈 시각은 실행 증거가 아니다.
    assert(producer?.invocationId===receipt.invocationId,'different reserved producer');
    const duration=area==='30min'||area==='120min';
    if(duration)assert.deepEqual(validateRunnerWindow(producer,Number.parseInt(area,10),{reservation:row}),[]);
    const spans=duration?[{startedAt:producer.runStartedAt,endedAt:producer.runEndedAt}]:
      producer.stages.filter(s=>s.status!=='not-run');
    let previous=Date.parse(row.started);
    assert(spans.length,'missing executed stages');
    for(const span of spans){
      const start=Date.parse(span.startedAt),end=Date.parse(span.endedAt);
      assert(previous<=start&&start<=end&&end<=Date.parse(row.ended),'execution outside reservation or out of order');
      previous=end;
    }
    assert(previous>Date.parse(spans[0].startedAt),'empty execution window');
    const proof=row.evidence;
    assert(proof.invocation===receipt.invocationId&&proof.sourceVerified===true&&proof.firstFailure===null&&
      proof.status==='collected'&&proof.cleanup==='returned'&&proof.identitySha256===receipt.identity.sha256&&
      proof.summarySha256===receipt.summary.sha256&&proof.sha256===receipt.outcome.sha256,'different supervisor originals');
  }
  return row;
}

// roleAssets와 같은 순서로 후보 Tree의 배포 파일을 읽는다. 양 플랫폼이 같은 잘못된 파일을 제공해도 배제한다.
export function compareDeploymentAssets(checks,read){
  const [screens,denied,boundary]=['normal','error','boundary'].map(k=>JSON.parse(checks[k].observed));
  const plans=deploymentAssets(read);
  for(const rows of [screens,denied,boundary])assert.deepEqual(rows.map(s=>s.id),['VMS-BUNDLE-OPS','VMS-BUNDLE-CLIENT']);
  return plans.flatMap(({prefix,assets},i)=>{
    const s=screens[i],role=i?'viewer':'operator',route=i?'/client/live':'/ops/home';
    assert.deepEqual(s.labels,['본문으로 건너뛰기','Skip to main content']);
    assert(s.focus==='vms-main-content'&&s.assets.length===assets.length,'missing role assets');
    const errors=[],transfers=[route,...assets.map(a=>a.url)].map(url=>({url,role,passwordChangeRequired:true,
      get:{status:302,location:'/password/change'},head:{status:302,location:'/password/change',bodyBytes:0},
      post:{status:403,error:'password change is required'}}));
    for(const [j,{url,sha256,bytes,mime}] of assets.entries()){
      const get=s.assets[j];
      assert(get.url===url&&get.sha256===sha256&&get.mime.split(';')[0]===mime,'different deployment asset');
      assert.deepEqual(get.cache.toLowerCase().split(',').map(v=>v.trim()).sort(),['no-store','private']);
      transfers.push({url,getBytes:bytes,headLength:String(bytes),headBytes:0});
      errors.push({url,role:'anonymous',status:401});
      if(!i)errors.push({url,role:'viewer',status:403});
    }
    const entry=assets[0].url,foreign=path.posix.basename(plans[1-i].assets[0].url);
    const missing=[entry.replace(/-[\w-]+\.js$/,'-previous.js'),prefix+'manifest.json',
      prefix+'nested/'+path.posix.basename(entry),prefix+foreign];
    assert(new Set(missing).size===4&&assets.every(a=>!missing.includes(a.url)),'ambiguous missing assets');
    for(const url of missing)errors.push({url,role,status:404});
    transfers.push({method:'POST',status:405,allow:'GET, HEAD'});
    assert.deepEqual(denied[i].denied,errors,'wrong bundle denial');
    assert.deepEqual(boundary[i].transfers,transfers,'wrong bundle transfer');
    return assets;
  });
}

function deploymentAssets(read){
  return ['ops','client'].map(surface=>{
    const base='frontend/dist/'+surface+'/',prefix='/'+surface+'/assets/vms/';
    const manifest=JSON.parse(read(base+'.vite/manifest.json'));
    const [entry]=Object.values(manifest);
    assert(Object.keys(manifest).length===1&&entry.isEntry===true&&entry.src==='src/'+surface+'.tsx'&&
      Array.isArray(entry.css)&&entry.css.length,'missing Vite entry');
    const asset=(name,file,mime)=>{
      const bytes=read(file);
      assert(bytes.length,'empty deployment file');
      return {url:prefix+path.posix.basename(name),sha256:digest(bytes),bytes:bytes.length,mime};
    };
    const assets=[entry.file,...entry.css].map((name,i)=>{
      assert.match(name,i?/^assets\/[\w-]+-[\w-]+\.css$/:/^assets\/[\w-]+-[\w-]+\.js$/);
      return asset(name,base+name,i?'text/css':'text/javascript');
    });
    const notice='THIRD_PARTY_NOTICES.txt';
    assets.push(asset(notice,'frontend/'+notice,'text/plain'));
    assert.equal(new Set(assets.map(a=>a.url)).size,assets.length,'duplicate deployment file');
    return {prefix,assets};
  });
}

// 양쪽 기존 배포 명령의 원본을 읽는다. Mac이 제공한 역할별 자산은 같아야 하며 실행 파일은 플랫폼별로 대조한다.
export function comparePlatformDeployment(candidate,mac,linux){
  assert(mac && linux,'both deployment readers required');
  return compareDeployments(candidate,candidate,mac,linux);
}
function compareDeployments(candidate,linuxSource,mac,linux){
  const {commit,tree}=candidate;
  // 시작·종료 원본과 단계별 주체를 대조한다. 빌더 반환은 빌드 뒤이며 이미지 검사와 독립이다.
  const windows=new Map(),subjects=new Map();
  const stage=(read,name,prior)=>{
    const begin=JSON.parse(read(name+'.start')),d=JSON.parse(read(name+'.end'));
    if(!subjects.has(read))subjects.set(read,begin.subject);
    assert.deepEqual(begin.subject,subjects.get(read),'different deployment tools or owner');
    assert.deepEqual(d.subject,begin.subject,'different stage owner '+name);
    const origin=read===mac?candidate:linuxSource;
    assert(d.subject.sha===origin.commit&&d.subject.tree===origin.tree&&d.exit===0&&
      Number.isFinite(begin.time)&&Number.isFinite(d.time)&&begin.time<d.time&&
      (!prior||windows.get(prior).end<=begin.time),'foreign deployment stage '+name);
    windows.set(name,{start:begin.time,end:d.time});
    return d.observed;
  };
  const git=repositoryReader(fs.realpathSync(projectRoot));
  const readAsset=(source,file)=>git('cat-file','blob',source.commit+':'+file);
  let assets;
  if(mac){
    const build=stage(mac,'mac-build'),host=stage(mac,'mac-live','mac-build'),native=JSON.parse(mac('build/candidate-build.json'));
    assert.deepEqual(native.source,{commit,tree});
    assert.equal(native.schema,'media-server.vms-bundle-candidate-build.v1');
    assert.deepEqual(native.stages.map(s=>s.name),['configure','build']);
    for(const s of native.stages)assert(s.exit===0&&digest(mac('build/'+s.name+'.log'))===s.logSha256);
    assert(native.native.binary===build.binary&&native.native.sdk===build.sdk&&hashPattern.test(build.sdk)&&
      digest(mac('build/CMakeCache.txt'))===native.native.cmakeCacheSha256&&
      digest(mac('build/media_server.native-sdk'))===native.native.bindingSha256,'wrong native build inputs');
    const r=JSON.parse(mac('live/VMS-BUNDLE/actual-ui.json'));
    const original=ref=>{
      assert(ref.file.startsWith('VMS-BUNDLE/'+r.invocationId+'/'));
      const raw=mac('live/'+ref.file);
      assert.equal(digest(raw),ref.sha256,'foreign deployed application observation');
      return JSON.parse(raw);
    };
    const summary=original(r.summary),obs=original(r.observations),owner=original(r.outcome),identity=original(r.identity);
    const config=original(r.configurationArtifact);
    assert.deepEqual(original(r.candidateBuild),native);
    assert.deepEqual(summary.sourceProvenance,{commitSha:commit,tree});
    assert(config.candidateBuildSha256===r.candidateBuild.sha256&&config.cmakeCacheSha256===native.native.cmakeCacheSha256&&
      config.bindingSha256===native.native.bindingSha256&&config.auth==='auto'&&r.configuration===r.configurationArtifact.sha256&&
      host.command.includes(commit)&&host.requestedSignals.length===0&&identity.suite==='feature-ui'&&
      identity.pgid===owner.pgid,'different native configuration');
    assert(r.id==='VMS-BUNDLE'&&r.commit===commit&&r.tree===tree&&r.binary===build.binary&&r.sdk===build.sdk&&
      /^darwin \S+ arm64$/.test(r.platform)&&r.mode==='actual-product'&&r.result==='PASS'&&r.fixture===false&&
      r.actualBrowserExecution===true&&r.cleanup==='PASS'&&r.firstFailure===null&&
      identity.id===r.invocationId&&identity.commit===commit&&identity.tree===tree&&identity.pid===owner.pid&&
      host.exit===0&&host.candidate===commit&&host.reason==='success'&&owner.pid===owner.pgid&&owner.groupAbsent===true&&
      owner.exitCode===0&&owner.residualAtFinish===0&&!owner.signals.length&&!owner.errors.length&&
      summary.cleanup.status==='PASS'&&summary.cleanup.portsClean&&summary.cleanup.serversStopped&&
      summary.actualBrowserExecution===true&&summary.observationsSha256===r.observations.sha256&&summary.ownerOutcomeSha256===r.outcome.sha256&&
      [obs,summary].every(p=>p.featureId===r.id&&p.invocationId===r.invocationId&&p.fixture===false&&p.result==='PASS')&&
      ['normal','error','boundary'].every(k=>obs.checks[k].result==='PASS'&&message(obs.checks[k].observed)),'unqualified macOS deployment');
    assert.deepEqual(host.ownerOutcomes,[owner]);
    assert(/^[0-9a-f]{40}$/.test(commit)&&git('rev-parse',commit+'^{tree}').toString().trim()===tree,'foreign asset tree');
    assets=compareDeploymentAssets(obs.checks,file=>readAsset(candidate,file));
  }
  if(!linux)return;
  assert(/^[0-9a-f]{40}$/.test(linuxSource.commit)&&
    git('rev-parse',linuxSource.commit+'^{tree}').toString().trim()===linuxSource.tree,'foreign Linux asset tree');
  const deployedAssets=deploymentAssets(file=>readAsset(linuxSource,file)).flatMap(plan=>plan.assets);
  if(mac)assert.deepEqual(deployedAssets,assets,'different deployment assets');
  else assets=deployedAssets;
  const inputs=JSON.parse(linux('inputs.json')),worker=JSON.parse(linux('worker.json'));
  assert.deepEqual(inputs,stage(linux,'linux-inputs'),'different source or SDK archive');
  assert.equal(stage(linux,'linux-builder','linux-inputs').worker,worker);
  const compile=stage(linux,'linux-build','linux-builder'),start=JSON.parse(linux('build-start.json'));
  const exit=JSON.parse(linux('build-exit.json')),args=start.args;
  const option=key=>args.flatMap((v,i)=>v===key?[args[i+1]]:[]);
  assert.deepEqual(option('--builder'),[inputs.builder]);
  assert.deepEqual(option('--platform'),['linux/amd64']);
  assert.deepEqual(option('--network'),['none']);
  assert.deepEqual(option('--resource'),['memory=6g','memory-swap=6g']);
  assert.deepEqual(option('--build-context'),['vendor='+inputs.vendor]);
  assert.deepEqual(option('--build-arg'),['BUILD_JOBS=1','MEDIA_SDK_PROFILE=native','NATIVE_SDK_SHA256='+inputs.sdk,
    'PRODUCT_SOURCE_SHA='+inputs.source]);
  assert(hashPattern.test(worker)&&hashPattern.test(inputs.source)&&hashPattern.test(compile.oci)&&
    start.worker.split(' ')[0]===worker&&args.includes('--no-cache')&&
    start.startTime>=windows.get('linux-build').start&&start.startTime<windows.get('linux-build').end&&
    exit.seconds>0&&exit.reason===null&&exit.exit===0,'different Linux build');
  assert.equal(stage(linux,'linux-stop','linux-build').stopped,worker,'builder not returned');
  const image=stage(linux,'linux-load','linux-build'),live=stage(linux,'linux-live','linux-load');
  const container=JSON.parse(linux('container.json')),stopped=JSON.parse(linux('stopped.json'));
  const span=windows.get('linux-live'),started=Date.parse(stopped.StartedAt),finished=Date.parse(stopped.FinishedAt);
  assert(started>=Math.floor(span.start*1000)&&finished>=started&&finished<=span.end*1000&&
    start.tag===image.tag&&!stopped.Error,'wrong Linux container lifetime');
  const metadata=linux('metadata.json'),journey=linux('journey.log');
  assert(inputs.head===linuxSource.commit&&inputs.tree===linuxSource.tree&&hashPattern.test(inputs.sdk)&&hashPattern.test(inputs.archive)&&
    digest(metadata)===compile.metadata&&
    image.host==='arm64'&&image.target==='linux/amd64'&&image.emulated===true&&
    [JSON.parse(metadata)['containerimage.digest'],JSON.parse(metadata)['containerimage.config.digest']].includes(image.image)&&image.image===container.image&&hashPattern.test(container.cid)&&
    live.cid===container.cid&&live.journey===digest(journey)&&stopped.Status==='exited'&&stopped.Running===false&&
    stopped.Pid===0&&stopped.OOMKilled===false&&stopped.ExitCode===0,'wrong Linux deployment or return');
  const lines=journey.toString().trimEnd().split(/\r?\n/);
  const binary=/^binary ([a-f0-9]{64})$/.exec(lines.shift())?.[1];
  assert(binary,'missing deployed Linux SDK readback');
  const request=(path,status=200,bytes)=>{
    const match=/^(\S+) expected=(\d+) observed=(\d+) bytes=\s*(\d+)$/.exec(lines.shift());
    assert(match&&match[1]===path&&+match[2]===status&&+match[3]===status&&+match[4]>0,'wrong Linux request '+path);
    if(bytes!==undefined)assert.equal(+match[4],bytes,'different Linux asset length');
  };
  request('/setup');request('/setup',302);request('/ops/search',302);request(assets[0].url,401);request('/login',302);
  for(const p of ['/auth/whoami','/ops/home','/ops/dashboard','/ops/sources','/ops/recordings','/ops/search','/client/live','/client/dashboard'])request(p);
  for(const a of assets){
    request(a.url,200,a.bytes);
    assert.equal(lines.shift(),'mime='+a.mime.split(';')[0]+' sha256='+a.sha256+' private no-store nosniff','different deployed assets');
  }
  for(const s of ['ops','client'])for(const k of [s+'-previous.js','manifest.json'])request('/'+s+'/assets/vms/'+k,404);
  request('/ops/api/recordings/status');request('/client/api/views');
  assert(lines.length===2&&/^\s*[1-9]\d+ decoded\.raw$/.test(lines[0])&&/^[a-f0-9]{64}  decoded\.raw$/.test(lines[1]),
    'missing deployed media readback');
  return {image:image.image,source:inputs.source,sdk:inputs.sdk,binary,oci:compile.oci};
}

// 빌더·배포는 원래 후보에, 새 측정은 현행 후보에 귀속한다. 이미지를 다시 만들지
// 않고 보존한 바이트를 적재할 때만 이 입력을 예약 전에 봉인한다.
function retainedImage(privateRoot,pair,product,gate){
  const {deployed,linuxReview,result}=pair;
  const file='image.oci.tar',archive=path.resolve(privateRoot,linuxReview.directory,file);
  assert.equal(linuxReview.evidence[file],deployed.oci,'unreviewed OCI archive');
  assert.equal(fs.realpathSync(archive),archive,'redirected OCI archive');
  const hash=createHash('sha256'),buffer=Buffer.allocUnsafe(1024*1024);
  const fd=fs.openSync(archive,'r');
  try{
    assert(fs.fstatSync(fd).isFile());
    for(let n;(n=fs.readSync(fd,buffer))>0;)hash.update(buffer.subarray(0,n));
  }finally{fs.closeSync(fd);}
  assert.equal(hash.digest('hex'),deployed.oci,'changed OCI archive');
  const {commit:productHead,tree:productTree}=product;
  return {productHead,productTree,gateHead:gate.commit,gateTree:gate.tree,
    deployment:result.cleanLinux.review,...deployed};
}

function resourceRuns(feature,gate){
  return feature.focusedU7.filter(r=>r.feature==='VMS-ACCEPTANCE'&&
    r.source?.gateHead===gate&&r.output?.endsWith('/actual-copy'));
}

// 배포 여정과 별도인 ext4 집중 관측이다. 실행 당시의 원본과 독립 판정이 같은 OCI를 소유해야 한다.
export function campaignResource(privateRoot,feature,candidate,deployed,binding){
  const {commit,tree}=candidate,{image,binary,source,sdk}=deployed;
  const gate=binding?.gateHead??commit;
  const matches=resourceRuns(feature,gate);
  assert.equal(matches.length,1,'missing or ambiguous Linux resource measurement');
  const [run]=matches,root=path.resolve(privateRoot,'v460-vms/VMS-ACCEPTANCE');
  // 새 관측이 실패했거나 반환 중인 경우에도 이전 성공으로 돌아가지 않는다.
  const history=feature.focusedU7.filter(r=>r.feature==='VMS-ACCEPTANCE' && r.kind==='verification' &&
    (r.source?.gateHead || r.output?.endsWith('/actual-copy')));
  assert(history.at(-1)===run && history.every(r=>Number.isSafeInteger(r.cumulative) &&
    (r===run || r.cumulative<run.cumulative)),'superseded resource run');
  assert(run.state==='observed'&&run.kind==='verification'&&run.source.head===commit&&run.source.tree===tree&&
    run.binarySha256===binary&&run.sdkBindingSha256===sdk&&
    run.cleanup==='returned'&&run.exit===0&&run.result==='PASS'&&run.resourceHold===false&&
    feature.focusedU7.filter(r=>r.cumulative===run.cumulative||r.output===run.output).length===1&&
    safeFile(path.relative(root,run.output))&&path.resolve(run.output)===run.output,'unqualified resource run');
  const originals={};
  const record=file=>{
    const raw=bytes(run.output,file+'.json');
    originals[file]=digest(raw);
    return JSON.parse(raw);
  };
  const plan=record('plan'),owner=record('product-owner'),start=record('product-start'),exit=record('product-exit');
  if(binding){
    const input=file=>bytes(root,path.relative(root,path.join(run.output,'..',file)));
    const sealed=input('gate-binding.json');
    assert.equal(run.source.gateTree,binding.gateTree,'foreign resource gate');
    assert.equal(plan.inputs['gate-binding.json'],digest(sealed),'unsealed resource gate');
    assert.deepEqual(JSON.parse(sealed),binding,'different resource gate or deployed image');
    const raw=input('sealed.json'),manifest=JSON.parse(raw);
    assert.equal(run.probeSha256,digest(raw),'changed measurement seal');
    for(const name of ['gate-binding.json','reserve.py','review/preflight.json']){
      assert(manifest[name]===plan.inputs[name]&&manifest[name]===digest(input(name)),'changed measurement input '+name);
    }
    const pre=JSON.parse(input('review/preflight.json'));
    assert.deepEqual(pre.binding,binding,'different approved measurement');
    assert(pre.runtimeEligible===true&&message(pre.reviewer)&&message(pre.decision)&&pre.head===gate&&
      pre.tree===binding.gateTree&&pre.deploymentReview===binding.deployment&&pre.nextFocused===run.cumulative&&
      pre.currentFocused===run.cumulative-1&&pre.resourceOrdinal===run.number,'wrong measurement reservation');
  }
  assert(run.planSha256===originals.plan&&plan.kind==='copy'&&plan.image===image&&plan.source===source&&
    plan.sdk===sdk&&plan.binary===binary&&plan.inputs['kit/linux_cgroup_observation.py']===
    digest(bytes(projectRoot,'test/vms/linux_cgroup_observation.py')),'wrong Linux resource inputs');
  const pins=Object.fromEntries([...bytes(projectRoot,'test/vms/linux_cgroup_consumer.patch').toString()
    .matchAll(/^# sha256 (\S+) ([a-f0-9]{64})$/gm)].map(([,file,pin])=>[file,pin]));
  for(const file of ['actual.py','kit/observe.py','kit/storage.py','kit/smoke.py','kit/oracle4.py','kit/detail.py',
    ...(binding?['reserve.py']:[])])
    assert(hashPattern.test(pins[file]) && pins[file]===plan.inputs[file],'unbound Linux kit '+file);
  assert(owner.id===start.id&&owner.token===run.owner.token&&plan.token===owner.token&&
    start.at*1000>=Date.parse(run.startedAt)&&start.limit===180&&exit.seconds<=start.limit&&exit.code===0&&
    exit.state.ExitCode===0&&exit.state.Status==='exited'&&exit.state.OOMKilled===false&&exit.state.Running===false&&
    Date.parse(exit.state.StartedAt)>=Date.parse(run.startedAt)&&Date.parse(exit.state.FinishedAt)>=Date.parse(exit.state.StartedAt)&&
    Date.parse(exit.state.FinishedAt)<=Date.parse(run.finishedAt),'wrong Linux resource owner or return');
  assert.deepEqual(start.args.slice(-7),[image,'-B','/kit/storage.py','run','copy',plan.token,binary]);
  const returned=record('returned'),final=record('final-return'),exported=record('export');
  assert(run.reviewSha256===originals.returned&&returned.returned===true&&returned.result==='PASS'&&
    returned.review===run.independentReview&&final.token===owner.token&&final.containersAbsent&&final.volumeAbsent&&
    final.raw===run.archiveSha256&&exported.archive===run.archiveSha256&&hashPattern.test(exported.evidence),
    'unconfirmed Linux resource cleanup');
  const review=bytes(root,path.relative(root,returned.review)),r=JSON.parse(review);
  if(binding){
    assert.deepEqual(r.binding,binding,'unreviewed image reuse');
    const release=record('image-return');
    assert(release.token===owner.token&&message(release.token)&&release.gateHead===gate&&release.gateTree===binding.gateTree&&
      r.imageReturnSha256===originals['image-return']&&release.image===image&&
      release.archive===deployed.oci&&release.absent===true,'unconfirmed image return');
  }
  assert(digest(review)===returned.reviewSha256&&message(r.reviewer)&&r.source===commit&&r.tree===tree&&
    r.cumulative===run.cumulative&&r.returned===true&&r.result==='PASS'&&r.resourceHold===false&&r.oomKilled===false&&
    r.export.evidence===exported.evidence&&r.export.archive===exported.archive,'different resource review');
  const file=path.join(run.output,'evidence.tar');
  assert(fs.realpathSync(file)===file&&fs.statSync(file).isFile());
  // Python에서 원시 ns를 정수로 보존하고 기존 cgroup 판독기로 한 세대의 전 표본을 다시 검사한다.
  const measurements=JSON.parse(execFileSync('python3',['-IB','-c',
    'import json,runpy,sys; print(json.dumps(runpy.run_path(sys.argv[1])["read_resource_archive"](*sys.argv[2:])))',
    path.join(projectRoot,'test/vms/linux_cgroup_observation.py'),file,exported.evidence,owner.id,binary],
  {stdio:['ignore','pipe','pipe']}));
  return {cumulative:run.cumulative,archive:exported.evidence,review:returned.reviewSha256,originals,measurements};
}



// 배포별 기존 검토 원문과 원본 디렉터리를 기능 관측에 결속한다. 전체 승인 원장은 복사하지 않는다.
export function campaignPlatforms(privateRoot,candidate,retained){
  let mac=candidate,linux=candidate,link;
  if(retained){
    link=campaignOrigin(projectRoot,candidate);
    assert.deepEqual(link.source,retained.source);
    assert.equal(link.invocation,retained.invocation);
    // 배포 재사용은 성공한 원래 여정에만 적용한다. 새 이미지의 자원 관측은 그 이미지를 배포한 실행에서 읽는다.
    const feature=read(privateRoot,'v460-vms/VMS-ACCEPTANCE/feature-run.json');
    const rows=feature.acceptanceRuns;
    const origin=area=>rows.some(r=>r.area===area&&r.head===candidate.commit)?candidate:link.source;
    mac=origin('cleanMacOS');linux=origin('cleanLinux');
    for(const [area,owner] of [['cleanMacOS',mac],['cleanLinux',linux]])if(owner===link.source){
      assert.equal(campaignRun(feature,area,owner,null,
        file=>bytes(privateRoot,file)).evidence.sha256,link.deployments[area]);
    }
  }
  const pair=deploymentPair(privateRoot,mac,linux);
  const {result,feature,deployed}=pair;
  // 현행 예약이 있으면 그 최초 결과를 판독한다. 그 실패를 이전 측정으로 덮지 않는다.
  const reuse=linux.commit!==candidate.commit&&resourceRuns(feature,candidate.commit).length>0;
  if(!reuse && link?.resource && linux.commit===link.source.commit){
    result.resources=retainedResource(privateRoot,pair,link,candidate);
  }else result.resources=campaignResource(privateRoot,feature,linux,deployed,
    reuse?retainedImage(privateRoot,pair,linux,candidate):undefined);
  return result;
}

// 원래 안정화의 독립 영수증에서 Linux 관측을 꺼낸다. UI 제품, 실측 gate와 인수 후보를 구분한다.
function retainedResource(privateRoot,pair,link,candidate){
  const {publication,reviewSha256,receipt,equivalence,toolDiffSha256}=link.resource;
  const root=fs.realpathSync(projectRoot),snapshot=snapshotFor(root),id='VMS-ACCEPTANCE';
  const owner=at=>priorInputReviews(root,snapshot,at,snapshot.defs(at).filter(d=>d.id===id)).get(id);
  const target=owner(candidate.commit).reviewTarget;
  assert(message(equivalence) && /^[a-f0-9]{40}$/.test(publication) && hashPattern.test(reviewSha256) &&
    hashPattern.test(receipt),'missing independent resource equivalence');
  snapshot.ancestor(publication,target.base);
  const prior=owner(publication),gate={commit:prior.reviewTarget.candidate,tree:prior.reviewTarget.tree};
  const rawPath='test/fixtures/feature-reviews/'+reviewSha256+'.json';
  assert(prior.reviewed && !prior.executionTarget && !prior.inherited?.stabilization && prior.review===reviewSha256 &&
    prior.evidence.stabilization===receipt && !snapshot.tree(snapshot.parentOf(publication)).has(rawPath),
    'original resource approval required');
  assert.equal(digest(snapshot.git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff',
    '--ignore-submodules=none','-z',publication,target.candidate,'--')),toolDiffSha256,'unreviewed resource range');
  const delta=reviewedRunDelta(root,gate.commit,snapshot.head,registered(root,snapshot));
  for(const file of ['test/vms/linux_cgroup_consumer.patch','test/vms/linux_cgroup_observation.py'])
    assert(!delta.has(file),'changed Linux measurement input: '+file);
  // 자원 원본은 독립 인용된 당시의 안정화에 속한다. 후속 안정화와 같은 파일명을 써도 지문과 후보를 분리한다.
  const directory=fs.realpathSync(process.env.MEDIA_SERVER_VALIDATION_RESOURCE_EVIDENCE_ROOT ??
    process.env.MEDIA_SERVER_VALIDATION_STABILIZATION_EVIDENCE_ROOT ??
    process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT);
  const raw=bytes(directory,id+'/stabilization.json');
  assert.equal(digest(raw),receipt,'wrong original resource receipt');
  const row=JSON.parse(raw);
  assert(row.id===id && row.area==='stabilization' && row.commit===gate.commit && row.tree===gate.tree &&
    row.result==='PASS' && row.cleanup==='PASS' && !row.firstFailure && row.mode==='actual-product' && row.fixture===false);
  const data=bytes(directory,row.observations.file);
  assert.equal(digest(data),row.observations.sha256);
  const original=JSON.parse(data);
  assert(original.invocationId===row.invocationId && original.featureId===id && original.area===row.area);
  const binding=retainedImage(privateRoot,pair,link.source,gate);
  const resource=campaignResource(privateRoot,pair.feature,link.source,pair.deployed,binding);
  assert.deepEqual(resource,original.deployments.resources,'different original resource measurement');
  assert.equal(original.deployments.cleanLinux.review,binding.deployment);
  return resource;
}

function deploymentPair(privateRoot,mac,linux,active120){
  let linuxReview;
  const readFile=file=>bytes(privateRoot,file);
  const feature=JSON.parse(readFile('v460-vms/VMS-ACCEPTANCE/feature-run.json'));
  const result={};
  const readers=['cleanMacOS','cleanLinux'].map(area=>{
    const origin=area==='cleanMacOS'?mac:linux;
    if(!origin)return null;
    const row=campaignRun(feature,area,origin,null,readFile,undefined,active120);
    const raw=readFile(row.evidence.path),review=JSON.parse(raw);
    assert(digest(raw)===row.evidence.sha256&&review.run===row.run&&review.head===row.head&&review.tree===row.tree&&
      review.decision==='PASS'&&message(review.reviewer)&&review.cleanup==='PASS','missing deployment review '+area);
    const root=review.directory;
    if(area==='cleanLinux')linuxReview=review;
    assert(safeFile(root)&&root.startsWith('v460-vms/VMS-ACCEPTANCE/'),'foreign deployment');
    const originals={};
    result[area]={run:row.run,review:row.evidence.sha256,scope:row.scopeSha256,originals};
    return file=>{
      assert(safeFile(file));
      const raw=readFile(root+'/'+file);
      originals[file]=digest(raw);
      assert.equal(originals[file],review.evidence[file],'deployment original changed '+file);
      if(file.endsWith('.start')||file.endsWith('.end')){
        const time=JSON.parse(raw).time*1000;
        assert(time>=Date.parse(row.started)&&time<=Date.parse(row.ended)+1,'wrong deployment generation');
      }
      return raw;
    };
  });
  const deployed=compareDeployments(mac??linux,linux,...readers);
  return {result,feature,deployed,linuxReview};
}


export function verifyCampaignDuration(definitions,mappings) {
  const required=definitions.filter(d=>d.areas.includes('120min')).map(d=>d.id).sort();
  const rows=index(mappings,'120 minute mapping');
  const supplied=[...rows.values()].filter(r=>r.longrun120===true).map(r=>r.id).sort();
  assert.deepEqual(supplied,required,'campaign 120 minute selection differs');
  return required;
}

export function compareLongrunApproval(identity, claimBytes, scopeBytes, candidate) {
  assert.equal(identity.suite,'server-120');
  assert.equal(identity.approvalSha256,digest(claimBytes),'120 minute approval seal differs');
  assert.equal(identity.scopeSha256,digest(scopeBytes),'120 minute scope seal differs');
  const claim=JSON.parse(claimBytes), scope=JSON.parse(scopeBytes);
  const {approval,reservation}=claim;
  assert.equal(claim.invocationId,identity.id,'120 minute invocation differs');
  assert(message(claim.unit) && message(approval.decision) && approval.decision===reservation.approval &&
    message(reservation.run) && message(reservation.plan) && reservation.status==='reserved' &&
    Number.isSafeInteger(reservation.number) && reservation.number>0 && Number.isSafeInteger(approval.cap) &&
    reservation.number<=approval.cap && Date.parse(approval.at)<=Date.parse(reservation.started),
    'invalid 120 minute approval or reservation');
  assert.equal(scope.schema,'media-server.validation-scope.v1');
  assert.equal(scope.candidate,candidate,'120 minute scope candidate differs');
  const {tree,ref,head,inspectionCommit,base:releaseBase}=scope.release;
  assert(head===candidate && inspectionCommit===candidate && /^refs\/heads\/.+/.test(ref) &&
    [candidate,tree,releaseBase,scope.base].every(value=>/^[a-f0-9]{40}$/.test(value)),'invalid 120 minute source');
  assert.deepEqual(scope.approval120,{minutes:120,base:scope.base,candidate,tree,ref,releaseBase,
    scopeSha256:digest(JSON.stringify({...scope,approval120:null}))},'120 minute scope approval differs');
  for (const item of [approval,reservation]) {
    assert(item.area==='120min' && item.head===candidate && item.tree===tree && item.ref===ref &&
      item.scopeSha256===identity.scopeSha256,'120 minute reservation differs');
  }
  return {candidate,tree,scopeDigest:digest(JSON.stringify(scope)),
    approvalSha256:identity.approvalSha256,scopeSha256:identity.scopeSha256};
}

// execution-finish는 감독 원본을 먼저 확정한다. 이후 생성하는 기능 영수증은 그 종료 지문을 바꿀 수 없다.
function compareLongrunCompletion(privateRoot,claim,receipt,producer) {
  const feature=read(privateRoot,claim.featureFile);
  const {reservation,approval,invocationId}=claim;
  assert.equal(feature.feature,claim.unit,'foreign 120 minute ledger');
  const decisions=feature.executionApprovals.filter(item=>item.area==='120min' && item.decision===approval.decision);
  assert.deepEqual(decisions,[approval],'original 120 minute decision differs');
  const matches=feature.acceptanceRuns.filter(row=>row.run===reservation.run || row.invocation===invocationId ||
    (row.area==='120min' && row.number===reservation.number));
  assert.equal(matches.length,1,'missing or duplicate 120 minute completion');
  const [row]=matches;
  for (const [key,value] of Object.entries(reservation)) {
    if (key!=='status') assert.deepEqual(row[key],value,'120 minute reservation changed: '+key);
  }
  assert(row.invocation===invocationId && row.status==='collected' && row.cleanup==='returned' &&
    !row.resourceHold && !row.firstFailure && feature.ownedRun!==row.run &&
    Date.parse(producer.runStartedAt)<=Date.parse(producer.runEndedAt) &&
    Date.parse(producer.runEndedAt)<=Date.parse(row.ended),'120 minute execution not closed');
  assert.deepEqual(validateRunnerWindow(producer,120,{reservation:row}),[]);
  const proof=row.evidence;
  assert(proof.invocation===invocationId && proof.status==='collected' && proof.cleanup==='returned' &&
    proof.sourceVerified===true && proof.firstFailure===null,'ineligible 120 minute completion');
  assert.equal(proof.identitySha256,receipt.identity.sha256,'completed identity differs');
  assert.equal(proof.summarySha256,receipt.summary.sha256,'completed summary differs');
  assert.equal(proof.sha256,receipt.outcome.sha256,'completed outcome differs');
}

function compareLongrunDispatch(root,receipt,outcome,producer,originals,runner,privateRoot) {
  const identityBytes=bytes(root,receipt.identity.file);
  assert.equal(digest(identityBytes),receipt.identity.sha256);
  const identity=JSON.parse(identityBytes);
  assert.equal(identity.id,receipt.invocationId);
  const claim=bytes(root,receipt.approval.file);
  assert.notEqual(receipt.approval.file,path.join(path.dirname(receipt.summary.file),'approval-120.json'));
  assert.equal(digest(claim),receipt.approval.sha256);
  assert(claim.equals(originals.get('approval-120.json')),'independent approval differs');
  const approved=compareLongrunApproval(identity,claim,originals.get('scope-120.json'),receipt.commit);
  const {work,unit,approval,reservation}=JSON.parse(claim);
  assert(message(work),'missing approved work');
  const branch=approval.ref.slice('refs/heads/'.length);
  const key=digest(JSON.stringify([work,unit,reservation.run]));
  const original=path.join('development-units',digest(branch),'approval-120-'+key+'.json');
  assert.equal(identity.approvalFile,original,'foreign approval path');
  assert(bytes(privateRoot,original).equals(claim),'original reservation differs');
  compareLongrunCompletion(privateRoot,JSON.parse(claim),receipt,producer);
  for (const [ref,record] of [[receipt.outcome,outcome],[receipt.summary,producer]]) {
    const raw=bytes(root,ref.file);
    assert.equal(digest(raw),ref.sha256,'completed 120 minute artifact changed');
    assert.deepEqual(readRunnerSummary(raw),record,'foreign 120 minute artifact');
  }
  const auth=producer.authorization;
  assert(['direct-user-entrypoint-120','explicit-120-minute-commit'].includes(auth.source));
  for (const [key,value] of Object.entries(approved)) assert.equal(auth[key],value,'120 minute authority differs: '+key);
  assert.equal(auth.tree,receipt.tree);
  assert.equal(producer.sourceProvenance.commitSha,receipt.commit);
  assert.equal(producer.sourceProvenance.worktreeClean,true);
  assert.equal(producer.sourceProvenance.branch,branch);
  assert(Date.parse(reservation.started)<=Date.parse(producer.runStartedAt));
  assert.equal(identity.output,producer.outputDir);
  const dispatch=originals.get('dispatch-120.json');
  assert.equal(digest(dispatch),producer.dispatchSha256,'120 minute dispatch seal differs');
  assert.equal(receipt.configuration,producer.dispatchSha256,'120 minute configuration differs');
  assert.match(runner,hashPattern);
  const {settingsSha256,...observed}=JSON.parse(dispatch);
  assert.match(settingsSha256,hashPattern);
  assert.deepEqual(observed,{invocationId:receipt.invocationId,authorization:auth,
    command:producer.command,ports:producer.ports,runner,binary:receipt.binary,sdk:receipt.sdk},
    '120 minute dispatch identity differs');
}

// 같은 영역은 한 실행만 허용한다. 지문을 확인한 바이트만 이번 판독 동안 공유한다.
// 저장 디렉터리 전체 봉인과 제품 실측으로 인용할 파일의 집합은 서로 다르다.
export function storageMeasurements({hashes,cycles,recoveryFixtures}) {
  const names=['trace','events.jsonl','final.json','storage-256.json','storage-2.json','post-256.json','post-2.json'];
  assert(Number.isSafeInteger(cycles) && cycles>0 && cycles<=Object.keys(hashes).length);
  for(let i=1;i<=cycles;i++) names.push('idle-'+i+'.json');
  const ids=Object.keys(hashes).filter(k=>/^event-storage-recovery-evtpost-\d+-\d+$/.test(k));
  assert(ids.length>0 && ids.length===recoveryFixtures);
  for(const id of ids) {
    assert(hashPattern.test(hashes[id+'.case']) && hashPattern.test(hashes[id]));
    names.push(id+'.status.json',id+'.records.json');
  }
  return names.map(name=>{
    assert(Object.hasOwn(hashes,name) && hashPattern.test(hashes[name]),'missing storage coordinate: '+name);
    return [name,hashes[name]];
  });
}

// TAP의 미실행 지시자와 중복 결과가 필수 검사로 읽히지 않도록 실제 한 줄 전체를 비교한다.
export function requireExecutedTap(lines,title) {
  const cases=lines.filter(line=>/^(?:not )?ok [0-9]+ - /.test(line))
    .map(line=>line.replace(/^(not )?ok [0-9]+ - /,'$1'))
    .filter(name=>name.replace(/^not /,'').split(/\s+#/)[0]===title);
  assert.deepEqual(cases,[title],'missing, repeated or unexecuted contract '+title);
}

// 기능 영수증과 별도로 안정화에서 실제 생성한 공통 반례를 한 번 판독한다.
// 로그만으로 화면 조작, 실제 POST 전달, 연속 부하나 후속 독립 결정을 승인하지 않는다.
// #54가 같은 실행의 선행 정적 검사를 다시 실행하지 않도록 원래 명령과 봉인 로그를 연결한다.
export function sharedSourceChecks(gates,read){
  const result={};
  for(const id of ['v390-onvif-credential-provider-status','v390-backup-recovery-handoff-validation','v390-conditional-field-ai-decisions']){
    const matches=gates.filter(row=>row.id===id);
    const row=matches[0],command='verify-'+id;
    assert(matches.length===1 && row.command==='./server.sh '+command &&
      ['PASS','FAIL'].includes(row.status) && row.actualExitCode===row.exitCode && !row.signal && !row.error &&
      (row.exitCode===0)===(row.status==='PASS') && path.basename(row.logPath).endsWith('-'+id+'.log'),
      'missing prior source check: '+id);
    const raw=read(row.logPath);
    assert(raw.length,'empty source check: '+id);
    result[command]={logPath:row.logPath,sha256:digest(raw),exit:row.exitCode};
  }
  return result;
}

function verifyRetryReadback(lines){
  const retry=lines.filter(line=>line.startsWith('retry-readback '));
  assert.deepEqual(retry.slice(1),['0 250','8 60000','2 750','8 250','0 60000'].map((v,i)=>'retry-readback '+(i+1)+' '+v),
    'missing retry configuration boundaries');
  assert.equal(retry[0],'retry-readback 0 3 2000','missing retry defaults');
}

export function verifyCampaignMeasurements(gates,files,read) {
  const lines=id=>{
    const matches=gates.filter(row=>row.id===id);
    assert(matches.length===1 && matches[0].status==='PASS' && matches[0].exitCode===0,'missing gate '+id);
    const name=path.basename(matches[0].logPath);
    const paths=[...files.keys()].filter(file=>path.basename(file)===name);
    assert(paths.length===1 && /^feature-gates-\d+-/.test(name) && name.endsWith('-'+id+'.log'));
    const bytes=read(paths[0]);
    assert.equal(digest(bytes),files.get(paths[0]));
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes).split(/\r?\n/);
  };
  const sourceLines=lines('ops-source-registry-api');
  const window=sourceLines.filter(line=>line.startsWith('{"roleWindow":')).map(line=>JSON.parse(line));
  assert(window[0]?.roleWindow==='before' && window.at(-1)?.roleWindow==='after' &&
    window.at(-1).sample.files['events.jsonl']===window[0].sample.files['events.jsonl'],'wrong publication ledger window');
  const responses=window.filter(row=>row.roleWindow==='response' && row.sample.role==='operator' &&
    row.sample.route==='/ops/api/events/reviews');
  assert.equal(responses.length,1,'missing operator publication read');
  const observed=responses[0].sample;
  verifyUnpublishedMedia('source-proof-1',observed.publication,window[0].sample.files['events.jsonl']);
  assert(observed.publication.returned && observed.method==='GET' && observed.status===200 &&
    observed.exposed===false,'unreturned or invalid operator publication response');
  assert.equal(observed.publication.bodySha256,observed.sha256,'wrong registration media response');
  const event=observed.models.records.selected.find(row=>row.event.eventId==='source-proof-1')?.event;
  assert.equal(event?.updateTime,observed.publication.time,'wrong registration media clock');
  const shared=sharedSourceChecks(gates,log=>{
    const matches=[...files.keys()].filter(file=>path.basename(file)===path.basename(log));
    assert.equal(matches.length,1);
    return read(matches[0]);
  });
  // 이전 실행은 #54의 별도 실제 종료와 stdout을 남겼다. 새 경로는 같은 실행의 원본 지문을 남긴다.
  for(const [command,ref] of Object.entries(shared)){
    const rows=sourceLines.filter(line=>line.startsWith('{"command":"'+command+'"')).map(line=>JSON.parse(line));
    assert.equal(rows.length,1);
    if(Object.hasOwn(rows[0],'shared'))assert.deepEqual(rows[0],{command,shared:ref});
    else assert(rows[0].exit===0 && !rows[0].signal && message(rows[0].stdout),'missing legacy child output');
  }
  const deliveries=sourceLines.filter(line=>line.startsWith('{"managedPost":'));
  assert.equal(deliveries.length,1);
  managedDelivery(JSON.parse(deliveries[0]).managedPost,files,read);
  checkDispatcherLimits(lines('v390-event-post-application-boundary').join('\n'));
  verifyRetryReadback(lines('v390-event-storage-application-boundary'));
  readDurationRejection(lines('longrun-rejection-contract'));
  const ui=lines('vms-ui-boundary-contracts');
  requireExecutedTap(ui,'canonical source reliability context and event ownership');
  requireExecutedTap(ui,'supplement reads the owned incident and rejects drift, exposure and missing boundary flags');
  for(const title of [
    'queued translation respects ko → en','queued translation respects en → ko',
    'one invalid entry rejects the batch and identifies the item without echoing it',
    'only a complete, unambiguous server observation from this ICE generation qualifies',
    'a private prflx address requires the reverse server pair and advertised endpoint',
    'empty polls and per-media completion preserve surrounding candidates',
    'edit invalidates pending confirmation','package mismatch, read-only, mismatched draft PTS and foreign result cannot authorize actions',
    'implicit type, nested trigger geometry, disabled flags and independent targets survive editing',
    'shared timeline reader retains original and subsequent consumers at each change parent',
    '이벤트 우선, 원본 대체, 명시한 원본, 장면 원본을 구별한다',
    '다른 결과와 잘못된 주소·시각은 재생 전에 거부한다',
    '실제 이동과 데이터가 모두 필요하며 반환 뒤 늦은 이벤트는 무시한다',
    '파일 시작, 첫 프레임, 범위 밖과 한 프레임 초과를 구분한다',
    '첫 신호의 기한과 실제 종료를 함께 판정한다'
  ]) requireExecutedTap(ui,title);
  const archive=lines('storage-application-contracts');
  for(const claim of ['original selection is not a search filter','invalid original selection rejected',
    'evidence rejects playback selection','missing original does not substitute an available event clip',
    'preferred event resolves current file presentation target','LP25-T03 invalid fractional mapping',
    'LP25-T07 corrupt output','LP25-T07 reopen exact group IDs',
    'LOC18 no timeline fallback for unproven locations','missing file cannot satisfy an earlier transfer',
    'replacement cannot satisfy an earlier transfer','timeline without supported file evidence has no seek target',
    'revoked channel cannot retain or acquire media','D3B-08 실제 tombstone 출력 deleted 보존']) {
    assert(archive.some(line=>line.startsWith('[pass] '+claim)),'missing storage condition '+claim);
  }
  verifyEventStorage(archive);
}

export function verifyEventStorage(archive) {
  const one=archive.filter(line=>line.startsWith('storage-series '));
  assert.equal(one.length,1);
  const series=JSON.parse(one[0].slice(15));
  for(const [key,name] of Object.entries({eventFrame:'absent.snapshot.json',bboxCrop:'absent.bbox-crop.json',
    temporalContext:'absent.clip.json',evidenceManifest:''})){
    assert.deepEqual(series.missingReferences[key],{available:false,exists:false,path:name});
  }
  const events=archive.filter(line=>line.startsWith('storage-event ')).map(line=>JSON.parse(line.slice(14)));
  assertStorageSeries({...series,events});
}

export function readOfficialArea(root, receipt, outcome, producer, runner, privateRoot, campaign) {
  const seal=outcome.areaEvidence;
  for (const key of ['binary','sdk','platform','configuration']) {
    assert.equal(seal[key],receipt[key],'official environment differs: '+key);
  }
  const dir=path.dirname(receipt.summary.file);
  assert.equal(path.basename(receipt.summary.file),'summary.json');
  const files=new Map(Object.entries(seal.files));
  assert(files.size,'missing sealed files');
  const originals=new Map();
  for (const [file,sha] of files) {
    assert(safeFile(file) && hashPattern.test(sha),'invalid sealed file');
    const raw=bytes(root,path.join(dir,file));
    assert.equal(digest(raw),sha,'sealed file differs: '+file);
    originals.set(file,raw);
  }
  const predev=receipt.area==='stabilization' ? null : JSON.parse(originals.get('predev-summary.json'));
  compareArea(receipt,outcome,producer,predev);
  if (receipt.area==='120min') {
    compareLongrunDispatch(root,receipt,outcome,producer,originals,runner,privateRoot);
    if (campaign)verifyCampaignDuration(campaign,JSON.parse(originals.get('scope-120.json')).features);
    for (const file of ['approval-120.json','scope-120.json','dispatch-120.json']) files.delete(file);
  }
  if (predev) verifyStorageEvidence(path.join(root,dir,"storage"),producer.storageEvidence);
  let roles;
  if (!predev && campaign) {
    verifyCampaignMeasurements(producer.stages[2].checks,files,file=>originals.get(file));
    const matching=[...files.keys()].filter(file=>/^feature-gates-\d+-ops-source-registry-api\.log$/.test(path.basename(file)));
    assert.equal(matching.length,1);
    const [file]=matching;
    roles=roleCoordinates(file,files.get(file),originals.get(file),campaign);
  }
  if (!predev) assert.equal(producer.uiBuildBinding.buildSha256,seal.binary,'stabilization build differs');
  // 사전 요약의 요청값·단계명만 인용해서는 제품 관측이 되지 않는다.
  files.delete('predev-summary.json');
  // compareArea가 감독 원본과 위임 원장을 대조한 다음에만 제한된 보조 인용을 허용한다.
  const raw=bytes(root,receipt.summary.file);
  assert(digest(raw)===receipt.summary.sha256,'supervisor measurement digest differs');
  assert.deepEqual(readRunnerSummary(raw),producer,'supervisor content differs');
  assert(!files.has('summary.json'),'supervisor summary is not a gate measurement');
  // 저장 원본은 별도 하위 디렉터리에 있고 검증한 summary에 해시가 있다.
  // 구조화된 측정과 순서 원본만 지연 로드한다. 제품 로그나 임의 파일은 인용하지 않는다.
  const storage=new Map();
  if (predev) for (const [name,sha] of storageMeasurements(producer.storageEvidence)) {
    const file='storage/'+name;
    assert(hashPattern.test(sha) && !files.has(file),'duplicate or invalid storage source');
    storage.set(file,sha);
    files.set(file,sha);
  }
  const read=file=>{
    if (!originals.has(file) && storage.has(file)) {
      const raw=bytes(root,path.join(dir,file));
      assert.equal(digest(raw),storage.get(file),'storage changed after seal');
      originals.set(file,raw);
    }
    return originals.get(file);
  };
  // 제품 로그는 임의의 성공 근거로 노출하지 않는다. 30분 주 서버에서 트랙 시작과 송신 거부만 투영한다.
  const videoStarts=(kind='videoStarts')=>{
    assert(predev && receipt.area==='30min','unexpected video track source');
    const log=bytes(root,path.join(dir,'storage','product-256.log'));
    assert.equal(digest(log),producer.storageEvidence.hashes['product-256.log'],'product log changed after seal');
    const operator=loadOperator('./managed_api_observations.mjs');
    return kind==='writeErrors'?operator.metadataWriteErrors(log):operator.videoStarts(log);
  };
  return {files,read,roles,supervision:{area:receipt.area,sha256:receipt.summary.sha256,raw,videoStarts}};
}

// 다른 영역의 직접 관측은 독립 검토된 영수증을 모두 확인한 뒤 연결한다.
// 이 연결은 해당 영역의 필수 실측이나 실행 중에만 확인할 수 있는 조건을 대신하지 않는다.
export function compareSupplement(link, qualified) {
  const target=qualified.get(link.id+'/'+link.area);
  assert(target && target.sha256===link.observationsSha256,'unqualified supplemental observations');
  assert(['normal','error','boundary'].includes(link.kind) && message(link.reason),
    'missing supplemental condition or applicability');
  assert.equal(link.observed,target.checks[link.kind].observed,'supplemental observation differs');
}

// 공식 영역의 실측과 다른 역할·조작의 보조 근거를 구분한다. 같은 후보의 종료된
// 묶음에서만 직접 관측을 읽고, 요약만 같거나 선택 진단만 있는 경우에는 거부한다.
const registryRules=new Set(['RULE-099','SAFE-013']);
const registryMedia = new Map([...Array.from(registryRules,id=>[id,'SRC-022']),['MEDIA-004','SRC-005'],['MEDIA-009','SRC-005'],['MEDIA-010','SRC-004']]);
const directActions = new Map([
  ['AUTH-011',['VMS-USERS','VMS-USERS-ACCESS']],
  ['CLIENT-026',['VMS-USERS','VMS-USERS-ACCESS']],
  ['MEDIA-003',['SRC-004','SRC-004']],
  ...Array.from(registryMedia,([id,owner])=>[id,[owner,owner]]),
]);

function verifyUsersDirect(id,row,raw,pid,invocationId) {
  const sealed=JSON.parse(raw);
  assert(sealed.schema==='media-server.users-direct.v1' && sealed.invocationId===invocationId &&
    sealed.serverPid===pid && sealed.action===row.id && !sealed.incomplete,'wrong users run');
  const sample=sealed.features[id];
  for (const kind of ['normal','error','boundary']) assert.deepEqual(sample[kind],row[kind].direct[id]);
  const http=(value,role,route,status,method='GET')=>{
    assert(value.method===method && value.role===role && value.route===route && value.status===status &&
      hashPattern.test(value.sha256) && Number.isSafeInteger(value.bytes) && value.bytes>0,'direct response differs');
  };
  const ordered=(...values)=>values.forEach(({atMs,sequence},i)=>{
    assert(Number.isFinite(atMs) && Number.isSafeInteger(sequence) && sequence>0 &&
      (!i || (sequence>values[i-1].sequence && atMs>=values[i-1].atMs)),'stale direct response');
  });
  const {normal,error,boundary}=sample;
  if (id==='AUTH-011') {
    const {issuance,stored,accepted}=normal;
    const {pending,used}=boundary;
    http(issuance,'admin','/ops/api/access-requests/{id}/approve',200,'POST');
    assert(accepted===302 && stored.targetCount===0 && stored.rawPresent===false &&
      ['argon2id','argon2i'].includes(stored.algorithm) && hashPattern.test(stored.sha256) &&
      hashPattern.test(stored.inviteRef) && stored.bytes>0,'invalid invitation storage');
    http(error.invalid,'anonymous','/invite/setup',401,'POST');
    assert.deepEqual(error.before,stored);
    assert.deepEqual({...error.after,sequence:stored.sequence,atMs:stored.atMs},stored);
    for (const list of [pending,used]) {
      http(list,'admin','/ops/api/invites',200);
      assert(list.inviteRef===stored.inviteRef && list.rawPresent===false && list.hashPresent===false);
    }
    assert(pending.used===false && used.used===true);
    ordered(issuance,pending,stored,error.invalid,error.after,used);
    return;
  }
  const {input,principal,before}=normal;
  const {asset,after,returned}=boundary;
  const {viewId,otherViewId,eventId,time}=input;
  const route=view=>'/client/api/views/'+encodeURIComponent(view)+'/events/search?q=event%3Apresence&limit=1';
  assert(viewId && otherViewId && viewId!==otherViewId && eventId==='users-scoped-'+invocationId &&
    input.sourceId && hashPattern.test(input.eventSha256) && Number.isFinite(time),'unbound search input');
  http(principal,'integrator','/auth/whoami',200);
  assert.deepEqual([...principal.scopes].sort(),['event:read:'+viewId,'metadata:read:'+viewId]);
  http(error.anonymous,'anonymous',route(viewId),401);
  http(error.viewer,'viewer',route(viewId),403);
  http(error.crossView,'integrator',route(otherViewId),403);
  assert.equal(error.crossView.error,'event:read scope required');
  assert.deepEqual(boundary.before,before);
  for (const result of [before,after]) {
    http(result,'integrator',route(viewId),200);
    assert(result.schema==='media-server.integrator.scoped-event-search.v1' &&
      result.scope==='event:read:'+viewId && result.hitCount===1);
    const hidden=['modelProviderDependency','runtimeProviderCallPerformed','vectorSearchPerformed',
      'sourceUrlIncluded','rawEvidenceIncluded','debugMaterialIncluded','providerMaterialIncluded','featureProvenanceIncluded',
      'internalEvidenceIncluded','encodedClipPathIncluded','ruleEditorIncluded','actionControlsIncluded','eventPostPayloadChanged',
      'webrtcDataChannelSchemaChanged','sseMetadataSchemaChanged','wsMetadataSchemaChanged','rtspOrWebrtcMediaPathChanged'];
    assert.deepEqual(result.disclosure,{
      keys:['ok','schema','status','route','role','integratorOnly','publishedViewScoped','scopeGate','scope','query',
        'limit','offset','searchDslValid','rejectionReason','featureSearchIndexBacked','indexedEntries',
        ...hidden,'view','storage','hitCount','results'].sort(),
      viewKeys:['viewId','displayName','sourceId','sourceDisplayName','sourceKind','sourceTags','ownerGroup',
        'showDashboard','showEvents','showMetadataSummary'].sort(),
      viewId,sourceId:input.sourceId,storage:{provided:true,storageEnabled:true,hasMore:false,error:''},
      flags:Object.fromEntries(hidden.map(key=>[key,false])),
    },'scoped disclosure differs');
    assert.deepEqual(result.result,{eventId,viewId,digest:{digestId:'integrator-event-1',
      summaryText:'person / presence / ended',eventType:'presence',status:'ended',severity:'normal',
      timelineHint:'ended event',time}});
  }
  http(asset,'admin',asset.route,200);
  assert(/^\/ops\/assets\/vms\/ops-[\w-]+\.js$/.test(asset.route) && before.sha256===after.sha256);
  http(returned,'anonymous','/auth/whoami',401);
  ordered(error.anonymous,error.viewer,principal,error.crossView,before,asset,after,returned);
}

// 공식 화면은 진입과 비변경, 안정화는 비활성 레지스트리, 전체 채널은 같은 규칙의 거부·허용을
// 관측한다. 제공된 보조 지문의 비교 외에 각 단계의 필수 연결이 실제로 있는지도 확인한다.
// 집중의 native-sdk와 공식 환경 지문은 각자의 빌드에서 검증한다. 서로 다른 형식을 강제로 같게 만들지 않는다.
// 최초 독립 판정이 가리키는 실행만 받는다. 실행 후 게시된 변경과 인수 대상은 다른 Git 객체다.
function campaignOrigin(root,acceptance){
  root=fs.realpathSync(root);
  const snapshot=snapshotFor(root),{git}=snapshot;
  const target=acceptance.commit;
  assert(/^[0-9a-f]{40}$/.test(target)&&git('rev-parse',target+'^{tree}').toString().trim()===acceptance.tree,
    'wrong acceptance tree');
  snapshot.ancestor(target,snapshot.head);
  const definitions=snapshot.defs(target);
  const approval=priorInputReviews(root,snapshot,target,definitions.filter(d=>d.id==='VMS-ACCEPTANCE')).get('VMS-ACCEPTANCE');
  const link=approval?.campaign;
  assert(approval?.reviewed && !approval.executionTarget && message(link?.equivalence),'missing independent campaign equivalence');
  const {publication,source,reviewSha256,invocation}=link;
  assert([publication,source.commit,source.tree].every(id=>/^[a-f0-9]{40}$/.test(id)) &&
    hashPattern.test(reviewSha256) && /^[a-f0-9]{32}$/.test(invocation),'unbound campaign origin');
  snapshot.ancestor(source.commit,publication);
  snapshot.ancestor(publication,approval.reviewTarget.base);
  const diff=git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff','--ignore-submodules=none','-z',
    publication,approval.reviewTarget.candidate,'--');
  assert.equal(digest(diff),link.toolDiffSha256,'unreviewed campaign range');
  const rawPath='test/fixtures/feature-reviews/'+reviewSha256+'.json';
  assert.equal(digest(git('show',publication+':'+rawPath)),reviewSha256);
  assert(!snapshot.tree(snapshot.parentOf(publication)).has(rawPath),'indirect campaign publication');
  assert.equal(git('rev-parse',source.commit+'^{tree}').toString().trim(),source.tree);
  reviewedRunDelta(root,source.commit,snapshot.head,registered(root,snapshot));
  return link;
}

// 이 판독 안에서 원본으로 확인한 영수증만 서로 다른 동등 후보를 연결할 수 있다.
// 실행 당시 SHA, 세대, 주 조작·동일 세션 비교에는 이 대응을 적용하지 않는다.
const admittedReceipts=new WeakMap();
function equivalentReceipts(a,b){
  const group=admittedReceipts.get(a);
  return a.commit===b.commit && a.tree===b.tree || group!==undefined && group===admittedReceipts.get(b);
}

function supportedReceipt(receipt,other){
  if(receipt.commit===other.commit && receipt.tree===other.tree)return true;
  if(other.area!=='actual-ui')return false;
  const source=campaignOrigin(projectRoot,receipt);
  if(other.commit!==source.source.commit || other.tree!==source.source.tree)return false;
  const decision=currentRegistry(projectRoot).find(f=>f.id===other.id);
  const dir=process.env.MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT??process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
  const data=bytes(fs.realpathSync(dir),executionRequirement(decision,other.area).file);
  assert(decision.reviewed && decision.inherited[other.area]?.publication===source.publication &&
    decision.evidence[other.area]===digest(data),'unreviewed supporting observation');
  assert.deepEqual(other,JSON.parse(data));
  return true;
}

// 예약 계획과 최종 판정이 같은 전용 실행의 지도와 반환을 소비한다.
// 과거 실측을 새 예약으로 쓰거나 신규 실행의 사전 승인으로 사용할 수 없다.
export function retainedCampaign(root,candidate,uiRoot,claimIds,active120,focusedReturn){
  root=fs.realpathSync(root);
  return withRegistrySnapshot(root,()=>{
    const snapshot=snapshotFor(root);
    const acceptance={commit:candidate,tree:snapshot.git('rev-parse',candidate+'^{tree}').toString().trim()};
    const link=campaignOrigin(root,acceptance);
    if(active120)assert(active120.reservation.head===candidate && active120.reservation.tree===acceptance.tree,
      'foreign reservation candidate');
    const {source,publication,reviewSha256,invocation,focused,plan,approval,visual,deployments}=link;
    const privateRoot=path.join(root,'.media_server.test');
    const file=name=>bytes(privateRoot,name);
    const feature=JSON.parse(file('v460-vms/VMS-ACCEPTANCE/feature-run.json'));
    const requested=new Set(claimIds??['actual-ui',...Object.keys(focused)]);
    if(focusedReturn){
      const active=focusedReturns.get(focusedReturn);
      assert(!active120 && active?.root===root && !requested.has(active.mode),'foreign focused return');
      assert.deepEqual(active.source,acceptance);
      assert.deepEqual(active.feature,feature,'focused owner changed');
    }
    const replay=focusedReturn??active120;
    const accepted={source,publication,reviewSha256,invocation,acceptance,plan,approval,deployments:{},focused:{}};
    const needed=Object.keys(focused).filter(mode=>requested.has(mode));
    const platforms=['cleanMacOS','cleanLinux'].filter(area=>requested.has(area));
    if(requested.has('linux-resource')){
      assert(link.resource && !resourceRuns(feature,acceptance.commit).length &&
        !feature.acceptanceRuns.some(r=>r.area==='cleanLinux' && r.head===acceptance.commit),
        'resource reservation supersedes origin');
      const pair=deploymentPair(privateRoot,null,source,replay);
      assert.equal(pair.result.cleanLinux.review,deployments.cleanLinux);
      accepted.resource=retainedResource(privateRoot,pair,link,acceptance);
      const original=feature.focusedU7.find(run=>run.cumulative===accepted.resource.cumulative);
      const {gateHead,gateTree}=original.source;
      const {publication,reviewSha256,receipt}=link.resource;
      accepted.resourceOrigin={gateHead,gateTree,publication,reviewSha256,receipt,
        cumulative:original.cumulative,number:original.number,planSha256:original.planSha256,probeSha256:original.probeSha256};
    }
    assert(requested.size===needed.length+platforms.length+Number(requested.has('actual-ui'))+
      Number(requested.has('linux-resource')) && requested.size,
      'unknown evidence claim');
    if(platforms.length){
      const previous=deploymentPair(privateRoot,requested.has('cleanMacOS')?source:null,requested.has('cleanLinux')?source:null,replay);
      for(const area of platforms){
        assert.equal(previous.result[area].review,deployments[area]);
        accepted.deployments[area]=deployments[area];
      }
      if(requested.has('cleanLinux')&&source.commit!==acceptance.commit)
        accepted.linuxImage=retainedImage(privateRoot,previous,source,acceptance);
    }
    if(!needed.length && !requested.has('actual-ui'))return accepted;
    // 공식 자식이 새 증거 루트만 받는 경우 최초 원장의 승인·지도·계획으로 위치를 찾는다.
    if(!uiRoot){
      const roots=new Set(feature.finalAcceptanceFocused.filter(row=>row.plan===plan && row.approval===approval &&
        row.source?.commit===source.commit && focused[row.mode]?.map===row.map).map(row=>path.dirname(row.output)));
      assert.equal(roots.size,1,'missing or ambiguous original root');
      [uiRoot]=roots;
    }
    const ui=fs.realpathSync(uiRoot);
    assert.equal(path.resolve(uiRoot),ui,'redirected UI evidence');
    assert.equal(path.dirname(ui),path.join(privateRoot,'v460-vms/VMS-ACCEPTANCE'));
    if(requested.has('actual-ui')){
      const rows=currentRegistry(root).filter(f=>f.definition.areas.includes('actual-ui'));
      const originals=priorInputReviews(root,snapshot,publication,snapshot.defs(publication).filter(d=>d.areas.includes('actual-ui')));
      assert.equal(rows.length,originals.size);
      let receipt;
      for(const f of rows){
        const prior=originals.get(f.id),area='actual-ui',record=f.inherited?.[area];
        assert(prior?.reviewed && !prior.inherited?.[area] && !prior.executionTarget && prior.review===reviewSha256 &&
          prior.reviewTarget.candidate===source.commit && f.reviewed && prior.evidence[area]===f.evidence[area] &&
          (record ? record.publication===publication && record.reviewSha256===reviewSha256 && message(record.equivalence)
            : f.reviewTarget.candidate===source.commit),'missing or chained original UI review '+f.id);
        const raw=bytes(ui,executionRequirement(f,area).file);
        assert.equal(digest(raw),prior.evidence[area],'changed original UI receipt '+f.id);
        const r=JSON.parse(raw);
        assert(r.id===f.id && r.area===area && r.commit===source.commit && r.tree===source.tree && r.result==='PASS' &&
          r.cleanup==='PASS' && !r.firstFailure && !r.fixture && r.mode==='actual-product','failed UI receipt');
        for(const ref of [r.identity,r.summary,r.outcome,r.observations]){
          if(receipt && r.invocationId===invocation && ref!==r.observations){
            assert.deepEqual(ref,receipt[ref===r.identity?'identity':ref===r.summary?'summary':'outcome']);
          }else assert.equal(digest(bytes(ui,ref.file)),ref.sha256,'changed UI original');
        }
        if(r.invocationId===invocation) receipt??=r;
        else {
          const row=feature.finalAcceptanceFocused.find(item=>item.invocation===r.invocationId);
          assert(row && focused[row.mode]?.map===row.map,'unbound focused receipt');
          if(!needed.includes(row.mode))needed.push(row.mode);
        }
      }
      assert(receipt,'missing original official collection');
      campaignRun(feature,'actualUI',source,receipt,file,readRunnerSummary(bytes(ui,receipt.summary.file)),replay);
      Object.assign(accepted,{binary:receipt.binary,sdk:receipt.sdk,platform:receipt.platform});
    }
    if(!needed.length)return accepted;
    for(const mode of needed){
      const history=feature.finalAcceptanceFocused.filter(r=>r.mode===mode),last=history.at(-1);
      assert(last?.map===focused[mode].map && last.source.commit===source.commit &&
        last.plan===plan && last.approval===approval && last.state==='observed' && last.result==='success' &&
        last.cleanup==='returned' && Number.isSafeInteger(last.cumulative) &&
        history.every(r=>r===last || Number.isSafeInteger(r.cumulative) && r.cumulative<last.cumulative),
        'superseded focused reservation '+mode);
    }
    const modes=JSON.parse(execFileSync('python3',['-IB','-c',
      'import json,runpy,sys; print(json.dumps(runpy.run_path(sys.argv[1])["replay_focused"](*json.load(sys.stdin))))',
      path.join(root,'scripts/internal/official_run.py')],
      {input:JSON.stringify([ui,source,approval,plan,focused,visual,needed]),stdio:['pipe','pipe','pipe']}));
    assert.deepEqual([...modes].sort(),needed.sort());
    for(const mode of modes)accepted.focused[mode]=focused[mode].map;
    return accepted;
  });
}

function compareUiExecution(stage,ui,focused){
  assert(equivalentReceipts(stage,ui),'support execution differs: commit or tree');
  assert.equal(ui.binary,stage.binary,'support execution differs: binary');
  assert.notEqual(ui.invocationId,stage.invocationId);
  if(focused){
    const platform=/^(darwin|linux) [^ ]+ (arm64|x64)$/.exec(ui.platform);
    assert(platform && stage.platform===platform[1]+'-'+platform[2] &&
      [ui.sdk,stage.sdk].every(hash=>hashPattern.test(hash)),'different focused environment');
  }else{
    assert.equal(ui.sdk,stage.sdk);
    assert.equal(ui.platform,stage.platform);
  }
}

// 참조된 문자열과 실제 조작별 원본은 같은 독립 승인에 속해야 한다.
export function verifyScreenLinks(def,qualified){
  const id=def.id,stage=qualified.get(id+'/stabilization'),ui=qualified.get(id+'/actual-ui');
  assert(stage && ui && stage.receipt.id===id && ui.receipt.id===id,'missing qualified screen pair');
  const paired=pairedScreens.has(id) || accountScreens.has(id);
  if(id==='SAFE-024'){
    // 같은 공식 UI 수집의 클라우드 검토 완료 화면을 사용한다. /ops 진입만으로는 확인되지 않는다.
    const guard=qualified.get('UI-024/actual-ui');
    assert(guard?.receipt.id==='UI-024' && !guard.focused && !ui.focused &&
      guard.receipt.invocationId===ui.receipt.invocationId && guard.sha256===guard.receipt.observations.sha256 &&
      hashPattern.test(guard.sha256),'missing transfer and provider guard screen');
    compareUiExecution(stage.receipt,guard.receipt,false);
  }
  if(intakeScreens.has(id)){
    const p=ui.primary;
    assert(ui.focused && p?.action?.caseId===id && p.invocationId!==ui.receipt.invocationId &&
      p.binary===ui.receipt.binary && p.supportingRun?.id===ui.receipt.invocationId &&
      p.supportingRun.binary===ui.receipt.binary && p.supportingRun.sdk===ui.receipt.sdk &&
      [p.action.summarySha256,p.action.traceSha256,p.action.valueSha256].every(value=>hashPattern.test(value)),
      'missing distinct official intake action');
  }
  const allConditions=paired || gateWindows.has(id) || operatorScreens.has(id) || scopedSources.has(id) ||
    vlmWindows.has(id) || scopeScreens.get(id)==='vlm';
  const scoped=['decisions','operations','home'].includes(scopeScreens.get(id))||
    ['EVT-036','EVT-057','SAFE-130','SAFE-132','CLIENT-041'].includes(id);
  if(allConditions||scoped){
    compareUiExecution(stage.receipt,ui.receipt,ui.focused);
    assert.deepEqual(ui.receipt.expect,expectationsForArea(def,'actual-ui'),'screen expectations differ');
  }
  if(paired){
    assert.equal(ui.focused,pairedScreens.has(id) || id==='AUTH-026','wrong screen execution mode');
  }
  // 일부 명령은 오류를 직접 판정한다. 실제 화면이 담당하는 보조 조건만 동일 실행에 결속한다.
  const required=allConditions?['normal','error','boundary']:scoped?['normal',...uiOwnedConditions(def)]:['normal'];
  for(const kind of required){
    const linked=stage.checks[kind].supplements?.filter(link=>link.id===id && link.kind===kind && link.area==='actual-ui');
    assert.equal(linked?.length,1,'missing qualified UI link for '+kind);
    compareSupplement(linked[0],qualified);
    if(!ui.focused || !(paired || gateWindows.has(id)))continue;
    const rows=ui.receipt.cases;
    assert.deepEqual(rows.map(row=>row.id),def.uiCases.map(c=>c.id),'missing or reordered focused action');
    // 별도 접수 조작은 verifyIntakeCollection이 대조한 좌표를 쓴다. 일반 브라우저의 조건별 객체와 다르다.
    if(intakeScreens.has(id)){
      const coordinates=ui.checks[kind].coordinates;
      const prefix='VMS-BUNDLE/'+ui.receipt.invocationId+'/supplement-';
      assert(rows.every((row,i)=>row.result==='PASS' && ['role','route','action','control'].every(k=>
        row[k]===def.uiCases[i][k]) && row.source?.file===prefix+row.id+'.json' && hashPattern.test(row.source.sha256)),
        'wrong focused intake owner');
      assert(coordinates?.length && coordinates.every(c=>c.file.startsWith(prefix) && hashPattern.test(c.sha256)) &&
        coordinates.some(c=>rows.some(row=>row.source.file===c.file && row.source.sha256===c.sha256)),
        'missing focused intake coordinates: '+kind);
      continue;
    }
    const observations=rows.map((row,index)=>{
      const action=def.uiCases[index];
      assert(['role','route','action','control'].every(k=>row[k]===action[k]) &&
        row.result==='PASS' && row[kind] && Object.keys(row[kind]).length,'incomplete focused action: '+kind);
      return {id:row.id,observed:row[kind]};
    });
    assert.deepEqual(JSON.parse(ui.checks[kind].observed),observations,'focused action evidence differs: '+kind);
  }
}
const inactiveRuleFeatures=['SRC-011','SRC-020','RULE-096'];
export function verifyAvailabilityLinks(id,qualified) {
  assert(inactiveRuleFeatures.includes(id));
  const requireLink=(area,target,other,kind)=>{
    const links=qualified.get(id+'/'+area)?.checks.normal.supplements??[];
    const matches=links.filter(link=>link.id===target&&link.area===other&&link.kind===kind);
    assert.equal(matches.length,1,'missing or duplicate inactive rule evidence: '+id+'/'+area);
    compareSupplement(matches[0],qualified);
  };
  // 세 기능 모두 UI를 먼저 확정한다. 안정화 정상에서 자체 UI와 독립 SRC-022를 함께 읽는다.
  const ui=qualified.get(id+'/actual-ui'),stage=qualified.get(id+'/stabilization');
  assert(!Object.values(ui?.checks??{}).some(c=>c.supplements?.some(l=>l.area==='stabilization' && l.id===id)),
    'circular inactive rule evidence');
  requireLink('stabilization',id,'actual-ui','normal');
  requireLink('stabilization','SRC-022','actual-ui','boundary');
  assert(stage.receipt.id===id && stage.receipt.area==='stabilization');
  for(const [target,other,focused] of [[id,ui,false],['SRC-022',qualified.get('SRC-022/actual-ui'),true]]){
    assert(other.focused===focused && other.receipt.id===target && other.receipt.area==='actual-ui');
    compareUiExecution(stage.receipt,other.receipt,focused);
    assert(other.receipt.cases.some(c=>c.id===target && c.role==='operator'));
  }
}

// 전체 채널에서 이미 봉인한 원본을 한 번 판독한다. 상태 코드만 맞는 타 계정·타 규칙·타 요청을 거부한다.
function verifyAvailability(row,records,one) {
  const proof=row.boundary.availability;
  const {at,phase,...observed}=one(r=>r.phase==='rule-availability');
  assert.deepEqual(observed,proof);
  assert(row.role==='operator' && row.route==='/ops/sources' && proof.id===row.boundary.ruleRemoval.view);
  assert.deepEqual(proof.request,{overlayMode:'va-rule',ruleId:row.normal.applied.ruleId});
  assert.deepEqual(proof.refused.map(r=>r.kind),['source','view']);
  const prefix='/client/api/views/'+proof.id;
  let last=-1,owner;
  function request(ref,method,route,status,reason) {
    const r=one(r=>r.phase==='source-http' && r.id===ref.id);
    owner??=r.keyId;
    assert(records.indexOf(r)>last && owner && owner===r.keyId && r.role==='operator' &&
      r.method===method && r.targetSha256===digest(route) && r.expected===status && r.status===status &&
      r.status===ref.status && hashPattern.test(ref.sha256) && r.sha256===ref.sha256 && r.disposed===true &&
      r.format==='json' && !r.readFailure && !r.observerFailure && !r.mismatch,'inactive rule response differs');
    assert.equal(r.inputSha256,digest(method==='GET'?'':JSON.stringify(proof.request)));
    assert.equal(r.errorSha256,reason?digest(reason):undefined);
    last=records.indexOf(r);
  }
  for (const {kind,reason,list,detail,denied,before,after} of proof.refused) {
    assert.equal(reason,kind==='source'?'PublishedView source is not available':'PublishedView not found');
    request(list,'GET','/client/api/views',200);
    request(detail,'GET',prefix,404,reason);
    request(denied,'POST',prefix+'/webrtc/session',404,reason);
    assert.deepEqual(after,before);
    const {added,removed}=before.subscriptions;
    assert(Number.isSafeInteger(added)&&added>=0&&added===removed);
    assert.deepEqual(before.counts,{clientSessionAliases:0,httpEgressSessions:0,activeAnalysisTaps:0,
      resourceActiveSessions:0,activeSessions:0,registryActiveStreams:0,resourceActiveStreams:0,metadata:0,references:0});
  }
  request(proof.accepted,'POST',prefix+'/webrtc/session',200);
  assert(last<records.indexOf(one(r=>r.phase==='rule-availability')) &&
    records.indexOf(one(r=>r.phase==='rule-availability'))<records.findIndex(r=>r.phase==='allowed-metadata'));
}

function verifyChannelDirect(row,raw) {
  const records=raw.toString().trim().split('\n').map(line=>JSON.parse(line));
  const one=condition=>{
    const found=records.filter(condition);
    assert.equal(found.length,1,'ambiguous rule observation');
    return found[0];
  };
  const cleanup=one(r=>r.phase==='cleanup' && r.mode==='--source-media');
  assert.deepEqual([cleanup.cleanup,cleanup.faults],[[],[]]);
  if (row.id!=='SRC-022') {
    // 2xx 신호와 실제 수신, 게시자·소비자 반환을 각 소유자의 기록에 대조한다.
    const saved=one(r=>r.id===row.id);
    for (const kind of ['normal','error','boundary']) assert.deepEqual(saved[kind],row[kind]);
    const whep=row.id==='SRC-004';
    const input=row.normal.input,failure=whep?row.error.noSamples:row.error.denied;
    assert(input?.field===(whep?'whepUrl':'webrtcSourceId') && message(input.id) && hashPattern.test(input.sourceDigest) &&
      hashPattern.test(input.viewDigest) && row.error.blankNoWrites===true && failure?.status===400 &&
      failure.sessionCount===0 && hashPattern.test(failure.sha256) && hashPattern.test(failure.errorSha256),
      'missing input rejection or owned channel');
    assert.deepEqual(input.mutations.map(m=>[m.method,m.route]),[
      ['POST','/ops/api/sources'],['POST','/ops/api/views'],['PUT','/ops/api/sources/'+input.id]],
      'wrong published view mutation');
    const video=whep?row.normal.video:row.normal.published;
    assert(video.sessionStatus===200 && video.pair.state==='succeeded' && video.observed.frames>1 &&
      video.observed.width>0 && video.observed.height>0 && video.returned.deleteRequested &&
      video.returned.status===200 && video.returned.staleIceStatus===404,'incomplete browser playback or retirement');
    if (whep) {
      const exchange=one(r=>r.phase==='whep-retirement').requests;
      assert.deepEqual(row.normal.exchange,exchange);
      assert(row.normal.sampleReady && !exchange.some(r=>r.emergency || r.route!=='whep'));
      const post=oneExchange('POST'),end=oneExchange('DELETE');
      function oneExchange(method) {
        const matches=exchange.filter(r=>r.method===method);
        assert.equal(matches.length,1);
        return matches[0];
      }
      assert(exchange.indexOf(post)<exchange.indexOf(end) && post.status===201 && hashPattern.test(post.owner) &&
        post.owner===end.owner && [200,204].includes(end.status) && end.completed===true && end.absent===404 &&
        post.sdp.videoOffer && post.sdp.videoAnswer && hashPattern.test(post.sdp.offerSha256) &&
        hashPattern.test(post.sdp.answerSha256),'unbound WHEP negotiation or retirement');
    } else {
      const {audit}=one(r=>r.phase==='publisher-returned');
      const proof=row.boundary;
      for (const key of ['created','deleted','absent','pair','tracks','returned','first','progress']) {
        assert.deepEqual(audit[key],proof[key]);
      }
      assert(audit.locationBound && audit.created===201 && audit.deleted===200 && audit.absent===404 &&
        proof.channel===row.normal.input.id && proof.state.sourceId===proof.publishSourceId &&
        proof.state.hasVideo && proof.state.hasAudio && proof.state.active && proof.return.sessions===0 &&
        proof.return.activeSources===0 && video.av.complete && video.av.returned==='closed','unbound WHIP publisher or consumer');
    }
    return;
  }
  if (row.boundary.availability) verifyAvailability(row,records,one);
  const proof=row.boundary.ruleRemoval;
  const {at,phase,...observed}=one(r=>r.phase==='existing-rule-return');
  assert.deepEqual(observed,proof);
  const {before,after,view,rule,aliasSha256}=proof;
  assert(proof.restored && before.tap===row.normal.applied.tap && rule===row.normal.applied.ruleId &&
    rule==='882202' && hashPattern.test(aliasSha256) && hashPattern.test(before.session));
  assert.deepEqual(before,after);
  assert(before.counts.activeAnalysisTaps===1 && before.counts.clientSessionAliases===1);
  const samples=records.filter(r=>r.phase==='allowed-metadata' && r.aliasSha256===aliasSha256);
  assert(samples.length===2 && samples[0].time<samples[1].time && samples.every(r=>
    r.view===view && r.source===view && r.rule===rule && r.tap===before.tap && r.clientSha256===before.session));
  let last=records.indexOf(samples[1]);
  const request=(key,method,status,role='operator')=>{
    const ref=proof[key];
    const value=one(r=>r.phase==='source-http' && r.id===ref.id);
    assert(records.indexOf(value)>last && value.method===method && value.role===role && value.status===status &&
      value.expected===status && ref.status===status && value.sha256===ref.sha256 && hashPattern.test(ref.sha256) &&
      value.format==='json' && !value.readFailure,'wrong session response');
    if (key!=='removed' && key!=='denied') assert.equal(value.aliasSha256,aliasSha256);
    last=records.indexOf(value);
    return value;
  };
  assert.equal(request('removed','PUT',200,'admin').targetSha256,digest('/ops/api/views/'+view));
  const ice=request('icePost','POST',200);
  assert.equal(request('iceGet','GET',200).targetSha256,ice.targetSha256);
  const denied=request('denied','POST',400);
  assert.equal(denied.targetSha256,digest('/client/api/views/'+view+'/webrtc/session'));
  assert.equal(denied.inputSha256,digest(JSON.stringify({overlayMode:'va-rule',ruleId:rule})));
  assert.equal(denied.errorSha256,digest('allowed vaRule is required for va-rule mode'));
  const start=one(r=>r.phase==='rule-return-start' && r.aliases.includes(aliasSha256));
  assert(records.indexOf(start)>last);
  last=records.indexOf(start);
  const deleted=request('deleted','DELETE',200);
  assert.equal(deleted.path,'/client/api/views/'+view+'/webrtc/session/:alias');
  const absent=request('absent','GET',404);
  assert(ice.path===deleted.path+'/ice' && ice.targetSha256===absent.targetSha256 &&
    absent.errorSha256===digest('unknown client WebRTC session'));
}

export function verifyDirectSupport(id,support,candidate,readFile) {
  const [feature,action]=directActions.get(id);
  assert(support?.focused && support.receipt.id===feature,'missing focused direct run');
  const {receipt,observations}=support;
  assert(receipt.commit===candidate.commit && receipt.tree===candidate.tree,'direct candidate differs');
  const rows=observations.cases.filter(r=>r.id===action);
  assert(rows.length===1 && rows[0].result==='PASS','missing direct action');
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const source=readFile(prefix+'configuration.json');
  assert.equal(digest(source),receipt.configuration);
  const config=JSON.parse(source);
  const channel=feature!=='VMS-USERS';
  assert(config.ids.includes(feature) && config.auth==='auto' && config.serverPid>1 &&
    config.selection===(channel?'--source-media':'--users-scenarios-integrations'),'wrong direct scope');
  const file=channel?'source-effects.jsonl':'users-direct.json';
  const raw=readFile(prefix+file);
  assert.equal(digest(raw),config.observationInputs[file],'direct input changed');
  if (channel) verifyChannelDirect(rows[0],raw);
  else verifyUsersDirect(id,rows[0],raw,config.serverPid,receipt.invocationId);
}

export function currentReadiness(root, features, options) {
  return readinessByArea(root,features,options).reasons;
}

// 공식 주 조작 외에 같은 후보의 별도 실행에서 확인해야 하는 효과와 그 원본 위치다.
// 종료 후 단기 원본의 기준·각 표본·화면 변화량을 다시 대조한다. 장시간 판정에는 사용하지 않는다.
export function verifyBoundedDashboard(oracle) {
  assert.equal(oracle.caseId,"EVT-024");
  const only = rows => { assert.equal(rows.length,1,"EVT-024 ambiguous or missing observation"); return rows[0]; };
  const response = only(oracle.responses.filter(r => r.method === "GET" && r.urlPath === "/ops/api/runtime/status"));
  assert.equal(response.intervalMs,250);
  assert.equal(response.sampleCount,3);
  assert.equal(response.inspectedSamples.length,3);
  assert.equal(response.sampleDigests.length,3);
  const baseline = name => {
    const check = only(response.assertionEvidence.filter(a =>
      a.operator === "stable-across-bounded-samples" && a.path === "sessionManager."+name));
    assert(Number.isSafeInteger(check.baseline) && check.baseline >= 0);
    return check.baseline;
  };
  const sessions = baseline("activeSessions"), taps = baseline("activeAnalysisTaps");
  let end = 0;
  for (const [i,sample] of response.inspectedSamples.entries()) {
    assert.equal(sample.status,200);
    assert.equal(sample.source,"fresh-browser-fetch");
    assert.match(sample.bodyDigest,/^[a-f0-9]{64}$/);
    assert.equal(sample.bodyDigest,response.sampleDigests[i]);
    const value = sample.runtime;
    assert(Number.isFinite(value.startedMs) && value.startedMs >= (i ? end + response.intervalMs : 0) &&
      Number.isFinite(value.finishedMs) && value.finishedMs >= value.startedMs);
    end = value.finishedMs;
    assert(value.ok === true && value.activeSessions === sessions && value.activeAnalysisTaps === taps);
  }
  assert.equal(response.bodyDigest,response.sampleDigests[2]);
  const graph = only(oracle.dom.filter(d => d.selector === "#dashRuntimeTrendSparkline"));
  assert.equal(graph.visibleCount,1);
  const evidence = operator => only(graph.semanticEvidence.filter(e => e.operator === operator));
  evidence("sample-count-equals-observations");
  const display = evidence("does-not-claim-longrun-pass");
  assert.equal(display.target,"30/120");
  const {card,samples} = display;
  assert.equal(card.scope,"page-session-only");
  assert.equal(card.longrun,"not-provided");
  assert.doesNotMatch(card.text,/(?:30|120)\s*(?:분|min)|통과|합격|\bpass(?:ed)?\b/i);
  assert.equal(samples.length,3);
  for (const sample of samples) {
    assert(sample.sessions===sessions && sample.taps===taps);
    for (const key of ["streams","metadataClients","liveSources","sourceTotal","eventRecords"]) {
      assert(Number.isSafeInteger(sample[key]) && sample[key]>=0);
    }
    assert.equal(sample.loadScore,sessions+taps+sample.streams+sample.metadataClients+sample.eventRecords);
  }
  const peak=Math.max(1,...samples.map(s=>s.loadScore));
  assert.deepEqual(card.bars,samples.map(({loadScore},index)=>({
    visible:true,label:`sample ${index+1} value ${loadScore}`,title:`sample ${index+1}: ${loadScore}`,
    height:Math.max(12,Math.round(100*loadScore/peak))+"%",
  })));
  assert.deepEqual(card.badges.slice(0,2),["sample 3/12","page-session-only"]);
  assert(card.badges.length===3 && ["longrun evidence 아님","Not long-run evidence"].includes(card.badges[2]));
  const first=samples[0], last=samples[2];
  const counts=s=>[s.sessions,s.streams,s.taps].join("/");
  assert.equal(card.baseline,`baseline ${counts(first)} · latest ${counts(last)} · source ${last.liveSources}/${last.sourceTotal} · EventRecord ${last.eventRecords}`);
  const fields=[["sessions","세션","session"],["streams","스트림","stream"],["taps","분석","analysis"],["metadataClients","메타데이터","metadata"]];
  const parts=card.delta.split(" · ");
  assert.equal(parts.length,fields.length);
  for (const [i,[key,label,english]] of fields.entries()) {
    const delta=last[key]-first[key];
    if (delta===0) assert([label+" 변동 없음","No "+english+" change"].includes(parts[i]));
    else assert.equal(parts[i],label+" "+(delta>0?"+":"")+delta);
  }
  for (const text of [...card.badges,card.delta,card.baseline]) assert(card.text.includes(text));
  assert.deepEqual(evidence("delta-equals-observations").trend,Array.from({length:3},()=>({sessions,taps})));
}

// 공식 읽기 자식과 같은 후보의 명시적인 운영자 저장 구간만 연결한다.
export const operatorActions = Object.freeze({
  'UI-011':['VMS-CHANNELS','VMS-CHANNELS-REGISTER','channels','#channel-save-selected','create-edit-cancel-delete'],
  'UI-012':['VMS-RULES','VMS-RULES-EDIT','rules','#opsRulesComposerSave','profile-template-va-preview-s06'],
  'RULE-009':['VMS-RULES','VMS-RULES-EDIT','rules','#opsVaRuleChannelSelect','source-selection-validation'],
  'RULE-010':['VMS-RULES','VMS-RULES-EDIT','rules','#opsVaRuleTemplateSeedSelect','template-selection-payload'],
  'RULE-013':['VMS-RULES','VMS-RULES-EDIT','rules','#opsVaRuleGeometryDirectionText','line-points-direction-readback'],
  'UI-014':['VMS-EVENTS','VMS-EVENTS-REVIEW','events','[data-event-review-save]','review-classification'],
  'UI-035':['VMS-EVENTS','VMS-EVENTS-REVIEW','events','[data-event-review-field=vlmAction]','accept-dismiss-review-needed'],
  'UI-037':['VMS-EVENTS','VMS-EVENTS-REVIEW','events','[data-event-review-field=incidentStatus]','six-incident-transitions'],
  'UI-061':['VMS-EVENTS','VMS-EVENTS-REVIEW','events','[data-event-review-field=correctedFeatureLabel]','correction-reanalysis'],
});
export function operatorPlan(id,definition,files) {
  const [feature,parent,group,control,action]=operatorActions[id];
  const oracle='test/vms/'+group+'_browser.mjs';
  const source=definition.uiCases.filter(c=>c.id===id);
  const route='/ops/'+(group==='channels'?'sources':group);
  assert(source.length===1 && source[0].role==='operator' && source[0].route===route &&
    definition.id===id && definition.oracles.includes(oracle) && definition.runners.includes(oracle) &&
    hashPattern.test(files[oracle]),'unregistered operator observation');
  return {id,feature,parent,role:'operator',route,control,action,oracle,oracleSha256:files[oracle]};
}
const loadOperator = createRequire(import.meta.url);
// 역할 전환은 원래 계정 세션의 종료 전 자료와 종료 후 영수증이 모두 같아야 한다.
export function verifyAccountObservation(receipt,readFile) {
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const bytes=readFile(prefix+'configuration.json');
  assert.equal(digest(bytes),receipt.configuration);
  const config=JSON.parse(bytes);
  assert(receipt.id==='VMS-USERS' && config.ids.includes(receipt.id) && config.auth==='auto' &&
    ['--users','--users-scenarios-integrations'].includes(config.selection) && config.serverPid>1);
  const name='users-before-cleanup.json';
  const original=readFile(prefix+name);
  assert.equal(digest(original),config.observationInputs[name]);
  assert.deepEqual(JSON.parse(original),{invocationId:receipt.invocationId,source:{commit:receipt.commit,tree:receipt.tree},
    cleanupPending:true,cases:receipt.cases});
  const changes=receipt.cases.filter(row=>row.id==='VMS-USERS-ROLE');
  assert.equal(changes.length,1);
  loadOperator('../../test/vms/users_browser.mjs').assertRoleChange(changes[0].normal.change);
}
// 중간 보존 자료와 종료 후 조작을 같은 실행·선택·대상으로 다시 읽는다.
// 접수 세션은 COLLECTED 원본과 별도 판정의 좌표를 모두 유지한다.
// 한 실행에서 봉인한 역할별 GET과 전후 상태 행을 기능 정의에 맞는 원래 로그 좌표로 돌려준다.
export function roleCoordinates(file,sha256,bytes,definitions) {
  assert.equal(digest(bytes),sha256);
  const rows=[];
  for(const [i,text] of new TextDecoder('utf8',{fatal:true}).decode(bytes).split(/\r?\n/).entries()){
    if(!text.startsWith('{"roleWindow":'))continue;
    const {roleWindow,sample}=JSON.parse(text);
    rows.push({roleWindow,sample,source:{file,sha256,lines:[i+1,i+1]}});
  }
  const first=rows.shift(),last=rows.pop();
  assert(first?.roleWindow==='before' && last?.roleWindow==='after' && rows.every(r=>r.roleWindow==='response'));
  assert(Number.isSafeInteger(first.sample.auditCount) && first.sample.auditCount>=0 && hashPattern.test(first.sample.auditSha256));
  assert.equal(first.sample.auditCount,last.sample.auditCount);
  assert.equal(first.sample.auditSha256,last.sample.auditSha256);
  for(const key of ['files','post','storage','sessions','activity']){
    assert(first.sample[key] && Object.keys(first.sample[key]).length>0);
    assert.deepEqual(first.sample[key],last.sample[key]);
  }
  const result=new Map();
  for(const definition of definitions.filter(f=>gateWindows.has(f.id))){
    const selected=readGateWindow(rows.map(r=>r.sample),definition);
    result.set(definition.id,[first,...rows.filter(r=>selected.includes(r.sample)),last].map(r=>r.source));
  }
  return result;
}

// 공식 424개 주 조작과 별도 접수 관측은 같은 후보·서로 다른 실행이다.
export function intakePrimary(id,collection,receipt) {
  assert(intakeScreens.has(id) && collection && receipt.commit===collection.commit &&
    receipt.tree===collection.tree && receipt.binary===collection.binary && receipt.invocationId!==collection.id && hashPattern.test(receipt.sdk) &&
    [receipt.binary,collection.binary,collection.sdk,collection.configuration,receipt.configuration].every(h=>hashPattern.test(h)),
    'wrong intake candidate or environment');
  // 공식 SDK는 실행 환경 키의 지문이고 집중 SDK는 빌드의 native-sdk 지문이다.
  // 각 실행의 빌드·설정·SDK를 원본과 별도 대조한다. 플랫폼 두 표기는 OS와 아키텍처를 비교한다.
  const platform=/^(darwin|linux) [^ ]+ (arm64|x64)$/.exec(receipt.platform);
  assert(platform && collection.platform===platform[1]+'-'+platform[2],'different platform');
  const route=id==='RULE-104'?'/ops/events':'/ops/sources';
  const child=collection.children.get(id);
  assert(child?.role==='operator' && child.route===route);
  verifyWindow(id,child);
  return {invocationId:collection.id,identity:collection.identity,outcome:collection.outcome,summary:collection.summary,
    binary:collection.binary,sdk:collection.sdk,platform:collection.platform,configuration:collection.configuration,
    supportingRun:{id:receipt.invocationId,binary:receipt.binary,sdk:receipt.sdk,platform:receipt.platform,configuration:receipt.configuration},
    action:primaryCoordinate(collection.children,{id,role:'operator',route},['featureWindow'])};
}

export function verifyIntakeCollection(f,r,producer,observations,readFile) {
  const prefix='VMS-BUNDLE/'+r.invocationId+'/';
  const raw=readFile(prefix+'observed.json');
  assert.deepEqual(producer.collection,{file:prefix+'observed.json',sha256:digest(raw)});
  const collection=JSON.parse(raw);
  assert(collection.result==='COLLECTED' && collection.invocationId===r.invocationId &&
    collection.commit===r.commit && collection.tree===r.tree);
  const files=new Map();
  for(const {file,sha256} of collection.artifacts) {
    const name=file.slice(prefix.length);
    assert(file.startsWith(prefix) && /^[a-zA-Z0-9_.-]+$/.test(name) && !files.has(name) &&
      !/first-failure|partial|first-http-failure/.test(name));
    assert(hashPattern.test(sha256));
    files.set(name,sha256);
  }
  const read=name=>{
    const data=readFile(prefix+name);
    assert.equal(digest(data),files.get(name));
    return data;
  };
  for(const ref of [r.identity,r.outcome,r.configurationArtifact,r.candidateBuild]) {
    assert(ref.file.startsWith(prefix) && ref.sha256===files.get(ref.file.slice(prefix.length)));
  }
  const config=JSON.parse(read('configuration.json'));
  assert(files.get('configuration.json')===r.configuration && config.selection==='--review-supplement' &&
    config.serverPid>1 && config.auth==='auto' && config.candidateBuildSha256===files.get('candidate-build.json'));
  assert.deepEqual(JSON.parse(read('worker-cleanup.json')),
    {browser:'PASS',environment:'PASS',ice:'PASS',eventPostReceiver:'PASS',cache:'PASS'});
  assert.equal(JSON.parse(read('environment-cleanup.json')).status,'PASS');
  const plan=JSON.parse(read('observation-plan.json'));
  assert(plan.invocationId===r.invocationId && plan.option===config.selection);
  const declared=plan.plans.filter(p=>p.feature===f.id);
  assert.equal(declared.length,1);
  assert.deepEqual(declared[0].cases,f.definition.uiCases);
  for(const key of new Set([...f.definition.runners,...f.definition.fixtures,...f.definition.oracles])) {
    assert.equal(declared[0].inputs[key],f.files[key]);
  }
  for(const action of f.definition.uiCases) {
    const name='supplement-'+action.id+'.json';
    const source={file:prefix+name,sha256:digest(read(name))};
    assert.deepEqual(collection.actions.filter(c=>c.feature===f.id && c.id===action.id),
      [{...action,feature:f.id,oracleSha256:f.files[action.oracle],source}]);
    assert.deepEqual(r.cases.find(c=>c.id===action.id).source,source);
  }
  assert.equal(observations.link.feature,f.id);
  assert.deepEqual(observations.link.decision,producer.independentDecision);
  const decision=readFile(producer.independentDecision.file);
  assert.equal(digest(decision),producer.independentDecision.sha256);
  const report=JSON.parse(decision);
  assert.deepEqual(report.source,{commit:r.commit,tree:r.tree});
  const selected=report.features.filter(row=>row.id===f.id);
  assert(selected.length===1 && selected[0].independentDecision==='QUALIFIED');
  assert([producer.collection.file,'review-supplement/'+producer.collection.file].includes(selected[0].raw.file));
  assert.equal(selected[0].raw.sha256,producer.collection.sha256);
  if(intakeScreens.has(f.id)){
    const json=name=>JSON.parse(read('supplement-'+name+'.json'));
    const boundary=json('boundary'),catalog=json('catalog');
    assert.deepEqual(boundary.before,boundary.after);
    assert.deepEqual(boundary.writes,[['operator','PUT','/ops/api/events/reviews/desk-both']]);
    assert.deepEqual(catalog.before,catalog.after);
    assert(boundary.denied.length>=5 && boundary.denied.every(r=>r.status===403));
    const draft=json('RULE-104'),source=json('SRC-032'),intake=json('VMS-CHANNELS-INTAKE-READBACK');
    assert(source.sourceId==='9001' && source.enabled===true && /^(활성|Enabled|Active)$/.test(source.status.trim()));
    loadOperator('../../test/vms/review_supplement_browser.mjs').verifyIntake(intake.model);
    assert(intake.cards.length===4 && intake.cards.every(text=>text.includes('sourceHealthReadiness not-run')));
    assert(draft.href===draft.item.stagedDraft.manualDraftRoute && draft.status===200 &&
      draft.item.approvalState==='approval-required' && draft.item.stagedDraft.noAutoSave===true &&
      draft.item.stagedDraft.noAutoApply===true && draft.after.includes('fullReplayEngineExecuted false'));
  }
  const build=JSON.parse(read('candidate-build.json'));
  assert.deepEqual(build.source,{commit:r.commit,tree:r.tree});
  assert.equal(build.native.binary,r.binary);
  assert.equal(build.native.sdk,r.sdk);
  assert.deepEqual(JSON.parse(read('identity.json')),{id:r.invocationId,suite:'feature-ui',pid:JSON.parse(read('exit.json')).pid,
    pgid:JSON.parse(read('exit.json')).pgid,commit:r.commit,tree:r.tree});
  for(const [kind,sample] of Object.entries(observations.checks)) {
    const checked=selected[0].checks[kind];
    assert(checked.decision==='QUALIFIED' && checked.expected===sample.expected &&
      checked.evidence.observed===sample.observed && sample.coordinates.length>0);
    assert.deepEqual(sample.coordinates,checked.evidence.readbacks);
  }
  return loadOperator('../../test/vms/review_supplement_browser.mjs').verifyReviewTransports(name=>{
    assert.equal(config.observationInputs[name],files.get(name));
    return read(name);
  });
}

// 각 UI 주 조작은 자체 원본에 귀속한다. 비어 있는 안정화 목록과 같은 후보의
// 사건 한 건이 들어 있는 세 화면이 모두 있어야 캠페인의 해당 기능을 인정한다.
export function verifyClientSupport(id,area,owner,reviewedUi,readFile){
  const ui=area==='actual-ui';
  assert(owner.receipt.id===id && owner.receipt.area===area &&
    (ui ? clientRoleUi.has(id) || clientSummaryUi.has(id) :
      area==='stabilization' && (clientRoles.has(id) || clientSummaries.has(id) && !clientSummaryUi.has(id))),
    'wrong viewer evidence owner');
  if(ui)assert(owner.collected && !owner.focused,'missing official viewer action');
  verifyClientSummarySupport(owner.receipt,reviewedUi.get('VMS-CLIENT-DASHBOARD'),readFile);
  if(clientRoles.has(id))verifyClientShellSupport(owner.receipt,reviewedUi.get('VMS-SHELL'),readFile);
}

export function verifyClientShellSupport(primary,shell,readFile){
  assert(shell?.focused && shell.receipt.id==='VMS-SHELL','missing reviewed role navigation');
  const {receipt}=shell;
  compareUiExecution(primary,receipt,true);
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const settings=readFile(prefix+'configuration.json'),raw=readFile(prefix+'shell-before-cleanup.json');
  const cfg=JSON.parse(settings);
  assert(digest(settings)===receipt.configuration && cfg.selection==='--live' && cfg.auth==='auto' && cfg.serverPid>1 &&
    cfg.observationInputs['shell-before-cleanup.json']===digest(raw),'invalid role navigation source');
  assert.deepEqual(cfg.ids,['VMS-BUNDLE','VMS-SHELL','VMS-AUTH','VMS-LIVE'],'wrong shell invocation');
  assert.deepEqual(JSON.parse(raw),{source:{commit:receipt.commit,tree:receipt.tree},cleanupPending:true,cases:receipt.cases},
    'shell navigation changed after cleanup');
  loadOperator('../../test/vms/shell_browser.mjs').verifyShellAccess(receipt.cases);
}

export function verifyClientSummarySupport(primary,support,readFile){
  assert(support?.focused && support.receipt.id==='VMS-CLIENT-DASHBOARD','missing qualified client dashboard');
  const {receipt}=support;
  compareUiExecution(primary,receipt,true);
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/',bytes=readFile(prefix+'configuration.json');
  assert.equal(digest(bytes),receipt.configuration,'wrong client configuration');
  const cfg=JSON.parse(bytes);
  assert(cfg.auth==='auto' && cfg.serverPid>1 && cfg.selection==='--client-dashboard' &&
    isDeepStrictEqual(cfg.ids,[receipt.id]),'wrong client invocation');
  const read=name=>{
    const raw=readFile(prefix+name);
    assert.equal(digest(raw),cfg.observationInputs[name],'client observation digest differs');
    return raw;
  };
  const before=JSON.parse(read('client_dashboard-before-cleanup.json'));
  assert.deepEqual(before,{source:{commit:receipt.commit,tree:receipt.tree},cleanupPending:true,cases:receipt.cases},
    'client screens changed after cleanup');
  for(const [index,{normal,error,boundary}] of receipt.cases.slice(0,2).entries())
    assert.deepEqual(JSON.parse(read('client_dashboard-step-'+index+'.json')),{normal,error,boundary},'client step differs');
  loadOperator('../../test/vms/client_dashboard_browser.mjs').verifyDashboardEvidence(
    receipt.cases,receipt.invocationId,read('client_dashboard-http.jsonl'));
}

export function verifyDashboardSupport(id,stage,support,readFile){
  const receipt=support?.receipt;
  assert(stage.id===id && support?.focused && receipt.id==='VMS-OPS-DASHBOARD','missing reviewed dashboard');
  compareUiExecution(stage,receipt,true);
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/',file='ops_dashboard-before-cleanup.json';
  const settings=readFile(prefix+'configuration.json');
  assert.equal(digest(settings),receipt.configuration);
  const config=JSON.parse(settings),raw=readFile(prefix+file),first=JSON.parse(raw);
  assert(config.auth==='auto' && config.serverPid>1 && config.selection==='--ops-dashboard' &&
    config.ids.length===1 && config.ids[0]===receipt.id && config.observationInputs[file]===digest(raw) &&
    first.cleanupPending && first.source.commit===receipt.commit && first.source.tree===receipt.tree,
    'wrong dashboard input');
  assert.deepEqual(first.cases,receipt.cases,'dashboard changed after cleanup');
  compareDurationScreenCases(receipt.id,receipt.cases,{},new Set());
  const [admin,operator]=receipt.cases;
  const {initial,preview,after,direct,links}=admin.normal,{homeFiles,files}=admin.boundary;
  const steps=[{initial,preview,after,homeFiles,operator:[operator.boundary.limited,operator.normal.direct,operator.normal.refreshed]},
    {direct,files,recovery:admin.error.recovery,links}];
  for(const [i,expected] of steps.entries()){
    const name='ops_dashboard-step-'+i+'.json',bytes=readFile(prefix+name);
    assert.equal(digest(bytes),config.observationInputs[name],'dashboard step digest differs');
    assert.deepEqual(JSON.parse(bytes),expected,'dashboard step differs');
  }
}

export function verifyLiveSupport(id,stage,support,readFile){
  assert(stage.id===id && support?.focused && support.receipt.id==='VMS-LIVE','missing reviewed Live playback');
  compareUiExecution(stage,support.receipt,true);
  verifyLiveShutdown(support.receipt,readFile,id);
}

export function verifyLiveShutdown(receipt,readFile,feature) {
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const bytes=readFile(prefix+'configuration.json');
  assert.equal(digest(bytes),receipt.configuration);
  const config=JSON.parse(bytes);
  assert(config.auth==='auto' && config.serverPid>1 && config.ids.includes(receipt.id));
  let live=null;
  if(receipt.id==='VMS-LIVE'){
    assert(['--live','--search-detail'].includes(config.selection));
    assert.deepEqual(config.ids.slice(0,4),['VMS-BUNDLE','VMS-SHELL','VMS-AUTH','VMS-LIVE']);
    const file='live-before-cleanup.json',payload=readFile(prefix+file);
    assert.equal(digest(payload),config.observationInputs[file]);
    const first=JSON.parse(payload);
    assert(first.cleanupPending && first.source.commit===receipt.commit && first.source.tree===receipt.tree);
    live=first.cases;
    assert.deepEqual(live,receipt.cases,'Live cases differ from pre-cleanup observations');
  }else assert(receipt.id==='RULE-035' && config.selection==='--rule-effects');
  const name='shutdown-before-cleanup.json',raw=readFile(prefix+name);
  assert.equal(digest(raw),config.observationInputs[name]);
  const first=JSON.parse(raw);
  const cleanup=JSON.parse(readFile(prefix+'environment-cleanup.json'));
  assert(first.pid===config.serverPid && first.eventDrain.pid===first.pid);
  for(const field of ['eventDrain','shutdown','serverExit','stopRequestedAt','exitObservedAt']){
    assert.deepEqual(first[field],cleanup[field]);
  }
  const {verifyProductShutdown,verifyEventDrain}=loadOperator('../../test/vms/product_shutdown.mjs');
  verifyProductShutdown(cleanup);
  const count=verifyEventDrain(first.eventDrain,first.shutdown,receipt.invocationId,live);
  if(feature){
    assert(live && screenDurationOwner(feature)==='VMS-LIVE');
    compareDurationScreenCases(feature,live,{invocation:receipt.invocationId,afterSeeds:first.eventDrain.ledger},new Set());
  }
  return count;
}

export function verifyStoredCases(receipt,observations,readFile) {
  const group={'VMS-EVENTS':'events','VMS-EVIDENCE':'evidence','VMS-TIMELINE':'timeline',
    'VMS-SEARCH':'search','VMS-SEARCH-DETAIL':'detail'}[receipt.id];
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const settings=readFile(prefix+'configuration.json');
  assert.equal(digest(settings),receipt.configuration);
  const config=JSON.parse(settings);
  assert(group && config.auth==='auto' && config.serverPid>1);
  const search=group==='detail' || group==='search';
  const separate=group==='detail' && config.selection==='--search-detail';
  if(separate)assert.deepEqual(config.ids,['VMS-BUNDLE','VMS-SHELL','VMS-AUTH','VMS-LIVE','VMS-SEARCH-DETAIL']);
  else{
    assert.equal(config.selection,search?'--search':'--'+group);
    assert.deepEqual(config.ids,search?['VMS-SEARCH','VMS-SEARCH-DETAIL']:[receipt.id]);
  }
  const read=name=>{
    const raw=readFile(prefix+name);
    assert.equal(digest(raw),config.observationInputs[name]);
    return raw;
  };
  const before=JSON.parse(read((separate?'search':group)+'-before-cleanup.json'));
  assert.deepEqual(before,{source:{commit:receipt.commit,tree:receipt.tree},cleanupPending:true,cases:receipt.cases});
  for (const kind of ['normal','error','boundary']) {
    const rows=before.cases.map(row=>({id:row.id,observed:row[kind]}));
    assert(rows.length && rows.every(row=>row.observed!=null));
    assert.deepEqual(JSON.parse(observations.checks[kind].observed),rows);
  }
  const row=before.cases[0];
  if(search || group==='timeline' || group==='evidence'){
    const input=JSON.parse(read('recording-before-start.json'));
    assert.deepEqual(input,config.recordingInput);
    const source={recordingSha256:input.sha256,segment:input.segment,anchor:input.anchor};
    if(group==='timeline')timelineSelection(before.cases,source);
    if(group==='evidence')evidenceSelection(before.cases,source,read('evidence-http.jsonl'));
  }
  if(search){
    const input=config.recordingInput;
    const expiryLog=group==='detail'?read('search-detail-expiry.jsonl'):undefined;
    compareDurationScreenCases(receipt.id,before.cases,{httpPort:config.httpPort,recordingSha256:input.sha256,
      segment:input.segment,anchor:input.anchor,expiryLog},new Set());
    if(group==='search')for(const [i,{normal,error,boundary}] of before.cases.entries())
      assert.deepEqual(JSON.parse(read('search-step-'+i+'.json')),{normal,error,boundary},'search step differs');
    for(const capture of group==='search'?before.cases.flatMap(r=>r.boundary.files):row.boundary.captures){
      assert.equal(digest(readFile(prefix+capture.file)),capture.sha256,'search capture differs');
      assert.deepEqual(JSON.parse(readFile(prefix+capture.file+'.json')),group==='search'?capture:capture.bounds,'search layout differs');
    }
  }
  if (group==='events') {
    assert(row.id==='VMS-EVENTS-REVIEW' && row.role==='admin' && row.route==='/ops/events');
    const {assertMediaConflicts,assertLedgerMedia}=loadOperator('../../test/vms/events_browser.mjs');
    const input=config.recordingInput;
    assert(row.normal.snapshot===input.snapshot && row.normal.clip===input.clip && row.error.missing===404);
    const [,operator,viewer]=before.cases;
    assert(operator.role==='operator' && operator.normal.opened===input.snapshot &&
      operator.error.defaultRecording===403 && operator.error.defaultSnapshot===403 &&
      operator.error.withdrawn===401 && operator.boundary.released && operator.boundary.restored);
    assert(viewer.role==='viewer' && viewer.normal.routeStatus===403 && viewer.boundary.noEventData &&
      viewer.error.length===5 && viewer.error.every(r=>r.status===403));
    assertMediaConflicts(row.error.conflicts,input);
    assertLedgerMedia(row.boundary.ledger,input,row.normal.filtered);
    assert.deepEqual(row.error.conflicts.map(c=>JSON.parse(read('conflict-'+c.kind+'.json'))),row.error.conflicts);
    for(const [i,fixture] of input.conflicting.entries()) {
      for(const k of Object.keys(fixture)) assert.deepEqual(row.error.conflicts[i][k],fixture[k]);
    }
  }
  if (group==='evidence') {
    assert.equal(row.error.rejected.packages,0);
  }
}

export function verifyOperatorJournal(log,value) {
  const rows=log.toString('utf8').trimEnd().split('\n').map(line=>JSON.parse(line));
  const expected=value.distinct ? [
    [value.id,value.id,'file:sample_h265.mp4',value.fixture],
    ['9701','9702','webrtc:u7-operator-distinct-9701',value.distinct.fixture]
  ] : [['9621','9622','file:sample.mp4',value.fixture]];
  for (const row of rows) {
    if (row.event==='fixture-preflight') continue;
    assert(row.event==='http-response' && hashPattern.test(row.responseSha256) &&
      row.status===row.expectedStatus && row.reason==='expected-status','failed operator exchange');
  }
  assert.equal(rows.filter(r=>r.event==='fixture-preflight').length,expected.length);
  for (const [sourceId,viewId,key,proof] of expected) {
    const i=rows.findIndex(r=>r.event==='fixture-preflight' && r.sourceId===sourceId && r.viewId===viewId);
    const {catalogSha256,...occupancy}=proof;
    assert(i>=2);
    assert.deepEqual(rows[i],{event:'fixture-preflight',sourceId,viewId,canonicalKeySha256:digest(key),...occupancy});
    for (const [index,path,sha] of [[i-2,'/ops/api/sources',proof.responseSha256.sources],
      [i-1,'/ops/api/views',proof.responseSha256.views],...(catalogSha256?[[i+1,'/lab/files',catalogSha256]]:[])]) {
      const r=rows[index];
      assert(r.method==='GET' && r.path===path && r.status===200 && r.responseSha256===sha);
    }
  }
}

export function verifyOperatorObservation(id,primary,support,row,readFile) {
  const {receipt}=support;
  const expected=operatorPlan(id,primary.definition,primary.receipt.files);
  const {oracle,oracleSha256,parent,feature}=expected;
  assert(row.id===parent && row.role==='admin' && row.route===expected.route && receipt.files[oracle]===oracleSha256);
  const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
  const configBytes=readFile(prefix+'configuration.json');
  assert.equal(digest(configBytes),receipt.configuration);
  const config=JSON.parse(configBytes);
  assert(config.auth==='auto' && message(config.playwrightVersion) && hashPattern.test(config.browserExecutableSha256));
  const read=name=>{
    const bytes=readFile(prefix+name);
    assert.equal(digest(bytes),config.observationInputs[name]);
    return JSON.parse(bytes);
  };
  const plan=read('observation-plan.json');
  assert.equal(plan.invocationId,receipt.invocationId);
  assert.equal(plan.option,'--'+operatorActions[id][2]);
  const groups=plan.plans.filter(p=>p.feature===feature);
  assert.equal(groups.length,1);
  const ids=Object.keys(operatorActions).filter(key=>operatorActions[key][0]===feature);
  assert.equal(groups[0].oracle,oracle);
  assert.equal(groups[0].inputs[oracle],oracleSha256);
  assert.deepEqual(groups[0].operator.map(c=>c.id),ids);
  assert.deepEqual(groups[0].operator.find(c=>c.id===id),expected);
  const raw=read('operator-writes.json');
  assert.deepEqual(raw,{invocationId:receipt.invocationId,commit:receipt.commit,tree:receipt.tree,
    parent,plan:groups[0].operator,measurement:row.boundary.operatorWrites});
  const value=raw.measurement;
  assert(value.role===expected.role && value.route===expected.route);
  if (feature==='VMS-CHANNELS' || feature==='VMS-RULES') {
    const log=readFile(prefix+'operator-http.jsonl');
    assert.equal(digest(log),config.observationInputs['operator-http.jsonl']);
    verifyOperatorJournal(log,value);
  }
  // 이 세 모듈의 export만 읽는다. 실제 실행 진입점은 호출하지 않는다.
  if (id==='UI-011') loadOperator('../../test/vms/channels_browser.mjs').assertOperatorChannels(value);
  else if (feature==='VMS-RULES') loadOperator('../../test/vms/rules_browser.mjs').assertOperatorRules(value);
  else loadOperator('../../test/vms/events_browser.mjs').assertOperatorEvents(value);
}

export const relatedUiActions = new Map([
  ...Object.entries(operatorActions).map(([id,items])=>[id,items.slice(0,2)]),
  ['UI-010',['VMS-OPS-DASHBOARD','VMS-OPS-DASHBOARD-OPERATOR']],
  ['EVT-001',['VMS-OPS-DASHBOARD','VMS-OPS-DASHBOARD-OPERATOR']],
  ['SRC-024',['VMS-LIVE','VMS-LIVE-VIEWER']],
  ['RULE-018',['VMS-RULES','VMS-RULES-EDIT']],
  ['UI-015',['VMS-LIVE','VMS-LIVE-VIEWER']],
  ['AUTH-016',['VMS-LIVE','VMS-LIVE-VIEWER']],
  ['AUTH-024',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-040',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-030',['VMS-USERS','VMS-USERS-ACCESS']],
  ['SRC-025',['VMS-CLIENT-DASHBOARD','VMS-CLIENT-DASHBOARD-VIEWER']],
  ['SRC-026',['VMS-CLIENT-DASHBOARD','VMS-CLIENT-DASHBOARD-VIEWER']],
  ['SRC-028',['VMS-CLIENT-DASHBOARD','VMS-CLIENT-DASHBOARD-PREVIEW']],
  ['SRC-030',['VMS-CLIENT-DASHBOARD','VMS-CLIENT-DASHBOARD-VIEWER']],
  ['AUTH-021',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-022',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-023',['VMS-USERS','VMS-USERS-ROLE']],
  ['UI-013',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-028',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-029',['VMS-USERS','VMS-USERS-ROLE']],
  ['AUTH-037',['VMS-USERS','VMS-USERS-ACCESS']],
  ['AUTH-038',['VMS-USERS','VMS-USERS-ACCESS']],
  ['AUTH-039',['VMS-USERS','VMS-USERS-ACCESS']],
  ['UI-001',['VMS-AUTH','VMS-AUTH-SETUP']],
  ...['UI-019','UI-020','UI-021'].map(id=>[id,['VMS-SHELL','VMS-SHELL-OPERATOR']]),
  ['SRC-008',['VMS-CHANNELS','VMS-CHANNELS-REGISTER']],
  ['UI-002',['VMS-AUTH','VMS-AUTH-SETUP']],
  ['UI-009',['VMS-SHELL','VMS-SHELL-OPERATOR']],
  ['CLIENT-005',['VMS-LIVE','VMS-LIVE-VIEWER']],
  ['SAFE-106',['SRC-036','SRC-036']],
  ['EVT-066',['SRC-036','SRC-036']],
  ['RULE-102',['VMS-RULES','VMS-RULES-EDIT']],
]);

// 별도 실행의 승인된 영수증과 관측 바이트를 대조한다. 주 조작의 역할·화면 검사는 별도로 적용한다.
// 동일 캠페인의 대기 파일·고아 파일·정상 파일을 한 번만 재생한다.
// 안정화 #51의 중단·재시도 관측은 같은 후보의 readOfficialArea에서 별도로 대조한다.
export function verifyPendingMedia(definitions,reviewedUi,qualified,readFile,children){
  const needed=definitions.filter(d=>d.expect.boundary.endsWith('저장 대기·중단 중에도 미완료 매체를 완료 근거로 사용하지 않는다.'));
  if(!needed.length)return;
  const events=reviewedUi.get('VMS-EVENTS');
  assert(events?.focused && events.receipt.id==='VMS-EVENTS','missing reviewed Events media evidence');
  const {receipt,observations}=events;
  verifyStoredCases(receipt,observations,readFile);
  for(const def of needed){
    const stage=qualified?.get(def.id+'/stabilization');
    const ui=reviewedUi.get(def.id);
    if(qualified){
      assert(stage?.receipt.id===def.id,'missing storage campaign for '+def.id);
      compareUiExecution(stage.receipt,receipt,true);
    }
    if(!def.areas.includes('actual-ui'))continue;
    assert(ui?.receipt.id===def.id && ui.collected,'missing official pending media action for '+def.id);
    // 게시된 원본은 당시 실행기 지문에 한해 단독으로 재판독한다. 새 캠페인은 항상 두 관측을 요구한다.
    const archived=!qualified && ui.receipt.commit==='57fbe4efbab31ec524ea48772345fb3d3269ed1b' &&
      ui.receipt.files?.['scripts/internal/v390_ui_case_runtime.mjs']==='59e0593068626b6dc946c5652b3ebcdf1214efc18ab1338d14d57d84adc161c7';
    if(!archived && def.id.startsWith('EVT-')){
      assert(pendingEventCases.has(def.id),'unregistered publication observation');
      verifyPublicationWindow(def.id,children?.get(def.id)?.observed.featureWindow);
    }
    compareUiExecution(ui.receipt,receipt,true);
  }
}

export function verifyRelatedUiAction(id, primary, support, readFile) {
  const [feature,action] = relatedUiActions.get(id);
  assert(primary.collected && support?.focused,'missing official action or qualified supporting run');
  const {receipt,observations,sha256} = support;
  assert.equal(receipt.id,feature);
  assert.equal(receipt.commit,primary.receipt.commit);
  assert.equal(receipt.tree,primary.receipt.tree);
  const rows = observations.cases.filter(row => row.id===action);
  assert.equal(rows.length,1);
  const row = rows[0];
  assert.equal(row.result,'PASS');
  assert.deepEqual(primary.observations.related,[{
    file:feature+'/actual-ui.json',sha256,observations:receipt.observations,
    action,valueSha256:digest(JSON.stringify(row)),
  }],'supporting receipt or observation differs');
  if(id==='SRC-024'){
    verifyLiveSupport(id,primary.receipt,support,readFile);
  }else if(id==='EVT-001'){
    verifyDashboardSupport(id,primary.receipt,support,readFile);
  }else if(id==='RULE-018'){
    // 공식 시나리오 신규 작성과 격리된 운영자 기본 템플릿 신규 작성을 각각 재조회한다.
    compareUiExecution(primary.receipt,receipt,true);
    const oracle='test/vms/rules_browser.mjs';
    assert(hashPattern.test(primary.receipt.files[oracle]) && receipt.files[oracle]===primary.receipt.files[oracle],
      'wrong basic template producer');
    const prefix='VMS-BUNDLE/'+receipt.invocationId+'/',config=readFile(prefix+'configuration.json');
    assert.equal(digest(config),receipt.configuration);
    const settings=JSON.parse(config),raw=readFile(prefix+'operator-writes.json');
    assert(settings.selection==='--rules' && settings.auth==='auto' &&
      settings.observationInputs['operator-writes.json']===digest(raw),'unbound template writes');
    const bundle=JSON.parse(raw);
    assert(bundle.invocationId===receipt.invocationId && bundle.parent===action && bundle.commit===receipt.commit &&
      bundle.tree===receipt.tree && row.role==='admin' && row.route==='/ops/rules','wrong template owner');
    assert.deepEqual(bundle.measurement,row.boundary.operatorWrites);
    const api=loadOperator('../../test/vms/rules_browser.mjs');
    api.assertOperatorRules(bundle.measurement);
    api.assertBasicTemplate(bundle.measurement);
  }else if (Object.hasOwn(operatorActions,id)) {
    verifyOperatorObservation(id,primary,support,row,readFile);
  } else if (['AUTH-021','AUTH-023','UI-013'].includes(id)) {
    assert(row.role==='admin' && row.route==='/ops/users');
    verifyAccountObservation(receipt,readFile);
    const {change,restored,restoredLogin}=row.normal;
    assert(restored===true && row.boundary.authenticatedAfterDisable===false);
    assert.deepEqual(restoredLogin,{principal:change.previous.account,role:'viewer',visible:[change.view],status:302});
    if (id==='AUTH-023') assert(row.error.lastAdmin===409 && row.error.demotion===409 &&
      row.error.copy===true && row.boundary.activeAdmins===1);
    if (id==='UI-013') {
      const access=receipt.cases.find(c=>c.id==='VMS-USERS-ACCESS');
      const grant=access.normal.approvedAccess;
      assert(access.role===row.role && access.route===row.route && grant.status==='approved' &&
        grant.invitations===1 && grant.role==='viewer' && grant.view===change.view);
      assert.deepEqual(grant.visible,[change.view]);
    }
  } else if (id==='UI-010') {
    const {filters,refreshed,direct}=row.normal;
    assert(row.role==='operator' && filters.route==='/ops/dashboard' && row.error.users===403 &&
      filters.source==='event-record' && filters.query==='event' && filters.empty && filters.restored &&
      hashPattern.test(filters.copiedSha256) && [direct,refreshed].every(o=>Number.isSafeInteger(o.sessions)));
    const order=['event','textarea','writeText'];
    assert(order.includes(filters.method) && filters.expectedSha256===filters.copiedSha256 &&
      filters.restoredSha256===filters.copiedSha256);
    assert.deepEqual(filters.attempts,order.slice(0,order.indexOf(filters.method)+1));
    assert.deepEqual(filters.panels,['.ops-workspace-dashboard .ops-workspace-diagnostic-grid','#ops-root-cause',
      '#dashRuntimeText','#ops-incident-timeline']);
  } else if (id==='AUTH-016' || id==='UI-015') {
    const {logout}=row.boundary;
    assert(row.role==='viewer' && row.route==='/client/live' && row.normal.frames.width>0 && row.normal.frames.height>0);
    assert(logout.status===302 && logout.authenticated===false && logout.whoStatus===401 &&
      logout.deleteRequested && logout.savedViewerAuthenticated && row.normal.distinctAlias);
    assert.deepEqual(logout.returned,{aliases:0,peers:0});
    if(id==='UI-015') assert(row.boundary.layouts.length && row.boundary.displays.length &&
      row.normal.info && row.normal.back && row.boundary.staleIceStatus===404);
  } else if (['AUTH-024','AUTH-040'].includes(id)) {
    assert(row.role==='admin' && row.route==='/ops/users');
    verifyAccountObservation(receipt,readFile);
    loadOperator('../../test/vms/users_browser.mjs').assertRouteAccess(row.normal.routes);
    assert.deepEqual(row.normal.routes.operator,row.normal.scopeChecks.routes);
  } else if (id==='AUTH-030') {
    const grant=row.normal.approvedAccess;
    assert(row.role==='admin' && grant.role==='viewer' && grant.status==='approved' && grant.scopes.includes('view:read:'+grant.view));
    assert.deepEqual(grant.visible,[grant.view]);
  } else if (id==='SRC-028') {
    assert(row.role==='admin' && row.route==='/client/dashboard' && row.normal.preview===true &&
      row.normal.returned===true && row.error.logout===401);
  } else if (['SRC-025','SRC-026','SRC-030'].includes(id)) {
    assert(row.role==='viewer' && row.route==='/client/dashboard' && row.normal.assigned.length===1 &&
      message(row.normal.event) && row.error.otherEvents===403 && row.error.otherDashboard===403 &&
      row.boundary.focusedEvent===true && row.boundary.returned===true && row.normal.disclosure?.exposed===false &&
      hashPattern.test(row.normal.disclosure?.sha256));
  } else if (id==='AUTH-022') {
    assert(row.role==='admin' && row.route==='/ops/users');
    verifyAccountObservation(receipt,readFile);
    loadOperator('../../test/vms/users_browser.mjs').assertPasswordReset(row.normal.scopeChecks.reset);
  } else if (id==='AUTH-028' || id==='AUTH-029') {
    for (const kind of id==='AUTH-028'?['read']:['source','rule']) {
      const sample=row.normal.scopeChecks[kind];
      const scopes=kind==='read'?['ops:read']:['ops:read',kind+':write'];
      assert.deepEqual([...sample.scopes].sort(),scopes);
      assert(sample.route===200 && sample.locked===(kind!=='source') && sample.userWrite===403 && sample.enabled===true);
      assert.deepEqual(sample.reads,{'/ops/api/sources':200,'/ops/api/views':200,
        '/ops/api/rules/catalog':200,'/ops/api/users':403});
      for (const [key,writer] of Object.entries({sources:'source',views:'source',profiles:'rule',rules:'rule'})) {
        assert.deepEqual(sample.writes[key],kind===writer?{status:201,stored:1}:{status:403,stored:0});
      }
    }
  } else if (id==='AUTH-037') {
    const access=row.normal.approvedAccess;
    assert(access.status==='approved' && access.invitations===1 && access.role==='viewer' && message(access.view));
    assert(access.scopes.includes('view:read:'+access.view));
    assert.deepEqual(access.visible,[access.view]);
  } else if (id==='AUTH-038' || id==='AUTH-039') {
    const pending=id==='AUTH-039';
    assert.deepEqual(pending?row.boundary.pendingAccess:row.error.rejectedAccess,{
      status:pending?'pending':'rejected',accounts:0,invitations:0,login:401,authenticated:false,views:401,
    });
  } else if(id==='SRC-008'){
    assert(row.role==='admin' && row.route==='/ops/sources');
    loadOperator('../../test/vms/channels_browser.mjs').assertOperatorChannels(row.boundary.operatorWrites);
  } else if(id==='UI-001'){
    assert(row.role==='anonymous' && row.boundary.before.setupRequired && !row.normal.after.setupRequired);
    for(const [key,to] of [['unconfigured','/setup'],['configured','/login']]){
      assert.deepEqual(row.boundary[key],{from:'/',status:302,to,landing:200,visible:true});
    }
  } else if (id==='UI-002') {
    assert(row.role==='anonymous' && row.error.weakPolicy.status===400 && row.normal.status===302);
  } else if (['UI-019','UI-020','UI-021'].includes(id)){
    const {checkWorkspace}=loadOperator('../../test/vms/shell_browser.mjs');
    const samples=row.normal.home.appearance;
    assert.equal(samples.length,12);
    let next=0;
    for(const target of ['/ops/events','/ops/dashboard','/ops/home']){
      for(const [width,theme] of [[320,'light'],[390,'dark'],[1180,'dark'],[1600,'light']]){
        checkWorkspace(samples[next++],target,width,theme,id==='UI-019');
      }
    }
    for(const theme of ['light','dark']){
      const same=samples.filter(sample=>sample.theme===theme);
      for(const item of same)assert.deepEqual(item.tokens,same[0].tokens,'inconsistent operator palette');
      assert(same.some(sample=>sample.rows.some(row=>row.kind==='status' && row.hasText)));
    }
    assert.deepEqual(row.boundary.map(sample=>sample.width),[320,390,760,1180,1600]);
    for(const b of row.boundary)checkWorkspace(b.workspace,'/ops/recordings',b.width,b.theme,id==='UI-019');
    assert(row.boundary.some(b=>b.workspace.rows.some(r=>r.kind==='form')));
    assert([...samples,...row.boundary.map(b=>b.workspace)].some(sample=>sample.rows.some(r=>r.kind==='table')));
    assert.deepEqual(row.normal.home.sizes.map(sample=>sample.width),[320,390,760,1180]);
  } else if (id==='UI-009') {
    assert.equal(row.role,'operator');
    assert.deepEqual(row.normal.home.sizes.map(sample=>sample.width),[320,390,760,1180]);
  } else if (id==='CLIENT-005') {
    const logout=row.boundary.logout;
    assert(row.role==='viewer' && row.normal.distinctAlias && logout.whoStatus===401 && logout.deleteRequested &&
      logout.savedViewerAuthenticated===true);
    assert.deepEqual(logout.returned,{aliases:0,peers:0});
  } else if (id==='SAFE-106' || id==='EVT-066') {
    const sample=row.boundary.sourceReliability;
    assert(row.role==='operator' && row.route==='/ops/events' && row.error.operatorResponseRedacted &&
      row.error.viewerScreenRedacted && sample.role==='admin' && sample.implemented===true &&
      sample.status===200 && hashPattern.test(sample.sha256) && sample.eventId==='source-effects-'+sample.sourceId);
    const {verifySourceReliabilityResponse,sourceReliabilityReviewRoute}=
      loadOperator('./verify_v320_source_reliability_runtime_sample.mjs');
    assert.equal(sample.route,sourceReliabilityReviewRoute(sample.eventId));
    const workspace={schema:sample.schema,sourceReliabilitySummary:sample.summary,
      sourceReliabilityContextImplemented:sample.implemented,
      resolutionQueue:[{eventId:sample.eventId,sourceReliability:sample.reliability}]};
    const response={unifiedResolutionWorkspace:workspace};
    verifySourceReliabilityResponse(response,sample);
    // 같은 실측을 다른 사건이나 출처에 잘못 연결하면 실제 판독기가 거부해야 한다.
    for(const key of ['eventId','sourceId']){
      assert.throws(()=>verifySourceReliabilityResponse(response,{...sample,[key]:sample[key]+'-other'}));
    }
    const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
    const cfg=readFile(prefix+'configuration.json');
    assert.equal(digest(cfg),receipt.configuration);
    const config=JSON.parse(cfg), raw=readFile(prefix+'source-effects.jsonl');
    assert(config.selection==='--source-incident' && config.auth==='auto' && config.serverPid>1);
    assert.equal(digest(raw),config.observationInputs['source-effects.jsonl']);
    const entries=raw.toString().trimEnd().split('\n').map(s=>JSON.parse(s));
    const [entry]=entries.filter(r=>r.phase==='source-reliability');
    assert.equal(entries.filter(r=>r.phase==='source-reliability').length,1);
    for(const key of Object.keys(sample))assert.deepEqual(entry[key],sample[key]);
    for(const phase of ['offline','live']){
      const matches=entries.filter(r=>r.phase===phase && r.ids?.includes('SRC-036'));
      assert(matches.length===1 && matches[0].sample.status===200 && hashPattern.test(matches[0].sample.sha256));
      const items=matches[0].sample.rows.filter(r=>r.eventId===sample.eventId && r.sourceId===sample.sourceId);
      assert(items.length===1 && items[0].status===phase);
    }
  } else if (id==='RULE-102') {
    assert.equal(row.role,'admin');
    const review=row.boundary.ruleReviewLoop;
    const registered=primary.definition.uiCases.find(item=>item.id===id);
    for (const key of ['id','role','route','control','action']) assert.equal(review[key],registered[key]);
    assert.equal(review.oracleSha256,primary.receipt.files[registered.oracle]);
    const prefix='VMS-BUNDLE/'+receipt.invocationId+'/';
    const configBytes=readFile(prefix+'configuration.json');
    assert.equal(digest(configBytes),receipt.configuration);
    const config=JSON.parse(configBytes);
    assert(config.auth==='auto' && message(config.playwrightVersion) && hashPattern.test(config.browserExecutableSha256));
    assert.equal(review.normal.browserVersion,config.browserVersion);
    assert.deepEqual(review.normal.ids,row.normal.ids);
    const raw=readFile(prefix+'rule-validation-matrix.json');
    assert.equal(digest(raw),config.observationInputs['rule-validation-matrix.json']);
    const matrix=JSON.parse(raw);
    assert.equal(matrix.invocationId,receipt.invocationId);
    assert.equal(matrix.commit,receipt.commit);
    assert.equal(matrix.tree,receipt.tree);
    assert.equal(matrix.verifier,'scripts/internal/verify_ops_rule_validation_matrix.mjs');
    assert.equal(matrix.sha256,primary.receipt.files[matrix.verifier]);
    assert(hashPattern.test(matrix.sha256) && matrix.exitCode===0);
    assert.match(matrix.output,/^- fixtures: 13$/m);
    assert.match(matrix.output,/^- pass: 5$/m);
    assert.match(matrix.output,/^- fail: 0$/m);
    for (const screen of review.normal.screens) {
      assert.equal(config.observationInputs[screen.file],screen.sha256);
    }
    verifyRuleReview(review,name=>readFile(prefix+name));
  } else assert.fail('unregistered related UI observation');
}

// 전체 판독에서 UI에 적용되는 거부도 함께 모은다. 다른 영역의 실패는 UI 단독 판정을 바꾸지 않는다.
// 화면 재진입·검토 응답은 등록한 사건과 고정 Fixture의 저장 순서가 기준이다.
// 최초 조회에서 마스킹된 ID를 다시 정답으로 쓰지 않는다.
export function verifyHistoryReadback(spec,oracle,observed){
  const seed=spec.seed?.kind;
  const history=seed==='active-and-archived-event-records';
  const media=seed==='event-review-with-evidence';
  if(!history && !media && seed!=='event-record-and-review')return;
  const id=oracle.caseId,fixture=id.toLowerCase()+'-review4-fixture';
  const hash=loadOperator('./v390_ui_exact_oracle_runtime.mjs').stableDigest;
  const value=(index,field,expected)=>{
    const row=oracle.responses[index].assertionEvidence.filter(a=>a.path===field);
    assert(row.length===1 && row[0].valueDigest===hash(expected),'wrong event seed field: '+id+' '+field);
  };
  if(history){
    value(0,'status','ops-events');
    const archived=fixture+'-state-1';
    const ids=[fixture,archived,...Array.from({length:24},(_,i)=>archived+'-page-'+i)];
    value(0,'records.matchedRecords',ids.length);
    const page=(offset,archives)=>{
      const visible=archives?ids.slice(offset,offset+25):[fixture];
      const fields=visible.map(event=>[event,['v390-ui-exact-fixture-rule'],'review4-exact','snapshot+clip']);
      const query='?limit=25&offset='+offset+'&evidence=snapshot'+(archives?'&includeArchives=1':'');
      return {offset,archives,count:visible.length,rows:hash(visible),fields:hash(fields),query:hash(query)};
    };
    const active=page(0,false),first=page(0,true);
    assert.deepEqual(oracle.interaction.history,[active,first,page(25,true),first,active,first],
      'wrong event page, filter, history or restored rows');
    return;
  }
  const review='/ops/api/events/reviews/'+fixture;
  assert.equal(oracle.responses[1].urlPath,review,'wrong fixture review owner');
  value(1,'records[].review.reviewStatus','reviewing');
  if(!media){
    value(0,'storage.separateFromEventRecords',true);
    value(1,'records[].event.eventId',fixture);
    value(1,'records[].review.eventId',fixture);
    value(1,'records[].review.classification','unclassified');
    return;
  }
  const note='REVIEW4 '+id+' '+seed+' acceptance-owned review fixture '+fixture;
  value(1,'records[].review.note',{present:true,sha256:digest(note)});
  // 실행마다 달라지는 임시 루트만 별도 화면 원본에서 복원한다. 경로를 열거나 게시하지 않는다.
  const suffix='/clips/'+fixture+'.clip/evidence-manifest.json';
  const roots=[observed.before,observed.after].map(screen=>{
    const tokens=screen.text.split(/\s+/).filter(t=>t.endsWith(suffix));
    const dirs=new Set(tokens.map(t=>t.slice(0,-suffix.length)));
    assert(dirs.size===1 && /^\/[^\s]*\/media_server_v390_ui-[A-Za-z0-9]+$/.test([...dirs][0]),
      'missing event artifact owner');
    return [...dirs][0];
  });
  assert.equal(roots[0],roots[1],'changed event artifact owner');
  value(0,'records.records[].snapshotPath',roots[0]+'/snapshots/'+fixture+'.snapshot.jpg');
  value(0,'records.records[].clipPath',roots[0]+'/clips/'+fixture+'.clip/manifest.json');
}

// 등록된 응답 단언과 화면 판독을 동일 순서로 연결한다. Fixture 인자는 실제 요청·DOM에서 함께 확인한다.
function compareExactReadback(id,oracle,observed,legacyClientVa){
  const {exactRuntimeOracleFor}=loadOperator('./v390_ui_exact_oracle_catalog.mjs');
  const runtime=loadOperator('./v390_ui_exact_oracle_runtime.mjs');
  const catalog=exactRuntimeOracleFor(id);
  const spec=legacyClientVa?runtime.legacyClientVaOverlaySpec(catalog):catalog;
  assert(spec && oracle?.caseId===id && oracle.responses?.length===spec.requests.length &&
    oracle.dom?.length===spec.dom.length,'missing registered request or DOM');
  verifyHistoryReadback(spec,oracle,observed);
  const event=loadOperator('./v390_ui_exact_event_oracle_evaluator.mjs');
  const bindings=new Map();
  function bound(template,observed,refs=[]){
    if(!template || !template.includes('{'))return template===observed;
    const tokens=template.match(/\{\w+\}/g)??[];
    const pattern=template.split(/\{\w+\}/g).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('([^/?&#]+)');
    const match=new RegExp('^'+pattern+'$').exec(observed);
    if(!match)return false;
    return tokens.every((token,i)=>{
      const key=refs[i]??token;
      const value=decodeURIComponent(match[i+1]);
      if(!bindings.has(key))bindings.set(key,value);
      return bindings.get(key)===value;
    });
  }
  for(const [i,request] of spec.requests.entries()){
    const response=oracle.responses[i];
    assert(response.method===request.method && request.allowedStatuses.includes(response.status) &&
      bound(request.path,response.urlPath,request.fixtureRefs),'wrong exact response method, path or status: '+id);
    const samples=response.inspectedSamples,correlation=response.requestCorrelationEvidence;
    assert(response.sampleCount===Number(request.repeat?.count??1) && samples?.length===response.sampleCount &&
      response.sampleDigests?.length===samples.length && samples.every((sample,n)=>
        request.allowedStatuses.includes(sample.status) && hashPattern.test(sample.bodyDigest) &&
        response.sampleDigests[n]===sample.bodyDigest && message(sample.source) &&
        isDeepStrictEqual(sample.checkedKeys,request.forbiddenJsonKeys??[]) && isDeepStrictEqual(sample.matchedKeys,[])),
      'wrong or incomplete inspected response: '+id);
    const last=samples.at(-1);
    assert(response.bodyDigest===last.bodyDigest && response.status===last.status && response.source===last.source,
      'different final response sample: '+id);
    if(correlation || (request.correlationRequired!==false && response.source==='fresh-browser-fetch')){
      assert(correlation?.pass===true && correlation.requestObserved===true && correlation.expectedCaseId===id &&
        correlation.expectedMethod===request.method && correlation.expectedPath===response.urlPath,
        'wrong request correlation: '+id);
    }
    if(uiWindows.has(id) && response.urlPath.startsWith('/client/api/views') &&
      registeredExactCase(id).workflow.primaryControl.accountRole==='viewer')verifyViewerProjection(response);
    const assertions=request.assertions??request.jsonAssertions??[];
    if(assertions.length){
      assert.deepEqual(response.assertionEvidence?.map(a=>[a.operator,a.path]),assertions.map(a=>[a.operator,a.path]),
        'wrong response assertions: '+id);
      if(uiWindows.has(id)){
        const paths=[...new Set(assertions.map(a=>a.path).filter(p=>p && !p.startsWith('$')))];
        assert.deepEqual(response.fields?.map(f=>f.path),paths,'wrong model field coordinates: '+id);
        verifyMeasuredSelection(response);
        // matching-and-missing seed는 원본 사건 두 건 중 한 건에만 sidecar를 쓴다.
        // 추가 이력이 있어도 두 열의 행 위치, 타입과 실제 존재/부재를 잃어서는 안 된다.
        if(spec.seed?.kind==='matching-and-missing-vlm-sidecars'){
          const columns=assertions.filter(a=>a.operator==='matches-fixture-mode')
            .map(a=>response.fields.find(f=>f.path===a.path));
          const [records,observations]=columns;
          assert(columns.length===2 && columns.every(f=>f && f.omitted===0 && f.count>=2 &&
            f.selected.every(v=>typeof v==='boolean') && (!f.truncated || f.count===32)) &&
            records.count===observations.count && records.truncated===observations.truncated &&
            records.selected.every(Boolean) && observations.selected.includes(true) && observations.selected.includes(false),
            'missing event and sidecar pair');
        }
        for(const [j,a] of assertions.entries()){
          const f=response.fields.find(field=>field.path===a.path);
          if(!f)continue;
          assert(Number.isSafeInteger(f.count) && f.count>0 && f.count===f.selected.length &&
            typeof f.truncated==='boolean' && Number.isSafeInteger(f.omitted) && f.omitted>=0,
            'missing asserted model field: '+id+' '+a.path);
          if(a.operator.startsWith('contains-fixture') || a.operator==='non-empty'){
            const populated=value=>Array.isArray(value)?value.some(populated):value && typeof value==='object'?
              Object.keys(value).length>0:value!==null && value!==undefined && value!=='';
            assert(f.selected.some(populated),'empty required model: '+id+' '+a.path);
          }
          if(!id.startsWith('EVT-'))continue;
          if(f.omitted || f.truncated)verifyRetainedEventFields(f,response.measurement,spec.seed?.kind);
          const value=f.count===1?f.selected[0]:f.selected;
          // 가림이나 절단이 없는 표본은 원래 연산에서 읽은 값과 직접 대조한다.
          if(!f.omitted && !f.truncated)
            assert(response.assertionEvidence[j].valueDigest===runtime.stableDigest(value),
              'changed event model assertion: '+id+' '+a.path);
          if(!['equals','number','number-gte','boolean'].includes(a.operator))continue;
          const result=event.evaluateEventExactResponseAssertion({caseId:id,assertion:a,
            context:{rowLocalActualByPath:{[a.path]:value}}});
          assert(!f.omitted && !f.truncated && result.pass,
            'wrong asserted model value: '+id+' '+a.path);
        }
      }
    }
  }
  const {responseDerivedDomProjectionContractFor}=loadOperator('./v390_ui_exact_event_oracle_evaluator.mjs');
  for(const [i,dom] of spec.dom.entries()){
    const screen=oracle.dom[i];
    verifyDomOwner(id,dom,screen);
    // 부재 계약을 제외한 각 등록 요소는 다른 요소의 가시성으로 대체할 수 없다.
    if(dom.expectedExists!==false && !(dom.cardinality?.operator==='equals' && Number(dom.cardinality.value)===0))
      assert(screen.visibleCount>0,'no visible registered DOM: '+id+' '+dom.selector);
    const properties=dom.propertyAssertions??[];
    assert.equal(screen.propertyEvidence?.length??0,properties.length,'missing DOM property: '+id);
    for(const [n,p] of properties.entries()){
      const actual=screen.propertyEvidence[n];
      const values=[p.value].flat().map(value=>String(value??'').replace(/\{\w+\}/g,token=>{
        const value=bindings.get(dom.valueFixtureRefs?.[0]??token);
        assert(value,'missing DOM property owner: '+id);
        return value;
      }));
      assert(actual.name===p.name && actual.operator===p.operator && actual.valueDigest===runtime.stableDigest(values),
        'wrong DOM property assertion: '+id+' '+p.name);
    }
    if(uiWindows.has(id)){
      const coordinates=screen.screen;
      assert(coordinates?.visible===screen.visibleCount && coordinates.count===screen.count &&
        coordinates.geometry?.length===Math.min(screen.count,20) &&
        coordinates.geometry.filter(box=>box.bounds[2]>0 && box.bounds[3]>0).length>=
          Math.max(0,screen.visibleCount-(screen.count-coordinates.geometry.length)),
        'wrong visible DOM extent: '+id);
    }
    const attributes=screen.attributeEvidence;
    const expected=(Array.isArray(dom.requiredAttributes)?dom.requiredAttributes:
      Object.entries(dom.requiredAttributes??{}).map(([name,value])=>({name,value})))
      .filter(a=>a?.name && a.value!=null);
    assert(attributes?.pass===true && attributes.failureCode==='PASS' && attributes.failurePhase==='' &&
      attributes.candidateCount===screen.count && attributes.selectorDigest===digest(screen.selector) &&
      attributes.attributes?.length===expected.length,'wrong attribute binding: '+id);
    for(const [j,{name,value,operator='equals'}] of expected.entries()){
      const entry=attributes.attributes[j];
      assert(entry.name===name && entry.operator===operator && entry.pass===true &&
        (String(value).includes('{')?hashPattern.test(entry.expectedValueDigest):entry.expectedValueDigest===digest(String(value))) &&
        (name==='count'?runtime.compareNumber(screen.count,operator,value):entry.observations?.some(row=>
          row.pass===true && row.observedName===name && attributes.selectedIndices.includes(row.index) &&
          (operator!=='equals'||row.observedValueDigest===entry.expectedValueDigest))),
        'wrong observed attribute: '+id+' '+name);
    }
    const owners=dom.attributeOwners??[];
    assert(screen.attributeOwnerEvidence?.length===owners.length && owners.every((owner,j)=>{
      const row=screen.attributeOwnerEvidence[j];
      return row.nodeCount>0 && row.attributeCount===owner.attributes.length && bound(owner.selector,row.selector);
    }),'missing attribute owner: '+id);
    assert(Number.isSafeInteger(screen.count) && screen.count>=0 && Number.isSafeInteger(screen.visibleCount) &&
      screen.visibleCount>=0 && screen.visibleCount<=screen.count &&
      (dom.expectedExists===false?screen.count===0:screen.count>0 || dom.cardinality?.value===0 ||
        (id.startsWith('EVT-') && dom.assertions?.length)) &&
      (!dom.cardinality || runtime.compareNumber(screen.count,dom.cardinality.operator,dom.cardinality.value)),
      'wrong DOM cardinality: '+id);
    assert.equal(screen.semanticEvidence?.length??0,dom.assertions?.length??0,'missing DOM assertions: '+id);
    for(const [j,{operator,target}] of (dom.assertions??[]).entries()){
      const row=screen.semanticEvidence[j];
      assert(row.operator===operator && bound(target,row.target) && /^(?:[a-f0-9]{8}|[a-f0-9]{64})$/.test(row.responseValueDigest),
        'different screen assertion: '+id);
      const contract=responseDerivedDomProjectionContractFor({caseId:id,operator,target:row.target});
      if(target==='{fixtureId}')assert.equal(row.target,
        registeredExactCase(id).workflow.setup.find(s=>s.kind==='seed-reviewed-state')?.fixtureId,
        'different selected event');
      const evidence=row.compositeEvidence;
      // 추이·경계 전용 연산은 실제 표본에서 바로 계산하므로 복합 응답 투영을 생성하지 않는다.
      if(['samples-derived-from-responses','delta-equals-baseline','history-bounded',
          'sample-count-equals-observations','delta-equals-observations','does-not-claim-longrun-pass'].includes(operator)){
        assert(!evidence,'unexpected trend comparison');
        continue;
      }
      loadOperator('./v390_ui_exact_oracle_runtime.mjs').validateEventDomSemanticCompositeEvidence(evidence);
      assert(evidence.pass && evidence.actualBrowserExecution && !evidence.failedChecks.length &&
        evidence.observationPresent.pass && evidence.responseBaselineMatched.pass && evidence.fixtureObserved.pass &&
        (!evidence.declaredDomBinding || evidence.declaredDomBinding.pass) &&
        (!evidence.exactAttributeBinding || evidence.exactAttributeBinding.pass),'failed DOM comparison: '+id);
      const present=evidence.observationPresent;
      assert(present.selectorDigest===screen.attributeEvidence.selectorDigest && present.nodeCount===screen.count &&
        present.visibleCount===screen.visibleCount,'foreign DOM semantic observation: '+id);
      const p=evidence.responseDerivedDomProjection;
      if(!contract && !p){
        if(operator==='number-equals-response')assert(evidence.responseBaselineMatched.comparedPathCount>0,
          'missing response or projection');
        continue;
      }
      if(contract){
        const setup=registeredExactCase(id).workflow.setup.find(s=>s.kind==='seed-reviewed-state');
        const identity=(contract.identityPrefix||'')+setup.fixtureId+(contract.collectionPath==='integrations'?'-delivery':'');
        const owner=digest(contract.collectionPath+'\n'+identity);
        verifyEventProjection(p,contract,spec.seed?.kind,identity,id,oracle.responses.flatMap(r=>r.fields??[]));
        assert(p?.fieldEvidence?.every((f,i)=>f.responseOwnerDigest===owner &&
          f.nameDigest===digest(event.normalizedProjectionKey(contract.fields[i]?.[1])) &&
          f.observedValueDigest===f.projectedValueDigest && f.observedValueCount===f.projectedValueCount),
          'different projected owner or rendered value: '+id);
      }
      assert(p?.caseIdDigest===digest(id) && p.operatorDigest===digest(operator) && p.targetDigest===digest(row.target) &&
        p.pass && p.failureCode==='PASS' && (!contract || p.fieldCount===contract.fields.length) && p.matchedFieldCount===p.fieldCount &&
        p.fieldEvidence.every(f=>f.pass && f.valuesPass && f.orderPass && f.responseOwnerCount===1 &&
          (operator==='number-equals-response'?f.matchedValueCount===1 && f.projectedValueCount>0:
            f.matchedValueCount===f.projectedValueCount)),'wrong owner or projected DOM field: '+id);
    }
  }
}

// 실제 판정과 사전 조사에서 동일한 기능·영역·입력·관측 좌표의 요구를 사용한다.
// 실행 원본과 독립 결정이 생기기 전에는 영수증이나 PASS를 생성하지 않는다.
// 생산자와 판독기는 동일한 실제 조작의 값 좌표만 공유한다. 값의 의미와 합격은 독립 판정한다.
// 진입 세션과 조작 세션은 다를 수 있다. 폼 제출·역할 전환 뒤의 실제 주 조작을 결속한다.
export function verifyPrimaryAction(item,child,legacyClientVa=false){
  const {workflow,oracle,caseId}=item;
  const primary=workflow.primaryControl;
  const matches=item.actions.filter(a=>a.actionId===oracle.primaryActionId);
  assert.equal(matches.length,1,'missing or repeated primary action');
  const [action]=matches;
  const binding=workflow.setup.find(step=>step.kind==='bind-action-role-session');
  assert(primary.accountRole===(binding?.accountRole??item.accountRole) &&
    primary.route===(binding?.route??item.screenRoute) && (!binding || binding.required===true),'wrong effective role or route');
  assert.deepEqual(workflow.controlSequence.find(x=>x.actionId===action.actionId),action,'runtime control sequence differs');
  assert(workflow.cleanup.length && workflow.cleanup.every(c=>c.kind && c.cleanupId.startsWith(caseId+':')) &&
    workflow.independentReadback?.identity===oracle.independentReadbackIdentity && oracle.independentReadbackIdentity &&
    (action.submitSelector??action.selector??null)===primary.selector &&
    action.semanticCompletion.controlSelector===primary.selector && oracle.primaryControlSelector===primary.selector &&
    action.semanticCompletion.correlationId===oracle.primaryActionCorrelationId,'control, readback or cleanup differs');
  if(child){
    const actual=child.observed.action;
    assert(child.caseId===caseId && child.actionId===action.actionId && child.route===primary.route &&
      child.role===primary.accountRole && actual.actionId===child.actionId && actual.actionKind===action.kind &&
      actual.controlSelector===primary.selector && actual.correlationId===oracle.primaryActionCorrelationId &&
      child.observed.semanticReadback?.observation,'wrong action, role, target or independent readback');
    verifyScopeReadback(item,child.observed);
    const exact=child.observed.semanticReadback.observation.actual?.exactRuntimeOracle;
    if(caseId==='EVT-004'){
      const filter=exact?.interaction?.declaredVisibleControlValue;
      assert(filter?.selectorDigest===digest('#dashIncidentTimelineSource') && filter.status==='PASS' &&
        filter.candidatePolicy==='exact-first-control' && filter.expectedValueDigest===digest('log-tail') &&
        filter.observedValueDigest===filter.expectedValueDigest,'wrong incident timeline log filter');
    }
    if(!loadOperator('./v390_ui_exact_oracle_runtime.mjs').isExistingSpecializedExactOracle(item) &&
      action.kind!=='execute-endpoint-action')compareExactReadback(caseId,exact,child.observed.semanticReadback.observation,legacyClientVa);
    const completion=action.semanticCompletion;
    const readback=child.observed.semanticReadback;
    const {validateSemanticReadback,clientLiveCompositionFromTransition,materializeComposedClientPostconditions}=
      loadOperator('./v390_ui_completion_oracle_lib.mjs');
    const expectation=completion.readbackExpectation;
    let expectedReadbackExpectation=expectation;
    if(clientLiveCompositionFromTransition(completion.localTransition)){
      const tileOf=selector=>/^\[data-tile="(\d+)"\] /.exec(selector)?.[1];
      const snapshots=readback.observation.beforeSnapshots??{};
      const tiles=new Set([...Object.keys(snapshots),...exact.dom.map(d=>d.selector)].map(tileOf).filter(Boolean));
      const tile=tileOf(primary.selector)??[...tiles][0];
      assert(tiles.size===1 && tiles.has(tile),'missing unique registered playback tile');
      expectedReadbackExpectation={...expectation,
        postconditions:materializeComposedClientPostconditions(expectation.postconditions,tile)};
    }
    if(['RULE-001','RULE-002','RULE-003'].includes(caseId)){
      const catalog=readback.observation.actual;
      const [collection,cells]=({'RULE-001':['vaRules',9],'RULE-002':['rules',6],
        'RULE-003':['builtInProfiles+profiles',7]})[caseId];
      assert(catalog?.exists===true && catalog.visible===true && catalog.collectionKey===collection &&
        catalog.recordCount>0 && catalog.rendered?.rowCount===catalog.recordCount &&
        catalog.rendered.cellCount>=cells && catalog.rendered.labels.length===catalog.rendered.cellCount &&
        message(catalog.rendered.text),'missing rendered catalog rows');
      // 고정된 공식 시드의 첫 표시 행을 페이지의 실제 열과 대조한다.
      const [labels,fields]=({
        'RULE-001':[['ID','채널','이벤트 템플릿','프로파일','Tracker/Re-ID','영역/라인','출력','상태','작업'],
          /^9301 UI Fulltest VA Four Scene .*?9201 감지 9101 .*?Tracking off Re-ID off .*?활성/],
        'RULE-002':[['ID','구분','종류','대상','조건','작업'],/^9201 이벤트 감지 사람 (?:사람 )?기본 이벤트(?: |$)/],
        'RULE-003':[['ID','검출기','FPS','입력','추적 대상','사용처','작업'],
          /^1 server-config 기본 프로파일 미제공 640x640 .*?사람, 차량/],
      })[caseId];
      assert.deepEqual(catalog.rendered.labels,labels,'wrong rendered catalog columns: '+caseId);
      assert(fields.test(catalog.rendered.text.trim().replace(/\s+/g,' ')),'wrong rendered catalog fields: '+caseId);
    }
    const reason=validateSemanticReadback(readback,{
      actionId:action.actionId,controlSelector:primary.selector,executedControlSelector:actual.executionOwnerSelector,
      correlationId:completion.correlationId,expectedReadbackIdentity:completion.readback.identity,
      expectedBehaviorSha256:completion.expectedBehaviorSha256,expectedReadbackExpectation,
    },true);
    assert(!reason,'invalid primary readback: '+reason);
    if(expectation?.independentRejectedReadbackRequired || caseId==='RULE-097'){
      const evidence=readback.observation.rejectedActionReadback;
      const input=workflow.inputs.find(r=>r.kind==='rejected-endpoint-fixture').actualValue;
      assert(evidence?.schema==='media-server.v390-ui-rejected-action-readback.v1','missing rejected action');
      if(caseId==='RULE-097'){
        const dom=evidence.domScopeReadback,codes=evidence.httpStatuses;
        assert(primary.accountRole==='viewer' && evidence.fixtureId===input.allowedRuleId &&
          Object.keys(input).every(k=>evidence[k]===input[k]) && evidence.visibleViewCount===1 &&
          evidence.scopedViewerBoundaryObserved===true && evidence.sessionCreated===false &&
          codes?.length===3 && [403,404].includes(codes[0]) && [403,404].includes(codes[1]) && codes[2]===400 &&
          dom?.schema==='media-server.v390-ui-browser-callback-result.v1' && dom.callbackId==='runner.scoped-viewer-dom' &&
          dom.assignedSourceNodeCount===1 && dom.blockedSourceNodeCount===0 && dom.blockedViewTextAbsent===true &&
          dom.disallowedRuleTextAbsent===true,'wrong viewer scope or session acceptance');
      }else{
        const variants=input.body.variants??[input.body.variant];
        const conflict=input.body.conflictRuleId;
        assert(evidence.fixtureId===(conflict??input.body.ruleId??input.path.split('/').at(-1)) &&
          (conflict?evidence.validRuleId===input.body.validRuleId && evidence.rejectedRuleAbsent===true:
            evidence.variants===variants.length) && variants.length===expectation.independentProductErrors.length &&
          (caseId==='RULE-101'?evidence.analysisTemplateMismatchRejected===true &&
            evidence.profileTemplateMismatchRejected===true && evidence.rejectedRuleAbsent===true:evidence.errorMatched===true),
          'wrong rejected relationship target');
        assert.deepEqual(evidence.httpStatuses,variants.map(v=>['inactive-view','inactive-channel'].includes(v)?404:400),
          'wrong rejected relationship statuses');
      }
    }
    if(caseId==='RULE-092'){
      const fixture=workflow.inputs.find(row=>row.kind==='rejected-endpoint-fixture').actualValue;
      const proof=readback.observation.rejectedActionReadback;
      assert(proof?.schema==='media-server.v390-ui-rejected-action-readback.v1' &&
        proof.fixtureId===String(fixture.body.duplicateId) && proof.method==='POST' &&
        proof.endpoint==='/lab/analysis/rules' && proof.httpStatus===400 && proof.errorMatched===true &&
        proof.registryUnchanged===true && proof.beforeCount===1 && proof.afterCount===proof.beforeCount,
        'missing duplicate rejection or registry changed');
    }
  }
}

export function primaryCoordinate(children,owner,path) {
  const child=children?.get(owner?.id);
  assert(child && owner && message(child.actionId) && hashPattern.test(child.sha256) &&
    hashPattern.test(child.traceSha256),'missing measured child action');
  assert(child.role===owner.role && child.route===owner.route,'collected action role or route differs');
  assert(Array.isArray(path) && path.length,'missing child observation path');
  let value=child.observed;
  for (const key of path) {
    assert(value && typeof value==='object' && message(key) && Object.hasOwn(value,key),'missing child observation');
    value=value[key];
  }
  assert(value!==undefined);
  return {caseId:owner.id,actionId:child.actionId,summarySha256:child.sha256,traceSha256:child.traceSha256,
    path,valueSha256:digest(JSON.stringify(value))};
}

// 봉인된 원본과 검토자가 선택한 실행으로 영수증의 좌표만 만든다. 판정·관측 문장은 만들지 않는다.
export function measurementReferences(definition,area,{collection,receipt,sealed,uiReceipt,uiObservations,stabilizationReceipt,stabilizationObservations}={}){
  const {id}=definition;
  assert(definition.areas.includes(area));
  if(id==='VMS-ACCEPTANCE'&&area==='stabilization'&&receipt){
    const retained=collection && collection.commit!==receipt.commit ?
      retainedCampaign(projectRoot,receipt.commit,process.env.MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT??process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT):undefined;
    return {deployments:campaignPlatforms(path.join(projectRoot,'.media_server.test'),receipt,retained)};
  }
  if(area==='actual-ui' && (uiWindows.has(id)||scopeScreens.has(id))){
    if(intakeScreens.has(id))return {primary:intakePrimary(id,collection,receipt)};
    const child=collection.children.get(id);
    const owner=definition.uiCases.find(row=>row.id===id),refs={};
    if(uiWindows.has(id)){
      verifyWindow(id,child);
      refs.window=primaryCoordinate(collection.children,owner,['featureWindow']);
    }
    if(scopeScreens.has(id)){
      verifyScopeReadback(registeredExactCase(id),child.observed);
      refs.scopeReadback=primaryCoordinate(collection.children,owner,['scopeReadback']);
      // 표시 분기는 동일 UI 수집본의 실제 저장·재조회와 함께 판독한다.
      if(id==='UI-028'||id==='UI-030'){
        const save=registeredExactCase('UI-023');
        verifyPrimaryAction(save,collection.children.get(save.caseId));
        refs.savedProfile=primaryCoordinate(collection.children,{id:save.caseId,role:save.accountRole,route:save.screenRoute},
          ['scopeReadback','change']);
      }
    }
    return refs;
  }
  if((area==='stabilization' && (gateWindows.has(id) || uiReceipt)) ||
     (['30min','120min'].includes(area) && (uiReceipt || stabilizationReceipt))){
    const result={};
    if(area==='stabilization' && gateWindows.has(id)){
      result.roleSources=sealed.roles.get(id);
      assert(result.roleSources?.length,'missing sealed role observations');
    }
    const support=directActions.get(id)?.[0]??(area==='stabilization' && (id==='LAB-072'||staticCommands(definition).length)?
      supportingScreen.get(id):undefined);
    if((definition.uiCases.length || support) && uiReceipt){
      assert(uiReceipt.id===(support??id) && uiReceipt.area==='actual-ui' && supportedReceipt(receipt,uiReceipt) && digest(uiObservations)===uiReceipt.observations.sha256);
      const {checks}=JSON.parse(uiObservations);
      const kinds=id==='LAB-072'?['normal','error','boundary']:area==='stabilization' && registryMedia.has(id)?
        (id==='MEDIA-004'?['normal','error']:['normal','error','boundary']):
        area==='stabilization' && (gateWindows.has(id) || accountScreens.has(id) || operatorScreens.has(id) || scopedSources.has(id) || vlmWindows.has(id))?
        ['normal','error','boundary']:support?['normal']:screenConditions(definition,area);
      if((area==='stabilization' ? needsUiNormal(definition)
        : !definition.areas.includes('stabilization')) && !kinds.includes('normal'))kinds.push('normal');
      result.supplements=Object.fromEntries(kinds.map(kind=>[kind,{
        id:support??id,area:'actual-ui',kind,observationsSha256:uiReceipt.observations.sha256,observed:checks[kind].observed,
        reason:'같은 후보에서 이 조건의 실제 주 조작·화면 결과를 역할별 응답과 대조한다.',
      }]));
    }
    if(stabilizationReceipt && durationBaseline(definition,area,'normal')){
      const base=stabilizationReceipt;
      assert(base.id===id && base.area==='stabilization' && receipt.area===area && receipt.id===id &&
        supportedReceipt(receipt,base) &&
        digest(stabilizationObservations)===base.observations.sha256,'foreign duration baseline');
      const {checks}=JSON.parse(stabilizationObservations);
      result.supplements??={};
      for(const kind of ['normal','error','boundary']){
        if(!durationBaseline(definition,area,kind))continue;
        const observed=checks[kind]?.observed;
        const direct=result.supplements[kind];
        assert(message(observed) && (!direct || (kind==='normal' && directActions.has(id) && direct.id===support)),
          'missing or duplicate functional baseline');
        const link={id,kind,area:'stabilization',observationsSha256:base.observations.sha256,observed,
          reason:'동일 후보의 기능별 조건과 별도 장시간 실행의 반복·반환을 대조한다.'};
        result.supplements[kind]=direct?[direct,link]:link;
      }
    }
    return result;
  }
  return {};
}

// 후속 판독 도구가 선택한 원본에서 초안만 채운다. 실행 결과·기대값·독립 판정을 생성하지 않는다.
export function attachMeasurementReferences(draft,definition,area,inputs){
  const result=structuredClone(draft);
  const {supplements,...references}=measurementReferences(definition,area,inputs);
  for(const [key,ref] of Object.entries(references)){
    if(Object.hasOwn(result,key))assert.deepEqual(result[key],ref,'conflicting observation source');
    result[key]=ref;
  }
  if(area==='stabilization' && (hasOperatorMeasurement(definition.id) || scopedSources.has(definition.id)) && inputs.sealed?.files){
    for(const [kind,sources] of Object.entries(operatorMeasurements(definition,inputs.sealed))){
      if(!sources.length)continue;
      const check=result.checks[kind],observed=JSON.stringify(sources.map(s=>readMeasurement(inputs.sealed.read,s)));
      if(check.sources)assert.deepEqual(check.sources,sources,'conflicting operator measurement');
      if(Object.hasOwn(check,'observed'))assert.equal(check.observed,observed);
      Object.assign(check,{sources,observed});
    }
  }
  if(references.roleSources && inputs.sealed?.read){
    for(const [kind,check] of Object.entries(result.checks)){
      if(!roleAnchor(definition,kind) || screenConditions(definition,area).includes(kind) || check.sources)continue;
      const source=roleResponse(references.roleSources,inputs.sealed.read,definition,kind);
      const sources=kind==='normal'?[source,...ruleSupport(definition.id,inputs.sealed.files,inputs.sealed.read)]:[source];
      if(kind==='normal' && incidentViews.has(definition.id)){
        for(const command of stabilizationCommands([definition])){
          const [file,...other]=[...inputs.sealed.files.keys()].filter(f=>f.endsWith('-'+command.slice(7)+'.log'));
          assert(file && !other.length,'missing incident contract '+command);
          sources.push({file,sha256:inputs.sealed.files.get(file),lines:[1,inputs.sealed.read(file).toString().trimEnd().split(/\r?\n/).length]});
        }
      }
      if(kind==='normal' && definition.id==='RULE-018'){
        const files=inputs.sealed.files;
        const matches=[...files.keys()].filter(f=>f.endsWith('-v390-review4-lab-core-api.log'));
        assert.equal(matches.length,1,'missing basic template source');
        const [file]=matches;
        const lines=inputs.sealed.read(file).toString('utf8').split(/\r?\n/);
        const found=lines.flatMap((s,i)=>{
          if(!s.startsWith('{'))return [];
          const r=JSON.parse(s);
          return r.method==='POST' && r.route==='/lab/analysis/rules' && r.status===201?[i+1]:[];
        });
        assert.equal(found.length,1,'ambiguous basic template creation');
        sources.push({file,sha256:files.get(file),lines:[found[0],found[0]+2]});
      }
      if(kind==='normal' && incidentViews.get(definition.id)==='unifiedResolutionWorkspace')
        sources.push(resolutionSource(source,inputs.sealed.read));
      const observed=JSON.stringify(sources.map(s=>readMeasurement(inputs.sealed.read,s)));
      if(Object.hasOwn(check,'observed'))assert.equal(check.observed,observed);
      Object.assign(check,{sources,observed});
    }
  }
  for(const [kind,entry] of Object.entries(supplements??{}))for(const link of [entry].flat()){
    const check=result.checks[kind];
    if(screenConditions(definition,area).includes(kind) || (kind!=='normal' && durationBaseline(definition,area,kind)) ||
       (area==='stabilization' && registryMedia.has(definition.id) && kind!=='normal')){
      assert(!Object.hasOwn(check,'sources'),'UI condition cannot use a substitute gate log');
      if(Object.hasOwn(check,'observed'))assert.equal(check.observed,link.observed);
      check.observed=link.observed;
    }
    const list=check.supplements??=[];
    const prior=list.filter(row=>row.id===link.id && row.area===link.area && row.kind===kind);
    if(!prior.length)list.push(link);
    else assert.deepEqual(prior,[link],'conflicting supplemental observation');
  }
  return result;
}

export function executionRequirement(feature,area) {
  const {id,definition:def}=feature;
  assert(def.areas.includes(area),'area outside registration');
  const actions=area==='actual-ui'?def.uiCases:[];
  return {id,area,file:id+'/'+area+'.json',expected:expectationsForArea(def,area),
    ...(['30min','120min'].includes(area)?{durationProducer:durationProducer(id)}:{}),
    actions,runners:def.runners,fixtures:def.fixtures,oracles:def.oracles,
    support:area==='actual-ui'?relatedUiActions.get(id):undefined};
}

// 같은 제품에서 도구가 바뀐 경우 최초 관측과 변경 검토를 구분한다.
// 단일 부모 이력의 모든 모드·blob을 대조한다. 중간 복원과 새 실행물은 별도 회귀다.
// 녹화용 별도 실행 파일은 제품 아카이브를 입력으로만 사용한다. 생산자·링크·모드와
// 독립 검토 전이를 모두 확인한다. 다른 모드의 입력 변경은 같은 증거로 인정하지 않는다.
function separateSearchSeed(snapshot,file,parent,next){
  if(file!=='test/vms/search_detail_seed.cpp')return false;
  const at=(rev,name)=>snapshot.git('show',rev+':'+name).toString();
  const before=at(parent,file),after=at(next,file);
  for(const rev of [parent,next]){
    const project=at(rev,'CMakeLists.txt'),runner=at(rev,'test/vms/search_detail_browser.mjs');
    const builder=at(rev,'scripts/internal/recording_archive_fixture.py');
    if(!project.includes('add_library(media_server_runtime STATIC') || /search_detail_seed|test\/vms|file\s*\(\s*GLOB/i.test(project) ||
       !runner.includes("const archive = path.join(path.dirname(binary), 'libmedia_server_runtime.a');") ||
       !runner.includes("const source = path.join(root, '"+file+"');") ||
       !runner.includes("const tool = path.join(directory, 'search-seed');") ||
       !runner.includes("'scripts/internal/recording_archive_fixture.py'), source, archive, '-o', tool]") ||
       !runner.includes("sdkChildCommand(tool, [storage, String(anchor), ...(['events','pages','duration'].includes(mode) ? [mode] : [])]") ||
       !builder.includes('*fixtures, *absolute_inputs(includes)') || !builder.includes('str(archive),') ||
       !at(rev,file).includes('const bool duration = argc == 4 && std::string(argv[3]) == "duration";'))return false;
  }
  // 비교·선택·저장 경로가 바뀌는 수정은 보수적으로 보류한다. 조건부 본문도 원문 지문 검토 대상이다.
  const cut='    if (!store.Finish(&error))';
  const addition=after.indexOf('    std::ostringstream timeline;\n    if (duration) {\n');
  const finish=after.indexOf(cut,addition);
  if(addition<0 || finish<=addition || !after.slice(addition,finish).endsWith('\n    }\n'))return false;
  const body=after.slice(addition,finish);
  if(/^\s*#|^    }[^\n]*\n[\s\S]+/m.test(body))return false;
  const prefix=after.slice(0,addition).replace('#include "recording/recording_search_reader.h"\n','').replace(/    \/\/ [^\n]*\n$/,'');
  return prefix+after.slice(finish).replace('std::cout << "{" << timeline.str();','std::cout << "{";')===before;
}

export function reviewedRunDelta(root,from,to,features) {
  root=fs.realpathSync(root);
  const snapshot=snapshotFor(root),{git}=snapshot;
  assert([from,to].every(id=>/^[0-9a-f]{40}$/.test(id)));
  snapshot.ancestor(from,to);
  const changes=new Map(),paths=new Map();
  let parent=from;
  const commits=git('rev-list','--reverse','--parents',from+'..'+to).toString().trim();
  for(const row of commits?commits.split('\n'):[]){
    const [next,base,...extra]=row.split(' ');
    assert(!extra.length && parent===base,'nonlinear review history');
    const pairs=git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff','--ignore-submodules=none','-z',parent,next,'--').toString().split('\0');
    for(let i=0;i<pairs.length-1;i+=2){
      const file=pairs[i+1], [oldMode,mode,before,after,status]=pairs[i].slice(1).split(' ');
      if(status==='A' && mode==='100644' && /^test\/fixtures\/feature-reviews\/[a-f0-9]{64}\.json$/.test(file)){
        assert.equal(snapshot.blobHash(after),path.basename(file,'.json'));continue;
      }
      assert(status==='M' && mode===oldMode && /^100(644|755)$/.test(mode),'execution input mode or path changed: '+file);
      if(file===attestationsFile || file==='docs/development-backlog.md')continue;
      // 도구·등록 변경은 원래 소유자 수를 줄이지 않고 게시한 독립 판정에서만 인정한다.
      const policy=file===definitionsFile || file===inventoryFile || file==='AGENTS.md' || /^docs\/[\w.-]+\.md$/.test(file);
      const tool=separateSearchSeed(snapshot,file,parent,next) || file==='test/vms/linux_cgroup_consumer.patch' || /^(scripts\/internal|test\/vms)\/[\w.-]+\.(mjs|py|sh)$/.test(file) &&
        !/(?:sdk|build_profile|build_owner|official_test_environment|focused_sdk)/i.test(file);
      assert(policy||tool,'review changed execution inputs: product execution input changed: '+file);
      const history=paths.get(file)??[];
      assert(!history.some(step=>step.before===after || step.after===after),'intermediate restoration: '+file);
      history.push({parent,next,before,after,mode,tool});
      paths.set(file,history);
    }
    parent=next;
  }
  assert.equal(parent,to);
  // 새 판정에서 직전 판정으로 계속 위임하지 않는다. 최초 실행부터 각 변경 직전의
  // 실제 게시본을 읽어 같은 파일의 모든 중간 전이와 마지막 소유자 집합을 대조한다.
  if(paths.size && !features)features=currentRegistry(root);
  for(const [file,history] of paths){
    const owners=features.filter(f=>Object.hasOwn(f.files,file));
    const uses=d=>d.changedPaths.includes(file) || groups.some(g=>d[g].includes(file));
    const retained=new Set();
    for(const [index,step] of history.entries()){
      const {parent,next,before,after,mode,tool}=step;
      let end=history[index+1]?.parent;
      if(tool || owners.length){
        // 예전 판정의 끝점 뒤에 다른 소유자가 같은 도구를 갱신한 경우 당시 게시본을 읽는다.
        // 현재 기능에 실제 쓰인 입력은 호출자가 원본·최종 blob과 다시 비교한다.
        if(!end && owners.length && to!==snapshot.head && snapshot.tree(snapshot.head).get(file)?.blob!==after){
          snapshot.ancestor(to,snapshot.head);
          const nextEdit=git('rev-list','--reverse','--first-parent',to+'..'+snapshot.head,'--',file)
            .toString().trim().split('\n')[0];
          assert(nextEdit,'missing later input change');
          end=snapshot.parentOf(nextEdit);
        }
        const hash=snapshot.blobHash(after);
        let rows=owners;
        if(end){
          const beforeOwners=snapshot.defs(parent).filter(uses);
          const required=beforeOwners.map(d=>d.id);
          const registered=snapshot.defs(end).filter(uses);
          rows=[...priorInputReviews(root,snapshot,end,registered).entries()].map(([id,f])=>({...f,id}));
          for(const id of required)retained.add(id);
          for(const row of rows){
            assert(row.reviewed && matchesInputOwner(row,file,hash,parent,required.length?required:registered.map(d=>d.id)),
              'unreviewed intermediate tool owner: '+file);
            snapshot.ancestor(next,row.reviewTarget.candidate);
            snapshot.ancestor(row.reviewTarget.candidate,end);
          }
        }
        assert(rows.length && rows.every(f=>f.reviewed && f.files[file]===hash &&
          f.sharedInputs?.[file]?.predecessor===parent) &&
          [...retained].every(id=>rows.some(f=>f.id===id)),'unreviewed tool transition: '+file);
        for(const row of rows)retained.add(row.id);
      }else if(file===inventoryFile && end){
        // 기존 표를 그대로 두고 같은 단일 부모 변경에서 정의와 함께 추가한 승인 범위만 인정한다.
        const original=git('show',parent+':'+file),updated=git('show',next+':'+file);
        const previous=splitInventory(original),current=splitInventory(updated);
        assert(digest(previous.historical)===legacyInventoryHash && original.at(-1)===10 &&
          updated.subarray(0,original.length).equals(original) && updated.at(-1)===10 &&
          current.scopes.length>previous.scopes.length,'intermediate inventory is not append-only');
        const added=current.scopes.slice(previous.scopes.length);
        const ids=new Set(snapshot.defs(parent).map(d=>d.id));
        const fresh=snapshot.defs(next).filter(d=>!ids.has(d.id));
        assert.deepEqual(fresh.map(d=>d.id).sort(),added.map(s=>s.id).sort(),'scope and definition additions differ');
        for(const [id,review] of priorInputReviews(root,snapshot,end,fresh)){
          assert(review.reviewed && review.reviewTarget.base===parent && review.reviewTarget.candidate===next &&
            isDeepStrictEqual(review.scope,added.find(s=>s.id===id)),'missing independent inventory addition: '+id);
          snapshot.ancestor(next,end);
        }
      }else if(file===definitionsFile && end){
        const prior=new Map(snapshot.defs(parent).map(d=>[d.id,d])),updated=snapshot.defs(next);
        const changed=updated.filter(d=>!isDeepStrictEqual(prior.get(d.id),d));
        assert(changed.length && [...prior.keys()].every(id=>updated.some(d=>d.id===id)),'unreviewed intermediate registration');
        for(const review of priorInputReviews(root,snapshot,end,changed).values()){
          assert(review.reviewed,'unreviewed intermediate definition');
          snapshot.ancestor(next,review.reviewTarget.candidate);
          snapshot.ancestor(review.reviewTarget.candidate,end);
        }
      }else assert(!end,'unreviewed intermediate policy: '+file);
      changes.set(file,{parent:history[0].parent,before:history[0].before,after,mode,
        ...(history.length>1?{transitions:history.map(({parent,next,before,after})=>({parent,next,before,after}))}:{})});
    }
  }
  return changes;
}

export function readinessByArea(root, features, {uiOnly=false, evidenceRoot=process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT, collection, requireCampaign=false}={}) {
  root=fs.realpathSync(root);
  const reasons=[], uiReasons=[];
  function reject(reason,ui) {
    reasons.push(reason);
    if (ui) uiReasons.push(reason);
  }
  try {
    validateLedgerChanges(root);
  } catch (error) {
    reject('current source ledger: '+error.message.split('\n')[0],true);
    return {reasons,uiReasons};
  }
  const snapshot=snapshotFor(root);
  const runCommits=new Map(),deltas=new Map();
  function changes(from,to){
    const key=from+'/'+to;
    if(!deltas.has(key))deltas.set(key,reviewedRunDelta(root,from,to,registered(root,snapshot)));
    return deltas.get(key);
  }
  let boundCollection=false;
  const officialAreas=new Map(), qualified=new Map(), supplements=[];
  // 한 동기 판정 안에서만 같은 비공개 경로와 지문을 재사용한다. 기능 원본은 개별 판독한다.
  const shared=new Map();
  const common=(base,ref)=>{
    const key=JSON.stringify([base,ref?.file,ref?.sha256]);
    if (!shared.has(key)) {
      const data=bytes(base,ref?.file);
      assert(hashPattern.test(ref.sha256) && digest(data)===ref.sha256,'run artifact digest differs');
      shared.set(key,readRunnerSummary(data));
    }
    return shared.get(key);
  };
  const reviewedUi=new Map(),transportActions=new Map();
  let liveAdmissions=null,collectionProducer;
  const uiRoot=process.env.MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT??evidenceRoot;
  const acceptance=collection?.acceptance??collection;
  let retained,latestStabilization;
  if (requireCampaign) {
    assert(collection && !uiOnly,'missing closed UI campaign');
    if(acceptance.commit!==collection.commit){
      try{
        retained=retainedCampaign(root,acceptance.commit,uiRoot);
        assert.deepEqual(retained.acceptance,acceptance);
        assert(retained.source.commit===collection.commit && retained.source.tree===collection.tree &&
          retained.invocation===collection.id && retained.binary===collection.binary && retained.sdk===collection.sdk &&
          retained.platform===collection.platform,'foreign closed collection');
      }catch(error){reject('VMS-ACCEPTANCE/equivalence:'+error.message.split('\n')[0],false);retained=null;}
    }
  }
  for (const f of [...features].sort((a,b)=>Number(a.id==='VMS-ACCEPTANCE')-Number(b.id==='VMS-ACCEPTANCE'))) {
    const def=f.definition, required=uiOnly ? def.areas.filter(a=>a==='actual-ui') : def.areas;
    if (uiOnly && !required.length) continue;
    if (!def.implemented || !f.reviewed) {reject(f.id+':'+(def.implemented?'review-'+f.reviewDecision:'unimplemented'),required.includes('actual-ui'));continue;}
    for (const area of required) {
      try {
        const requiredInput=executionRequirement(f,area);
        if(def.normalByArea?.[area] && requiredInput.durationProducer===null)
          assert.fail('missing repeated feature operation');
        const areaRoot=area==='actual-ui'?uiRoot:area==='stabilization' && f.inherited?.stabilization?
          process.env.MEDIA_SERVER_VALIDATION_STABILIZATION_EVIDENCE_ROOT??evidenceRoot:evidenceRoot;
        assert(areaRoot && f.evidence[area],'not-run');
        const evidenceBase=fs.realpathSync(areaRoot);
        const raw=bytes(evidenceBase,requiredInput.file);
        assert(digest(raw)===f.evidence[area],'receipt digest differs');
        const r=JSON.parse(raw);
        assert(r.id===f.id && r.area===area && r.schema==='media-server.current-feature-execution.v1' && r.mode==='actual-product' &&
          r.result==='PASS' && r.cleanup==='PASS' && !r.firstFailure && r.fixture===false && /^[a-f0-9]{32}$/.test(r.invocationId),'ineligible run');
        assert(/^[a-f0-9]{40}$/.test(r.commit) && /^[a-f0-9]{40}$/.test(r.tree),'source identity differs');
        let target=f.executionTarget ?? f.reviewTarget;
        let executionFiles=f.files, reviewedTools;

        if (Object.hasOwn(f.inherited ?? {},area)) {
          const link=f.inherited[area];
          assert(message(link.equivalence),'missing execution and Oracle equivalence judgment');
          assert.deepEqual(link.environment,[r.binary,r.sdk,r.configuration,r.platform],'inherited environment differs');
          assert(/^[a-f0-9]{40}$/.test(link.publication),'invalid original publication');
          snapshot.ancestor(link.publication,target.base);
          const original=snapshot.defs(link.publication).find(d=>d.id===f.id);
          const prior=priorInputReviews(root,snapshot,link.publication,[original]).get(f.id);
          assert(!prior.executionTarget && !prior.inherited?.[area] && prior.reviewed &&
            prior.evidence[area]===f.evidence[area],'inherited requires an original same-target execution');
          assert.deepEqual(prior.scope,f.scope,'inherited scope differs');
          if(Object.hasOwn(link,'toolDiffSha256')){
            // 원래 승인 이후의 실제 전 구간을 묶는다. 추가 실행의 base는 변경 소스 게시 뒤일 수 있다.
            const delta=snapshot.git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff',
              '--ignore-submodules=none','-z',link.publication,target.candidate,'--');
            assert.equal(link.toolDiffSha256,digest(delta),'unreviewed tool diff');
            assert.equal(link.reviewSha256,prior.review,'original independent decision differs');
            assert(!f.executionTarget,'focused publication is not tool inheritance');
            const {changedPaths,normalByArea,...contract}=original;
            const {changedPaths:updated,normalByArea:currentAreas,...currentContract}=f.definition;
            assert.deepEqual(contract,currentContract,'inherited contract differs');
            assert.deepEqual(expectationsForArea(original,area),expectationsForArea(f.definition,area),'inherited expectation differs');
            assert(changedPaths.every(p=>updated.includes(p)));
            assert.deepEqual(Object.keys(prior.files).sort(),Object.keys(f.files).sort());
            reviewedTools=changes(prior.reviewTarget.candidate,target.candidate);
            executionFiles=prior.files;
          }else{
            assert.deepEqual(prior.files,f.files,'inherited inputs differ');
            assert.deepEqual(original,f.definition,'inherited contract differs');
          }
          target=prior.reviewTarget;
        }
        assert(r.commit===target.candidate && r.tree===target.tree,
          'execution differs from reviewed candidate');
        if (!runCommits.has(r.commit)) {
          snapshot.git('merge-base','--is-ancestor',r.commit,'HEAD');
          runCommits.set(r.commit,snapshot.git('rev-parse',r.commit+'^{tree}').toString().trim());
        }
        assert(runCommits.get(r.commit)===r.tree,'source tree differs');
        assert.deepEqual(r.files,executionFiles,'execution input identity differs');
        const outcome=common(evidenceBase,r.outcome);
        for (const [file,hash] of Object.entries(executionFiles)) {
          const entry=snapshot.tree(r.commit).get(file);
          if (hash===null) {
            assert(!entry,'run retained replaced input: '+file);
            continue;
          }
          const current=snapshot.source(file);
          assert(entry && current && entry.mode===current.mode,'run source mode differs: '+file);
          const delta=reviewedTools?.get(file);
          if(delta)assert(delta.before===entry.blob && delta.after===current.blob &&
            snapshot.blobHash(entry.blob)===hash && current.hash===f.files[file],'reviewed tool bytes differ');
          else assert(entry.blob===current.blob && current.hash===hash,'run source bytes differ');
        }
        assert(['binary','sdk','configuration'].every(k=>hashPattern.test(r[k])) && message(r.platform),'binary or environment identity missing');
        const artifact=ref=>{
          const data=bytes(evidenceBase,ref?.file);
          assert(hashPattern.test(ref.sha256) && digest(data)===ref.sha256,'run artifact digest differs');
          return JSON.parse(data);
        };
        // 424개 자식이 있는 공통 요약도 한 판독 안에서는 같은 경로·지문으로 한 번만 읽는다.
        const identity=common(evidenceBase,r.identity), producer=common(evidenceBase,r.summary), observations=artifact(r.observations);
        const focused = area==='actual-ui' && identity.suite==='feature-ui';
        let focusedRead=file=>bytes(evidenceBase,file);
        if (f.executionTarget) {
          assert(focused,'separate execution requires a focused browser invocation');
          // 기존 집중 실행의 사전 예약과 독립 판정에서 고정한 수집 원본을 연결한다.
          const binding=f.executionInputs[area];
          const approval=common(evidenceBase,binding.approval);
          const {row}=common(evidenceBase,binding.reservation),plan=common(evidenceBase,binding.plan);
          const host=common(evidenceBase,binding.host), map=common(evidenceBase,binding.map);
          const candidate={commit:r.commit,tree:r.tree};
          const rootAtExecution=path.dirname(plan.approvalFile);
          assert(path.isAbsolute(rootAtExecution) && path.basename(plan.approvalFile)===binding.approval.file);
          assert(unique(plan.order) && plan.priorL2===approval.focused[0] && plan.maxL2===approval.focused[1]);
          assert.equal(row.cumulative,plan.priorL2+1+plan.order.indexOf(row.mode),'reservation order differs');
          assert.equal(row.output,path.join(rootAtExecution,row.mode));
          const ownerFile=row.mode+'-owner.json';
          assert.equal(row.owner,path.join(rootAtExecution,ownerFile));
          const owner=common(evidenceBase,{file:ownerFile,sha256:map[ownerFile]});
          if (Object.hasOwn(plan.tools,'reuse.json')) {
            const environment=common(evidenceBase,{file:'reuse.json',sha256:plan.tools['reuse.json']});
            assert.deepEqual(environment.execution,candidate);
            assert(environment.sdk===r.sdk && [environment.platform,environment.release,environment.arch].join(' ')===r.platform);
          } else {
            assert(row.platform===r.platform && host.platform===r.platform,'reserved platform differs from the host');
          }
          assert.deepEqual(identity,{id:r.invocationId,suite:'feature-ui',pid:outcome.pid,pgid:outcome.pgid,...candidate},
            'invocation identity differs from the reserved candidate');
          assert.equal(outcome.residualAtFinish,0,'observed residual at first exit');
          assert.equal(row.collection,'same-candidate-auxiliary');
          assert.equal(row.feature,'VMS-ACCEPTANCE');
          const reservedFor=plan.roleActionPlans['--'+row.mode].filter(action=>action.feature===f.id);
          assert.deepEqual(reservedFor,[{feature:f.id,actions:r.cases.map(c=>c.id)}],'reserved feature actions differ');
          assert.deepEqual(row.source,candidate);
          assert.deepEqual(row.buildSource,candidate);
          assert(plan.commit===r.commit && plan.tree===r.tree && plan.approvalSha256===binding.approval.sha256 &&
            row.plan===binding.plan.sha256 && plan.order.includes(row.mode) && Date.parse(row.startedAt)>=1000*Number(snapshot.git('show','-s','--format=%ct',r.commit).toString()),
            'reservation plan differs from approved candidate');
          assert(approval.candidate===r.commit && approval.tree===r.tree && row.approval===binding.approval.sha256 &&
            row.state==='reserved-start' && row.kind==='verification' && approval.browser.includes(row.mode) &&
            Number.isSafeInteger(row.cumulative) && row.cumulative>approval.focused[0] && row.cumulative<=approval.focused[1] &&
            row.binarySha256===r.binary && row.sdk===r.sdk,'wrong execution approval or reservation');
          const config=artifact(r.configurationArtifact),build=artifact(r.candidateBuild);
          assert.deepEqual(build.source,candidate);
          assert(config.selection==='--'+row.mode && config.candidateBuildSha256===r.candidateBuild.sha256 &&
            r.configurationArtifact.sha256===r.configuration && build.native.binary===r.binary && build.native.sdk===r.sdk);
          assert(host.candidate===r.commit && host.exit===0 && host.reason==='success' &&
            host.residual.length===0 && host.sent.length===0 && host.requestedSignals.length===0);
          assert.deepEqual(host.ownerOutcomes,[outcome]);
          assert.deepEqual(host.command,['node','test/vms/bundle_browser.mjs','--'+row.mode,path.join(build.directory,'media_server'),r.commit,row.output]);
          assert.deepEqual(owner.command,host.command);
          assert(owner.candidate===r.commit && owner.pid===host.ownerPid && owner.pid>1 &&
            host.births[owner.pid]>0 && host.births[identity.pid]>0 && identity.pid===outcome.pid,'owner process differs');
          const prefix='VMS-BUNDLE/'+r.invocationId+'/';
          focusedRead=file=>{
            if (row.mode==='review-supplement' && file===producer.independentDecision.file) return bytes(evidenceBase,file);
            const original=row.mode+'/'+file;
            const data=bytes(evidenceBase,original);
            assert.equal(digest(data),map[original],'original execution artifact differs');
            return data;
          };
          for(const ref of [r.configurationArtifact,r.candidateBuild,r.identity,r.outcome]) {
            assert(ref.file.startsWith(prefix) && digest(focusedRead(ref.file))===ref.sha256,'reservation invocation differs');
          }
          assert.equal(map[binding.host.file],binding.host.sha256);
          if (row.mode==='review-supplement') {
            assert(['EVT-061','SAFE-041'].includes(f.id) && producer.collection && producer.independentDecision);
            const derived=common(evidenceBase,binding.derivation);
            assert.deepEqual(derived.source,candidate);
            assert.deepEqual(derived.ids[f.id],{file:requiredInput.file,sha256:f.evidence[area]});
            assert.deepEqual(derived.collection,producer.collection);
            assert.deepEqual(derived.decision,producer.independentDecision);
            assert.equal(map[row.mode+'/'+producer.collection.file],producer.collection.sha256);
          } else {
            assert(!producer.collection && !binding.derivation && config.ids.includes(f.id));
            for(const ref of [r.summary,r.observations,{file:requiredInput.file,sha256:f.evidence[area]}]) {
              assert.equal(digest(focusedRead(ref.file)),ref.sha256,'runner-issued receipt or observations differ');
            }
          }
          assert.equal(binding.host.file,row.mode+'-host.json');
          assert.equal(binding.reservation.file,row.mode+'-reservation.json');
        }
        const cleanup=focused ? outcome : outcome.cleanup;
        assert(cleanup?.groupAbsent===true && cleanup.exitCode===0 && cleanup.errors?.length===0 && cleanup.signals?.length===0,'supervisor cleanup incomplete');
        // 수집 원본은 종료 후 같은 실행을 다시 판독하는 호출에서만 대조한다.
        const collected = collection && area==='actual-ui' && !focused;
        if(area==='actual-ui' && (clientRoleUi.has(f.id) || pendingEventCases.has(f.id)))
          assert(collected,'missing primary UI collection and supporting observations');
        if(collected && (Object.hasOwn(ruleControls,f.id) || ['AUTH-036','UI-093','RULE-069','UI-018','AUTH-033','RULE-098','RULE-100'].includes(f.id))){
          const owner=def.uiCases.find(c=>c.id===f.id);
          const raw=collection.children.get(f.id)?.observed;
          checkControlObservation(f.id,raw?.controlObservation,raw,collection.children.get(f.id)?.traceSha256);
          const ref=primaryCoordinate(collection.children,owner,f.id==='RULE-098'
            ? ['semanticReadback','observation','rejectedActionReadback']:['controlObservation']);
          const check=observations.checks[Object.hasOwn(ruleControls,f.id)||['UI-093','UI-018','RULE-098','RULE-100'].includes(f.id)?'normal':'boundary'];
          assert((check.sources??[check.source]).some(x=>isDeepStrictEqual(x,ref)),'missing control coordinate');
        }
        if(collected && (uiWindows.has(f.id)||scopeScreens.has(f.id))){
          const refs=measurementReferences(def,area,{collection,receipt:r});
          for(const [key,value] of Object.entries(refs))assert.deepEqual(observations[key],value,'wrong primary coordinate '+key);
        }
        if (area==='actual-ui' && f.id==='EVT-024') {
          assert(collected,'official bounded dashboard observation required');
          const observed=collection.children?.get(f.id)?.observed;
          const oracle=observed?.semanticReadback?.observation?.actual?.exactRuntimeOracle;
          assert(oracle,'missing bounded dashboard observations');
          verifyBoundedDashboard(oracle);
        }
        if (area==='actual-ui' && relatedUiActions.has(f.id)) {
          assert(collected,'official collection and supporting action required');
        }
        if (requireCampaign || area==='120min' || (area==='stabilization' && (reviewedTools || def.stabilizationCommands ||
          intakeScreens.has(def.id) || tapLifecycle.has(def.id)))) {
          if(requireCampaign && acceptance.commit!==collection.commit){
            let source=area==='actual-ui'?collection:acceptance;
            if(area==='stabilization' && r.commit!==acceptance.commit){
              const link=f.inherited?.stabilization;
              assert(link && reviewedTools && !f.executionTarget && link.reviewSha256 &&
                f.reviewTarget.candidate && target.candidate===r.commit,'missing original stabilization equivalence');
              snapshot.ancestor(f.reviewTarget.candidate,acceptance.commit);
              // 원실행 하나만 인용한다. 새 예약을 시작하면 개별 구 판정으로 빈 자리를 채울 수 없다.
              if(!latestStabilization){
                const feature=read(path.join(root,'.media_server.test'),'v460-vms/VMS-ACCEPTANCE/feature-run.json');
                const row=campaignRun(feature,area,r,r,file=>bytes(path.join(root,'.media_server.test'),file),producer);
                latestStabilization=row;
              }
              assert(latestStabilization.invocation===r.invocationId && latestStabilization.head===r.commit &&
                latestStabilization.tree===r.tree,'mixed stabilization origins');
              source=r;
            }
            assert(retained && r.commit===source.commit && r.tree===source.tree,'campaign candidate differs');
            if(area!=='actual-ui')assert(r.binary===retained.binary && r.sdk===retained.sdk && r.platform===retained.platform,
              'different build or environment across candidates');
            admittedReceipts.set(r,retained);
          }else if(requireCampaign && r.commit!==collection.commit){
            // 사용자가 승인한 도구 차이만 인정한다. 하나의 공식 UI, 연속 부하와 동일 세대 증명은 분할하지 않는다.
            assert(area==='stabilization' && !f.executionTarget && !gateWindows.has(f.id) &&
              !inactiveRuleFeatures.includes(f.id) && !directActions.has(f.id) &&
              !needsUiNormal(def) && !def.stabilizationCommands &&
              r.binary===collection.binary && r.sdk===collection.sdk && r.platform===collection.platform &&
              !Object.values(observations.checks).some(check=>check.supplements?.length),'campaign candidate differs');
            snapshot.ancestor(f.reviewTarget.candidate,collection.commit);
            const throughPublication=changes(r.commit,collection.commit);
            for(const file of Object.keys(executionFiles))if(throughPublication.has(file)){
              assert.deepEqual(throughPublication.get(file),reviewedTools?.get(file),'missing area tool equivalence');
            }
          }else if(requireCampaign)assert.equal(r.tree,collection.tree,'campaign tree differs');
          if (area!=='actual-ui') {
            const binding=[r.invocationId,r.identity,r.outcome,r.summary,r.binary,r.sdk,r.platform,r.configuration,r.approval];
            const runKey=area==='stabilization' && !requireCampaign?area+'/'+r.commit:area;
            if (!officialAreas.has(runKey)) {
              const runner=area==='120min' ? digest(snapshot.git('show',r.commit+':scripts/internal/verify_v390_server_longrun.mjs')) : undefined;
              const primary=area==='120min' ? snapshot.git('worktree','list','--porcelain','-z').toString()
                .split('\0',1)[0].slice('worktree '.length) : root;
              officialAreas.set(runKey,{binding,...readOfficialArea(evidenceBase,r,outcome,producer,runner,
                path.join(primary,'.media_server.test'),requireCampaign?features.map(item=>item.definition):undefined)});
            }
            const sealed=officialAreas.get(runKey);
            assert.deepEqual(sealed.binding,binding,'mixed official runs for one area');
            // 단독 판독에도 등록된 UI 조건을 다른 명령의 직접 좌표로 바꾸지 않는다.
            compareChecks(sealed.read,sealed.files,observations,{...sealed.supervision,
              roles:sealed.roles,
              inventoryTotal:def.id==='SAFE-200'?new Set([
                ...JSON.parse(snapshot.git('show',r.commit+':'+manifestFile)).items,
                ...JSON.parse(snapshot.git('show',r.commit+':'+definitionsFile)).features,
              ].map(item=>item.id)).size:undefined},def);
          }
        }
        if (collected) {
          assert(identity.suite==='ui' && identity.purpose==='collect-ui' && r.invocationId===collection.id &&
            r.commit===collection.commit && r.tree===collection.tree && r.identity.sha256===collection.identity &&
            r.outcome.sha256===collection.outcome && r.summary.sha256===collection.summary &&
            outcome.summarySha256===r.summary.sha256 && outcome.id===r.invocationId &&
            outcome.purpose==='collect-ui' && outcome.result==='COLLECTED' && outcome.firstFailure===null &&
            outcome.reportedCleanup==='PASS' && outcome.resourceHold===false && outcome.publishProducer===false &&
            outcome.summaryErrors?.length===0 && !cleanup.residualAtFinish &&
            producer.purpose==='collect-ui' && producer.firstFailure===null && producer.uiFulltestPass===false &&
            producer.finalEvidenceEligible===false && producer.policyV4Evaluation?.exactComplete===true,
            'reviewed UI collection differs');
          for (const key of ['binary','sdk','configuration','platform']) {
            assert.equal(r[key],collection[key],'collection environment differs: '+key);
          }
          collectionProducer=producer;
          // 검토자가 지정한 실제 자식의 관측 값을 원본에서 다시 찾는다. 조작 의미는 독립 판독 대상이다.
          for (const kind of ['normal','error','boundary']) {
            const sample=observations.checks?.[kind];
            const refs=sample?.sources??[sample?.source];
            assert(Array.isArray(refs) && refs.length,'missing child measurements');
            assert.deepEqual(refs[0],sample.source);
            const seen=new Set();
            for(const ref of refs){
              const owner=requiredInput.actions.find(c=>c.id===ref?.caseId);
              const key=JSON.stringify([ref?.caseId,ref?.path]);
              assert(!seen.has(key),'repeated child coordinate');
              seen.add(key);
              assert.deepEqual(primaryCoordinate(collection.children,owner,ref.path),ref,'child observation differs');
            }
          }
          for (const c of requiredInput.actions) {
            // 검토 대상 Git 원본으로 이전 UI Map과 요약 문구를 구분한다.
            const legacyClientVa=c.id==='CLIENT-021' && digest(snapshot.git('show',
              r.commit+':scripts/internal/v390_ui_exact_client_safe_oracles.mjs'))===
              '6146d05f9b8923ee9bdc9ef5ba7d3305f73d930541129caa4b882964c24bb101';
            const item=legacyClientVa?JSON.parse(snapshot.git('show',
              r.commit+':test/fixtures/v390_ui_native_exact_cases.json')).cases.find(row=>row.caseId===c.id):
              registeredExactCase(c.id);
            verifyPrimaryAction(item,collection.children.get(c.id),legacyClientVa);
            const ref=r.cases?.find(row=>row.id===c.id)?.source;
            assert.deepEqual(primaryCoordinate(collection.children,c,ref?.path),ref,'child action differs');
          }
          boundCollection=true;
        } else if (focused) {
          assert(Number.isSafeInteger(outcome.pid) && outcome.pid>1 && outcome.pgid===outcome.pid && identity.pid===outcome.pid &&
            producer.ownerOutcomeSha256===r.outcome.sha256 && def.runners.includes(producer.runner) &&
            producer.runnerSha256===executionFiles[producer.runner], 'focused runner ownership differs');
        } else {
          assert(identity.purpose!=='collect-ui' && producer.purpose!=='collect-ui' && outcome.purpose!=='collect-ui' &&
            outcome.id===r.invocationId && outcome.result==='PASS' && outcome.firstFailure===null &&
            outcome.reportedCleanup==='PASS' && outcome.resourceHold===false,'supervisor invocation differs');
        }
        const suites={'actual-ui':['ui','release','feature-ui'],stabilization:['stabilization'],'30min':['server-30','release'],'120min':['server-120','release']};
        assert(identity.id===r.invocationId && suites[area].includes(identity.suite) && producer.invocationId===identity.id &&
          producer.result===(collected?'COLLECTED':'PASS') && producer.cleanup?.status==='PASS' && producer.sourceProvenance?.commitSha===r.commit &&
          !producer.fixture && !producer.contractFixture,'producer identity or suite differs');
        if (area==='30min' || area==='120min') {
          assert(producer.schema==='media-server.v390-server-longrun.v2' && producer.realDurationEvidence===true &&
            producer.durationMinutes===Number.parseInt(area) && producer.durationEvidence?.eligibleRealDuration===true &&
            producer.iterationEvidence?.valid===true,'missing measured duration');
        } else if (area==='actual-ui') {
          const browser = focused
            ? producer.schema==='media-server.current-feature-ui-run.v1' && producer.featureId===f.id && producer.actualBrowserExecution===true &&
              producer.observationsSha256===r.observations.sha256 && producer.mode==='actual-product' && producer.fixture===false
            : producer.schema==='media-server.v390-test-acceptance-bundle.v1' && ['actual','actual-ui-only'].includes(producer.executionMode) &&
              producer.policyV4Evaluation?.suiteClosure?.actualBrowserExecution===true;
          assert(browser,'missing actual UI producer');
        } else assert(producer.suite==='stabilization' && producer.releaseVerified===false,'wrong stabilization result');
        assert(observations.featureId===f.id && observations.invocationId===r.invocationId && observations.mode==='actual-product' &&
          observations.fixture===false && observations.area===area && observations.result==='PASS','unbound feature observations');
        const expected=requiredInput.expected;
        for (const kind of ['normal','error','boundary']) {
          const sample=observations.checks?.[kind];
          assert(sample?.result==='PASS' && sample.expected===expected[kind] && message(sample.observed) &&
            def.oracles.includes(sample.oracle) && sample.oracleSha256===executionFiles[sample.oracle], 'missing direct oracle '+kind);
        }
        assert.deepEqual(r.expect,expected,'execution oracle differs');
        assert.deepEqual(r.outcomes,{normal:'PASS',error:'PASS',boundary:'PASS'},'oracle readback incomplete');
        if (area==='actual-ui') {
          assert.deepEqual(observations.cases,r.cases,'UI observations differ');
          assert(r.actualBrowserExecution===true && Array.isArray(r.cases) && r.cases.length===def.uiCases.length,'missing UI executions');
          for (const c of def.uiCases) {
            const rows=r.cases.filter(row=>row.id===c.id);
            assert(rows.length===1 && rows[0].result==='PASS' && rows[0].role===c.role && rows[0].route===c.route &&
              rows[0].control===c.control && rows[0].action===c.action && rows[0].oracleSha256===executionFiles[c.oracle], 'UI action/oracle not qualified');
          }
          if (intakeScreens.has(f.id)){
            assert(collection,'official primary action required for review intake');
            assert(focused,'review intake must also bind the official action');
            assert.deepEqual(observations.primary,measurementReferences(def,area,{collection,receipt:r}).primary);
          }
          if (['EVT-061','SAFE-041','RULE-104','SRC-032'].includes(f.id)) {
            assert(focused,'review intake requires independent event transport evidence');
            // 계획과 조작은 위에서 Git 원본 및 도구 전이를 확인한 실행 당시 입력에 귀속된다.
            const actions=verifyIntakeCollection({id:f.id,definition:def,files:executionFiles},r,producer,observations,focusedRead);
            if(actions)transportActions.set(f.id,actions);
          }
          if (focused && ['VMS-EVENTS','VMS-EVIDENCE','VMS-TIMELINE','VMS-SEARCH','VMS-SEARCH-DETAIL'].includes(f.id)) {
            verifyStoredCases(r,observations,focusedRead);
          }
          if (f.id==='VMS-LIVE' && focused) {
            liveAdmissions=verifyLiveShutdown(r,focusedRead);
          }
          if (f.id==='VMS-INTEGRATIONS' && focused) {
            const prefix='VMS-BUNDLE/'+r.invocationId+'/';
            const config=bytes(evidenceBase,prefix+'configuration.json');
            assert.equal(digest(config),r.configuration);
            const inputs=JSON.parse(config).observationInputs;
            const read=file=>{
              const raw=bytes(evidenceBase,prefix+file);
              assert.equal(digest(raw),inputs[file]);
              return raw;
            };
            const {normal}=JSON.parse(read('integrations-step-1.json'));
            const before=JSON.parse(read('integrations-before-cleanup.json'));
            assert.deepEqual(before.cases,observations.cases);
            assert.deepEqual(before.cases.find(row=>row.id==='VMS-INTEGRATIONS-ALERT').normal,normal);
            const image='integrations-fixture-form-1180-ko.png';
            assert.equal(normal.primary.image.file,image);
            assert.equal(digest(read(image)),normal.primary.image.sha256);
            loadOperator('../../test/vms/integrations_browser.mjs').verifyIntegrationForm(normal.primary,normal.id);
          }
          if (f.id==='VMS-USERS' && focused) {
            verifyAccountObservation(r,file=>bytes(evidenceBase,file));
          }
          if (collection) reviewedUi.set(f.id,{definition:def,receipt:r,observations,focused,collected,sha256:f.evidence[area]});
        }
        if (requireCampaign) {
          if(f.id==='VMS-ACCEPTANCE'||f.id==='SAFE-212'){
            const base=path.join(projectRoot,'.media_server.test');
            const feature=read(base,'v460-vms/VMS-ACCEPTANCE/feature-run.json');
            const origin=area==='stabilization' && latestStabilization?.invocation===r.invocationId?r:acceptance;
            const row=campaignRun(feature,area,origin,r,file=>bytes(base,file),producer);
            assert(r.commit===origin.commit&&row.evidence.processGroup===outcome.cleanup.pgid&&
              outcome.cleanup.pgid===outcome.cleanup.pid&&Number.isSafeInteger(outcome.cleanup.pid)&&outcome.cleanup.pid>1&&
              outcome.cleanup.exitCode===0&&outcome.id===producer.invocationId,'different campaign owner');
            if(f.id==='VMS-ACCEPTANCE'&&area==='stabilization'){
              const ui={invocationId:collection.id,identity:{sha256:collection.identity},summary:{sha256:collection.summary},
                outcome:{sha256:collection.outcome}};
              campaignRun(feature,'actualUI',collection,ui,file=>bytes(base,file),collectionProducer);
              assert.deepEqual(observations.deployments,campaignPlatforms(base,acceptance,retained),'deployment approvals differ');
            }
          }
          const key=f.id+'/'+area;
          qualified.set(key,{sha256:r.observations.sha256,checks:observations.checks,receipt:r,focused,primary:observations.primary});
          for (const kind of ['normal','error','boundary']) {
            const links=observations.checks[kind].supplements ?? [];
            assert(Array.isArray(links),'invalid supplements');
            for (const link of links) {
              assert(link.area!==area,'supplement must identify another area');
              supplements.push({key,link,area,kind});
            }
          }
        }
      } catch (error) { reject(f.id+'/'+area+':'+error.message.split('\n')[0],area==='actual-ui'); }
    }
  }
  if(collection)try{
    verifyPendingMedia(features.map(f=>f.definition),reviewedUi,requireCampaign?qualified:null,
      file=>bytes(fs.realpathSync(uiRoot),file),collection.children);
  }catch(error){reject('VMS-EVENTS/media:'+error.message.split('\n')[0],!requireCampaign);}
  for (const [id,[feature]] of relatedUiActions) {
    if (!reviewedUi.has(id)) continue;
    try {
      verifyRelatedUiAction(id,reviewedUi.get(id),reviewedUi.get(feature),file=>bytes(fs.realpathSync(uiRoot),file));
      if(['UI-019','UI-020','UI-021'].includes(id)){
        const live=reviewedUi.get('VMS-LIVE');
        assert(live?.focused && live.receipt.commit===collection.commit && live.receipt.tree===collection.tree);
        const {displays}=live.observations.cases.find(row=>row.id==='VMS-LIVE-VIEWER').boundary;
        assert.deepEqual(displays.map(row=>row.viewport),[320,390,760,1180,1600]);
        for(const display of displays){
          loadOperator('../../test/vms/shell_browser.mjs').checkWorkspace(display.workspace,'/client/live',display.viewport,display.theme,id==='UI-019');
          assert(display.paintWidth>0 && display.paintHeight>0 && display.workspace.rows.some(r=>r.kind==='video'));
        }
      }
    } catch (error) { reject(id+'/actual-ui:'+error.message.split('\n')[0],true); }
  }
  // 토큰 GET만으로 세션 전환·편집·렌더를 인정하지 않는다. 같은 기능의 실제 화면 판독도 요구한다.
  if(requireCampaign)for(const {id,definition} of features){
    if((!gateWindows.has(id) && !needsUiNormal(definition)) || !definition.uiCases.length || !definition.areas.includes('stabilization'))continue;
    try{
      const checks=qualified.get(id+'/stabilization')?.checks;
      if(!checks)continue; // 이 영역의 미실행 또는 최초 부적격 사유가 이미 있다.
      const primary=reviewedUi.get(id);
      assert(primary && primary.receipt.commit===collection.commit && primary.receipt.tree===collection.tree);
      verifyScreenLinks(definition,qualified);
    }catch(error){reject(id+'/stabilization:'+error.message.split('\n')[0],false);}
  }
  if(collection)for(const {id,definition} of features){
    if(!clientSummaries.has(id) && !clientRoles.has(id))continue;
    const areas=clientRoleUi.has(id)?definition.areas:[clientSummaryUi.has(id)?'actual-ui':'stabilization'];
    for(const area of areas){
      const ui=area==='actual-ui',key=id+'/'+area;
      if(!requireCampaign && (!ui || !clientRoleUi.has(id)))continue;
      const owner=ui?reviewedUi.get(id):qualified.get(key);
      if(!owner)continue; // 주 조작 또는 안정화 미실행 사유가 이미 기록됐다.
      try{
        verifyClientSupport(id,area,owner,reviewedUi,file=>bytes(fs.realpathSync(uiRoot),file));
      }catch(error){reject(key+':'+error.message.split('\n')[0],ui);}
    }
  }
  // 역할별 공식 화면과 독립적인 Live 재생·권한·ICE·종료는 같은 후보의 격리 실행을 공유한다.
  if(requireCampaign)for(const id of ['CLIENT-002','CLIENT-004','CLIENT-021','MEDIA-017','SRC-024']){
    const key=id+'/stabilization',stage=qualified.get(key);
    if(!stage)continue;
    try{
      verifyLiveSupport(id,stage.receipt,qualified.get('VMS-LIVE/actual-ui'),file=>bytes(fs.realpathSync(uiRoot),file));
    }catch(error){reject(key+':'+error.message.split('\n')[0],false);}
  }
  if(requireCampaign)for(const id of ['EVT-001','EVT-003','EVT-026']){
    const key=id+'/stabilization',stage=qualified.get(key);
    if(!stage)continue;
    try{
      verifyDashboardSupport(id,stage.receipt,qualified.get('VMS-OPS-DASHBOARD/actual-ui'),file=>bytes(fs.realpathSync(uiRoot),file));
    }catch(error){reject(key+':'+error.message.split('\n')[0],false);}
  }
  if(requireCampaign)for(const id of ['EVT-038','EVT-048']){
    const key=id+'/stabilization',stage=qualified.get(key);
    if(!stage)continue;
    try{
      const support=reviewedUi.get('EVT-061');
      assert(support?.focused && transportActions.has('EVT-061'),'missing real dry-run/dashboard transport interval');
      compareUiExecution(stage.receipt,support.receipt,true);
      assert.notEqual(support.receipt.invocationId,reviewedUi.get(id).receipt.invocationId);
    }catch(error){reject(key+':'+error.message.split('\n')[0],false);}
  }
  for (const {key,link,area} of supplements) {
    try { compareSupplement(link,qualified); }
    catch (error) { reject(key+':'+error.message.split('\n')[0],area==='actual-ui'); }
  }
  // UI 종료 후 같은 후보의 보조 근거를 확인한다. 다른 공식 영역은 전체 캠페인에서 대조한다.
  if (collection) {
    // 라이브에서 실제 접수가 없으면 동일 후보 규칙 효과의 별도 비어 있지 않은 실측이 필요하다.
    if(liveAdmissions===0){
      try {
        const support=reviewedUi.get('RULE-035');
        assert(support?.focused && support.receipt.commit===collection.commit && support.receipt.tree===collection.tree);
        assert(verifyLiveShutdown(support.receipt,file=>bytes(fs.realpathSync(uiRoot),file))>0);
      } catch {reject('VMS-LIVE/actual-ui:missing actual shutdown admissions',true);}
    }
    // 공통 경계 원본은 그 기능의 정상·오류·경계 판독을 대체할 수 없다.
    for(const [support,dependents] of [
      ['VMS-EVENTS',['VMS-SEARCH','VMS-SEARCH-DETAIL','VMS-EVIDENCE','VMS-REVIEW']],
      ...['VMS-BUNDLE','VMS-SHELL','VMS-AUTH'].map(id=>[id,['VMS-LIVE']])
    ]){
      for(const id of dependents){
        const primary=reviewedUi.get(id);
        if(!primary)continue;
        const other=reviewedUi.get(support);
        if(!other?.focused || other.receipt.commit!==primary.receipt.commit || other.receipt.tree!==primary.receipt.tree)
          reject(id+'/actual-ui:missing boundary evidence '+support,true);
      }
    }
  }
  if(requireCampaign) for(const {definition:def,id} of features){
    for(const area of ['30min','120min']){
      if(!def.normalByArea?.[area] || !qualified.has(id+'/'+area))continue;
      try{
        const links=qualified.get(id+'/'+area)?.checks.normal.supplements??[];
        const baseline=def.areas.includes('stabilization')?'stabilization':'actual-ui';
        const target=links.filter(link=>link.id===id && link.area===baseline && link.kind==='normal');
        assert.equal(target.length,1,'missing functional baseline for duration');
        compareSupplement(target[0],qualified);
      }catch(error){reject(id+'/'+area+':'+error.message.split('\n')[0],false);}
    }
  }
  if (requireCampaign) for (const id of inactiveRuleFeatures) {
    if (!features.some(f=>f.id===id)) continue;
    try {
      verifyAvailabilityLinks(id,qualified);
      const support=reviewedUi.get('SRC-022');
      const cases=support.observations.cases;
      assert(features.some(f=>f.id==='RULE-099') && support.focused && cases.length===1 &&
        cases[0].id==='SRC-022' && cases[0].boundary.availability,'missing full channel availability');
      assert.deepEqual(JSON.parse(support.observations.checks.boundary.observed),
        [{id:'SRC-022',observed:cases[0].boundary}]);
    } catch (error) { reject(id+':'+error.message.split('\n')[0],false); }
  }
  if (requireCampaign) for (const [id,[support]] of directActions) {
    if (!features.some(f=>f.id===id)) continue;
    try {
      verifyDirectSupport(id,reviewedUi.get(support),collection,file=>bytes(fs.realpathSync(uiRoot),file));
      for (const area of features.find(f=>f.id===id).definition.areas) {
        assert(supplements.some(({key,link,kind})=>key===id+'/'+area && link.id===support && link.area==='actual-ui' &&
          kind==='normal' && link.kind==='normal'),
          'missing direct action supplement for '+area);
      }
    } catch (error) { reject(id+':'+error.message.split('\n')[0],false); }
  }
  if (collection && !boundCollection) reject('missing independently reviewed UI collection',true);
  // 개별 기능과 교차 영역의 판독을 먼저 끝낸다. 통합 항목으로 누락된 개별 판정을 대신할 수 없다.
  if(requireCampaign && features.some(f=>f.id==='VMS-ACCEPTANCE') && reasons.length)
    reject('VMS-ACCEPTANCE:individual area or campaign evidence incomplete',false);
  return {reasons,uiReasons};
}

// 원장 단독 입력의 후속 변경도 기존 독립 기능 판정을 쓴다. 변경 직전 Git 부모가
// 선행 바이트·모드와 필수 소비자를 정한다. 재검토 때도 같은 전이를 가리켜야 한다.
// 최종 판독과 승인 누락 반례가 같은 전이 검사를 쓴다.
export function matchesInputOwner(feature,file,hash,parent,required) {
  const link=feature?.sharedInputs?.[file];
  return Boolean(feature?.reviewed && feature.definition.changedPaths.includes(file) && feature.files[file]===hash &&
    link?.predecessor===parent && message(link.reason) && unique(link.required) && required.length>0 &&
    link.required.length===required.length && required.every(owner=>link.required.includes(owner)));
}

// 기존 신뢰 정책으로 보호되는 단 한 번의 독립 반환이다. 두 구간 외에는
// 정정 권한이 없으며 당시 판정·정의·실행 자료를 다시 쓰지 않는다.
const consumerCorrectionDigest = '353e9f55dd6ffb4843f9da471943dce1fd3ef7703efcdf38d487bc390454a3f8';
function publishedConsumerCorrection(snapshot) {
  if(snapshot.consumerCorrection)return snapshot.consumerCorrection;
  const {git,tree,head,ancestor}=snapshot;
  const name='test/fixtures/feature-reviews/'+consumerCorrectionDigest+'.json';
  const history=git('rev-list','--first-parent',head,'--',name).toString().trim().split('\n');
  assert(history.length===1 && history[0],'missing or replaced consumer correction');
  const [publication]=history;
  const raw=git('show',publication+':'+name);
  assert(tree(publication).get(name)?.mode==='100644' && digest(raw)===consumerCorrectionDigest &&
    snapshot.reviewBytes(name).equals(raw),'consumer correction digest differs');
  const report=JSON.parse(raw);
  keys(report,['schema','origin','reviewer','implementationContext','reviewContext','delivery','decision','base','corrections']);
  assert(report.schema===compactSchema && report.origin==='separate-read-only-context' && report.decision==='approved' &&
    [report.reviewer,report.reviewContext,report.implementationContext,report.delivery].every(contextId) &&
    report.reviewContext!==report.implementationContext,'missing independent correction review');
  assert.equal(git('show','-s','--format=%P',publication).toString().trim(),report.base,'wrong correction publication parent');
  assert.equal(git('diff','--name-only',report.base,publication,'--').toString().trim(),name,'mixed correction publication');
  ancestor(publication,head);
  return snapshot.consumerCorrection={publication,report};
}

// 누락 인덱스만 별도로 읽는다. 원래 기능별 판정과 첫 변경의 필수 소유자 검사는
// 그대로 통과해야 한다. 이 함수는 과거 실행 판정이나 영수증 발급에 쓰지 않는다.
function correctedConsumers(snapshot,file,change,end,prior,required) {
  const missing=[...prior].filter(([,row])=>!Object.hasOwn(row.sharedInputs??{},file));
  if(!missing.length || !snapshot.tree(snapshot.head).has('test/fixtures/feature-reviews/'+consumerCorrectionDigest+'.json'))return;
  const {publication,report}=publishedConsumerCorrection(snapshot);
  const entries=report.corrections.filter(x=>x.file===file && x.change===change && x.end===end);
  assert.equal(entries.length,1,'unapproved consumer correction interval');
  const [entry]=entries;
  keys(entry,['file','change','end','review','transition','uses']);
  snapshot.ancestor(end,report.base);
  const source=snapshot.priorReviews.get(end).historical.reports.get(entry.review);
  const original=source?.report, slot=entry.transition;
  assert(original?.schema===compactSchema && original.delivery!==report.delivery &&
    Number.isSafeInteger(slot) && original.transitions[slot]?.file===file &&
    original.transitions.filter(t=>t.file===file).length===1,'wrong original consumer transition');
  const name='test/fixtures/feature-reviews/'+entry.review+'.json';
  const blob=snapshot.tree(end).get(name);
  assert(blob?.mode==='100644' && snapshot.blobHash(blob.blob)===entry.review &&
    snapshot.source(name)?.hash===entry.review,'original consumer review changed');
  const link=original.transitions[slot].link;
  assert(link.sourceCommit && required.every(id=>{
    const item=source.items.get(id);
    return item?.decision==='approved' && item.transitions?.[file]===slot;
  }),'missing original required owner');
  const uses=index(entry.uses,'consumer correction');
  assert.equal(uses.size,missing.length,'consumer correction scope differs');
  for(const [id,row] of missing){
    const item=source.items.get(id),use=uses.get(id);
    assert(use && message(use.reason) && !required.includes(id) && row.reviewed && row.review===entry.review &&
      item?.decision==='approved' && item.implementer!==report.reviewer && !Object.hasOwn(item.transitions??{},file) &&
      !Object.keys(item.evidence).length && !row.executionTarget,'ineligible consumer correction: '+id);
    keys(use,['id','reason']);
  }
  return {uses,link,publication};
}

function reviewedInputSequence(root, snapshot, features, file, actual, anchor) {
  const {git,tree,head,defs,parentOf,ancestor} = snapshot;
  const original = snapshot.originalLedger()[file];
  if (!original || anchor.original !== original) return false;
  const baseline = tree(productBase).get(file);
  const hashAt = commit => {
    const entry = tree(commit).get(file);
    if (!entry) return null;
    assert.equal(entry.mode,baseline.mode,'unreviewed ledger mode: '+file);
    return snapshot.blobHash(entry.blob);
  };
  const changes = git('rev-list','--first-parent','--reverse',productBase+'..'+head,'--',file)
    .toString().trim().split('\n').filter(Boolean);
  if (!changes.length || hashAt(productBase)!==original || hashAt(head)!==actual) return false;
  const uses = def => def.changedPaths.includes(file) || groups.some(group=>def[group].includes(file));
  // 일시적인 편집 초안은 제외하고 게시된 판정에 들어간 소비자는 보존한다.
  const published = end => {
    snapshot.publishedOwners ??= new Map();
    if (!snapshot.publishedOwners.has(end)) {
      const owners=new Map();
      const revisions=git('rev-list','--first-parent',productBase+'..'+end,'--',attestationsFile)
        .toString().trim().split('\n').filter(Boolean);
      for (const rev of revisions) {
        for (const def of snapshot.publishedDefinitions(rev)) {
          for (const path of def.changedPaths) {
            if (!owners.has(path)) owners.set(path,new Set());
            owners.get(path).add(def.id);
          }
        }
      }
      snapshot.publishedOwners.set(end,owners);
    }
    return [...(snapshot.publishedOwners.get(end).get(file) || [])];
  };
  if (published(head).some(id=>!features.get(id)?.definition.changedPaths.includes(file))) return false;
  let required = anchor.features;
  let start = 0;
  if (anchor.current) {
    // 동결 결정 이전 이력은 해당 결정에 보존된다. 같은 바이트로 돌아와도 이후 전이를 생략하지 않는다.
    const enrolled = changes.findIndex(commit=>hashAt(commit)===anchor.current);
    if (enrolled<0 || !unique(required) || !required.length) return false;
    start = enrolled+1;
    if (start===changes.length) return required; // 동결 입력 자체는 기존 추가 소비자 검사로 넘긴다.
  }
  let correction;
  for (let i=start;i<changes.length;i++) {
    const change=changes[i], parent=parentOf(change);
    const last=i===changes.length-1, end=last?head:parentOf(changes[i+1]);
    const before=defs(parent).filter(uses).map(d=>d.id);
    const declared=(last?[...features.values()].map(f=>f.definition):defs(end)).filter(uses);
    const ids=declared.map(d=>d.id);
    required=[...new Set([...required,...before,...published(parent)])];
    if (!required.length) required=defs(change).filter(uses).map(d=>d.id);
    if (!required.length || !unique(ids) || !required.every(id=>ids.includes(id))) return false;
    // 전달 전후에 정의에서 소비자를 빼서 필수 집합을 축소할 수 없다.
    const revisions=git('rev-list','--first-parent',parent+'..'+end,'--',definitionsFile)
      .toString().trim().split('\n').filter(Boolean);
    for (const revision of revisions) {
      if (defs(revision).some(def=>uses(def) && !ids.includes(def.id))) return false;
    }
    const hash=hashAt(change);
    const prior=last?null:priorInputReviews(root,snapshot,end,declared);
    // 정정 다음 구간의 개별 판정에서만 게시된 전달을 명시적으로 적용한다.
    const application=correction;
    correction=prior && correctedConsumers(snapshot,file,change,end,prior,required);
    const publishedRows=last && application && !snapshot.proposal ?
      priorInputReviews(root,snapshot,head,defs(head).filter(uses)) : null;
    const confirmed=new Set();
    for (const id of ids) {
      const row=(prior || features).get(id);
      const f=correction?.uses.has(id) ? {...row,sharedInputs:{...row.sharedInputs,[file]:correction.link}} : row;
      const link=f?.sharedInputs?.[file];
      if (!matchesInputOwner(f,file,hash,parent,required)) return false;
      if (application?.uses.has(id)) {
        if(link.consumerReview!==consumerCorrectionDigest || link.consumerCommit!==application.publication)return false;
        ancestor(link.consumerCommit,f.reviewTarget.base);
        if(publishedRows){
          const applied=publishedRows.get(id);
          if(!applied?.reviewed || !isDeepStrictEqual(applied.reviewTarget,f.reviewTarget) ||
            !isDeepStrictEqual(applied.sharedInputs[file],link))return false;
        }
      } else if(Object.hasOwn(link,'consumerReview') || Object.hasOwn(link,'consumerCommit'))return false;
      ancestor(change,f.reviewTarget.candidate);
      ancestor(f.reviewTarget.candidate,end);
      // 뒤 기능의 검토 범위가 변경 이후에 시작하면 그 전이를 실제로 다룬 게시 원문을 연결한다.
      const supplement=Object.hasOwn(link,'reasonCommit') || Object.hasOwn(link,'reasonReview');
      if(supplement && !link.sourceCommit)return false;
      if (link.sourceCommit===undefined) {
        ancestor(f.reviewTarget.base,parent);
      } else {
        const commit=link.sourceCommit;
        if (!/^[0-9a-f]{40}$/.test(commit)) return false;
        ancestor(commit,f.reviewTarget.base);
        const proof=JSON.stringify([commit,link.reasonCommit,link.reasonReview]);
        if(supplement){
          if(!hashPattern.test(link.reasonReview) || !/^[0-9a-f]{40}$/.test(link.reasonCommit))return false;
          ancestor(link.reasonCommit,f.reviewTarget.base);
        }
        // 구간·파일·필수 집합이 같은 원문만 공유한다. 소비자별 승인과 선후관계는 위에서 각각 대조한다.
        if(confirmed.has(proof))continue;
        const earlier=priorInputReviews(root,snapshot,commit,defs(commit).filter(uses));
        // 후속 근거는 그 게시 이후의 검토부터 적용한다. 최초 승인 시점의 기능·파일·소유자를 바꾸지 않는다.
        let reasons,originalPin;
        if(supplement){
          const {reasonCommit:at,reasonReview:pin}=link;
          if(!/^[0-9a-f]{40}$/.test(at) || !hashPattern.test(pin) || at===commit)return false;
          ancestor(commit,at);
          ancestor(at,f.reviewTarget.base);
          const cache=snapshot.reasonSources??=new Map(),key=[file,commit,at,pin].join(':');
          if(!cache.has(key)){
            const name='test/fixtures/feature-reviews/'+pin+'.json';
            if(tree(at).get(name)?.mode!=='100644' || tree(parentOf(at)).has(name))return false;
            const source=earlier.get(required[0]);
            if(!source?.reviewed)return false;
            originalPin=source.review;
            const original=git('show',commit+':test/fixtures/feature-reviews/'+originalPin+'.json');
            const raw=git('show',at+':'+name);
            if(digest(original)!==originalPin || digest(raw)!==pin)return false;
            const receipts=index(receiptRows(raw,source.reviewTarget.candidate,original),'corrected approval');
            const current=priorInputReviews(root,snapshot,at,defs(at).filter(uses));
            const active=snapshot.priorReviews.get(at).decisions;
            let publishedCorrection=false;
            for(const owner of required){
              const reviewed=current.get(owner);
              if(!matchesInputOwner(reviewed,file,hash,parent,required) || !receipts.has(owner))return false;
              if(isDeepStrictEqual(active.get(owner),receipts.get(owner)))publishedCorrection=true;
              else {
                // 포인터 등 후속 판정으로 바뀐 소유자도 최초 전이를 직접 가리켜야 한다.
                if(reviewed.sharedInputs[file].sourceCommit!==commit)return false;
                ancestor(commit,reviewed.reviewTarget.base);
                ancestor(reviewed.reviewTarget.candidate,at);
              }
            }
            if(!publishedCorrection)return false;
            const report=JSON.parse(raw);
            const byOwner=new Map(report.features.map(item=>[item.id,report.transitions[item.transitions?.[file]]?.link]));
            cache.set(key,{originalPin,reasons:byOwner});
          }
          ({originalPin,reasons}=cache.get(key));
        }
        for (const owner of required) {
          let source=earlier.get(owner);
          if(supplement){
            const prior=source?.sharedInputs?.[file],updated=reasons.get(owner);
            if(source?.review!==originalPin || !prior || Object.hasOwn(prior,'reason') || !message(updated?.reason) ||
              !isDeepStrictEqual({...prior,reason:updated.reason},updated))return false;
            source={...source,sharedInputs:{...source.sharedInputs,[file]:updated}};
          }
          if (!matchesInputOwner(source,file,hash,parent,required)) return false;
          ancestor(source.reviewTarget.base,parent);
          ancestor(change,source.reviewTarget.candidate);
          ancestor(source.reviewTarget.candidate,commit);
        }
        confirmed.add(proof);
      }
    }
    required=ids;
  }
  return true;
}

// 직전 판정은 당시 Git 원본으로 읽는다. 현재 작업 트리의 파일이나 새 전달 원문으로 바꾸지 않는다.
function publishedSnapshot(snapshot,commit){
  const entries=snapshot.tree(commit);
  return {...snapshot,head:commit,registry:undefined,reports:new Map(),
    reviewBytes:file=>snapshot.git('show',commit+':'+file),source(file){
      const entry=entries.get(file);
      if(!entry)return null;
      assert(['100644','100755'].includes(entry.mode),'invalid prior input mode');
      return {...entry,hash:snapshot.blobHash(entry.blob)};
    }};
}

// 다음 변경을 커밋하기 전 현재 게시 구간을 먼저 닫을 수 있어야 한다.
// 작업 트리의 변경 후 승인안은 직전 구간의 결손을 메우는 데 쓸 수 없다.
function checkClosingInputs(root,snapshot) {
  const {git,head}=snapshot;
  const paths=new Set([false,true].flatMap(staged=>git('diff',...(staged?['--cached']:[]),
    '--no-renames','--name-only','-z',head,'--').toString().split('\0').filter(Boolean)));
  if(!paths.size)return;
  const ledger=snapshot.originalLedger();
  const changed=[...paths].filter(p=>p!==inventoryFile && Object.hasOwn(ledger,p) &&
    git('rev-list','-1','--first-parent',productBase+'..'+head,'--',p).length);
  if(!changed.length)return;
  const frozen=publishedSnapshot(snapshot,head);
  const check=legacyReviewer(root,publicationOwners(root),frozen);
  for(const file of changed)assert(check(file,frozen.source(file)?.hash??null),
    'incomplete consumer transition before next change: '+file);
  assert.equal(git('rev-parse','HEAD').toString().trim(),head,'ledger history changed during validation');
}

function priorInputReviews(root,snapshot,commit,definitions) {
  const {git,tree,priorReviews}=snapshot;
  snapshot.originalPaths ??= new Map(JSON.parse(snapshot.reviewBytes(manifestFile)).items.map(item=>[item.id,historicalPaths(item)]));
  if (!priorReviews.has(commit)) {
    const readAt=path=>git('show',commit+':'+path);
    const historical=publishedSnapshot(snapshot,commit);
    const scopes=index(splitInventory(readAt(inventoryFile)).scopes,'prior scope');
    const decisions=index(JSON.parse(readAt(attestationsFile)).decisions,'prior decision');
    priorReviews.set(commit,{historical,scopes,decisions,results:new Map()});
  }
  const {historical,scopes,decisions,results}=priorReviews.get(commit);
  const entries=tree(commit);
  return new Map(definitions.map(def=>{
    const key=digest(JSON.stringify(def));
    if (results.has(key)) return [def.id,results.get(key)];
    const files=fileIdentity(historical,def);
    for (const replacement of def.replacements || []) {
      assert(!entries.has(replacement.from) && entries.has(replacement.to),'invalid prior replacement');
      files[replacement.from]=null;
    }
    for (const path of snapshot.originalPaths.get(def.id) || []) files[path]=historical.source(path)?.hash ?? null;
    const review=productReview(root,historical,def,scopes.get(def.id),decisions.get(def.id),files);
    const result={definition:def,scope:scopes.get(def.id),review:decisions.get(def.id)?.review,campaign:review.campaign,inherited:review.inherited,evidence:review.evidence,files,reviewed:review.decision==='approved',reviewTarget:review.target,executionTarget:review.executionTarget,sharedInputs:review.sharedInputs};
    results.set(key,result);
    return [def.id,result];
  }));
}

// 비제품 원장의 일반 runner·oracle도 개별 이전 역할과 새 검토가 모두 있어야 한다.
// 별도 독립 정책에서 고정한 입력 목록은 후보가 바꿀 수 없는 제품 착수 Git 객체에서 읽는다.
export function createLegacyInputReviewer(root, independentOwners = () => []) {
  return legacyReviewer(fs.realpathSync(root),independentOwners);
}
function legacyReviewer(root,independentOwners,registrySnapshot) {
  let features, owners, protectedFiles;
  function review(file,actualHash) {
    if (!/^(?:src|include|scripts\/internal|test\/fixtures)\//.test(file) ||
        (actualHash!==null && !hashPattern.test(actualHash))) return false;
    if (!features) {
      registrySnapshot??=snapshotFor(root);
      features=new Map(registered(root,registrySnapshot).map(f=>[f.id,f]));
      owners=new Map();
      for (const item of JSON.parse(registrySnapshot.reviewBytes(manifestFile)).items) {
        for (const role of historicalPaths(item)) {
          if (!owners.has(role)) owners.set(role,[]);
          owners.get(role).push(item.id);
        }
      }
    }

    if (!file.startsWith('src/') && !file.startsWith('include/')) {
      if (!protectedFiles) {
        const git=repositoryReader(root);
        protectedFiles=new Set([manifestFile,baseIndex,definitionsFile,attestationsFile,
          'scripts/internal/feature_semantic_evidence_lib.mjs','scripts/internal/ui_fulltest_evidence_policy_v4_lib.mjs']);
        for (const name of ['validation_scope_review','lifecycle_source_review','ci_source_review',
          'feature_registry_source_review','product_review_policy_decision']) {
          const decision='test/fixtures/v460_'+name+'.json';
          const policy=JSON.parse(git('show',productBase+':'+decision));
          protectedFiles.add(decision);
          for (const input of Object.keys(policy.inputs || policy.files)) protectedFiles.add(input);
        }
      }
      if (protectedFiles.has(file) || historicalApprovalFiles([file]).length) return false;
    }
    const historicalOwners=owners.get(file);
    if (!historicalOwners) {
      // 원장에만 있는 입력은 독립 소스 결정에서 선행 영향 집합을 확인해야 한다.
      let expected=independentOwners(file,actualHash);
      if (expected && !Array.isArray(expected)) {
        expected=reviewedInputSequence(root,registrySnapshot,features,file,actualHash,expected);
        if (typeof expected==='boolean') return expected;
      }
      if (!unique(expected) || !expected.length) return false;
      const declared=[...features.values()].filter(f => f.definition.changedPaths.includes(file) ||
        groups.some(group => f.definition[group].includes(file))).map(f=>f.id);
      // 기준 소유자는 모두 유지한다. 이후 소비자는 같은 독립 전달 원본에서
      // 기준 집합과 추가 영향 근거를 확인하고, 아래의 동일한 입력·판정 검사를 받는다.
      for (const id of declared) {
        if (expected.includes(id)) continue;
        const addition=features.get(id).sharedInputs?.[file];
        if (!message(addition?.reason) || !unique(addition.required) ||
            addition.required.length!==expected.length || !addition.required.every(owner=>expected.includes(owner))) return false;
      }
      return [...new Set([...expected,...declared])].every(id=>{
        const f=features.get(id);
        return f?.reviewed && f.definition.changedPaths.includes(file) && f.files[file]===actualHash;
      });
    }
    return historicalOwners.every(id=>{
      const f=features.get(id);
      return f?.scope.kind==='change' && f.reviewed && f.definition.changedPaths.includes(file) &&
        Object.hasOwn(f.files,file) && f.files[file]===actualHash;
    });
  }
  review.assertCurrent = () => registrySnapshot?.assertCurrent();
  return review;
}
export function reviewedLegacyInput(root,file,actualHash) {
  return createLegacyInputReviewer(root)(file,actualHash);
}

export function requireCurrentScopeMappings(inventory, registryText, changedFiles, mappings) {
  const {scopes}=splitInventory(inventory);
  if (!scopes.length) return;
  const registry=JSON.parse(registryText);
  assert(registry.schema==='media-server.current-feature-registry.v1','current scope registry missing');
  const defs=index(registry.features,'definition');
  assert(defs.size===scopes.length,'current scope/definition size differs');
  for (const scope of scopes) {
    const def=defs.get(scope.id);
    assert(def && def.version===scope.version && def.areas.includes('120min')===scope.longrun120,'current scope mapping differs');
    const tracked=new Set([...groups.flatMap(k=>def[k]),...def.changedPaths]);
    const changed=changedFiles.filter(f=>tracked.has(f));
    if (!changed.length) continue;
    const supplied=mappings.find(f=>f.id===scope.id);
    assert(supplied && changed.every(f=>supplied.files.includes(f)) && def.consumers.every(f=>supplied.consumers.includes(f)) &&
      (!scope.longrun120 || supplied.longrun120),'affected current feature mapping missing: '+scope.id);
  }
}
