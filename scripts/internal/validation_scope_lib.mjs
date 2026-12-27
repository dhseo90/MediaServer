// 파일 용도: 승인된 변경 구간·공식 후보·이전 실측의 입력을 대조한다. 제품과 검증 명령은 실행하지 않는다.
import {withRegistrySnapshot,retainedCampaign,compareLongrunApproval,verifyCampaignDuration,definitionsFile,requireCurrentScopeMappings,splitInventory} from './current_feature_registry.mjs';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {classifyLongrun120ChangedAreas, evaluateLongrun120Decision} from './v390_longrun_evidence_measurement_lib.mjs';

const oid = /^[0-9a-f]{40}$/;
const digest = /^[0-9a-f]{64}$/;
const inventoryPath = 'docs/project-feature-test-inventory.md';
const identityFields = ['source', 'binary', 'sdk', 'model', 'configuration', 'platform', 'runner', 'fixture', 'oracle'];
function need(value, message) { if (!value) throw Error(message); }
function git(root, ...args) {
  try {
    return execFileSync('git', args, {cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:20000, maxBuffer:16 * 1024 * 1024});
  } catch {
    throw Error('validation Git identity unresolved: ' + args[0]);
  }
}
function commit(root, value) {
  need(typeof value === 'string' && oid.test(value) &&
    git(root, 'rev-parse', '--verify', value + '^{commit}').trim() === value, 'commit identity missing or invalid');
  return value;
}
function filesBetween(root, base, candidate) {
  commit(root, base);
  commit(root, candidate);
  git(root, 'merge-base', '--is-ancestor', base, candidate);
  return git(root, 'diff', '--no-renames', '--name-only', '-z', base, candidate, '--').split('\0').filter(Boolean);
}
function uniqueStrings(values) {
  return Array.isArray(values) && values.every(x => typeof x === 'string' && x.trim() === x && x.length > 0) &&
    new Set(values).size === values.length;
}
function paths(values) {
  return uniqueStrings(values) && values.every(x => !x.startsWith('/') &&
    !/[\\\r\n\0]/.test(x) && !x.split('/').some(p => !p || p === '.' || p === '..'));
}
function onlyFields(record, allowed) {
  return record && typeof record === 'object' && Object.keys(record).every(key => allowed.includes(key));
}
function completeIdentity(identity) {
  return identity && identityFields.every(key => {
    const value = identity[key];
    if (key === 'platform') return typeof value === 'string' && value.trim().length > 0;
    return typeof value === 'string' && (digest.test(value) ||
      (['binary','sdk','model','configuration'].includes(key) && value === 'not-applicable'));
  });
}

// 승인한 비공개 증거 루트의 보존 바이트와 digest를 먼저 확인한다.
function receipt(directory, reference) {
  need(directory && paths([reference?.file]) && digest.test(reference.sha256), 'evidence reference missing');
  const base = fs.realpathSync(directory);
  const target = path.join(base, reference.file);
  need(fs.realpathSync(target) === target && fs.statSync(target).isFile(), 'evidence receipt path differs');
  const bytes = fs.readFileSync(target);
  need(createHash('sha256').update(bytes).digest('hex') === reference.sha256, 'evidence receipt digest differs');
  const record = JSON.parse(bytes);
  need(Array.isArray(record.claims) && uniqueStrings(record.claims.map(c => c.id)), 'invalid receipt claims');
  return record;
}

// 각 판정의 원래 run·후보 입력을 대조한다. 최초 실패와 미실행은 승계 대상에서 제외한다.
export function assessEvidence(root, run, candidate, directory = process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT, features = [], active120, focusedReturn) {
  const result = {runId:run?.runId, candidate, claims:[], disposition:'undetermined'};
  try {
    if(Object.hasOwn(run,'campaign')){
      // 사전 예약에서 이미 소유한 원본만 뺀다. 최종 UI 적격은 실제 Policy v4가 다시 판독한다.
      need(onlyFields(run,['runId','campaign','claimIds']) && uniqueStrings(run.claimIds) && run.claimIds.length,
        'invalid campaign request');
      commit(root,candidate);
      return withRegistrySnapshot(root,()=>{
        const read=ids=>{
          const binding=retainedCampaign(root,candidate,process.env.MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT,ids,active120,focusedReturn);
          need(run.runId===binding.invocation && run.campaign===binding.reviewSha256,'different campaign decision');
          const pins={'actual-ui':binding.reviewSha256,...binding.deployments,...binding.focused};
          if(binding.resource)pins['linux-resource']=binding.resource.review;
          const claims=ids.map(id=>{
            need(Object.hasOwn(pins,id) && digest.test(pins[id]),'unreviewed campaign claim');
            return {id,originalResult:id==='actual-ui'?'COLLECTED':'PASS',pin:pins[id],retained:true,signal:null,
              ...(id==='linux-resource'?{measurement:binding.resourceOrigin}:{})};
          });
          return {...result,sourceCommit:binding.source.commit,sourceTree:binding.source.tree,
            publication:binding.publication,receipts:[binding.reviewSha256,binding.approval,binding.plan,
              ...(binding.resource?[binding.resource.review,binding.resource.archive]:[])],
            claims,disposition:'retained'};
        };
        // 정상인 묶음은 한 번만 판독한다. 미확정 주장은 개별로 분리하고 inherit에서는 제외한다.
        try{return read(run.claimIds);}catch(error){
          if(run.claimIds.length===1)throw error;
          const verifiedIds=[];
          const claims=run.claimIds.map(id=>{
            try{
              const verified=read([id]);
              verifiedIds.push(id);
              return verified.claims[0];
            }catch{return {id,originalResult:'UNKNOWN',retained:false,signal:null};}
          });
          // 단독 근거가 모두 있어도 중복 invocation 등 결합 모순은 남아 있다.
          if(!verifiedIds.length || verifiedIds.length===run.claimIds.length)throw error;
          const subset=read(verifiedIds);
          return {...subset,claims,disposition:'partially-invalidated'};
        }
      });
    }
    need(onlyFields(run,['runId','claimIds','measured','current']),'ambiguous source');
    const measured = receipt(directory, run.measured);
    const current = receipt(directory, run.current);
    need(typeof run.runId === 'string' && measured.runId === run.runId && current.runId === run.runId && current.commit === candidate &&
      uniqueStrings(run.claimIds) && run.claimIds.length, 'invalid run binding');
    result.sourceCommit = measured.commit;
    result.receipts = [run.measured.sha256, run.current.sha256];
    need(onlyFields(measured,['runId','commit','claims']) && onlyFields(current,['runId','commit','claims']),
      'chained evidence reference');
    const changed = new Set(filesBetween(root, measured.commit, candidate));
    const range=measured.commit+'..'+candidate;
    need(!git(root,'rev-list','--merges',range).trim(),'nonlinear evidence history');
    // 양 끝의 diff에 사라지는 원복도 최초 실행 이후의 입력 변화다.
    for(const file of git(root,'log','--format=','--no-renames','--name-only','-z',range,'--').split('\0'))
      if(file)changed.add(file);
    for (const id of run.claimIds) {
      const claim = measured.claims.find(c => c.id === id);
      const next = current.claims.find(c => c.id === id);
      need(claim && next && paths(claim.inputs) && claim.inputs.length && paths(next.inputs) && next.inputs.length &&
        completeIdentity(claim.identity) && completeIdentity(next.identity) && ['PASS','FAIL','NOT_RUN','PARTIAL','EXCLUDED','UNKNOWN'].includes(claim.result),
        'incomplete evidence identity or consumers');
      need([claim,next].every(row=>onlyFields(row,['id','inputs','identity','result','signal'])),
        'indirect source claim');
      const inputs = new Set([...claim.inputs, ...next.inputs]);
      const changedInputs = [...inputs].filter(file => changed.has(file) || !claim.inputs.includes(file) || !next.inputs.includes(file));
      for (const file of inputs) {
        if (!changed.has(file)) need(git(root, 'cat-file', '-t', candidate + ':' + file).trim() === 'blob', 'evidence input missing');
      }
      const changedIdentity = identityFields.filter(key => claim.identity[key] !== next.identity[key]);
      const affectedFeatures = features.filter(feature => feature.files.some(file => changed.has(file)) &&
        (feature.id === id || feature.consumers.some(file => inputs.has(file)))).map(feature => feature.id);
      const signal = ['leak','drift'].includes(claim.signal) && ['PASS','FAIL'].includes(claim.result) ? claim.signal : null;
      result.claims.push({id, originalResult:claim.result, changedInputs, changedIdentity, affectedFeatures, signal,
        retained:claim.result === 'PASS' && next.result === 'PASS' && !changedInputs.length && !changedIdentity.length && !affectedFeatures.length});
    }
    const kept = result.claims.filter(c => c.retained).length;
    result.disposition = kept === 0 ? 'invalidated' : kept === result.claims.length ? 'retained' : 'partially-invalidated';
  } catch {
    result.reason = 'evidence identity, bytes or claim unresolved';
  }
  return result;
}

export function readValidationScope(file) {
  need(typeof file === 'string' && file.length > 0, 'approved validation scope file required');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw Error('approved validation scope unreadable'); }
}

// 원격 branch head와 검사 commit/tree를 각각 확인한다. 동일 tree에서만 공식 인수 귀속을 허용한다.
function verifyRelease(root, record, candidate, official) {
  need(onlyFields(record, ['base','head','ref','inspectionCommit','tree']) && /^refs\/heads\/[A-Za-z0-9._/-]+$/.test(record.ref), 'release branch ref missing');
  git(root, 'check-ref-format', record.ref);
  need(commit(root, record.head) === candidate, 'approved release head differs');
  const inspected = commit(root, record.inspectionCommit);
  need(oid.test(record.tree) && git(root, 'rev-parse', inspected + '^{tree}').trim() === record.tree &&
    git(root, 'rev-parse', candidate + '^{tree}').trim() === record.tree, 'inspection tree differs');
  git(root, 'merge-base', '--is-ancestor', candidate, inspected);
  if (!official) return;
  const actual = git(root, 'ls-remote', '--exit-code', 'origin', record.ref).trim();
  need(actual === candidate + '\t' + record.ref, 'remote release head differs');
}

export function resolveValidationScope(root, input, {official = false, active120, focusedReturn} = {}) {
  need(!focusedReturn || (!official && !active120 && !input?.approval120), 'mixed focused and official ownership');
  need(input?.schema === 'media-server.validation-scope.v1', 'validation scope schema missing');
  const candidate = commit(root, input.candidate);
  const workFiles = filesBetween(root, input.base, candidate);
  const releaseFiles = input.release ? filesBetween(root, input.release.base, candidate) : [];
  if (official) {
    need(git(root, 'rev-parse', 'HEAD').trim() === candidate, 'checkout and candidate differ');
    const version = git(root, 'show', candidate + ':VERSION').trim();
    need(/^\d+\.\d+\.\d+$/.test(version), 'invalid candidate product version');
    const generated = ':(top,exclude)docs/release-artifacts/v' + version + '/test-acceptance-current-final';
    need(!git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', generated), 'release checkout changed');
  }
  if (official || input.release) verifyRelease(root, input.release, candidate, official);
  const changedFiles = [...new Set([...workFiles, ...releaseFiles])];
  const features = input.features;
  need(Array.isArray(features) && uniqueStrings(features.map(f => f.id)) &&
    typeof input.releaseGate === 'boolean' && typeof input.userDirective === 'boolean', 'feature map or gate missing');
  const covered = new Set();
  const registered = new Map();
  {
    const inventory = git(root, 'show', candidate + ':' + inventoryPath);
    if (splitInventory(inventory).scopes.length) {
      const definitions=git(root,'show',candidate+':'+definitionsFile);
      requireCurrentScopeMappings(inventory, definitions, changedFiles, features);
      // U7 전체 인수의 120분 승인에서는 변경 파일 매핑만으로 필수 기능을 생략할 수 없다.
      if (input.approval120 && input.release?.ref==='refs/heads/v4.6.0') {
        const rows=JSON.parse(definitions).features;
        if (rows.some(row=>row.id==='VMS-ACCEPTANCE')) verifyCampaignDuration(rows,features);
      }
    }
    let durationColumn = -1;
    for (const line of inventory.split('\n')) {
      if (!line.startsWith('|')) { durationColumn = -1; continue; }
      const cells = line.split('|').map(cell => cell.trim());
      if (cells[1] === '기능 ID') durationColumn = cells.indexOf('120분');
      const id = cells[1]?.replace(/^`|`$/g, '');
      if (!id || !/^[A-Z][A-Za-z0-9_-]*$/.test(id)) continue;
      // 기존 986행의 네 영역 열에 정의된 필수 120분 매핑은 입력에서 해제할 수 없다.
      const explicitDuration = durationColumn >= 0 ? cells[durationColumn] || '' : '';
      const required = (cells.length === 8 && /(?:^|,\s*)120분(?:,|$)/.test(cells[5])) ||
        /^(?:필수(?:$|\s)|.*수명상 필요$)/.test(explicitDuration);
      registered.set(id, Boolean(registered.get(id) || required));
    }
  }
  for (const f of features) {
    need(onlyFields(f, ['id','files','consumers','longrun120']) && paths(f.files) && f.files.length && paths(f.consumers) && f.consumers.length &&
      typeof f.longrun120 === 'boolean', 'incomplete feature mapping');
    need(registered.has(f.id) && (!registered.get(f.id) || f.longrun120), 'unknown or contradictory inventory mapping');
    for (const file of f.consumers) {
      need(git(root, 'cat-file', '-t', candidate + ':' + file).trim() === 'blob', 'feature consumer missing');
    }
    for (const file of f.files) {
      need(changedFiles.includes(file), 'feature mapping outside selected diff');
      covered.add(file);
    }
  }
  need(changedFiles.every(p => covered.has(p)), 'unmapped changed path');
  need(Array.isArray(input.evidence) && uniqueStrings(input.evidence.map(e => e.runId)), 'evidence selection missing');
  const evidence = input.evidence.map(run => assessEvidence(root, run, candidate, process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT, features, active120, focusedReturn));
  need(!evidence.some(e => e.disposition === 'undetermined'), 'unresolved evidence identity');
  // 이 목록은 이번 인수에 실제 승계할 주장이다. 무효 주장을 필수 검증 성공으로 사용할 수 없다.
  need(uniqueStrings(input.inherit) && input.inherit.every(key =>
    evidence.some(run => run.claims.some(c => key === run.runId + '/' + c.id && c.retained))), 'ineligible inherited claim');
  const tree = git(root, 'rev-parse', candidate + '^{tree}').trim();
  const approval = input.approval120;
  need(approval === null || (onlyFields(approval, ['minutes','base','candidate','tree','ref','releaseBase','scopeSha256']) && approval.minutes === 120 && approval.base === input.base &&
    approval.candidate === candidate && approval.tree === tree && input.release &&
    approval.ref === input.release.ref && approval.releaseBase === input.release.base &&
    approval.scopeSha256 === scopeDigest({...input, approval120:null})), 'missing or conflicting 120-minute authority');
  return {schema:'media-server.v390-longrun-120-scope.v1', sourceComplete:true,
    source:{baseCommit:input.base, headCommit:candidate, tree, workFiles, releaseFiles, changedFiles, release:input.release},
    features, mappedFeatureIds:features.filter(f => f.longrun120).map(f => f.id),
    changedAreas:classifyLongrun120ChangedAreas(changedFiles), userDirective:input.userDirective,
    releaseGate:input.releaseGate, upstreamSignals:evidence.flatMap(run => run.claims.filter(c => c.signal)
      .map(c => ({id:run.runId + '/' + c.id + '/' + c.signal, status:'trigger'}))),
    approval120:approval, evidence, inherit:input.inherit};
}

// 하위 프로세스는 부모의 승인 입력과 현재 후보를 포트 할당 전에 다시 결속한다.
export function scopeDigest(input) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}
export function delegatedAuthority(root, file, expectedDigest, active120) {
  const input = readValidationScope(file);
  need(digest.test(expectedDigest) && scopeDigest(input) === expectedDigest, 'delegated scope digest differs');
  const scope = resolveValidationScope(root, input, {official:true,active120});
  need(scope.approval120, 'delegated 120-minute approval missing');
  need(evaluateLongrun120Decision({scope, runRequested:true}).executionDecision === 'run', 'scope has no 120-minute trigger');
  return {status:'approved', source:'bound-release-scope', candidate:scope.source.headCommit, scopeDigest:expectedDigest};
}

// 독립 실행은 감독기가 미리 봉인한 예약과 동일한 승인 범위를 사용한다.
export function approvedReservation(root, owner, candidate) {
  const identity = JSON.parse(fs.readFileSync(path.join(owner.directory,'identity.json')));
  need(identity.id === owner.id && identity.output === owner.root, '120-minute owner differs');
  const claim = fs.readFileSync(path.join(owner.root,'approval-120.json'));
  const approved = compareLongrunApproval(identity,claim,
    fs.readFileSync(path.join(owner.root,'scope-120.json')),candidate);
  const file = process.env.MEDIA_SERVER_VALIDATION_SCOPE;
  delegatedAuthority(root,file,approved.scopeDigest,JSON.parse(claim));
  need(git(root,'symbolic-ref','HEAD').trim() === readValidationScope(file).release.ref,
    '120-minute checkout branch changed');
  need(createHash('sha256').update(fs.readFileSync(file)).digest('hex') === approved.scopeSha256,
    '120-minute scope bytes changed');
  return approved;
}

export function longrunDispatch(root, owner, authorization, command, ports, settings) {
  const approved = approvedReservation(root,owner,authorization.candidate);
  need(authorization.status === 'approved' && Object.entries(approved).every(([key,value]) => authorization[key] === value),
    '120-minute authority changed');
  const hashFile = file => createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
  const script = 'scripts/internal/verify_v390_server_longrun.mjs';
  const runner = hashFile(script);
  need(createHash('sha256').update(git(root,'show',approved.candidate+':'+script)).digest('hex') === runner,
    '120-minute runner differs from candidate');
  return {invocationId:owner.id,authorization,command,ports,
    settingsSha256:scopeDigest(settings),
    runner,binary:hashFile('build-gst-onnx/media_server'),
    sdk:JSON.parse(fs.readFileSync(path.join(owner.directory,'sdk.json'))).digest};
}

// 최종 판정은 저장된 요약만 신뢰하지 않고 원격·측정 원본과 하위 실행의 승인 결속을 다시 읽는다.
export function verifyRecordedLongrun120(root, input, evidence, readChild) {
  const scope = resolveValidationScope(root, input, {official:true});
  need(evidence?.scopeDigest === scopeDigest(input) && JSON.stringify(evidence.scope) === JSON.stringify(scope),
    'approved 120-minute scope differs');
  const required = evaluateLongrun120Decision({scope, runRequested:false}).conditionMet;
  const expected = evaluateLongrun120Decision({scope, runRequested:required && Boolean(scope.approval120)});
  need(expected.valid && ['run','not-required'].includes(expected.executionDecision) &&
    JSON.stringify(evidence.decision) === JSON.stringify(expected) &&
    evidence.executionDecision === expected.executionDecision, 'missing required 120-minute disposition');
  need(evidence.status === (required ? 'PASS' : 'not-run'), 'required 120-minute evidence missing');
  if (required) {
    const child = readChild(evidence.summaryPath, '120-minute');
    need(child.realDurationEvidence === true && child.authorization?.source === 'bound-release-scope' &&
      child.authorization.scopeDigest === evidence.scopeDigest && child.authorization.candidate === input.candidate,
      'child duration or scope approval differs');
  }
}
