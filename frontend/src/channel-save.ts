// 파일 용도: 채널과 공개 연결을 다시 읽어 확인된 단계의 중복 쓰기와 다른 편집의 덮어쓰기를 막는다.
export type Row = Record<string, unknown> & { sourceId: string; viewId?: string; enabled: boolean };
export type Pair = { source: Row | null; view: Row | null };
type Side = keyof Pair;
export type State = 'draft' | 'pending' | 'partial' | 'confirmed' | 'unknown' | 'conflict' | 'denied' | 'recovery' | 'rejected';
export type Progress = { state: State; id: string; viewId: string; source?: boolean; view?: boolean; active?: boolean };
export type Plan = {
  before: Pair; target: Pair; pairedUrl?: string; deleting?: boolean;
  attempted: Set<Side>; verified?: Set<Side>; blocked?: 'conflict' | 'recovery';
};
type Snapshot = { sources: Row[]; views: Row[] };
class Failure extends Error {
  state: State;
  constructor(state: State) { super(state); this.state = state; }
}

// 서버 계산 필드는 비교에서 빼고, 저장 가능한 필드는 누락이나 정밀도 손실도 구별한다.
function fields(row: Row | null, side: Side) {
  if (!row) return null;
  const names = side === 'source'
    ? 'sourceId displayName kind enabled tags ownerGroup site group floor zone file rtspUrl webrtcSourceId whepUrl httpUrl recording'
    : 'viewId displayName sourceId defaultRuleId allowedRuleIds allowedOverlayModes showDashboard showEvents showMetadataSummary clientGroups maxTiles enabled';
  return JSON.stringify(names.split(' ').map(key => {
    if (key !== 'recording') return row[key];
    const policy = row.recording as Record<string, unknown> | undefined;
    return 'enabled revision continuousMaxBytes continuousMaxAgeMs eventMaxBytes eventMaxAgeMs storagePath'.split(' ').map(k => {
      const value = policy?.[k];
      if (value === undefined || (typeof value === 'number' && !Number.isSafeInteger(value))) throw new Failure('unknown');
      return value;
    });
  }));
}

async function request(url: string, signal: AbortSignal, method = 'GET', body?: unknown) {
  const response = await fetch(url, {
    signal, method, cache: 'no-store', redirect: 'manual', credentials: 'same-origin',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if ([401, 403].includes(response.status) || response.type === 'opaqueredirect') throw new Failure('denied');
  const data = await response.json();
  if (data?.transactionStatus === 'rollback-failed' || data?.consistencyStatus === 'manual-recovery-required') {
    throw new Failure('recovery');
  }
  if (!response.ok || data?.ok === false) throw new Failure(response.status === 409 ? 'conflict' : 'rejected');
  return data;
}

async function read(signal: AbortSignal): Promise<Snapshot> {
  const principal = await request('/auth/whoami', signal);
  if (principal?.role !== 'admin' && !(Array.isArray(principal?.scopes) &&
      principal.scopes.some((s: string) => s === '*' || s === 'source:write'))) throw new Failure('denied');
  const [a, b] = await Promise.all(['/ops/api/sources', '/ops/api/views'].map(url => request(url, signal)));
  if (!Array.isArray(a?.sources) || !Array.isArray(b?.views)) throw new Failure('unknown');
  return { sources: a.sources, views: b.views };
}

// 매 시도는 읽기로 시작한다. 응답이 끊겨도 결과를 읽고, 같은 시도 안에서 재전송하지 않는다.
export async function reconcile(plan: Plan, signal: AbortSignal, report: (p: Progress) => void) {
  const { before, target, attempted, pairedUrl, deleting } = plan;
  const id = target.source!.sourceId;
  const viewId = target.view?.viewId || id;
  const identity = { id, viewId };
  const finish = (state: State, snapshot?: Snapshot, flags?: Partial<Progress>) => {
    signal.throwIfAborted();
    report({ ...identity, ...flags, state });
    return { state, snapshot };
  };
  if (plan.blocked) return finish(plan.blocked);
  // 다시 연 단독 입력의 정책까지 같으면 편집기가 준비한 다음 revision만으로 재저장하지 않는다.
  if (before.source && !before.view && !pairedUrl && !deleting && !attempted.size) {
    const policy = before.source.recording as Record<string, unknown>;
    const candidate = { ...target.source!, recording: { ...(target.source!.recording as object), revision: policy?.revision } };
    try {
      if (fields(candidate, 'source') === fields(before.source, 'source')) target.source = candidate;
    } catch {
      return finish('unknown');
    }
  }
  const verified = plan.verified ??= new Set<Side>();
  const sent = new Set<Side>();
  let last: Side | undefined;
  let failed: State | undefined;
  report({ ...identity, state: 'pending' });
  for (;;) {
    let snapshot: Snapshot;
    let done: Record<Side, boolean>;
    try {
      snapshot = await read(signal);
      signal.throwIfAborted();
      const sources = snapshot.sources.filter(r => r.sourceId === id);
      const views = snapshot.views.filter(r => r.viewId === viewId);
      const current = { source: sources[0] ?? null, view: views[0] ?? null };
      if (sources.length > 1 || views.length > 1 || (pairedUrl && viewId !== id) ||
          (!before.view && snapshot.views.some(r => r.sourceId === id && r.viewId !== viewId))) {
        return finish('conflict', snapshot);
      }
      const check = (side: Side) => {
        const actual = fields(current[side], side);
        if (actual === fields(target[side], side) && (!current[side] || before[side] || attempted.has(side))) return true;
        if (verified.has(side) || actual !== fields(before[side], side)) throw new Failure('conflict');
        return false;
      };
      done = { source: check('source'), view: check('view') };
      if (done.source) verified.add('source');
      if (done.view) verified.add('view');
    } catch (error) {
      return finish(error instanceof Failure && ['denied', 'conflict'].includes(error.state) ? error.state : 'unknown');
    }
    if (failed === 'conflict') return finish('conflict', snapshot, done);
    if (pairedUrl && last && done.source !== done.view) {
      plan.blocked = 'recovery';
      return finish('recovery', snapshot, done);
    }
    if (done.source && done.view) {
      return finish('confirmed', snapshot, { ...done, view: !!target.view, active: !!(target.source?.enabled && target.view?.enabled) });
    }
    if (last && (failed || pairedUrl || !done[last])) {
      return finish(done.source !== done.view ? 'partial' : (failed || 'unknown'), snapshot, done);
    }
    const side: Side = deleting ? (done.view ? 'source' : 'view') : (done.source ? 'view' : 'source');
    // 첫 단계가 외부에서 되돌아간 경우 같은 호출에서 쓰기를 순환하지 않는다.
    if (sent.has(side)) return finish('conflict', snapshot, done);
    report({ ...identity, state: 'pending', ...done });
    signal.throwIfAborted();
    sent.add(side);
    last = side;
    attempted.add(side);
    try {
      if (pairedUrl) {
        attempted.add('view');
        await request(pairedUrl, signal, 'PUT', { source: target.source, publishedView: target.view });
      } else {
        const base = '/ops/api/' + side + 's';
        const url = before[side] ? base + '/' + encodeURIComponent(side === 'source' ? id : viewId) : base;
        await request(url, signal, deleting ? 'DELETE' : before[side] ? 'PUT' : 'POST', deleting ? undefined : target[side]);
      }
    } catch (error) {
      failed = error instanceof Failure ? error.state : 'unknown';
      if (failed === 'recovery' || (pairedUrl && failed === 'unknown')) {
        // 쌍 저장의 복구 실패 또는 결과 유실은 메모리 목록만으로 디스크 복구를 입증할 수 없다.
        plan.blocked = 'recovery';
        return finish('recovery');
      }
      if (failed === 'denied') return finish('denied');
      if (failed === 'conflict') plan.blocked = 'conflict';
    }
  }
}
