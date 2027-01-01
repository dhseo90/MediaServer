// 파일 용도: 검색 입력, 서버가 적용한 범위와 결과의 결속, 색인 통계를 검증한다.
import type { Hit } from './search-playback';

export type Label = readonly [string, string];
export type Translate = (ko: string, en: string) => string;
export const filters: Record<'object' | 'track' | 'event' | 'zone' | 'rule' | 'behaviour', Label> = {
  object: ['대상', 'Object'], track: ['Track', 'Track'], event: ['이벤트 ID', 'Event ID'],
  zone: ['영역 ID', 'Zone ID'], rule: ['규칙 ID', 'Rule ID'], behaviour: ['행동', 'Behaviour'],
} as const;
export const keys = Object.keys(filters) as (keyof typeof filters)[];
export const invalid: Label = ['검색 조건과 시간 범위를 확인하세요.', 'Check the filters and time range.'];
export const denied: Label = ['검색 권한을 확인하고 다시 조회하세요.', 'Check permissions and search again.'];
const failed: Label = ['응답을 확인할 수 없습니다. 다시 조회하세요.', 'Could not verify the response. Try again.'];
const errors = new Map<string, Label>([
  ['search-event-evidence-incomplete', ['행동 근거가 부족합니다. 잠시 후 다시 검색하세요.', 'Behaviour evidence is incomplete. Try again later.']],
  ['visual-text-token-limit', ['본문 63토큰을 초과했습니다. 문장을 줄여 주세요.', 'Shorten the description to 63 tokens or fewer.']],
  ['visual-text-empty', ['공백 외의 장면 설명을 입력하세요.', 'Enter a scene description.']],
  ['visual-text-invalid-utf8', ['설명의 문자 인코딩을 확인하세요.', 'Check the description encoding.']],
  ['visual-text-byte-limit', ['장면 설명이 너무 깁니다. 줄여 주세요.', 'The description is too long. Shorten it.']],
]);
export class SearchError extends Error {
  readonly label: Label;
  constructor(label: Label) { super(label[1]); this.label = label; }
}
export const failure = (error: unknown) => error instanceof SearchError ? error.label : failed;
export async function read(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/ops/api/recordings/' + path, { credentials: 'same-origin', cache: 'no-store', signal });
  if (response.ok) return response.json();
  if ([401, 403].includes(response.status)) throw new SearchError(denied);
  if (response.status === 410) throw new SearchError(['결과가 만료됐습니다. 다시 검색하세요.', 'Results expired. Run the search again.']);
  const detail = await response.json().catch(() => null);
  throw new SearchError(errors.get(detail?.error) ?? (response.status === 400 ? invalid :
    ['검색을 준비하지 못했습니다. 상태를 확인하고 다시 시도하세요.', 'Search unavailable. Check the status and try again.']));
}

export function local(ms: number) {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function scope(form: FormData, optional: boolean) {
  const ids = form.getAll('channels').map(String);
  if (!ids.length || ids.length > 32 || ids.some(id => !id || id.includes(','))) throw new SearchError(invalid);
  const params = new URLSearchParams({ channelIds: ids.join(',') });
  const a = String(form.get('start')), b = String(form.get('end'));
  if (optional && !a && !b) return params;
  const start = Date.parse(a), end = Date.parse(b);
  if (!(start >= 0 && end > start && end <= 9223372036854) || local(start) !== a || local(end) !== b ||
      (!optional && end - start > 31 * 86400000)) throw new SearchError(invalid);
  params.set('startTimeMs', String(start));
  params.set('endTimeMs', String(end));
  return params;
}
const objectLabels = new Map([['person','사람'], ['ball','공'], ['car','차량']]);
const objectKeys = new Map(Array.from(objectLabels, ([value,label])=>[label,value]));
export function objectInput(value:string, english:boolean) {
  return value.split(',').map(part=>{
    const key=objectKeys.get(part.trim()) ?? part.trim();
    return english ? key : objectLabels.get(key) ?? key;
  }).join(', ');
}

export function query(form: FormData, visual: boolean) {
  const params = scope(form, visual);
  params.set('limit', String(form.get('limit')));
  if (visual) {
    const text = String(form.get('text'));
    if (!text.trim()) throw new SearchError(invalid);
    params.set('text', text);
    params.set('threshold', String(form.get('threshold')));
  } else {
    params.set('includeUnplaced', String(form.has('unplaced')));
    for (const key of keys) {
      const value = String(form.get(key) ?? '').trim();
      if (!value) continue;
      const parts = value.split(',').map(part => part.trim());
      if (parts.length > 32 || parts.includes('')) throw new SearchError(invalid);
      params.set(key, (key === 'object' ? parts.map(part=>objectKeys.get(part) ?? part) : parts).join(','));
    }
  }
  return params;
}

type RecordData = Record<string, unknown>;
function check(ok: unknown): asserts ok { if (!ok) throw new SearchError(failed); }
function record(value: unknown): RecordData {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return value as RecordData;
}
const text = (v: unknown): v is string => typeof v === 'string';
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
function sameList(value: unknown, expected: string[]) {
  return strings(value) && value.length === new Set(expected).size &&
    new Set(value).size === value.length && value.every(id => expected.includes(id));
}
function stamp(v: unknown) {
  return count(v) && v <= 8640000000000000 ? new Date(v).toISOString() : '—';
}
function sample(v: unknown) {
  return text(v) && /^\d+$/.test(v) ? stamp(Number(BigInt(v) / 1000000n)) : '—';
}
const states = new Map<string, Label>([
  ['disabled', ['비활성', 'Disabled']], ['restricted', ['검색 가능 카메라 없음', 'No permitted cameras']],
  ['starting', ['준비 중', 'Starting']], ['indexing', ['갱신 중', 'Indexing']], ['ready', ['검색 가능', 'Ready']],
  ['degraded', ['갱신 실패 · 이전 색인 사용', 'Refresh failed · using previous index']],
  ['unavailable', ['게시 색인 미준비', 'No index ready']], ['stopped', ['중지', 'Stopped']],
  ['running', ['갱신 중', 'Refreshing']], ['succeeded', ['갱신 성공', 'Refresh succeeded']],
  ['failed', ['갱신 실패', 'Refresh failed']], ['cancelled', ['갱신 취소', 'Refresh cancelled']],
  ['not-attempted', ['갱신 시도 없음', 'No refresh attempted']],
]);
function state(value: unknown, t: Translate) {
  const label: Label = states.get(String(value)) ?? ['미확인', 'Unknown'];
  return t(...label);
}

// 현재 게시본과 검색 응답의 게시본을 각각 보존한다. 통계는 검색 필터 적용 전이다.
function indexSummary(data: RecordData, ids: string[], used: boolean) {
  const index = data.index == null ? null : record(data.index);
  const raw = used ? data.refreshAtSearch : data.refresh;
  const refresh = raw == null ? null : record(raw);
  if (used) check(index);
  const channels: RecordData[] = [];
  if (index) {
    check(text(index.instanceId) && index.instanceId && Array.isArray(index.channels));
    for (const row of index.channels) channels.push(record(row));
    check(sameList(channels.map(c => c.channelId), ids));
  }
  return (t: Translate) => [
    !used && state(data.state, t),
    data.sampleSeconds != null && t('표본 간격 / 갱신 주기', 'Sample / refresh interval') +
      ' ' + data.sampleSeconds + 's / ' + data.scanSeconds + 's',
    refresh && [state(refresh.attemptState, t), refresh.usingPreviousPublication && t('이전 게시본 사용', 'Using previous index'),
      t('전체 작업 시작 / 종료 / 최근 성공', 'Worker start / finish / last success') + ' ' +
      [refresh.attemptStartedAtMs, refresh.attemptFinishedAtMs, refresh.lastSuccessAtMs].map(stamp).join(' / ')].filter(Boolean).join(' · '),
    index ? t('실행', 'Instance') + ' ' + index.instanceId + ' · ' + t('세대', 'Generation') + ' ' + (index.generation ?? '—') +
      ' · ' + t('게시', 'Published') + ' ' + stamp(index.publishedAtMs) +
      (index.origin === 'cache' ? t(' (캐시 복구 · 과거 게시 이력과 수집 통계 미보존)', ' (cache restore · publication history and collection counts unavailable)') : '')
      : t('게시 색인 없음', 'No published index'),
    ...channels.map(c => c.channelId + ' · ' + t('표본 / 시각 미확인', 'Samples / unknown time') + ' ' +
      (c.indexedFrames ?? '—') + ' / ' + (c.unknownTimeFrames ?? '—') + ' · UTC ' + sample(c.firstSampleTimeNs) + ' – ' + sample(c.lastSampleTimeNs) +
      ' · ' + t('수집 파일 / 스냅샷', 'Files / snapshots examined') + ' ' + (c.examinedSegments ?? '—') + ' / ' + (c.examinedSnapshots ?? '—') +
      ' · ' + t('미지원', 'Unsupported') + ' ' + (c.unsupportedSegments ?? '—') + ' / ' + (c.unsupportedSnapshots ?? '—')),
    index && t('표시 카메라의 필터 적용 전 표본입니다. 표본 사이의 누락과 전체 사건 수는 알 수 없습니다. 검색·재생 때 원본을 다시 확인합니다.',
      'Counts cover the listed cameras before filtering. Gaps and incident totals are unknown. Search and playback recheck originals.'),
  ].filter(Boolean).join('\n');
}

export function cameras(raw: unknown, visual: boolean) {
  const data = record(raw);
  check(Array.isArray(data.channels));
  const options = data.channels.map(value => {
    const c = record(value);
    check(text(c.channelId) && c.channelId);
    return { id: c.channelId, name: text(c.displayName) ? c.displayName : '' };
  });
  const ids = options.map(o => o.id);
  check(new Set(ids).size === ids.length);
  return { options, enabled: !!ids.length && (!visual || (data.enabled === true && data.searchAvailable === true)),
    coverage: visual ? indexSummary(data, ids, false) : null };
}

function hits(raw: unknown, ids: string[], visual: boolean, limit: number) {
  check(Array.isArray(raw) && raw.length <= limit);
  const seen = new Set<string>();
  return raw.map(value => {
    const h = record(value);
    check(text(h.id) && h.id && !seen.has(h.id) && text(h.channelId) && ids.includes(h.channelId) && typeof h.playable === 'boolean');
    seen.add(h.id);
    for (const key of ['timeNs','startTimeNs','endTimeNs','uncertaintyNs','object','track','timeProvenance','segmentId','playbackUrl','selectionReason']) {
      check(h[key] == null || text(h[key]));
    }
    for (const key of ['eventIds','zoneIds','ruleIds']) check(h[key] == null || strings(h[key]));
    if (visual) check(['event-snapshot','representative-frame'].includes(String(h.kind)) && Number.isFinite(h.score));
    else check((h.kind === 'observation' || h.kind === 'recording') && h.score == null);
    return h as Hit;
  });
}

export function page(raw: unknown, params: URLSearchParams, visual: boolean, snapshot = '') {
  const data = record(raw), q = record(data.appliedQuery);
  const ids = params.get('channelIds')!.split(',');
  const limit = Number(params.get('limit'));
  const start = params.has('startTimeMs') ? Number(params.get('startTimeMs')) : null;
  const end = params.has('endTimeMs') ? Number(params.get('endTimeMs')) : null;
  check(sameList(q.channelIds, ids) && q.startTimeMs === start && q.endTimeMs === end && q.limit === limit);
  const items = hits(data.items, ids, visual, limit);
  const range = (t: Translate) => t('카메라', 'Cameras') + ' ' + ids.join(', ') + '\n' +
    (start === null ? t('시간 제한 없음', 'No time filter') : 'UTC [' + stamp(start) + ', ' + stamp(end) + ')');
  const bound = new URLSearchParams(params);
  if (visual) {
    check(q.text === params.get('text') && text(q.encoderText) && count(q.bodyTokens) && q.bodyTokens <= 63 &&
      q.maxBodyTokens === 63 && q.threshold === Number(params.get('threshold')) && data.returnedItems === items.length);
    return { items, count:items.length, unknown:0, bound, next: '', used: indexSummary(data, ids, true),
      applied: (t: Translate) => [range(t), t('장면 설명', 'Description') + ' ' + q.text,
        q.text !== q.encoderText && t('인코더 입력', 'Encoder input') + ' ' + q.encoderText,
        t('본문 토큰', 'Body tokens') + ' ' + q.bodyTokens + '/63 · ' + t('최소 유사도', 'Minimum similarity') + ' ' + q.threshold +
        ' · ' + t('최대 결과 수', 'Result limit') + ' ' + limit].filter(Boolean).join('\n'),
      status: (t: Translate) => items.length ? t('유사 장면 ' + items.length + '개 · 실제 영상을 확인하세요.', items.length + ' similar scenes. Review the footage.')
        : t('일치한 표본이 없습니다. 사건 발생 여부는 알 수 없습니다.', 'No matching samples. An incident may still have occurred.') };
  }
  const id = data.snapshotId, next = data.nextCursor;
  check(text(id) && id && (!snapshot || id === snapshot) && record(data.searchBasis).snapshotId === id &&
    (next === null || (text(next) && next)) && count(data.knownCount) && count(data.unplacedCount));
  check(q.includeUnplaced === (params.get('includeUnplaced') === 'true'));
  for (const key of keys) check(sameList(q[key], params.get(key)?.split(',') ?? []));
  bound.set('snapshotId', id);
  return { items, count:data.knownCount + data.unplacedCount, unknown:data.unplacedCount, bound, next: next ?? '', used: null,
    applied: (t: Translate) => [range(t), keys.map(key => t(...filters[key]) + ' ' + (params.get(key) || '—')).join(' · '),
      t('시각 미확인 포함', 'Include unknown times') + ' ' + (q.includeUnplaced ? t('예','Yes') : t('아니오','No')) +
      ' · ' + t('페이지 한도', 'Page limit') + ' ' + limit,
      t('조회 snapshot', 'Snapshot') + ' ' + id + ' · ' + t('집계는 전체 일치 자료 기준입니다. 장면 조건은 적용하지 않습니다.',
        'Counts cover all matches. Scene filters do not apply.')].join('\n'),
    status: (t: Translate) => t('시간 확인 ' + data.knownCount + '개 · 시간 미확인 ' + data.unplacedCount + '개 · 현재 페이지 ' + items.length + '개',
      'Known time ' + data.knownCount + ' · Unknown time ' + data.unplacedCount + ' · This page ' + items.length) +
      (items.length ? '' : t(' · 일치하는 결과가 없습니다.', ' · No matching results.')) };
}
