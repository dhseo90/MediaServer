// 파일 용도: 선택한 A 패키지의 명세, 실행, 이력과 근거 요청의 수명을 관리한다.
export type Selection = {
  id: string; channel: string; target?: string; key?: string; namespace?: string; count?: number;
  expected?: { hit: string; kind: string; segment?: string };
};
type Frame = { index: number; ptsNs: string; imageUrl: string; observationState: string };
type Target = { targetLabel: string; analysisNamespace: string };
export type Pack = Target & { id: string; channelId: string; targetKey: string; canExecute: boolean; frames: Frame[] };
export type Input = { relation: string; requiredColor: string; requiredVisible: boolean; frames: number[] };
export type Claim = Input & { id: string; ptsNs: string[] };
type Spec = Target & {
  id: string; packageId: string; scope: string; question: string; engineEpisodes: string[]; claims: Claim[];
};
type Draft = Spec & { submissionKey: string; revision: string; state: string; expiresAtMs: number; limitation: string };
type Job = { submissionKey?: string; id: string; packageId: string; state: string; error: string; reviewId: string; canCancel: boolean };
type Row = { id: string; question: string; createdAtMs: number };
type Gap = { kind: string; frames: number[] };
type Decision = { claimId: string; verdict: string; gaps: Gap[]; evidenceFrames: number[] };
type Material = {
  kind: string; text: string; timeState: string; targetId: string; frames: { index: number; ptsNs: string }[];
  gapRefs: { claimId: string; gapIndex: number }[];
};
export type Result = Spec & {
  confirmedBy: string; confirmedAtMs: number; projectionStatus: string; evidenceAvailability: string;
  questionsState: string; modelQuality: string; decisions: Decision[];
  materialRequests: { origin: string; rendererVersion: string; status: string; items: Material[]; unsupportedClaims: string[] };
};
type State = {
  pack?: Pack; missing?: boolean; draft?: Draft; confirmed: boolean; busy: boolean; job?: Job; status: string;
  jobs: Job[]; jobsReady: boolean;
  rows: Row[]; listStatus?: string; result?: Result; selected?: string; resultStatus?: string;
};
const base = '/ops/api/recordings/a-record-reviews';
const packages = '/ops/api/recordings/a-record-packages/';
const hash = /^[a-f0-9]{64}$/;
const reviewId = /^vr-[a-f0-9]{64}$/;
const pts = (s: string) => typeof s === 'string' && /^-?\d+$/.test(s);
const strings = (v: string[]) => Array.isArray(v) && v.every(s => typeof s === 'string');
const indices = (v: number[]) => Array.isArray(v) && v.every(n => Number.isInteger(n) && n >= 0 && n < 8);
const same = (a: number[], b: number[]) => a.length === b.length && a.every((n,i) => n === b[i]);
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('mismatch');
}
function errorCode(error: unknown) {
  return error instanceof Error ? error.message : 'failed';
}
export const active = (job?: Job) => job?.state === 'queued' || job?.state === 'running';

function validateJob(job: Job, packageId: string) {
  check(/^vj-[a-f0-9]{32}-[1-9]\d*$/.test(job.id) && job.packageId === packageId &&
    typeof job.canCancel === 'boolean' && typeof job.error === 'string' &&
    ['queued','running','completed','failed','cancelled'].includes(job.state) &&
    (job.state === 'completed' ? reviewId.test(job.reviewId) : job.reviewId === ''));
}

function validatePack(p: Pack, s: Selection) {
  check(p.id === s.id && p.channelId === s.channel && hash.test(p.targetKey) &&
    typeof p.targetLabel === 'string' && typeof p.analysisNamespace === 'string' && typeof p.canExecute === 'boolean' &&
    (s.target === undefined || s.target === p.targetLabel) && (!s.key || s.key === p.targetKey) &&
    (s.namespace === undefined || s.namespace === p.analysisNamespace) &&
    Array.isArray(p.frames) && p.frames.length <= 8 && (s.count === undefined || s.count === p.frames.length));
  const assets = packages + s.id + '/assets/';
  check(p.frames.every((f,i) => f.index === i && pts(f.ptsNs) && ['matched','missing','unverified'].includes(f.observationState) &&
    (f.imageUrl === '' || (f.imageUrl.startsWith(assets) && /^[0-8]$/.test(f.imageUrl.slice(assets.length))))));
}

function validateSpec(d: Spec, s: Selection, p?: Pack) {
  check(d.packageId === s.id && d.scope === 'analysis-record-consistency' && typeof d.question === 'string' &&
    typeof d.targetLabel === 'string' && typeof d.analysisNamespace === 'string' && strings(d.engineEpisodes) &&
    (s.target === undefined || d.targetLabel === s.target) &&
    (!p || (d.targetLabel === p.targetLabel && d.analysisNamespace === p.analysisNamespace)) &&
    Array.isArray(d.claims) && d.claims.length > 0 && d.claims.length <= 16 &&
    new Set(d.claims.map(c => c.id)).size === d.claims.length);
  for (const c of d.claims) {
    check(typeof c.id === 'string' && typeof c.relation === 'string' && typeof c.requiredColor === 'string' &&
      typeof c.requiredVisible === 'boolean' && indices(c.frames) && c.frames.length && strings(c.ptsNs) &&
      c.ptsNs.length === c.frames.length && c.ptsNs.every((t,i) => pts(t) && (!p || p.frames[c.frames[i]]?.ptsNs === t)));
  }
}

function validateResult(r: Result, id: string, s: Selection, p?: Pack) {
  validateSpec(r,s,p);
  check(r.id === id && typeof r.confirmedBy === 'string' && Number.isSafeInteger(r.confirmedAtMs) &&
    typeof r.projectionStatus === 'string' && ['available','unavailable','error'].includes(r.evidenceAvailability) &&
    r.questionsState === 'not-generated' && r.modelQuality === 'not-evaluated' &&
    Array.isArray(r.decisions) && r.decisions.length === r.claims.length);
  r.decisions.forEach((d,i) => {
    const claim = r.claims[i];
    check(d.claimId === claim.id && ['supported','contradicted','insufficient','unsupported'].includes(d.verdict) &&
      indices(d.evidenceFrames) && d.evidenceFrames.every(n => claim.frames.includes(n)) &&
      Array.isArray(d.gaps) && d.gaps.every(g => typeof g.kind === 'string' && indices(g.frames) &&
        g.frames.every(n => claim.frames.includes(n))));
  });
  const m = r.materialRequests;
  check(m.origin === 'server-rule' && typeof m.rendererVersion === 'string' && strings(m.unsupportedClaims) &&
    Array.isArray(m.items) && m.items.every(item => typeof item.text === 'string' && typeof item.targetId === 'string' &&
      Array.isArray(item.frames) && item.frames.every(f => Number.isInteger(f.index) && pts(f.ptsNs)) &&
      Array.isArray(item.gapRefs) && item.gapRefs.length && item.gapRefs.every(g => {
        const i = r.decisions.findIndex(d => d.claimId === g.claimId);
        const gap = r.decisions[i]?.gaps[g.gapIndex];
        return gap?.kind === item.kind && same(gap.frames,item.frames.map(f => f.index)) &&
          item.frames.every(f => r.claims[i].ptsNs[r.claims[i].frames.indexOf(f.index)] === f.ptsNs);
      })));
}

export class RecordReviewSession {
  readonly selection: Selection;
  private change: (state: State) => void;
  private denied: () => void;
  private requests = new Set<AbortController>();
  private closed = false;
  private intent = 0;
  private listVersion = 0;
  private jobVersion = 0;
  private submission = 0;
  private resultVersion = 0;
  private autoOpenVersion = 0;
  private submitted?: { id: string; draft: Draft };
  private timer?: ReturnType<typeof setTimeout>;
  private pollRequest?: AbortController;
  state: State = { confirmed: false, busy: false, rows: [], jobs: [], jobsReady: false, status: 'loading' };

  constructor(selection: Selection, change: (state: State) => void, denied: () => void) {
    this.selection = selection;
    this.change = change;
    this.denied = denied;
  }

  private update(patch: Partial<State>) {
    if (this.closed) return;
    this.state = { ...this.state, ...patch };
    this.change(this.state);
  }

  dispose() {
    this.closed = true;
    this.stopPoll();
    for (const request of this.requests) request.abort();
  }

  private revoke() {
    if (this.closed) return;
    this.dispose();
    this.state = { confirmed: false, busy: false, rows: [], jobs: [], jobsReady: false, status: 'review-forbidden' };
    this.change(this.state);
    this.denied();
  }

  private async request<T>(url: string, method = 'GET', body?: object, controller = new AbortController(), image = false): Promise<T> {
    if (this.closed) throw new Error('closed');
    this.requests.add(controller);
    try {
      const response = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
      if (controller.signal.aborted) throw new Error('closed');
      if (response.status === 401 || response.status === 403) this.revoke();
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'failed');
      }
      if (image) {
        const blob = await response.blob();
        check(blob.type === 'image/png');
        return blob as T;
      }
      return await response.json();
    } finally { this.requests.delete(controller); }
  }

  image(index: number) {
    const url = this.state.pack?.frames[index]?.imageUrl;
    check(url);
    return this.request<Blob>(url, 'GET', undefined, undefined, true);
  }

  async start() {
    try {
      const pack = await this.request<Pack>(packages + this.selection.id);
      validatePack(pack,this.selection);
      this.update({ pack, status: pack.canExecute ? 'ready' : 'readonly' });
    } catch (error) {
      const status = errorCode(error);
      this.update({ status, missing: status === 'review-package-unavailable' });
      if (!this.state.missing) return;
    }
    await this.loadRows();
  }

  private async loadRows() {
    const version = ++this.listVersion;
    const jobVersion = this.jobVersion;
    this.update({ listStatus: 'loading' });
    try {
      const data = await this.request<{items: Row[]; jobs: Job[]}>(base + '?packageId=' + this.selection.id);
      if (this.closed || version !== this.listVersion) return;
      check(Array.isArray(data.items) && data.items.every(row => reviewId.test(row.id) &&
        typeof row.question === 'string' && Number.isSafeInteger(row.createdAtMs)) &&
        new Set(data.items.map(row => row.id)).size === data.items.length);
      check(Array.isArray(data.jobs) && new Set(data.jobs.map(job => job.id)).size === data.jobs.length);
      data.jobs.forEach(job => validateJob(job,this.selection.id));
      this.update({ rows: data.items, listStatus: data.items.length ? '' : 'empty', jobsReady: true });
      if (jobVersion !== this.jobVersion || this.state.status === 'cancelling') return;
      if (this.state.status === 'submitting') {
        // 실행 응답이 지연돼도 서버가 새로 접수한 작업은 목록에서 확인할 수 있다.
        const draft = this.state.draft;
        const accepted = draft && data.jobs.find(j => j.submissionKey === draft.submissionKey);
        if (!draft || !accepted) return;
        this.submitted = { id: accepted.id, draft };
        ++this.submission;
        this.update({ busy: false, confirmed: false, draft: undefined, status: 'recovered' });
      }
      this.restore(data.jobs);
    } catch (error) {
      if (version === this.listVersion) this.update({ listStatus: errorCode(error), jobsReady: false });
    }
  }

  // 목록에서 빠진 진행 작업은 개별 조회로 종료 또는 만료를 확인한다.
  private restore(jobs: Job[]) {
    const current = this.state.job;
    const found = jobs.find(j => j.id === current?.id);
    if (current && active(current)) {
      this.update({ jobs: found ? jobs : [current,...jobs] });
      if (found && !active(found)) {
        this.stopPoll();
        this.finish(found);
      } else if (found) {
        this.update({ job: found });
      }
      return;
    }
    this.update({ jobs });
    const pending = jobs.find(active);
    if (pending) this.watch(pending.id);
  }

  watch(id: string) {
    const job = this.state.jobs.find(j => j.id === id);
    if (!job || this.closed) return;
    if (job.state === 'completed') return this.show(job.reviewId);
    if (!active(job) || ['submitting','cancelling'].includes(this.state.status)) return;
    this.stopPoll();
    ++this.intent;
    this.update({ job, confirmed: false, draft: undefined, status: job.state });
    this.schedule();
  }

  get canStart() {
    return !this.closed && this.state.jobsReady && !this.state.jobs.some(active) && this.state.listStatus !== 'loading';
  }

  async show(id: string) {
    if (!reviewId.test(id)) return;
    const version = ++this.resultVersion;
    this.update({ selected: id, result: undefined, resultStatus: 'loading' });
    try {
      const result = await this.request<Result>(base + '/' + id);
      validateResult(result,id,this.selection,this.state.pack);
      const draft = this.submitted?.draft;
      if (draft && this.state.jobs.some(j => j.id === this.submitted?.id && j.reviewId === id)) {
        const c = result.claims[0], expected = draft.claims[0];
        check(result.question === draft.question && result.claims.length === 1 && c.id === expected.id &&
          c.relation === expected.relation && c.requiredColor === expected.requiredColor &&
          c.requiredVisible === expected.requiredVisible && same(c.frames,expected.frames));
      }
      if (version === this.resultVersion) this.update({ result, resultStatus: '' });
    } catch (error) {
      if (version === this.resultVersion) this.update({ resultStatus: errorCode(error) });
    }
  }

  edit() {
    if (active(this.state.job) || this.state.status === 'submitting') return;
    ++this.intent;
    this.update({ draft: undefined, confirmed: false, status: 'edited' });
  }

  async prepare(question: string, claim: Input) {
    const { pack, busy, job } = this.state;
    if (!pack?.canExecute || busy || active(job) || !this.canStart) return;
    const version = ++this.intent;
    this.update({ busy: true, confirmed: false, draft: undefined, job: undefined, status: 'loading' });
    try {
      const draft = await this.request<Draft>(base + '/drafts','POST',
        { packageId: pack.id, targetKey: pack.targetKey, question, claims: [claim] });
      validateSpec(draft,this.selection,pack);
      const c = draft.claims[0];
      check(hash.test(draft.submissionKey) && hash.test(draft.revision) && draft.id === 'ad-' + draft.revision && draft.state === 'awaiting-confirmation' &&
        Number.isSafeInteger(draft.expiresAtMs) && typeof draft.limitation === 'string' && !!draft.limitation &&
        draft.question === question && draft.claims.length === 1 && c.relation === claim.relation &&
        c.requiredColor === claim.requiredColor && c.requiredVisible === claim.requiredVisible && same(c.frames,claim.frames));
      if (version === this.intent) this.update({ draft, status: 'prepared' });
    } catch (error) {
      if (version === this.intent) this.update({ status: errorCode(error) });
    } finally { this.update({ busy: false }); }
  }

  async confirm() {
    const { draft, busy, confirmed } = this.state;
    if (!draft || busy || confirmed || !this.canStart) return;
    const version = this.intent;
    this.update({ busy: true, status: 'loading' });
    try {
      const reply = await this.request<{id:string; revision:string; state:string}>(
        base + '/drafts/' + draft.id + '/confirm','POST',{ revision: draft.revision });
      check(reply.id === draft.id && reply.revision === draft.revision && reply.state === 'confirmed');
      if (version === this.intent) this.update({ confirmed: true, status: 'confirmed' });
    } catch (error) {
      if (version === this.intent) this.update({ draft: undefined, status: errorCode(error) });
    } finally { this.update({ busy: false }); }
  }

  async execute() {
    const { draft, confirmed, busy, job } = this.state;
    if (!draft || !confirmed || busy || active(job) || !this.canStart) return;
    ++this.jobVersion;
    const submission = ++this.submission;
    this.submitted = undefined;
    this.autoOpenVersion = ++this.resultVersion;
    this.update({ busy: true, status: 'submitting', result: undefined, selected: undefined, resultStatus: '' });
    try {
      const next = await this.request<Job>(base + '/drafts/' + draft.id + '/execute','POST',{ revision: draft.revision });
      if (this.closed || submission !== this.submission) return;
      validateJob(next,this.selection.id);
      this.submitted = { id: next.id, draft };
      this.receive(next);
    } catch (error) {
      if (this.closed || submission !== this.submission) return;
      this.update({ status: errorCode(error), confirmed: false, draft: undefined, jobsReady: false });
      void this.loadRows();
    } finally { if (submission === this.submission) this.update({ busy: false }); }
  }

  private receive(job: Job, expected?: string) {
    if (this.closed) return;
    validateJob(job,this.selection.id);
    check(!expected || job.id === expected);
    if (job.error === 'review-forbidden') return this.revoke();
    if (!expected || !active(job)) ++this.jobVersion;
    const jobs = this.state.jobs.some(j => j.id === job.id)
      ? this.state.jobs.map(j => j.id === job.id ? job : j) : [job,...this.state.jobs];
    this.update({ jobs, job, confirmed: false, draft: undefined, status: job.state });
    if (active(job)) this.schedule();
    else {
      this.finish(job);
      if (job.state === 'completed') void this.loadRows();
    }
  }

  private finish(job: Job) {
    this.update({ job, status: job.state === 'failed' ? job.error || 'failed' : job.state });
    if (job.state === 'completed') {
      if (this.autoOpenVersion === this.resultVersion) void this.show(job.reviewId);
    }
    const pending = this.state.jobs.find(active);
    if (pending) this.watch(pending.id);
  }

  private schedule() {
    this.timer = setTimeout(() => { this.timer = undefined; void this.poll(); },250);
  }

  private stopPoll() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pollRequest?.abort();
    this.pollRequest = undefined;
  }

  private async poll() {
    const job = this.state.job;
    if (!job || !active(job) || this.pollRequest || this.timer !== undefined || this.state.status === 'cancelling') return;
    const controller = this.pollRequest = new AbortController();
    try {
      const next = await this.request<Job>(base + '/jobs/' + job.id,'GET',undefined,controller);
      if (!controller.signal.aborted) this.receive(next,job.id);
    } catch (error) {
      if (!controller.signal.aborted) this.jobError(error);
    } finally { if (this.pollRequest === controller) this.pollRequest = undefined; }
  }

  private jobError(error: unknown) {
    const status = errorCode(error);
    if (['review-job-expired','review-job-unavailable'].includes(status)) {
      ++this.jobVersion;
      this.update({ jobs: this.state.jobs.filter(j => j.id !== this.state.job?.id), job: undefined, jobsReady: false });
      void this.loadRows();
    }
    this.update({ status });
  }

  async cancel() {
    const { job, busy } = this.state;
    if (!job?.canCancel || !active(job) || busy) return;
    ++this.jobVersion;
    this.stopPoll();
    this.update({ busy: true, status: 'cancelling' });
    try {
      this.receive(await this.request<Job>(base + '/jobs/' + job.id,'DELETE'),job.id);
    } catch (error) { this.jobError(error); }
    finally { this.update({ busy: false }); }
  }

  async refresh() {
    await Promise.all([this.loadRows(),this.poll()]);
  }
}
