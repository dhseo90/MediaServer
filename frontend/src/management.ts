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
export function editGuard(clear:()=>void) {
  let dirty=false, revoked=false, checking=false, key='';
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
    changed:(value=true)=>{dirty=value && !revoked;},
    dirty:()=>dirty,
    discard:()=>{
      if(dirty && !confirm(label('저장하지 않은 변경을 버릴까요?','Discard unsaved changes?')))return false;
      dirty=false;
      return !revoked;
    }
  };
}
