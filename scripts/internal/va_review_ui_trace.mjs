// 파일 용도: 두 VA 검토 HTTP 검사에서 브라우저 조작, 응답, 화면과 배치 증거를 수집한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const requiredListeners = [
  'console',
  'request',
  'response',
  'requestfinished',
  'requestfailed',
  'weberror',
  'page',
  'serviceworker',
  'close',
];

function safe(v) {
  if (typeof v === 'string') {
    return v.replace(/(?:Bearer\s+)[^\s"']+/gi, 'Bearer [redacted]').replace(
      /(?:rtsp|rtsps|file):\/\/[^\s"<>]+/g,
      '[private-source-url]',
    ).replace(/\/(?:Users|private)\/[^\s"<>]+/g, '[local-path]');
  }
  if (Array.isArray(v)) return v.map(safe);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([key, value]) => {
        const sensitive = /password|cookie|token|authorization|secret|apiKey/i.test(key);
        return [key, sensitive ? '[redacted]' : safe(value)];
      }),
    );
  }
  return v;
}

// 같은 실행에서 브라우저를 다시 열어도 페이지와 worker 식별자는 겹치지 않는다.
function objectIds(prefix) {
  const ids = new WeakMap();
  let count = 0;
  return (object) => {
    if (!object) return 'UNKNOWN';
    if (!ids.has(object)) ids.set(object, prefix + ++count);
    return ids.get(object);
  };
}

// 두 검토 화면 모두 실제 운영 헤더로 테마를 바꾼 뒤 렌더링된 상태를 확인한다.
export async function setReviewViewport(page, width, theme) {
  await page.setViewportSize({ width, height: 900 });
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.locator('header.app-chrome #themeToggleBtn').click();
  }
  await page.locator('html[data-theme="' + theme + '"]').waitFor({ state: 'attached' });
}

// viewer는 운영 화면 진입이 거부되고, 소스가 없는 운영자는 조회가 끝나면 빈 목록을 본다.
export async function reviewAccessSettled(page, response, viewer) {
  if (viewer) return response?.status() === 403;
  if (response?.status() !== 200) return false;
  await page.locator('#opsEvidenceStatus').filter({ hasText: '조회 가능한 카메라가 없습니다.' }).waitFor();
  return await page.locator('#opsEvidenceChannel option').count() === 0;
}

export function recorder(out, label, capture) {
  fs.mkdirSync(out, { mode: 0o700 });
  const documents = new WeakMap(), requestPages = new WeakMap();
  const trace = [],
    network = [],
    checks = [],
    pending = new Set(),
    attached = new WeakSet(),
    requestsByObject = new WeakMap();
  let current = 'setup', seq = 0, eventSeq = 0, requests = 0;
  const data = {
    schema: 'visual-console-evidence.v1',
    runId: crypto.randomUUID(),
    sourceIdentity: null,
    contexts: [],
    console: [],
    networkEvents: [],
    requests: [],
    webErrors: [],
    collectorErrors: [],
    checks,
    closed: false,
    pendingCount: 0,
  };
  // 상세 파일도 같은 실행의 비공개 출력 디렉터리에만 기록한다.
  const writeJson = (name, value) => {
    fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  };
  const write = () => {
    data.pendingCount = pending.size;
    writeJson('browser-evidence.json', safe({label, trace, network, console: data.console, checks, collection: data}));
  };
  const event = (e) => {
    trace.push(safe({ at: new Date().toISOString(), caseId: current, ...e }));
  };
  const pageId = objectIds('page-');
  const workerId = objectIds('worker-');
  const issue = (where, error, c) => {
    data.collectorErrors.push({
      id: 'collector-' + (++eventSeq),
      where,
      contextId: c?.id || 'UNKNOWN',
      message: String(error?.message || error),
      at: Date.now(),
    });
  };
  const base = (c, type) => ({
    id: 'event-' + (++eventSeq),
    type,
    observedAt: Date.now(),
    timestampSource: 'collector receipt clock; not browser timestamp',
    contextId: c.id,
    caseId: c.caseId,
    traceId: c.traceId,
    afterTraceStop: c.traceStopped,
  });
  const netIdentity = (request) => {
    let page = null, worker = null, frameError = null;
    worker = request.serviceWorker();
    if (!worker) {
      try {
        page = request.frame().page();
      } catch (e) {
        frameError = String(e.message);
      }
    }
    return {
      pageId: pageId(page),
      workerId: workerId(worker),
      frameUnavailable: frameError,
      resourceType: request.resourceType(),
      navigation: request.isNavigationRequest(),
    };
  };
  const requestFor = (request) => {
    const r = requestsByObject.get(request);
    if (!r) throw Error('Request event missing before response/terminal event');
    return r;
  };
  async function attachContext(ctx) {
    if (attached.has(ctx)) throw Error('Context collector already installed');
    const c = {
      id: 'context-' + (data.contexts.length + 1),
      caseId: 'UNKNOWN',
      origin: null,
      traceId: 'UNKNOWN',
      traceFile: null,
      traceSha256: null,
      requestedPrincipal: null,
      observedPrincipal: null,
      observations: {},
      listeners: [],
      listenersReady: false,
      pagesAtRegistration: ctx.pages().length,
      observed: {},
      traceStarted: false,
      traceStopped: false,
      preparedClose: false,
      closed: false,
      drained: false,
    };
    attached.add(ctx);
    data.contexts.push(c);
    const on = (name, fn) => {
      ctx.on(name, (arg) => {
        c.observed[name] = (c.observed[name] || 0) + 1;
        try {
          return fn(arg);
        } catch (e) {
          issue(name, e, c);
        }
      });
      c.listeners.push(name);
    };
    try {
      on('console', (m) => {
        const row = {
          ...base(c, 'console'),
          type: m.type(),
          text: m.text(),
          timestamp: m.timestamp(),
          timestampSource: 'ConsoleMessage.timestamp() epoch milliseconds',
          location: m.location(),
          pageId: pageId(m.page()),
          workerId: workerId(m.worker()),
        };
        data.console.push(safe(row));
      });
      on('weberror', (e) => {
        data.webErrors.push(
          safe({
            ...base(c, 'weberror'),
            message: e.error().message,
            location: e.location(),
            pageId: pageId(e.page()),
            timestamp: 'UNKNOWN',
            timestampSource: 'WebError has no timestamp API',
          }),
        );
      });
      on('request', (q) => {
        const row = {
          ...base(c, 'request'),
          id: 'request-' + (++requests),
          url: q.url(),
          method: q.method(),
          ...netIdentity(q),
          startedAt: Date.now(),
          startedAtSource: 'request event collector clock',
          status: null,
          finished: false,
          failure: null,
        };
        try {
          const frame = q.frame(), page = frame.page();
          requestPages.set(q, page);
          if (row.navigation && frame === page.mainFrame()) documents.set(page, row.id);
          row.documentRequest = documents.get(page) ?? null;
          row.mainFrame = frame === page.mainFrame();
        } catch {
          row.documentRequest = null;
          row.mainFrame = false;
        }
        requestsByObject.set(q, row);
        data.requests.push(row);
        data.networkEvents.push({ ...row, requestId: row.id });
      });
      on('response', (r) => {
        const q = requestFor(r.request());
        q.status = r.status();
        q.responseAt = Date.now();
        q.timing = r.request().timing();
        const row = {
          ...base(c, 'response'),
          requestId: q.id,
          url: r.url(),
          method: q.method,
          status: r.status(),
          pageId: q.pageId,
          workerId: q.workerId,
        };
        data.networkEvents.push(row);
        const u = new URL(r.url());
        const legacy = {
          caseId: q.caseId,
          at: new Date().toISOString(),
          requestId: q.id,
          contextId: c.id,
          method: q.method,
          url: u.pathname + u.search,
          status: q.status,
        };
        network.push(legacy);
        const type = r.headers()['content-type'] || '';
        q.responseType = type;
        legacy.contentType = type;
        legacy.range = r.headers()['content-range'];
        const noBody = q.method === 'HEAD' || [204, 205, 304].includes(q.status);
        const json = type.includes('json') &&
          (q.status >= 400 || u.pathname.startsWith('/ops/api/recordings') || u.pathname === '/auth/whoami' ||
            u.pathname === '/auth/session');
        const required = !noBody && (json || q.status >= 400);
        q.bodyEvidence = {
          required,
          status: required ? 'READING' : noBody ? 'NO_BODY_BY_PROTOCOL' : 'NOT_REQUESTED',
        };

        if (!required) return;
        const ev = q.bodyEvidence;
        ev.startedAt = Date.now();
        // 응답 콜백에서 본문을 읽기 시작하고 같은 요청 객체에 연결한다.
        const rq = r.request(), p = requestPages.get(rq);
        let timer;
        const read = async () => {
          try {
            const bytes = await Promise.race([
              r.body(),
              new Promise((_, reject) => {
                timer = setTimeout(() => reject(Error('BODY_READ_DEADLINE')), 9000);
              }),
            ]);
            if (json) {
              let parsed;
              try {
                parsed = JSON.parse(bytes.toString('utf8'));
              } catch {
                throw Error('INVALID_REQUIRED_JSON');
              }
              q.body = safe(parsed);
              legacy.body = q.body;
            } else {
              q.bodyText = safe(bytes.toString('utf8'));
              legacy.bodyText = q.bodyText;
            }
            ev.status = 'CAPTURED';
            ev.bytes = bytes.length;
          } catch (error) {
            ev.status = 'FAILED';
            ev.originalError = String(error.message ?? error);
            ev.documentAtFailure = p ? documents.get(p) : null;
            ev.kind = q.failure
              ? 'REQUEST_FAILED'
              : ev.documentAtFailure && q.documentRequest && ev.documentAtFailure !== q.documentRequest
              ? 'NAVIGATION_OVERLAP'
              : /No resource with given identifier/.test(ev.originalError)
              ? 'RESOURCE_UNAVAILABLE'
              : 'BODY_READ_ERROR';
            issue('response-body', error, c);
            Object.assign(data.collectorErrors.at(-1), {
              requestId: q.id,
              method: q.method,
              url: q.url,
              httpStatus: q.status,
              documentRequest: q.documentRequest,
              classification: ev.kind,
            });
          } finally {
            clearTimeout(timer);
            ev.endedAt = Date.now();
          }
        };
        const task = read().finally(() => pending.delete(task));
        pending.add(task);
      });
      on('requestfinished', (q) => {
        const r = requestFor(q);
        r.finished = true;
        r.finishedAt = Date.now();
        r.timing = q.timing();
        data.networkEvents.push({
          ...base(c, 'requestfinished'),
          requestId: r.id,
          url: r.url,
          method: r.method,
          status: r.status,
          pageId: r.pageId,
          workerId: r.workerId,
        });
      });
      on('requestfailed', (q) => {
        const r = requestFor(q);
        r.failure = q.failure()?.errorText || 'UNKNOWN';
        r.finishedAt = Date.now();
        data.networkEvents.push({
          ...base(c, 'requestfailed'),
          requestId: r.id,
          url: r.url,
          method: r.method,
          failure: r.failure,
          pageId: r.pageId,
          workerId: r.workerId,
        });
      });
      on('page', (p) => {
        pageId(p);
        p.on('worker', workerId);
      });
      on('serviceworker', workerId);
      on('close', () => {
        c.closed = true;
      });
      c.listenersReady = requiredListeners.every((n) => c.listeners.includes(n));
      await ctx.exposeBinding(
        '__remainingUiEvent',
        (source, e) =>
          event({
            contextId: c.id,
            pageId: pageId(source.page),
            caseId: c.caseId,
            principal: ctx.__visualRole || c.requestedPrincipal,
            ...e,
          }),
      );
      await ctx.addInitScript(() => {
        for (const type of ['click', 'change', 'input', 'focusin']) {
          document.addEventListener(type, (e) => {
            let t = e.target;
            if (
              !(t instanceof HTMLElement) || t.closest('form[action="/login"]') ||
              t.matches('input[type=password],input[name=username]')
            ) return;
            let r = t.getBoundingClientRect();
            window.__remainingUiEvent({
              type,
              route: location.pathname,
              id: t.id || null,
              tag: t.tagName,
              text: t.innerText?.slice(0, 180),
              value: ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) ? t.value : undefined,
              visible: r.width > 0 && r.height > 0,
              enabled: !t.disabled,
              rect: { x: r.x, y: r.y, width: r.width, height: r.height },
            }).catch(() => {});
          }, true);
        }
      });
    } catch (e) {
      c.listenersReady = false;
      issue('listener-registration', e, c);
      throw e;
    }
  }
  async function drain() {
    while (pending.size) await Promise.all([...pending]);
  }

  async function attachBrowser(browser) {
    const original = browser.newContext.bind(browser);
    browser.newContext = async (...args) => {
      const ctx = await original(...args);
      await attachContext(ctx);
      return ctx;
    };
    event({ type: 'browser', version: browser.version() });
  }
  async function mark(page, id, ok = true, oracle = {}) {
    current = id;
    let dom;
    try {
      dom = await page.evaluate(() => ({
        route: location.pathname,
        title: document.title,
        text: document.body.innerText.slice(-45000),
        viewport: { width: innerWidth, height: innerHeight },
        scrollWidth: document.documentElement.scrollWidth,
        theme: document.documentElement.dataset.theme,
        focus: document.activeElement?.id,
      }));
    } catch (e) {
      dom = { error: e.message };
    }
    const name = String(++seq).padStart(3, '0') + '-' + id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100) +
      '.png';
    let screenshot;
    try {
      screenshot = await capture(page, name);
    } catch (e) {
      screenshot = { error: e.message };
    }
    checks.push(
      safe({
        id,
        status: ok ? 'PASS' : 'FAIL',
        oracle,
        principal: page.context().__visualRole || null,
        dom,
        screenshot,
      }),
    );
    write();
  }

  async function matrix(page, selector, id) {
    const rows = [];
    for (const width of [320, 390, 760, 1180, 1440]) {
      for (const theme of ['light', 'dark']) {
        current = id + '-' + width + '-' + theme;
        await setReviewViewport(page, width, theme);
        const panel = page.locator(selector);
        await panel.scrollIntoViewIfNeeded();
        const geometry = await panel.evaluate((e) => ({
          panel: { x: e.getBoundingClientRect().x, width: e.getBoundingClientRect().width },
          documentWidth: document.documentElement.scrollWidth,
          viewport: innerWidth,
          controls: [...e.querySelectorAll('button,input,select,video,img')].map((x) => {
            const r = x.getBoundingClientRect(), s = getComputedStyle(x);
            return {
              id: x.id,
              tag: x.tagName,
              width: r.width,
              left: r.left,
              right: r.right,
              display: s.display,
              visibility: s.visibility,
              color: s.color,
              background: s.backgroundColor,
              label: x.getAttribute('aria-label') || x.labels?.[0]?.innerText || x.innerText?.slice(0, 80),
              disabled: x.disabled,
            };
          }),
        }));
        const name = current + '.png';
        const shot = await capture(panel, name);
        rows.push({ width, theme, geometry, ...shot });
        await mark(page, current, geometry.documentWidth <= width + 1, { geometry });
        if (geometry.documentWidth > width + 1) throw Error('horizontal overflow ' + current);
      }
    }
    writeJson(id + '-matrix.json', rows);
    return rows;
  }

  async function close() {
    await drain();
    data.closed = true;
    write();
    writeJson('console-events.json', safe({
      runId: data.runId,
      contexts: data.contexts,
      events: data.console,
      webErrors: data.webErrors,
      collectorErrors: data.collectorErrors,
    }));
    writeJson('network-events.json', safe({
      runId: data.runId,
      events: data.networkEvents,
      requests: data.requests,
    }));
  }

  return { attachBrowser, mark, matrix, close };
}
