// 파일 용도: 운영 API 응답에서 제공된 요약 수치만 추출한다.
export type Source = 'runtime' | 'sources' | 'catalog' | 'users' | 'health' | 'events';
export type Counts = Record<string, number | undefined>;
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
function rows(value: unknown) {
  return Array.isArray(value) && value.every(item => item && typeof item === 'object' && !Array.isArray(item))
    ? value.map(object) : undefined;
}

// 응답 전체를 화면 상태에 보관하지 않는다. 누락된 값과 실제 0건을 구분한다.
export function project(source: Source, data: Record<string, unknown>): Counts {
  switch (source) {
    case 'sources': return { channels: rows(data.sources)?.length };
    case 'catalog': return { va: rows(data.vaRules)?.length, rules: rows(data.rules)?.length };
    case 'users': return { users: rows(data.users)?.length };
    case 'events': return { events: rows(object(data.records).records)?.length };
    case 'health': {
      const items = rows(data.sourceHealth);
      if (!items || items.some(item => typeof item.status !== 'string' || !item.status)) return {};
      const total = items.length;
      const matching = (status: string) => items.filter(item => item.status === status).length;
      return { total, live: matching('live'), stale: matching('stale'), offline: matching('offline') };
    }
    case 'runtime': {
      const session = object(data.sessionManager);
      const matching = object(data.analysisMatching);
      const taps = rows(matching.activeTaps);
      const ages = taps?.map(tap => count(tap.lastUsedAgeMs));
      return {
        sessions: count(session.activeSessions),
        streams: count(session.registryActiveStreams ?? session.resourceActiveStreams),
        taps: count(session.activeAnalysisTaps ?? matching.activeTapCount),
        stale: ages?.every(age => age !== undefined) ? ages.filter(age => age !== undefined && age > 5000).length : undefined,
        published: rows(object(data.webrtcHttp).publishSources)?.length,
      };
    }
  }
}
