// 파일 용도: A HTTP 검사 산출물을 부모 run 또는 독립 임시 출력에 한정하고 참조 무결성을 확인한다.
import fs from 'node:fs';
import {invocationRoot} from './official_run_binding.mjs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const within=(root,file)=>file.startsWith(root+path.sep);
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function checkedDirectory(dir){
  assert(path.isAbsolute(dir)&&path.normalize(dir)===dir,'artifact path must be absolute and normalized');
  let current=path.parse(dir).root;
  for(const part of dir.slice(current.length).split(path.sep).filter(Boolean)){
    current=path.join(current,part);const stat=fs.lstatSync(current);
    assert(!stat.isSymbolicLink()&&stat.isDirectory(),'artifact directory symlink/non-directory');
  }
  assert.equal(fs.realpathSync(dir),dir,'artifact path resolution changed');
}
// 안정화 부모가 새로 소유한 디렉터리만 두 HTTP 검사와 공유한다.
export function stabilizationArtifactRoot(repo, tag) {
  assert(/^v\d+\.\d+\.\d+$/.test(tag), 'invalid stabilization version');
  return path.join(repo, '.media_server.test', tag, 'stabilization-current');
}

function ownedDirectory(dir) {
  checkedDirectory(dir);
  const stat = fs.lstatSync(dir, {bigint: true});
  assert(stat.uid === BigInt(process.getuid()) && (stat.mode & 0o022n) === 0n, 'unsafe stabilization directory owner or permissions');
  return [String(stat.dev), String(stat.ino)];
}

export function createStabilizationRoot(repo, tag, output) {
  assert.equal(output, stabilizationArtifactRoot(repo, tag));
  ownedDirectory(repo);
  for (const dir of [path.join(repo, '.media_server.test'), path.dirname(output)]) {
    try { fs.mkdirSync(dir, {mode: 0o700}); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    ownedDirectory(dir);
  }
  fs.mkdirSync(output, {mode: 0o700});
  ownedDirectory(output);
}

export function stabilizationRunIdentity(root, run) {
  assert.equal(path.dirname(path.dirname(run)), root, 'stabilization run outside root');
  assert.equal(path.basename(path.dirname(run)), 'runs');
  assert(/^v390-test-acceptance-\d{14}-[1-9]\d*$/.test(path.basename(run)), 'invalid stabilization run id');
  return JSON.stringify([root, run, ...[root, path.dirname(run), run].map(ownedDirectory)]);
}

function checkStabilizationOutput(repo, root, dir, expectedId, binding) {
  const tag = 'v' + fs.readFileSync(path.join(repo, 'VERSION'), 'utf8').trim();
  const canonical = path.join(repo, 'docs/release-artifacts', tag, 'test-acceptance-current-final');
  assert(root === stabilizationArtifactRoot(repo, tag) || root === canonical || invocationRoot(canonical,root), 'parent root/version mismatch');
  assert(['v450-A-http', 'v450-release-http'].includes(expectedId) && path.basename(dir) === expectedId, 'stabilization check mismatch');
  assert.equal(binding, stabilizationRunIdentity(root, path.dirname(dir)), 'stabilization parent identity mismatch');
}

// 같은 실행에서 얻은 PNG만 SHA256으로 공유한다. 파일 이름은 외부에서 받지 않는다.
function sharedImageName(sha256) {
  assert(typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256), 'invalid screenshot digest');
  return 'review-' + sha256 + '.png';
}

function readOwnedFile(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    assert(stat.isFile() && stat.uid === process.getuid() && stat.nlink === 1 &&
      (stat.mode & 0o022) === 0, 'invalid evidence file ownership');
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function retainRunImage(run, sha256, bytes) {
  const name = sharedImageName(sha256);
  const file = path.join(run, name);
  // 부모는 자식들을 순차 실행한다. 동일 자식의 publish/검증은 단일 동기 구간이다.
  let fd;
  try { fd = fs.openSync(file, 'wx', 0o600); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  if (fd !== undefined) {
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
  }
  assert(readOwnedFile(file).equals(bytes), 'retained run screenshot differs from this capture');
  return {file:'../' + name, bytes:bytes.length, sha256,
    pixelWidth:bytes.readUInt32BE(16), pixelHeight:bytes.readUInt32BE(20)};
}

export function createReviewTestArtifacts(repo,env=process.env,expectedId){
  const supplied=env.MEDIA_SERVER_TEST_ARTIFACT_ROOT!==undefined||env.MEDIA_SERVER_TEST_OUTPUT_DIR!==undefined||env.MEDIA_SERVER_STABILIZATION_RUN!==undefined;
  let allowedRoot,outputDir;
  let verifyParent;
  if(supplied){
    allowedRoot=env.MEDIA_SERVER_TEST_ARTIFACT_ROOT;outputDir=env.MEDIA_SERVER_TEST_OUTPUT_DIR;
    assert(allowedRoot&&outputDir,'both parent artifact root and check output required');
    checkedDirectory(allowedRoot);
    assert(path.isAbsolute(outputDir)&&path.normalize(outputDir)===outputDir&&within(allowedRoot,outputDir),'output outside parent artifact root');
    // 저장소 안에서는 acceptance 소유 root만 허용한다. source/fixture/과거 버전 루트는 출력 대상이 아니다.
    if (env.MEDIA_SERVER_STABILIZATION_RUN !== undefined || within(path.join(repo, '.media_server.test'), allowedRoot)) {
      verifyParent = () => checkStabilizationOutput(repo, allowedRoot, outputDir, expectedId, env.MEDIA_SERVER_STABILIZATION_RUN);
      verifyParent();
    } else {
      if(allowedRoot===repo||within(repo,allowedRoot))assert(/^docs\/release-artifacts\/v\d+\.\d+\.\d+\/test-acceptance-current-final$/.test(path.relative(repo,allowedRoot)),'repository output requires exact acceptance root');
    }
    assert(!within(outputDir,repo)&&outputDir!==repo,'output cannot contain repository');
    checkedDirectory(path.dirname(outputDir));
    fs.mkdirSync(outputDir,{mode:0o700}); // 기존 실행을 덮지 않는다. EEXIST도 실패다.
  }else{
    allowedRoot=fs.realpathSync(os.tmpdir());outputDir=fs.mkdtempSync(path.join(allowedRoot,'media-server-review-artifacts-'));
    fs.chmodSync(outputDir,0o700);
  }
  const identity=fs.lstatSync(outputDir);assert.equal(identity.uid,process.getuid(),'artifact owner mismatch');
  const owned=new Map();
  const verify=()=>{verifyParent?.();checkedDirectory(outputDir);const s=fs.lstatSync(outputDir);assert(s.dev===identity.dev&&s.ino===identity.ino&&s.uid===identity.uid,'artifact identity changed');};
  const filePath=name=>{assert(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name)&&name!=='.'&&name!=='..','invalid artifact filename');verify();return path.join(outputDir,name);};
  const write=(name,bytes,replace=false)=>{
    const file=filePath(name);let fd;
    if(replace&&owned.has(name)){
      const s=fs.lstatSync(file),old=owned.get(name);assert(!s.isSymbolicLink()&&s.nlink===1&&s.dev===old.dev&&s.ino===old.ino,'artifact file identity changed');
      fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW);
      const actual=fs.fstatSync(fd);if(actual.dev!==s.dev||actual.ino!==s.ino){fs.closeSync(fd);throw Error('artifact replaced during open');}
    }else fd=fs.openSync(file,'wx',0o600);
    try{fs.ftruncateSync(fd,0);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);owned.set(name,fs.fstatSync(fd));}finally{fs.closeSync(fd);}
    return {file:name,bytes:Buffer.byteLength(bytes),sha256:digest(bytes)};
  };
  const capturedNames = new Set();
  const storedImages = new Map();
  async function screenshot(surface, name, metadata = {}) {
    filePath(name);
    assert(!capturedNames.has(name) && !fs.existsSync(path.join(outputDir, name)), 'screenshot collision');
    capturedNames.add(name);
    const bytes = await surface.screenshot();
    assert(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a','hex')), 'screenshot must be PNG');
    const sha256 = digest(bytes);
    if (verifyParent) {
      verify();
      return {...metadata, capture:name, ...retainRunImage(path.dirname(outputDir), sha256, bytes)};
    }
    let image = storedImages.get(sha256);
    if (image) {
      const file = filePath(image.file);
      const stat = fs.lstatSync(file), original = owned.get(image.file);
      assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 &&
        original.dev === stat.dev && original.ino === stat.ino &&
        fs.readFileSync(file).equals(bytes), 'retained screenshot identity or bytes changed');
    } else {
      image = {...write(name, bytes), pixelWidth:bytes.readUInt32BE(16), pixelHeight:bytes.readUInt32BE(20)};
      storedImages.set(sha256, image);
    }
    return {...metadata, ...image};
  }
  // 쓰기 준비 실패는 서버/브라우저 생성보다 앞서 발생한다. 고정 버전 폴더로 우회하지 않는다.
  write('started.json',JSON.stringify({status:'RUNNING',startedAt:new Date().toISOString(),allowedRoot,outputDir})+'\n');
  console.log('[artifacts] '+outputDir);
  return {allowedRoot,outputDir,
    write:(name,bytes)=>{assert(Buffer.byteLength(bytes)<=1024*1024,'text artifact limit');return write(name,bytes);},
    checkpoint:report=>write('report.json',JSON.stringify({...report,artifactRoot:outputDir},null,2)+'\n',true),
    screenshot,
    detailScreenshot: async (surface, name) => {
      const image = await screenshot(surface, 'detail-' + name);
      return {...image, file: '../' + image.file};
    }};
}

// 정리 오류는 독립 항목에 남기고 다음 소유 자원의 반환을 계속한다.
export async function recordReviewCleanup(report, name, action) {
  try {
    await action();
    return true;
  } catch (error) {
    const errors = report.cleanup.errors ??= [];
    errors.push({step:name, type:error?.name || 'Error'});
    return false;
  }
}

// 부모는 전달값 소실에 따른 독립 tmp fallback도 성공으로 수용하지 않는다.
function readReviewReport(outputDir, binding, repo, expectedId){
  if (binding !== undefined) {
    const root = path.dirname(path.dirname(path.dirname(outputDir)));
    checkStabilizationOutput(repo, root, outputDir, expectedId, binding);
    ownedDirectory(outputDir);
  }
  checkedDirectory(outputDir);
  const reportPath=path.join(outputDir,'report.json');
  const reportStat=fs.lstatSync(reportPath);
  assert(reportStat.isFile() && reportStat.nlink===1 && reportStat.uid===process.getuid(), 'invalid report owner or file');
  const reportBytes = binding === undefined ? fs.readFileSync(reportPath) : readOwnedFile(reportPath);
  const report=JSON.parse(reportBytes);
  assert.equal(report.artifactRoot,outputDir,'child output binding lost');
  return {report, reportBytes};
}

// 실패한 검사의 결과와 다음 서버를 시작해도 되는지는 별도로 판정한다.
export function verifyFailedReviewCleanup(outputDir, binding, repo, expectedId, wrapperLog) {
  const {report, reportBytes} = readReviewReport(outputDir, binding, repo, expectedId);
  const cleanup = report.cleanup;
  if (report.interruption || /^interrupted /.test(report.failure || '')) {
    throw Object.assign(new Error('review interrupted'), {interruption:report.interruption || report.failure});
  }
  const marker = expectedId === 'v450-A-http' ? '[cleanup] owned temporary root absent' : '[cleanup] removed=true';
  assert(wrapperLog?.split(/\r?\n/).includes(marker), 'outer fixture cleanup unverified');
  assert(report.status === 'FAIL' && report.exit === 1 && !cleanup?.failed && !cleanup?.errors?.length,
    'failed child cleanup missing or failed');
  assert(cleanup?.rootAbsent === true && cleanup.udpClosed === true, 'fixture or UDP cleanup missing');
  assert(expectedId === 'v450-A-http' ? cleanup.browserClosed === true :
    (!report.browser || report.browser.closed === true), 'browser cleanup missing');
  for (const key of ['http', 'rtsp', 'provider']) {
    assert(cleanup[key]?.closed === true && cleanup[key].evidence === 'ECONNREFUSED', key + ' still unverified');
  }
  const processes = [cleanup.firstProcess, cleanup.secondProcess, cleanup.process].filter(Boolean);
  assert(processes.length && processes.every(item => item.exited === true && item.forced === false && item.exitCode === 0 && item.signalCode === null),
    'server exit unverified');
  return {...cleanup, status:'PASS', wrapperCleanup:marker, reportPath:path.join(outputDir,'report.json'), reportSha256:digest(reportBytes)};
}

export function verifyReviewTestArtifacts(outputDir, binding, repo, expectedId, observations){
  const {report, reportBytes} = readReviewReport(outputDir, binding, repo, expectedId);
  assert(report.status==='PASS' &&report.exit===0&&report.cleanup?.rootAbsent===true,'child failed or cleanup incomplete');
  const detailDigests = {};
  function verifyImage(item, location, detail = false) {
    const ref = item.file;
    let bytes;
    if (binding !== undefined) {
      const name = sharedImageName(item.sha256);
      assert.equal(ref, (detail ? '../../' : '../') + name, 'invalid run screenshot reference');
      assert(typeof item.capture === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]*\.png$/.test(item.capture), 'invalid capture name');
      bytes = readOwnedFile(path.join(path.dirname(outputDir), name));
      observations?.push({check:expectedId, location, capture:item.capture, file:name, sha256:item.sha256,
        bytes:item.bytes, pixelWidth:item.pixelWidth, pixelHeight:item.pixelHeight});
    } else {
      if (detail) assert(typeof ref === 'string' && /^\.\.\/[A-Za-z0-9][A-Za-z0-9_.-]*\.png$/.test(ref), 'invalid detail screenshot reference');
      const name = detail && typeof ref === 'string' && ref.startsWith('../') ? ref.slice(3) : ref;
      assert(typeof name==='string' && path.basename(name)===name && (!detail || ref==='../'+name), 'invalid screenshot reference');
      const file=path.join(outputDir,name),stat=fs.lstatSync(file);
      assert(stat.isFile()&&!stat.isSymbolicLink(),'invalid screenshot file');
      bytes=fs.readFileSync(file);
    }
    assert(bytes.length===item.bytes && digest(bytes)===item.sha256,'screenshot bytes/hash mismatch');
    assert(bytes.readUInt32BE(16)===item.pixelWidth && bytes.readUInt32BE(20)===item.pixelHeight,'screenshot dimensions mismatch');
  }
  for (const [index, item] of (report.browser?.screenshots || []).entries()) verifyImage(item, 'report/screenshots/' + index);
  if (report.browser?.detailMatrix) {
    const detail = path.join(outputDir, 'browser-detail');
    checkedDirectory(detail);
    const matrixName = report.browser.detailMatrix;
    assert(/^[A-Za-z0-9_-]+-matrix\.json$/.test(matrixName), 'invalid matrix name');
    function readDetail(name) {
      const file = path.join(detail, name);
      assert(fs.lstatSync(file).isFile(), 'invalid browser detail file');
      const raw = binding === undefined ? fs.readFileSync(file) : readOwnedFile(file);
      if (binding !== undefined) detailDigests[name] = digest(raw);
      return JSON.parse(raw);
    }
    const evidence = readDetail('browser-evidence.json');
    const matrix = readDetail(matrixName);
    assert(evidence.collection?.closed && evidence.checks.length > 0 && matrix.length === 10, 'incomplete browser evidence');
    for (const id of report.browser.checks)
      assert(evidence.checks.some(row => row.id === id && row.status === 'PASS'), 'missing browser action: ' + id);
    for (const check of evidence.checks) assert.equal(check.status, 'PASS', check.id);
    if (binding !== undefined) assert.deepEqual(evidence.collection.checks, evidence.checks, 'collection observations diverged');
    for (const row of evidence.checks) verifyImage(row.screenshot, 'browser/checks/' + row.id, true);
    for (const row of matrix) verifyImage(row, 'matrix/' + row.width + '/' + row.theme, true);
  }
  return {outputDir,reportSha256:digest(reportBytes),screenshots:report.browser?.screenshots?.length||0,
    ...(binding === undefined ? {} : {detailDigests})};
}


// 자식 종료 때 검증한 보고서와 최종 바이트를 다시 결속한 뒤 전체 실행의 PNG와 대조한다.
export function sealReviewImages(repo, root, run, checks, binding) {
  assert.equal(binding, stabilizationRunIdentity(root, run));
  const observations = [], receipts = {};
  for (const id of ['v450-A-http', 'v450-release-http']) {
    const matches = checks.filter(check => check.id === id);
    assert(matches.length === 1 && matches[0].status === 'PASS', 'missing HTTP observation: ' + id);
    const receipt = verifyReviewTestArtifacts(path.join(run, id), binding, repo, id, observations);
    assert.deepEqual(receipt, matches[0].artifacts, 'HTTP evidence changed after collection');
    assert(receipt.screenshots > 0 && Object.keys(receipt.detailDigests).length === 2, 'missing browser evidence files');
    receipts[id] = receipt;
  }
  const files = [...new Set(observations.map(item => item.file))].sort();
  const stored = fs.readdirSync(run).filter(name => /^review-.*\.png$/i.test(name)).sort();
  assert.deepEqual(stored, files, 'unreferenced or missing run screenshot');
  const manifest = {schema:'media-server.review-screenshots.v1', receipts, observations, files};
  const file = path.join(run, 'review-screenshots.json');
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n', {flag:'wx', mode:0o600});
  const bytes = readOwnedFile(file);
  assert.deepEqual(JSON.parse(bytes), manifest, 'screenshot manifest readback mismatch');
  return {file:path.basename(file), sha256:digest(bytes), observations:observations.length, unique:files.length};
}
