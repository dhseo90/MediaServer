// 파일 용도: 기존 룰 저장·미리보기 제어기에 목록, 영상 편집, 공유 설정 보기를 연결한다.
import { editGuard, label, translateManagement } from './management';
import { ruleCondition } from './rule-condition';
import { eventLabel } from './event-names';

type Item = Record<string,any>;
type Mode = 'va-rule'|'event-rule'|'profile';
type Editing = {mode:Mode;detailMode:string;item:Item};
type Catalog = {vaRules:Item[];rules:Item[];profiles:Item[]};
type Editor = {
  open:(mode:Mode,kind:string,id?:string)=>Promise<boolean>;
  load:()=>Promise<void>;stop:()=>Promise<void>;audit:()=>void;
  channel:(item:Item)=>Item|undefined;search:(item:Item)=>string;snapshot:(item:any)=>string;
  redraw:()=>void;shape:(line:boolean)=>void;build:(type:string,event:Item,classes:string[],scenario:Item)=>Item;
  capture:()=>Item;restore:(draft:Item,mode:string,original:Item)=>void;
};
const id=(item:Item)=>String(item.id??item.profileId??item.ruleId);
const get=<T extends HTMLElement=HTMLElement>(name:string)=>document.getElementById(name) as T;
const field=(name:string)=>get<HTMLSelectElement>('opsVaRule'+name+'Select');
function element(tag:string,cls='',ko='',en=''){
  const el=document.createElement(tag);
  el.className=cls;
  if(ko)word(el,ko,en);
  return el;
}
function word(el:HTMLElement,ko:string,en:string){
  el.dataset.managementKo=ko;
  el.dataset.managementEn=en;
  el.dataset.i18nSkip='';
  if(el instanceof HTMLInputElement)el.placeholder=label(ko,en);
  else el.textContent=label(ko,en);
}
function group(ko:string,en:string,...nodes:Element[]){
  const box=document.createElement('details');
  box.append(element('summary','',ko,en),...nodes);
  return box;
}
function draftTools(root:HTMLElement){
  const contents=root.querySelector('.rules-workspace-assist-grid')!;
  const choose=document.createElement('select');
  choose.setAttribute('aria-label','초안');
  const box=group('초안 가져오기','Import draft',choose,contents);
  const params=new URLSearchParams(location.search);
  const keys=['scenario','vlm','event','approval'];
  const names=[['시나리오 빌더','Scenario builder'],['VLM 제안','VLM suggestions'],['사건 초안','Event draft'],['승인 초안','Approval draft']];
  const sections=Array.from(contents.children) as HTMLElement[];
  sections.forEach((section,i)=>{
    const option=new Option('',keys[i]);
    word(option,names[i][0],names[i][1]);
    choose.add(option);
    if(i===1){
      const heading=section.querySelector('h3');
      if(heading)word(heading,'VLM 제안','VLM suggestions');
      section.append(group('기술 정보','Technical details',section.querySelector('#opsVlmRuleDraftBridgeStatus')!));
    }
    if(i<2)return;
    const prior=group('기술 정보','Technical details',...Array.from(section.children));
    const source=element('strong');
    source.textContent=params.get('draftEventId')||label('연결된 사건 없음','No linked event');
    section.append(source,prior);
  });
  const display=()=>sections.forEach((section,i)=>{
    section.hidden=keys[i]!==choose.value;
    if(section.hidden)delete section.dataset.openDraft;
    else section.dataset.openDraft=keys[i];
  });
  choose.onchange=display;
  if(params.has('approvalDraft')||params.has('draftEventId')||params.has('whatIfPreview')){
    box.open=true;
    choose.value=params.has('approvalDraft')?'approval':'event';
  }
  display();
  return box;
}

export function ruleWorkspace(){
  const root=document.querySelector<HTMLElement & {editor:Editor;board:unknown}>('.rules-workspace')!;
  if(!root?.editor)return;
  const native=root.editor;
  const find=(selector:string)=>root.querySelector<HTMLElement>(selector)!;
  const panel=get('opsRulesDetailPanel'), form=get('opsVaRuleForm');
  const bar=element('div','manage-bar'), count=element('span','manage-count');
  const tools=element('div','rule-tools'), split=element('div','manage-split');
  const list=element('div','rule-list'), prompt=element('p','manage-empty','목록에서 룰을 선택하세요.','Choose a rule from the list.');
  const search=get<HTMLInputElement>('opsRulesFilterInput');
  word(search,'이름, 카메라, 번호 검색','Search by name, camera or ID');
  const context=get('opsRulesChannelContext');
  const checks=group('저장 전 점검','Checks',find('.rules-metrics-grid'),find('.rules-workspace-readiness-grid'));
  const audit=group('변경 이력','History',find('.rules-workspace-audit-panel'));
  audit.ontoggle=()=>{if(audit.open)native.audit();};
  const drafts=draftTools(root);
  // 원본 수치와 기술 용어는 펼쳤을 때만 읽을 수 있게 둔다.
  const raw=drafts.querySelector('.scenario-builder-draft-details')!;
  raw.append(drafts.querySelector('#opsScenarioBuilderBaselineTitle')!,drafts.querySelector('#opsScenarioBuilderBaseline')!);
  word(raw.querySelector('summary')!,'기술 정보','Technical details');
  const prereq=checks.querySelector('.rules-prereq-grid')!;
  const ready=group('준비된 항목','Ready items',checks.querySelector('.rules-metrics-grid')!);
  ready.className='rule-ready';
  prereq.after(ready);
  const cards=Array.from(prereq.children);
  const sortChecks=()=>{
    for(const card of cards){
      const target=card.querySelector('[id$=State].info')?ready:prereq;
      if(card.parentElement!==target)target.append(card);
    }
  };
  tools.append(checks,drafts,audit);
  const opened=()=>tools.querySelector<HTMLDetailsElement>(':scope > details[open]');
  document.addEventListener('click',e=>{
    const node=opened();
    if(node&&!tools.contains(e.target as Node))node.open=false;
  },true);
  document.addEventListener('keydown',e=>{
    const node=opened();
    if(node&&e.key==='Escape'){
      e.preventDefault();
      node.open=false;
      node.querySelector('summary')?.focus();
    }
  });
  for(const [box,ko,en] of [[checks,'점검','Checks'],[drafts,'초안','Drafts'],[audit,'이력','History']] as const){
    const summary=box.querySelector('summary')!;
    summary.dataset.shortKo=ko;
    summary.dataset.shortEn=en;
  }
  for(const box of [checks,drafts,audit]){
    box.addEventListener('toggle',()=>{
      if(box.open)for(const other of [checks,drafts,audit])if(other!==box)other.open=false;
    });
  }
  const modes:Mode[]=['va-rule','event-rule','profile'];
  const names=[['룰','Rules'],['템플릿','Templates'],['프로파일','Profiles']];
  const create=[get('opsCreateVaRuleBtn'),get('opsCreateEventRuleBtn'),get('opsCreateProfileBtn')];
  const sections=[get('opsVaRulesSection'),get('opsEventRulesSection'),get('opsProfileRulesSection')];
  const bodies=[get('opsVaRuleRows'),get('opsEventRuleRows'),get('opsProfileRows')];
  bar.append(element('h2','','룰','Rules'),count);
  ['VaRule','EventRule','Profile'].forEach((key,i)=>{
    const tab=get('opsAdd'+key+'Btn');
    tab.className='rule-tab';
    word(tab,names[i][0],names[i][1]);
    bar.append(tab);
    word(create[i],names[i][0]+' 추가','Add '+['rule','template','profile'][i]);
    create[i].hidden=true;
    const table=sections[i].querySelector('table')!;
    table.className='manage-table';
    table.querySelectorAll('colgroup,thead').forEach(el=>el.remove());
    sections[i].replaceChildren(table);
  });
  tools.classList.add('push');
  bar.append(tools,get('opsRulesRefresh'),...create);
  const none=element('div','manage-empty','일치하는 항목이 없습니다.','No matches.');
  const filter=element('div','manage-tools');
  filter.append(search,context);
  list.append(filter,...sections,none);
  const impact=element('div','rule-impact');impact.id='rule-impact';
  const stage=find('.ops-va-stage-settings');
  const fields=element('div','manage-fields');
  const local=element('div','rule-condition');
  local.dataset.i18nSkip='';
  const error=element('small','rule-alert');error.setAttribute('role','alert');
  const refs=element('div','rule-references');
  const advanced=group('자세한 설정','Advanced settings');
  const review=group('저장 전 검토','Review before saving',get('opsRulesComposerHint'),get('opsRulesComposerSteps'),get('opsRulesReviewLoop'));
  const toolbar=panel.querySelector<HTMLElement>(':scope > .toolbar')!;
  toolbar.className='manage-tools rule-editor';
  toolbar.append(impact);
  fields.append(field('Channel').parentElement!,get('opsVaRuleNameInput').parentElement!,local,
    get('opsVaRuleEnabledInput').parentElement!,refs,advanced);
  for(const key of ['TemplateSeed','Profile']){
    const select=field(key);
    select.addEventListener('change',()=>optionNames());
    const row=element('div','rule-ref');
    const open=document.createElement('button'), add=document.createElement('button');
    for(const b of [open,add]){
      b.type='button';
      b.onclick=()=>void child(key==='Profile'?'profile':'event-rule',b===open?select.value:'');
    }
    word(open,'열기','Open');word(add,'추가','New');
    open.dataset.openReference=key;
    add.dataset.newReference=key;
    row.append(select.parentElement!,open,add);
    refs.append(row);
  }
  stage.remove();
  advanced.append(...Array.from(form.children));
  form.append(stage,fields);
  panel.classList.add('manage-detail');
  review.id='rule-review';
  advanced.id='rule-advanced';
  checks.id='rule-checks';
  drafts.id='rule-drafts';
  audit.id='rule-audit';
  word(stage.querySelector('summary')!,'좌표 직접 입력','Enter coordinates');
  panel.append(review);
  split.append(list,panel,prompt);
  root.classList.add('management');
  root.replaceChildren(bar,get('opsRulesStatus'),split);

  let writable=false, revoked=false, mode:Mode='va-rule';
  let catalog:Catalog={vaRules:[],rules:[],profiles:[]}, profiles:Item[]=[], issues:Item[]=[];
  let current:Editing|null=null, leaving=false;
  let parent:{draft:Item;record:Editing;key:string;baseline:string;dirty:boolean}|undefined;
  let creating=false, modeBefore:Mode='va-rule';
  let baseline='', childDirty=false;
  const guard=editGuard(()=>{
    revoked=true;
    void native.stop().catch(()=>{});
    root.replaceChildren(element('p','manage-empty','접근 권한을 확인하세요.','Check your access.'));
  });
  const condition=ruleCondition(local,native.shape,native.build);
  get('rule-direction').addEventListener('change',native.redraw);
  get('rule-condition').addEventListener('change',native.redraw);
  let initialFields='';
  // 재생 상태와 좌표 보조 슬라이더는 저장하지 않는다. 좌표는 원본 입력값으로 비교한다.
  const editorValues=()=>JSON.stringify(Array.from(panel.querySelectorAll<HTMLInputElement>(
    'form:not([hidden]) :is(input:not([type=range]),select,textarea)'
  ),control=>control.type==='checkbox'||control.type==='radio'?control.checked:control.value));
  const dirty=()=>{
    if(!current||current.detailMode==='view')return;
    const changed=editorValues()!==initialFields;
    if(parent)childDirty=changed;
    guard.changed(changed||!!parent?.dirty);
    error.remove();
  };
  for(const event of ['input','change','rule-point'])panel.addEventListener(event,()=>queueMicrotask(dirty));
  stage.addEventListener('click',e=>{
    if((e.target as Element).closest('button[id^=opsVaRuleGeometry]'))dirty();
  });
  let points='';
  const coordinates=get('opsVaRuleGeometryPointsInput');
  new MutationObserver(()=>{
    if(points!==coordinates.dataset.points)dirty();
    points=coordinates.dataset.points||'';
  }).observe(coordinates,{attributes:true,attributeFilter:['data-points']});
  function readCondition(item:Item){
    const template=catalog.rules.find(t=>id(t)===field('TemplateSeed').value);
    const profile=profiles.find(t=>id(t)===field('Profile').value);
    condition.load(item,template??{},profile??{},current?.detailMode==='view');
    native.redraw();
    points=coordinates.dataset.points||'';
  }
  field('TemplateSeed').addEventListener('change',()=>readCondition(
    catalog.rules.find(t=>id(t)===field('TemplateSeed').value)??current!.item));
  function title(item:Item,i:number){
    if(item.name)return String(item.name);
    const kind=item.scenario?.type||item.event?.type;
    const event=eventLabel(kind==='enter'?'entry':kind,document.documentElement.lang==='en');
    const text=i===2?(item.detector||label('기본 분석','Default detector')):i===1?event:label('룰','Rule');
    return text+' · '+id(item);
  }
  function optionNames(){
    [field('TemplateSeed'),field('Profile')].forEach((select,i)=>{
      const items=i?profiles:catalog.rules;
      for(const option of select.options){
        const record=items.find(v=>id(v)===option.value);
        if(record)option.text=title(record,i+1);
      }
      const open=select.closest('.rule-ref')!.querySelector('button')!;
      open.disabled=!select.value;
    });
  }
  function shared(){
    impact.hidden=true;
    if(!current||mode==='va-rule')return;
    const key=id(current.item);
    const items=catalog.vaRules.filter(row=>String(mode==='profile'?row.analysis?.profileId:row.templateStart?.ruleId)===key);
    if(!items.length)return;
    impact.textContent=label('함께 쓰는 룰 ','Used by ')+items.map(row=>
      title(row,0)+' ('+(native.channel(row)?.displayName||id(row))+')').join(', ');
    impact.hidden=false;
  }
  function select(){
    for(const row of list.querySelectorAll<HTMLElement>('tr[data-record]'))
      row.setAttribute('aria-selected',String(!!current && row.dataset.record===id(current.item) && current.mode===mode));
  }
  function filterRows(){
    let visible=0;
    const value=search.value.trim().toLowerCase();
    const rows=bodies[modes.indexOf(mode)].querySelectorAll<HTMLElement>('tr[data-record]');
    for(const row of rows){
      row.hidden=!row.dataset.search!.includes(value);
      if(!row.hidden)visible++;
    }
    none.hidden=!!visible||!rows.length;
    count.textContent=String(visible);
  }
  search.oninput=filterRows;
  function rows(){
    bodies.forEach((body,i)=>{
      const items=[catalog.vaRules,catalog.rules,profiles][i];
      const byId=new Map(items.map(item=>[id(item),item]));
      for(const row of body.querySelectorAll<HTMLTableRowElement>('tr')){
        const action=row.querySelector<HTMLButtonElement>('[data-ops-rule-action^=view-]');
        if(!action)continue;
        const key=action.dataset.opsRuleId!, item=byId.get(key)!;
        const camera=i===0?native.channel(item)?.displayName:'';
        const warning=issues.some(issue=>issue.target===['va-rule','event-template','profile'][i]+':'+key);
        const more=group('정보','Info');
        more.className='rule-more';
        for(const cell of Array.from(row.cells)){
          const part=element('div');
          const caption=element('small');caption.textContent=cell.dataset.label||'';
          part.append(caption,...Array.from(cell.childNodes));
          more.append(part);
        }
        const cell=document.createElement('td');
        const pick=action;
        pick.type='button';
        pick.className='rule-pick';
        pick.dataset.i18nSkip='';
        // 보던 주소와 목록 조작이 같은 항목을 열도록 기존 동작 식별자를 이름에 둔다.
        const status=element('small');
        const paint=()=>{
          pick.textContent=title(item,i);
          status.textContent=[camera,warning?label('확인 필요','Check settings'):'',
            item.enabled===false?label('꺼짐','Off'):'',item.builtIn?label('기본','Built-in'):''].filter(Boolean).join(' · ');
        };
        paint();
        pick.append(status);
        action.remove();
        row.dataset.record=key;
        row.dataset.search=[pick.textContent,native.search(item),camera,key].join(' ').toLowerCase();
        if(warning)status.className='rule-alert';
        cell.append(pick,more.querySelector('.table-identity-pill')!,more);
        row.replaceChildren(cell);
        row.onclick=e=>{if(!(e.target as Element).closest('button,details,a'))pick.click();};
        for(const button of more.querySelectorAll<HTMLButtonElement>('[data-ops-rule-action^=delete-]')){
          button.disabled=!writable;
          button.addEventListener('click',e=>{if(guard.dirty()&&!guard.discard())e.stopPropagation();});
        }
      }
    });
    filterRows();select();
  }
  function visible(next:Mode){
    mode=next;
    create.forEach((button,i)=>button.hidden=!writable||modes[i]!==mode);
    filterRows();
  }
  function show(next:Editing|null){
    if(next){checks.open=false;audit.open=false;drafts.open=false;}
    current=next;
    guard.changed(!!parent?.dirty);
    error.remove();
    prompt.hidden=!!next;
    split.toggleAttribute('data-detail',!!next);
    points=coordinates.dataset.points||'';
    select();shared();
    if(!next)return;
    baseline=native.snapshot(catalog);
    get('opsRulesComposerEdit').hidden=true;
    if(mode==='va-rule')get('opsRulesComposerTitle').textContent=next.detailMode==='new'?
      label('새 룰','New rule'):title(next.item,0);
    if(mode==='va-rule'){
      readCondition(next.item);
      optionNames();
      refs.querySelectorAll<HTMLElement>('[data-new-reference]').forEach(button=>button.hidden=!writable||next.detailMode==='view');
    }
    initialFields=editorValues();
    panel.scrollTop=0;
    if(matchMedia('(max-width:900px)').matches)window.scrollTo(0,0);
  }
  async function child(kind:Mode,key:string){
    if(!current || parent)return;
    const draft=native.capture();
    if(current.detailMode!=='view')try{condition.apply(draft);}catch{return;}
    childDirty=false;
    parent={draft,record:current,key:kind==='profile'?'Profile':'TemplateSeed',baseline,dirty:guard.dirty()};
    leaving=true;
    if(!await native.open(kind,key?'view':'new',key))parent=undefined;
    leaving=false;
    guard.changed(!!parent?.dirty);
  }
  async function back(saved?:string){
    if(!parent || revoked)return;
    const previous=parent;
    parent=undefined;
    const {draft,record}=previous;
    leaving=true;
    await native.open('va-rule',record.detailMode,id(record.item));
    leaving=false;
    native.restore(draft,record.detailMode,record.item);
    readCondition(draft);
    if(saved && record.detailMode!=='view'){
      const select=field(previous.key);
      if(select.value!==saved){
        select.value=saved;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
    baseline=previous.baseline;
    if(saved){
      // 공유 항목을 저장한 뒤에도 부모 룰의 변경 전 값은 그대로 대조한다.
      const before=JSON.parse(baseline) as Catalog;
      const name=previous.key==='Profile'?'profiles':'rules';
      const savedRecord=catalog[name].find(item=>id(item)===saved);
      if(savedRecord){
        const records=before[name].filter(item=>id(item)!==saved);
        records.splice(catalog[name].indexOf(savedRecord),0,savedRecord);
        before[name]=records;
      }
      baseline=native.snapshot(before);
    }
    guard.changed(previous.dirty||!!saved&&record.detailMode!=='view');
    optionNames();
  }
  root.board={
    mode:visible, show, back, dirty, writable:()=>writable&&!revoked,
    done:(key:string)=>{
      if(parent)void back(key);
      else if(creating){
        creating=false;
        void native.open('va-rule','new').then(()=>{
          const control=field(modeBefore==='profile'?'Profile':'TemplateSeed');
          control.value=key;
          control.dispatchEvent(new Event('change',{bubbles:true}));
        });
      }
    },
    leave:(kind:string)=>{
      if(revoked||(!writable && !['view','closed'].includes(kind)))return false;
      if(leaving)return true;
      if(parent && kind==='edit' && current?.detailMode==='view')return true;
      if(parent && kind==='closed' && !childDirty)return true;
      if(!guard.discard())return false;
      creating=false;
      if(kind!=='closed')parent=undefined;
      return true;
    },
    busy:()=>revoked||guard.dirty()||!!parent,
    apply:condition.apply,
    list:(next:Catalog,all:Item[],warnings:Item[],owner:unknown)=>{
      catalog=next;profiles=all;issues=warnings;
      sortChecks();
      rows();
      if(current && !owner && !guard.dirty())void native.open(mode,current.detailMode,id(current.item));
    },
    checkDelete:(latest:Catalog)=>{
      if(!writable || revoked || native.snapshot(latest)!==native.snapshot(catalog))
        throw new Error(label('목록이 변경됐습니다. 다시 열어 확인하세요.','Settings changed. Reload and review them.'));
    },
    checkDependencies:(latest:Catalog)=>{
      if(!writable||revoked||native.snapshot(latest)!==baseline)
        throw new Error(label('목록이 변경됐습니다. 다시 열어 확인하세요.','Settings changed. Reload and review them.'));
    },
    missing:(missing:string[])=>{
      checks.open=true;
      if(!missing.includes('채널') && writable){
        modeBefore=missing.includes('분석 프로파일')?'profile':'event-rule';
        void native.open(modeBefore,'new').then(ok=>{creating=!!ok;});
      }
    },
    error:(message:string)=>{
      if(local.querySelector('[aria-invalid="true"]'))return true;
      if(/목록이 변경|저장된 설정|저장이 반영|채널 연결|응답/.test(message))return false;
      const ids=mode==='profile'?[/FPS/i.test(message)?'opsProfileFpsInput':'opsProfileForm']:
        mode==='event-rule'?['opsEventRuleForm']:[/템플릿/.test(message)?'opsVaRuleTemplateSeedSelect':
          /프로파일/.test(message)?'opsVaRuleProfileSelect':/좌표/.test(message)?'opsRuleCoordinates':'opsVaRuleChannelSelect'];
      error.textContent=message;
      get(ids[0]).after(error);
      error.scrollIntoView({block:'nearest'});
      return true;
    }
  };
  const classes=get<HTMLInputElement>('opsScenarioBuilderClasses');
  // 쉼표와 직접 입력한 다른 대상은 보존한다. 입력 중에는 커서 위치를 바꾸지 않는다.
  const showClasses=()=>{
    classes.placeholder=label('사람, 차량','person, vehicle');
    classes.value=classes.value.split(',').map(item=>{
      const key=item.trim();
      if(key==='person'||key==='사람')return item.replace(key,label('사람','person'));
      if(key==='vehicle'||key==='차량')return item.replace(key,label('차량','vehicle'));
      return item;
    }).join(',');
  };
  classes.addEventListener('blur',showClasses);
  translateManagement(root,()=>{
    showClasses();
    condition.translate();optionNames();shared();
    word(get('opsVaRuleOverlay'), '감지 상자','Detections');
  });
  async function start(){
    const response=await fetch('/auth/whoami',{cache:'no-store'});
    if(!response.ok)return guard.revoke();
    const who=await response.json();
    if(!guard.accept(who))return;
    writable=who.role==='admin'||who.scopes?.some((v:string)=>['*','rule:*','rule:write'].includes(v));
    for(const el of root.querySelectorAll<HTMLButtonElement>('[id^=opsRulesPrereq][id$=Action],#opsScenarioBuilderApply'))
      el.hidden=!writable;
    visible(mode);
    await native.load();
  }
  void start().catch(()=>{if(!revoked)guard.revoke();});
}
