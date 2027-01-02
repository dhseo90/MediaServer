// 파일 용도: 클라이언트 접근 요청과 viewer shell JavaScript controller를 조립한다.
#include "ingress/product_ui_page_scripts.h"

#include <sstream>
#include <string>

namespace ingress {

void AppendClientAccessRequestScript(std::ostringstream& out) {
    out << R"REQUESTSCRIPT(  <script>
    const { requestJson } = window.MediaServerUi;
    const form = document.querySelector('#request-form');
    const message = document.querySelector('#message');
    const submit = form.querySelector('button[type="submit"]');
    function showResult(text, failed, requestId = '') {
      message.setAttribute('role', failed ? 'alert' : 'status');
      message.classList.toggle('error', failed);
      message.replaceChildren();
      if (requestId) {
        const reference = document.createElement('span');
        reference.setAttribute('data-i18n-skip', '');
        reference.textContent = requestId + ' · ';
        message.append(reference);
      }
      message.append(document.createTextNode(text));
      message.hidden = false;
      message.focus();
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const data = Object.fromEntries(new FormData(form));
      submit.disabled = true;
      form.setAttribute('aria-busy', 'true');
      try {
        const result = await requestJson('/client/api/access-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: data.username.trim(), displayName: data.displayName.trim(),
            contact: data.contact.trim(), viewId: data.viewId.trim(), reason: data.reason.trim()
          })
        });
        const request = result.accessRequest;
        if (result.status !== 'pending' || request?.status !== 'pending' || !request.requestId) throw new Error('pending request missing');
        form.reset();
        showResult('승인 대기 중입니다. 승인 전에는 로그인/채널 접근이 열리지 않습니다. 관리자가 승인하면 초대 링크로 비밀번호를 설정하세요.', false, request.requestId);
      } catch {
        showResult('요청을 제출하지 못했습니다. 입력을 확인하고 다시 시도하세요.', true);
      } finally {
        form.removeAttribute('aria-busy');
        submit.disabled = false;
      }
    });
  </script>
)REQUESTSCRIPT";
}

void AppendClientShellScript(std::ostringstream& out) {
    out << R"CLIENTSCRIPT(  <script>
    const activePage = document.body?.dataset?.clientActive || 'dashboard';
    const detail = document.querySelector('#detail');
    const clientHashParams = () => new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const isPreviewMode = document.body?.dataset?.clientPreview === 'true';
    const { escapeHtml, display, numberValue, requestJson, applyPrincipalVisibility, showToast, currentLanguage, translateText } = window.MediaServerUi;
    const ms = value => value === null || value === undefined ? '미제공' : `${Math.max(0, Math.round(Number(value)))}ms`;
    const formatTime = value => {
      if (value === null || value === undefined || value === '') return '미제공';
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return '미제공';
      if (numeric > 1000000000000) return new Date(numeric).toLocaleString();
      return `${Math.round(numeric)}ms`;
    };
    const statusChip = value => {
      const normalized = String(value);
      const text = display(value);
      const cls = ['stale', 'offline', 'disconnected', 'warning'].includes(normalized) ? ' warn' :
        ['unavailable', 'failed', 'error'].includes(normalized) ? ' bad' :
        ['info', 'connecting'].includes(normalized) ? ' info' : '';
      const label = ({
        warning: '경고',
        info: '확인 중',
        normal: '정상',
        stale: '지연',
        offline: '오프라인',
        disconnected: '연결 끊김',
        unavailable: '미제공',
        connected: '연결됨',
        connecting: '연결 중',
        receiving: '수신 중',
        fresh: '정상',
        live: '라이브',
        metadata: '메타데이터'
      })[normalized] || text;
      return `<span class="chip${cls}">${escapeHtml(label)}</span>`;
    };
    const clientStatusLabel = value => ({
      offline: '오프라인',
      connecting: '연결 중',
      connected: '연결됨',
      completed: '연결됨',
      live: '라이브',
      metadata: '메타데이터',
      'metadata-error': '메타데이터 오류',
      disconnected: '연결 끊김',
      failed: '실패',
      error: '오류',
      closed: '닫힘',
      stale: '지연',
      fresh: '정상',
      receiving: '수신 중',
      normal: '정상',
      warning: '경고',
      unavailable: '미제공'
    })[String(value)] || display(value);
    const clientHealthSummaryLabel = value => ({
      offline: '신호 없음',
      'waiting-signal': '신호 확인 중',
      receiving: '영상 수신 중',
      'video-delay': '영상 지연 확인',
      'metadata-delay': '메타데이터 지연 확인',
      'video-and-metadata-delay': '영상/메타데이터 지연 확인'
    })[String(value)] || display(value);
    const emptyState = (title, message, actionHref = '', actionLabel = '') => `
      <div class="empty">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${actionHref ? `<div class="actions"><a class="button button-secondary" href="${escapeHtml(actionHref)}">${escapeHtml(actionLabel)}</a></div>` : ''}
      </div>
    `;
    async function copyClientText(text) {
      const value = String(text || '').trim();
      if (!value) throw new Error('복사할 상태가 없습니다.');
      const copyByEvent = () => {
        let copied = false;
        const handler = event => {
          if (!event.clipboardData) return;
          event.clipboardData.setData('text/plain', value);
          event.preventDefault();
          copied = true;
        };
        document.addEventListener('copy', handler, true);
        try {
          return document.execCommand('copy') && copied;
        } finally {
          document.removeEventListener('copy', handler, true);
        }
      };
      const copyByTextarea = () => {
        const area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.left = '-1000px';
        area.style.top = '0';
        document.body.appendChild(area);
        area.focus();
        area.select();
        try {
          return document.execCommand('copy');
        } finally {
          area.remove();
        }
      };
      if (copyByEvent()) return;
      if (copyByTextarea()) return;
      let clipboardError = null;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(value);
          return;
        } catch (error) {
          clipboardError = error;
        }
      }
      throw clipboardError || new Error('copy command rejected');
    }
    const clientUiText = (ko, en) => {
      try {
        return currentLanguage && currentLanguage() === 'en' ? en : ko;
      } catch (_) {
        return ko;
      }
    };
    const clientDynamicText = value => {
      const raw = String(value ?? '');
      try {
        return translateText ? translateText(raw) : raw;
      } catch (_) {
        return raw;
      }
    };
    function clearClientClipboardFallback(root = detail) {
      root?.querySelector('[data-client-copy-fallback]')?.remove();
    }
    function showClientClipboardFallback(text, root = detail) {
      const value = String(text || '').trim();
      if (!root || !value) return;
      clearClientClipboardFallback(root);
      const box = document.createElement('div');
      box.className = 'clipboard-fallback';
      box.dataset.clientCopyFallback = 'true';
      box.innerHTML = `
        <div>
          <strong>${escapeHtml(clientUiText('수동 복사용 텍스트', 'Manual copy text'))}</strong>
          <p>${escapeHtml(clientUiText('아래 텍스트를 선택해 직접 복사하세요.', 'Select the text below and copy it manually.'))}</p>
        </div>
        <textarea readonly aria-label="${escapeHtml(clientUiText('수동 복사용 텍스트', 'Manual copy text'))}"></textarea>
        <button type="button" class="ghost" data-clipboard-fallback-close>${escapeHtml(clientUiText('닫기', 'Close'))}</button>
      `;
      const area = box.querySelector('textarea');
      area.value = value;
      box.querySelector('[data-clipboard-fallback-close]')?.addEventListener('click', () => box.remove());
      root.appendChild(box);
      try {
        area.focus({ preventScroll: false });
      } catch (_) {
        area.focus();
      }
      area.select();
    }
    const clientEventSummaryText = (events = {}) => {
      const lines = ['이벤트 요약'];
      if (events.provided === false) lines.push('이벤트 미제공');
      const counts = Array.isArray(events.countsByType) ? events.countsByType : [];
      if (counts.length > 0) {
        lines.push(`유형: ${counts.map(item => `${item.eventType || 'event'} ${display(item.count)}`).join(', ')}`);
      } else if (events.provided !== false) {
        lines.push('유형: 최근 이벤트 없음');
      }
      lines.push(`경고: ${events.provided === false ? '미제공' : events.warning ? '있음' : '없음'}`);
      const recent = Array.isArray(events.recent) ? events.recent.slice(0, 3) : [];
      if (recent.length > 0) {
        for (const item of recent) {
          const name = item.scenarioName || item.className || item.eventType || '이벤트';
          lines.push(`최근: ${name} / ${item.eventType || 'event'} / ${item.status || '미제공'} / ${formatTime(item.updateTime || item.startTime)}`);
        }
      } else if (events.provided !== false) {
        lines.push('최근: 없음');
      }
      const digestItems = Array.isArray(events.incidentDigest?.digestItems) ? events.incidentDigest.digestItems.slice(0, 3) : [];
      for (const item of digestItems) {
        lines.push(`요약: ${item.summaryText || 'viewer-safe event summary'} / ${item.severity || 'normal'}`);
      }
      const eventDigestItems = Array.isArray(events.eventDigest?.digestItems) ? events.eventDigest.digestItems.slice(0, 3) : [];
      for (const item of eventDigestItems) {
        lines.push(`이벤트 digest: ${item.summaryText || 'viewer-safe event summary'} / ${item.severity || 'normal'} / ${item.timelineHint || 'recorded event'}`);
      }
      const resolutionDigestItems = Array.isArray(events.resolutionDigest?.digestItems) ? events.resolutionDigest.digestItems.slice(0, 3) : [];
      for (const item of resolutionDigestItems) {
        lines.push(`판정 digest: ${item.summaryText || 'viewer-safe resolution summary'} / ${item.resolutionStatus || 'review-needed'} / ${item.timelineHint || 'active resolution'}`);
      }
      const sourceStatusDigestItems = Array.isArray(events.sourceStatusDigest?.digestItems) ? events.sourceStatusDigest.digestItems.slice(0, 3) : [];
      for (const item of sourceStatusDigestItems) {
        lines.push(`소스 상태 digest: ${item.summaryText || 'viewer-safe source status summary'} / ${item.sourceStatus || 'offline'} / ${item.connectionStatus || 'disconnected'}`);
      }
      const maintenanceDigestItems = Array.isArray(events.maintenanceDigest?.digestItems) ? events.maintenanceDigest.digestItems.slice(0, 3) : [];
      for (const item of maintenanceDigestItems) {
        lines.push(`정비 digest: ${item.summaryText || 'viewer-safe maintenance summary'} / ${item.maintenanceState || 'unavailable'} / ${item.timelineHint || 'unavailable'}`);
      }
      const impactForecastItems = Array.isArray(events.clientImpactForecast?.digestItems) ? events.clientImpactForecast.digestItems.slice(0, 3) : [];
      for (const item of impactForecastItems) {
        lines.push(`영향 forecast: ${item.summaryText || 'viewer-safe client impact forecast'} / ${item.liveImpact || 'client live unchanged'} / ${item.eventDigestImpact || 'event digest unchanged'}`);
      }
      const operationsNoticeItems = Array.isArray(events.clientOperationsNotice?.noticeItems) ? events.clientOperationsNotice.noticeItems.slice(0, 3) : [];
      for (const item of operationsNoticeItems) {
        lines.push(`운영 notice: ${item.operationsStatus || 'degraded'} / ${item.timelineHint || 'degraded'}`);
      }
      const actionNoticeItems = Array.isArray(events.clientActionNoticePreview?.noticeItems) ? events.clientActionNoticePreview.noticeItems.slice(0, 3) : [];
      for (const item of actionNoticeItems) {
        lines.push(`Action notice: ${item.noticeStatus || 'degraded'} / ${item.timelineHint || 'degraded'}`);
      }
      return lines.join('\n');
    };
    const clientStatusSummaryText = (payload = {}) => {
      const view = payload.view || {};
      const health = payload.health || {};
      const analysis = payload.analysis || {};
      const connection = payload.connection || {};
      const events = payload.events || {};
      const fieldState = dashboardFieldState(health, events);
      const incident = clientIncidentStatusSummary(payload);
      return [
        `채널: ${view.displayName || view.viewId || '미제공'}`,
        `현장 상태: ${fieldState.text}`,
        `인시던트: ${incident.label}`,
        `인시던트 근거: ${incident.detail}`,
        `상태 요약: ${clientHealthSummaryLabel(health.summary || health.status)}`,
        `연결: ${clientStatusLabel(health.connectionStatus || health.status)}`,
        `영상: ${clientStatusLabel(health.videoFrameStatus || health.status)}`,
        `메타데이터: ${clientStatusLabel(health.metadataStatus)}`,
        `메타데이터 지연: ${ms(health.metadataAgeMs)}`,
        `마지막 프레임: ${ms(connection.lastFrameAgeMs ?? health.lastFrameAgeMs)}`,
        `트랙: ${display(analysis.trackCount)}`,
        `활성 이벤트: ${display(analysis.activeEventCount)}`,
        `시나리오: ${display(analysis.scenarioCount)}`
      ].join('\n');
    };
    function bindClientCopyButtons(payload, root = detail) {
      root?.querySelectorAll('[data-client-copy]').forEach(button => {
        button.__clientCopyPayload = payload;
        button.onclick = async () => {
          const mode = String(button.dataset.clientCopy || '');
          const activePayload = button.__clientCopyPayload || payload;
          const summary = mode === 'events' ? clientEventSummaryText(activePayload.events || {}) : clientStatusSummaryText(activePayload);
          const copyText = activePage === 'live' || currentLanguage() !== 'en' ? summary : summary.split('\n').map(line => {
            const split = line.indexOf(': ');
            if (split < 0) return clientDynamicText(line);
            const label = line.slice(0, split);
            const value = line.slice(split + 2);
            const labels = {
              '상태 요약': 'Status summary', '인시던트 근거': 'Incident details', '유형': 'Types', '최근': 'Recent',
              '요약': 'Summary', '소스 상태 digest': 'Channel status', '정비 digest': 'Maintenance', '판정 digest': 'Resolution',
              '영향 forecast': 'Impact forecast', '운영 notice': 'Operations notice'
            };
            return (labels[label] || clientDynamicText(label)) + ': ' + (label === '채널' ? value : clientDynamicText(value));
          }).join('\n');
          button.disabled = true;
          try {
            await copyClientText(copyText);
            if (!button.isConnected) return;
            clearClientClipboardFallback(root);
            showToast(mode === 'events' ? '이벤트 요약 복사 완료' : '상태 요약 복사 완료');
          } catch (error) {
            if (!button.isConnected) return;
            if (error.message === '복사할 상태가 없습니다.') {
              showToast(error.message, true);
            } else {
              showClientClipboardFallback(copyText, root);
              showToast('아래 텍스트를 선택해 직접 복사하세요.');
            }
          } finally {
            button.disabled = false;
          }
        };
      });
    }
    function renderClientSafeIncidentDigest(incidentDigest = {}) {
      const items = Array.isArray(incidentDigest.digestItems) ? incidentDigest.digestItems : [];
      return `<section class="client-safe-incident-digest" data-testid="client-safe-incident-digest" data-client-incident-digest="viewer-safe" aria-label="viewer-safe incident digest">
        <div class="toolbar">
          <div>
            <h3>인시던트 요약</h3>
            <p>${incidentDigest.viewerSafe === true ? '안전 요약만 표시됩니다.' : '요약 상태 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${incidentDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${incidentDigest.sourceLocatorIncluded === false ? 'info' : 'warn'}">locator ${incidentDigest.sourceLocatorIncluded === false ? '숨김' : '확인'}</span>
            <span class="chip ${incidentDigest.rawEvidenceIncluded === false ? 'info' : 'warn'}">raw ${incidentDigest.rawEvidenceIncluded === false ? '숨김' : '확인'}</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('인시던트 요약 없음', '표시할 viewer-safe digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe event summary')}</strong>
                <span>${escapeHtml(item.eventType || 'event')} · ${escapeHtml(item.status || 'recorded')} · ${escapeHtml(formatTime(item.time))}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'normal')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientSafeEventDigest(eventDigest = {}) {
      const items = Array.isArray(eventDigest.digestItems) ? eventDigest.digestItems : [];
      return `<section class="client-safe-event-digest" data-testid="client-safe-event-digest" data-client-event-digest="viewer-safe" aria-label="viewer-safe event digest" data-client-digest-schema="media-server.client.event-digest.v1">
        <div class="toolbar">
          <div>
            <h3>이벤트 digest</h3>
            <p>${eventDigest.viewerSafe === true ? '허용된 이벤트 요약만 표시됩니다.' : '이벤트 digest 상태 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${eventDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${eventDigest.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip ${eventDigest.encodedClipPathIncluded === false ? 'info' : 'warn'}">clip path ${eventDigest.encodedClipPathIncluded === false ? '숨김' : '확인'}</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('이벤트 digest 없음', '표시할 viewer-safe event digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe event summary')}</strong>
                <span>${escapeHtml(item.eventType || 'event')} · ${escapeHtml(item.status || 'recorded')} · ${escapeHtml(item.timelineHint || 'recorded event')} · ${escapeHtml(formatTime(item.time))}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'normal')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientSafeResolutionDigest(resolutionDigest = {}) {
      const items = Array.isArray(resolutionDigest.digestItems) ? resolutionDigest.digestItems : [];
      return `<section class="client-safe-resolution-digest" data-testid="client-safe-resolution-digest" data-client-resolution-digest="viewer-safe" aria-label="viewer-safe resolution digest" data-client-digest-schema="media-server.client.resolution-digest.v1">
        <div class="toolbar">
          <div>
            <h3>판정 digest</h3>
            <p>${resolutionDigest.viewerSafe === true ? '허용된 판정 상태 요약만 표시됩니다.' : '판정 digest 상태 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${resolutionDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${resolutionDigest.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip info">operator note 숨김</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('판정 digest 없음', '표시할 viewer-safe resolution digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe resolution summary')}</strong>
                <span>${escapeHtml(item.resolutionStatus || 'review-needed')} · ${escapeHtml(item.resolutionLabel || 'review needed')} · ${escapeHtml(item.timelineHint || 'active resolution')} · ${escapeHtml(formatTime(item.time))}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'normal')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientSafeSourceStatusDigest(sourceStatusDigest = {}) {
      const items = Array.isArray(sourceStatusDigest.digestItems) ? sourceStatusDigest.digestItems : [];
      return `<section class="client-safe-source-status-digest" data-testid="client-safe-source-status-digest" data-client-source-status-digest="viewer-safe" aria-label="viewer-safe source status digest" data-client-digest-schema="media-server.client.source-status-digest.v1">
        <div class="toolbar">
          <div>
            <h3>소스 상태 digest</h3>
            <p>${sourceStatusDigest.viewerSafe === true ? '허용된 소스 상태와 연결 요약만 표시됩니다.' : '소스 상태 digest 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${sourceStatusDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${sourceStatusDigest.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip info">locator 숨김</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('소스 상태 digest 없음', '표시할 viewer-safe source status digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe source status summary')}</strong>
                <span>${escapeHtml(item.sourceStatus || 'offline')} · ${escapeHtml(item.connectionStatus || 'disconnected')} · video ${escapeHtml(item.videoFrameStatus || 'unavailable')} · metadata ${escapeHtml(item.metadataStatus || 'unavailable')} · ${escapeHtml(item.timelineHint || 'source unavailable')}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'attention')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientSafeMaintenanceDigest(maintenanceDigest = {}) {
      const items = Array.isArray(maintenanceDigest.digestItems) ? maintenanceDigest.digestItems : [];
      return `<section class="client-safe-maintenance-digest" data-testid="client-safe-maintenance-digest" data-client-maintenance-digest="viewer-safe" aria-label="viewer-safe maintenance digest" data-client-digest-schema="media-server.client.v340-maintenance-digest.v1">
        <div class="toolbar">
          <div>
            <h3>정비 상태 digest</h3>
            <p>${maintenanceDigest.viewerSafe === true ? '정비/복구/미제공 요약만 표시됩니다.' : '정비 상태 digest 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${maintenanceDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${maintenanceDigest.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip info">raw 숨김</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('정비 상태 digest 없음', '표시할 viewer-safe maintenance digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe maintenance summary')}</strong>
                <span>${escapeHtml(item.maintenanceState || 'unavailable')} · ${escapeHtml(item.timelineHint || 'unavailable')}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'attention')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientOperationsNotice(clientOperationsNotice = {}) {
      const items = Array.isArray(clientOperationsNotice.noticeItems) ? clientOperationsNotice.noticeItems : [];
      return `<section class="client-operations-notice" data-testid="client-operations-notice" data-client-operations-notice="viewer-safe" aria-label="viewer-safe operations notice" data-client-digest-schema="media-server.client.v350-operations-notice.v1">
        <div class="toolbar">
          <div>
            <h3>운영 notice</h3>
            <p>${clientOperationsNotice.viewerSafe === true ? '운영 상태와 timeline hint만 표시됩니다.' : '운영 notice 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${clientOperationsNotice.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${clientOperationsNotice.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip info">status/timeline only</span>
          </div>
        </div>
        <div class="client-operations-notice-list">
          ${items.length === 0
            ? emptyState('운영 notice 없음', '표시할 viewer-safe operations notice가 없습니다.')
            : items.map(item => `<article class="client-operations-notice-item">
              <strong>${escapeHtml(item.operationsStatus || 'degraded')}</strong>
              <span>${escapeHtml(item.timelineHint || 'degraded')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientActionNoticePreview(clientActionNoticePreview = {}) {
      const items = Array.isArray(clientActionNoticePreview.noticeItems) ? clientActionNoticePreview.noticeItems : [];
      const allowedStatus = value => ['maintenance', 'degraded', 'recovering', 'available'].includes(String(value || '')) ? String(value || '') : 'degraded';
      return `<section class="client-action-notice-preview" data-testid="client-action-notice-preview" data-client-action-notice-preview="viewer-safe" aria-label="viewer-safe action notice preview" data-client-digest-schema="media-server.client.v380-action-notice-preview.v1">
        <div class="toolbar">
          <div>
            <h3>Action notice</h3>
            <p>${clientActionNoticePreview.viewerSafe === true ? '상태와 일정만 표시됩니다.' : '상태 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${clientActionNoticePreview.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${clientActionNoticePreview.previewOnly === true ? 'info' : 'warn'}">preview</span>
            <span class="chip info">status/timeline</span>
          </div>
        </div>
        <div class="client-action-notice-list">
          ${items.length === 0
            ? emptyState('Action notice 없음', '표시할 viewer-safe action notice가 없습니다.')
            : items.map(item => `<article class="client-action-notice-item">
              <div>
                <strong>${escapeHtml(item.viewerSafeTitle || 'Action notice')}</strong>
                <span>${escapeHtml(item.viewerSafeBody || 'Service status is being reviewed.')}</span>
              </div>
              <small>${escapeHtml(allowedStatus(item.noticeStatus))} · ${escapeHtml(item.timelineHint || allowedStatus(item.noticeStatus))}</small>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientImpactForecast(clientImpactForecast = {}) {
      const items = Array.isArray(clientImpactForecast.digestItems) ? clientImpactForecast.digestItems : [];
      return `<section class="client-impact-forecast" data-testid="client-impact-forecast" data-client-impact-forecast="viewer-safe" aria-label="viewer-safe client impact forecast" data-client-digest-schema="media-server.client.v350-impact-forecast.v1">
        <div class="toolbar">
          <div>
            <h3>영향 forecast</h3>
            <p>${clientImpactForecast.viewerSafe === true ? 'source/view/command plan 영향이 안전 요약으로 표시됩니다.' : '영향 forecast 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${clientImpactForecast.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${clientImpactForecast.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip info">command detail 숨김</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('영향 forecast 없음', '표시할 viewer-safe client impact forecast가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.summaryText || 'viewer-safe client impact forecast')}</strong>
                <span>${escapeHtml(item.sourceImpact || 'source impact unavailable')} · ${escapeHtml(item.viewImpact || 'view impact unavailable')} · ${escapeHtml(item.commandPlanImpact || 'command plan impact pending')}</span>
                <span>${escapeHtml(item.liveImpact || 'client live unchanged')} · ${escapeHtml(item.dashboardImpact || 'dashboard unchanged')} · ${escapeHtml(item.eventDigestImpact || 'event digest unchanged')} · ${escapeHtml(item.timelineHint || 'available')}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'info')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    function renderClientSafeFollowUpDigest(followUpDigest = {}) {
      const items = Array.isArray(followUpDigest.digestItems) ? followUpDigest.digestItems : [];
      return `<section class="client-safe-followup-digest" data-testid="client-safe-followup-digest" data-client-followup-digest="viewer-safe" aria-label="viewer-safe follow-up digest">
        <div class="toolbar">
          <div>
            <h3>후속 조치 요약</h3>
            <p>${followUpDigest.viewerSafe === true ? '허용된 view의 상태만 표시됩니다.' : '후속 조치 요약 확인이 필요합니다.'}</p>
          </div>
          <div class="meta">
            <span class="chip ${followUpDigest.viewerSafe === true ? 'info' : 'warn'}">viewer-safe</span>
            <span class="chip ${followUpDigest.publishedViewScoped === true ? 'info' : 'warn'}">view scope</span>
            <span class="chip ${followUpDigest.rawEvidenceIncluded === false ? 'info' : 'warn'}">raw ${followUpDigest.rawEvidenceIncluded === false ? '숨김' : '확인'}</span>
          </div>
        </div>
        <div class="client-safe-digest-list">
          ${items.length === 0
            ? emptyState('후속 조치 요약 없음', '표시할 viewer-safe follow-up digest가 없습니다.')
            : items.map(item => `<article class="client-safe-digest-item">
              <div>
                <strong>${escapeHtml(item.followUpStatus || 'recorded')}</strong>
                <span>${escapeHtml(formatTime(item.time))}</span>
              </div>
              <span class="chip ${item.severity === 'attention' ? 'warn' : 'info'}">${escapeHtml(item.severity || 'normal')}</span>
            </article>`).join('')}
        </div>
      </section>`;
    }
    applyPrincipalVisibility().catch(() => {});
    const normalizeOverlayMode = mode => {
      const raw = String(mode || '').trim().toLowerCase();
      if (!raw || ['raw', 'none', 'video', 'live'].includes(raw)) return 'raw';
      if (['va-overlay', 'va', 'overlay', 'metadata', 'server-overlay'].includes(raw)) return 'va-overlay';
      if (['va-rule', 'rule', 'varule'].includes(raw)) return 'va-rule';
      return '';
    };
    const overlayLabel = mode => ({
      raw: '원본',
      'va-overlay': 'VA 오버레이',
      'va-rule': 'VA 룰'
    })[mode] || mode || '미제공';
    const viewHasSourceTag = (view, tag) => Array.isArray(view?.sourceTags) &&
      view.sourceTags.map(item => String(item || '').toLowerCase()).includes(String(tag || '').toLowerCase());
    const sourceKindLabel = (kind, view = null) => viewHasSourceTag(view, 'onvif')
      ? 'ONVIF'
      : ({
        file: '파일',
        rtsp: 'RTSP',
        whep: '외부 WHEP',
        http: 'HTTP/HLS',
        hls: 'HTTP/HLS',
        webrtc: '발행 WebRTC'
      })[String(kind || '').toLowerCase()] || kind || '소스';
    const defaultTileRuleId = view => view?.defaultRuleId || (Array.isArray(view?.allowedRuleIds) ? view.allowedRuleIds[0] : '') || '';
    const allowedOverlayModes = view => {
      const seen = new Set();
      const out = [];
      const ruleId = defaultTileRuleId(view);
      for (const value of view?.allowedOverlayModes || []) {
        const mode = normalizeOverlayMode(value);
        if (mode === 'va-rule' && !ruleId) continue;
        if (mode && !seen.has(mode)) {
          seen.add(mode);
          out.push(mode);
        }
      }
      return out;
	    };
    const dashboardFieldState = (health = {}, events = {}) => {
      const status = String(health.status || '');
      const metadataStatus = String(health.metadataStatus || '');
      const warningLevel = String(health.warningLevel || '');
      if (events.warning) return { text: '현장 확인 필요', tone: 'warn' };
      if (warningLevel === 'warning' || ['stale', 'offline', 'disconnected', 'warning'].includes(status)) {
        if (['stale', 'warning'].includes(metadataStatus) && status === 'live') return { text: '메타데이터 지연', tone: 'warn' };
        return { text: '영상 상태 확인', tone: 'warn' };
      }
      if (warningLevel === 'info' || status === 'connecting') return { text: '신호 확인 중', tone: 'info' };
      if (['stale', 'warning'].includes(metadataStatus)) return { text: '메타데이터 지연', tone: 'warn' };
      if (status !== 'live') return { text: '신호 미제공', tone: 'bad' };
      return { text: '정상 관제 중', tone: '' };
    };
    const clientIncidentStatusSummary = (dashboardPayload = {}) => {
      const health = dashboardPayload.health || {};
      const analysis = dashboardPayload.analysis || {};
      const events = dashboardPayload.events || {};
      const recent = Array.isArray(events.recent) ? events.recent : [];
      const counts = Array.isArray(events.countsByType) ? events.countsByType : [];
      const activeCount = numberValue(analysis.activeEventCount);
      const fieldState = dashboardFieldState(health, events);
      const leadEventType = String(recent[0]?.eventType || counts[0]?.eventType || '').trim();
      if (events.provided === false) {
        return {
          label: '이벤트 미제공',
          tone: 'info',
          detail: '현재 이벤트 기록을 제공할 수 없습니다.',
          eventType: '',
          count: 0
        };
      }
      if (events.warning || activeCount > 0 || recent.length > 0) {
        const countText = activeCount > 0 ? `${activeCount}건 활성` : `${recent.length}건 최근`;
        return {
          label: events.warning ? '확인 필요' : '최근 이벤트 있음',
          tone: 'warn',
          detail: `${leadEventType || 'event'} · ${countText}`,
          eventType: leadEventType,
          count: activeCount || recent.length
        };
      }
      if (fieldState.tone === 'warn' || fieldState.tone === 'bad') {
        return {
          label: '상태 확인',
          tone: fieldState.tone,
          detail: fieldState.text,
          eventType: '',
          count: 0
        };
      }
      if (fieldState.tone === 'info') {
        return {
          label: '신호 확인 중',
          tone: 'info',
          detail: fieldState.text,
          eventType: '',
          count: 0
        };
      }
      return {
        label: '인시던트 없음',
        tone: '',
        detail: '최근 이벤트와 source health가 viewer-safe 정상 범위입니다.',
        eventType: '',
        count: 0
      };
    };
    const clientSafeStatusSummaryHtml = (dashboardPayload = {}, options = {}) => {
      const health = dashboardPayload.health || {};
      const analysis = dashboardPayload.analysis || {};
      const events = dashboardPayload.events || {};
      const incident = clientIncidentStatusSummary(dashboardPayload);
      const latest = analysis.latestEventTime ?? events.latestEventTime;
      const testId = options.testId || 'client-safe-status-summary';
      const title = options.title || 'Client-safe 상태 요약';
      return `
        <section class="events client-safe-status-summary" data-testid="${escapeHtml(testId)}" data-client-summary-contract="viewer-safe-event-source-health-incident" data-client-redaction-review="viewer-safe-no-locator-debug">
          <div class="client-incident-banner${incident.tone ? ` ${incident.tone}` : ''}">
            <div>
              <span>인시던트 상태</span>
              <strong>${escapeHtml(incident.label)}</strong>
            </div>
            <p>${escapeHtml(incident.detail)}</p>
          </div>
          <h3>${escapeHtml(title)}</h3>
          <div class="summary client-status-evidence">
            <div class="metric"><span>Source health</span><strong>${escapeHtml(clientHealthSummaryLabel(health.summary || health.status))}</strong></div>
            <div class="metric"><span>영상 신호</span><strong>${escapeHtml(clientStatusLabel(health.videoFrameStatus || health.status))}</strong></div>
            <div class="metric"><span>메타데이터</span><strong>${escapeHtml(clientStatusLabel(health.metadataStatus))}</strong></div>
            <div class="metric"><span>최근 이벤트</span><strong>${escapeHtml(formatTime(latest))}</strong></div>
          </div>
        </section>
      `;
    };
    let clientDashboardCompareFilter = localStorage.getItem('mediaServerClientDashboardCompareFilter') || 'all';
    let clientDashboardCompareSort = localStorage.getItem('mediaServerClientDashboardCompareSort') || 'priority';
    const clientDashboardPresetConfigKey = 'mediaServerClientDashboardPresetConfig.v1';
    const clientDashboardDefaultPlacePresets = [
      { key: 'road', label: '도로', weight: 80, terms: ['road', 'traffic', 'street', '도로', '차도'] },
      { key: 'park', label: '공원', weight: 40, terms: ['park', 'plaza', '공원', '광장'] },
      { key: 'indoor', label: '실내', weight: 30, terms: ['indoor', 'inside', 'room', '실내'] },
      { key: 'lobby', label: '로비', weight: 45, terms: ['lobby', 'hall', '로비', '홀'] },
      { key: 'platform', label: '승강장', weight: 70, terms: ['platform', 'station', '승강장', '역사'] },
      { key: 'entrance', label: '출입구', weight: 75, terms: ['entrance', 'gate', 'door', '출입구', '게이트'] },
      { key: 'parking', label: '주차장', weight: 55, terms: ['parking', 'garage', '주차'] }
    ];
    const clientDashboardDefaultEventPresets = [
      { key: 'line', label: '라인 통과', weight: 90, terms: ['line'] },
      { key: 'intrusion', label: '침입', weight: 95, terms: ['intrusion'] },
      { key: 'loiter', label: '배회', weight: 70, terms: ['loiter'] },
      { key: 'occupancy', label: '혼잡/점유', weight: 75, terms: ['occupancy'] },
      { key: 'entry', label: '출입', weight: 65, terms: ['enter', 'exit'] },
      { key: 'presence', label: '존재 감지', weight: 35, terms: ['presence'] }
    ];
    const normalizeClientDashboardPresetList = (items, displayText) => {
      if (!Array.isArray(items)) return [];
      return items.map(item => ({
        key: displayText(item?.key).trim(),
        label: displayText(item?.label).trim(),
        weight: Number(item?.weight || 0),
        terms: Array.isArray(item?.terms) ? item.terms.map(term => displayText(term).toLowerCase()).filter(Boolean) : []
      })).filter(item => item.key && item.label && item.terms.length > 0 && Number.isFinite(item.weight))
        .filter((item, index, list) => list.findIndex(candidate => candidate.key === item.key) === index);
    };
    const loadClientDashboardPresetConfig = displayText => {
      try {
        const parsed = JSON.parse(localStorage.getItem(clientDashboardPresetConfigKey) || '{}');
        return {
          placePresets: normalizeClientDashboardPresetList(parsed.placePresets, displayText),
          eventPresets: normalizeClientDashboardPresetList(parsed.eventPresets, displayText)
        };
      } catch {
        return { placePresets: [], eventPresets: [] };
      }
    };
    let clientDashboardPresetConfig = { placePresets: [], eventPresets: [] };
    const clientDashboardPresetPolicy = () => ({
      placePresets: [...clientDashboardPresetConfig.placePresets, ...clientDashboardDefaultPlacePresets],
      eventPresets: [...clientDashboardPresetConfig.eventPresets, ...clientDashboardDefaultEventPresets]
    });
    const saveClientDashboardPresetConfig = config => {
      if (!config) {
        localStorage.removeItem(clientDashboardPresetConfigKey);
        clientDashboardPresetConfig = { placePresets: [], eventPresets: [] };
      } else {
        localStorage.setItem(clientDashboardPresetConfigKey, JSON.stringify(config));
        clientDashboardPresetConfig = config;
      }
      detail.querySelector('#clientDashboardPresetConfigInput')?.dispatchEvent(new Event('presets-changed'));
    };
    const clientDashboardPlacePreset = payload => {
      const view = payload?.view || {};
      const raw = [
        ...(Array.isArray(view.sourceTags) ? view.sourceTags : []),
        view.ownerGroup,
        view.displayName,
        view.sourceDisplayName
      ].map(value => String(value || '').toLowerCase()).join(' ');
      const presets = clientDashboardPresetPolicy().placePresets;
      return presets.find(preset => preset.terms.some(term => raw.includes(term))) || { key: 'default', label: '기본 현장', weight: 0, terms: [] };
    };
    const clientDashboardEventPreset = eventType => {
      const normalized = String(eventType || '').toLowerCase();
      const preset = clientDashboardPresetPolicy().eventPresets.find(item => item.terms.some(term => normalized.includes(term)));
      if (preset) return { label: preset.label, weight: preset.weight };
      return { label: eventType ? String(eventType) : '이벤트', weight: 50 };
    };
    const clientDashboardComparePriority = item => {
      if (!item?.ok) return 1000;
      const payload = item.payload || {};
      const fieldState = dashboardFieldState(payload.health || {}, payload.events || {});
      const events = payload.events || {};
      const analysis = payload.analysis || {};
      const health = payload.health || {};
      const topEvent = Array.isArray(events.countsByType) && events.countsByType[0]?.eventType
        ? String(events.countsByType[0].eventType)
        : '';
      let score = fieldState.tone === 'bad' ? 900 : (fieldState.tone === 'warn' ? 700 : 100);
      score += clientDashboardPlacePreset(payload).weight;
      score += topEvent ? clientDashboardEventPreset(topEvent).weight : 0;
      score += numberValue(analysis.activeEventCount) * 20;
      score += events.warning ? 120 : 0;
      score += ['stale', 'warning'].includes(String(health.metadataStatus || '')) ? 80 : 0;
      return score;
    };
    const clientDashboardComparePreset = item => {
      if (!item?.ok) return '상태 조회 실패';
      const payload = item.payload || {};
      const events = payload.events || {};
      const analysis = payload.analysis || {};
      const topEvent = Array.isArray(events.countsByType) && events.countsByType[0]?.eventType
        ? String(events.countsByType[0].eventType)
        : '';
      const place = clientDashboardPlacePreset(payload);
      const eventPreset = clientDashboardEventPreset(topEvent);
      if (events.warning || numberValue(analysis.activeEventCount) > 0) {
        return topEvent ? `${place.label} · ${eventPreset.label} 우선 확인` : `${place.label} · 활성 이벤트 우선 확인`;
      }
      if (numberValue(analysis.scenarioCount) > 0) return `${place.label} · 시나리오 관제 중`;
      return `${place.label} 모니터링`;
    };
    const clientDashboardCompareVisibleItems = (items = []) => {
      const filtered = items.filter(item => {
        if (clientDashboardCompareFilter === 'warnings') {
          return !item.ok || dashboardFieldState(item.payload?.health || {}, item.payload?.events || {}).tone;
        }
        if (clientDashboardCompareFilter === 'events') {
          return item.ok && numberValue(item.payload?.analysis?.activeEventCount) > 0;
        }
        if (clientDashboardCompareFilter === 'live') {
          return item.ok && String(item.payload?.health?.status || '') === 'live';
        }
        return true;
      });
      return filtered.sort((left, right) => {
        if (clientDashboardCompareSort === 'name') {
          const leftName = String(left.payload?.view?.displayName || left.view?.displayName || left.view?.viewId || '');
          const rightName = String(right.payload?.view?.displayName || right.view?.displayName || right.view?.viewId || '');
          return leftName.localeCompare(rightName);
        }
        if (clientDashboardCompareSort === 'events') {
          return numberValue(right.payload?.analysis?.activeEventCount) - numberValue(left.payload?.analysis?.activeEventCount);
        }
        return clientDashboardComparePriority(right) - clientDashboardComparePriority(left);
      });
    };
    function renderDashboardCompare(items = []) {
      if (!Array.isArray(items) || items.length === 0) {
        return emptyState('비교할 채널이 없습니다', '대시보드 권한이 있는 채널이 추가되면 한 화면에서 상태를 비교할 수 있습니다.');
      }
      const visibleItems = clientDashboardCompareVisibleItems(items);
      if (visibleItems.length === 0) {
        return emptyState('필터에 맞는 채널이 없습니다', '다른 필터를 선택하면 접근 가능한 채널 상태를 다시 볼 수 있습니다.');
      }
      return `<div class="client-compare-grid">
        ${visibleItems.map(item => {
          if (!item.ok) {
            return `<article class="client-compare-card warn">
              <div class="client-compare-head">
                <strong>${escapeHtml(item.view?.displayName || item.view?.viewId || '채널')}</strong>
                <span class="chip warn">조회 실패</span>
              </div>
              <p>상태를 불러오지 못했습니다.</p>
              <p class="client-compare-preset">${escapeHtml(clientDashboardComparePreset(item))}</p>
            </article>`;
          }
          const payload = item.payload || {};
          const view = payload.view || item.view || {};
          const health = payload.health || {};
          const analysis = payload.analysis || {};
          const events = payload.events || {};
          const fieldState = dashboardFieldState(health, events);
          return `<article class="client-compare-card${fieldState.tone ? ` ${fieldState.tone}` : ''}">
            <div class="client-compare-head">
              <a href="#${escapeHtml(new URLSearchParams({view:view.viewId}).toString())}" data-i18n-skip>${escapeHtml(view.displayName || view.viewId)}</a>
              <span class="chip${fieldState.tone ? ` ${fieldState.tone}` : ''}">${escapeHtml(fieldState.text)}</span>
            </div>
            <p class="client-compare-preset">${escapeHtml(clientDashboardComparePreset(item))}</p>
            <div class="client-compare-metrics">
              <span>우선순위 ${escapeHtml(display(clientDashboardComparePriority(item)))}</span>
              <span>현장 ${escapeHtml(clientDashboardPlacePreset(payload).label)}</span>
              <span>요약 ${escapeHtml(clientHealthSummaryLabel(health.summary || health.status))}</span>
              <span>연결 ${escapeHtml(clientStatusLabel(health.connectionStatus || health.status))}</span>
              <span>지연 ${escapeHtml(ms(health.metadataAgeMs))}</span>
              <span>트랙 ${escapeHtml(display(analysis.trackCount))}</span>
              <span data-active-event-count><bdi>활성 이벤트 수</bdi> <bdi>${escapeHtml(display(analysis.activeEventCount))}</bdi></span>
            </div>
          </article>`;
        }).join('')}
      </div>`;
    }
    const clientViewLink = (page, view, event = '') => {
      const params = new URLSearchParams({view});
      if (event) params.set('event', event);
      return escapeHtml('/client/' + page + '#' + params.toString());
    };
    function renderDashboard(detail, payload, assignedView) {
	      const view = payload.view || {};
	      const health = payload.health || {};
	      const analysis = payload.analysis || {};
	      const connection = payload.connection || {};
	      const events = payload.events || {};
	      const dashboardModes = allowedOverlayModes(assignedView);
	      const dashboardModeText = (dashboardModes.length ? dashboardModes : ['raw']).map(overlayLabel).join(', ');
	      const dashboardRuleId = defaultTileRuleId(assignedView);
        const fieldState = dashboardFieldState(health, events);
	      detail.innerHTML = `
	        <div class="client-dashboard-shell client-viewer-dashboard" data-testid="client-dashboard-shell" data-viewer-flow="status-events" data-client-redaction-review="viewer-safe-no-locator-debug" data-admin-preview-review="preview-aware">
	        <div class="toolbar client-dashboard-head">
          <div>
            <h2 data-i18n-skip>${escapeHtml(view.displayName || view.viewId || '대시보드')}</h2>
            <p>${escapeHtml(view.sourceDisplayName || '미제공')}</p>
          </div>
          <div class="meta">
            <span class="chip${fieldState.tone ? ` ${fieldState.tone}` : ''}">${escapeHtml(fieldState.text)}</span>
            ${statusChip(health.warningLevel)}
            ${statusChip(health.status)}
            ${statusChip(health.metadataStatus)}
            ${events.warning ? '<span class="chip warn">경고</span>' : ''}
          </div>
          <div class="client-copy-actions">
            <a class="ghost" href="${clientViewLink('live', view.viewId)}">라이브</a>
            ${view.showEvents && assignedView.showEvents ? `<a class="ghost" href="${clientViewLink('events', view.viewId)}">최근 이벤트</a>` : ''}
            <button type="button" class="ghost" data-client-copy="status">상태 복사</button>
            <button type="button" class="ghost" data-client-copy="events">이벤트 복사</button>
          </div>
        </div>
        <section class="events client-field-summary client-viewer-summary" data-testid="client-dashboard-field-summary">
          <h3>현장 요약</h3>
          <div class="summary">
            <div class="metric"><span>현장 상태</span><strong>${escapeHtml(fieldState.text)}</strong></div>
            <div class="metric"><span>상태 요약</span><strong>${escapeHtml(clientHealthSummaryLabel(health.summary || health.status))}</strong></div>
            <div class="metric"><span>영상 신호</span><strong>${escapeHtml(clientStatusLabel(health.videoFrameStatus || health.status))}</strong></div>
            <div class="metric"><span>데이터 지연</span><strong>${escapeHtml(ms(health.metadataAgeMs))}</strong></div>
          </div>
        </section>
        ${clientSafeStatusSummaryHtml(payload, { testId: 'client-dashboard-safe-summary', title: 'Viewer-safe event/status summary' })}
        <section class="events client-viewer-events-summary">
          <h3>이벤트 요약</h3>
          ${renderEventCounts(events)}
          ${events.provided ? renderEvents(events.recent, '', view.viewId) : ''}
        </section>
        <div class="summary">
          <div class="metric"><span>연결 상태</span><strong>${escapeHtml(clientStatusLabel(health.connectionStatus))}</strong></div>
          <div class="metric"><span>영상 프레임</span><strong>${escapeHtml(clientStatusLabel(health.videoFrameStatus))}</strong></div>
          <div class="metric"><span>메타데이터 지연</span><strong>${escapeHtml(ms(health.metadataAgeMs))}</strong></div>
          <div class="metric"><span>마지막 프레임</span><strong>${escapeHtml(ms(connection.lastFrameAgeMs))}</strong></div>
          <div class="metric"><span>트랙</span><strong>${escapeHtml(display(analysis.trackCount))}</strong></div>
          <div class="metric"><span>활성 이벤트</span><strong>${escapeHtml(display(analysis.activeEventCount))}</strong></div>
	          <div class="metric"><span>시나리오</span><strong>${escapeHtml(display(analysis.scenarioCount))}</strong></div>
	          <div class="metric"><span>최근 이벤트</span><strong>${escapeHtml(formatTime(analysis.latestEventTime))}</strong></div>
	        </div>
	        <section class="events">
	          <h3>클라이언트 범위</h3>
	          <div class="summary">
	            <div class="metric"><span>소스 종류</span><strong>${escapeHtml(sourceKindLabel(view.sourceKind, view))}</strong></div>
	            <div class="metric"><span>대시보드 권한</span><strong>${view.showDashboard === false ? '꺼짐' : '사용'}</strong></div>
	            <div class="metric"><span>이벤트 권한</span><strong>${view.showEvents === false ? '꺼짐' : '사용'}</strong></div>
	            <div class="metric"><span>메타데이터</span><strong>${view.showMetadataSummary === false ? '꺼짐' : '사용'}</strong></div>
	            <div class="metric"><span>보기 방식</span><strong>${escapeHtml(dashboardModeText)}</strong></div>
	            <div class="metric"><span>VA 룰</span><strong>${escapeHtml(dashboardRuleId ? `#${dashboardRuleId}` : '연결 없음')}</strong></div>
	          </div>
	        </section>
        <section class="events client-dashboard-compare client-viewer-compare" data-testid="client-dashboard-compare">
          <h3>채널 비교</h3>
          <p>선택 채널과 다른 채널을 최대 6개까지 비교합니다.</p>
          <div class="client-compare-toolbar">
            <label>필터
              <select id="clientDashboardCompareFilter" aria-label="필터">
                <option value="all">전체</option>
                <option value="warnings">확인 필요</option>
                <option value="events">활성 이벤트 있음</option>
                <option value="live">라이브</option>
              </select>
            </label>
            <label>정렬
              <select id="clientDashboardCompareSort" aria-label="정렬">
                <option value="priority">경고 우선</option>
                <option value="events">활성 이벤트 많은 순</option>
                <option value="name">이름순</option>
              </select>
            </label>
          </div>
          <details class="client-preset-config" data-testid="client-dashboard-preset-config">
            <summary>프리셋 설정</summary>
            <div id="clientDashboardPresetConfigInput"></div>
          </details>
          <div data-compare-results aria-live="polite"></div>
        </section>
        ${renderClientDigests(events)}
        </div>
      `;
      const filter = detail.querySelector('#clientDashboardCompareFilter');
      const sort = detail.querySelector('#clientDashboardCompareSort');
      const results = detail.querySelector('[data-compare-results]');
      let items = [];
      const redraw = () => { results.innerHTML = renderDashboardCompare(items); };
      filter.value = clientDashboardCompareFilter;
      sort.value = clientDashboardCompareSort;
      filter.onchange = () => {
        clientDashboardCompareFilter = filter.value;
        redraw();
        localStorage.setItem('mediaServerClientDashboardCompareFilter', filter.value);
      };
      sort.onchange = () => {
        clientDashboardCompareSort = sort.value;
        redraw();
        localStorage.setItem('mediaServerClientDashboardCompareSort', sort.value);
      };
      detail.querySelector('#clientDashboardPresetConfigInput').addEventListener('presets-changed', redraw);
      bindClientCopyButtons(payload, detail);
      return function loadClientDashboardCompare(next) {
        items = next;
        redraw();
      };
    }
    function renderEventCounts(events) {
      if (!events.provided) return '<p>현재 이벤트 기록을 제공할 수 없습니다.</p>';
      return `<div class="meta">
        ${events.countsByType.map(item => `<span class="chip">${escapeHtml(item.eventType || '이벤트')} ${escapeHtml(item.count)}</span>`).join('')}
      </div>`;
    }
    function renderClientDigests(events) {
      return `<section class="client-digests">
        ${renderClientSafeSourceStatusDigest(events.sourceStatusDigest || {})}
        ${renderClientSafeMaintenanceDigest(events.maintenanceDigest || {})}
        ${renderClientOperationsNotice(events.clientOperationsNotice || {})}
        ${renderClientActionNoticePreview(events.clientActionNoticePreview || {})}
        ${renderClientImpactForecast(events.clientImpactForecast || {})}
        ${renderClientSafeEventDigest(events.eventDigest || {})}
        ${renderClientSafeResolutionDigest(events.resolutionDigest || {})}
        ${renderClientSafeIncidentDigest(events.incidentDigest || {})}
        ${renderClientSafeFollowUpDigest(events.followUpDigest || {})}
      </section>`;
    }
    function renderEvents(items, selectedEvent = '', viewId = '') {
      if (!Array.isArray(items) || items.length === 0) {
        return emptyState('최근 이벤트 없음', '현재 현장 상태에서 표시할 이벤트가 없거나 이벤트 표시 권한이 꺼져 있습니다.');
      }
      return items.map(item => `
        <article class="event" data-client-event="${escapeHtml(item.eventId || '')}"${selectedEvent && item.eventId === selectedEvent ? ' aria-current="true" tabindex="-1"' : ''}>
          <div class="meta">
            <span class="chip">${escapeHtml(item.eventType || 'event')}</span>
            ${statusChip(item.status || '미제공')}
          </div>
          <h3>${escapeHtml(item.scenarioName || item.className || item.eventId || '이벤트')}</h3>
          <p>${escapeHtml(formatTime(item.updateTime || item.startTime))}</p>
          ${viewId && item.eventId ? `<a href="${clientViewLink('events', viewId, item.eventId)}">이벤트 상세</a>` : ''}
        </article>
      `).join('');
    }
    function renderEventPage(detail, payload) {
      const view = payload.view || {};
      const events = payload.events || {};
      const params = clientHashParams();
      const requested = params.get('view') === view.viewId ? params.get('event') || '' : '';
      const found = requested && (events.recent || []).some(item => item.eventId === requested);
      detail.innerHTML = `
        <div class="client-viewer-events" data-viewer-flow="events-first" data-client-redaction-review="viewer-safe-no-locator-debug" data-admin-preview-review="preview-aware">
        <div class="toolbar client-events-head">
          <div>
            <h2 data-i18n-skip>${escapeHtml(view.displayName || view.viewId || '이벤트')}</h2>
            <p>최근 이벤트</p>
          </div>
          <div class="meta">${events.warning ? '<span class="chip warn">경고</span>' : statusChip(events.warningBadge)}</div>
          <div class="client-copy-actions">
            <a class="ghost" href="${clientViewLink('live', view.viewId)}">라이브로 돌아가기</a>
            ${view.showDashboard ? `<a class="ghost" href="${clientViewLink('dashboard', view.viewId)}">대시보드</a>` : ''}
            <button type="button" class="ghost" data-client-copy="events">이벤트 복사</button>
          </div>
        </div>
        ${renderEventCounts(events)}
        <section class="events client-viewer-event-feed">${requested && !found ? emptyState('선택한 이벤트를 찾을 수 없습니다', '현재 채널의 최근 이벤트 목록을 확인하세요.') : ''}${events.provided ? renderEvents(events.recent, requested) : ''}</section>
        ${renderClientDigests(events)}
        </div>
      `;
      if (found) detail.querySelector('[data-client-event][aria-current="true"]')?.focus();
      bindClientCopyButtons({ view, events }, detail);
    }
    if (isPreviewMode && window.frameElement?.matches('iframe[data-vms-live-frame]') &&
        new URLSearchParams(location.search).get('monitor') === '1') {
      const viewId = clientHashParams().get('view');
      try {
        const payload = JSON.parse(document.querySelector('#views-data')?.textContent || '{"views":[]}');
        if (Array.isArray(payload.views) && payload.views.some(view => String(view.viewId) === String(viewId))) {
          document.body.classList.add('vms-embedded-monitor');
        }
      } catch {
        // 목록을 읽지 못하면 내장 모니터로 표시하지 않는다.
      }
    }
    if (activePage !== 'live') {
      window.clientSummary = {
        renderDashboard, renderEventPage, priority: clientDashboardComparePriority,
        loadPresets: displayText => { clientDashboardPresetConfig = loadClientDashboardPresetConfig(displayText); },
        presets: () => clientDashboardPresetConfig,
        save: saveClientDashboardPresetConfig
      };
    }
  </script>
)CLIENTSCRIPT";
}

}  // namespace ingress
