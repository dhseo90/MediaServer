// 파일 용도: 운영 채널 편집의 단계별 저장 결과와 다음 작업을 현재 언어로 표시한다.
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { reconcile, type Progress, type State } from './channel-save';
import {statusOf} from './ops-overview-data';
import {channelPreview} from './channel-preview';
import {editGuard,label,translateManagement} from './management';
import './channels.css';

const messages: Record<State, [string, string]> = {
  draft: ['저장하면 입력과 공개 연결을 차례로 확인합니다.', 'Save to check the input and who can watch.'],
  pending: ['저장 상태를 확인하고 있습니다.', 'Checking saved settings…'],
  partial: ['일부만 확인했습니다. 다시 저장하면 재조회 후 남은 단계만 처리합니다.', 'Partly saved. Save again to check both steps and finish the remaining change.'],
  confirmed: ['저장된 설정을 확인했습니다.', 'Saved settings verified.'],
  unknown: ['결과를 확인하지 못했습니다. 다시 저장하면 먼저 조회합니다.', 'Result unknown. Save again to check before retrying.'],
  rejected: ['저장하지 못했습니다. 입력과 중복 여부를 확인하세요.', 'Save failed. Check the input and look for duplicates.'],
  conflict: ['기존 설정과 충돌합니다. 새로고침 후 등록 내용을 확인하세요.', 'Settings conflict. Reload and check the existing channel.'],
  denied: ['쓰기 권한을 확인할 수 없습니다. 다시 로그인해 권한을 확인하세요.', 'Write access unavailable. Sign in again and check permissions.'],
  recovery: ['쌍 저장의 복구를 확인할 수 없습니다. 다시 쓰기 전에 관리자가 두 저장소를 확인해야 합니다.', 'Pair recovery is unverified. An administrator must check both stores before another write.'],
};

function Steps({ progress: p }: { progress: Progress }) {
  const en = useEnglish();
  const mark = (ok?: boolean) => ok ? (en ? 'Verified' : '확인됨') : (en ? 'Unverified' : '미확인');
  return <section data-channel-progress="" data-state={p.state} aria-label={en ? 'Channel setup' : '채널 설정'}>
    <div role="status" aria-live="polite" aria-atomic="true">
      <ol>
        <li>{en ? 'Input' : '입력'} #{p.id} <strong>{mark(p.source)}</strong></li>
        <li>{en ? 'Viewing' : '시청 공개'} #{p.viewId} <strong>{mark(p.view)}</strong></li>
      </ol>
      <p>{messages[p.state][en ? 1 : 0]}</p>
    </div>
    {p.state === 'confirmed' && p.view && <div className="channel-next">
      {p.active ? <a data-channel-watch="" href={'/client/live#view=' + encodeURIComponent(p.viewId)}>
        {en ? 'Check live video' : '실시간 영상 확인'}
      </a> : <span>{en ? 'Enable the channel to watch.' : '활성화 후 시청할 수 있습니다.'}</span>}
      <a data-channel-analysis="" href={'/ops/rules#channel=' + encodeURIComponent(p.id)}>
        {en ? 'Set up analysis' : '분석 설정'}
      </a>
    </div>}
    {['partial', 'unknown'].includes(p.state) &&
      <button type="submit" form="channel-form" className="button-primary">
        {en ? 'Check and retry' : '재조회 후 다시 저장'}
      </button>}
    {['partial', 'unknown', 'conflict', 'rejected'].includes(p.state) &&
      <button type="button" className="button-secondary" onClick={() => location.reload()}>
        {en ? 'Discard draft and reload' : '초안 취소 후 다시 불러오기'}
      </button>}
  </section>;
}

// 주소의 사용자 정보만 대체한다. 화면의 대체 문자는 FormData나 저장 요청에 넣지 않는다.
function cameraAddresses(form:HTMLFormElement){
  const controls=Array.from(form.querySelectorAll<HTMLInputElement>('input[type=password][name$=Url]'));
  const mask='••••';
  const bindings=controls.map(input=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.i18nSkip='';
    button.dataset.revealAddress=input.name;
    input.after(button);
    input.type='text';
    input.spellcheck=false;
    const auth=/^(\s*[a-z][a-z\d+.-]*:\/\/)([^/?#]*)(@)/i;
    let raw='', shown=false, timer=0;
    const paint=()=>{
      input.value=shown?raw:raw.replace(auth,'$1'+mask+'$3');
      button.hidden=input.disabled||!auth.test(raw);
      button.textContent=shown?label('가리기','Hide'):label('잠시 보기','Show briefly');
      button.setAttribute('aria-pressed',String(shown));
    };
    const hide=()=>{window.clearTimeout(timer);shown=false;paint();};
    const reset=(value:string)=>{raw=value;hide();};
    button.onclick=()=>{
      if(input.disabled||shown)return hide();
      shown=true;
      paint();
      timer=window.setTimeout(hide,10000);
    };
    input.addEventListener('input',()=>{
      const value=input.value;
      const prior=auth.exec(raw);
      const part=auth.exec(value);
      // 가림 기호가 남은 편집은 사용자 정보가 온전히 보존된 경우에만 합친다.
      // 경로의 일반 문장 부호는 허용하되 구분자를 포함해 지운 대체 문자열은 복원한다.
      if(!shown && prior && part?.[2]===mask && !value.slice(part[0].length).includes(mask)){
        raw=value.replace(auth,(_,scheme)=>scheme+prior[2]+'@');
      }else if(value.includes(mask) ||
          (!shown && prior && value.includes('•') && !/^\s*[a-z][a-z\d+.-]*:\/\/[^/?#•]+[/?#]/i.test(value))){
        paint();
        return;
      }else raw=value;
      const caret=input.selectionStart;
      paint();
      if(caret!==null && value!==input.value)input.setSelectionRange(Math.max(0,caret+input.value.length-value.length),Math.max(0,caret+input.value.length-value.length));
    });
    form.addEventListener('formdata',e=>{if(e.formData.has(input.name))e.formData.set(input.name,raw);});
    form.addEventListener('reset',()=>reset(''));
    return {input,hide,paint,reset};
  });
  const hide=()=>bindings.forEach(item=>item.hide());
  window.addEventListener('blur',hide);
  document.addEventListener('visibilitychange',hide);
  window.addEventListener('pagehide',hide);
  form.querySelector('[name=kind]')?.addEventListener('change',hide);
  return {hide,refresh:()=>bindings.forEach(item=>item.paint()),
    set:(name:string,value:string)=>bindings.find(item=>item.input.name===name)!.reset(value)};
}

export function mountChannels() {
  const host = document.querySelector<HTMLElement>('#channel-steps');
  if (!host) return;
  const root = createRoot(host);
  Object.assign(host, {
    addresses:cameraAddresses(document.querySelector<HTMLFormElement>("#channel-form")!),
    reconcile, statusOf, channelPreview, editGuard, label, translateManagement,
    show: (progress?: Progress) => root.render(progress ? <Steps progress={progress} /> : null),
  });
  host.dispatchEvent(new Event('ready'));
}
