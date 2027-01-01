// 파일 용도: 선택한 채널의 조건·대상·시간을 편집하고 기존 룰 문서에 반영한다.
import { english, label } from './management';
import { eventLabel } from './event-names';

type RuleDocument = Record<string, any>;
type BuildCondition = (type:string, event:RuleDocument, classes:string[], scenario:RuleDocument) => RuleDocument;
type Message = [string, string];

const conditions = ['presence', 'enter', 'exit', 'line-crossing', 'intrusion-dwell',
  're-entry', 'wrong-direction', 'intrusion-after-line-crossing', 'loitering', 'zone-occupancy'];
const durationFields:Record<string,string> = {
  presence:'minDurationMs', enter:'minDurationMs', exit:'minDurationMs',
  'intrusion-dwell':'dwellTimeMs', 'intrusion-after-line-crossing':'dwellTimeMs',
  loitering:'minDwellTimeMs', 'zone-occupancy':'minDwellTimeMs', 're-entry':'reEntryWindowMs',
};
const isLine = (type:string) => type === 'line-crossing' || type === 'wrong-direction';
const isScenario = (type:string) => conditions.indexOf(type) >= 4;
const list = (value:unknown):string[] => Array.isArray(value)
  ? value.filter((v):v is string => typeof v === 'string' && v.trim() !== '') : [];
const unique = (values:string[]) => Array.from(new Set(values));
const equalTargets = (left:string[], right:string[]) =>
  left.length === right.length && left.every(value => right.includes(value));

function conditionName(type:string) {
  const key = type === 'enter' ? 'entry' : type === 'intrusion-after-line-crossing' ? 'linecrossingthenintrusion' : type;
  return eventLabel(key, english());
}

export function ruleCondition(host:HTMLElement, changed:(line:boolean)=>void, build:BuildCondition) {
  host.innerHTML = `
    <label for="rule-condition"><span data-condition-title></span>
      <select id="rule-condition" aria-describedby="rule-condition-error"></select>
      <small id="rule-condition-error" role="alert"></small>
    </label>
    <label for="rule-direction"><span data-direction-title></span>
      <select id="rule-direction"></select>
    </label>
    <fieldset id="rule-targets" aria-describedby="rule-target-error"><legend></legend>
      <div data-target-choices></div><small id="rule-target-error" role="alert"></small>
    </fieldset>
    <label for="rule-duration"><span data-duration-title></span>
      <input type="number" min="0" step="0.001" id="rule-duration" aria-describedby="rule-duration-note rule-duration-error">
      <small id="rule-duration-note"></small><small id="rule-duration-error" role="alert"></small>
    </label>
    <label for="rule-cooldown"><span data-cooldown-title></span>
      <input type="number" min="0" step="0.001" id="rule-cooldown" aria-describedby="rule-cooldown-error">
      <small id="rule-cooldown-error" role="alert"></small>
    </label>`;
  const element = <T extends HTMLElement>(selector:string) => host.querySelector<T>(selector)!;
  const condition = element<HTMLSelectElement>('#rule-condition');
  const targets = element<HTMLFieldSetElement>('#rule-targets');
  const direction = element<HTMLSelectElement>('#rule-direction');
  const duration = element<HTMLInputElement>('#rule-duration');
  const cooldown = element<HTMLInputElement>('#rule-cooldown');
  const choices = element<HTMLElement>('[data-target-choices]');
  const errors = new Map<string, Message>();

  let event:RuleDocument = {}, scenario:RuleDocument = {};
  let originalType = '', activeType = '', locked = true;
  let required:string[] = [], analysisClasses:string[] = [], available:string[] = [], originalTargets:string[] = [];
  let initialDuration = '', initialCooldown = '', initialDirection = '';

  function error(id:string, message?:Message) {
    const output = element<HTMLElement>('#' + id + '-error');
    if (message) errors.set(id, message);
    else errors.delete(id);
    output.textContent = message ? label(...message) : '';
    const control = id === 'rule-target' ? targets : element('#' + id);
    control.setAttribute('aria-invalid', String(!!message));
  }

  function translate() {
    element('[data-condition-title]').textContent = label('조건', 'Condition');
    element('[data-direction-title]').textContent = activeType==='wrong-direction'
      ? label('허용 방향','Allowed direction') : label('통과 방향','Crossing direction');
    for(const option of direction.options) option.text=option.value==='any'?label('양방향','Both ways'):
      option.value==='forward'?label('정방향','Forward'):label('역방향','Reverse');
    element('legend').textContent = label('대상', 'Targets');
    element('[data-duration-title]').textContent = activeType === 're-entry'
      ? label('다시 들어올 수 있는 시간 (초)', 'Re-entry window (seconds)')
      : label('머문 시간 (초)', 'Dwell time (seconds)');
    element('#rule-duration-note').textContent = ['enter', 'exit'].includes(activeType)
      ? label('진입과 이탈은 경계를 지나는 순간 판단합니다.', 'Entry and exit trigger when the target crosses the boundary.') : '';
    element('[data-cooldown-title]').textContent = label('다시 알림까지 대기 (초)', 'Time before another alert (seconds)');
    Array.from(condition.options).forEach(option => {
      option.text = option.value ? conditionName(option.value) : label('조건 선택', 'Select a condition');
    });
    choices.querySelectorAll<HTMLElement>('[data-target]').forEach(span => {
      const value = span.dataset.target!;
      span.textContent = value === 'person' ? label('사람', 'Person') :
        value === 'vehicle' ? label('차량', 'Vehicle') : value;
    });
    errors.forEach((message, id) => error(id, message));
  }

  function selectedTargets() {
    return Array.from(choices.querySelectorAll<HTMLInputElement>('input:checked'), input => input.value);
  }

  function show(type:string, selection:string[]) {
    activeType = type;
    const same = type === originalType;
    const known = conditions.includes(type);
    const defaults = known ? build(type, event, selection, same ? scenario : {}) : {};
    const saved = same ? scenario : {};
    const key = durationFields[type];
    let ms = saved[key];
    if (key === 'minDurationMs') ms = event.minDurationMs;
    if (key === 'minDwellTimeMs') ms ??= saved.dwellTimeMs ?? (type === 'zone-occupancy' ? saved.windowMs : undefined);
    ms ??= defaults.scenario?.[key] ?? defaults.event?.[key] ?? 0;
    initialDuration = String(ms / 1000);
    initialCooldown = String((saved.cooldownMs ?? defaults.scenario?.cooldownMs ?? 0) / 1000);
    duration.value = initialDuration;
    cooldown.value = initialCooldown;
    direction.parentElement!.hidden=!isLine(type);
    direction.disabled=locked;
    const directions=type==='wrong-direction'?['forward','reverse']:['any','forward','reverse'];
    direction.replaceChildren(...directions.map(value=>new Option('',value)));
    // 방향 위반 판정은 시나리오의 허용 방향, 이전 키, 선의 방향 순으로 읽는다.
    const savedDirection=type==='wrong-direction'
      ? String(scenario.allowedDirection??scenario.lineDirection??'').trim().toLowerCase() : '';
    const prior=directions.includes(savedDirection)?savedDirection:event.region?.direction;
    initialDirection=directions.includes(prior)?prior:directions[0];
    direction.value=initialDirection;
    duration.parentElement!.hidden = !key;
    cooldown.parentElement!.hidden = !isScenario(type);
    choices.replaceChildren();
    for (const value of unique([...available, ...selection])) {
      const wrapper = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = value;
      input.checked = selection.includes(value);
      const caption = document.createElement('span');
      caption.dataset.target = value;
      wrapper.append(input, caption);
      choices.append(wrapper);
    }
    for (const id of Array.from(errors.keys())) error(id);
    translate();
  }

  function load(base:RuleDocument, template:RuleDocument, profile:RuleDocument, readOnly:boolean) {
    // event가 없는 예전 채널 문서는 실행 시 템플릿의 조건을 상속한다.
    const source = base?.event ? base : template || {};
    event = source.event || {};
    scenario = source.scenario || event.scenario || {};
    originalType = scenario.type || event.type || '';
    analysisClasses = list(base?.analysis?.classes ?? source.analysis?.classes);
    required = list(template?.analysis?.classes);
    const scenarioTargets = list(scenario.targetClasses).length ? list(scenario.targetClasses) : list(scenario.classes);
    originalTargets = isScenario(originalType) && scenarioTargets.length ? unique(scenarioTargets)
      : isScenario(originalType) && typeof scenario.targetClass === 'string' && scenario.targetClass.trim()
        ? [scenario.targetClass] : unique(analysisClasses);
    const profileClasses = list(profile?.trackingClasses ?? profile?.analysis?.classes ?? profile?.classes ?? profile?.targetClasses);
    available = unique([...required, ...analysisClasses, ...(profileClasses.length ? profileClasses : ['person', 'vehicle'])]);
    const placeholder = new Option('', '');
    placeholder.disabled = true;
    condition.replaceChildren(placeholder, ...conditions.map(value => new Option('', value)));
    condition.value = conditions.includes(originalType) ? originalType : '';
    locked = readOnly;
    condition.disabled = targets.disabled = duration.disabled = cooldown.disabled = locked;
    show(condition.value, originalTargets);
  }

  condition.addEventListener('change', () => {
    if (locked) return;
    const geometryChanged = isLine(activeType) !== isLine(condition.value);
    show(condition.value, selectedTargets());
    if (geometryChanged) changed(isLine(activeType));
  });
  host.addEventListener('input', e => {
    const input = e.target;
    if (input instanceof HTMLInputElement) error(input.type === 'checkbox' ? 'rule-target' : input.id);
  });

  function seconds(input:HTMLInputElement) {
    const ms = Math.round(input.valueAsNumber * 1000);
    if (!input.value || !input.validity.valid || !Number.isSafeInteger(ms) || ms < 0 || ms > 2147483647) {
      const message:Message = ['0~2147483.647초 범위에서 소수점 세 자리까지 입력하세요.',
        'Enter 0 to 2147483.647 seconds, with up to three decimal places.'];
      error(input.id, message);
      throw new Error(label(...message));
    }
    return ms;
  }

  function apply(payload:RuleDocument) {
    if (locked) return;
    const type = condition.value;
    if (!conditions.includes(type)) {
      const message:Message = ['조건을 선택하세요.', 'Select a condition.'];
      error('rule-condition', message);
      throw new Error(label(...message));
    }
    const selection = selectedTargets();
    const scenarioType = isScenario(type);
    const missing = !scenarioType && required.some(value => !selection.includes(value));
    if (!selection.length || missing) {
      const message:Message = missing
        ? ['템플릿에 지정된 대상을 모두 선택하세요.', 'Include all targets required by this template.']
        : ['대상을 하나 이상 선택하세요.', 'Select at least one target.'];
      error('rule-target', message);
      throw new Error(label(...message));
    }
    const typeChanged = type !== originalType;
    const directionChanged=isLine(type) && (direction.value!==initialDirection || typeChanged);
    if (directionChanged) payload.event.region.direction=direction.value;
    const targetChanged = !equalTargets(selection, originalTargets);
    const key = durationFields[type];
    const dwell = key ? seconds(duration) : null;
    const wait = scenarioType ? seconds(cooldown) : null;
    const dwellChanged = dwell !== null && dwell !== Math.round(Number(initialDuration) * 1000);
    const waitChanged = wait !== null && wait !== Math.round(Number(initialCooldown) * 1000);
    if (!typeChanged && !targetChanged && !dwellChanged && !waitChanged && !directionChanged) return;

    // 도형 좌표와 선 방향은 영상 편집기가 만든 payload를 그대로 쓴다.
    const nextEvent = { ...payload.event };
    let nextScenario = { ...scenario };
    if (typeChanged) {
      const defaults = build(type, nextEvent, selection, {});
      payload.ruleKind = defaults.ruleKind;
      nextEvent.type = type;
      nextEvent.minDurationMs = defaults.event.minDurationMs;
      nextEvent.minConfidence = defaults.event.minConfidence;
      delete nextEvent.scenario;
      nextScenario = defaults.scenario || {};
    }
    if (directionChanged && type==='wrong-direction') {
      const key='lineDirection' in nextScenario && !('allowedDirection' in nextScenario)
        ? 'lineDirection' : 'allowedDirection';
      nextScenario[key]=direction.value;
    }
    if (targetChanged || typeChanged) {
      if (scenarioType) nextScenario.targetClasses = selection;
      const classes = scenarioType ? unique([...analysisClasses, ...required, ...selection]) : selection;
      payload.analysis = { ...payload.analysis, classes };
    }
    if (dwellChanged) {
      if (key === 'minDurationMs') nextEvent.minDurationMs = dwell;
      else nextScenario[key] = dwell;
    }
    if (waitChanged) nextScenario.cooldownMs = wait;
    const nestedScenario = !!payload.event?.scenario && !payload.scenario && !typeChanged;
    if (scenarioType) {
      if (nestedScenario) nextEvent.scenario = nextScenario;
      else payload.scenario = nextScenario;
    } else if (typeChanged) delete payload.scenario;
    if (typeChanged || nestedScenario || (key === 'minDurationMs' && dwellChanged)) payload.event = nextEvent;
  }

  return { load, apply, translate };
}
