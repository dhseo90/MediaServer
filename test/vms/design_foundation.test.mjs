// 파일 용도: 관제실형 다크 우선 테마, 디자인 토큰 경계, 본문 건너뛰기 포커스, 타임라인 요청 중단을 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function runThemeBoot(savedTheme) {
  const source = read('src/ingress/product_ui_js.cpp');
  const start = source.indexOf('std::string ProductThemeBootScript()');
  assert(start >= 0, 'ProductThemeBootScript 선언이 없습니다');
  const scriptStart = source.indexOf('<script>', start) + '<script>'.length;
  const scriptEnd = source.indexOf('</script>', scriptStart);
  assert(scriptStart > '<script>'.length && scriptEnd > scriptStart, '테마 부트 스크립트 경계를 찾지 못했습니다');
  const code = source.slice(scriptStart, scriptEnd);
  const store = new Map(savedTheme == null ? [] : [['mediaServerTheme', savedTheme]]);
  const document = { documentElement: { dataset: {}, lang: '' } };
  const window = {
    location: { search: '' },
    matchMedia: () => ({ matches: false }),
  };
  const localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  };
  vm.runInNewContext(code, { window, document, localStorage, URLSearchParams });
  return document.documentElement.dataset.theme;
}

test('저장된 테마 설정이 없으면 다크 테마를 기본값으로 적용하고 명시 설정을 유지한다', () => {
  assert.equal(runThemeBoot(null), 'dark');
  assert.equal(runThemeBoot(''), 'dark');
  assert.equal(runThemeBoot('light'), 'light');
  assert.equal(runThemeBoot('dark'), 'dark');
});

test('관제실형 디자인 토큰은 다크·라이트 대칭 변수와 비디오 중심 팔레트를 정의한다', () => {
  const tokensPath = path.join(root, 'frontend/src/styles/tokens.css');
  assert(fs.existsSync(tokensPath), 'frontend/src/styles/tokens.css 파일이 필요합니다');
  const css = fs.readFileSync(tokensPath, 'utf8');
  const requiredTokens = [
    '--vms-bg',
    '--vms-panel',
    '--vms-panel-raised',
    '--vms-panel-subtle',
    '--vms-border',
    '--vms-border-strong',
    '--vms-text',
    '--vms-text-muted',
    '--vms-accent',
    '--vms-accent-soft',
    '--vms-stage-bg',
    '--vms-status-live',
    '--vms-status-warn',
    '--vms-status-danger',
    '--vms-status-connecting',
  ];
  const darkStart = css.indexOf(':root[data-theme="dark"]');
  const lightStart = css.indexOf(':root[data-theme="light"]');
  assert(darkStart >= 0 && lightStart >= 0, '다크·라이트 테마 블록이 모두 정의되어야 합니다');
  for (const token of requiredTokens) {
    const matches = css.match(new RegExp(`${token}\\s*:`, 'g')) ?? [];
    assert(matches.length >= 2, `${token} 변수는 다크·라이트 양쪽에 정의되어야 합니다`);
  }
  assert(!css.includes('!important'), '디자인 토큰에 !important를 사용하지 않습니다');
});

test('본문 건너뛰기 링크는 키보드 포커스(:focus-visible)에서만 로고 위에 노출된다', () => {
  const css = read('frontend/src/skip-link.css');
  assert(css.includes('.vms-skip-link:focus-visible'), 'skip-link는 :focus-visible 선택자를 사용해야 합니다');
  assert(!/\.vms-skip-link:focus(?![-\w])/.test(css), '일반 :focus 선택자로 프로그래밍 포커스에 노출되면 안 됩니다');
});

test('타임라인 연속 조회 시 이전 진행 중 요청의 AbortSignal을 즉시 중단한다', async () => {
  const source = read('src/ingress/product_ui_page_scripts.cpp');
  const blockStart = source.indexOf('const load = async () => {');
  const blockEnd = source.indexOf('const status = async () => {', blockStart);
  assert(blockStart >= 0 && blockEnd > blockStart, '타임라인 load() 블록을 찾지 못했습니다');
  const loadBlock = source.slice(blockStart, blockEnd);

  // 진행 중 fetch 요청을 가로채 AbortController 연동과 취소 동작을 직접 검증한다.
  const signals = [];
  const resolvers = [];
  const inputs = new Map([
    ['opsRecordingChannelFilter', { value: '9001' }],
    ['opsRecordingStartTime', { value: '2026-12-27T18:39' }],
    ['opsRecordingEndTime', { value: '2026-12-27T18:40' }],
    ['opsRecordingLoad', { disabled: false }],
  ]);
  const statuses = [];
  const sandbox = {
    closed: false,
    generation: 0,
    offset: 0,
    items: [],
    unplacedItems: [],
    total: 0,
    unplacedTotal: 0,
    timelineController: null,
    AbortController,
    URLSearchParams,
    Date,
    Number,
    Array,
    Error,
    showRange: () => {},
    clearPlayer: () => {},
    render: () => {},
    field: id => inputs.get(id),
    setText: (id, value) => statuses.push([id, value]),
    requestJson: (_url, options) => new Promise((resolve, reject) => {
      signals.push(options?.signal ?? null);
      resolvers.push({ resolve, reject });
    }),
  };
  const fn = vm.runInNewContext(`(() => { ${loadBlock} return { load, abort: () => timelineController?.abort() }; })()`, sandbox);

  const first = fn.load();
  assert.equal(signals.length, 1);
  assert(signals[0] && typeof signals[0].aborted === 'boolean', '첫 요청에 AbortSignal이 전달되어야 합니다');
  assert.equal(signals[0].aborted, false);

  const second = fn.load();
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true, '새 조회 시작 시 이전 요청이 즉시 중단되어야 합니다');
  assert.equal(signals[1].aborted, false);

  resolvers[0].reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  resolvers[1].resolve({ items: [], unplacedItems: [], total: 0, unplacedTotal: 0 });
  await Promise.all([first, second]);
  assert.equal(inputs.get('opsRecordingLoad').disabled, false);
});
