// 파일 용도: 타임라인의 UTC 입력과 서버가 입증한 원본 위치를 분리해 검증한다.
import type { Target } from './search-playback';

export type Span = { kind:string; startTimeMs:string; endTimeMs:string; playable:boolean; rangeBasis:string };
export type WindowData = {channelId:string; start:number; end:number; items:Span[]; total:number; unplaced:number};
export type Located = {target:Target; provenance:string; uncertainty:string; segment:string};

// 날짜 부분만 Date에 맡긴다. 나노초는 십진 문자열에서 직접 읽어 밀리초 반올림을 피한다.
export function parseUtc(text:string, range:WindowData) {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z?$/.exec(text.trim());
  if (!match) return null;
  const ms = Date.parse(match[1]+'Z');
  if (!Number.isSafeInteger(ms) || new Date(ms).toISOString() !== match[1]+'.000Z') return null;
  const ns = BigInt(ms)*1000000n + BigInt((match[2] || '').padEnd(9,'0'));
  return ns >= BigInt(range.start)*1000000n && ns < BigInt(range.end)*1000000n &&
    ns >= 0n && ns <= 9223372036854775807n ? String(ns) : null;
}

export function spans(range:WindowData, kind:string) {
  const width = range.end-range.start;
  return range.items.flatMap(item => {
    if (item.kind !== kind) return [];
    const a = Number(item.startTimeMs), b = Number(item.endTimeMs);
    const start = Math.max(a,range.start), end = Math.min(b,range.end);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || end <= start) return [];
    return [{left:100*(start-range.start)/width,width:100*(end-start)/width,
      available:!!item.playable && item.rangeBasis !== 'requested-fallback'}];
  });
}

export function locate(channelId:string, utcNs:string, raw:unknown): Located | string {
  if (!raw || typeof raw !== 'object') throw Error('response');
  const r = raw as Record<string,unknown>;
  if (r.seekAvailable === false && typeof r.reason === 'string') return r.reason;
  if (r.seekAvailable !== true || r.channelId !== channelId || r.utcNs !== utcNs ||
      typeof r.binding !== 'string' || !/^[a-f0-9]{64}$/.test(r.binding) ||
      typeof r.segmentId !== 'string' || !r.segmentId ||
      typeof r.provenance !== 'string' || !['estimated','source-capture','server-observation'].includes(r.provenance) ||
      typeof r.uncertaintyNs !== 'string' || !/^\d+$/.test(r.uncertaintyNs) ||
      typeof r.targetSeconds !== 'number' || !Number.isFinite(r.targetSeconds) || r.targetSeconds < 0 ||
      typeof r.frameDurationSeconds !== 'number' || !Number.isFinite(r.frameDurationSeconds) || r.frameDurationSeconds <= 0)
    throw Error('position');
  const params = new URLSearchParams({channelId,utcNs,binding:r.binding});
  return {segment:r.segmentId,provenance:r.provenance,uncertainty:r.uncertaintyNs,
    target:{original:true,url:'/ops/api/recordings/timeline/media?'+params,seconds:r.targetSeconds,tolerance:r.frameDurationSeconds}};
}
