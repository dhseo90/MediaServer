// 파일 용도: 운영 편집 화면에서 입력 이탈과 로그인·권한 변경을 감시한다.
import './management.css';

export const english = () => document.documentElement.lang.startsWith('en');
export const label = (ko:string,en:string) => english()?en:ko;

export function translateManagement(host:HTMLElement, update:()=>void) {
  let before:boolean|undefined;
  const translate=()=>{
    if(before===english())return;
    before=english();
    host.querySelectorAll<HTMLElement>('[data-management-ko]').forEach(el=>{
      const text=label(el.dataset.managementKo!,el.dataset.managementEn!);
      if(el instanceof HTMLInputElement)el.placeholder=text;
      else el.textContent=text;
    });
    update();
  };
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  translate();
}

type Identity={role:string;username:string;scopes?:string[];authenticated:boolean};
// 본문 안의 작업 모음은 기존 폼과 이벤트 소유자를 유지하고 계정 도구가 차지하는 폭만 비운다.
export function managementHeader(){
  const root=document.querySelector<HTMLElement>('#vms-main-content.management');
  const bar=root?.querySelector<HTMLElement>(':scope > .manage-bar');
  const header=document.querySelector<HTMLElement>('header.app-chrome');
  if(!root||!bar||!header)return;
  header.classList.add('management-header');
  const heading=document.createElement('div');
  heading.className='manage-heading';
  heading.append(...bar.querySelectorAll(':scope > h2,:scope > .manage-count,:scope > button:not(.push,.rule-tab,#channel-diagnostics)'));
  bar.prepend(heading);
  const account=header.querySelector<HTMLElement>('.account-menu')!;
  const size=()=>{
    root.style.setProperty('--account-start',Math.floor(account.getBoundingClientRect().left)+'px');
    root.style.setProperty('--header-height',header.offsetHeight+'px');
  };
  const observer=new ResizeObserver(size);
  observer.observe(header);
  observer.observe(account);
  window.addEventListener('resize',size);
  size();
  // 원본은 상세와 내려받기에 유지하고, 목록에서는 변경 항목을 번역한다.
  const terms:Record<string,[string,string]>={
    'invite-create':['초대 발급','Invitation issued'], invited:['초대','Invitation'], username:['계정명','Username'],
    displayName:['표시 이름','Display name'], role:['권한','Role'], viewId:['채널','Camera'], scopes:['접근 범위','Access'],
    source:['입력','Input'], view:['공개 설정','Visibility'], enabled:['사용 여부','Enabled'],
    mustChangePassword:['비밀번호 변경 요구','Password change required'], status:['상태','Status']
  };
  const auditLabels=()=>{
    for(const node of root.querySelectorAll<HTMLElement>('.audit-entry-head strong,.audit-entry-meta span:last-child,.audit-review-flags .chip')){
      const raw=node.dataset.auditText??node.textContent??'';
      node.dataset.auditText=raw;
      node.dataset.i18nSkip='';
      const next=/export masking/i.test(raw)?label('민감한 정보 가림','Sensitive data masked'):
        raw.replace(/[a-zA-Z-]+/g,term=>Object.hasOwn(terms,term)?label(...terms[term]):term)
          .replace(/^사용자 /,label('사용자 ','User ')).replace(/^변경 /,label('변경 ','Changed '));
      if(node.textContent!==next)node.textContent=next;
    }
  };
  // 세 화면의 동일한 감사 도구를 재조회한 뒤에도 한 줄 검색으로 시작한다.
  const arrange=()=>{
    auditLabels();
    for(const grid of root.querySelectorAll<HTMLElement>('.audit-controls > .audit-filter-grid')){
      const host=grid.parentElement!;
      const toggle=(ko:string,en:string)=>{
        const box=document.createElement('details');
        const summary=document.createElement('summary');
        summary.dataset.managementKo=ko;
        summary.dataset.managementEn=en;
        summary.textContent=label(ko,en);
        box.append(summary);
        return box;
      };
      const filters=toggle('검색 조건','Filters'),more=toggle('더보기','More');
      const toolbar=host.querySelector('.audit-toolbar')!;
      more.append(...toolbar.querySelectorAll('[data-audit-export]'));
      const query=grid.firstElementChild!;
      const apply=toolbar.querySelector('[data-audit-apply]')!;
      const presets=host.querySelector('.audit-presets');
      filters.append(grid);
      if(presets)filters.append(presets);
      host.replaceChildren(query,apply,filters,more,toolbar);
    }
  };
  for(const list of root.querySelectorAll('.audit-list')){
    new MutationObserver(arrange).observe(list,{childList:true});
  }
  arrange();
  new MutationObserver(()=>{
    auditLabels();
    for(const el of root.querySelectorAll<HTMLElement>('.audit-controls [data-management-ko]'))
      el.textContent=label(el.dataset.managementKo!,el.dataset.managementEn!);
  }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
}

export function editGuard(clear:()=>void) {
  let dirty=false, revoked=false, checking=false, key='';
  const root=document.getElementById('vms-main-content')!;
  const changed=(value=true)=>{dirty=value&&!revoked;root.dataset.dirty=String(dirty);};
  const fingerprint=(p:Identity)=>JSON.stringify([p.username,p.role,[...(p.scopes??[])].sort()]);
  const revoke=()=>{
    if(revoked)return;
    revoked=true;
    document.querySelectorAll('header.app-chrome .account-copy').forEach(el=>el.replaceChildren());
    dirty=false;
    clear();
  };
  function accept(p?:Identity){
    if(!p?.authenticated || (key && key!==fingerprint(p)))revoke();
    else key=fingerprint(p);
    return !revoked;
  }
  async function check(){
    if(revoked || checking || !key)return;
    checking=true;
    try{
      const r=await fetch('/auth/whoami',{cache:'no-store',redirect:'manual'});
      if([401,403].includes(r.status)||r.type==='opaqueredirect')revoke();
      else if(r.ok)accept(await r.json());
    }catch{ /* 일시적인 통신 장애는 다음 조회에서 확인한다. */ }
    finally{checking=false;}
  }
  window.addEventListener('focus',check);
  window.setInterval(check,5000);
  window.addEventListener('beforeunload',e=>{
    if(dirty){e.preventDefault();e.returnValue=true;}
  });
  return {
    accept,revoke,check,
    changed,
    dirty:()=>dirty,
    discard:()=>{
      if(dirty && !confirm(label('저장하지 않은 변경을 버릴까요?','Discard unsaved changes?')))return false;
      changed(false);
      return !revoked;
    }
  };
}
