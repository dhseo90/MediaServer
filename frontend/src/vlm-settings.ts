// 파일 용도: 서버의 후보·평가와 저장된 설정을 별도로 표시하고 편집 중 전환을 보호한다.
import './vlm-settings.css';

type Profile = {
  id:string; model:string; selectedOptionId:string; runtime:string; privacyMode:string;
  runtimeContract?:{runtimeCallAllowed:boolean;providerCallAllowed:boolean};
  activation:{enabled:boolean;status:string}; privacyGuard?:{externalTransfer:boolean};
};
type Model = {
  id:string; model:string; selectable:boolean; externalTransfer?:boolean; actionType:string;
  impact?:{resourceEstimate?:{memory?:{localWorkingSetGb?:number};disk?:{modelArtifactGb?:number};
    latency?:{label?:string;p50Seconds?:number;p95Seconds?:number}}};
};
type Snapshot = {
  profiles:Profile[]; selected?:Model; writable:boolean; pending:string;
  candidate?:{evaluation:{status:string}};
  payload?:{options:Model[];disabledOptions:{model?:string;disabledReason:string}[];
    decision:{selectableOptionIds:string[]};privacy:{mode:string;cloudOptInState:string}};
};
export type VlmHost = HTMLElement & {
  beforeCondition?:()=>boolean;
  vlmSnapshot?:()=>Snapshot; editVlm?:(id:string)=>void;
};
const field=(key:string)=>document.getElementById('opsVlm'+key) as HTMLInputElement;
const el=(name:string)=>document.getElementById('vlm-'+name)!;
const t=(ko:string,en:string)=>document.documentElement.lang.startsWith('en')?en:ko;
const external=(m?:Model)=>m?.externalTransfer===true||m?.actionType==='cloud-api-connection-dry-run';
const terms:Record<string,[string,string]>={
  'local-unsupported':['로컬 실행 불가','Local unavailable'],'local-low':['기본','Basic'],
  'local-standard':['표준','Standard'],'local-high':['고성능','High performance'],
  ready:['준비됨','Ready'],missing:['미설정','Not configured'],
  'local-only':['이 장비만','Local only'],'cloud-disabled':['클라우드 차단','Block cloud'],
  'cloud-allowed':['클라우드 허용','Allow cloud'],'not-acknowledged':['동의 안 함','No consent'],
  acknowledged:['동의함','Consent given'],'event-review-default':['이벤트 검토','Event review'],
  'false-positive-review':['오탐 검토','False positive review'],'operator-question-review':['운영자 질문','Operator questions'],
  'pending-evaluation':['평가 대기','Awaiting evaluation'],disabled:['사용 안 함','Disabled'],
  fallback:['대체용','Fallback'],active:['활성','Active'],
  'hardware-below-local-floor':['장비 사양이나 여유 메모리가 부족합니다.','Hardware or free memory is insufficient.'],
  'privacy-mode-disallows-cloud':['클라우드 허용과 전송 동의가 필요합니다.','Allow cloud and consent to transfer.'],
  'custom-terms-license-review-required':['사용 약관과 라이선스 검토가 필요합니다.','Check the terms and license.'],
};
export const choiceText=(value:string)=>terms[value]?t(...terms[value]):t('확인 필요','Check settings');

function showModels({selected,payload}:Snapshot){
  if(!payload)return;
  const rows=field('OptionRows') as unknown as HTMLTableSectionElement;
  const reasons=el('reasons');
  reasons.replaceChildren();
  const reason=(model:string,description:string)=>{
    const p=document.createElement('p');
    p.textContent=model+' · '+description;
    reasons.append(p);
  };
  if(!payload.options.length)rows.replaceChildren();
  for(const [index,model] of payload.options.entries()){
    const row=rows.rows[index],button=row.cells[0].querySelector('button')!;
    const chosen=model.id===selected?.id;
    button.textContent=chosen?t('선택됨','Selected'):t('선택','Select');
    button.setAttribute('aria-pressed',String(chosen));
    button.setAttribute('aria-label',model.model+' '+button.textContent);
    button.disabled=!model.selectable||!payload.decision.selectableOptionIds.includes(model.id);
    const estimate=model.impact?.resourceEstimate;
    const memory=estimate?.memory?.localWorkingSetGb,disk=estimate?.disk?.modelArtifactGb;
    const low=estimate?.latency?.p50Seconds,high=estimate?.latency?.p95Seconds;
    const values=external(model)&&memory===0&&disk===0?
      [t('이 장비의 메모리와 저장 공간을 사용하지 않습니다.','Uses no local model memory or storage.')]:
      [memory!=null?t('메모리 ','Memory ')+memory+' GB':'',disk!=null?t('저장 공간 ','Disk ')+disk+' GB':''].filter(Boolean);
    if(low!=null&&high!=null)values.push(t('보통 '+low+'초, 느리면 '+high+'초','Usually '+low+' s, slower responses '+high+' s'));
    if(estimate?.latency?.label==='provider/API/network dependent')
      values.push(t('시간은 제공자와 네트워크에 따라 달라집니다.','Time depends on the provider and network.'));
    row.cells[1].querySelector('strong')!.textContent=model.model;
    row.cells[1].querySelector('br')?.remove();
    row.cells[1].querySelector('span')?.remove();
    row.cells[2].textContent=external(model)?t('클라우드','Cloud'):t('이 장비','Local');
    row.cells[3].textContent=values.length?(external(model)?'':t('추정 ','Estimated '))+values.join(external(model)?' ':' · '):t('추정값 없음','No estimate');
    row.cells[4].textContent=button.disabled?(external(model)?t('외부 전송 동의 필요','Transfer consent required'):t('장비 조건 확인','Check device requirements')):'';
  }
  for(const item of payload.disabledOptions??[])reason(item.model||t('로컬 모델','Local model'),choiceText(item.disabledReason));
}

export function connectVlm(host:VlmHost,setConditions:(profile?:Profile)=>void){
  const area=host.closest<HTMLElement>('[data-ops-panel]')!;
  const bar=area.querySelector<HTMLElement>('.vlm-bar')!;
  document.getElementById('console-toolbar-host')!.append(bar);
  let dirty=false,editing='',request:string|undefined,modelChanged=false;
  const name=field('ProfileId'),save=field('SaveProfile'),enabled=field('ProfileEnabled');
  const remove=el('remove') as HTMLButtonElement;
  const tech=el('tech') as HTMLDetailsElement;
  const discard=()=>!dirty||confirm(t('저장하지 않은 변경을 버릴까요?','Discard unsaved changes?'));
  host.beforeCondition=()=>{
    if((host.vlmSnapshot?.().candidate||enabled.checked||field('ActivationStatus').value!=='pending-evaluation')&&
      !confirm(t('조건을 바꾸면 평가 선택과 활성화가 초기화됩니다. 계속할까요?',
        'Changing conditions clears the evaluation and activation. Continue?')))return false;
    dirty=true;
    return true;
  };
  function labels(){
    document.querySelectorAll<HTMLElement>('[data-vlm-text]').forEach(node=>{
      const [ko,en]=node.dataset.vlmText!.split('|');
      node.textContent=t(ko,en);
    });
    area.querySelectorAll<HTMLOptionElement>('#opsVlmActivationStatus option,#opsVlmPromptProfile option')
      .forEach(option=>{option.textContent=option.hasAttribute('data-saved')?t('저장된 작업','Saved task'):choiceText(option.value);});
  }
  function present(){
    labels();
    if(host.dataset.state!=='ready')return;
    const snapshot=host.vlmSnapshot!();
    const {profiles,selected,candidate,payload,writable,pending}=snapshot;
    if(!payload)return;
    const active=profiles.find(p=>p.activation.enabled&&p.activation.status==='active');
    const current=el('current');
    if(active){
      const allowed=active.runtimeContract?.runtimeCallAllowed&&
        (active.runtime!=='provider-api'||active.runtimeContract.providerCallAllowed);
      const action=active.runtime==='not-configured'?
        t('로컬 모델과 실행 환경을 준비하세요.','Prepare the local model and runtime.'):
        t('실행이 허용되지 않습니다. 실행 환경과 권한을 확인하세요.','Execution is blocked. Check runtime and permissions.');
      current.textContent=(allowed?t('활성 설정 · ','Active setting · '):t('실행 안 함 · ','Not running · '))+
        active.id+' · '+active.model+(allowed?'':' · '+action);
    }else if(!payload.decision.selectableOptionIds.length){
      current.textContent=t('사용 안 함 · 선택 가능한 모델이 없습니다. 장비 사양과 개인정보 조건을 확인하세요.',
        'Off · No model available. Check hardware and privacy settings.');
    }else{
      current.textContent=profiles.length?
        t('사용 안 함 · 설정을 선택하고 평가와 사용 조건을 확인하세요.','Off · Select a setting and check evaluation and activation.'):
        t('사용 안 함 · 모델을 선택해 새 설정을 만드세요.','Off · Choose a model to create a setting.');
    }
    el('title').textContent=editing?t('설정 수정','Edit setting'):t('새 설정','New setting');
    el('list').replaceChildren();
    if(!profiles.length)el('list').textContent=t('저장된 설정이 없습니다.','No saved settings.');
    for(const profile of profiles){
      const button=document.createElement('button');
      button.type='button';button.dataset.editVlm=profile.id;
      button.setAttribute('aria-pressed',String(editing===profile.id));
      const cloud=profile.privacyGuard?.externalTransfer||profile.runtime==='provider-api';
      for(const value of [profile.id,profile.model,cloud?t('클라우드','Cloud'):t('이 장비','Local'),choiceText(profile.activation.status)]){
        const span=document.createElement('span');span.textContent=value;button.append(span);
      }
      el('list').append(button);
    }
    showModels(snapshot);
    const cloud=external(selected);
    const confirmed=!cloud||(payload.privacy.mode==='cloud-allowed'&&payload.privacy.cloudOptInState==='acknowledged'&&
      field('ExternalTransferWarningAck').checked&&field('ProviderLoggingReviewed').checked);
    el('confirm').querySelector('p')!.hidden=!cloud;
    el('confirm').classList.toggle('is-local',!cloud);
    enabled.disabled=!confirmed||!writable||!selected?.selectable;
    const activation=field('ActivationStatus') as unknown as HTMLSelectElement;
    activation.disabled=enabled.disabled;
    if(!confirmed){enabled.checked=false;activation.value='pending-evaluation';}
    const profile=profiles.find(p=>p.id===editing);
    const mismatch=!!profile&&!modelChanged&&profile.selectedOptionId!==selected?.id;
    const duplicate=!editing&&profiles.some(p=>p.id===name.value.trim());
    const invalid=!confirmed||!writable||mismatch||duplicate||!name.value.trim()||
      !selected?.selectable||!payload.decision.selectableOptionIds.includes(selected.id);
    save.disabled=invalid;
    save.setAttribute('aria-disabled',String(invalid));
    el('assessment').textContent=candidate?t('예시 평가 선택 · 저장할 때 서버가 다시 확인합니다.','Example selected · The server verifies it on save.'):
      t('평가하지 않음','Not evaluated');
    el('note').textContent=!writable?t('읽기 전용','Read only'):duplicate?t('이미 있는 이름입니다.','Name already in use.'):
      mismatch?t('현재 조건에 맞는 모델을 선택하세요.','Select a model for the current conditions.'):
      pending?t('한 번 더 누르면 삭제됩니다.','Press again to delete.'):!confirmed?t('외부 전송 확인이 필요합니다.','Review external transfer.'):
      dirty?t('저장하지 않은 변경','Unsaved changes'):'';
    remove.hidden=!profile;
    remove.disabled=!writable;
    remove.textContent=pending?t('삭제 확인','Confirm deletion'):t('삭제','Delete');

    const reason=field('DisabledReason');
    if(reason.value==='evaluation-not-run'&&!reason.matches(':focus')){
      reason.dataset.automatic=reason.value;
      reason.value='';
    }
    reason.placeholder=t('평가 전','Not evaluated');
  }
  function clear(){
    dirty=false;editing='';request=undefined;modelChanged=false;
    for(const key of ['current','title','list','note','reasons','assessment'])el(key).replaceChildren();
    remove.hidden=true;
    delete field('DisabledReason').dataset.automatic;
    tech.open=false;
    tech.querySelectorAll('[id]').forEach(node=>{
      if(node.matches('strong,p,pre,tbody,.badge-row,.root-cause-list'))node.replaceChildren();
    });
  }
  function pick(id:string){
    if(host.dataset.state!=='ready'||!discard())return;
    dirty=false;request=id;
    setConditions(host.vlmSnapshot!().profiles.find(p=>p.id===id));
  }
  function ready(expected:boolean|object|'empty'){
    if(expected&&typeof expected==='object'&&'id' in expected)request='removed' in expected?'':String(expected.id);
    if(request!==undefined){
      editing=request;request=undefined;dirty=false;modelChanged=false;
      delete field('DisabledReason').dataset.automatic;
      host.editVlm!(editing);
      if(innerWidth<=900)el('title').scrollIntoView({block:'start'});
    }
    present();
  }
  function changed(){
    dirty=true;
    present();
  }
  function click(e:MouseEvent){
    const button=(e.target as Element).closest('button');
    if(!button||button.disabled)return;
    if(button.id==='vlm-new')pick('');
    else if(button.dataset.editVlm)pick(button.dataset.editVlm);
    else if(button===remove){
      area.querySelector<HTMLButtonElement>('[data-delete-vlm-profile="'+CSS.escape(editing)+'"]')?.click();
    }
    else if(button.id==='vlm-examples'){
      tech.open=true;field('EvaluationRows').scrollIntoView({block:'center'});
    }else if(button.hasAttribute('data-vlm-option-id')||button.hasAttribute('data-vlm-evaluation-candidate-id')){
      modelChanged=true;changed();
    }
  }
  function input(e:Event){
    const node=e.target as HTMLInputElement;
    if(!node.closest('#vlm-editor')||node.closest('.integration-fields'))return;
    if(node===field('DisabledReason'))delete node.dataset.automatic;
    changed();
  }
  const before=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=true;}};
  let lang=document.documentElement.lang;
  const observer=new MutationObserver(()=>{
    if(lang!==document.documentElement.lang){lang=document.documentElement.lang;present();}
  });
  observer.observe(document.documentElement,{attributeFilter:['lang']});
  area.addEventListener('click',click);
  area.addEventListener('change',input);
  area.addEventListener('input',input);
  window.addEventListener('beforeunload',before);
  labels();
  return {ready,clear,discard,afterDelete:()=>{dirty=false;present();},refresh:()=>{dirty=false;request=editing;},
    dispose(){delete host.beforeCondition;observer.disconnect();area.removeEventListener('click',click);area.removeEventListener('input',input);
      area.removeEventListener('change',input);window.removeEventListener('beforeunload',before);}};
}
