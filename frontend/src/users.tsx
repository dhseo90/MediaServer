// 파일 용도: 서버가 허용한 사용자 관리 작업으로 이동하고 목록별 조회 결과와 복구 동작을 제공한다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { useEnglish } from './skip-link';
import { editGuard, label } from './management';
import './users.css';

type AccessWorkspace = HTMLElement & {
  editGuard:ReturnType<typeof editGuard>;
  leaveTask:()=>boolean;
  clearAccess:()=>void;
};

const tasks = [
  ['users', '계정', 'Accounts'],
  ['requests', '접근 요청', 'Access requests'],
  ['invites', '초대', 'Invitations'],
  ['audit', '변경 이력', 'Change history'],
] as const;

function jump(panel: HTMLElement) {
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'start' });
}

// 목록 원본은 서버 화면에만 두고, 개수와 조회 상태만 탐색에 전달한다.
function AccessTasks({ workspace }: { workspace: AccessWorkspace }) {
  const [active,select]=useState('users');
  const show=(key:string,panel:HTMLElement)=>{
    if(active!==key){
      if(!workspace.leaveTask())return;
      for(const section of workspace.querySelectorAll<HTMLElement>('.ops-users-access-grid > [data-access-task]')){
        section.hidden=section!==panel;
      }
      workspace.querySelector<HTMLElement>('#add-user-btn')!.hidden=key!=='users';
      select(key);
    }
    jump(panel);
  };
  const en = useEnglish();
  const [, update] = useState(0);
  useEffect(() => {
    const refresh = () => update(value => value + 1);
    workspace.addEventListener('users:state', refresh);
    refresh();
    return () => workspace.removeEventListener('users:state', refresh);
  }, [workspace]);
  const summary = workspace.querySelector<HTMLElement>('#user-effective-scopes');
  return <>
    {summary && createPortal(<ScopeSummary en={en} state={summary.dataset} />, summary)}
    <nav className="users-jumps" aria-label={en ? 'Manage access' : '사용자 관리 작업'}>
    {tasks.map(([key, ko, english]) => {
      const panel = workspace.querySelector<HTMLElement>(`[data-access-task="${key}"]`);
      if (!panel) return null;
      const state = key === 'audit' ? 'ready' : panel.dataset.state || 'loading';
      const count = state === 'ready' ? panel.dataset.count : undefined;
      const label = en ? english : ko;
      const hint = state === 'error' ? (en ? 'Unavailable' : '조회 실패')
        : state === 'loading' ? (en ? 'Loading' : '조회 중')
        : key === 'requests' ? (en ? `${count} pending` : `승인 대기 ${count}건`)
        : key === 'audit' ? (en ? 'Review changes' : '변경 내역 확인')
        : (en ? `${count} total` : `전체 ${count}건`);
      const recovery = panel.querySelector<HTMLElement>('[data-users-recovery]');
      return <div key={key}>
        <button type="button" data-users-jump={key} aria-label={label} data-state={state} data-count={count} aria-pressed={active===key} onClick={() => show(key,panel)}>
          <strong>{label}</strong>
          {en && <span className="compact-task">{{users:'Accounts',requests:'Requests',invites:'Invites',audit:'History'}[key]}</span>}
          {(key==='users'||key==='requests'&&Number(count)>0||state!=='ready') &&
            <span aria-label={hint}>{count??hint}</span>}
        </button>
        {recovery && createPortal(state === 'error' ? <div className="users-recovery" role="status">
          {en ? 'Could not refresh this list. Check its current state before repeating a change.'
              : '목록을 확인하지 못했습니다. 변경을 반복하기 전에 현재 상태를 다시 확인하세요.'}
          <button type="button" data-users-retry={key} onClick={() => {
            jump(panel);
            panel.dispatchEvent(new CustomEvent('users:retry', { bubbles: true }));
          }}>{en ? 'Retry' : '다시 조회'}</button>
        </div> : null, recovery)}
      </div>;
    })}
    </nav>
  </>;
}

// 직접 입력이 있으면 채널 선택만 바꿔도 저장 범위는 바뀌지 않는다.
function ScopeSummary({ en, state }: { en: boolean; state: DOMStringMap }) {
  const explicit = state.explicit === 'true';
  return <div role="status" className="users-scope-summary">
    {state.unavailable === 'true' && <p>{en ? 'Channel selection is unavailable. Refresh to check assignments.'
      : '채널을 선택할 수 없습니다. 새로고침해 배정을 확인하세요.'}</p>}
    {(explicit || state.unavailable !== 'true') && <strong>{explicit
      ? (en ? `Saving ${state.count} custom scopes` : `직접 입력한 권한 ${state.count}개를 저장합니다`)
      : (en ? `Saving ${state.count} role template scopes` : `역할 템플릿 권한 ${state.count}개를 저장합니다`)}</strong>}
    {explicit && <p>{en ? 'To use the selected channels, apply the channel template or clear custom scopes before saving.'
      : '선택한 채널을 반영하려면 저장 전에 채널 범위를 적용하거나 직접 입력을 비우세요.'}</p>}
  </div>;
}

export function mountUsers() {
  const workspace = document.querySelector<HTMLElement>('.ops-users-access-workspace');
  const root = workspace?.querySelector<HTMLElement>('#users-tasks');
  if(!workspace || !root)return;
  const host=workspace as AccessWorkspace;
  const guard=editGuard(()=>{
    host.clearAccess();
    const error=document.createElement('p');
    error.className='manage-empty';
    error.textContent=label('접근 권한을 확인하세요.','Check your access.');
    host.append(error);
  });
  host.editGuard=guard;
  const track=(event:Event)=>{
    if((event.target as Element).closest('#invite-create-form'))
      guard.changed();
  };
  for(const type of ['input','change'])workspace.addEventListener(type,track);
  void fetch('/auth/whoami',{cache:'no-store'}).then(async response=>{
    const principal=response.ok && await response.json();
    if(principal?.role!=='admin'||!guard.accept(principal))guard.revoke();
  }).catch(guard.revoke);
  createRoot(root).render(<AccessTasks workspace={host} />);
}
