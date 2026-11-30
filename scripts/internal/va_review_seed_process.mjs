// 파일 용도: 기존 HTTP fixture의 두 seed 호출과 실패 정보를 부모 run에 정제 보존한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {sdkChildCommand} from './official_sdk_child.mjs';
import assert from 'node:assert/strict';

const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function listing(root){
  const files=[],pending=[''];let truncated=false;
  while(pending.length&&files.length<128){
    const rel=pending.shift(),dir=path.join(root,rel);
    if(!fs.existsSync(dir))continue;
    for(const name of fs.readdirSync(dir).sort()){
      if(files.length===128){truncated=true;break;}
      const child=path.join(rel,name),s=fs.lstatSync(path.join(root,child));
      files.push({path:child,kind:s.isSymbolicLink()?'symlink':s.isDirectory()?'directory':'file',bytes:s.size});
      if(s.isDirectory()&&child.split(path.sep).length<8)pending.push(child);
    }
  }
  return {files,truncated:truncated||pending.length>0};
}
// 명시 State 결속은 Admission이 인증한 bundle의 Archive만 소비한다.
export function resolveReviewRuntimeArchive({repo,stateExecution}){
  if(stateExecution===undefined||stateExecution===null)return path.join(repo,'build-gst-onnx/libmedia_server_runtime.a');
  assert(stateExecution.runtime&&/^[a-f0-9]{64}$/.test(stateExecution.sha256?.runtime??''),'state-runtime-binding-required');
  if(stateExecution.successorContract){
    assert(sha(fs.readFileSync(stateExecution.verifiedResult))===stateExecution.verifiedResultSha256,'state-runtime-bundle-hash');
    const bound=JSON.parse(fs.readFileSync(stateExecution.verifiedResult,'utf8')).material.runtime;
    assert(bound.path===stateExecution.runtime&&bound.sha256===stateExecution.sha256.runtime,'state-runtime-selection');
  }
  const archive=stateExecution.runtime;
  assert(path.isAbsolute(archive)&&fs.realpathSync(archive)===archive&&fs.lstatSync(archive).isFile(),'state-runtime-path');
  assert(sha(fs.readFileSync(archive))===stateExecution.sha256.runtime,'state-runtime-sha');
  return archive;
}
export function runReviewSeed({fixture,root,mode,repo,artifacts,stateExecution,seedCache},launch=spawnSync){
  assert(['--seed','--confirmed-seed'].includes(mode),'unsupported seed mode');
  const label=mode.slice(2),args=[root,mode,'unused'];
  const clean=text=>text.replaceAll(root,'[owned-root]').replaceAll(repo,'[repo]')
    .replace(/(?:https?|rtsp|rtsps|stun|turn):\/\/\S+/g,'[url]')
    .replace(/\$argon2\S+/g,'[password-hash]').replace(/\/Users\/[^\s"']+/g,'[user-path]');
  const archive=resolveReviewRuntimeArchive({repo,stateExecution});
  const env = seedCache ? {...process.env, MEDIA_SERVER_GST_CACHE_DIR:seedCache, MEDIA_SERVER_GST_PLUGIN_PROFILE:'headless'} : process.env;
  const [executable, childArgs] = seedCache ? sdkChildCommand(fixture,args,env) : [fixture,args];
  const environment=Object.fromEntries(['GST_PLUGIN_PATH','GST_PLUGIN_SYSTEM_PATH','GST_PLUGIN_SCANNER','GST_REGISTRY',
    'GST_PLUGIN_PATH_1_0','GST_PLUGIN_SYSTEM_PATH_1_0','GST_PLUGIN_SCANNER_1_0','GST_REGISTRY_1_0',
    'MEDIA_SERVER_GST_CACHE_DIR','MEDIA_SERVER_GST_PLUGIN_PROFILE','DYLD_LIBRARY_PATH','LD_LIBRARY_PATH','LANG','LC_ALL']
    .filter(k=>env[k]!==undefined).map(k=>[k,clean(env[k])]));
  const record={mode,command:[executable,...childArgs],cwd:repo,uid:process.getuid(),fixtureSha256:sha(fs.readFileSync(fixture)),
    runtimeArchiveSha256:sha(fs.readFileSync(archive)),environment,initial:listing(root),startedAt:new Date().toISOString(),timeoutMs:10000};
  const started=performance.now();let result;
  try{result=launch(executable,childArgs,{cwd:repo,env,encoding:'buffer',timeout:10000,maxBuffer:1024*1024});}
  catch(error){result={status:null,signal:null,error,stdout:error.stdout,stderr:error.stderr};}
  record.elapsedMs=performance.now()-started;record.exitCode=result.status??null;record.signal=result.signal??null;
  record.spawnError=result.error?{code:result.error.code??null,message:clean(result.error.message)}:null;
  for(const name of ['stdout','stderr']){
    const raw=Buffer.from(result[name]||'');const sanitized=Buffer.from(clean(raw.toString('utf8')));
    // maxBuffer를 넘긴 마지막 chunk와 정제 후 길이 증가도 기존 출력 상한 안에 보존한다.
    // 잘린 로그를 완전한 원문으로 표시하지 않고 두 stream과 종료 원인을 먼저 기록한다.
    const bytes=sanitized.subarray(0,1024*1024),truncated=bytes.length!==sanitized.length;
    record[name]={...artifacts.write(label+'.'+name,bytes),originalBytes:raw.length,originalSha256:sha(raw),
      sanitizedBytes:sanitized.length,truncated,byteIdentical:raw.equals(bytes)};
  }
  record.final=listing(root);artifacts.write(label+'.json',JSON.stringify(record,null,2)+'\n');
  assert(record.exitCode===0&&record.signal===null&&record.spawnError===null&&!record.stdout.truncated&&!record.stderr.truncated,
    label+' preparation failed; see '+label+'.json');
  return record;
}
