// 파일 용도: 검색 결과·상세 관제실형 개편의 토큰 경계, 레이아웃 구조, 시간 프리셋과 필수 계약을 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('검색·증거 스타일은 관제실 토큰만 사용하고 raw 색상과 !important를 금지한다', () => {
  for (const file of ['frontend/src/search-detail.css', 'frontend/src/evidence.css']) {
    const css = read(file);
    assert(css.includes('--vms-'), `${file}에 관제실 디자인 토큰(--vms-*)이 적용되어야 합니다`);
    const rawColors = css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^;\n]*\)/g) ?? [];
    assert.deepEqual(rawColors, [], `${file}에 직접 작성한 색상이 남아 있습니다: ${rawColors.join(', ')}`);
    assert(!css.includes('!important'), `${file}에 !important를 사용하지 않습니다`);
  }
});

test('검색 워크스페이스는 관제실 상단 탐색, 빠른 시간 프리셋과 기존 계약 ID를 함께 유지한다', () => {
  const tsx = read('frontend/src/search-workspace.tsx');
  assert(tsx.includes('data-search-workspace-nav'), '검색 워크스페이스 상단 탐색 막대가 필요합니다');
  assert(tsx.includes('data-time-preset'), '빠른 시간 범위 프리셋 버튼이 필요합니다');
  assert(tsx.includes('data-search-layout="control-room"'), '관제실 2단 레이아웃 마커가 필요합니다');
  for (const suffix of [
    'Form', 'Channels', 'Start', 'End', 'Submit', 'Cancel', 'Refresh',
    'Status', 'Applied', 'Rows',
  ]) {
    assert(tsx.includes(`id('${suffix}')`), `필수 ID 접미사 ${suffix}가 유지되어야 합니다`);
  }
  assert(tsx.includes("visual ? 'ToSearch' : 'ToVisual'"), '조건 복사 버튼 ID 계약이 유지되어야 합니다');
  assert(tsx.includes("id('Prev')") && tsx.includes("id('Next')") && tsx.includes("id('Page')"),
    '페이지 이동 ID 계약이 유지되어야 합니다');
  assert(tsx.includes("id('Coverage')") && tsx.includes("id('UsedIndex')"),
    '색인 표시 ID 계약이 유지되어야 합니다');
});

test('검색 상세·재생 패널은 전용 비디오 스테이지와 필수 선택·재생 계약을 유지한다', () => {
  const tsx = read('frontend/src/search-detail.tsx');
  assert(tsx.includes('data-search-stage'), '전용 16:9 비디오 스테이지 컨테이너가 필요합니다');
  for (const marker of [
    'data-search-detail',
    'data-play-original',
    'data-close-detail',
    'data-playback-state',
    'data-hit-id',
  ]) {
    assert(tsx.includes(marker), `검색 상세 필수 속성 ${marker}가 유지되어야 합니다`);
  }
});

test('검색 스타일은 넓은 데스크톱 필터 레일과 스테이지 분할 레이아웃을 정의한다', () => {
  const css = read('frontend/src/search-detail.css');
  assert(css.includes('[data-ops-panel="search"]'), '검색 전용 와이드 쉘 확장이 필요합니다');
  assert(css.includes('.search-console-grid'), '필터 레일과 결과 스테이지 분할 그리드가 필요합니다');
  assert(css.includes('[data-search-stage]'), '비디오 스테이지 스타일이 필요합니다');
});
