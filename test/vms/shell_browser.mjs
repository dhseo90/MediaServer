// 파일 용도: 같은 소유 브라우저에서 역할별 탐색·직접 접근·반응형 표시와 키보드 포커스를 측정한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyRecordingUiStaticContract} from '../../scripts/internal/verify_v410_recording_ui_contract.mjs';

import {consoleAppearance} from './ui_observation.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('shell_cases.json', import.meta.url)));
const nav = 'nav.image-nav-tabs';
const toggle = 'button.vms-nav-toggle';
const opsLinks = ['/ops/home','/ops/live','/ops/recordings','/ops/search','/ops/dashboard','/ops/sources','/ops/rules'];
const clientLinks = ['/client/live','/client/dashboard'];

async function menu(page, expectedLinks, current) {
  const links = await page.locator(nav + ' a[href]').evaluateAll(nodes => nodes.map(a => ({
    path:a.getAttribute('href'), current:a.getAttribute('aria-current'), label:a.textContent.trim(),
  })));
  assert.deepEqual(links.map(link => link.path), expectedLinks, 'role navigation differs');
  assert.deepEqual(links.filter(link => link.current === 'page').map(link => link.path), current ? [current] : []);
  assert(links.every(link => link.label.length > 0));
  return links;
}

async function follow(page, selector, base, route) {
  const anchor = page.locator(selector);
  assert.equal(await anchor.getAttribute('href'), route);
  await Promise.all([page.waitForURL(base + route), anchor.press('Enter')]);
  await page.locator('header.app-chrome[data-vms-shell]').waitFor();
  return new URL(page.url()).pathname;
}

// 현재 문서가 받은 상태 DTO와 그 문서의 선택기·안내 문구를 대조한다. 검색·재생을 제출하지 않는다.
async function enterWorkspace(page, link, base, workspace) {
  const route = '/ops/' + workspace;
  const [response, visited] = await Promise.all([
    page.waitForResponse(r => r.url() === base + '/ops/api/recordings/status' &&
      r.request().method() === 'GET' && new URL(r.frame().url()).pathname === route),
    follow(page, link, base, route),
  ]);
  assert.equal(response.status(), 200, route + ' camera status');
  const dto = await response.json();
  assert(Array.isArray(dto.channels) && dto.channels.every(camera => typeof camera.channelId === 'string' && camera.channelId));
  const options = dto.channels.map(camera => ({value:camera.channelId, label:camera.displayName || camera.channelId}));
  const recordings = workspace === 'recordings';
  const form = recordings ? '#opsRecordingFilterForm' : '#opsSearchForm';
  const select = recordings ? '#opsRecordingChannelFilter' : '#opsSearchChannels';
  const status = recordings ? '#opsRecordingStatusText' : '#opsSearchStatus';
  const panel = page.locator('[data-ops-panel="' + workspace + '"]');
  await panel.locator(form).waitFor();
  assert.equal(await page.locator(recordings ? '#opsSearchForm, #opsVisualForm' : '#opsRecordingFilterForm').count(), 0);
  await page.waitForFunction(({select, options, recordings, status}) => {
    const list = document.querySelector(select);
    if (!list || list.options.length !== options.length ||
      !options.every((camera, i) => list.options[i].value === camera.value && list.options[i].text === camera.label)) return false;
    const text = document.querySelector(status)?.textContent.trim();
    if (recordings) return options.length ? options.every(camera => text?.includes(camera.label + ':')) : text === '조회 가능한 채널이 없습니다.';
    return text === '조건을 선택하고 검색하세요.' && document.querySelector(status)?.dataset.state === 'idle' && Boolean(document.querySelector('#opsSearchStart')?.value) &&
      (!options.length || list.selectedOptions[0]?.value === options[0].value);
  }, {select, options, recordings, status});
  const actual = await page.locator(select).evaluate(list => [...list.options].map(o => ({value:o.value, label:o.text})));
  const readback = {route:visited, form, http:response.status(), channels:options, rendered:actual, prompt:await page.locator(status).innerText()};
  if (recordings) {
    assert.equal(typeof dto.enabled, 'boolean');
    const expectedBadge = dto.enabled ? '녹화 활성' : '녹화 비활성';
    const badge = panel.locator('#opsRecordingStatusBadges').getByText(expectedBadge, {exact:true});
    await badge.waitFor();
    readback.enabled = dto.enabled;
    readback.badge = await badge.innerText();
  }
  return readback;
}

async function navigate(page, base, route) {
  const response = await page.goto(base + route);
  assert.equal(response?.status(), 200, route);
  assert.equal(page.url(), base + route);
  await page.locator('header.app-chrome[data-vms-shell]').waitFor();
  return response;
}

async function openCompactMenu(page) {
  const button = page.locator(toggle);
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator(nav).isVisible(), false);
  await button.press('Enter');
  await page.waitForFunction(() => {
    const navigation = document.querySelector('nav.image-nav-tabs');
    return navigation?.querySelector('[aria-current="page"]') === document.activeElement &&
      document.querySelector('button.vms-nav-toggle')?.getAttribute('aria-expanded') === 'true';
  });
  return page.evaluate(() => document.activeElement.getAttribute('href'));
}

async function measureShell(page, width, language, theme, viewer) {
  await page.setViewportSize({width, height:900});
  const compact = width <= 860;
  const header = page.locator('header.app-chrome[data-vms-shell="' + (compact ? 'compact' : 'wide') + '"]');
  await header.waitFor();
  await consoleAppearance(page,language,theme);

  let focused = null, restored = null;
  if (compact) {
    assert.equal(await page.locator(toggle).getAttribute('aria-controls'), await page.locator(nav).getAttribute('id'));
    focused = await openCompactMenu(page);
  } else assert.equal(await page.locator(toggle).isVisible(), false);
  const names = viewer
    ? [language === 'en' ? 'Live' : '라이브', language === 'en' ? 'Dashboard' : '대시보드']
    : [language === 'en' ? 'Recordings' : '녹화·재생', language === 'en' ? 'Search' : '검색'];
  for (const name of names) await header.getByRole('link', {name, exact:true}).waitFor();
  const measurement = await header.evaluate(el => {
    const box = node => {
      const r = node.getBoundingClientRect();
      return {x:r.left, y:r.top, width:r.width, height:r.height, right:r.right};
    };
    const navLinks = [...el.querySelectorAll('nav a[href]')];
    const controls = [...el.querySelectorAll('.app-brand, .account-controls button, .account-controls select, .account-menu form button')];
    return {width:window.innerWidth, theme:document.documentElement.dataset.theme, language:document.documentElement.lang,
      background:getComputedStyle(el).backgroundColor, header:box(el), links:navLinks.map(box), controls:controls.map(box)};
  });
  if (viewer) {
    assert(measurement.links.every(rect => rect.width >= 120 && rect.height >= 44), 'client navigation target size');
    const sticky = await header.evaluate(el => {
      const original = window.scrollY;
      window.scrollTo(0, 220);
      const top = el.getBoundingClientRect().top;
      const position = getComputedStyle(el).position;
      window.scrollTo(0, original);
      return {top, position};
    });
    assert(sticky.position === 'sticky' && Math.abs(sticky.top) <= 1, 'client header must remain at the top');
    measurement.sticky = sticky;
  }
  assert.equal(measurement.width, width);
  assert.equal(measurement.language, language);
  assert.equal(measurement.theme, theme);
  for (const box of [measurement.header, ...measurement.links, ...measurement.controls]) {
    assert(box.width > 0 && box.height > 0 && box.x >= -1 && box.right <= width + 1, 'shell control exceeds viewport ' + width);
  }
  if (compact) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement === document.querySelector('button.vms-nav-toggle') &&
      document.activeElement.getAttribute('aria-expanded') === 'false');
    assert.equal(await page.locator(nav).isVisible(), false);
    restored = await page.evaluate(() => document.activeElement.className);
  }
  let selected = null;
  // 대비되는 두 환경에서는 같은 현재 링크를 Enter로 실행해 새 문서의 응답과 유지된 사용자 설정까지 확인한다.
  if (width === 390 || width === 1600) {
    if (compact) await openCompactMenu(page);
    const current = page.locator(nav + ' a[aria-current="page"]');
    const destination = new URL(await current.getAttribute('href'), page.url()).href;
    const [document] = await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), current.press('Enter')]);
    assert.equal(document?.url(), destination);
    assert.equal(document.status(), 200);
    await header.waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    selected = {route:new URL(document.url()).pathname, status:document.status()};
  }
  return {...measurement, names, focused, restored, selected};
}

async function direct(session, base, route, status) {
  const response = await session.request.get(base + route, {maxRedirects:0});
  assert.equal(response.url(), base + route);
  assert.equal(response.status(), status, route);
  const location = response.headers().location ?? null;
  assert.equal(location, status === 302 ? '/login' : null);
  return {route,status:response.status(),location};
}

// 녹화 작업공간으로 이동하기 전에 운영 홈 자체의 요약·상태와 폭을 보존한다.
export async function measureOperatorHome(page, expected=[...opsLinks,'/client/live']) {
  const viewport = page.viewportSize();
  const links = await menu(page,expected,'/ops/home');
  const home = page.locator('.ops-workspace-home[data-testid="ops-home-page"]');
  // 홈의 두 영역과 두 이동 동작을 측정하고 운영 구성으로 이동해 원래 수치도 대조한다.
  const grid = home.locator('.ops-home');
  await grid.waitFor();
  await page.waitForFunction(()=>/^\d+$/.test(document.getElementById('homeChannelCount')?.textContent.trim()||''));
  const count=await page.locator('#homeChannelCount').innerText();
  await page.locator('.home-more summary').click();
  await page.locator('.home-more a[href="/ops/dashboard#configuration"]').click();
  await page.waitForFunction(() => ['homeChannelCount','homeActiveSessions'].every(id =>
    /^\d+$/.test(document.getElementById(id)?.textContent.trim() || '')));
  assert.equal(await page.locator('#homeChannelCount').innerText(),count);
  assert(await page.locator('#homeActiveSessions').isVisible());
  const runtime=await page.locator('#homeRuntimeText').innerText();
  assert(runtime.trim());
  await page.locator('nav a[href="/ops/home"]').click();
  await grid.waitFor();
  const sizes = [];
  try {
    for (const width of [320,390,760,1180]) {
      await page.setViewportSize({width,height:900});
      await page.locator('header.app-chrome[data-vms-shell="'+(width<=860?'compact':'wide')+'"]').waitFor();
      const state = await grid.evaluate(async (node,runtime) => {
        await document.fonts.ready;
        const root = document.documentElement;
        const bounds = node.getBoundingClientRect();
        return {viewport:root.clientWidth,documentWidth:root.scrollWidth,left:bounds.left,right:bounds.right,
          gridWidth:node.clientWidth,contentWidth:node.scrollWidth,
          config:document.getElementById('homeChannelCount').innerText.trim(),
          runtime,
          actions:[...node.querySelectorAll('.home-heading a')].map(a => ({
            route:a.pathname,visible:a.checkVisibility({visibilityProperty:true}) && a.getBoundingClientRect().width>0
          }))};
      },runtime);
      assert.deepEqual(state.actions,['/ops/events','/ops/dashboard'].map(route => ({route,visible:true})));
      assert(state.config && state.runtime && state.gridWidth>0 && state.left>=0 &&
        state.right<=state.viewport && state.documentWidth<=state.viewport && state.contentWidth<=state.gridWidth,
        'operator home layout '+width+' '+JSON.stringify(state));
      sizes.push({width,...state});
    }
  } finally {
    await page.setViewportSize(viewport);
    await page.locator('header.app-chrome[data-vms-shell="wide"]').waitFor();
  }
  return {links,sizes};
}

// 같은 문서의 실제 페인트·스크롤 영역·교차 크기를 측정한다. 비디오 재생 중의 값은 Live가 별도로 소유한다.
export async function measureWorkspace(page) {
  return page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const root=document.documentElement;
    const rows=[],indices=new Map();
    const style=getComputedStyle(document.body);
    // CSS 변수와 계산된 색을 같은 sRGB 바이트로 읽는다. 화면 텍스트나 임의의 CSS 값은 복제하지 않는다.
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const pixel=value=>{
      if(!CSS.supports('color',value))throw Error('unresolved workspace color');
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle=value;
      ctx.fillRect(0,0,1,1);
      return Array.from(ctx.getImageData(0,0,1,1).data);
    };
    function palette(scope,client){
      const keys=['text','bg','primary-weak-text','primary-weak-bg',
        'warning','warning-bg','danger','danger-bg','info','info-bg'];
      if(client)keys.push('--accent-soft','--warn','--warn-soft','--bad','--bad-soft');
      return Object.fromEntries(keys.map(key=>[key,
        pixel(scope.getPropertyValue(key.startsWith('--')?key:'--color-'+key).trim())]));
    }
    const client=document.body.classList.contains('client-shell');
    const tokens=palette(style,client);
    function paint(node,css){
      const layers=[];
      for(let el=node;el;el=el.parentElement){
        const rgba=pixel(getComputedStyle(el).backgroundColor);
        if(el===node || rgba[3])layers.push(rgba);
        if(rgba[3]===255)break;
      }
      const badge=node.matches('.chip')?'chip':node.matches('.badge')?'badge':null;
      return {ink:pixel(css.color),layers,badge,...(badge && {local:palette(css,client)})};
    }
    function statusKind(node){
      if(node.matches('.chip.warn,.badge.warn'))return 'warning';
      if(node.matches('.chip.bad,.badge.bad'))return 'danger';
      if(node.matches('.chip.info,.badge.info'))return 'info';
      if(node.matches('.chip,.badge'))return 'primary-weak-text';
      const state=node.getAttribute('data-state');
      if(['idle','loading','ready','success','denied','error','failed','empty','pending'].includes(state))return state;
      if(['homeRuntimeText','dashHealthText','eventFilesState','eventMessage'].includes(node.id))return node.id;
      return 'message';
    }
    for(const node of document.querySelectorAll('nav,table,form,video,button,select,input,[role=status],.chip,.badge,h1,h2,h3,label,th,td,nav a')){
      const rect=node.getBoundingClientRect(),css=getComputedStyle(node);
      if(!rect.width || !rect.height || css.visibility==='hidden' || !node.checkVisibility())continue;
      let parent=node;
      while(parent && getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
      let container=node.parentElement;
      while(container && container!==root && !['scroll','auto'].includes(getComputedStyle(container).overflowX))
        container=container.parentElement;
      const background=parent?getComputedStyle(parent).backgroundColor:'transparent';
      const kind=node.matches('.chip,.badge,[role=status]')?'status':node.localName;
      const box=[rect.left,rect.top,rect.right,rect.bottom].map(x=>Math.round(x*100)/100);
      const parents=[];
      for(let el=node.parentElement;el;el=el.parentElement)if(indices.has(el))parents.push(indices.get(el));
      indices.set(node,rows.length);
      rows.push({kind,box,parents,color:css.color,background,font:css.fontSize,scroll:!!container && container!==root,
        overflow:css.overflowX,textOverflow:css.textOverflow,
        width:node.clientWidth,content:node.scrollWidth,disabled:node.matches(':disabled'),
        ...(kind==='status' && {paint:paint(node,css),weight:css.fontWeight,hasText:!!node.innerText.trim()}),
        state:kind==='status'?statusKind(node):node.matches('[aria-current=page]')?'current':
          node.matches('[aria-pressed=true]')?'selected':'ordinary'});
    }
    const collisions=[];
    const frames=rows.map((row,index)=>({row,index})).filter(v=>['table','nav','video','form'].includes(v.row.kind));
    for(const {row:a,index:i} of frames)for(const {row:b,index:j} of frames){
      if(i>=j || b.parents.includes(i))continue;
      const x=Math.min(a.box[2],b.box[2])-Math.max(a.box[0],b.box[0]);
      const y=Math.min(a.box[3],b.box[3])-Math.max(a.box[1],b.box[1]);
      if(x>1 && y>1)collisions.push({i,j,x,y});
    }
    return {route:location.pathname,width:innerWidth,height:innerHeight,theme:root.dataset.theme,
      viewport:root.clientWidth,documentWidth:root.scrollWidth,tokens,rows,collisions};
  });
}

// 합성 전 배지 색과 의미별 토큰을 대조하고, 반투명 배경은 조상부터 합성해 기존 시각 기준을 적용한다.
function checkStatus(row,route,theme,assessContrast){
  const rgba=v=>Array.isArray(v) && v.length===4 && v.every(n=>Number.isInteger(n) && n>=0 && n<=255);
  const {ink,layers}=row.paint;
  assert(rgba(ink) && layers.length && layers.every(rgba) && layers.at(-1)[3]===255);
  // 역할별 원본은 계속 수집하고 UI-019의 최종 판독에서만 토큰과 대비를 판정한다.
  if(!assessContrast)return;
  const name=row.state;
  if(['warning','danger','info','primary-weak-text'].includes(name)){
    const {local,badge}=row.paint;
    assert(badge==='chip' || badge==='badge');
    let foreground=name,background=name==='primary-weak-text'?'primary-weak-bg':name+'-bg';
    // ClientShellCss는 chip에 별칭을 적용한다. 야간 텍스트의 우선순위도 일반 badge와 다르다.
    if(route.startsWith('/client/') && badge==='chip'){
      if(name==='primary-weak-text')background='--accent-soft';
      if(name==='info' && theme==='dark')foreground='primary-weak-text';
      if(name==='warning' || name==='danger'){
        const alias=name==='warning'?'--warn':'--bad';
        background=alias+'-soft';
        if(theme!=='dark')foreground=alias;
      }
    }
    assert.deepEqual(ink,local[foreground],'status token differs');
    assert.deepEqual(layers[0],local[background],'background token differs');
  }else assert(['idle','loading','ready','success','denied','error','failed','empty','pending',
    'homeRuntimeText','dashHealthText','eventFilesState','eventMessage','message'].includes(name));
  assert(typeof row.hasText==='boolean');
  if(!row.hasText)return;
  const over=(bg,fg)=>bg.map((v,i)=>v+(fg[i]-v)*fg[3]/255);
  const background=layers.reduceRight(over,[0,0,0]);
  const light=rgb=>rgb.reduce((sum,v,i)=>{
    const c=v/255;
    return sum+[0.2126,0.7152,0.0722][i]*(c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  },0);
  const a=light(background),b=light(over(background,ink));
  const ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  const font=Number.parseFloat(row.font);
  assert(font>0 && ratio>1,'invisible status text');
  const large=font>=24 || (font>=18.66 && Number.parseInt(row.weight,10)>=700);
  assert(ratio+1e-6>=(large?3:4.5),'status contrast below visual criterion');
}

export function checkWorkspace(sample,route,width,theme,assessContrast=true){
  assert.equal(sample.route,route);
  assert.equal(sample.width,width);
  assert.equal(sample.theme,theme);
  assert(sample.height>0 && sample.viewport>0 && sample.documentWidth<=sample.viewport+1);
  assert(sample.rows.length && sample.rows.some(r=>r.kind==='button'));
  for(const key of ['text','bg','primary-weak-text','primary-weak-bg','warning','warning-bg','danger','danger-bg','info','info-bg']){
    const color=sample.tokens[key];
    assert(color?.length===4 && color.every(v=>Number.isInteger(v) && v>=0 && v<=255),'missing color token');
  }
  assert.notDeepEqual(sample.tokens.text,sample.tokens.bg);
  const frames=[];
  for(const [i,row] of sample.rows.entries()){
    assert(row.color && row.background && row.font && row.box.length===4 && row.box.every(Number.isFinite));
    if(row.kind==='status')checkStatus(row,route,theme,assessContrast);
    assert(row.box[2]>row.box[0] && row.box[3]>row.box[1]);
    assert(row.parents.every(j=>Number.isInteger(j) && j>=0 && j<i));
    if(['table','nav','video','form'].includes(row.kind))frames.push(i);
    if(row.kind==='video' || (width<=390 && !row.scroll)){
      assert(row.box[0]>=-1 && row.box[2]<=width+1,'workspace viewport overflow');
    }
    if(width<=390 && ['button','label','a','h1','h2','h3','status'].includes(row.kind) && row.width>0)
      assert(row.content<=row.width+1 || row.textOverflow==='ellipsis' || ['auto','scroll'].includes(row.overflow),
        'unexpected text overflow '+JSON.stringify({route,width,kind:row.kind,box:row.box,overflow:row.overflow,content:row.content}));
  }
  const collisions=[];
  for(const i of frames)for(const j of frames){
    const a=sample.rows[i],b=sample.rows[j];
    if(i>=j || b.parents.includes(i))continue;
    const x=Math.min(a.box[2],b.box[2])-Math.max(a.box[0],b.box[0]);
    const y=Math.min(a.box[3],b.box[3])-Math.max(a.box[1],b.box[1]);
    if(x>1 && y>1)collisions.push({i,j,x,y});
  }
  assert.deepEqual(sample.collisions,collisions);
  if(width>=1180){
    assert(sample.rows.some(r=>r.kind==='nav'));
    assert.equal(collisions.length,0,'workspace overlap');
  }
}

export function validateShellCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases, 'registered shell cases differ from their independent fixture');
}

// 메뉴, 다른 역할의 직접 접근 및 운영 전용 진단을 같은 브라우저 실행에서 대조한다.
export function verifyShellAccess(rows){
  assert.deepEqual(rows.map(r=>[r.id,r.role,r.route]),cases.map(r=>[r.id,r.role,r.route]),'wrong shell roles');
  const [admin,operator,viewer]=rows;
  for(const row of rows){
    const {links,access}=row.normal;
    const expected=row===viewer?clientLinks:[...opsLinks,...(row===admin?['/ops/users']:[]),'/client/live'];
    assert.deepEqual(links.map(item=>item.path),expected,'unexpected shell navigation');
    assert.deepEqual(links.filter(l=>l.current==='page').map(l=>l.path),[row.route],'wrong current shell route');
    assert(links.every(l=>l.label.trim()) && row.result==='PASS','missing shell labels');
    assert.deepEqual(row.boundary.map(b=>b.width),[320,390,760,1180,1600],'missing shell layout');
    const url=row===admin?'/ops/users':'/ops';
    assert.deepEqual(access.direct,{route:url,status:row===viewer?403:200,location:null},'wrong shell access');
    assert.deepEqual(access.embedded,[0,0],'Lab embedded in shell');
    // 성공 응답이 거부 행과 함께 남는 경우도 검사한다. 순서는 direct 호출과 같다.
    const anonymous=route=>({route,status:302,role:'anonymous',location:'/login'});
    const denied=(role,route)=>({route,status:403,role,location:null});
    const refusals=[anonymous(row.route)];
    if(row===operator)refusals.push(anonymous('/ops/search'),denied('operator','/ops/users'),
      denied('integrator','/ops/recordings'),denied('integrator','/ops/search'));
    if(row===viewer)refusals.push(...['/ops/recordings','/ops/search','/ops/events'].map(route=>denied('viewer',route)));
    assert.deepEqual(row.error,refusals,'missing or conflicting shell route refusal');
  }
  assert.deepEqual(viewer.normal.visits,['/client/dashboard']);
  assert.deepEqual(admin.normal.visits,['/client/live','/ops/home']);
  assert.deepEqual(operator.normal.visits,['/ops/recordings','/ops/search','/ops/events']);
  assert.deepEqual(operator.normal.access.debug,{route:'/ops/vlm',details:1,raw:1,outside:0,open:false},
    'operator diagnostics escaped folded details');
}

export async function checkShell(browser, handle, feature, isolateContext) {
  const base = handle.runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = JSON.parse(fs.readFileSync(handle.runtime.roleStateMapPath));
  const anonymous = await browser.newContext();
  const results = [];
  try {
    for (const test of cases) {
      const {role, route} = test;
      const viewer = role === 'viewer';
      const expected = viewer ? clientLinks : [...opsLinks, ...(role === 'admin' ? ['/ops/users'] : []), '/client/live'];
      const context = await browser.newContext({storageState:roles[role], viewport:{width:1600,height:900}, colorScheme:'light', serviceWorkers:'block'});
      try {
        const rejected = await isolateContext(context, base);
        const who = await context.request.get(base + '/auth/whoami', {maxRedirects:0});
        assert.equal(who.status(), 200);
        const principal = await who.json();
        assert(principal.authenticated && principal.role === role);
        const page = await context.newPage();
        page.on('pageerror', error => { if (error.stack?.includes('/assets/vms/')) rejected.push(error.name); });
        await navigate(page, base, role === 'operator' ? '/ops/home' : route);
        const visits = [];
        const workspaces = [];
        const home = role === 'operator' ? await measureOperatorHome(page, expected) : null;
        if (role === 'operator') {
          const recording = await enterWorkspace(page, nav + ' a[href="/ops/recordings"]', base, 'recordings');
          visits.push(recording.route);
          workspaces.push(recording);
        }
        const selected = new URL(page.url()).pathname;
        assert.equal(selected, route);
        const links = await menu(page, expected, route);
        const denied = [{...await direct(anonymous, base, route, 302), role:'anonymous'}];
        const access={direct:await direct(context,base,role==='admin'?'/ops/users':'/ops',viewer?403:200),
          embedded:await Promise.all(['[data-lab-editor]','iframe[src^="/lab"]'].map(s=>page.locator(s).count()))};
        const boundary = [];
        for (const [width, lang, theme] of [[320,'ko','light'],[390,'en','dark'],[760,'ko','dark'],[1180,'en','light'],[1600,'ko','light']]) {
          const sample=await measureShell(page, width, lang, theme, viewer);
          sample.workspace=await measureWorkspace(page);
          checkWorkspace(sample.workspace,route,width,theme,false);
          boundary.push(sample);
        }
        assert.notEqual(boundary[0].background, boundary[1].background, 'theme control did not change shell paint');
        if (role === 'admin') {
          const preview = page.locator(test.control);
          assert.equal(await preview.innerText(), '미리보기');
          for (const attribute of ['title','aria-label']) {
            assert.equal(await preview.getAttribute(attribute), '관리자 클라이언트 미리보기');
          }
          visits.push(await follow(page, test.control, base, '/client/live'));
          assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'true');
          await menu(page, clientLinks, '/client/live');
          visits.push(await follow(page, '.account-menu .account-shortcut', base, '/ops/home'));
        } else if (role === 'operator') {
          denied.push({...await direct(anonymous, base, '/ops/search', 302), role:'anonymous'});
          const search = await enterWorkspace(page, test.control, base, 'search');
          visits.push(search.route);
          workspaces.push(search);
          await menu(page, expected, '/ops/search');
          denied.push({...await direct(context, base, '/ops/users', 403), role});
          const integrator = await browser.newContext({storageState:roles.integrator});
          try {
            const whoami = await integrator.request.get(base + '/auth/whoami', {maxRedirects:0});
            const identity = await whoami.json();
            assert(whoami.status() === 200 && identity.authenticated && identity.role === 'integrator');
            for (const restricted of ['/ops/recordings','/ops/search']) {
              denied.push({...await direct(integrator, base, restricted, 403), role:identity.role});
            }
          } finally { await integrator.close(); }
          const events = await navigate(page, base, '/ops/events');
          assert.equal(verifyRecordingUiStaticContract(await events.text()), 8);
          await page.locator('[data-ops-panel="events"]').waitFor();
          visits.push(new URL(page.url()).pathname);
          // 기존 이동 검사를 마친 뒤 Ops 화면에서 두 테마와 모바일·데스크톱 폭을 측정한다.
          home.appearance=[];
          for(const target of ['/ops/events','/ops/dashboard','/ops/home']){
            if(new URL(page.url()).pathname!==target)await navigate(page,base,target);
            await page.locator('header.app-chrome').waitFor();
            for(const [width,theme] of [[320,'light'],[390,'dark'],[1180,'dark'],[1600,'light']]){
              await page.setViewportSize({width,height:900});
              await page.locator('header.app-chrome[data-vms-shell="'+(width<=860?'compact':'wide')+'"]').waitFor();
              await consoleAppearance(page,await page.locator('html').getAttribute('lang'),theme);
              await page.locator('html[data-theme="'+theme+'"]').waitFor();
              const measured=await measureWorkspace(page);
              checkWorkspace(measured,target,width,theme,false);
              home.appearance.push(measured);
            }
          }
          await navigate(page,base,'/ops/vlm');
          const folded='details#opsVlmRawDetails[data-vlm-task="raw-debug"]';
          access.debug={route:new URL(page.url()).pathname,details:await page.locator(folded).count(),
            raw:await page.locator(folded+' pre#opsVlmRaw').count(),
            outside:await page.locator('pre#opsVlmRaw').count()-await page.locator(folded+' pre#opsVlmRaw').count(),
            open:await page.locator(folded).evaluate(el=>el.open)};
        } else {
          await page.setViewportSize({width:390,height:900});
          await page.locator('header[data-vms-shell="compact"]').waitFor();
          await openCompactMenu(page);
          visits.push(await follow(page, test.control, base, '/client/dashboard'));
          await menu(page, clientLinks, '/client/dashboard');
          assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'false');
          assert.equal(await page.locator('a[href^="/ops"], a[href^="/lab"], .account-shortcut').count(), 0);
          for (const forbidden of ['/ops/recordings','/ops/search','/ops/events']) denied.push({...await direct(context, base, forbidden, 403), role});
        }
        assert.deepEqual(rejected, []);
        results.push({...test, role:principal.role, route:selected, result:'PASS', oracleSha256:feature.files[test.oracle],
          normal:{links, visits, workspaces,access,...(home && {home})}, error:denied, boundary});
      } finally { await context.close(); }
    }
  } finally { await anonymous.close(); }
  verifyShellAccess(results);
  return results;
}
