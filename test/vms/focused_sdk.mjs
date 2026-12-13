// 파일 용도: 집중 관측에서만 검토된 Test-only 전이와 같은 위치의 전용 SDK 캐시를 확인한다.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file));
function owned(file, directory=false) {
  const info = fs.lstatSync(file);
  assert.equal(fs.realpathSync(file), file);
  assert.equal(info.uid, process.getuid());
  assert.equal(info.mode & 0o022, 0);
  assert(directory ? info.isDirectory() : info.isFile() && info.nlink === 1);
  return info;
}

// 제품, 빌드, SDK, 번들, 공식 실행 환경에는 이 전이를 적용하지 않는다.
export function testOnlyDelta(files) {
  return files.length > 0 && files.every(file =>
    /^docs\/(?:development-backlog|project-feature-test-inventory)\.md$/.test(file) ||
    /^test\/fixtures\/(?:current_feature_(?:registry|attestations)|feature-reviews\/[a-f0-9]{64})\.json$/.test(file) ||
    /^test\/vms\/(?:bundle_browser\.mjs|users_browser\.mjs|users\.test\.mjs|u7_response_impact\.json|live_browser\.mjs|focused_sdk\.mjs|u7_startup\.test\.mjs|u7_startup_impact\.json|source_effects_browser\.mjs|u7_harness\.test\.mjs|u7_harness_impact\.json)$/.test(file) ||
    /^scripts\/internal\/(?:(?:test_)?duration_observations\.py|test_all\.sh|verify_(?:codec_matrix|predev_stability|uri_source_longrun|webrtc_ice_config)\.sh|serve_test_rtsp_source\.py|whip_publish_test\.py|verify_ops_source_registry_api\.mjs|verify_v390_review4_lab_core_api\.mjs|verify_v390_server_longrun(?:_runner_contract)?\.mjs)$/.test(file) ||
    /^scripts\/internal\/(?:official_run\.py|official_run_lifecycle_test\.py|(?:validation_scope_lib|current_feature_registry(?:\.test)?)\.mjs)$/.test(file) ||
    /^scripts\/internal\/(?:(?:run|verify)_v390_ui_native_(?:exact_cases|diagnostic_sweep)(?:_contract)?|verify_v390_ui_native_adapter_contract|verify_v390_ui_post_action_visual_owner_contract|v390_ui_(?:request_navigation_lifecycle|exact_oracle_runtime|browser_callback_boundary|case_runtime|diagnostic_lifecycle_lib|diagnostic_selection_registry|native_adapter|native_exact_cases_lib)|feature_semantic_evidence_lib)\.mjs$/.test(file));
}

export function checkRegistry(record, native) {
  const {cache,manifest,registry,prefix} = record;
  assert.equal(prefix,native.prefix);
  assert.equal(record.sdk,native.sdk);
  assert.equal(record.platform,process.platform);
  assert.equal(record.arch,os.machine());
  assert.equal(record.release,os.release());
  assert.equal(record.profile,'headless');
  const info = owned(cache,true);
  assert.deepEqual([info.dev,info.ino], record.owner);
  const folder = path.join(cache,'v1-'+manifest);
  assert.deepEqual(fs.readdirSync(cache),[path.basename(folder)]);
  owned(folder,true);
  assert.deepEqual(fs.readdirSync(folder).sort(),['manifest.json','plugins','registry.bin']);
  const index = path.join(folder,'manifest.json'), db = path.join(folder,'registry.bin');
  owned(index);
  assert(owned(db).size > 0);
  assert.equal(hash(index),manifest);
  assert.equal(hash(db),registry);
  const data = json(index);
  assert.equal(data.schema,1);
  assert.equal(data.machine,record.arch);
  const root = path.join(prefix,'lib/gstreamer-1.0');
  assert.deepEqual(data.roots,[root]);
  const [scanner,size,mtime,digest] = data.scanner;
  assert.equal(scanner,fs.realpathSync(path.join(prefix,'libexec/gstreamer-1.0/gst-plugin-scanner')));
  assert(scanner.startsWith(prefix+'/'));
  const stat = fs.statSync(scanner,{bigint:true});
  assert.deepEqual([Number(stat.size),Number(stat.mtimeNs),hash(scanner)],[size,mtime,digest]);
  const mirror = path.join(folder,'plugins'), seen = [];
  function visit(dir) {
    owned(dir,true);
    for (const child of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,child.name);
      if (child.isDirectory()) { visit(file); continue; }
      const rel = path.relative(mirror,file);
      assert(child.isSymbolicLink() && rel.startsWith('0000/'));
      assert.equal(fs.lstatSync(file).uid,process.getuid());
      const [target,bytes,modified,inode,sha] = data.plugins[rel];
      assert(target.startsWith(prefix+'/') && fs.readlinkSync(file) === target);
      assert.equal(target,fs.realpathSync(path.join(root,rel.slice(5))));
      const meta = fs.lstatSync(target,{bigint:true});
      assert(meta.isFile());
      assert.deepEqual([Number(meta.size),Number(meta.mtimeNs),Number(meta.ino),hash(target)],[bytes,modified,inode,sha]);
      seen.push(rel);
    }
  }
  visit(mirror);
  assert(seen.length > 0);
  assert.deepEqual(seen.sort(),Object.keys(data.plugins).sort());
  return cache;
}

export function focusedBuild(root,source,record,receipt) {
  const env = process.env;
  const file = env.MEDIA_SERVER_FOCUSED_SDK_RECEIPT;
  assert(!env.MEDIA_SERVER_OFFICIAL_RUN && !env.MEDIA_SERVER_OFFICIAL_DIRECTORY && !env.MEDIA_SERVER_OFFICIAL_OUTPUT);
  assert(!fs.lstatSync(path.join(root,'.media_server.test/official-active.json'),{throwIfNoEntry:false}));
  assert(file.startsWith(path.join(root,'.media_server.test/') ) && path.isAbsolute(file));
  owned(file);
  assert.equal(hash(file),env.MEDIA_SERVER_FOCUSED_SDK_SHA256);
  const proof = json(file);
  assert.equal(proof.schema,'media-server.focused-sdk.v1');
  assert.deepEqual(proof.execution,source);
  assert.deepEqual(proof.built,record.source);
  assert.equal(proof.receipt,receipt);
  if (proof.cacheOrigin) {
    const origin=path.join(path.dirname(proof.cache),'reuse.json');
    assert(origin.startsWith(root+'/.media_server.test/') && fs.realpathSync(origin)===origin && origin!==file);
    owned(origin);
    assert.equal(hash(origin),proof.cacheOrigin);
    const previous=json(origin);
    assert.equal(previous.schema,proof.schema);
    assert(!previous.cacheOrigin);
    for(const key of ['cache','sdk','prefix','manifest','registry','arch','platform','owner','release','profile']) {
      assert.deepEqual(previous[key],proof[key]);
    }
    assert.equal(proof.cache,path.join(path.dirname(origin),'sdk-new'));
  } else assert.equal(proof.cache,path.join(path.dirname(file),'sdk-new'));
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8',
    env:{PATH:env.PATH,GIT_NO_REPLACE_OBJECTS:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'}}).trim();
  for (const target of [source,record.source]) {
    assert.match(target.commit,/^[a-f0-9]{40}$/);
    assert.equal(git('rev-parse',target.commit+'^{tree}'),target.tree);
  }
  assert.equal(git('rev-parse','HEAD'),source.commit);
  assert.equal(git('status','--porcelain','--untracked-files=all'),'');
  git('merge-base','--is-ancestor',record.source.commit,source.commit);
  const delta = git('diff','--name-only','--no-renames',record.source.commit,source.commit,'--').split('\n');
  if (record.source.commit===source.commit) assert.deepEqual(delta,['']);
  else assert(testOnlyDelta(delta),'product or SDK input changed');
  assert.deepEqual(proof.delta,delta);
  for (const key of Object.keys(env)) {
    assert(!/^GST_(?:REGISTRY|PLUGIN_(?:SCANNER|PATH|SYSTEM_PATH))/.test(key), 'ambient GStreamer override');
  }
  assert.equal(env.MEDIA_SERVER_GST_PLUGIN_PROFILE || 'headless',proof.profile);
  return checkRegistry(proof,record.native);
}
