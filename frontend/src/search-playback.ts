// 파일 용도: 선택한 검색 결과와 서버가 확인한 파일을 대조하고 브라우저의 실제 이동을 확인한다.
export type Hit = {
  id: string; channelId: string; kind: string; segmentId?: string; playbackUrl?: string;
  timeNs?: string; startTimeNs?: string; endTimeNs?: string; timeProvenance?: string;
  uncertaintyNs?: string; object?: string; track?: string; score?: number;
  eventIds?: string[]; zoneIds?: string[]; ruleIds?: string[]; selectionReason?: string;
  playable: boolean;
};
export type Batch = {
  items: Hit[]; params: URLSearchParams; actions: (hit: Hit, query: URLSearchParams) => HTMLElement[];
};
export type Target = { url: string; original: boolean; seconds: number | null; tolerance: number };
export type Phase = 'loading' | 'exact' | 'start' | 'failed' | 'unavailable' | 'expired';
const prefix = '/ops/api/recordings/media/';

export function hitQuery(batch: Batch, hit: Hit, visual: boolean) {
  const query = new URLSearchParams(visual ? { channelId: hit.channelId } : batch.params);
  query.set('hitId', hit.id);
  return query;
}

// 장면 검색은 원본만 반환한다. 구조화 검색의 이벤트 우선 요청은 현재 원본으로 돌아올 수 있다.
export function resolveTarget(hit: Hit, visual: boolean, originalOnly: boolean, value: unknown): Target | null {
  if (!value || typeof value !== 'object') throw Error('response');
  const data = value as Record<string, unknown>;
  if (data.hitId !== hit.id) throw Error('hit');
  if (data.playable === false) return null;
  const url = data.playbackUrl;
  if (data.playable !== true || typeof url !== 'string' || !url.startsWith(prefix)) throw Error('media');
  const id = url.slice(prefix.length);
  if (!/^[A-Za-z0-9._:-]+$/.test(id) || id === '.' || id === '..') throw Error('path');
  const original = visual ? url === hit.playbackUrl : id === hit.segmentId;
  if (!original && (visual || originalOnly || hit.selectionReason !== 'event-priority' || url !== hit.playbackUrl)) throw Error('source');
  if (!visual && data.seekAvailable === false) return { url, original, seconds: null, tolerance: 0 };
  const seconds = data.targetSeconds, tolerance = data.frameDurationSeconds;
  if (data.seekAvailable !== true || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 ||
      typeof tolerance !== 'number' || !Number.isFinite(tolerance) || tolerance <= 0) throw Error('position');
  return { url, original, seconds, tolerance };
}

// 선택마다 별도 요소를 사용한다. 정리 전에 리스너를 끊어 이전 파일의 지연 이벤트를 배제한다.
export function attachVideo(video: HTMLVideoElement, target: Target, report: (phase: Phase) => void) {
  let applied = false, reached = false, settled = false;
  const listeners = new AbortController();
  const on = (name: string, fn: () => void) => video.addEventListener(name, fn, { signal: listeners.signal });
  const fail = () => { settled = true; report('failed'); };
  const finish = () => {
    if (settled || !applied || !reached || video.seeking || video.readyState < 2 || video.error) return;
    settled = true;
    if (target.seconds === null) report('start');
    else if (Math.abs(video.currentTime - target.seconds) <= target.tolerance) report('exact');
    else fail();
  };
  on('loadedmetadata', () => {
    if (applied || settled) return;
    applied = true;
    if (target.seconds === null || video.currentTime === target.seconds) reached = true;
    else {
      if (!Number.isFinite(video.duration) || target.seconds >= video.duration) return fail();
      try { video.currentTime = target.seconds; } catch { return fail(); }
    }
    finish();
  });
  on('seeked', () => { if (applied) reached = true; finish(); });
  on('loadeddata', finish);
  on('canplay', finish);
  on('error', fail);
  video.src = target.url;
  video.load();
  return () => {
    listeners.abort();
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}
