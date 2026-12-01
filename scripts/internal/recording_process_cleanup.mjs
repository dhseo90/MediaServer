// 파일 용도: 실제 앱 검증기의 종료 관측/복제본 안전 조건. 제품 종료 정책을 변경하지 않는다.
import {spawn} from 'node:child_process';
import {constants} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {PassThrough} from 'node:stream';

const signals=new Set(['SIGHUP','SIGINT','SIGQUIT','SIGILL','SIGTRAP','SIGABRT','SIGIOT','SIGBUS','SIGFPE','SIGKILL','SIGUSR1','SIGSEGV','SIGUSR2','SIGPIPE','SIGALRM','SIGTERM','SIGSTKFLT','SIGCHLD','SIGCONT','SIGSTOP','SIGTSTP','SIGTTIN','SIGTTOU','SIGURG','SIGXCPU','SIGXFSZ','SIGVTALRM','SIGPROF','SIGWINCH','SIGIO','SIGPOLL','SIGPWR','SIGSYS','SIGEMT','SIGINFO']);
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
function observation(child){
  const pid=integer(child.pid,2147483647)&&child.pid>0?child.pid:null;
  const exitCode=integer(child.exitCode,2147483647)?child.exitCode:null;
  const signalCode=signals.has(child.signalCode)?child.signalCode:null;
  return {pid,exitCode,signalCode,exitedObserved:exitCode!==null||signalCode!==null};
}
export function processStartEvidence(child,ports){
  if(!Array.isArray(ports)||ports.length!==2||new Set(ports.map(p=>p.kind)).size!==2||ports.some(p=>!['http','rtsp'].includes(p.kind)||!integer(p.port,65535)||p.port===0))throw Error('cleanup-port-definition');
  return {pid:observation(child).pid,ports:ports.map(({kind,port})=>({kind,port}))};
}
function stopFailure(error,observed){
  if (['abnormal-exit','forced-termination','forced-exit-timeout','term-send-failed','kill-send-failed'].includes(error?.code)) {
    return {stopCode:error.code, forcedTermination:['forced-termination','forced-exit-timeout'].includes(error.code)?'used':'unknown'};
  }
  const message=typeof error?.message==='string'?error.message:'';
  const suffix=`(exit=${observed.exitCode}, signal=${observed.signalCode})`;
  if(message==='서버 비정상 종료'+suffix)return {stopCode:'abnormal-exit',forcedTermination:'unknown'};
  if(message==='서버 강제 종료(SIGKILL) 사용'+suffix)return {stopCode:'forced-termination',forcedTermination:'used'};
  if(message==='서버 강제 종료(SIGKILL) 후 exit 관찰 시간 초과')return {stopCode:'forced-exit-timeout',forcedTermination:'used'};
  if(message==='서버 SIGTERM 전달 실패')return {stopCode:'term-send-failed',forcedTermination:'unknown'};
  if(message==='서버 SIGKILL 전달 실패')return {stopCode:'kill-send-failed',forcedTermination:'unknown'};
  return {stopCode:'stop-error',forcedTermination:'unknown'};
}
function portFailure(error,port){
  if (['port-open','port-timeout'].includes(error?.code)) return error.code;
  if(error?.message===`cleanup 뒤에도 port ${port}가 열려 있음`)return 'port-open';
  if(error?.message===`port ${port} 부재 확인 timeout`)return 'port-timeout';
  return 'port-check-error';
}
export function createProcessCleanup({child,ports,stopServer,assertPortClosed}){
  const start=processStartEvidence(child,ports);let pending;
  return function stopOnce(){
    if(pending)return pending;
    pending=(async()=>{
      let stopCode='complete',forcedTermination='unknown',stopSucceeded=false;
      try{const r=await stopServer(child);stopSucceeded=true;forcedTermination=r?.forced===false?'not-used':r?.forced===true?'used':'unknown';}
      catch(error){({stopCode,forcedTermination}=stopFailure(error,observation(child)));}
      const observed=observation(child),results=[];
      for(const {kind,port} of start.ports){
        let status='not-run',code='process-exit-unobserved',closed=null;
        if(observed.exitedObserved){try{await assertPortClosed(port);status='pass';code='closed';closed=true;}catch(error){status='fail';code=portFailure(error,port);closed=false;}}
        results.push(Object.freeze({kind,port,status,code,closed}));
      }
      const normalExitPass=stopSucceeded&&observed.exitedObserved&&observed.exitCode===0&&observed.signalCode===null&&forcedTermination==='not-used';
      const archiveSafe=observed.exitedObserved&&results.every(p=>p.closed===true);
      return Object.freeze({schema:'recording-process-cleanup-v1',attemptCount:1,...observed,stopCode,forcedTermination,normalExitPass,normalShutdownPass:normalExitPass&&archiveSafe,archiveSafe,ports:Object.freeze(results)});
    })();
    return pending;
  };
}

// 실제 작업 그룹 밖의 부모가 종료 전까지 PID 세대를 보유한다. FD는 작업 자식에 전달되지 않는다.
export async function spawnOwnedGroup(command, args, {env, cwd, stdio}) {
  const script = fileURLToPath(new URL('./official_run.py',import.meta.url));
  const owner = spawn('python3',['-IB',script,'pipe-command',command,...args],{env,cwd,stdio:[...stdio,'pipe']});
  const control = owner.stdio[3];
  const stdout = owner.stdout.pipe(new PassThrough());
  const stderr = owner.stderr.pipe(new PassThrough());
  let pid, receipt, requestSent = false, acquired, refused;
  const ready = new Promise((resolve,reject) => { acquired = resolve; refused = reject; });
  const lines = createInterface({input:control});
  control.on('error', error => { refused(error); });
  lines.on('line', line => {
    if (pid === undefined) {
      pid = Number(line);
      if (Number.isSafeInteger(pid) && pid > 1) acquired(pid);
      else refused(Error('owned-group-invalid-pid'));
    } else {
      try { receipt = JSON.parse(line); } catch { receipt = null; }
    }
  });
  owner.on('error', error => { refused(error); });
  const closed = new Promise(resolve => owner.once('close', ownerCode => {
    refused(Error('owned-group-acquisition-failed'));
    const clean = ownerCode === 0 && receipt?.pid === pid && receipt.groupAbsent && !receipt.errors?.length;
    const status = receipt?.exitCode;
    const signal = status < 0 ? Object.keys(constants.signals).find(k => constants.signals[k] === -status) : null;
    resolve({code:clean && status >= 0 ? status : null, signal:signal || null, clean:Boolean(clean),
      residual:Boolean(receipt?.residualAtFinish), forced:receipt?.signals?.includes('SIGKILL') === true});
  }));
  const stop = () => {
    if (requestSent || control.destroyed || control.writableEnded) return;
    requestSent = true;
    control.end('stop\n');
  };
  const timer = setTimeout(() => { stop(); refused(Error('owned-group-acquisition-timeout')); },5000);
  try { await ready; }
  catch (error) { stop(); await closed; throw error; }
  finally { clearTimeout(timer); }
  return {pid,stdin:owner.stdin,stdout,stderr,closed,stop};
}
