// 파일 용도: 승인된 현행 기능 집합과 개별 정의·독립 결정·실행 원자료를 각각 대조한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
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
function fileIdentity(root, def) {
  const values = {};
  for (const group of groups) {
    assert(unique(def[group]) && def[group].length && def[group].every(safeFile), def.id+' missing '+group);
    if (def.implemented) {
      for (const file of def[group]) values[file] = digest(bytes(root,file));
    }
  }
  return values;
}
function exactCases(def, baselineIds) {
  assert(Array.isArray(def.uiCases) && def.areas.includes('actual-ui') === Boolean(def.uiCases.length), def.id+' UI domain differs');
  for (const c of def.uiCases) {
    keys(c,['id','role','route','control','action','oracle']);
    assert(idPattern.test(c.id) && !baselineIds.has(c.id) && [c.role,c.control,c.action,c.oracle].every(message) &&
      c.route?.startsWith('/') && def.oracles.includes(c.oracle), def.id+' UI exact case conflict or incomplete');
    baselineIds.add(c.id);
  }
}
function validateDefinition(root, def, scope, baselineIds) {
  keys(def,['id','version','owner','implemented','sources','consumers','runners','fixtures','oracles','action','expect','areas','levels','impacts','changedPaths','uiCases']);
  assert(def.version===scope.version && message(def.owner) && typeof def.implemented==='boolean' && message(def.action), def.id+' incomplete definition');
  keys(def.expect,['normal','error','boundary']);
  assert(['normal','error','boundary'].every(k=>message(def.expect[k])) && new Set(Object.values(def.expect)).size===3, def.id+' independent expected outcomes missing');
  assert(unique(def.areas) && def.areas.length && def.areas.every(a=>areas.includes(a)) && unique(def.levels) && def.levels.includes('L0') &&
    def.levels.every(l=>['L0','L1','L2','L3'].includes(l)) && (!def.areas.length || def.levels.includes('L3')), def.id+' validation levels or domains differ');
  assert(unique(def.impacts) && def.impacts.every(i=>['media','resource','lifetime','ui','contract','documentation'].includes(i)), def.id+' invalid impact');
  assert(def.areas.includes('120min')===scope.longrun120 && (scope.longrun120 || !def.impacts.some(i=>['media','resource','lifetime'].includes(i))), def.id+' required duration omitted');
  assert(unique(def.changedPaths) && def.changedPaths.every(p=>[...def.sources,...def.consumers,...def.oracles,...def.runners,...def.fixtures].includes(p)) &&
    (scope.kind!=='change' || def.changedPaths.length),def.id+' changed dependencies missing');
  exactCases(def,baselineIds);
  return fileIdentity(root,def);
}
function historicalPaths(item) {
  const proof = item.semanticEvidence.review4Proof;
  return new Set([proof.verifier.file,...Object.values(proof.roles).map(r=>r.file),...(proof.trustBindings.dispatch.connectedFiles || []),
    item.sourceEvidence?.file,item.uiEvidence?.file,item.verifierEvidence?.file].filter(Boolean));
}
// Git 원시 diff는 경로·모드·전후 blob을 포함한다. 원본 코드 검토는 같은 두 커밋에서 수행한다.
function verifyReviewTarget(root, target, scope, definition, files) {
  const oid = /^[0-9a-f]{40}$/;
  assert(oid.test(target.base) && oid.test(target.candidate) && target.base !== target.candidate, 'invalid review commits');
  const git = (...args) => execFileSync('git', args, {cwd:root, maxBuffer:128*1024*1024});
  git('merge-base','--is-ancestor',target.base,target.candidate);
  git('merge-base','--is-ancestor',target.candidate,'HEAD');
  assert.equal(git('rev-parse',target.candidate+'^{tree}').toString().trim(), target.tree, 'review tree differs');
  const delta = git('diff','--raw','--no-abbrev','--no-renames','--no-ext-diff','--ignore-submodules=none','-z',
    target.base,target.candidate,'--');
  assert(delta.length && digest(delta) === target.diffSha256, 'review diff differs');
  const original = splitInventory(git('show',target.candidate+':'+inventoryFile)).scopes.find(s=>s.id===scope.id);
  assert.deepEqual(original,scope,'candidate scope differs');
  const definitions = JSON.parse(git('show',target.candidate+':'+definitionsFile)).features;
  assert.deepEqual(definitions.find(d=>d.id===scope.id),definition,'candidate definition differs');
  for (const [file,hash] of Object.entries(files)) {
    assert.equal(digest(git('show',target.candidate+':'+file)),hash,'candidate input differs: '+file);
    const mode = git('ls-tree',target.candidate,'--',file).toString().split(' ')[0];
    assert.equal(mode, fs.statSync(path.join(root,file)).mode & 0o100 ? '100755' : '100644', 'reviewed file mode differs');
  }
}

// 별도 맥락에서 반환한 원문과 호출자가 관측한 전달 정보를 대조한다. 출처 진위는 운영자가 확인한다.
function contextId(value) {
  return message(value) && value===value.trim() && !/\p{Cc}/u.test(value);
}
function productReview(root, def, scope, receipt, files) {
  if (!receipt) return {decision:'pending', evidence:{}};
  keys(receipt,['id','review','reviewer','implementationContext','reviewContext','delivery','target']);
  assert(hashPattern.test(receipt.review) && def.implemented,'review requires an implemented target');
  const raw = bytes(root,'test/fixtures/feature-reviews/'+receipt.review+'.json');
  assert.equal(digest(raw),receipt.review,'review response digest differs');
  const report = JSON.parse(raw);
  assert(report.schema==='media-server.independent-feature-review.v2' && report.origin==='separate-read-only-context' &&
    contextId(def.owner) && contextId(receipt.reviewer) && receipt.reviewer!==def.owner &&
    [receipt.implementationContext,receipt.reviewContext,receipt.delivery].every(contextId) &&
    receipt.implementationContext!==receipt.reviewContext, 'independent review context missing');
  for (const key of ['reviewer','implementationContext','reviewContext','delivery'])
    assert.equal(report[key],receipt[key],'review delivery provenance differs');
  assert.deepEqual(report.target,receipt.target,'review dispatch target differs');
  const item = index(report.features,'review result').get(def.id);
  assert(item && ['approved','rejected','held'].includes(item.decision) && message(item.rationale) &&
    item.implementer===def.owner && item.definitionSha256===digest(JSON.stringify({scope,definition:def})), 'feature decision or definition differs');
  assert.deepEqual(item.files,files,'reviewed inputs changed');
  verifyReviewTarget(root,report.target,scope,def,files);
  assert.deepEqual(item.expected,def.expect,'review expectations differ');
  for (const kind of ['normal','error','boundary']) assert(message(item.observations?.[kind]),'missing review observation');
  assert(Array.isArray(item.findings) && item.findings.every(f=>message(f.issue) && message(f.disposition) &&
    ['resolved','open'].includes(f.status) && (item.decision!=='approved' || f.status==='resolved')), 'unresolved review finding');
  keys(item.evidence,def.areas);
  for (const pin of Object.values(item.evidence)) assert(hashPattern.test(pin),'invalid evidence pin');
  return {decision:item.decision,evidence:item.evidence};
}
// 불변 986행은 Git 객체에서 복원할 수 있다. 현행 계약이 있을 때만 증분·공유 소비자 인덱스를 읽는다.
export function currentRegistry(root=projectRoot) {
  const text=bytes(root,inventoryFile).toString();
  const {historical,scopes}=splitInventory(text);
  assert(text!==historical && digest(historical)===legacyInventoryHash,'historical inventory bytes or approved scope missing');
  const scopeMap=index(scopes,'scope');
  const registry=read(root,definitionsFile), trust=read(root,attestationsFile);
  assert(registry.schema==='media-server.current-feature-registry.v1' && trust.schema==='media-server.current-feature-attestations.v2','feature registry schema');
  const defs=index(registry.features,'definition'), decisions=index(trust.decisions,'decision');
  for (const id of defs.keys()) assert(scopeMap.has(id),'outside approved scope '+id);
  for (const id of decisions.keys()) assert(defs.has(id),'orphan independent decision '+id);
  if (!scopes.length) return [];
  const legacyBytes=bytes(root,manifestFile);
  assert(digest(legacyBytes)===manifestHash,'historical implementation/approval bytes differ');
  const original=JSON.parse(legacyBytes).items;
  const reserved=new Set([...historical.matchAll(/^\| `?([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)`? \|/gm)].map(m=>m[1]));
  const exact=new Set(read(root,'test/fixtures/ui_fulltest_case_manifest_policy_v4.json').cases.map(c=>c.testId));
  for (const existing of reserved) exact.add(existing);
  for (let n=27;n<=34;n++) exact.add('V410-S06-I'+n);
  const baseBytes=bytes(root,'test/fixtures/feature_registration_base_blobs.json');
  assert(digest(baseBytes)===baseBlobsHash,'historical source index differs');
  const {blobs}=JSON.parse(baseBytes);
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
    const files=validateDefinition(root,def,scope,exact);
    if (predecessor?.manualUiCaseId===def.id) exact.add(def.id);
    if (predecessor) {
      for (const file of historicalPaths(predecessor)) {
        const content=bytes(root,file);
        const blob=createHash('sha1').update('blob '+content.length+'\0').update(content).digest('hex');
        assert(blob===blobs[file] || def.changedPaths.includes(file),def.id+' historical change omitted: '+file);
        files[file]=digest(content);
      }
    }
    const review=productReview(root,def,scope,decisions.get(scope.id),files);
    const coverageComplete=groups.every(group=>def[group].every(file=>{
      const full=path.resolve(root,file);
      return fs.existsSync(full) && fs.realpathSync(full)===full && fs.statSync(full).isFile();
    }));
    out.push({id:scope.id,coverageComplete,scope,definition:def,files,reviewed:review.decision==='approved',reviewDecision:review.decision,evidence:review.evidence});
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
      const affected=historicalPaths(item);
      if (feature.definition.changedPaths.some(f=>affected.has(f))) {
        assert(scopeMap.get(item.id)?.kind==='change' && feature.definition.changedPaths.filter(f=>affected.has(f)).every(f=>defs.get(item.id).changedPaths.includes(f)),feature.id+' requires affected historical review '+item.id);
      }
    }
  }
  return out;
}
// 실제 증거는 별도로 승인한 원본 바이트와 후보 입력, 실제 실행·종료·정리·개별 oracle 판독에 결속한다.
export function currentReadiness(root, features, {uiOnly=false, evidenceRoot=process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT}={}) {
  const reasons=[];
  for (const f of features) {
    const def=f.definition, required=uiOnly ? def.areas.filter(a=>a==='actual-ui') : def.areas;
    if (uiOnly && !required.length) continue;
    if (!def.implemented || !f.reviewed) {reasons.push(f.id+':'+(def.implemented?'review-'+f.reviewDecision:'unimplemented'));continue;}
    for (const area of required) {
      try {
        assert(evidenceRoot && f.evidence[area],'not-run');
        const raw=bytes(fs.realpathSync(evidenceRoot),f.id+'/'+area+'.json');
        assert(digest(raw)===f.evidence[area],'receipt digest differs');
        const r=JSON.parse(raw);
        assert(r.id===f.id && r.area===area && r.schema==='media-server.current-feature-execution.v1' && r.mode==='actual-product' &&
          r.result==='PASS' && r.cleanup==='PASS' && !r.firstFailure && r.fixture===false && /^[a-f0-9]{32}$/.test(r.invocationId),'ineligible run');
        const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
        assert(/^[a-f0-9]{40}$/.test(r.commit) && /^[a-f0-9]{40}$/.test(r.tree) &&
          execFileSync('git',['rev-parse',r.commit+'^{tree}'],{cwd:root,encoding:'utf8'}).trim()===r.tree,'source tree differs');
        execFileSync('git',['merge-base','--is-ancestor',r.commit,sha],{cwd:root});
        assert.deepEqual(r.files,f.files,'execution input identity differs');
        const evidenceBase=fs.realpathSync(evidenceRoot);
        const outcomeBytes=bytes(evidenceBase,r.outcome?.file);
        assert(digest(outcomeBytes)===r.outcome.sha256,'supervisor outcome digest differs');
        const outcome=JSON.parse(outcomeBytes);
        for (const [file,hash] of Object.entries(f.files)) {
          assert(digest(execFileSync('git',['show',r.commit+':'+file],{cwd:root,maxBuffer:64*1024*1024}))===hash,'run source bytes differ');
        }
        assert(['binary','sdk','configuration'].every(k=>hashPattern.test(r[k])) && message(r.platform),'binary or environment identity missing');
        const artifact=ref=>{
          const data=bytes(evidenceBase,ref?.file);
          assert(hashPattern.test(ref.sha256) && digest(data)===ref.sha256,'run artifact digest differs');
          return JSON.parse(data);
        };
        const identity=artifact(r.identity), producer=artifact(r.summary), observations=artifact(r.observations);
        const focused = area==='actual-ui' && identity.suite==='feature-ui';
        const cleanup=focused ? outcome : outcome.cleanup;
        assert(cleanup?.groupAbsent===true && cleanup.exitCode===0 && cleanup.errors?.length===0 && cleanup.signals?.length===0,'supervisor cleanup incomplete');
        if (focused) {
          assert(Number.isSafeInteger(outcome.pid) && outcome.pid>1 && outcome.pgid===outcome.pid && identity.pid===outcome.pid &&
            producer.ownerOutcomeSha256===r.outcome.sha256 && def.runners.includes(producer.runner) &&
            producer.runnerSha256===f.files[producer.runner], 'focused runner ownership differs');
        } else {
          assert(outcome.id===r.invocationId && outcome.result==='PASS' && outcome.firstFailure===null &&
            outcome.reportedCleanup==='PASS' && outcome.resourceHold===false,'supervisor invocation differs');
        }
        const suites={'actual-ui':['ui','release','feature-ui'],stabilization:['stabilization'],'30min':['server-30','release'],'120min':['server-120','release']};
        assert(identity.id===r.invocationId && suites[area].includes(identity.suite) && producer.invocationId===identity.id &&
          producer.result==='PASS' && producer.cleanup?.status==='PASS' && producer.sourceProvenance?.commitSha===r.commit &&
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
        for (const kind of ['normal','error','boundary']) {
          const sample=observations.checks?.[kind];
          assert(sample?.result==='PASS' && sample.expected===def.expect[kind] && message(sample.observed) &&
            def.oracles.includes(sample.oracle) && sample.oracleSha256===f.files[sample.oracle], 'missing direct oracle '+kind);
        }
        assert.deepEqual(r.expect,def.expect,'execution oracle differs');
        assert.deepEqual(r.outcomes,{normal:'PASS',error:'PASS',boundary:'PASS'},'oracle readback incomplete');
        if (area==='actual-ui') {
          assert.deepEqual(observations.cases,r.cases,'UI observations differ');
          assert(r.actualBrowserExecution===true && Array.isArray(r.cases) && r.cases.length===def.uiCases.length,'missing UI executions');
          for (const c of def.uiCases) {
            const rows=r.cases.filter(row=>row.id===c.id);
            assert(rows.length===1 && rows[0].result==='PASS' && rows[0].role===c.role && rows[0].route===c.route &&
              rows[0].control===c.control && rows[0].action===c.action && rows[0].oracleSha256===f.files[c.oracle], 'UI action/oracle not qualified');
          }
        }
      } catch (error) { reasons.push(f.id+'/'+area+':'+error.message.split('\n')[0]); }
    }
  }
  return reasons;
}

// 원장의 공통 파일 지문 예외는 실제 기존 역할을 가진 변경과 독립 검토된 현재 바이트에만 적용한다.
export function reviewedLegacyInput(root,file,actualHash) {
  if (!/^(?:src|include)\//.test(file)) return false;
  const features=currentRegistry(root);
  if (!features.length) return false;
  const involved=features.filter(f=>f.scope.kind==='change' && f.definition.changedPaths.includes(file));
  if (!involved.length || !involved.every(f=>f.reviewed && f.files[file]===actualHash)) return false;
  const originals=read(root,manifestFile).items.filter(item=>historicalPaths(item).has(file));
  return originals.length>0 && originals.every(item=>involved.some(f=>f.id===item.id));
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
    const tracked=new Set(groups.flatMap(k=>def[k]));
    const changed=changedFiles.filter(f=>tracked.has(f));
    if (!changed.length) continue;
    const supplied=mappings.find(f=>f.id===scope.id);
    assert(supplied && changed.every(f=>supplied.files.includes(f)) && def.consumers.every(f=>supplied.consumers.includes(f)) &&
      (!scope.longrun120 || supplied.longrun120),'affected current feature mapping missing: '+scope.id);
  }
}
