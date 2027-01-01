// 파일 용도: /ops/sources 채널 관리 JavaScript controller를 조립한다.
#include "ingress/product_ui_page_scripts.h"

#include <sstream>
#include <string>

namespace ingress {

void AppendOpsSourcesPageScript(std::ostringstream& out, const std::string& stream_route_json, int rtsp_port) {
    out << R"OPSSOURCES(  <script>
    // 채널 전용 문구는 편집기와 상태 표시에서만 번역한다. 다른 화면의 같은 이름은 그대로 둔다.
    const channelLabels = new Map(Object.entries({
      '새 채널': 'New channel',
      '수정 중': 'Editing',
      '채널 복제': 'Duplicate channel',
      '복제본은 기본 비활성 상태로 저장됩니다.': 'Copies are disabled by default.',
      '값을 바꾼 뒤 저장합니다.': 'Edit the settings, then save.',
      '채널 저장 완료': 'Channel saved',
      '채널 삭제 완료': 'Channel disabled',
      '채널 이름이 필요합니다.': 'Enter a channel name.',
      '진단 자료를 불러오지 못했습니다.': 'Diagnostics unavailable.',
      '채널 저장 완료. 감사 기록을 확인하세요.': 'Channel saved. Check the audit log.',
      '허용 룰 ID': 'Allowed rule IDs',
      '클라이언트 그룹': 'Client groups',
      '상시녹화 사용': 'Continuous recording',
      '녹화 용량(byte)': 'Recording capacity (bytes)',
      '보존 일수': 'Retention (days)',
      '저장 하위경로': 'Storage subfolder',
      '쉼표 또는 공백으로 구분': 'Separate with commas or spaces',
      '예: 본사': 'e.g. Headquarters',
      '예: 주차장': 'e.g. Parking',
      '예: 1F': 'e.g. 1F',
      '예: 출입구': 'e.g. Entrance',
      '예: parking/b1': 'e.g. parking/b1',
      '사이트': 'Site',
      '그룹': 'Group',
      '층': 'Floor',
      '구역': 'Zone',
      '자동 배정': 'Assigned automatically',
      'rtsp://camera/live 또는 https://camera/live.m3u8': 'rtsp://camera/live or https://camera/live.m3u8',
      '상시녹화 사용 시 녹화 용량은 1 이상이어야 합니다.': 'Continuous recording requires at least one byte of capacity.',
      '저장 하위경로에는 ..을 사용할 수 없습니다.': 'The storage subfolder cannot contain ..',
      '채널 편집기를 불러오지 못했습니다.': 'Could not load the channel editor.',
    }));
    const channelLabel = (text, element) => {
      if (element.id === 'channel-editor-title' && /^채널 [0-9]+$/.test(text)) return text.replace('채널 ', 'Channel ');
      if (element.id === 'status') {
        const changed = /^채널 #([0-9]+) 상태 변경 완료: (활성|비활성)$/.exec(text);
        if (changed) return `Channel #${changed[1]} ${changed[2] === '활성' ? 'enabled' : 'disabled'}`;
      }
      return element.matches('#status, #channel-validation, #channel-editor-mode, #channel-editor-title, #channel-editor-help, #channel-id-display, label, .form-label, input, textarea, .form-note, th, td')
        ? channelLabels.get(text) : '';
    };
    const channelWorkspace = document.querySelector('.ops-channels-workspace');
    if (channelWorkspace) {
      channelWorkspace.translateLocalLabel = channelLabel;
      channelWorkspace.setAttribute('data-local-labels', '');
      window.MediaServerUi?.translatePage?.(channelWorkspace);
    }
    const statusEl = document.querySelector('#status');
    const onboardingQualityStatus = document.querySelector('#source-onboarding-quality-status');
    const onboardingQualityList = document.querySelector('#source-onboarding-quality-list');
    const reliabilityTimelineStatus = document.querySelector('#source-reliability-timeline-status');
    const reliabilityTimelineList = document.querySelector('#source-reliability-timeline-list');
    const sourceReliabilitySearchStatus = document.querySelector('#source-reliability-search-status');
    const sourceReliabilitySearchFilterList = document.querySelector('#source-reliability-search-filter-list');
    const sourceReliabilitySavedViewList = document.querySelector('#source-reliability-saved-view-list');
    const sourceReliabilitySearchResultList = document.querySelector('#source-reliability-search-result-list');
    const sourceBackupHandoffStatus = document.querySelector('#source-backup-handoff-status');
    const sourceBackupHandoffInputList = document.querySelector('#source-backup-handoff-input-list');
    const sourceRecoveryValidationPlanList = document.querySelector('#source-recovery-validation-plan-list');
    const sourceStagingRestoreValidationStatus = document.querySelector('#sourceStagingRestoreValidationStatus');
    const sourceStagingRestoreChecklistList = document.querySelector('#source-staging-restore-checklist-list');
    const sourceStagingRestoreResultArtifactList = document.querySelector('#source-staging-restore-result-artifact-list');
    const sourceContinuityDrillStatus = document.querySelector('#source-continuity-drill-status');
    const sourceContinuityDrillPackageList = document.querySelector('#source-continuity-drill-package-list');
    const sourceContinuityDrillValidationList = document.querySelector('#source-continuity-drill-validation-list');
    const sourceContinuityDrillDriftList = document.querySelector('#source-continuity-drill-drift-list');
    const sourceRecoveryChecklistStatus = document.querySelector('#source-recovery-checklist-status');
    const sourceRecoveryChecklistList = document.querySelector('#source-recovery-checklist-list');
    const sourceDrillEvidenceManifestStatus = document.querySelector('#source-drill-evidence-manifest-status');
    const sourceDrillEvidenceArtifactList = document.querySelector('#source-drill-evidence-artifact-list');
    const sourceDrillEvidenceCleanupList = document.querySelector('#source-drill-evidence-cleanup-list');
    const sourceDrillEvidenceScanList = document.querySelector('#source-drill-evidence-scan-list');
    const sourceFieldBridgeGateStatus = document.querySelector('#source-field-bridge-gate-status');
    const sourceFieldBridgeGateList = document.querySelector('#source-field-bridge-gate-list');
    const sourceFieldBridgeBoundaryList = document.querySelector('#source-field-bridge-boundary-list');
    const channelBody = document.querySelector('#channels-body');
    const channelForm = document.querySelector('#channel-form');
    const channelPanel = document.querySelector('#channel-detail-panel');
    const channelValidation = document.querySelector('#channel-validation');
    const channelMode = document.querySelector('#channel-editor-mode');
    const channelIdBadge = document.querySelector('#channel-editor-id');
    const channelTitle = document.querySelector('#channel-editor-title');
    const channelHelp = document.querySelector('#channel-editor-help');
    const saveButton = document.querySelector('#channel-save-selected');
    const closeChannelButton = document.querySelector('#channel-close');
    const onvifProbeDraftInput = document.querySelector('#onvifProbeDraftInput');
    const onvifProbeProfileSelect = document.querySelector('#onvifProbeProfileSelect');
    const onvifProbeDraftApplyButton = document.querySelector('#onvifProbeDraftApply');
    const onvifProbeDraftClearButton = document.querySelector('#onvifProbeDraftClear');
    const onvifProbeDraftStatus = document.querySelector('#onvifProbeDraftStatus');
    const onvifCredentialGateStatus = document.querySelector('#onvifCredentialGateStatus');
    const onvifPersistDecisionStatus = document.querySelector('#onvifPersistDecisionStatus');
    const streamRoute = ")OPSSOURCES" << stream_route_json << R"OPSSOURCES(";
    const rtspPort = )OPSSOURCES" << rtsp_port << R"OPSSOURCES(;
    let loadedSources = [];
    let loadedViews = [];
    let currentChannelId = '';
    let editorMode = 'view';
    let currentChannelEnabled = true;
    let currentRecordingPolicy = null;
    let pendingChannelRoute = true;
    let pendingChannelDangerAction = '';
    let opsPrincipal = null;
    const steps = document.querySelector('#channel-steps');
    let selection = new AbortController();
    let probeRequest;
    function cancelProbe() {
      probeRequest?.abort();
      probeRequest = undefined;
    }
    let baseline = { source: null, view: null };
    let pendingSave = null;
    let saving = false;
    let progress;
    let refreshGeneration = 0;
    const recoveryRequired = new Set();
    function showProgress(value) {
      progress = value;
      steps.show?.(value);
    }
    steps.addEventListener('ready', () => showProgress(progress));
    function selectPair(source = null, view = null) {
      steps.addresses?.hide();
      initialChannel = '';
      guard?.changed(false);
      pendingChannelDangerAction = '';
      delete channelForm.elements.file.dataset.touched;
      cancelProbe();
      if (pendingSave?.pairedUrl && pendingSave.attempted.size && saving && progress?.state !== 'confirmed') {
        recoveryRequired.add(pendingSave.target.source.sourceId);
      }
      selection.abort();
      selection = new AbortController();
      baseline = { source, view };
      pendingSave = null;
      saving = false;
      channelForm.inert = false;
      saveButton.disabled = false;
      showProgress();
    }
    window.addEventListener('pagehide', () => {
      selectPair();
      refreshGeneration++;
    });
    function restoreChannelRoute() {
      selectPair();
      pendingChannelRoute = true;
      currentChannelId = '';
      currentRecordingPolicy = null;
      channelForm.reset();
      setSelectOptions(channelForm.elements.file, []);
      setOpsDetailPanelOpen(channelPanel, false);
      loadedSources = [];
      loadedViews = [];
      renderChannels(loadedSources, loadedViews);
      loadAll().catch(reportRefreshError);
    }
    window.addEventListener('hashchange', () => {
      if (!guard.discard()) {
        history.replaceState(null,'',location.pathname + location.search + (currentChannelId ? '#channel=' + encodeURIComponent(currentChannelId) : ''));
        return;
      }
      preview.close();
      delete mainGrid.dataset.detail;
      restoreChannelRoute();
      viewMode('list');
    });
    // 이전 권한을 복원할 수 있는 문서 캐시 복귀에서만 인증부터 다시 시작한다.
    // 같은 문서에서 채널을 바꾸는 경우에는 페이지를 다시 읽지 않는다.
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    const {
      escapeHtml,
      requestJson,
      formDataObject,
      setFeedback,
      showToast,
      setTableEmpty,
      tableCellHtml,
      opsRowActionsHtml,
      opsContextActionsHtml,
      opsTableRowHtml,
      setOpsDetailPanelOpen,
      setSelectOptions,
      recordOpsAudit,
      renderOpsAuditTrail
    } = window.MediaServerUi;
    const hashParams = () => new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const setStatus = (message, failed = false) => {
      setFeedback(statusEl, message, failed, { collapseEmpty: true });
    };
    function confirmChannelDangerAction(key, message) {
      if (pendingChannelDangerAction !== key) {
        pendingChannelDangerAction = key;
        setStatus(`${message} 다시 누르면 실행합니다.`);
        return false;
      }
      pendingChannelDangerAction = '';
      return true;
    }
    const setChannelValidation = message => {
      setFeedback(channelValidation, message, Boolean(message));
      channelValidation.hidden = !message;
    };
    const setOnvifProbeDraftStatus = (message, failed = false) => {
      setFeedback(onvifProbeDraftStatus, message, failed, { collapseEmpty: true });
    };
    function renderOnvifCredentialGate(gate = null) {
      const provider = String(gate?.primaryStoreProvider || 'none').trim() || 'none';
      const decision = String(gate?.primaryStoreDecision || 'defer-product-persistent-store').trim() ||
        'defer-product-persistent-store';
      const referenceStatus = String(gate?.credentialReferenceStatus || 'reference-absent').trim() ||
        'reference-absent';
      setFeedback(
        onvifCredentialGateStatus,
        `primaryStoreProvider: ${provider} / ${decision} / ${referenceStatus}`,
        false,
        { collapseEmpty: false }
      );
    }
    function renderOnvifCredentialProviderStatus(payload = null) {
      const readiness = payload?.providerReadiness || {};
      const decision = payload?.decision || {};
      const redaction = payload?.redactionSummary || {};
      const primarySelection = String(decision.primarySelection || readiness.primaryProvider || 'none');
      const fallbackSelection = String(decision.fallbackSelection || readiness.fallbackProvider || 'in-memory-fixture');
      const status = String(payload?.status || 'sanitizedCredentialProviderStatusSummary');
      const referenceValueExposed = redaction.referenceValueExposed === true || redaction.credentialReferenceValueIncluded === true;
      const credentialMaterialExposed = redaction.credentialMaterialExposed === true;
      setFeedback(
        onvifCredentialGateStatus,
        `providerReadiness: ${status} / primarySelection=${primarySelection} / fallback=${fallbackSelection} / persistent store deferred / referenceValueExposed=${referenceValueExposed ? 'true' : 'false'} / credentialMaterialExposed=${credentialMaterialExposed ? 'true' : 'false'}`,
        referenceValueExposed || credentialMaterialExposed,
        { collapseEmpty: false }
      );
    }
    async function loadOnvifCredentialProviderStatus() {
      try {
        const payload = await requestJson('/ops/api/onvif/credential-provider-status');
        renderOnvifCredentialProviderStatus(payload);
      } catch (error) {
        setFeedback(
          onvifCredentialGateStatus,
          `providerReadiness 불러오기 실패: ${error.message}`,
          true,
          { collapseEmpty: false }
        );
      }
    }
    function renderOnvifLiveImportPersistDecision(payload = null) {
      const defaultOnvifPersistDecisionLabel =
        'manual-form-save-handoff / importDraftNotSaved=true / oneShotPersist=false / sourceWriteRequired=true';
      const decision = payload?.decision || {};
      const boundaries = payload?.boundaries || {};
      const scopeAndAudit = payload?.scopeAndAudit || {};
      const selectedMode = String(decision.selectedMode || defaultOnvifPersistDecisionLabel.split(' / ')[0]);
      const oneShotPersist = decision.oneShotPersistEnabled === true || boundaries.oneShotPersistEnabled === true;
      const importDraftNotSaved = decision.importDraftNotSavedPreserved !== false &&
        boundaries.importDraftEndpointNotSaved !== false;
      const sourceWriteRequired = scopeAndAudit.sourceWriteRequiredForManualSave !== false &&
        boundaries.sourceWriteRequiredForManualSave !== false;
      const pairedSaveRoute = String(decision.manualPairedSaveRoute || '/ops/api/onvif/channels/{channelId}');
      const rollbackModel = String(scopeAndAudit.rollbackModel || payload?.rollbackModel?.writeFailureRollback || 'server restores replaced source/view files on paired save failure');
      setFeedback(
        onvifPersistDecisionStatus,
        `persistDecision: ${selectedMode} / importDraftNotSaved=${importDraftNotSaved ? 'true' : 'false'} / oneShotPersist=${oneShotPersist ? 'true' : 'false'} / sourceWriteRequired=${sourceWriteRequired ? 'true' : 'false'} / pairedSave=${pairedSaveRoute} / rollback=${rollbackModel}`,
        oneShotPersist || !importDraftNotSaved,
        { collapseEmpty: false }
      );
    }
    async function loadOnvifLiveImportPersistDecision() {
      try {
        const payload = await requestJson('/ops/api/onvif/live-import-persist-decision');
        renderOnvifLiveImportPersistDecision(payload);
      } catch (error) {
        setFeedback(
          onvifPersistDecisionStatus,
          `persistDecision 불러오기 실패: ${error.message}`,
          true,
          { collapseEmpty: false }
        );
      }
    }
    const opsPrincipalScopes = () => Array.isArray(opsPrincipal?.scopes) ? opsPrincipal.scopes.map(item => String(item || '')) : [];
    const opsPrincipalHasScope = scope => opsPrincipal?.role === 'admin' || opsPrincipalScopes().includes('*') || opsPrincipalScopes().includes(scope);
    const canWriteSources = () => opsPrincipalHasScope('source:write');
    const sourceWriteDisabledAttr = () => canWriteSources() ? '' : ' disabled aria-disabled="true" data-scope-blocked="source:write"';
    async function ensureOpsPrincipalLoaded() {
      if (opsPrincipal) return;
      opsPrincipal = await requestJson('/auth/whoami').catch(() => null);
      applySourceWriteAccessUi();
    }
    function applySourceWriteAccessUi() {
      if (!guard.accept(opsPrincipal)) return false;
      const writable = canWriteSources();
      if (!writable) cancelProbe();
      const policy = document.getElementById('channelScopePolicy');
      if (policy) {
        policy.hidden = writable;
        policy.textContent = text('읽기 전용','Read only');
        policy.dataset.scopeState = writable ? 'source-write-allowed' : 'source-write-blocked';
      }
      const addButton = document.getElementById('add-channel');
      if (addButton) {
        addButton.disabled = !writable;
        addButton.setAttribute('aria-disabled', writable ? 'false' : 'true');
        addButton.dataset.scopeBlocked = writable ? '' : 'source:write';
      }
      if (pendingSave && writable) return;
      if (editorMode !== 'view') {
        setFormDisabled(!writable);
      } else {
        setFormDisabled(true);
      }
    }
    const hasSourceTag = (source, tag) => Array.isArray(source?.tags) &&
      source.tags.map(item => String(item || '').toLowerCase()).includes(String(tag || '').toLowerCase());
    const isOnvifSource = source => hasSourceTag(source, 'onvif');
    const onvifStreamUriForSource = source => source?.rtspUrl || source?.httpUrl || source?.whepUrl || source?.url || '';
    const kindLabel = (kind, source = null) => ({
      file: '파일',
      onvif: 'ONVIF 카메라',
      rtsp: isOnvifSource(source) ? 'ONVIF 카메라' : 'RTSP pull',
      whep: '외부 WHEP pull',
      webrtc: 'Published WebRTC 소스',
      http: 'HTTP/HLS pull'
    })[kind] || kind || '미제공';
    const locatorForSource = source => {
      if (source.webrtcSourceId) return `발행 sourceId: ${source.webrtcSourceId}`;
      if (isOnvifSource(source)) return `ONVIF 스트림 URI: ${onvifStreamUriForSource(source) || '미제공'}`;
      if (source.whepUrl) return `외부 WHEP URL: ${source.whepUrl}`;
      return source.file || source.rtspUrl || source.httpUrl || '미제공';
    };
    const sourceLocationParts = source => [
      source?.site,
      source?.group || source?.ownerGroup,
      source?.floor,
      source?.zone
    ].map(item => String(item || '').trim()).filter(Boolean);
    const sourceLocationLabel = source => [...new Set(sourceLocationParts(source))].join(' / ');
    const streamTransportLabel = type => ({
      rtsp: 'RTSP',
      whep: 'WHEP'
    })[type] || type;
    const streamModeLabel = mode => mode === 'va' ? 'VA' : '라이브';
    const streamCopyLabel = (type, mode, source = null) =>
      `${isOnvifSource(source) ? 'ONVIF ' : ''}${streamTransportLabel(type)} ${streamModeLabel(mode)}`;
    function sourceStreamParams(source) {
      if (!source || !source.sourceId) return null;
      const params = new URLSearchParams();
      if (source.file) {
        params.set('file', source.file);
        return params;
      }
      if (source.rtspUrl) {
        params.set('source', 'rtsp');
        params.set('url', source.rtspUrl);
        return params;
      }
      if (source.whepUrl) {
        params.set('source', 'whep');
        params.set('url', source.whepUrl);
        return params;
      }
      if (source.httpUrl) {
        params.set('source', source.kind === 'hls' ? 'hls' : 'http');
        params.set('url', source.httpUrl);
        return params;
      }
      return null;
    }
    function rtspHostForBrowser() {
      let host = window.location.hostname || '127.0.0.1';
      if (host === 'localhost') host = '127.0.0.1';
      return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    }
    function channelStreamParams(source, view, mode) {
      const params = sourceStreamParams(source);
      if (!params) return null;
      if (mode === 'va') {
        params.set('va', '1');
        params.set('drawLabels', '1');
        params.set('trackIds', '1');
      }
      return params;
    }
    function streamUrlForChannel(channelId, type, mode) {
      const source = findSource(channelId);
      const view = findView(channelId);
      const params = channelStreamParams(source, view, mode || 'raw');
      if (!params) return '';
      if (type === 'rtsp') {
        return `rtsp://${rtspHostForBrowser()}:${rtspPort}/${encodeURIComponent(streamRoute)}?${params.toString()}`;
      }
      if (type === 'whep') {
        const url = new URL('/whep', window.location.origin);
        url.search = params.toString();
        return url.toString();
      }
      return '';
    }
    function streamButtonsForChannel(source, mode) {
      if (!sourceStreamParams(source)) {
        return '<span class="hint">미지원</span>';
      }
      const id = escapeHtml(source.sourceId || '');
      const label = mode === 'va' ? 'VA URL' : '라이브 URL';
      const isOnvif = isOnvifSource(source);
      const sourcePrefix = isOnvif ? 'ONVIF ' : '';
      const rtspButtonText = isOnvif ? 'ONVIF RTSP' : 'RTSP';
      const whepButtonText = isOnvif ? 'ONVIF WHEP' : 'WHEP';
      const copyMode = mode === 'va' ? 'va' : 'raw';
      return opsRowActionsHtml(`
          <button type="button" class="secondary" data-copy-stream-type="rtsp" data-copy-stream-mode="${copyMode}" data-copy-stream-channel="${id}" title="${sourcePrefix}${label} RTSP 복사" aria-label="${sourcePrefix}${label} RTSP 복사">${rtspButtonText}</button>
          <button type="button" class="secondary" data-copy-stream-type="whep" data-copy-stream-mode="${copyMode}" data-copy-stream-channel="${id}" title="${sourcePrefix}${label} WHEP 복사" aria-label="${sourcePrefix}${label} WHEP 복사">${whepButtonText}</button>
        `, 'ops-stream-actions channel-stream-actions');
    }
    async function copyTextToClipboard(value) {
      const text = String(value || '');
      if (!text) throw new Error('empty clipboard value');
      const copyByEvent = () => {
        let copied = false;
        const handler = (event) => {
          if (!event.clipboardData) return;
          event.clipboardData.setData('text/plain', text);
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
        const activeElement = document.activeElement;
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('aria-hidden', 'true');
        textarea.style.position = 'fixed';
        textarea.style.top = '10px';
        textarea.style.left = '10px';
        textarea.style.width = 'min(90vw, 680px)';
        textarea.style.height = '36px';
        textarea.style.opacity = '1';
        textarea.style.zIndex = '2147483647';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);
        try {
          try {
            textarea.focus({ preventScroll: true });
          } catch (_) {
            textarea.focus();
          }
          textarea.select();
          textarea.setSelectionRange(0, textarea.value.length);
          return document.execCommand('copy');
        } finally {
          textarea.remove();
          if (activeElement && typeof activeElement.focus === 'function') {
            try {
              activeElement.focus({ preventScroll: true });
            } catch (_) {
              activeElement.focus();
            }
          }
        }
      };
      try {
        window.focus();
      } catch (_) {}
      if (copyByEvent()) return;
      if (copyByTextarea()) return;
      let clipboardError = null;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(text);
          return;
        } catch (error) {
          clipboardError = error;
        }
      }
      throw clipboardError || new Error('clipboard copy failed');
    }
    async function copyChannelStreamUrl(channelId, type, mode, button) {
      const source = findSource(channelId);
      const url = streamUrlForChannel(channelId, type, mode || 'raw');
      if (!url) {
        setStatus(`채널 #${channelId}의 ${streamCopyLabel(type, mode, source)} URL을 만들 수 없습니다.`, true);
        return;
      }
      try {
        await copyTextToClipboard(url);
        setStatus('');
        showToast(`${streamCopyLabel(type, mode, source)} URL 복사 완료`);
      } catch (error) {
        setStatus('브라우저가 HTTP LAN 페이지의 자동 복사를 막았습니다. localhost 또는 HTTPS에서 복사하세요.', true);
      }
    }
    function openClientLiveForChannel(channelId) {
      const view = findChannelView(channelId);
      const viewId = String(view?.viewId || '').trim();
      if (!viewId) {
        setStatus(`채널 #${channelId}에 시청 공개 연결이 없습니다.`, true);
        return;
      }
      if (!guard.discard()) return;
      preview.leave(() => location.assign('/client/live#view=' + encodeURIComponent(viewId)));
    }
    const chip = (text, tone = '') => `<span class="chip${tone ? ' ' + tone : ''}">${escapeHtml(text)}</span>`;
    const findSource = id => loadedSources.find(source => source.sourceId === id) || null;
    function findView(id) {
      const exact = loadedViews.find(view => view.viewId === id) || null;
      if (exact) return exact;
      return loadedViews.find(view => view.sourceId === id) || null;
    }
    function findChannelView(id) {
      const exact = loadedViews.find(view => view.viewId === id && view.sourceId === id) || null;
      if (exact) return exact;
      return loadedViews.find(view => view.sourceId === id) || null;
    }
    const isNumericChannelId = value => /^[1-9]\d*$/.test(String(value || '').trim());
    function nextChannelId() {
      const ids = [...loadedSources.map(row => row.sourceId), ...loadedViews.map(row => row.viewId)];
      const maxId = ids.filter(isNumericChannelId).reduce((max, id) => BigInt(id) > max ? BigInt(id) : max, 0n);
      return String(maxId + 1n);
    }
    function channelRows(sources, views) {
      const rows = sources.map(source => ({
        id: source.sourceId,
        source,
        view: views.find(view => view.viewId === source.sourceId && view.sourceId === source.sourceId) ||
          views.find(view => view.sourceId === source.sourceId) ||
          null
      }));
      rows.sort((a, b) => {
        const aId = String(a.id || '');
        const bId = String(b.id || '');
        if (isNumericChannelId(aId) && isNumericChannelId(bId)) return Number(aId) - Number(bId);
        return aId.localeCompare(bId);
      });
      return rows;
    }
    function setMetricText(id, value) {
      const element = document.getElementById(id);
      if (element) element.textContent = String(value ?? '-');
    }
    function onboardingIssueText(issue) {
      const code = String(issue?.code || '').trim();
      const message = String(issue?.message || '').trim();
      return message || code || 'validation issue';
    }
    function renderOnboardingQualitySummary(payload = {}) {
      const summary = payload.onboardingQualitySummary || {};
      const items = Array.isArray(payload.sourceOnboardingQuality) ? payload.sourceOnboardingQuality : [];
      setMetricText('sourceOnboardingReadyCount', summary.readySources ?? 0);
      setMetricText('sourceOnboardingWarningCount', summary.warningSources ?? 0);
      setMetricText('sourceOnboardingBlockedCount', summary.blockedSources ?? 0);
      setMetricText('sourceOnboardingDuplicateCount', summary.duplicateCanonicalSourceKeys ?? 0);
      setMetricText('sourceOnboardingMissingViewCount', summary.missingPublishedViewCount ?? 0);
      const total = Number(summary.sourceCount || items.length || 0);
      const blocked = Number(summary.blockedSources || 0);
      const warning = Number(summary.warningSources || 0);
      if (onboardingQualityStatus) {
        onboardingQualityStatus.textContent = `${total}개 source / ready ${summary.readySources ?? 0} / warning ${warning} / blocked ${blocked}`;
      }
      if (!onboardingQualityList) return;
      const visibleItems = items.filter(item => item?.readinessStatus !== 'ready').slice(0, 6);
      if (visibleItems.length === 0) {
        onboardingQualityList.innerHTML = '<div class="empty"><strong>ready</strong><span>저장 전 validation 이슈가 없습니다.</span></div>';
        return;
      }
      onboardingQualityList.innerHTML = visibleItems.map(item => {
        const issues = Array.isArray(item.validationIssues) ? item.validationIssues : [];
        const issueText = issues.map(onboardingIssueText).join(' / ') || 'review required';
        const inputQuality = item.inputQuality || {};
        const tone = item.readinessStatus === 'blocked' ? 'bad' : 'warn';
        return `<div class="validation-item" data-source-onboarding-quality="${escapeHtml(item.readinessStatus || 'warning')}">
          <span class="chip ${tone}">${escapeHtml(item.readinessStatus || 'warning')}</span>
          <strong>${escapeHtml(item.displayName || item.sourceId || '-')}</strong>
          <span>${escapeHtml(item.sourceKind || '-')} / ${escapeHtml(inputQuality.kind || '-')} / ${escapeHtml(inputQuality.locatorScheme || '-')}</span>
          <small>${escapeHtml(issueText)}</small>
        </div>`;
      }).join('');
    }
    function reliabilityTimelineTone(status, warningCount = 0) {
      if (status === 'live' && Number(warningCount || 0) === 0) return 'info';
      if (status === 'offline') return 'bad';
      return 'warn';
    }
    function renderReliabilityTimelineHealthHistory(payload = {}) {
      const summary = payload.reliabilityTimelineSummary || {};
      const items = Array.isArray(payload.reliabilityTimeline) ? payload.reliabilityTimeline : [];
      setMetricText('sourceReliabilityLiveCount', summary.live ?? 0);
      setMetricText('sourceReliabilityStaleCount', summary.stale ?? 0);
      setMetricText('sourceReliabilityOfflineCount', summary.offline ?? 0);
      setMetricText('sourceReliabilityWarningCount', summary.warningSources ?? 0);
      setMetricText('sourceReliabilityTransitionCount', summary.statusTransitionCount ?? 0);
      const total = Number(summary.sourceCount || items.length || 0);
      const stale = Number(summary.stale || 0);
      const offline = Number(summary.offline || 0);
      const warnings = Number(summary.warningSources || 0);
      if (reliabilityTimelineStatus) {
        reliabilityTimelineStatus.textContent = `${total}개 source / live ${summary.live ?? 0} / stale ${stale} / offline ${offline} / warning ${warnings}`;
      }
      if (!reliabilityTimelineList) return;
      const visibleItems = items
        .filter(item => item?.currentHealthStatus !== 'live' || Number(item?.sourceWarningCount || 0) > 0 || Number(item?.statusTransitionCount || 0) > 0)
        .slice(0, 8);
      if (visibleItems.length === 0) {
        reliabilityTimelineList.innerHTML = '<div class="empty"><strong>live</strong><span>표시할 source health 변화 이력이 없습니다.</span></div>';
        return;
      }
      reliabilityTimelineList.innerHTML = visibleItems.map(item => {
        const history = Array.isArray(item.healthHistory) ? item.healthHistory : [];
        const latest = history[0] || {};
        const warningsText = Array.isArray(item.warnings) && item.warnings.length > 0
          ? item.warnings.join(' / ')
          : 'warning 없음';
        const tone = reliabilityTimelineTone(item.currentHealthStatus, item.sourceWarningCount);
        return `<article class="source-reliability-timeline-item" data-source-reliability-timeline="${escapeHtml(item.currentHealthStatus || 'unknown')}">
          <div class="source-reliability-timeline-head">
            <span class="chip ${tone}">${escapeHtml(item.currentHealthStatus || 'unknown')}</span>
            <strong>${escapeHtml(item.displayName || item.sourceId || '-')}</strong>
            <a class="button button-secondary button-compact" href="${escapeHtml(item.auditRoute || '/ops/sources#auditArea=channels&auditPreset=source-health-state-change')}">Audit</a>
          </div>
          <p>${escapeHtml(item.currentHealthReason || 'not-checked')} · ${escapeHtml(item.sourceKind || '-')} · reconnect ${escapeHtml(item.reconnectCount ?? 0)}</p>
          <small>history ${escapeHtml(item.statusTransitionCount ?? 0)} · warnings ${escapeHtml(warningsText)} · latest ${escapeHtml(latest.summary || 'current health')}</small>
        </article>`;
      }).join('');
    }
    function renderSourceReliabilitySearchMetrics(payload = {}) {
      const summary = payload.sourceReliabilitySearchMetricsSummary || {};
      const filters = Array.isArray(payload.sourceHealthFilters) ? payload.sourceHealthFilters : [];
      const savedViews = Array.isArray(payload.savedReliabilityViews) ? payload.savedReliabilityViews : [];
      const results = Array.isArray(payload.sourceReliabilitySearchResults) ? payload.sourceReliabilitySearchResults : [];
      const reconnectMetricSummary = payload.reconnectMetricSummary || {};
      const staleMetricSummary = payload.staleMetricSummary || {};
      const offlineMetricSummary = payload.offlineMetricSummary || {};
      const boundaries = payload.boundaries || {};
      setMetricText('sourceReliabilityMatchedMetricCount', summary.matchedSourceCount ?? 0);
      setMetricText('sourceReliabilityReconnectMetricCount', reconnectMetricSummary.sources ?? summary.reconnectSources ?? 0);
      setMetricText('sourceReliabilityStaleMetricCount', staleMetricSummary.sources ?? summary.stale ?? 0);
      setMetricText('sourceReliabilityOfflineMetricCount', offlineMetricSummary.sources ?? summary.offline ?? 0);
      setMetricText('sourceReliabilitySavedViewCount', savedViews.length || summary.savedViewCount || 0);
      if (sourceReliabilitySearchStatus) {
        sourceReliabilitySearchStatus.textContent =
          `${summary.sourceCount ?? results.length ?? 0}개 source / matched ${summary.matchedSourceCount ?? 0} / reconnect ${reconnectMetricSummary.sources ?? 0} / stale ${staleMetricSummary.sources ?? 0} / offline ${offlineMetricSummary.sources ?? 0}`;
      }
      if (sourceReliabilitySearchFilterList) {
        sourceReliabilitySearchFilterList.innerHTML = filters.map(filter => (
          `<span class="source-reliability-search-card" data-source-reliability-filter="${escapeHtml(filter.key || 'all')}">
            <strong>${escapeHtml(filter.label || filter.key || 'filter')}</strong>
            <span>${escapeHtml(filter.matchedSourceCount ?? 0)} sources</span>
          </span>`
        )).join('') || '<span class="empty">filter 없음</span>';
      }
      if (sourceReliabilitySavedViewList) {
        sourceReliabilitySavedViewList.innerHTML = savedViews.map(view => (
          `<a class="source-reliability-search-card" href="${escapeHtml(view.route || '/ops/sources')}" data-source-reliability-saved-view="${escapeHtml(view.key || 'view')}">
            <strong>${escapeHtml(view.label || view.key || 'saved view')}</strong>
            <span>${escapeHtml(view.description || 'read-only preset')} · ${escapeHtml(view.matchedSourceCount ?? 0)} matches</span>
          </a>`
        )).join('') || '<span class="empty">saved view preset 없음</span>';
      }
      if (!sourceReliabilitySearchResultList) return;
      const visibleItems = results
        .filter(item => item?.healthStatus !== 'live' || Number(item?.sourceWarningCount || 0) > 0 || Number(item?.reconnectCount || 0) > 0)
        .slice(0, 8);
      if (visibleItems.length === 0) {
        sourceReliabilitySearchResultList.innerHTML = '<div class="empty"><strong>live</strong><span>현재 검색 결과에 재확인 대상이 없습니다.</span></div>';
        return;
      }
      sourceReliabilitySearchResultList.innerHTML = visibleItems.map(item => {
        const warningsText = Array.isArray(item.warnings) && item.warnings.length > 0
          ? item.warnings.join(' / ')
          : 'warning 없음';
        const tone = reliabilityTimelineTone(item.healthStatus, item.sourceWarningCount);
        return `<article class="source-reliability-search-result" data-source-reliability-metric="${escapeHtml(item.filterKey || 'needs-attention')}">
          <div class="source-reliability-timeline-head">
            <span class="chip ${tone}">${escapeHtml(item.healthStatus || 'unknown')}</span>
            <strong>${escapeHtml(item.displayName || item.sourceId || '-')}</strong>
            <a class="button button-secondary button-compact" href="${escapeHtml(item.auditRoute || '/ops/sources#auditArea=channels&auditPreset=source-health-state-change')}">Audit</a>
          </div>
          <p>${escapeHtml(item.healthReason || 'not-checked')} · ${escapeHtml(item.sourceKind || '-')} · reconnect ${escapeHtml(item.reconnectCount ?? 0)} · score ${escapeHtml(item.attentionScore ?? 0)}</p>
          <small>transitions ${escapeHtml(item.statusTransitionCount ?? 0)} · warnings ${escapeHtml(warningsText)}</small>
        </article>`;
      }).join('') + `<div class="source-reliability-search-boundary" data-source-reliability-metric="boundary">
        <span>savedViewsPersisted: ${escapeHtml(boundaries.savedViewsPersisted === true ? 'true' : 'false')}</span>
        <span>savedViewWritePerformed: ${escapeHtml(boundaries.savedViewWritePerformed === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function renderBackupRecoverySourceHandoff(payload = {}) {
      const summary = payload.backupRecoverySourceHandoffSummary || {};
      const sourceHealthSnapshotSummary = payload.sourceHealthSnapshotSummary || {};
      const inputs = Array.isArray(payload.sourceHandoffInputs) ? payload.sourceHandoffInputs : [];
      const recoveryValidationPlan = Array.isArray(payload.recoveryValidationPlan) ? payload.recoveryValidationPlan : [];
      const boundaries = payload.boundaries || {};
      setMetricText('sourceBackupHandoffInputCount', inputs.length);
      setMetricText('sourceBackupHandoffRecoveryPlanCount', summary.recoveryValidationPlanCount ?? recoveryValidationPlan.length);
      setMetricText('sourceBackupHandoffStaleCount', sourceHealthSnapshotSummary.stale ?? summary.staleSourceCount ?? 0);
      setMetricText('sourceBackupHandoffOfflineCount', sourceHealthSnapshotSummary.offline ?? summary.offlineSourceCount ?? 0);
      setMetricText('sourceBackupHandoffValidationReadyCount', summary.validationReadyCount ?? 0);
      if (sourceBackupHandoffStatus) {
        sourceBackupHandoffStatus.textContent =
          `${summary.sourceCount ?? 0}개 source / PublishedView ${summary.publishedViewCount ?? 0} / validation ready ${summary.validationReadyCount ?? 0}`;
      }
      if (sourceBackupHandoffInputList) {
        sourceBackupHandoffInputList.innerHTML = inputs.map(input => (
          `<a class="source-backup-handoff-card" href="${escapeHtml(input.route || '/ops/sources')}" data-source-backup-handoff-input="${escapeHtml(input.key || 'input')}">
            <strong>${escapeHtml(input.label || input.key || 'handoff input')}</strong>
            <span>${escapeHtml(input.validationStatus || 'unknown')} · ${escapeHtml(input.validationSummary || 'restore input')}</span>
            <small>${escapeHtml(input.source || 'source')} · affected ${escapeHtml(input.affectedSourceCount ?? 0)}</small>
          </a>`
        )).join('') || '<span class="empty">handoff input 없음</span>';
      }
      if (!sourceRecoveryValidationPlanList) return;
      sourceRecoveryValidationPlanList.innerHTML = recoveryValidationPlan.map(item => (
        `<a class="source-backup-handoff-card" href="${escapeHtml(item.route || '/ops/sources')}" data-source-recovery-validation-plan="${escapeHtml(item.key || 'validation')}">
          <strong>${escapeHtml(item.label || item.key || 'validation')}</strong>
          <span>${escapeHtml(item.status || 'unknown')}</span>
          <small>${escapeHtml(item.summary || 'restore validation')}</small>
        </a>`
      )).join('') + `<div class="source-backup-handoff-boundary" data-source-recovery-validation-plan="boundary">
        <span>sourceHealthSnapshotPersisted: ${escapeHtml(boundaries.sourceHealthSnapshotPersisted === true ? 'true' : 'false')}</span>
        <span>recoveryValidationPlanPersisted: ${escapeHtml(boundaries.recoveryValidationPlanPersisted === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function renderStagingRestoreValidationHandoff(payload = {}) {
      const checklist = Array.isArray(payload.stagingRestoreValidationChecklist) ? payload.stagingRestoreValidationChecklist : [];
      const artifact = payload.resultArtifactContract || {};
      const boundaries = payload.boundaries || {};
      if (sourceStagingRestoreValidationStatus) {
        sourceStagingRestoreValidationStatus.textContent =
          `${payload.selectedMode || 'staging-restore-validation-checklist-result-handoff'} / checklist ${checklist.length} / resultArtifactPersistedByRoute=${boundaries.resultArtifactPersistedByRoute === true ? 'true' : 'false'} / productionRestorePerformed=${boundaries.productionRestorePerformed === true ? 'true' : 'false'} / automaticRecoveryPerformed=${boundaries.automaticRecoveryPerformed === true ? 'true' : 'false'}`;
      }
      if (sourceStagingRestoreChecklistList) {
        sourceStagingRestoreChecklistList.innerHTML = checklist.map(item => (
          `<article class="source-backup-handoff-card" data-source-staging-restore-checklist="${escapeHtml(item.key || 'check')}">
            <strong>${escapeHtml(item.label || item.key || 'staging restore check')}</strong>
            <span>${escapeHtml(item.status || 'operator-required')} · ${escapeHtml(item.source || 'handoff source')}</span>
            <small>${escapeHtml((item.requiredEvidence || []).join(' / ') || 'evidence required')}</small>
          </article>`
        )).join('') || '<span class="empty">staging restore checklist 없음</span>';
      }
      if (sourceStagingRestoreResultArtifactList) {
        const fields = Array.isArray(artifact.requiredFields) ? artifact.requiredFields : [];
        sourceStagingRestoreResultArtifactList.innerHTML = `<article class="source-backup-handoff-card" data-source-staging-restore-result-artifact="${escapeHtml(artifact.schema || 'result-artifact')}">
          <strong>${escapeHtml(artifact.schema || 'media-server.ops.v390-staging-restore-validation-result.v1')}</strong>
          <span>${escapeHtml(artifact.artifactStatus || 'operator-supplied-after-staging-run')} · ${escapeHtml(artifact.storageScope || 'change-ticket-only')}</span>
          <small>${escapeHtml(fields.join(' / ') || 'required fields')}</small>
        </article><div class="source-backup-handoff-boundary" data-source-staging-restore-result-artifact="boundary">
          <span>resultArtifactPersistedByRoute: ${escapeHtml(boundaries.resultArtifactPersistedByRoute === true ? 'true' : 'false')}</span>
          <span>productionRestorePerformed: ${escapeHtml(boundaries.productionRestorePerformed === true ? 'true' : 'false')}</span>
          <span>automaticRecoveryPerformed: ${escapeHtml(boundaries.automaticRecoveryPerformed === true ? 'true' : 'false')}</span>
        </div>`;
      }
    }
    function renderOpsContinuityDrillWorkspace(contractPayload = {}, packagePayload = {}, driftPayload = {}) {
      const packageSummary = packagePayload.recoveryCandidatePackageSummary || {};
      const candidates = Array.isArray(packagePayload.recoveryCandidates) ? packagePayload.recoveryCandidates : [];
      const contractInputs = Array.isArray(contractPayload.v330HandoffInputs) ? contractPayload.v330HandoffInputs : [];
      const driftSummary = driftPayload.sourceHealthReplayDriftDiffSummary || {};
      const driftItems = Array.isArray(driftPayload.sourceHealthReplayDriftItems) ? driftPayload.sourceHealthReplayDriftItems : [];
      const packageBoundaries = packagePayload.boundaries || {};
      const validationReady = contractInputs.filter(item => item?.key || item?.label).length;
      const drillPackageReady = candidates.filter(item => item?.recoveryReadiness === 'ready').length;
      const blockedSources = candidates.filter(item => item?.recoveryReadiness === 'blocked').length + Number(driftSummary.blockedCount || 0);
      const driftChanged = Number(driftSummary.changedSourceCount || 0);
      setMetricText('source-continuity-drill-package-count', packageSummary.candidateCount ?? candidates.length);
      setMetricText('source-continuity-drill-validation-ready-count', validationReady);
      setMetricText('source-continuity-drill-blocked-count', blockedSources);
      setMetricText('source-continuity-drill-drift-count', driftChanged);
      if (sourceContinuityDrillStatus) {
        sourceContinuityDrillStatus.textContent =
          `${packageSummary.candidateCount ?? candidates.length} drill package sources / ready ${drillPackageReady} / blocked ${blockedSources} / drift ${driftChanged}`;
      }
      if (sourceContinuityDrillPackageList) {
        sourceContinuityDrillPackageList.innerHTML = candidates.slice(0, 8).map(item => (
          `<article class="source-continuity-drill-card" data-source-continuity-drill-package="${escapeHtml(item.recoveryReadiness || 'unknown')}">
            <strong>${escapeHtml(item.displayName || item.sourceId || 'source')}</strong>
            <span>${escapeHtml(item.recoveryReadiness || 'unknown')} · ${escapeHtml(item.sourceHealth?.status || 'unknown')}</span>
            <small>${escapeHtml(Array.isArray(item.readinessReasons) ? item.readinessReasons.join(' / ') : 'read-only package')}</small>
          </article>`
        )).join('') || '<span class="empty">drill package source 없음</span>';
      }
      if (sourceContinuityDrillValidationList) {
        sourceContinuityDrillValidationList.innerHTML = contractInputs.map(input => (
          `<a class="source-continuity-drill-card" href="${escapeHtml(input.route || '/ops/sources')}" data-source-continuity-drill-validation="${escapeHtml(input.key || 'validation')}">
            <strong>${escapeHtml(input.label || input.key || 'validation')}</strong>
            <span>${escapeHtml(input.boundary || 'read-only/no-write')}</span>
            <small>${escapeHtml(input.requiredFor || 'validation status')}</small>
          </a>`
        )).join('') || '<span class="empty">validation input 없음</span>';
      }
      if (!sourceContinuityDrillDriftList) return;
      sourceContinuityDrillDriftList.innerHTML = driftItems.slice(0, 8).map(item => (
        `<article class="source-continuity-drill-card" data-source-continuity-drill-drift="${escapeHtml(item.driftStatus || 'stable')}">
          <strong>${escapeHtml(item.sourceId || 'source')}</strong>
          <span>${escapeHtml(item.handoffStatus || 'unknown')} → ${escapeHtml(item.freshStatus || 'unknown')}</span>
          <small>stale ${escapeHtml(item.staleDelta ?? 0)} · offline ${escapeHtml(item.offlineDelta ?? 0)} · reconnect ${escapeHtml(item.reconnectDelta ?? 0)} · warning ${escapeHtml(item.warningDelta ?? 0)}</small>
        </article>`
      )).join('') + `<div class="source-continuity-drill-boundary" data-source-continuity-drill-drift="boundary">
        <span>automaticRecoveryPerformed: ${escapeHtml(packageBoundaries.automaticRecoveryPerformed === true ? 'true' : 'false')}</span>
        <span>sourceRegistryWritePerformed: ${escapeHtml(packageBoundaries.sourceRegistryWritePerformed === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function renderApprovalGatedRecoveryChecklistAudit(payload = {}) {
      const summary = payload.approvalGatedRecoveryChecklistSummary || {};
      const items = Array.isArray(payload.approvalGatedRecoveryChecklistItems) ? payload.approvalGatedRecoveryChecklistItems : [];
      const boundaries = payload.boundaries || {};
      setMetricText('source-recovery-checklist-ready-count', summary.readyCount ?? 0);
      setMetricText('source-recovery-checklist-blocked-count', summary.blockedCount ?? 0);
      setMetricText('source-recovery-checklist-field-smoke-needed-count', summary.fieldSmokeNeededCount ?? 0);
      setMetricText('source-recovery-checklist-not-run-count', summary.notRunCount ?? 0);
      if (sourceRecoveryChecklistStatus) {
        sourceRecoveryChecklistStatus.textContent =
          `${summary.itemCount ?? items.length} checklist items / ready ${summary.readyCount ?? 0} / blocked ${summary.blockedCount ?? 0} / field-smoke-needed ${summary.fieldSmokeNeededCount ?? 0} / not-run ${summary.notRunCount ?? 0}`;
      }
      if (!sourceRecoveryChecklistList) return;
      const cards = items.slice(0, 10).map(item => {
        const opsAuditLinkage = item.opsAuditLinkage || {};
        return `<article class="source-recovery-checklist-card" data-source-recovery-checklist-item="${escapeHtml(item.sourceId || 'source')}" data-source-recovery-checklist-status="${escapeHtml(item.readinessStatus || 'not-run')}">
          <div>
            <strong>${escapeHtml(item.displayName || item.sourceId || 'source')}</strong>
            <span>${escapeHtml(item.readinessStatus || 'not-run')} · ${escapeHtml(item.sourceKind || 'unknown')}</span>
          </div>
          <p>${escapeHtml(item.operatorNote || 'operator note required before manual recovery')}</p>
          <small>${escapeHtml(item.dryRunResult || 'dry-run result not-run')}</small>
          <a class="button button-secondary button-compact" href="${escapeHtml(opsAuditLinkage.auditRoute || '/ops/sources#auditArea=channels')}">Audit</a>
        </article>`;
      }).join('') || '<span class="empty">approval-gated recovery checklist 없음</span>';
      sourceRecoveryChecklistList.innerHTML = cards + `<div class="source-recovery-checklist-boundary" data-source-recovery-checklist-status="boundary">
        <span>automaticRecoveryPerformed: ${escapeHtml(boundaries.automaticRecoveryPerformed === true ? 'true' : 'false')}</span>
        <span>sourceRegistryWritePerformed: ${escapeHtml(boundaries.sourceRegistryWritePerformed === true ? 'true' : 'false')}</span>
        <span>opsAuditWritePerformed: ${escapeHtml(boundaries.opsAuditWritePerformed === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function renderDrillEvidenceExportCleanupManifest(payload = {}) {
      const summary = payload.drillEvidenceExportCleanupSummary || {};
      const artifactManifest = payload.redactedDrillArtifactManifest || {};
      const artifacts = Array.isArray(artifactManifest.artifactItems) ? artifactManifest.artifactItems : [];
      const cleanupManifest = payload.tmpCleanupManifest || {};
      const cleanupCandidates = Array.isArray(cleanupManifest.cleanupCandidates) ? cleanupManifest.cleanupCandidates : [];
      const scanBoundary = payload.sensitiveMaterialScanBoundary || {};
      const scanPatterns = Array.isArray(scanBoundary.scanPatterns) ? scanBoundary.scanPatterns : [];
      const boundaries = payload.boundaries || {};
      setMetricText('source-drill-evidence-retained-count', summary.retainedEvidenceCount ?? artifacts.length);
      setMetricText('source-drill-evidence-artifact-count', summary.artifactCount ?? artifacts.length);
      setMetricText('source-drill-evidence-cleanup-count', summary.cleanupCandidateCount ?? cleanupCandidates.length);
      setMetricText('source-drill-evidence-scan-count', summary.sensitiveScanPatternCount ?? scanPatterns.length);
      if (sourceDrillEvidenceManifestStatus) {
        sourceDrillEvidenceManifestStatus.textContent =
          `${summary.retainedEvidenceCount ?? artifacts.length} retained evidence / cleanup ${summary.cleanupCandidateCount ?? cleanupCandidates.length} / scan ${summary.sensitiveScanPatternCount ?? scanPatterns.length}`;
      }
      if (sourceDrillEvidenceArtifactList) {
        sourceDrillEvidenceArtifactList.innerHTML = artifacts.slice(0, 8).map(item => (
          `<article class="source-drill-evidence-manifest-card" data-source-drill-evidence-artifact="${escapeHtml(item.artifactKey || 'artifact')}">
            <strong>${escapeHtml(item.label || item.artifactKey || 'artifact')}</strong>
            <span>${escapeHtml(item.retained === true ? 'retained' : 'not-retained')} · ${escapeHtml(item.route || '/ops/sources')}</span>
            <small>${escapeHtml(item.retentionReason || 'minimum retained evidence')}</small>
          </article>`
        )).join('') || '<span class="empty">retained drill evidence 없음</span>';
      }
      if (sourceDrillEvidenceCleanupList) {
        sourceDrillEvidenceCleanupList.innerHTML = cleanupCandidates.slice(0, 8).map(item => (
          `<article class="source-drill-evidence-manifest-card" data-source-drill-evidence-cleanup="${escapeHtml(item.cleanupKey || 'cleanup')}">
            <strong>${escapeHtml(item.label || item.cleanupKey || 'cleanup')}</strong>
            <span>${escapeHtml(item.status || 'not-run')} · ${escapeHtml(item.scope || '/tmp')}</span>
            <small>${escapeHtml(item.reason || 'cleanup recorded; not executed')}</small>
          </article>`
        )).join('') || '<span class="empty">cleanup candidate 없음</span>';
      }
      if (!sourceDrillEvidenceScanList) return;
      sourceDrillEvidenceScanList.innerHTML = scanPatterns.slice(0, 8).map(pattern => (
        `<article class="source-drill-evidence-manifest-card" data-source-drill-evidence-scan="${escapeHtml(pattern || 'pattern')}">
          <strong>${escapeHtml(pattern || 'sensitive material')}</strong>
          <span>excluded from redacted manifest</span>
          <small>viewer/client/API raw material 비노출 경계</small>
        </article>`
      )).join('') + `<div class="source-drill-evidence-manifest-boundary" data-source-drill-evidence-cleanup="boundary">
        <span>artifactExportExecuted: ${escapeHtml(boundaries.artifactExportExecuted === true ? 'true' : 'false')}</span>
        <span>cleanupExecutionPerformed: ${escapeHtml(boundaries.cleanupExecutionPerformed === true ? 'true' : 'false')}</span>
        <span>temporaryCleanupExecuted: ${escapeHtml(boundaries.temporaryCleanupExecuted === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function renderFieldBridgeConditionGates(payload = {}) {
      const summary = payload.fieldBridgeConditionGateSummary || {};
      const gates = Array.isArray(payload.fieldBridgeConditionGates) ? payload.fieldBridgeConditionGates : [];
      const sourceOnlyPassPolicy = payload.sourceOnlyPassPolicy || {};
      const conditions = Array.isArray(payload.fieldSmokeConditions) ? payload.fieldSmokeConditions : [];
      const boundaries = payload.boundaries || {};
      setMetricText('source-field-bridge-gate-count', summary.gateCount ?? gates.length);
      setMetricText('source-field-bridge-field-smoke-count', summary.fieldSmokeNeededCount ?? gates.length);
      setMetricText('source-field-bridge-blocked-count', summary.blockedCount ?? gates.length);
      setMetricText('source-field-bridge-approval-count', summary.approvalRequiredCount ?? gates.length);
      if (sourceFieldBridgeGateStatus) {
        sourceFieldBridgeGateStatus.textContent =
          `${summary.gateCount ?? gates.length} gates / field-smoke-needed ${summary.fieldSmokeNeededCount ?? gates.length} / source-only PASS accepted ${sourceOnlyPassPolicy.sourceOnlyPassAccepted === true ? 'true' : 'false'}`;
      }
      if (sourceFieldBridgeGateList) {
        sourceFieldBridgeGateList.innerHTML = gates.slice(0, 8).map(gate => (
          `<article class="source-field-bridge-gate-card" data-source-field-bridge-gate="${escapeHtml(gate.gateKey || 'gate')}">
            <strong>${escapeHtml(gate.label || gate.gateKey || 'field bridge')}</strong>
            <span>${escapeHtml(gate.fieldSmokeStatus || 'field-smoke-needed')} · ${escapeHtml(gate.executionStatus || 'not-run')} · ${escapeHtml(gate.bridgeKind || 'bridge')}</span>
            <small>${escapeHtml(gate.conditionSummary || 'endpoint, credential, and operator approval required')}</small>
            <div class="source-field-bridge-gate-boundary">
              <span>endpointRequired: ${escapeHtml(gate.endpointRequired === true ? 'true' : 'false')}</span>
              <span>credentialRequired: ${escapeHtml(gate.credentialRequired === true ? 'true' : 'false')}</span>
              <span>operatorApprovalRequired: ${escapeHtml(gate.operatorApprovalRequired === true ? 'true' : 'false')}</span>
            </div>
          </article>`
        )).join('') || '<span class="empty">field bridge condition gate 없음</span>';
      }
      if (!sourceFieldBridgeBoundaryList) return;
      sourceFieldBridgeBoundaryList.innerHTML = `<article class="source-field-bridge-gate-card" data-source-field-bridge-boundary="source-only-pass">
        <strong>source-only PASS boundary</strong>
        <span>sourceOnlyPassAccepted: ${escapeHtml(sourceOnlyPassPolicy.sourceOnlyPassAccepted === true ? 'true' : 'false')}</span>
        <small>local/source-only PASS는 ONVIF 실기기, external WHEP/TURN, real cloud/VLM provider field smoke PASS로 승격하지 않습니다.</small>
      </article>` + conditions.slice(0, 8).map(condition => (
        `<article class="source-field-bridge-gate-card" data-source-field-bridge-condition="${escapeHtml(condition || 'condition')}">
          <strong>${escapeHtml(condition || 'field smoke condition')}</strong>
          <span>required before release PASS</span>
          <small>fieldSmokeExecuted: ${escapeHtml(boundaries.fieldSmokeExecuted === true ? 'true' : 'false')}</small>
        </article>`
      )).join('') + `<div class="source-field-bridge-gate-boundary" data-source-field-bridge-boundary="execution">
        <span>endpointProbePerformed: ${escapeHtml(boundaries.endpointProbePerformed === true ? 'true' : 'false')}</span>
        <span>credentialProbePerformed: ${escapeHtml(boundaries.credentialProbePerformed === true ? 'true' : 'false')}</span>
        <span>vlmProviderCalled: ${escapeHtml(boundaries.vlmProviderCalled === true ? 'true' : 'false')}</span>
      </div>`;
    }
    function setFormDisabled(disabled) {
      const writable = canWriteSources();
      for (const element of Array.from(channelForm.elements)) {
        if (element.closest('#camera-actions')) continue;
        element.disabled = disabled || !writable;
      }
      saveButton.hidden = disabled || !writable;
      steps.addresses?.refresh();
      if (!disabled && currentChannelId) channelMode.textContent = '';
    }
    function setGeneratedChannelId(value) {
      const normalized = String(value || '').trim();
      channelForm.elements.channelId.value = normalized;
      const display = document.querySelector('#channel-id-display');
      if (display) {
        display.textContent = normalized || '자동 배정';
        display.dataset.empty = normalized ? 'false' : 'true';
      }
      channelIdBadge.textContent = normalized || '-';
    }
    function updateKindFields() {
      const kind = channelForm.elements.kind.value || 'file';
      document.querySelectorAll('[data-source-kind]').forEach(field => {
        const kinds = String(field.dataset.sourceKind || '').split(/\s+/).filter(Boolean);
        field.hidden = !kinds.includes(kind);
      });
    }
    function syncEditorChrome(mode, id) {
      editorMode = mode;
      currentChannelId = id || '';
      const isView = mode === 'view';
      const isClone = mode === 'clone';
      const isNew = mode === 'new' || isClone;
      channelMode.textContent = isClone ? '복제' : (isNew ? '새 채널' : (isView ? '상세' : '수정 중'));
      const visibleId = channelForm.elements.channelId.value || id || currentChannelId;
      setGeneratedChannelId(visibleId);
      channelIdBadge.textContent = visibleId || '-';
      channelTitle.textContent = isNew
        ? (isClone ? '채널 복제' : '채널 추가')
        : `채널 ${channelForm.elements.channelId.value || id}`;
      channelHelp.textContent = isView
        ? '저장된 내용입니다.'
        : (isClone ? '복제본은 기본 비활성 상태로 저장됩니다.' : '값을 바꾼 뒤 저장합니다.');
      closeChannelButton.textContent = '닫기';
      saveButton.textContent = '저장';
      setFormDisabled(isView);
    }
    const mainGrid = document.querySelector('.ops-channels-main-grid');
    const cameraActions = document.querySelector('#camera-actions');
    const search = document.querySelector('#camera-search');
    const filter = document.querySelector('#camera-filter');
    const autoplay = document.getElementById('camera-auto');
    autoplay.onchange = () => { if (!channelPanel.hidden) showCamera(); };
    const diagnosticView = document.querySelector('#camera-diagnostic-view');
    const technical = document.querySelector('#camera-technical');
    const picker = document.querySelector('#camera-diagnostic-picker');
    const historyPanel = document.querySelector('.ops-channels-audit-panel');
    const diagnosticSections = [...channelWorkspace.querySelectorAll('section.ops-workspace-wide')];
    const more = document.querySelector('#channel-more');
    let preview, guard, health = [], states;
    let initialChannel = '';
    // 주소는 표시용 문자열이 아닌 실제 저장할 값으로 비교한다.
    function channelValues() {
      const values = new FormData(channelForm);
      // 파일 탐색이 뒤늦게 끝나도 다른 방식의 채널에는 변경을 만들지 않는다.
      if (values.get('kind') !== 'file') values.delete('file');
      return JSON.stringify([currentChannelEnabled,...values]);
    }
    function syncChannelDirty() {
      guard.changed(channelValues() !== initialChannel);
    }
    const text = (ko, en) => steps.label(ko, en);

    function viewMode(mode) {
      mainGrid.hidden = mode !== 'list';
      historyPanel.hidden = mode !== 'audit';
      diagnosticView.hidden = mode !== 'diagnostic';
      for (const [id,active] of [['channel-diagnostics',!diagnosticView.hidden],['channel-audit',!historyPanel.hidden]]) {
        const button = document.getElementById(id);
        button.setAttribute('aria-pressed',String(active));
        button.querySelector('span').textContent = active ? text('목록','List') :
          id === 'channel-diagnostics' ? text('진단','Diagnostics') : text('변경 이력','History');
      }
      if (mainGrid.hidden) preview.close();
      else if (!channelPanel.hidden) showCamera();
      if (!historyPanel.hidden) renderOpsAuditTrail('channel-audit-list','channels');
      if (!diagnosticView.hidden) {
        if (diagnosticsReady) displayDiagnostic();
        else refreshDiagnostics();
      }
    }
    function translateCamera() {
      steps.addresses?.refresh();
      states = {live:text('정상','Live'),waiting:text('대기','Standby'),disabled:text('비활성','Disabled'),
        lost:text('끊김','Disconnected'),late:text('지연','Delayed'),unknown:text('확인 불가','Unknown')};
      const previous = filter.value;
      filter.replaceChildren(...Object.entries({'':text('모든 상태','All statuses'), ...states}).map(([v,k])=>new Option(k,v)));
      filter.value = previous;
      const labels = [['입력 점검','Inputs'],['상태 이력','Health history'],['이력 검색','History search'],
        ['백업과 복원','Backup and restore'],['복구 훈련','Recovery drill'],['복구 승인','Recovery approval'],
        ['훈련 자료 정리','Evidence cleanup'],['현장 연결','Field connection']];
      const index = picker.selectedIndex;
      picker.replaceChildren(...labels.map(([ko,en],i)=>new Option(text(ko,en),String(i))));
      picker.selectedIndex = Math.max(0,index);
      renderChannels(loadedSources,loadedViews);
      if (!diagnosticView.hidden) displayDiagnostic();
      if (!diagnosticView.hidden || !historyPanel.hidden) {
        document.querySelector('[aria-pressed=true][id^=channel-] span').textContent = text('목록','List');
      }
      const policy = document.getElementById('channelScopePolicy');
      policy.textContent = text('읽기 전용','Read only');
    }
    function renderChannels(sources, views) {
      const term = search.value.trim().toLowerCase();
      const rows = channelRows(sources, views).map(row=>{
        const matches = health.filter(item=>item.sourceId===row.id);
        const state = steps.statusOf(matches.length === 1 ? matches[0] : undefined);
        return {...row, state, name:row.view?.displayName || row.source.displayName || row.id,
          location:[...new Set(sourceLocationParts(row.source))].join(' / ')};
      }).filter(row=>(!filter.value || row.state===filter.value) &&
        [row.name,row.location,row.id].some(s=>s.toLowerCase().includes(term)));
      document.getElementById('camera-count').textContent = rows.length + text('대',' cameras');
      channelBody.innerHTML = rows.map(({source,view,id,name,location,state})=>{
        const kind = isOnvifSource(source) ? 'ONVIF' : source.kind === 'file' ? text('파일','File') : source.kind.toUpperCase();
        const visibility = view && view.enabled !== false ? text('공개','Visible') : text('비공개','Private');
        return `<tr aria-selected="${currentChannelId===id && !channelPanel.hidden}">
          <td><button type="button" class="channel-name-stack" data-view-channel="${escapeHtml(id)}"><strong>${escapeHtml(name)}</strong></button></td>
          <td>${escapeHtml(location || '—')}</td><td>${escapeHtml(kind)}</td>
          <td><span class="camera-health" data-state="${state}">${states[state]}</span></td><td>${visibility}<span class="camera-enabled">${source.enabled === false ? text('중지','Disabled') : text('활성','Enabled')}</span></td></tr>`;
      }).join('') || `<tr><td colspan="5" class="manage-empty">${sources.length ? text('검색 결과가 없습니다.','No matches.') : text('등록된 카메라가 없습니다.','No cameras yet.')}</td></tr>`;
    }
    function showCamera() {
      const source = findSource(currentChannelId);
      const view = findChannelView(currentChannelId);
      const active = source?.enabled !== false && view?.enabled !== false;
      const id = escapeHtml(currentChannelId);
      const disabled = sourceWriteDisabledAttr();
      cameraActions.innerHTML = source ? `
        <button type="button" data-clone-channel="${id}"${disabled}>복제</button>
        <button type="button" data-toggle-channel="${id}"${disabled}>${active ? '비활성화' : '적용'}</button>
        <button type="button" data-open-client-live="${id}" ${!view?.viewId || !active ? 'disabled' : ''}>라이브 보기</button>
        <button type="button" class="danger" data-delete-channel="${id}"${disabled}>삭제</button>
        <a href="/ops/rules#channel=${id}" data-camera-rules>${text('분석 설정','Set up analysis')}</a>
        <span>${text('라이브 주소 복사','Copy live URL')}</span>${streamButtonsForChannel(source,'raw')}
        <span>${text('분석 주소 복사','Copy analysis URL')}</span>${streamButtonsForChannel(source,'va')}` : '';
      bindChannelRowActions();
      document.getElementById('channel-preview').hidden = !source || !autoplay.checked;
      if (!autoplay.checked) preview.close();
      else preview.select(source ? currentChannelId : '',view?.viewId || '',active);
      channelBody.querySelectorAll('[data-view-channel]').forEach(b=>b.closest('tr').setAttribute('aria-selected',String(b.dataset.viewChannel===currentChannelId)));
    }
    channelBody.addEventListener('click',event=>{
      const id = event.target.closest('tr')?.querySelector('[data-view-channel]')?.dataset.viewChannel;
      if (id) openChannel(id);
    });
    function bindChannelRowActions() {
      document.querySelectorAll('[data-clone-channel]').forEach(button => {
        button.addEventListener('click', () => {
          if (!canWriteSources()) return setStatus('카메라 편집 권한이 필요합니다.', true);
          openChannel(button.dataset.cloneChannel || '', 'clone');
        });
      });
      document.querySelectorAll('[data-toggle-channel]').forEach(button => {
        button.addEventListener('click', () => {
          if (!canWriteSources()) return setStatus('카메라 편집 권한이 필요합니다.', true);
          toggleChannelEnabled(button.dataset.toggleChannel || '');
        });
      });
      document.querySelectorAll('[data-copy-stream-channel]').forEach(button => {
        button.addEventListener('click', () => copyChannelStreamUrl(
          button.dataset.copyStreamChannel || '',
          button.dataset.copyStreamType || '',
          button.dataset.copyStreamMode || 'raw',
          button
        ));
      });
      document.querySelectorAll('[data-open-client-live]').forEach(button => {
        button.addEventListener('click', () => openClientLiveForChannel(button.dataset.openClientLive || ''));
      });
      document.querySelectorAll('[data-delete-channel]').forEach(button => {
        button.addEventListener('click', () => {
          if (!canWriteSources()) return setStatus('카메라 편집 권한이 필요합니다.', true);
          deleteChannel(button.dataset.deleteChannel || '');
        });
      });
    }
    function sourceUsesFile(file, exceptSourceId = '') {
      const normalized = String(file || '').trim();
      if (!normalized) return false;
      const except = String(exceptSourceId || '').trim();
      return loadedSources.some(source => (
        String(source?.sourceId || '') !== except &&
        String(source?.kind || 'file') === 'file' &&
        String(source?.file || '').trim() === normalized
      ));
    }
    function preferredUnusedFile(files, preferred = '', exceptSourceId = '') {
      const preferredValue = String(preferred || '').trim();
      if (preferredValue && files.includes(preferredValue) && !sourceUsesFile(preferredValue, exceptSourceId)) {
        return preferredValue;
      }
      return files.find(file => !sourceUsesFile(file, exceptSourceId)) || preferredValue || files[0] || '';
    }
    async function loadFileOptions(selected = '', options = {}) {
      const { signal } = selection;
      const select = channelForm.elements.file;
      try {
        const payload = await requestJson('/lab/files', { signal });
        if (signal.aborted) return;
        const files = Array.isArray(payload.files) ? payload.files : [];
        if (files.length === 0) return;
        if (selected && options.exceptSourceId && !files.includes(selected)) files.unshift(selected);
        const previous = selected || select.value || payload.defaultFile || files[0];
        if (select.dataset.touched === 'true') return;
        setSelectOptions(select, files);
        select.value = selected && options.exceptSourceId ? selected : preferredUnusedFile(files, previous, options.exceptSourceId || '');
      } catch (error) {
        if (signal.aborted) return;
        setStatus(`파일 목록 로드 실패: ${error.message}`, true);
      }
    }
    function sourcePayloadFromRecord(source, enabled) {
      const payload = {
        sourceId: source.sourceId,
        displayName: source.displayName || source.sourceId,
        kind: source.kind || 'file',
        enabled,
        tags: Array.isArray(source.tags) ? source.tags : [],
        ownerGroup: source.ownerGroup || '',
        site: source.site || '',
        group: source.group || '',
        floor: source.floor || '',
        zone: source.zone || ''
      };
      const legacyMaxBytes = Number(source.recording?.quotaBytes || 10737418240);
      const legacyMaxAgeMs = Number(source.recording?.retentionDays || 7) * 86400000;
      payload.recording = {
        enabled: source.recording?.enabled === true,
        continuousMaxBytes: Number(source.recording?.continuousMaxBytes ?? legacyMaxBytes),
        continuousMaxAgeMs: Number(source.recording?.continuousMaxAgeMs ?? legacyMaxAgeMs),
        eventMaxBytes: Number(source.recording?.eventMaxBytes ?? legacyMaxBytes),
        eventMaxAgeMs: Number(source.recording?.eventMaxAgeMs ?? legacyMaxAgeMs),
        storagePath: source.recording?.storagePath || '',
        revision: Number(source.recording?.revision || 1)
      };
      if (source.file) payload.file = source.file;
      if (source.rtspUrl) payload.rtspUrl = source.rtspUrl;
      if (source.webrtcSourceId) payload.webrtcSourceId = source.webrtcSourceId;
      if (source.whepUrl) payload.whepUrl = source.whepUrl;
      if (source.httpUrl) payload.httpUrl = source.httpUrl;
      return payload;
    }
    function viewPayloadFromRecord(view, source, enabled) {
      const id = view.viewId || source.sourceId;
      return {
        viewId: id,
        displayName: view.displayName || source.displayName || id,
        sourceId: view.sourceId || source.sourceId,
        defaultRuleId: view.defaultRuleId || '',
        allowedRuleIds: Array.isArray(view.allowedRuleIds) ? view.allowedRuleIds : [],
        allowedOverlayModes: Array.isArray(view.allowedOverlayModes) && view.allowedOverlayModes.length > 0 ? view.allowedOverlayModes : ['raw', 'va-overlay', 'va-rule'],
        showDashboard: view.showDashboard !== false,
        showEvents: view.showEvents !== false,
        showMetadataSummary: view.showMetadataSummary !== false,
        clientGroups: Array.isArray(view.clientGroups) ? view.clientGroups : [],
        maxTiles: Number(view.maxTiles || 1),
        enabled
      };
    }
    async function resetChannelForm(mode = 'new') {
      selectPair();
      const { signal } = selection;
      await ensureOpsPrincipalLoaded();
      if (signal.aborted) return;
      if (!canWriteSources()) {
        setStatus('카메라 편집 권한이 필요합니다.', true);
        return;
      }
      setChannelRoute('');
      channelForm.reset();
      channelForm.elements.recordingQuotaBytes.value = '10737418240';
      channelForm.elements.recordingRetentionDays.value = '7';
      channelForm.elements.recordingEnabled.checked = false;
      setGeneratedChannelId(nextChannelId());
      currentChannelEnabled = true;
      currentRecordingPolicy = null;
      setChannelValidation('');
      updateKindFields();
      loadFileOptions();
      setOpsDetailPanelOpen(channelPanel, true);
      syncEditorChrome(mode, '');
      initialChannel = channelValues();
      const id = channelForm.elements.channelId.value;
      showProgress({ state: 'draft', id, viewId: id });
      mainGrid.dataset.detail = '';
      more.open = false;
      channelPanel.scrollTop = 0;
      showCamera();
      channelForm.elements.displayName.focus();
    }
    function fillChannel(id, mode = 'view') {
      const source = findSource(id) || {};
      const view = findChannelView(id) || {};
      const isClone = mode === 'clone';
      if (isClone) selectPair();
      else selectPair(findSource(id), findChannelView(id));
      setGeneratedChannelId(isClone ? nextChannelId() : id);
      const visibleId = channelForm.elements.channelId.value;
      const linked = !isClone && !!view.viewId && !!source.sourceId;
      showProgress({
        state: recoveryRequired.has(visibleId) ? 'recovery' : (linked ? 'confirmed' : 'draft'),
        id: visibleId, viewId: isClone ? visibleId : (view.viewId || id),
        source: !isClone && !!source.sourceId, view: linked,
        active: source.enabled !== false && view.enabled !== false
      });
      channelForm.elements.displayName.value = view.displayName || source.displayName || '';
      channelForm.elements.kind.value = isOnvifSource(source) ? 'onvif' : (['hls', 'youtube'].includes(source.kind) ? 'http' : source.kind || 'file');
      setSelectOptions(channelForm.elements.file, source.file ? [source.file] : []);
      loadFileOptions(source.file || '', { exceptSourceId: isClone ? '' : id });
      steps.addresses.set('onvifStreamUrl', onvifStreamUriForSource(source));
      steps.addresses.set('rtspUrl', source.rtspUrl || '');
      channelForm.elements.webrtcSourceId.value = source.webrtcSourceId || '';
      steps.addresses.set('whepUrl', source.whepUrl || '');
      steps.addresses.set('httpUrl', source.httpUrl || '');
      channelForm.elements.site.value = source.site || '';
      channelForm.elements.group.value = source.group || source.ownerGroup || '';
      channelForm.elements.floor.value = source.floor || '';
      channelForm.elements.zone.value = source.zone || '';
      channelForm.elements.recordingEnabled.checked = source.recording?.enabled === true;
      currentRecordingPolicy = source.recording
        ? JSON.parse(JSON.stringify(source.recording))
        : null;
      channelForm.elements.recordingQuotaBytes.value = String(
        source.recording?.continuousMaxBytes ?? source.recording?.quotaBytes ?? 10737418240
      );
      const continuousMaxAgeMs = Number(
        source.recording?.continuousMaxAgeMs ?? (Number(source.recording?.retentionDays || 7) * 86400000)
      );
      channelForm.elements.recordingRetentionDays.value = String(continuousMaxAgeMs / 86400000);
      channelForm.elements.recordingStoragePath.value = source.recording?.storagePath || '';
      channelForm.elements.allowedRuleIds.value = channelListText(view.allowedRuleIds);
      channelForm.elements.clientGroups.value = channelListText(view.clientGroups);
      channelForm.elements.published.checked = !isClone && !!view.viewId && view.enabled !== false;
      currentChannelEnabled = isClone ? false : (source.enabled !== false && view.enabled !== false);
      if (isClone && channelForm.elements.displayName.value) {
        channelForm.elements.displayName.value = `${channelForm.elements.displayName.value} 복제`;
      }
      updateKindFields();
      setChannelValidation('');
      setOpsDetailPanelOpen(channelPanel, true);
      syncEditorChrome(mode, isClone ? '' : id);
      initialChannel = channelValues();
      mainGrid.dataset.detail = '';
      more.open = false;
      channelPanel.scrollTop = 0;
      showCamera();
    }
    function selectedProfileLabel(profile) {
      if (!profile || typeof profile !== 'object') return '';
      const parts = [
        profile.name,
        profile.mediaApi,
        profile.encoding,
        Number(profile.width || 0) > 0 && Number(profile.height || 0) > 0
          ? `${profile.width}x${profile.height}`
          : '',
        Number(profile.fps || 0) > 0 ? `${profile.fps}fps` : ''
      ].filter(Boolean);
      return parts.join(' / ');
    }
    function parseOnvifProbeFixtureInput() {
      const fixtureText = String(onvifProbeDraftInput?.value || '').trim();
      if (!fixtureText) return null;
      try {
        return JSON.parse(fixtureText);
      } catch (_) {
        return null;
      }
    }
    function liveRtspProbeProfiles(fixture) {
      return (Array.isArray(fixture?.mediaProfiles) ? fixture.mediaProfiles : [])
        .filter(profile => profile && profile.token && onvifTransportFromUri(profile.streamUri)?.rtspUrl);
    }
    function preferredProbeProfileToken(fixture, profiles) {
      const explicit = String(fixture?.draftDecision?.selectedProfileToken || '').trim();
      if (explicit && profiles.some(profile => profile.token === explicit)) return explicit;
      const selected = profiles.find(profile => profile.selected);
      return selected?.token || profiles[0]?.token || '';
    }
    function renderOnvifProbeProfiles(fixture) {
      if (!onvifProbeProfileSelect) return;
      const profiles = liveRtspProbeProfiles(fixture);
      const previous = String(onvifProbeProfileSelect.value || '').trim();
      if (profiles.length === 0) {
        onvifProbeProfileSelect.innerHTML = '<option value="">profile 후보 없음</option>';
        onvifProbeProfileSelect.disabled = true;
        return;
      }
      onvifProbeProfileSelect.innerHTML = profiles.map(profile =>
        `<option value="${escapeHtml(profile.token)}">${escapeHtml(selectedProfileLabel(profile) || profile.token)}</option>`
      ).join('');
      onvifProbeProfileSelect.value = previous && profiles.some(profile => profile.token === previous)
        ? previous
        : preferredProbeProfileToken(fixture, profiles);
      onvifProbeProfileSelect.disabled = false;
    }
    function fixtureWithSelectedProbeProfile(fixture) {
      const profiles = liveRtspProbeProfiles(fixture);
      if (profiles.length === 0) return fixture;
      const token = String(onvifProbeProfileSelect?.value || preferredProbeProfileToken(fixture, profiles)).trim();
      const profile = profiles.find(item => item.token === token) || profiles[0];
      const next = JSON.parse(JSON.stringify(fixture));
      next.draftDecision = next.draftDecision || {};
      next.draftDecision.selectedProfileToken = profile.token;
      next.draftDecision.expectedSourceDraft = next.draftDecision.expectedSourceDraft || {};
      next.draftDecision.expectedSourceDraft.kind = 'rtsp';
      next.draftDecision.expectedSourceDraft.rtspUrl = profile.streamUri;
      next.draftDecision.expectedSourceDraft.displayName =
        next.draftDecision.expectedSourceDraft.displayName || profile.name || profile.token;
      next.draftDecision.expectedPublishedViewDraft =
        next.draftDecision.expectedPublishedViewDraft || {};
      next.draftDecision.expectedPublishedViewDraft.displayName =
        next.draftDecision.expectedPublishedViewDraft.displayName ||
        next.draftDecision.expectedSourceDraft.displayName;
      return next;
    }
    function applyOnvifDraftToChannelForm(payload) {
      if (pendingSave || saving) return;
      const sourceDraft = payload?.sourceDraft || {};
      const viewDraft = payload?.publishedViewDraft || {};
      const channelId = String(channelForm.elements.channelId.value || currentChannelId || nextChannelId()).trim();
      const displayName = String(viewDraft.displayName || sourceDraft.displayName || channelId).trim();
      const streamUri = String(sourceDraft.rtspUrl || sourceDraft.httpUrl || sourceDraft.whepUrl || '').trim();
      if (!onvifTransportFromUri(streamUri)) {
        throw new Error('Probe draft에서 저장 가능한 ONVIF 스트림 URI를 찾을 수 없습니다.');
      }
      setGeneratedChannelId(channelId);
      channelForm.elements.displayName.value = displayName;
      channelForm.elements.kind.value = 'onvif';
      steps.addresses.set('onvifStreamUrl', streamUri);
      channelForm.elements.published.checked = viewDraft.enabled !== false;
      currentChannelEnabled = sourceDraft.enabled !== false && viewDraft.enabled !== false;
      updateKindFields();
      setChannelValidation('');
      syncEditorChrome(editorMode === 'view' ? 'edit' : editorMode, currentChannelId);
      syncChannelDirty();
      const profileText = selectedProfileLabel(payload?.selectedProfile);
      setOnvifProbeDraftStatus(
        `Probe draft 적용: 채널 #${channelId}${profileText ? ` (${profileText})` : ''}`
      );
      renderOnvifCredentialGate(payload?.credentialGate);
      setStatus('');
      showToast(`ONVIF probe draft 적용 완료: 채널 #${channelId}`);
    }
    async function applyOnvifProbeDraft() {
      cancelProbe();
      if (pendingSave || saving || !canWriteSources()) return;
      const fixtureText = String(onvifProbeDraftInput?.value || '').trim();
      if (!fixtureText) {
        setOnvifProbeDraftStatus('ONVIF probe fixture 입력이 필요합니다.', true);
        return;
      }
      let fixture = null;
      try {
        fixture = JSON.parse(fixtureText);
      } catch (error) {
        setOnvifProbeDraftStatus('ONVIF probe fixture JSON을 파싱할 수 없습니다.', true);
        return;
      }
      renderOnvifProbeProfiles(fixture);
      probeRequest = new AbortController();
      const { signal } = probeRequest;
      try {
        const payload = await requestJson('/ops/api/onvif/import-draft', {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fixtureWithSelectedProbeProfile(fixture))
        });
        if (signal.aborted) return;
        const principal = await requestJson('/auth/whoami', { signal });
        if (signal.aborted) return;
        opsPrincipal = principal;
        applySourceWriteAccessUi();
        if (canWriteSources()) applyOnvifDraftToChannelForm(payload);
      } catch (error) {
        if (signal.aborted) return;
        setOnvifProbeDraftStatus(`Probe draft 적용 실패: ${error.message}`, true);
      }
    }
    function setChannelRoute(id) {
      const params = hashParams();
      if (id) params.set('channel', id);
      else params.delete('channel');
      const hash = params.toString();
      const target = location.pathname + location.search + (hash ? '#' + hash : '');
      if (target !== location.pathname + location.search + location.hash) history.pushState(null, '', target);
      pendingChannelRoute = false;
    }
    function openChannel(id, mode = canWriteSources() ? 'edit' : 'view') {
      if (!id || !guard.discard()) return;
      setChannelRoute(mode === 'clone' ? '' : id);
      fillChannel(id, mode);
      if (mode === 'clone') channelForm.elements.displayName.focus();
      if (matchMedia('(max-width:900px)').matches) window.scrollTo(0,0);
    }
    function validateChannelForm(form) {
      const data = formDataObject(form);
      if (!isNumericChannelId(data.channelId)) return '채널 ID는 1 이상의 숫자만 사용할 수 있습니다.';
      if (!String(data.displayName || '').trim()) return '채널 이름이 필요합니다.';
      const kind = data.kind || 'file';
      const locatorByKind = {
        file: data.file,
        onvif: data.onvifStreamUrl,
        rtsp: data.rtspUrl,
        webrtc: data.webrtcSourceId,
        whep: data.whepUrl,
        http: data.httpUrl
      };
      if (!(locatorByKind[kind] || '').trim()) {
        if (kind === 'webrtc') return 'WHIP publish로 등록된 Source ID가 필요합니다.';
        if (kind === 'whep') return '외부 WHEP playback endpoint URL이 필요합니다.';
        return `${kindLabel(kind)} 입력값이 필요합니다.`;
      }
      if (kind === 'onvif' && !onvifTransportFromUri(data.onvifStreamUrl)) {
        return 'ONVIF 스트림 URI는 rtsp://, rtsps://, http://, https:// 중 하나로 시작해야 합니다.';
      }
      if (kind === 'onvif' && uriContainsAuthorityCredential(data.onvifStreamUrl)) {
        return 'ONVIF stream URI에는 username/password를 포함할 수 없습니다.';
      }
      try {
        channelList(data.allowedRuleIds, baseline.view?.allowedRuleIds);
        channelList(data.clientGroups, baseline.view?.clientGroups);
      } catch {
        return document.documentElement.lang.startsWith('en')
          ? 'Use an array of names such as ["North Wing", "East"].'
          : '이름 목록은 ["북쪽 건물", "동관"]처럼 입력하세요.';
      }
      if (!Number.isSafeInteger(Number(data.recordingQuotaBytes)) ||
          !Number.isSafeInteger(retentionMs(data.recordingRetentionDays, currentRecordingPolicy?.continuousMaxAgeMs))) {
        return document.documentElement.lang.startsWith('en') ? 'Check the recording limits.' : '녹화 한도와 보존 기간을 확인하세요.';
      }
      if (data.recordingEnabled && Number(data.recordingQuotaBytes || 0) <= 0) {
        return '상시녹화 사용 시 녹화 용량은 1 이상이어야 합니다.';
      }
      if (Number(data.recordingRetentionDays || 0) < 0) return '녹화 보존 일수는 0 이상이어야 합니다.';
      if (String(data.recordingStoragePath || '').includes('..')) return '저장 하위경로에는 ..을 사용할 수 없습니다.';
      return '';
    }
    function onvifTransportFromUri(value) {
      const uri = String(value || '').trim();
      const lower = uri.toLowerCase();
      if (lower.startsWith('rtsp://') || lower.startsWith('rtsps://')) {
        return { kind: 'rtsp', rtspUrl: uri };
      }
      if (lower.startsWith('http://') || lower.startsWith('https://')) {
        return { kind: lower.includes('.m3u8') ? 'hls' : 'http', httpUrl: uri };
      }
      return null;
    }
    function uriContainsAuthorityCredential(value) {
      const uri = String(value || '').trim();
      const marker = uri.indexOf('://');
      if (marker < 0) return false;
      const authorityStart = marker + 3;
      const authorityEndValues = ['/', '?', '#']
        .map(ch => uri.indexOf(ch, authorityStart))
        .filter(index => index >= 0);
      const authorityEnd = authorityEndValues.length ? Math.min(...authorityEndValues) : uri.length;
      return uri.slice(authorityStart, authorityEnd).includes('@');
    }
    // 구분자가 포함된 기존 그룹과 룰 ID는 배열 표기로 편집해 항목 경계를 유지한다.
    function channelListText(items = []) {
      return items.some(item => /[\s,]/.test(item) || item.startsWith('['))
        ? JSON.stringify(items) : items.join(', ');
    }
    function channelList(value, previous = []) {
      const text = String(value || '').trim();
      if (text === channelListText(previous)) return [...previous];
      if (!text.startsWith('[')) return text.split(/[\s,]+/).filter(Boolean);
      const items = JSON.parse(text);
      if (!Array.isArray(items) || !items.every(item => typeof item === 'string' && item.trim())) {
        throw new Error('Invalid list');
      }
      return items.map(item => item.trim());
    }
    function retentionMs(days, previous) {
      const value = Number(days || 0);
      if (value === previous / 86400000) return previous;
      return Math.round(value * 86400000);
    }
    function channelPayloadsFromFormData(data) {
      const channelId = data.channelId.trim();
      const formKind = data.kind || 'file';
      const onvifTransport = formKind === 'onvif' ? onvifTransportFromUri(data.onvifStreamUrl) : null;
      const originalKind = baseline.source?.kind;
      const storedKind = formKind === 'onvif' ? (onvifTransport?.kind || 'rtsp')
        : formKind === 'http' && ['hls', 'youtube'].includes(originalKind) ? originalKind : formKind;
      const sourcePayload = {
        sourceId: channelId,
        displayName: data.displayName,
        kind: storedKind,
        enabled: currentChannelEnabled,
        tags: formKind === 'onvif' ? ['onvif', 'live'] : [],
        ownerGroup: (data.group || '').trim(),
        site: (data.site || '').trim(),
        group: (data.group || '').trim(),
        floor: (data.floor || '').trim(),
        zone: (data.zone || '').trim()
      };
      const previousRecording = currentRecordingPolicy || {};
      const continuousMaxBytes = Number(data.recordingQuotaBytes || 0);
      const continuousMaxAgeMs = retentionMs(data.recordingRetentionDays, previousRecording.continuousMaxAgeMs);
      sourcePayload.recording = {
        enabled: data.recordingEnabled === 'true' || data.recordingEnabled === 'on',
        continuousMaxBytes,
        continuousMaxAgeMs,
        eventMaxBytes: Number(previousRecording.eventMaxBytes ?? continuousMaxBytes),
        eventMaxAgeMs: Number(previousRecording.eventMaxAgeMs ?? continuousMaxAgeMs),
        storagePath: (data.recordingStoragePath || '').trim(),
        revision: Number(previousRecording.revision || 0) + 1
      };
      if (formKind === 'file') sourcePayload.file = (data.file || '').trim();
      if (formKind === 'onvif' && onvifTransport?.rtspUrl) sourcePayload.rtspUrl = onvifTransport.rtspUrl;
      if (formKind === 'onvif' && onvifTransport?.httpUrl) sourcePayload.httpUrl = onvifTransport.httpUrl;
      if (formKind === 'rtsp') sourcePayload.rtspUrl = (data.rtspUrl || '').trim();
      if (formKind === 'webrtc') sourcePayload.webrtcSourceId = (data.webrtcSourceId || '').trim();
      if (formKind === 'whep') sourcePayload.whepUrl = (data.whepUrl || '').trim();
      if (formKind === 'http') sourcePayload.httpUrl = (data.httpUrl || '').trim();
      const viewPayload = {
        viewId: channelId,
        displayName: data.displayName,
        sourceId: channelId,
        defaultRuleId: '',
        allowedRuleIds: channelList(data.allowedRuleIds, baseline.view?.allowedRuleIds),
        allowedOverlayModes: ['raw', 'va-overlay', 'va-rule'],
        showDashboard: true,
        showEvents: true,
        showMetadataSummary: true,
        clientGroups: channelList(data.clientGroups, baseline.view?.clientGroups),
        maxTiles: 1,
        enabled: currentChannelEnabled
      };
      const { source, view } = baseline;
      const name = data.displayName.trim();
      sourcePayload.displayName = name;
      viewPayload.displayName = name;
      if (source) {
        sourcePayload.enabled = source.enabled;
        sourcePayload.tags = [...new Set([...(source.tags || []).filter(tag =>
          formKind === 'onvif' || tag.toLowerCase() !== 'onvif'), ...sourcePayload.tags])];
        if (sourcePayload.group === (source.group || source.ownerGroup || '')) sourcePayload.group = source.group || '';
        sourcePayload.ownerGroup = source.ownerGroup || '';
        // 서로 다른 이름으로 등록한 입력은 공개 표시명 편집으로 바꾸지 않는다.
        if (view && source.displayName !== view.displayName) sourcePayload.displayName = source.displayName;
      }
      if (view) {
        const allowedRuleIds = viewPayload.allowedRuleIds;
        const defaultRuleId = allowedRuleIds.includes(view.defaultRuleId) ? view.defaultRuleId : '';
        Object.assign(viewPayload, viewPayloadFromRecord(view, source, view.enabled), {
          displayName: name, allowedRuleIds, defaultRuleId, clientGroups: viewPayload.clientGroups
        });
      }
      if (typeof data.published === 'boolean') viewPayload.enabled = data.published;
      return { channelId, sourcePayload, viewPayload };
    }
    async function saveChannelSourceViewPair(channelId, sourcePayload, viewPayload) {
      const pairedUrl = hasSourceTag(sourcePayload, 'onvif')
        ? `/ops/api/onvif/channels/${encodeURIComponent(channelId)}` : undefined;
      const action = editorMode === 'view' ? (sourcePayload.enabled ? 'enable' : 'disable')
        : (baseline.source ? 'update' : 'create');
      pendingSave = {
        before: baseline, target: { source: sourcePayload, view: viewPayload },
        pairedUrl, attempted: new Set(), action
      };
      await finishChannelSave();
    }
    async function finishChannelSave() {
      if (saving || !pendingSave) return;
      const plan = pendingSave;
      const id = plan.target.source.sourceId;
      const { signal } = selection;
      if (!steps.reconcile) return setStatus('채널 편집기를 불러오지 못했습니다.', true);
      if (recoveryRequired.has(id)) plan.blocked = 'recovery';
      cancelProbe();
      saving = true;
      diagnosticsReady = false;
      ++diagnosticGeneration;
      refreshGeneration++;
      channelForm.inert = true;
      saveButton.disabled = true;
      setStatus('');
      try {
        const { state, snapshot } = await steps.reconcile(plan, signal, showProgress);
        if (signal.aborted) return;
        if (snapshot) {
          loadedSources = snapshot.sources;
          loadedViews = snapshot.views;
          renderChannels(loadedSources, loadedViews);
        }
        if (state === 'recovery') recoveryRequired.add(id);
        if (state === 'denied') {
          guard.revoke();
          return;
        }
        if (state !== 'confirmed') {
          const retry = state === 'partial' || state === 'unknown';
          saveButton.hidden = !retry;
          saveButton.disabled = !retry;
          steps.focus();
          return;
        }
        const before = plan.before.source || plan.before.view ? plan.before : null;
        setChannelRoute(plan.deleting ? '' : id);
        fillChannel(id, canWriteSources() ? 'edit' : 'view');
        const current = selection.signal;
        showProgress({state:'confirmed',id,viewId:plan.target.view?.viewId || id,source:true,view:!!plan.target.view,active:plan.target.source.enabled && plan.target.view?.enabled});
        const toggled = plan.action === 'enable' || plan.action === 'disable';
        setStatus(plan.deleting ? '채널 삭제 완료' : toggled
          ? `채널 #${id} 상태 변경 완료: ${plan.target.source.enabled ? '활성' : '비활성'}` : '채널 저장 완료');
        steps.focus();
        if (plan.deleting) {
          preview.close();
          delete mainGrid.dataset.detail;
          setOpsDetailPanelOpen(channelPanel, false);
        }
        try {
          const audit = await recordOpsAudit({ area: 'channels', action: plan.action, target: `channel:${id}`,
            before, after: plan.deleting ? null : plan.target });
          if (!current.aborted) {
            if (audit?.persistenceError) setStatus('채널 저장 완료. 감사 기록을 확인하세요.', true);
            if (!historyPanel.hidden) renderOpsAuditTrail('channel-audit-list', 'channels');
          }
        } catch {
          if (!current.aborted) setStatus('채널 저장 완료. 감사 기록을 확인하세요.', true);
        }
      } catch (error) {
        if (!signal.aborted) {
          setStatus(error.message, true);
          saveButton.disabled = false;
        }
      } finally {
        if (!signal.aborted) saving = false;
      }
    }
    // 편집 준비와 진단 조회는 독립적이다. 늦은 진단 결과는 저장 상태를 덮지 않는다.
    async function loadDiagnostics(generation, ticket = diagnosticGeneration) {
      const [onboardingQuality, reliabilityTimeline, reliabilitySearchMetrics, backupRecoveryHandoff, stagingRestoreValidationHandoff, continuityDrillContract, recoveryCandidatePackage, sourceHealthReplayDriftDiff, approvalGatedRecoveryChecklist, drillEvidenceExportCleanupManifest, fieldBridgeConditionGates] = await Promise.all([
        requestJson('/ops/api/source-registry/onboarding-quality').catch(() => null),
        requestJson('/ops/api/source-registry/reliability-timeline').catch(() => null),
        requestJson('/ops/api/source-registry/reliability-search-metrics').catch(() => null),
        requestJson('/ops/api/source-registry/backup-recovery-handoff').catch(() => null),
        requestJson('/ops/api/source-registry/staging-restore-validation-handoff').catch(() => null),
        requestJson('/ops/api/source-registry/continuity-drill/contract').catch(() => null),
        requestJson('/ops/api/source-registry/recovery-candidate-package').catch(() => null),
        requestJson('/ops/api/source-registry/source-health-replay-drift-diff').catch(() => null),
        requestJson('/ops/api/source-registry/approval-gated-recovery-checklist').catch(() => null),
        requestJson('/ops/api/source-registry/drill-evidence-export-cleanup-manifest').catch(() => null),
        requestJson('/ops/api/source-registry/field-bridge-condition-gates').catch(() => null),
      ]);
      if (generation !== refreshGeneration || ticket !== diagnosticGeneration) return;
      // 실패한 진단 영역에는 이전 조회의 준비 판정을 남기지 않는다.
      const unavailable = (status, ...lists) => {
        if (status) status.textContent = '진단 자료를 불러오지 못했습니다.';
        for (const list of lists) list?.replaceChildren();
      };
      if (onboardingQuality) renderOnboardingQualitySummary(onboardingQuality);
      else unavailable(onboardingQualityStatus, onboardingQualityList);
      if (reliabilityTimeline) renderReliabilityTimelineHealthHistory(reliabilityTimeline);
      else unavailable(reliabilityTimelineStatus, reliabilityTimelineList);
      if (reliabilitySearchMetrics) renderSourceReliabilitySearchMetrics(reliabilitySearchMetrics);
      else unavailable(sourceReliabilitySearchStatus, sourceReliabilitySearchFilterList, sourceReliabilitySavedViewList, sourceReliabilitySearchResultList);
      if (backupRecoveryHandoff) renderBackupRecoverySourceHandoff(backupRecoveryHandoff);
      else unavailable(sourceBackupHandoffStatus, sourceBackupHandoffInputList, sourceRecoveryValidationPlanList);
      if (stagingRestoreValidationHandoff) renderStagingRestoreValidationHandoff(stagingRestoreValidationHandoff);
      else unavailable(sourceStagingRestoreValidationStatus, sourceStagingRestoreChecklistList, sourceStagingRestoreResultArtifactList);
      if (continuityDrillContract && recoveryCandidatePackage && sourceHealthReplayDriftDiff) renderOpsContinuityDrillWorkspace(continuityDrillContract, recoveryCandidatePackage, sourceHealthReplayDriftDiff);
      else unavailable(sourceContinuityDrillStatus, sourceContinuityDrillPackageList, sourceContinuityDrillValidationList, sourceContinuityDrillDriftList);
      if (approvalGatedRecoveryChecklist) renderApprovalGatedRecoveryChecklistAudit(approvalGatedRecoveryChecklist);
      else unavailable(sourceRecoveryChecklistStatus, sourceRecoveryChecklistList);
      if (drillEvidenceExportCleanupManifest) renderDrillEvidenceExportCleanupManifest(drillEvidenceExportCleanupManifest);
      else unavailable(sourceDrillEvidenceManifestStatus, sourceDrillEvidenceArtifactList, sourceDrillEvidenceCleanupList, sourceDrillEvidenceScanList);
      if (fieldBridgeConditionGates) renderFieldBridgeConditionGates(fieldBridgeConditionGates);
      else unavailable(sourceFieldBridgeGateStatus, sourceFieldBridgeGateList, sourceFieldBridgeBoundaryList);
    }
    let diagnosticsReady = false, diagnosticGeneration = 0;
    function displayDiagnostic() {
      const current = picker.selectedIndex;
      diagnosticSections.forEach((el,i) => el.hidden = current !== i);
      const panel = diagnosticSections[current];
      const total = panel.querySelectorAll('article').length;
      const unavailable = panel.textContent.includes('진단 자료를 불러오지 못했습니다.');
      const output = unavailable ? text('확인 불가','Unavailable') : total + text('건 표시',' items shown');
      document.getElementById('camera-diagnostic-count').textContent = diagnosticsReady ?
        picker.selectedOptions[0].text + ' · ' + output : text('확인 중','Checking…');
    }
    function refreshDiagnostics() {
      const generation = ++diagnosticGeneration;
      diagnosticsReady = false;
      displayDiagnostic();
      const workspace = refreshGeneration;
      loadDiagnostics(workspace,generation).then(() => {
        if (generation !== diagnosticGeneration || workspace !== refreshGeneration) return;
        diagnosticsReady = true;
        displayDiagnostic();
      }).catch(() => {
        if (generation === diagnosticGeneration) document.getElementById('camera-diagnostic-count').textContent = text('확인 불가','Unavailable');
      });
    }
    function reportRefreshError(error) {
      setStatus(error.message, true);
    }
    let healthGeneration = 0;
    async function refreshWorkspace() {
      diagnosticsReady = false;
      const begun = diagnosticGeneration;
      const request = ++healthGeneration;
      const sample = requestJson('/ops/api/source-health').catch(() => null);
      await loadAll();
      const status = await sample;
      if (request !== healthGeneration || !opsPrincipal) return;
      health = status?.sourceHealth || [];
      renderChannels(loadedSources,loadedViews);
      if (!diagnosticView.hidden && !diagnosticsReady && diagnosticGeneration === begun) refreshDiagnostics();
      if (!historyPanel.hidden) renderOpsAuditTrail('channel-audit-list','channels');
    }
    async function loadAll() {
      const generation = ++refreshGeneration;
      const [sources, views, principal] = await Promise.all([
        requestJson('/ops/api/sources'),
        requestJson('/ops/api/views'),
        requestJson('/auth/whoami').catch(() => null)
      ]).catch(error => {
        if (generation === refreshGeneration && [401,403].includes(error.status)) guard.revoke();
        else if (generation === refreshGeneration && !saving) throw error;
        return [null, null, null];
      });
      if (generation !== refreshGeneration || saving) return;
      opsPrincipal = principal;
      if (applySourceWriteAccessUi() === false) return;
      loadedSources = sources.sources || [];
      loadedViews = views.views || [];
      renderChannels(loadedSources, loadedViews);
      setStatus('');
      if (pendingChannelRoute) {
        pendingChannelRoute = false;
        const ids = hashParams().getAll('channel');
        if (ids.length === 1 && principal && findSource(ids[0])) {
          openChannel(ids[0]);
        } else if (ids.length) {
          setStatus('채널을 열 수 없습니다.', true);
        }
      }
    }
    channelForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (!canWriteSources()) {
        setStatus('카메라 편집 권한이 필요합니다.', true);
        return;
      }
      if (saving) return;
      if (pendingSave) return finishChannelSave();
      if (editorMode === 'view') return;
      const form = event.currentTarget;
      const data = formDataObject(form);
      const validation = validateChannelForm(form);
      setChannelValidation(validation);
      if (validation) return;
      data.published = form.elements.published.checked;
      const { channelId, sourcePayload, viewPayload } = channelPayloadsFromFormData(data);
      await saveChannelSourceViewPair(channelId, sourcePayload, viewPayload);
    });
    async function toggleChannelEnabled(id) {
      if (!id || saving || !canWriteSources()) return;
      if (pendingSave?.target.source.sourceId === id) {
        if (['enable', 'disable'].includes(pendingSave.action)) return finishChannelSave();
        steps.focus();
        return;
      }
      const source = findSource(id);
      if (!source) return;
      const view = findChannelView(id) || { viewId: id, sourceId: id };
      if (!guard.discard()) return;
      const enabled = !(source.enabled !== false && view.enabled !== false);
      fillChannel(id, 'view');
      const nextSource = sourcePayloadFromRecord(source, enabled);
      const nextView = viewPayloadFromRecord(view, source, enabled);
      await saveChannelSourceViewPair(id, nextSource, nextView);
    }
    async function deleteChannel(id) {
      if (!id) id = channelForm.elements.channelId.value.trim();
      if (!id || saving || !canWriteSources() || !findSource(id)) return;
      if (!confirmChannelDangerAction(`delete-channel:${id}`, `채널 #${id} 삭제 확인: 입력과 시청 공개가 중지됩니다.`)) return;
      if (!guard.discard()) return;
      fillChannel(id, 'view');
      pendingSave = {
        before: baseline, deleting: true, attempted: new Set(), action: 'delete',
        target: { source: { ...baseline.source, enabled: false },
          view: baseline.view && { ...baseline.view, enabled: false } }
      };
      await finishChannelSave();
    }
    document.querySelector('#add-channel').addEventListener('click', () => {
      if (!guard.discard()) return;
      viewMode('list');
      resetChannelForm('new').catch(error => setStatus(error.message, true));
    });
    closeChannelButton.addEventListener('click', () => {
      if (!guard.discard()) return;
      preview.close();
      delete mainGrid.dataset.detail;
      if (matchMedia('(max-width:900px)').matches) window.scrollTo(0,0);
      const previous = currentChannelId;
      const refresh = !!pendingSave;
      setChannelRoute('');
      selectPair();
      setOpsDetailPanelOpen(channelPanel, false);
      currentChannelId = '';
      renderChannels(loadedSources,loadedViews);
      const trigger = Array.from(channelBody.querySelectorAll('[data-view-channel]')).find(button => button.dataset.viewChannel === previous);
      (trigger || document.querySelector('#add-channel')).focus();
      if (refresh) loadAll().catch(error => setStatus(error.message, true));
    });
    channelForm.elements.kind.addEventListener('change', updateKindFields);
    channelForm.addEventListener('input', cancelProbe);
    onvifProbeProfileSelect?.addEventListener('change', cancelProbe);
    onvifProbeDraftInput?.addEventListener('input', () => renderOnvifProbeProfiles(parseOnvifProbeFixtureInput()));
    onvifProbeDraftApplyButton?.addEventListener('click', applyOnvifProbeDraft);
    onvifProbeDraftClearButton?.addEventListener('click', () => {
      cancelProbe();
      onvifProbeDraftInput.value = '';
      renderOnvifProbeProfiles(null);
      renderOnvifCredentialGate();
      setOnvifProbeDraftStatus('');
    });
    document.querySelector('#refresh').addEventListener('click', () => {
      refreshWorkspace().catch(error => setStatus(error.message, true));
    });
    document.querySelector('#channel-audit-refresh')?.addEventListener('click', () => renderOpsAuditTrail('channel-audit-list', 'channels'));
    steps.addEventListener('ready', () => {
      guard = steps.editGuard(() => {
        ++refreshGeneration;
        ++diagnosticGeneration;
        preview.close();
        selectPair();
        loadedSources = [];
        loadedViews = [];
        opsPrincipal = null;
        channelForm.reset();
        channelWorkspace.replaceChildren(steps);
        showProgress({state:'denied',id:'—',viewId:'—'});
      });
      preview = steps.channelPreview(document.getElementById('channel-preview'),guard.check);
      technical.append(...diagnosticSections);
      steps.translateManagement(channelWorkspace,translateCamera);
      filter.onchange = search.oninput = () => renderChannels(loadedSources,loadedViews);
      document.getElementById('channel-audit').onclick = () => viewMode(historyPanel.hidden ? 'audit' : 'list');
      document.getElementById('channel-diagnostics').onclick = () => viewMode(diagnosticView.hidden ? 'diagnostic' : 'list');
      picker.onchange = displayDiagnostic;
      channelForm.addEventListener('input', syncChannelDirty);
      channelForm.addEventListener('change', syncChannelDirty);
      channelForm.elements.file.onchange = () => { channelForm.elements.file.dataset.touched = 'true'; };
      channelForm.elements.kind.addEventListener('change', () => {
        if (channelForm.elements.kind.value === 'onvif') more.open = true;
      });
      document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || link.target || link.hasAttribute('download') || event.metaKey || event.ctrlKey) return;
        if (!guard.discard()) event.preventDefault();
      },true);
      document.querySelector('form[action="/logout"]')?.addEventListener('submit',event=>{
        if (!guard.discard()) event.preventDefault();
      },true);
      more.ontoggle = () => {
        if (!more.open) return;
        loadOnvifCredentialProviderStatus();
        loadOnvifLiveImportPersistDecision();
      };
      renderOnvifCredentialGate();
      refreshWorkspace().catch(reportRefreshError);
    });
  </script>
)OPSSOURCES";
}

}  // namespace ingress
