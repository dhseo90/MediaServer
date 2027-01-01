// 파일 용도: VMS 실행 전 최종 판독 입력을 대조하고 소유 브라우저가 닫히기 전 진단을 남긴다.
import assert from 'node:assert/strict';

export function observationPlan(feature, read, hash) {
  const {uiCases, fixtures, oracles, expect} = feature.definition;
  assert(uiCases.length && new Set(uiCases.map(c => c.id)).size === uiCases.length);
  const oracle = uiCases[0].oracle;
  assert.match(oracle, /^test\/vms\/[a-z_]+_browser\.mjs$/);
  const fixture = oracle.replace('_browser.mjs', '_cases.json');
  assert(oracles.includes(oracle) && fixtures.includes(fixture));
  for (const kind of ['normal','error','boundary']) assert(expect[kind]?.trim());
  for (const c of uiCases) {
    assert.equal(c.oracle, oracle);
    assert(['admin','operator','viewer','anonymous'].includes(c.role));
    assert(c.id && c.route?.startsWith('/') && c.control?.trim() && c.action?.trim());
  }
  const expected = feature.id === 'VMS-BUNDLE'
    ? uiCases.map(({id,role,route}) => ({id,role,route,surface:route.split('/')[1]})) : uiCases;
  assert.deepEqual(read(fixture), expected);
  const inputs = {};
  for (const file of [oracle,...fixtures]) {
    inputs[file] = hash(file);
    assert.equal(inputs[file], feature.files[file], 'UI input drift: ' + file);
  }
  return {feature:feature.id, oracle, inputs, cases:uiCases.map(({id,role}) => ({id,role}))};
}

// 기존 등록 조작을 보충할 때도 원래 Oracle과 추가 판독기를 각자 결속한다.
export function supplementalPlan(feature, oracle, hash) {
  const {uiCases, runners, fixtures, oracles, areas} = feature.definition;
  assert(feature.reviewed && feature.coverageComplete && areas.includes('actual-ui'));
  assert(runners.includes(oracle) && oracles.includes(oracle));
  assert(uiCases.length && new Set(uiCases.map(c => c.id)).size === uiCases.length);
  for (const c of uiCases) {
    assert(oracles.includes(c.oracle) && c.id && c.control && c.action && c.route.startsWith('/'));
    assert(['admin','operator','viewer','anonymous'].includes(c.role));
  }
  const inputs = {};
  for (const file of new Set([...runners,...fixtures,...oracles])) {
    inputs[file] = hash(file);
    assert.equal(inputs[file],feature.files[file],'supplement input drift: '+file);
  }
  return {feature:feature.id,oracle,inputs,cases:uiCases};
}

// 같은 ID만으로 역할이나 판독 경로가 다른 조작을 인정하지 않는다.
export function checkSupplementRows(feature, rows) {
  assert.deepEqual(rows.map(r => r.id),feature.definition.uiCases.map(c => c.id));
  for (const [i,c] of feature.definition.uiCases.entries()) {
    const row = rows[i];
    for (const key of ['role','route','control','action']) assert.equal(row[key],c[key]);
    assert.equal(row.oracleSha256,feature.files[c.oracle]);
    assert.equal(row.result,'PASS');
    for (const kind of ['normal','error','boundary']) assert(row[kind] && Object.keys(row[kind]).length);
  }
}

// 자유 문자열·주소·본문·입력값은 내보내지 않는다. 실제 문구·대표 자료의 의미는 기능별 판독을 유지한다.
export function visibleState() {
  const root = document.documentElement;
  const visible = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
  const items = [...document.querySelectorAll('button,a,th,td,h1,h2,h3,[role=status],[role=alert]')].filter(visible);
  return {
    language:['ko','en'].find(x => x === root.lang) ?? null,
    theme:['light','dark'].find(x => x === root.dataset.theme) ?? null,
    width:innerWidth, height:innerHeight, overflow:root.scrollWidth-root.clientWidth,
    rows:[...document.querySelectorAll('tbody tr,[role=row]')].filter(visible).length,
    videos:[...document.querySelectorAll('video')].filter(visible).map(v => [v.videoWidth,v.videoHeight,v.readyState]),
    count:items.length, truncated:items.length > 128,
    items:items.slice(0,128).map(node => {
      const box = node.getBoundingClientRect();
      const label = node.innerText?.trim() ?? '';
      const known = ['Live','Dashboard','Home','Search','Recordings','Channels','Rules','Users',
        '라이브','대시보드','홈','검색','녹화','채널','규칙','사용자','Supported','지지'];
      return {tag:node.tagName, label:known.includes(label) ? label : null, characters:label.length,
        box:[box.x,box.y,box.width,box.height], font:parseFloat(getComputedStyle(node).fontSize),
        overflow:[node.scrollWidth-node.clientWidth,node.scrollHeight-node.clientHeight]};
    }),
  };
}

// 관측 오류도 기록한다. 닫기와 원래 assertion의 실패 전파를 방해하지 않는다.
export function observeContext(context, emit) {
  const requests = new WeakMap();
  let sequence = 0, pages = 0;
  for (const event of ['request','response','requestfinished','requestfailed']) {
    context.on(event, value => {
      const request = event === 'response' ? value.request() : value;
      if (!requests.has(request)) requests.set(request, ++sequence);
      const method = request.method();
      let area = 'other';
      try {
        const pathname = new URL(request.url()).pathname;
        area = ['/ops/api/recordings','/ops/api/rules','/ops/api','/client/api','/auth','/webrtc','/ops','/client']
          .find(prefix => pathname === prefix || pathname.startsWith(prefix+'/')) ?? area;
      } catch { /* 주소를 복구하거나 기록하지 않는다. */ }
      emit({event, area, request:requests.get(request), method:['GET','POST','PUT','PATCH','DELETE','HEAD'].includes(method) ? method : 'other',
        ...(event === 'response' && {status:value.status()})});
    });
  }
  const ids = new WeakMap();
  async function snapshot(page, stage) {
    let state;
    try { state = await page.locator('html').evaluate(visibleState, undefined, {timeout:1500}); }
    catch { state = null; }
    emit({event:'dom',page:ids.get(page),stage,state});
  }
  function attach(page) {
    if (ids.has(page)) return;
    ids.set(page, ++pages);
    page.on('close', () => emit({event:'page-close',page:ids.get(page)}));
    for (const method of ['screenshot','close']) {
      const original = page[method].bind(page);
      page[method] = async (...args) => {
        await snapshot(page,method);
        return original(...args);
      };
    }
  }
  context.on('page', attach);
  context.pages().forEach(attach);
  const close = context.close.bind(context);
  context.close = async (...args) => {
    try { await Promise.all(context.pages().map(page => snapshot(page,'context-close'))); }
    finally { await close(...args); }
  };
}

// 실제 저장값·응답과의 대조는 호출자가 수행한다. 화면 전환 뒤 같은 대상의 배치와 표시 상태를 다시 읽는다.
export async function consoleAppearance(page,language,theme) {
  const header=page.locator('header.app-chrome');
  const toggle=header.locator('.vms-nav-toggle');
  const compact=await header.getAttribute('data-console') && page.viewportSize().width<=860;
  if(compact && await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  await header.locator('.language-select').selectOption(language);
  if(await page.locator('html').getAttribute('data-theme')!==theme)await header.locator('#themeToggleBtn').click();
  await page.locator('html[lang="'+language+'"][data-theme="'+theme+'"]').waitFor();
  if(compact)await toggle.click();
}

export async function selectPresentation(page,width,language,theme) {
  await page.setViewportSize({width,height:1000});
  const header = page.locator('header.app-chrome');
  await header.locator('.language-select').selectOption(language);
  if (await page.locator('html').getAttribute('data-theme') !== theme) await header.locator('#themeToggleBtn').click();
  await page.locator('html[lang="'+language+'"][data-theme="'+theme+'"]').waitFor();
}

export async function checkPresentation(target,width,language,theme) {
  const observed = await target.evaluate(async el => {
    el.scrollIntoView({block:'center'});
    await document.fonts.ready;
    for (let i=0;i<4;i++) await new Promise(resolve => requestAnimationFrame(resolve));
    const r = el.getBoundingClientRect(), root = document.documentElement;
    return {width:innerWidth,language:root.lang,theme:root.dataset.theme,
      visible:r.width>0 && r.height>0 && r.left>=-1 && r.right<=innerWidth+1 &&
        el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
  });
  assert.deepEqual(observed,{width,language,theme,visible:true},'rendered presentation differs');
}
