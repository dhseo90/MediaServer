// 파일 용도: /ops/users 사용자/초대/요청 JavaScript controller를 조립한다.
#include "ingress/product_ui_page_scripts.h"

#include <sstream>
#include <string>

namespace ingress {

void AppendOpsUsersPageScript(std::ostringstream& out) {
    out << R"OPSUSERS(  <script>
    const workspace = document.querySelector('.ops-users-access-workspace');
    const labels = new Map(Object.entries({
      '접근 요청을 검토하고 계정별 역할과 시청 채널을 관리합니다.': 'Review access requests, assign roles and choose channels for each account.',
      '계정 중지': 'Disable account', '승인 채널': 'Approved camera', '카메라 선택': 'Choose a camera',
      '시청 채널':'Viewable cameras', '일치하는 계정이 없습니다.':'No matching accounts.',
      '자세한 설정':'Advanced settings', '계정 정책 보기': 'Account policies',
      '변경 요청 후 계정 상태를 확인하지 못했습니다. 목록을 다시 조회하세요.': 'Account state could not be confirmed after the change. Refresh the list.',
      '채널명과 사이트/그룹 위치를 확인해 여러 채널을 선택합니다. 시청자 템플릿은 선택한 채널의 라이브, 대시보드, 이벤트와 메타데이터를 허용합니다. 연동 템플릿은 이벤트와 메타데이터만 허용합니다.': 'Choose one or more channels by name, site and group. The viewer template allows live video, dashboard, events and metadata for selected channels. The integrator template allows only events and metadata.',
      '채널 범위 적용': 'Apply channel scopes',
      '역할 기본 적용': 'Apply role defaults',
      '직접 입력 비우기': 'Clear custom scopes',
      '비워두면 권한/채널 기준 템플릿 사용': 'Leave blank to use the role and channel template',
      '편집 중인 계정을 저장하거나 닫은 뒤 다시 시도하세요.': 'Save or close the account editor before continuing.',
      '계정': 'Account',
      '초대 링크': 'Invitation link',
      '초대 링크 만료': 'Expires',
      '토큰': 'Token',
      '초대 설정 완료 전까지는 로그인/세션/채널 권한이 열리지 않습니다.': 'Sign-in and channel access remain unavailable until setup is complete.',
      '초대 링크는 발급 직후 한 번만 표시됩니다.': 'The invitation link is shown once, immediately after issue.',
      '기간': 'Duration', '유효 기간': 'Valid for', '단위': 'Unit', '직접 설정': 'Custom',
      '1시간': '1 hour', '6시간': '6 hours', '1일': '1 day', '7일': '7 days', '시간': 'Hours', '일': 'Days',
      '1분 이상의 유효 기간을 입력하세요.': 'Enter a duration of at least one minute.',
      '승인할 카메라를 선택하세요.': 'Choose a camera to approve.',
      '새 사용자': 'New user',
      '수정 중': 'Editing',
      '값을 바꾼 뒤 저장합니다.': 'Edit the settings, then save.',
      '저장된 내용입니다.': 'Saved settings.',
      '승인 채널 ID': 'Channel ID to approve',
      '승인할 채널 ID를 입력하세요.': 'Enter a channel ID to approve.',
      '접근 요청 승인 완료': 'Access request approved',
      '접근 요청 거절 완료': 'Access request rejected',
      '사용자 추가 완료': 'User added',
      '사용자 저장 완료': 'User saved',
      '목록을 확인하지 못했습니다.': 'Could not load this list.',
      '채널을 확인하지 못했습니다. 새로고침 후 다시 시도하세요.': 'Could not load channels. Refresh and try again.',
      '처리 완료': 'Reviewed',
      '승인 전: 로그인/세션/채널 권한 없음': 'No sign-in, session or channel access before approval',
      '승인됨: 초대 링크 만료 전 비밀번호 설정 후 로그인 가능': 'Approved. Set a password before the invitation expires to sign in.',
      '거절됨: 새 요청 또는 관리자 재초대 필요': 'Declined. Submit a new request or ask an administrator for another invitation.',
      '승인됨': 'Approved',
      '거절됨': 'Declined',
      '승인 대기 요청': 'Access requests',
      '요청/결정': 'Requested / decided',
      '요청 페이지': 'Request access',
      '계정 라이프사이클 정책': 'Account policies'
    }));
    workspace.setAttribute('data-local-labels', '');
    workspace.translateLocalLabel = (text, element) => {
      if (element.id === 'user-editor-title' && text.startsWith('사용자 @')) return 'User ' + text.slice(4);
      const reject = text.match(/^(.+) 요청 거절 확인: 다시 누르면 실행합니다[.]$/);
      if (reject) return `Select Reject again to decline the request from ${reject[1]}.`;
      const disable = text.match(/^사용자 @(.+) 로그인 비활성화와 기존 세션 회수 확인: 다시 누르면 실행합니다[.]$/);
      if (disable) return `Select Disable again to block sign-in and end sessions for @${disable[1]}.`;
      return labels.get(text);
    };
    const statusEl = document.querySelector('#status');
    const requestStatusEl = document.querySelector('#request-status');
    const usersBody = document.querySelector('#users-body');
    const requestsBody = document.querySelector('#access-requests-body');
    const inviteOutput = document.querySelector('#request-invite-output');
    const invitesBody = document.querySelector('#invite-list-body');
    const inviteCreateForm = document.querySelector('#invite-create-form');
    const inviteCreateOutput = document.querySelector('#invite-create-output');
    const inviteStatusEl = document.querySelector('#invite-status');
    const form = document.querySelector('#user-form');
    const userDetailPanel = document.querySelector('#user-detail-panel');
    const userEditorTitle = document.querySelector('#user-editor-title');
    const userEditorMode = document.querySelector('#user-editor-mode');
    const userEditorId = document.querySelector('#user-editor-id');
    const userEditorHelp = document.querySelector('#user-editor-help');
    const saveSelectedButton = document.querySelector('#user-save-selected');
    const closeUserButton = document.querySelector('#user-close');
    const assignment = document.querySelector('#view-assignment');
    const assignmentOptions = document.querySelector('#view-assignment-options');
    const passwordFields = document.querySelector('#password-fields');
    const scopePreview = document.querySelector('#scope-template-preview');
    const lifecycleSummary = document.querySelector('#user-lifecycle-summary');
    const resetPasswordPanel = document.querySelector('#user-reset-password-panel');
    const resetPasswordInput = document.querySelector('#user-reset-password');
    const resetPasswordConfirmInput = document.querySelector('#user-reset-password-confirm');
    const resetPasswordButton = document.querySelector('#user-reset-password-button');
    const resetPasswordStatus = document.querySelector('#user-reset-password-status');
    const scopeTemplateButtons = [
      document.querySelector('#apply-view-scope-template'),
      document.querySelector('#apply-role-default-scope-template'),
      document.querySelector('#clear-custom-scopes')
    ];
    let loadedUsers = [];
    let loadedRequests = [];
    let loadedInvites = [];
    let loadedClientViews = [];
    let requestedViews = [];
    let editorMode = 'view';
    let pendingUserDangerAction = '';
    const {
      escapeHtml,
      requestJson: sendUserRequest,
      formDataObject,
      setFeedback,
      splitList,
      setHidden,
      setRequired,
      setTableEmpty,
      opsRowActionsHtml,
      opsContextActionsHtml,
      setOpsDetailPanelOpen,
      appendTableCell,
      recordOpsAudit,
      renderOpsAuditTrail
    } = window.MediaServerUi;
    const split = document.getElementById('accounts-split');
    const actions = document.getElementById('user-account-actions');
    const search = document.getElementById('user-find');
    let originalUser;
    let initialFields;
    // 비밀번호를 복사하지 않고 편집 시작 시 표시한 값과 대조한다.
    function currentFields() {
      const fields = form.elements;
      return JSON.stringify([fields.username.value, fields.displayName.value, fields.role.value,
        requestedViews, fields.scopes.value, fields.enabled.checked, fields.mustChangePassword.checked]);
    }
    function accountChanged() {
      return !userDetailPanel.hidden && (currentFields() !== initialFields ||
        Boolean(form.elements.password.value || form.elements.confirmPassword.value));
    }
    function syncEditorDirty() {
      const modified = accountChanged();
      saveSelectedButton.dataset.modified = String(modified);
      guard()?.changed(modified || Boolean(resetPasswordInput.value || resetPasswordConfirmInput.value));
    }
    for (const type of ['input','change']) {
      form.addEventListener(type,syncEditorDirty);
      resetPasswordPanel.addEventListener(type,syncEditorDirty);
    }
    const guard = () => workspace.editGuard;
    async function requestJson(url, options) {
      if (!activePage) throw new Error('로그인 상태를 확인하세요.');
      try {
        const result = await sendUserRequest(url, options);
        if (!activePage) throw new Error('로그인 상태를 확인하세요.');
        return result;
      } catch (error) {
        if (error.status === 401 || error.status === 403) guard()?.revoke();
        throw error;
      }
    }
    const setStatus = (message, failed = false) => setFeedback(statusEl, message, failed, { collapseEmpty: true });
    const setRequestStatus = (message, failed = false) => setFeedback(requestStatusEl, message, failed, { collapseEmpty: true });
    const setInviteStatus = (message, failed = false) => setFeedback(inviteStatusEl, message, failed, { collapseEmpty: true });
    const setResetPasswordStatus = (message, failed = false) => setFeedback(resetPasswordStatus, message, failed, { collapseEmpty: true });
    function confirmUserDangerAction(key, message, feedback = setStatus) {
      if (pendingUserDangerAction !== key) {
        pendingUserDangerAction = key;
        feedback(`${message} 다시 누르면 실행합니다.`);
        return false;
      }
      pendingUserDangerAction = '';
      return true;
    }
    let editorTrigger;
    // 별도 계정 작업이 저장하지 않은 역할·채널 선택을 덮어쓰지 않도록 한다.
    function keepDraft() {
      if (!guard()?.dirty() || guard().discard()) return false;
      pendingUserDangerAction = '';
      setStatus('편집 중인 계정을 저장하거나 닫은 뒤 다시 시도하세요.', true);
      focusTask(statusEl);
      return true;
    }
    function focusTask(element) {
      if (!element || !element.isConnected) return;
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'center' });
    }
    function hideUserEditor() {
      guard()?.changed(false);
      pendingUserDangerAction = '';
      initialFields = undefined;
      originalUser = null;
      split.removeAttribute('data-detail');
      actions.replaceChildren();
      actions.hidden = true;
      for (const row of usersBody.rows) row.removeAttribute('aria-selected');
      form.elements.password.value = '';
      form.elements.confirmPassword.value = '';
      resetPasswordInput.value = '';
      resetPasswordConfirmInput.value = '';
      setOpsDetailPanelOpen(userDetailPanel, false);
      editorMode = 'view';
      setResetPasswordStatus('');
    }
    // 일회 안내의 고정 제목만 번역한다. 발급 값은 별도 상태에 복사하지 않는다.
    function translateInviteLabels() {
      const english = document.documentElement.lang === 'en';
      for (const label of workspace.querySelectorAll('[data-invite-label]')) {
        const key = label.dataset.inviteLabel;
        label.textContent = english ? labels.get(key) : key;
      }
    }
    function showInvite(output, text) {
      output.replaceChildren();
      output.hidden = !text;
      if (!text) return;
      for (const line of text.split('\n')) {
        if (output.childNodes.length) output.append('\n');
        const key = line.split(': ', 1)[0];
        if (!labels.has(key)) {
          output.append(line);
          continue;
        }
        const label = document.createElement('span');
        label.dataset.inviteLabel = key;
        output.append(label, line.slice(key.length));
      }
      translateInviteLabels();
    }
    function setInviteOutput(text = '') {
      if (!activePage) return;
      showInvite(inviteOutput, text);
    }
    function setInviteCreateOutput(text = '') {
      if (!activePage || !inviteCreateOutput) return;
      showInvite(inviteCreateOutput, text);
    }
    function setPasswordFieldsVisible(visible) {
      setHidden(passwordFields, !visible);
      setRequired(form.elements.password, visible);
      setRequired(form.elements.confirmPassword, visible);
    }
    function setFormDisabled(disabled) {
      for (const element of Array.from(form.elements)) {
        element.disabled = disabled;
      }
      for (const button of scopeTemplateButtons) {
        if (button) button.disabled = disabled;
      }
      saveSelectedButton.hidden = disabled;
    }
    function setUsernameLocked(locked) {
      form.elements.username.readOnly = locked;
      form.elements.username.disabled = locked;
    }
    function setEditorMode(mode, title, username = '') {
      editorMode = mode;
      pendingUserDangerAction = '';
      split.setAttribute('data-detail', '');
      actions.hidden = mode === 'new';
      for (const row of usersBody.rows) row.setAttribute('aria-selected', String(row.dataset.account === username));
      setOpsDetailPanelOpen(userDetailPanel, true);
      userEditorTitle.textContent = title;
      userEditorMode.textContent = mode === 'new' ? '새 사용자' : '수정 중';
      userEditorId.textContent = username ? `@${username}` : '@-';
      userEditorHelp.textContent = '값을 바꾼 뒤 저장합니다.';
      setPasswordFieldsVisible(mode === 'new');
      saveSelectedButton.textContent = '저장';
      closeUserButton.textContent = '닫기';
      setFormDisabled(mode === 'view');
      setUsernameLocked(mode !== 'new');
      if (resetPasswordPanel) resetPasswordPanel.hidden = true;
      setResetPasswordStatus('');
      if (resetPasswordInput) resetPasswordInput.value = '';
      if (resetPasswordConfirmInput) resetPasswordConfirmInput.value = '';
      updateAssignmentVisibility();
    }
    function updateAssignmentVisibility() {
      const role = form.elements.role.value;
      assignment.style.display = (role === 'viewer' || role === 'integrator') ? 'grid' : 'none';
      updateScopeTemplatePreview();
    }
    function normalizeAssignmentViewIds(value) {
      const raw = Array.isArray(value)
        ? value
        : String(value || '').split(/[\s,]+/);
      return Array.from(new Set(raw
        .map(item => String(item || '').trim())
        .filter(Boolean)));
    }
    function selectedAssignmentViewIds() {
      return Array.from(assignmentOptions?.querySelectorAll('[data-assignment-view]:checked') || [])
        .map(input => String(input.value || '').trim())
        .filter(Boolean);
    }
    function syncAssignmentHiddenField() {
      if (form.elements.viewId) {
        form.elements.viewId.value = selectedAssignmentViewIds().join(',');
      }
    }
    function setAssignmentSelection(viewIds = []) {
      requestedViews = normalizeAssignmentViewIds(viewIds);
      const wanted = new Set(requestedViews);
      for (const input of Array.from(assignmentOptions?.querySelectorAll('[data-assignment-view]') || [])) {
        input.checked = wanted.has(String(input.value || '').trim());
      }
      syncAssignmentHiddenField();
    }
    const scopedRoleTargets = viewIds => {
      const normalized = normalizeAssignmentViewIds(viewIds);
      return normalized.length ? normalized : ['__unassigned__'];
    };
    const clientViewLocationParts = view => [
      view?.site,
      view?.group,
      view?.floor,
      view?.zone
    ].map(item => String(item || '').trim()).filter(Boolean);
    const clientViewLocationLabel = view => [...new Set(clientViewLocationParts(view))].join(' / ');
    function findClientView(viewId) {
      return (loadedClientViews || []).find(view => String(view.viewId || '') === String(viewId || '')) || null;
    }
    function renderAssignmentOptions() {
      if (!assignmentOptions) return;
      const selected = requestedViews;
      if (!Array.isArray(loadedClientViews) || loadedClientViews.length === 0) {
        assignmentOptions.innerHTML = '<span class="channel-assignment-empty">선택 가능한 채널이 없습니다.</span>';
        syncAssignmentHiddenField();
        return;
      }
      assignmentOptions.innerHTML = loadedClientViews.map(view => {
        const location = clientViewLocationLabel(view);
        const label = [
          view.displayName || view.viewId,
          location
        ].filter(Boolean).join(' - ');
        const value = String(view.viewId || '').trim();
        return `<label class="channel-assignment-option">
          <input type="checkbox" data-assignment-view value="${escapeHtml(value)}" />
          <span data-i18n-skip title="${escapeHtml(label)}">${escapeHtml(label || value)}</span>
        </label>`;
      }).join('');
      setAssignmentSelection(selected);
    }
    function scopeTemplateForRole(role, viewIds = []) {
      const normalizedRole = String(role || '').trim().toLowerCase();
      if (normalizedRole === 'admin') return ['*'];
      if (normalizedRole === 'operator') {
        return ['ops:read', 'rule:write', 'source:write', 'dashboard:read:*', 'event:read:*'];
      }
      if (normalizedRole === 'viewer') {
        return scopedRoleTargets(viewIds).flatMap(target => [
          `view:read:${target}`,
          `dashboard:read:${target}`,
          `event:read:${target}`,
          `metadata:read:${target}`
        ]);
      }
      if (normalizedRole === 'integrator') {
        return scopedRoleTargets(viewIds).flatMap(target => [
          `metadata:read:${target}`,
          `event:read:${target}`
        ]);
      }
      return [];
    }
    function viewIdsFromScopes(scopes) {
      const targets = new Set();
      for (const scope of Array.isArray(scopes) ? scopes : []) {
        const match = String(scope || '').trim().match(/^(view|dashboard|event|metadata):read:(.+)$/);
        if (match && match[2] && match[2] !== '*' && match[2] !== '__unassigned__') {
          targets.add(match[2]);
        }
      }
      return Array.from(targets);
    }
    function updateScopeTemplatePreview() {
      if (!scopePreview) return;
      const role = form.elements.role.value;
      const viewIds = selectedAssignmentViewIds();
      syncAssignmentHiddenField();
      const scopes = scopeTemplateForRole(role, viewIds);
      const scopedRole = role === 'viewer' || role === 'integrator';
      const explicit = splitList(form.elements.scopes.value);
      const summary = document.querySelector('#user-effective-scopes');
      summary.dataset.explicit = String(explicit.length > 0);
      summary.dataset.count = String(explicit.length || scopes.length);
      summary.dataset.unavailable = String(scopedRole && !viewsReady);
      workspace.dispatchEvent(new Event('users:state'));
      const suffix = scopedRole && viewIds.length === 0
        ? '채널 ID가 비어 있어 미배정 범위로 계산됩니다.'
        : `역할 템플릿 ${scopes.length}개`;
      const selectedLabels = scopedRole
        ? viewIds.map(id => {
            const view = findClientView(id);
            const location = view ? clientViewLocationLabel(view) : '';
            return [view?.displayName || id, location].filter(Boolean).join(' / ');
          })
        : [];
      const english = document.documentElement.lang === 'en';
      const title = english ? (scopedRole && !viewIds.length ? 'Unassigned role template' : 'Role template') : suffix;
      const locationText = selectedLabels.length ? ` · ${english ? 'Channels' : '채널'}: ${selectedLabels.join(', ')}` : '';
      scopePreview.dataset.i18nSkip = '';
      scopePreview.textContent = scopes.length
        ? `${title}${locationText}: ${scopes.join(', ')}`
        : '이 역할에는 적용할 권한 템플릿이 없습니다.';
    }
    function applyScopeTemplate(useRoleDefault = false) {
      const role = form.elements.role.value;
      if (!useRoleDefault && !viewsReady && ['viewer', 'integrator'].includes(role)) {
        setStatus('채널을 확인하지 못했습니다. 새로고침 후 다시 시도하세요.', true);
        focusTask(statusEl);
        return;
      }
      const viewIds = useRoleDefault ? [] : selectedAssignmentViewIds();
      const scopes = scopeTemplateForRole(role, viewIds);
      form.elements.scopes.value = scopes.join('\n');
      syncEditorDirty();
      updateScopeTemplatePreview();
    }
    function formValue(data, name) {
      if (Object.prototype.hasOwnProperty.call(data, name)) {
        return data[name] || '';
      }
      return form.elements[name]?.value || '';
    }
    function formPayload() {
      const data = formDataObject(form);
      const selectedViewIds = selectedAssignmentViewIds();
      const explicitScopes = splitList(formValue(data, 'scopes'));
      const role = formValue(data, 'role');
      if (!viewsReady && !explicitScopes.length && ['viewer', 'integrator'].includes(role)) {
        throw new Error('채널을 확인하지 못했습니다. 새로고침 후 다시 시도하세요.');
      }
      return {
        username: formValue(data, 'username').trim(),
        displayName: formValue(data, 'displayName').trim(),
        role,
        viewId: selectedViewIds[0] || '',
        scopes: explicitScopes.length ? explicitScopes : scopeTemplateForRole(role, selectedViewIds),
        password: data.password || '',
        confirmPassword: data.confirmPassword || '',
        enabled: form.elements.enabled.checked,
        mustChangePassword: form.elements.mustChangePassword.checked
      };
    }
    function findLoadedUser(username) {
      return loadedUsers.find(user => String(user.username || '') === String(username || '')) || null;
    }
    function roleLabel(role) {
      return ({
        admin: '관리자',
        operator: '운영자',
        integrator: '연동',
        viewer: '시청자'
      })[role] || role || '미제공';
    }
    function requestStatusLabel(status) {
      return ({
        pending: '대기',
        approved: '승인됨',
        rejected: '거절됨'
      })[status] || status || '미제공';
    }
    function requestStatusTone(status) {
      return status === 'pending' ? 'warn' : '';
    }
    function accessRequestLifecycleText(request = {}) {
      if (request.status === 'approved') return '승인됨: 초대 링크 만료 전 비밀번호 설정 후 로그인 가능';
      if (request.status === 'rejected') return '거절됨: 새 요청 또는 관리자 재초대 필요';
      return '승인 전: 로그인/세션/채널 권한 없음';
    }
    function yesNo(value) {
      return value ? '예' : '아니오';
    }
    function displayValue(value, fallback = '미제공') {
      return value === null || value === undefined || value === '' ? fallback : String(value);
    }
    function userLifecycleText(user = {}) {
      const notes = [];
      if (user.enabled === false) {
        notes.push(user.disabledAt ? `비활성 상태: ${user.disabledAt} 이후 로그인/세션 차단` : '비활성 상태: 로그인/세션 차단');
      } else {
        notes.push('활성 상태: 권한 범위 안에서 로그인 가능');
      }
      if (user.lockedUntil) notes.push(`로그인 잠금 해제 예정: ${user.lockedUntil}`);
      notes.push(user.mustChangePassword ? '다음 로그인 시 비밀번호 변경 필요' : '다음 로그인 비밀번호 변경 요구 없음');
      return notes.join(' · ');
    }
    function userLifecycleTableText(user = {}) {
      const notes = [];
      notes.push(user.enabled === false ? '로그인 차단' : '로그인 가능');
      if (user.lockedUntil) notes.push('잠금 중');
      notes.push(user.mustChangePassword ? '변경 필요' : '변경 없음');
      return notes.join(' · ');
    }
    function updateLifecycleSummary(user = null) {
      if (!lifecycleSummary) return;
      const candidate = user || {
        enabled: form.elements.enabled.checked,
        mustChangePassword: form.elements.mustChangePassword.checked,
        lockedUntil: '',
        disabledAt: ''
      };
      lifecycleSummary.textContent = userLifecycleText(candidate);
    }
    function fillForm(user) {
      setStatus('');
      originalUser = user;
      guard()?.changed(false);
      document.getElementById('user-advanced').open = false;
      actions.replaceChildren();
      const reset = userActionButton('비밀번호 초기화', 'secondary');
      reset.dataset.userResetPassword = user.username;
      const toggle = userActionButton(user.enabled ? '계정 중지' : '복구', 'secondary');
      toggle.dataset.userSetEnabled = String(!user.enabled);
      toggle.dataset.userActionUsername = user.username;
      actions.append(reset, toggle);
      const facts = document.getElementById('user-facts');
      facts.textContent = (document.documentElement.lang === 'en' ? 'Last sign-in · ' : '마지막 로그인 · ') +
        (user.lastLoginAt || '—') + ' / ' + (document.documentElement.lang === 'en' ? 'Locked until · ' : '잠금 만료 · ') +
        (user.lockedUntil || '—');
      facts.hidden = false;
      const permissions = document.getElementById('user-saved-scopes');
      permissions.hidden = false;
      permissions.innerHTML = userScopeHtml(user.scopes);
      form.elements.username.value = user.username;
      form.elements.displayName.value = user.displayName || '';
      form.elements.role.value = user.role || 'viewer';
      setAssignmentSelection(viewIdsFromScopes(user.scopes || []));
      form.elements.scopes.value = (user.scopes || []).join('\n');
      form.elements.password.value = '';
      form.elements.confirmPassword.value = '';
      form.elements.enabled.checked = Boolean(user.enabled);
      form.elements.mustChangePassword.checked = Boolean(user.mustChangePassword);
      setEditorMode('edit', user.displayName || user.username, user.username);
      updateLifecycleSummary(user);
      initialFields = currentFields();
      syncEditorDirty();
      focusTask(form.elements.displayName);
    }
    function resetUserForm() {
      guard()?.changed(false);
      originalUser = null;
      document.getElementById('user-facts').hidden = true;
      document.getElementById('user-saved-scopes').replaceChildren();
      document.getElementById('user-saved-scopes').hidden = true;
      actions.replaceChildren();
      document.getElementById('user-advanced').open = false;
      form.reset();
      form.elements.role.value = 'viewer';
      setAssignmentSelection([]);
      form.elements.enabled.checked = true;
      form.elements.mustChangePassword.checked = true;
      setEditorMode('new', '사용자 추가');
      updateLifecycleSummary();
      initialFields = currentFields();
      syncEditorDirty();
      focusTask(form.elements.username);
    }
    function userRowCells(user) {
      return [
        user.username,
        user.displayName || '',
        roleLabel(user.role),
        user.enabled ? '활성' : '비활성',
        String(user.scopesCount ?? (user.scopes || []).length),
        user.lastLoginAt || '미제공',
        user.lockedUntil || '없음',
        yesNo(user.mustChangePassword)
      ];
    }
    function userActionButton(label, className, onClick) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      button.textContent = label;
      button.onclick = onClick;
      return button;
    }
    function chipElement(text, tone = '') {
      const span = document.createElement('span');
      span.className = `chip${tone ? ` ${tone}` : ''}`;
      span.textContent = text;
      return span;
    }
      function chip(text, tone = '') {
        return `<span class="chip${tone ? ` ${tone}` : ''}">${escapeHtml(displayValue(text, ''))}</span>`;
      }
      function appendTextCell(tr, value, className = '') {
        const td = document.createElement('td');
        td.textContent = displayValue(value);
        if (className) td.className = className;
        tr.appendChild(td);
        return td;
      }
      function appendLabeledCell(tr, label, html, className = '') {
        return appendTableCell(tr, label, html, className);
      }
      function literalValue(value, fallback = '미제공', note = '') {
        return value ? '<div data-i18n-skip>' + userValueHtml(value, note) + '</div>' : userValueHtml(fallback, note);
      }
      function userValueHtml(primary, note = '') {
        return `<div class="user-value-stack"><strong>${escapeHtml(displayValue(primary))}</strong>${note ? `<span class="user-note">${escapeHtml(displayValue(note, ''))}</span>` : ''}</div>`;
      }
      function parseUserScope(scope) {
        const value = displayValue(scope, '').trim();
        if (!value) return null;
        if (value === '*') return { label: '모든 범위' };
        if (value === 'ops:read') return { label: '운영 콘솔' };
        if (value === 'rule:write') return { label: '룰 관리' };
        if (value === 'source:write') return { label: '채널 관리' };
        if (value === 'lab:read') return { label: '개발/검증 API' };
        const scopedMatch = value.match(/^(view|dashboard|event|metadata):read:(.+)$/);
        if (!scopedMatch) return { label: value };
        const featureLabel = ({
          view: '라이브',
          dashboard: '대시보드',
          event: '이벤트',
          metadata: '메타데이터'
        })[scopedMatch[1]] || scopedMatch[1];
        const target = scopedMatch[2] || '';
        const targetLabel = target === '*'
          ? '전체'
          : target === '__unassigned__'
            ? '미배정 채널'
            : `채널 ${target}`;
        return { label: featureLabel, target: targetLabel };
      }
      function userScopeHtml(scopes) {
        const items = Array.isArray(scopes)
          ? scopes.map(item => displayValue(item, '')).filter(Boolean)
          : [];
        if (items.includes('*')) {
          return userValueHtml('모든 범위');
        }
        if (items.length === 0) {
          return userValueHtml('범위 없음');
        }
        const parsed = items.map(parseUserScope).filter(Boolean);
        if (parsed.length === 0) {
          return userValueHtml('범위 없음');
        }
        const targets = Array.from(new Set(parsed.map(item => item.target).filter(Boolean)));
        const labels = Array.from(new Set(parsed.map(item => item.label).filter(Boolean)));
        if (targets.length > 1) {
          const previewTargets = targets.slice(0, 4).join(', ');
          const suffix = targets.length > 4 ? ` 외 ${targets.length - 4}개` : '';
          const featureText = labels.length > 0 ? labels.join(', ') : '조회';
          return userValueHtml(`${targets.length}개 채널`, `${previewTargets}${suffix} / ${featureText}`);
        }
        if (targets.length === 1 && labels.length > 0) {
          const primary = labels.length <= 2 ? labels.join(', ') : `${labels.length}개 범위`;
          const note = labels.length <= 2
            ? targets[0]
            : `${labels.join(', ')} / ${targets[0]}`;
          return userValueHtml(primary, note);
        }
        if (labels.length <= 2) {
          return userValueHtml(labels.join(', '));
        }
        const preview = labels.slice(0, 3).join(', ');
        return userValueHtml(`${labels.length}개 범위`, labels.length > 3 ? `${preview} 외 ${labels.length - 3}개` : preview);
      }
    function cameraNames(user) {
      const english = document.documentElement.lang === 'en';
      const none = english ? 'None' : '없음';
      if (user.enabled === false) return none;
      if (!viewsReady) return english ? 'Unavailable' : '확인 불가';
      const scopes = user.scopes || [];
      const role = Array.from(form.elements.role.options).find(option => option.value === user.role);
      const all = role?.dataset.allViews === 'true' || scopes.some(scope => ['*','view:*','view:read:*'].includes(scope));
      if (all) return loadedClientViews.length ? (english ? 'All cameras' : '전체') : none;
      const granted = loadedClientViews.filter(view => {
        const needed = 'view:read:' + view.viewId;
        return scopes.some(scope => scope === needed || (scope.endsWith(':*') && needed.startsWith(scope.slice(0,-1))));
      });
      return granted.map(view => view.displayName || view.viewId).join(', ') || none;
    }
    function cameraName(id) {
      if (!id) return document.documentElement.lang === 'en' ? 'Unassigned' : '미지정';
      return findClientView(id)?.displayName || (document.documentElement.lang === 'en' ? 'Camera unavailable' : '카메라 확인 불가');
    }
    function localTimestamp(value) {
      const ms = Date.parse(value);
      if (!Number.isFinite(ms)) return '—';
      return new Date(ms).toLocaleString(document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR',
        {dateStyle:'short', timeStyle:'short'});
    }
    function filterUsers() {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      for (const row of usersBody.rows) {
        row.hidden = Boolean(row.dataset.account && !row.textContent.toLowerCase().includes(query));
        if (!row.hidden) count++;
      }
      document.getElementById('user-no-match').hidden = count > 0 || !loadedUsers.length;
    }
    search.addEventListener('input', filterUsers);
    function appendUserRow(user) {
      const tr = document.createElement('tr');
      tr.dataset.account = user.username;
      tr.setAttribute('aria-selected', String(!userDetailPanel.hidden && originalUser?.username === user.username));
      const name = userActionButton(user.displayName || user.username, 'user-name');
      name.dataset.userEdit = user.username;
      name.dataset.userView = user.username;
      name.dataset.i18nSkip = '';
      const login = document.createElement('small');
      login.textContent = '@' + user.username;
      const display = document.createElement('span');
      display.textContent = user.displayName || user.username;
      name.replaceChildren(display, login);
      tr.insertCell().append(name);
      appendLabeledCell(tr, '권한', userValueHtml(roleLabel(user.role)));
      const cameras = tr.insertCell();
      cameras.dataset.cameras = user.username;
      cameras.dataset.i18nSkip = '';
      cameras.textContent = cameraNames(user);
      const status = tr.insertCell();
      const state = document.createElement('span');
      state.textContent = user.enabled ? '활성' : '비활성';
      if (user.lockedUntil) {
        const lock = document.createElement('small');
        lock.textContent = '잠금 중';
        status.append(lock);
      }
      status.append(state);
      tr.onclick = event => { if (!event.target.closest('button')) name.click(); };
      usersBody.appendChild(tr);
    }
    function renderUsers(users) {
      usersBody.replaceChildren();
      if (!Array.isArray(users) || !users.length) setTableEmpty(usersBody, 4, '등록된 사용자가 없습니다. 사용자 추가로 계정을 생성하세요.');
      else for (const user of users) appendUserRow(user);
      filterUsers();
    }
    // 한 행만 처리해도 다른 승인 대기 행에서 선택한 카메라는 유지한다.
    const requestDrafts = new Map();
    requestsBody.addEventListener('change', event => {
      const select = event.target.closest('[data-request-approve-view]');
      if (!select) return;
      if (select.value === select.dataset.requested) requestDrafts.delete(select.dataset.requestApproveView);
      else requestDrafts.set(select.dataset.requestApproveView, select.value);
      guard()?.changed(requestDrafts.size > 0);
    });
    function finishRequest(request) {
      requestDrafts.delete(String(request.requestId));
      guard()?.changed(requestDrafts.size > 0);
    }
    function cameraOptions(select) {
      const value = requestDrafts.get(select.dataset.requestApproveView) ?? select.dataset.requested ?? '';
      select.replaceChildren(new Option('카메라 선택', ''));
      for (const view of loadedClientViews) {
        const option = new Option(view.displayName || view.viewId, view.viewId);
        option.dataset.i18nSkip = '';
        select.add(option);
      }
      select.value = loadedClientViews.some(view => view.viewId === value) ? value : '';
      select.disabled = !viewsReady;
    }
    function cameraCellHtml(id) {
      return `<span data-i18n-skip data-request-camera="${escapeHtml(id || '')}">${escapeHtml(cameraName(id))}</span>`;
    }
    function updateCameras() {
      const byUser = new Map(loadedUsers.map(user => [user.username,user]));
      for (const cell of usersBody.querySelectorAll('[data-cameras]')) {
        const user = byUser.get(cell.dataset.cameras);
        if (user) cell.textContent = cameraNames(user);
      }
      filterUsers();
      requestsBody.querySelectorAll('[data-request-approve-view]').forEach(cameraOptions);
      for (const cell of workspace.querySelectorAll('[data-request-camera]')) cell.textContent = cameraName(cell.dataset.requestCamera);
      const select = inviteCreateForm.elements.viewId;
      const previous = select.value;
      select.replaceChildren(new Option('미지정',''), ...loadedClientViews.map(view => {
        const option = new Option(view.displayName || view.viewId, view.viewId);
        option.dataset.i18nSkip = '';
        return option;
      }));
      if (previous) select.value = previous;
      select.disabled = !viewsReady;
    }
      function appendRequestRow(request) {
        const tr = document.createElement('tr');
        appendLabeledCell(tr, '계정명', `<div class="user-id-cell" data-i18n-skip><span class="table-identity-pill table-identity-user">${escapeHtml(displayValue(request.username))}</span></div>`);
        appendLabeledCell(tr, '이름', literalValue(request.displayName));
        appendLabeledCell(tr, '연락처', literalValue(request.contact));
        appendLabeledCell(tr, '채널', cameraCellHtml(request.viewId));
        appendLabeledCell(tr, '사유', literalValue(request.reason));
        appendLabeledCell(
          tr,
          '상태',
          opsRowActionsHtml(
            `${chip(requestStatusLabel(request.status), requestStatusTone(request.status))}<span class="user-note">${escapeHtml(accessRequestLifecycleText(request))}</span>`,
            'ops-status-actions user-status-actions'
          ),
          'table-cell-status'
        );
        appendLabeledCell(tr, '요청/결정', userValueHtml(localTimestamp(request.createdAt), request.decidedAt ? localTimestamp(request.decidedAt) : ''));
        const actionsHtml = request.status === 'pending'
          ? opsRowActionsHtml(`
              <label class="request-approve-view">
                <span>승인 채널</span>
                <select data-request-approve-view="${escapeHtml(displayValue(request.requestId))}" data-requested="${escapeHtml(displayValue(request.viewId || ''))}"></select>
              </label>
              <button type="button" class="button-primary" data-request-approve="${escapeHtml(displayValue(request.requestId))}">승인</button>
              <button type="button" class="button-secondary" data-request-reject="${escapeHtml(displayValue(request.requestId))}">거절</button>
            `, 'user-row-actions')
          : chip('처리 완료');
        appendLabeledCell(tr, '작업', actionsHtml, 'table-cell-actions');
        const select = tr.querySelector('[data-request-approve-view]');
        if (select) cameraOptions(select);
        requestsBody.appendChild(tr);
      }
    function renderAccessRequests(requests) {
      requestsBody.textContent = '';
      if (!Array.isArray(requests) || requests.length === 0) {
        setTableEmpty(requestsBody, 8, '대기 중인 접근 요청이 없습니다.');
        return;
      }
      const order = { pending: 0, approved: 1, rejected: 2 };
      const sorted = requests.slice().sort((a, b) => {
        const left = order[a.status] ?? 9;
        const right = order[b.status] ?? 9;
        if (left !== right) return left - right;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      for (const request of sorted) {
        appendRequestRow(request);
      }
    }
      function inviteStatusText(invite = {}) {
        if (invite.used) return '사용 완료';
        if (invite.expiresAt && Date.parse(invite.expiresAt) <= Date.now()) return '만료';
        return '대기';
      }
      function inviteStatusTone(status) {
        if (status === '대기') return 'warn';
        return '';
      }
      function appendInviteRow(invite) {
        if (!invitesBody) return;
        const tr = document.createElement('tr');
        const status = inviteStatusText(invite);
        tr.toggleAttribute('data-used', Boolean(invite.usedAt));
        appendLabeledCell(tr, '계정명', `<div class="user-id-cell" data-i18n-skip><span class="table-identity-pill table-identity-user">${escapeHtml(displayValue(invite.username))}</span></div>`);
        appendLabeledCell(tr, '이름', literalValue(invite.displayName));
        appendLabeledCell(tr, '권한', userValueHtml(roleLabel(invite.role)));
        appendLabeledCell(tr, '채널', cameraCellHtml(invite.viewId));
        appendLabeledCell(tr, '상태', chip(status, inviteStatusTone(status)), 'table-cell-status');
        appendLabeledCell(tr, '만료', userValueHtml(localTimestamp(invite.expiresAt)));
        appendLabeledCell(tr, '발급/사용', userValueHtml(localTimestamp(invite.createdAt), invite.usedAt ? localTimestamp(invite.usedAt) : invite.createdBy || ''));
        invitesBody.appendChild(tr);
      }
      function renderInvites(invites) {
        if (!invitesBody) return;
        invitesBody.textContent = '';
        if (!Array.isArray(invites) || invites.length === 0) {
          setTableEmpty(invitesBody, 7, '발급된 초대가 없습니다.');
          return;
        }
        const sorted = invites.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        for (const invite of sorted) {
          appendInviteRow(invite);
        }
      }
    // 같은 목록의 이전 응답은 폐기한다. 승인 대기 수는 확인한 요청에서만 계산한다.
    const lists = {
      users: { url: '/ops/api/users', field: 'users', body: usersBody, columns: 4,
        assign: rows => { loadedUsers = rows; }, render: renderUsers },
      requests: { url: '/ops/api/access-requests', field: 'accessRequests', body: requestsBody, columns: 8,
        assign: rows => { loadedRequests = rows; }, render: renderAccessRequests },
      invites: { url: '/ops/api/invites', field: 'invites', body: invitesBody, columns: 7,
        assign: rows => { loadedInvites = rows; }, render: renderInvites }
    };
    const reads = new Map();
    let activePage = true;
    let changing = false;
    let viewsReady = false;
    async function readCurrent(key, url, field, accept, fail) {
      if (!activePage) return;
      reads.get(key)?.abort();
      const owner = new AbortController();
      reads.set(key, owner);
      try {
        const json = await requestJson(url, { signal: owner.signal });
        if (reads.get(key) !== owner) return;
        if (!Array.isArray(json[field])) throw new Error('Invalid list');
        accept(json[field]);
      } catch (error) {
        if (reads.get(key) === owner) fail(error);
      } finally {
        if (reads.get(key) === owner) reads.delete(key);
      }
    }
    function loadList(key) {
      const list = lists[key];
      const panel = list.body.closest('[data-access-task]');
      const report = (state, count) => {
        panel.dataset.state = state;
        if (count === undefined) delete panel.dataset.count;
        else panel.dataset.count = String(count);
        list.body.inert = state === 'loading';
        list.body.setAttribute('aria-busy', String(state === 'loading'));
        workspace.dispatchEvent(new Event('users:state'));
      };
      pendingUserDangerAction = '';
      report('loading');
      return readCurrent(key, list.url, list.field, rows => {
        list.assign(rows);
        list.render(rows);
        report('ready', key === 'requests' ? rows.filter(row => row.status === 'pending').length : rows.length);
      }, () => {
        list.assign([]);
        setTableEmpty(list.body, list.columns, '목록을 확인하지 못했습니다.');
        report('error');
      });
    }
    function loadViews() {
      viewsReady = false;
      assignmentOptions.inert = true;
      updateScopeTemplatePreview();
      return readCurrent('views', '/client/api/views', 'views', rows => {
        loadedClientViews = rows;
        renderAssignmentOptions();
        viewsReady = true;
        updateCameras();
        assignmentOptions.inert = false;
        if (editorMode === 'view') setFormDisabled(true);
        updateScopeTemplatePreview();
      }, () => {
        loadedClientViews = [];
        updateCameras();
        assignmentOptions.textContent = '채널을 확인하지 못했습니다. 새로고침 후 다시 시도하세요.';
        updateScopeTemplatePreview();
      });
    }
    async function loadAll({ clearMessages = true } = {}) {
      if (clearMessages) {
        setStatus('');
        setRequestStatus('');
        setInviteStatus('');
      }
      await Promise.all([loadViews(), ...Object.keys(lists).map(loadList)]);
    }
    workspace.addEventListener('users:retry', event => {
      const key = event.target.dataset.accessTask;
      if (!changing && Object.hasOwn(lists, key)) loadList(key);
    });
    // 저장 중 다른 대상을 선택하거나 같은 변경을 중복 제출하지 않는다.
    async function changeOnce(action, feedback) {
      if (changing || !activePage) return;
      pendingUserDangerAction = '';
      changing = true;
      workspace.inert = true;
      workspace.setAttribute('aria-busy', 'true');
      try {
        // 같은 출처의 탭끼리는 원본 대조부터 저장 후 재조회까지 겹치지 않게 한다.
        if (window.navigator?.locks) {
          await window.navigator.locks.request('ops-user-edit', async () => { if (activePage) await action(); });
        } else await action();
      } finally {
        changing = false;
        workspace.inert = false;
        workspace.removeAttribute('aria-busy');
        const target = feedback.closest('[hidden]') ? statusEl : feedback;
        if (activePage && !target.hidden && document.activeElement === document.body) focusTask(target);
      }
    }
    window.addEventListener('pagehide', () => {
      setInviteOutput('');
      setInviteCreateOutput('');
      activePage = false;
      for (const read of reads.values()) read.abort();
      reads.clear();
      pendingUserDangerAction = '';
      hideUserEditor();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) window.location.reload();
    });
    // 창을 연 뒤 목록이 갱신돼도 다른 관리자가 고친 계정에 덮어쓰지 않는다.
    async function checkAccount(username, before) {
      const rows = (await requestJson('/ops/api/users')).users;
      const current = rows?.find(item => item.username === username);
      if (!before?.editVersion || before.username !== username || current?.editVersion !== before.editVersion) {
        throw Object.assign(new Error('account changed'), { status: 409 });
      }
      return before.editVersion;
    }
    function auditUser({ editVersion, ...fields }) {
      return fields;
    }
    async function reportChangeError(error, feedback) {
      if (error.status !== 409 || error.message !== 'account changed') return feedback(error.message, true);
      if (!activePage) return;
      const english = document.documentElement.lang === 'en';
      if (!window.confirm(english ? 'Account changed. Discard your input and reload?' :
          '계정이 변경됐습니다. 입력을 버리고 다시 불러올까요?')) {
        return feedback(english ? 'Account changed. Your input is preserved.' : '계정이 변경됐습니다. 입력은 유지됩니다.', true);
      }
      const username = originalUser?.username;
      await loadAll();
      if (!activePage || !username) return;
      const current = findLoadedUser(username);
      if (current) fillForm(current);
      else feedback(english ? 'Could not reload this account.' : '계정을 다시 불러오지 못했습니다.', true);
    }
    async function setEnabled(username, enabled) {
      try {
        const before = originalUser;
        const editVersion = await checkAccount(username, before);
        if (!enabled && username === 'admin') {
          setStatus('마지막 활성 admin이면 서버가 비활성화를 거부합니다.', true);
        }
        await requestJson(`/ops/api/users/${encodeURIComponent(username)}/${enabled ? 'enable' : 'disable'}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ editVersion })
        });
        await loadAll();
        const afterUser = findLoadedUser(username);
        if (form.elements.username.value === username && !userDetailPanel.hidden) hideUserEditor();
        const confirmed = afterUser?.enabled === enabled;
        await recordOpsAudit({
          area: 'users',
          action: enabled ? 'enable' : 'disable',
          target: `user:${username}`,
          before: auditUser(before),
          after: confirmed ? auditUser(afterUser) : { username, readback: 'unconfirmed' }
        });
        renderOpsAuditTrail('user-audit-list', 'users');
        if (!confirmed) {
          setStatus('변경 요청 후 계정 상태를 확인하지 못했습니다. 목록을 다시 조회하세요.', true);
          return;
        }
        setStatus(enabled
          ? `사용자 @${username} 복구 완료. 로그인 잠금과 실패 횟수가 초기화되었습니다.`
          : `사용자 @${username} 비활성화 완료. 기존 세션은 회수됩니다.`);
      } catch (error) {
        await reportChangeError(error, setStatus);
      }
    }
    async function resetUserPassword(username) {
      if (editorMode !== 'edit' || userDetailPanel.hidden) return;
      const password = String(resetPasswordInput?.value || '');
      const confirm = String(resetPasswordConfirmInput?.value || '');
      if (!username) return;
      if (!password) {
        setResetPasswordStatus('새 임시 비밀번호를 입력하세요.', true);
        return;
      }
      if (password !== confirm) {
        setResetPasswordStatus('새 임시 비밀번호 확인이 일치하지 않습니다.', true);
        return;
      }
      try {
        if (accountChanged() && !guard().discard()) return;
        if (!window.confirm(document.documentElement.lang === 'en' ? 'Reset the password and end existing sessions?' :
            '비밀번호를 초기화하고 기존 세션을 종료할까요?')) { syncEditorDirty(); return; }
        const before = originalUser;
        const editVersion = await checkAccount(username, before);
        await requestJson(`/ops/api/users/${encodeURIComponent(username)}/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password, editVersion })
        });
        if (resetPasswordInput) resetPasswordInput.value = '';
        if (resetPasswordConfirmInput) resetPasswordConfirmInput.value = '';
        await loadAll();
        const afterUser = findLoadedUser(username);
        const confirmed = afterUser?.mustChangePassword === true;
        await recordOpsAudit({
          area: 'users',
          action: 'reset-password',
          target: `user:${username}`,
          before: auditUser(before),
          after: confirmed ? { ...auditUser(afterUser), passwordReset: true } : { username, readback: 'unconfirmed' }
        });
        renderOpsAuditTrail('user-audit-list', 'users');
        if (!confirmed) {
          hideUserEditor();
          setStatus('변경 요청 후 계정 상태를 확인하지 못했습니다. 목록을 다시 조회하세요.', true);
          return;
        }
        fillForm(afterUser);
        resetPasswordPanel.hidden = false;
        setResetPasswordStatus('비밀번호 초기화 완료. 다음 로그인에서 변경이 필요합니다.');
        setStatus(`사용자 @${username} 비밀번호 초기화 완료. 기존 세션은 회수됩니다.`);
      } catch (error) {
        syncEditorDirty();
        await reportChangeError(error, setResetPasswordStatus);
      }
    }
    function approveViewIdFor(request) {
      const requestId = String(request?.requestId || '');
      const input = [...(requestsBody?.querySelectorAll('[data-request-approve-view]') || [])]
        .find(element => String(element.dataset.requestApproveView || '') === requestId);
      return String(input?.value ?? request?.viewId ?? '').trim();
    }
    async function approveAccessRequest(request) {
      try {
        const payload = {};
        const normalizedViewId = approveViewIdFor(request);
        if (!normalizedViewId) {
          setRequestStatus('승인할 카메라를 선택하세요.', true);
          return;
        }
        if (normalizedViewId) payload.viewId = normalizedViewId;
        setInviteOutput('');
        const result = await requestJson(`/ops/api/access-requests/${encodeURIComponent(request.requestId)}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const invite = result.invite || {};
        const setupUrl = invite.setupUrl || (invite.token ? `/invite/setup?token=${encodeURIComponent(invite.token)}` : '');
        finishRequest(request);
        setInviteOutput([
          `계정: ${request.username || ''}`,
          setupUrl ? `초대 링크: ${setupUrl}` : '',
          invite.expiresAt ? `초대 링크 만료: ${localTimestamp(invite.expiresAt)}` : '',
          invite.token ? `토큰: ${invite.token}` : '',
          '초대 설정 완료 전까지는 로그인/세션/채널 권한이 열리지 않습니다.'
        ].filter(Boolean).join('\n'));
        setRequestStatus('접근 요청 승인 완료');
        await loadAll({ clearMessages: false });
        await recordOpsAudit({
          area: 'users',
          action: 'approve',
          target: `request:${request.requestId}`,
          before: request,
          after: { ...request, status: 'approved', viewId: normalizedViewId || request.viewId || '' }
        });
        renderOpsAuditTrail('user-audit-list', 'users');
      } catch (error) {
        setRequestStatus(error.message, true);
      }
    }
    async function rejectAccessRequest(request) {
      try {
        await requestJson(`/ops/api/access-requests/${encodeURIComponent(request.requestId)}/reject`, { method: 'POST' });
        setInviteOutput('');
        finishRequest(request);
        setRequestStatus('접근 요청 거절 완료');
        await loadAll({ clearMessages: false });
        await recordOpsAudit({
          area: 'users',
          action: 'reject',
          target: `request:${request.requestId}`,
          before: request,
          after: { ...request, status: 'rejected' }
        });
        renderOpsAuditTrail('user-audit-list', 'users');
      } catch (error) {
        setRequestStatus(error.message, true);
      }
    }
    function syncInviteDuration() {
      const custom = inviteCreateForm.elements.ttlSeconds.value === 'custom';
      for (const field of inviteCreateForm.querySelectorAll('[data-custom-duration]')) {
        field.hidden = !custom;
        field.querySelector('input,select').disabled = !custom;
      }
    }
    inviteCreateForm.elements.ttlSeconds.addEventListener('change', syncInviteDuration);
    async function createInviteFromForm(event) {
      event.preventDefault();
      if (!inviteCreateForm) return;
      try {
        const data = formDataObject(inviteCreateForm);
        const payload = {
          username: String(data.username || '').trim(),
          displayName: String(data.displayName || '').trim(),
          role: String(data.role || 'viewer').trim(),
          viewId: String(data.viewId || '').trim(),
          ttlSeconds: data.ttlSeconds === 'custom'
            ? Math.round(Number(data.duration) * (data.durationUnit === 'days' ? 86400 : 3600))
            : Number(data.ttlSeconds)
        };
        if (!payload.username) throw new Error('초대할 계정명을 입력하세요.');
        if (!Number.isSafeInteger(payload.ttlSeconds) || payload.ttlSeconds < 60 || payload.ttlSeconds > 2147483647)
          throw new Error('1분 이상의 유효 기간을 입력하세요.');
        setInviteCreateOutput('');
        const result = await requestJson('/ops/api/invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const invite = result.invite || {};
        setInviteCreateOutput([
          `계정: ${payload.username}`,
          invite.setupUrl ? `초대 링크: ${invite.setupUrl}` : '',
          invite.expiresAt ? `초대 링크 만료: ${localTimestamp(invite.expiresAt)}` : '',
          invite.token ? `토큰: ${invite.token}` : ''
        ].filter(Boolean).join('\n'));
        await loadList('invites');
        await recordOpsAudit({
          area: 'users',
          action: 'invite-create',
          target: `invite:${payload.username}`,
          before: null,
          after: { ...invite, token: undefined, setupUrl: invite.setupUrl ? 'issued-once' : '' }
        });
        renderOpsAuditTrail('user-audit-list', 'users');
        setInviteStatus('초대 발급 완료');
        guard()?.changed(false);
        inviteCreateForm.reset();
        inviteCreateForm.elements.role.value = 'viewer';
        syncInviteDuration();
      } catch (error) {
        setInviteStatus(error.message, true);
      }
    }
    async function saveUser(event) {
      event.preventDefault();
      try {
        if ((resetPasswordInput.value || resetPasswordConfirmInput.value) && !guard().discard()) return;
        syncEditorDirty();
        const payload = formPayload();
        if (editorMode === 'new') {
          if (!payload.password) throw new Error('초기 비밀번호를 입력하세요.');
          if (payload.password !== payload.confirmPassword) throw new Error('비밀번호 확인이 일치하지 않습니다.');
          delete payload.confirmPassword;
          await requestJson('/ops/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          delete payload.password;
          form.reset();
          form.elements.enabled.checked = true;
          form.elements.mustChangePassword.checked = true;
          hideUserEditor();
          updateAssignmentVisibility();
          await loadAll();
          await recordOpsAudit({
            area: 'users',
            action: 'create',
            target: `user:${payload.username}`,
            before: null,
            after: payload
          });
          renderOpsAuditTrail('user-audit-list', 'users');
          if (!findLoadedUser(payload.username)) return setStatus('변경 요청 후 계정 상태를 확인하지 못했습니다. 목록을 다시 조회하세요.', true);
          setStatus('사용자 추가 완료');
          return;
        }
        if (!payload.username) return;
        const before = originalUser;
        if (before?.enabled && !payload.enabled && !window.confirm(document.documentElement.lang === 'en'
            ? 'Disable this account and end existing sessions?' : '계정을 중지하고 기존 세션을 종료할까요?')) return;
        const editVersion = await checkAccount(payload.username, before);
        delete payload.password;
        delete payload.confirmPassword;
        await requestJson(`/ops/api/users/${encodeURIComponent(payload.username)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, editVersion })
        });
        await loadAll();
        await recordOpsAudit({
          area: 'users',
          action: 'update',
          target: `user:${payload.username}`,
          before: auditUser(before),
          after: payload
        });
        renderOpsAuditTrail('user-audit-list', 'users');
        hideUserEditor();
        const saved = findLoadedUser(payload.username);
        if (!saved || saved.role !== payload.role || saved.enabled !== payload.enabled ||
            (saved.displayName || '') !== payload.displayName ||
            Boolean(saved.mustChangePassword) !== payload.mustChangePassword ||
            JSON.stringify([...(saved.scopes || [])].sort()) !== JSON.stringify([...payload.scopes].sort())) {
          return setStatus('변경 요청 후 계정 상태를 확인하지 못했습니다. 목록을 다시 조회하세요.', true);
        }
        setStatus('사용자 저장 완료');
      } catch (error) {
        await reportChangeError(error, setStatus);
      }
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      changeOnce(() => saveUser(event), statusEl);
    });
    inviteCreateForm?.addEventListener('submit', event => {
      event.preventDefault();
      changeOnce(() => createInviteFromForm(event), inviteStatusEl);
    });
    closeUserButton.onclick = () => {
      if (keepDraft()) return;
      setStatus('');
      hideUserEditor();
      focusTask(editorTrigger?.isConnected ? editorTrigger : document.querySelector('#add-user-btn'));
    };
    resetPasswordButton?.addEventListener('click', () => {
      const username = String(form.elements.username.value || '').trim();
      changeOnce(() => resetUserPassword(username), resetPasswordStatus);
    });
    document.querySelector('#user-audit-refresh')?.addEventListener('click', () => renderOpsAuditTrail('user-audit-list', 'users'));
    renderOpsAuditTrail('user-audit-list', 'users');
    document.addEventListener('click', event => {
      const viewButton = event.target.closest('[data-user-view]');
      if (viewButton) {
        const user = (loadedUsers || []).find(item => String(item.username || '') === String(viewButton.dataset.userView || ''));
        if (user && !keepDraft()) { editorTrigger = viewButton; fillForm(user); }
        return;
      }
      const resetButton = event.target.closest('[data-user-reset-password]');
      if (resetButton) {
        const user = originalUser;
        if (user && !keepDraft()) {
          fillForm(user);
          resetPasswordPanel.hidden = false;
          resetPasswordInput?.focus();
          setResetPasswordStatus('임시 비밀번호를 입력해 초기화합니다.');
        }
        return;
      }
      const approveButton = event.target.closest('[data-request-approve]');
      if (approveButton) {
        const request = (loadedRequests || []).find(item => String(item.requestId || '') === String(approveButton.dataset.requestApprove || ''));
        if (request) changeOnce(() => approveAccessRequest(request), requestStatusEl);
        return;
      }
      const lifecycleButton = event.target.closest('[data-user-set-enabled]');
      if (lifecycleButton) {
        const edited = guard()?.dirty();
        if (keepDraft()) return;
        if (edited && originalUser) fillForm(originalUser);
        const username = String(lifecycleButton.dataset.userActionUsername || '').trim();
        const enabled = lifecycleButton.dataset.userSetEnabled === 'true';
        if (!username) return;
        if (!enabled && !confirmUserDangerAction(`disable-user:${username}`, `사용자 @${username} 로그인 비활성화와 기존 세션 회수 확인:`)) return;
        changeOnce(() => setEnabled(username, enabled), statusEl);
        return;
      }
      const rejectButton = event.target.closest('[data-request-reject]');
      if (rejectButton) {
        const request = (loadedRequests || []).find(item => String(item.requestId || '') === String(rejectButton.dataset.requestReject || ''));
        if (!request) return;
        const label = request.username || request.requestId;
        if (!confirmUserDangerAction(`reject-request:${request.requestId}`, `${label} 요청 거절 확인:`, setRequestStatus)) return;
        changeOnce(() => rejectAccessRequest(request), requestStatusEl);
      }
    });
    document.querySelector('#add-user-btn').onclick = event => {
      if (keepDraft()) return;
      editorTrigger = event.currentTarget;
      resetUserForm();
    };
    form.elements.role.addEventListener('change', updateAssignmentVisibility);
    assignmentOptions?.addEventListener('change', () => {
      requestedViews = selectedAssignmentViewIds();
      syncAssignmentHiddenField();
      updateScopeTemplatePreview();
    });
    form.elements.viewId.addEventListener('input', updateScopeTemplatePreview);
    form.elements.scopes.addEventListener('input', updateScopeTemplatePreview);
    form.elements.enabled.addEventListener('change', () => updateLifecycleSummary());
    form.elements.mustChangePassword.addEventListener('change', () => updateLifecycleSummary());
    document.querySelector('#apply-view-scope-template').onclick = () => applyScopeTemplate(false);
    document.querySelector('#apply-role-default-scope-template').onclick = () => applyScopeTemplate(true);
    document.querySelector('#clear-custom-scopes').onclick = () => {
      form.elements.scopes.value = '';
      syncEditorDirty();
      updateScopeTemplatePreview();
    };
    document.querySelector('#refresh-btn').onclick = () => {
      if (guard()?.dirty()) {
        setStatus(document.documentElement.lang === 'en' ? 'Finish or discard your changes before refreshing.' :
          '입력을 저장하거나 취소한 뒤 새로고침하세요.', true);
        return;
      }
      pendingUserDangerAction = '';
      setInviteOutput('');
      setInviteCreateOutput('');
      const account = originalUser?.username;
      loadAll().then(() => {
        if (!account || originalUser?.username !== account || guard()?.dirty()) return;
        const current = findLoadedUser(account);
        if (current) fillForm(current);
        else hideUserEditor();
      }).catch(error => setStatus(error.message, true));
    };
    let previousLanguage = document.documentElement.lang;
    new MutationObserver(() => {
      if (previousLanguage === document.documentElement.lang) return;
      previousLanguage = document.documentElement.lang;
      updateScopeTemplatePreview();
      updateCameras();
      if (loadedRequests.length) renderAccessRequests(loadedRequests);
      if (loadedInvites.length) renderInvites(loadedInvites);
      translateInviteLabels();
    }).observe(document.documentElement, {
      attributes: true, attributeFilter: ['lang']
    });
    workspace.leaveTask = () => {
      if (changing || keepDraft()) return false;
      setStatus('');
      hideUserEditor();
      inviteCreateForm.reset();
      syncInviteDuration();
      requestDrafts.clear();
      if (loadedRequests.length) renderAccessRequests(loadedRequests);
      setInviteOutput('');
      setInviteCreateOutput('');
      return true;
    };
    workspace.clearAccess = () => {
      activePage = false;
      for (const read of reads.values()) read.abort();
      reads.clear();
      hideUserEditor();
      requestDrafts.clear();
      loadedUsers = loadedRequests = loadedInvites = loadedClientViews = [];
      workspace.replaceChildren();
    };
    window.MediaServerUi.translatePage(workspace);
    updateAssignmentVisibility();
    loadAll().catch(error => setStatus(error.message, true));
  </script>
)OPSUSERS";
}

}  // namespace ingress
