// 파일 용도: 단기 Smoke의 외부 Build 결속을 조회하고 직접 소비자에게 제품·Build 경로를 전달한다.
import {execFileSync} from 'node:child_process';
import path from 'node:path';
export function selectSmokeBuild(repo,env=process.env){
 if(env.MEDIA_SERVER_SMOKE_BUILD_BINDING===undefined&&env.MEDIA_SERVER_SMOKE_BUILD_SHA256===undefined)return null;
 return JSON.parse(execFileSync('python3',['-B',path.join(repo,'scripts/internal/recording_smoke_build.py')],{env,encoding:'utf8',timeout:20000,maxBuffer:65536}));
}
export function smokeProductEnvironment(binding){return binding?{BIN_PATH:binding.product,BUILD_DIR:binding.buildDirectory}:{};}
