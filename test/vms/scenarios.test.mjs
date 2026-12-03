// 파일 용도: 실제 편집기의 초안과 저장 변환을 실행해 이전 시나리오 문서의 판단값 보존을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../src/ingress/product_ui_page_scripts.cpp', import.meta.url),'utf8');
function editor() {
  const inputs = {};
  const field = id => inputs[id] ??= {value:''};
  const noop = () => {};
  const context = vm.createContext({
    document:{getElementById:field}, opsVlmRuleDraftProvenance:null,
    opsRulesCategoryItems:() => ['person','vehicle'].map(value => ({value})),
    opsRulesSelectedCategories:() => ['vehicle'],
    opsEventRuleRefreshTypeOptions:noop, setOpsGeneratedId:noop, opsRulesRenderCategorySelector:noop,
    opsRulesEventDetailSummaryText:noop, setText:noop, opsRulesSetFormDisabled:noop, opsEventRuleUpdateModeUi:noop,
  });
  vm.runInContext(source.slice(source.indexOf('const opsScenarioTypes ='),source.indexOf('function opsRulesPresetNumber(')),context);
  for (const name of ['opsRulesIsScenarioType','opsRulesClone','opsRulesSplitList','opsRulesNormalizeCategories','opsScenarioBuilderState',
    'opsScenarioBuilderDraft','opsRulesDefaultPolygonPoints','opsRulesDefaultLinePoints','opsRulesIsLineEventType',
    'opsRulesRuleBasePayload','opsRulesScenarioSettings','opsRulesStringArray','opsRulesFillEventRuleForm',
    'opsRulesReadEventTemplateForm','opsRulesMsLabel','opsRulesZoneIdSummary','opsRulesConditionSummaryText','opsRulesEnglishCondition']) {
    const start = source.indexOf('function ' + name + '(');
    assert.ok(start >= 0,name);
    vm.runInContext(source.slice(start,source.indexOf('\n      }',start)+8),context);
  }
  return {field,context,save(item) {
    context.opsRulesFillEventRuleForm(item,'edit');
    return structuredClone(context.opsRulesReadEventTemplateForm(item,'42'));
  }};
}

test('six custom starting values and class boundaries', () => {
  const {field,context:c} = editor();
  field('opsScenarioBuilderPreset').value = 'custom';
  for (const value of ['', 'unknown','person,*','vehicle,unsupported']) {
    field('opsScenarioBuilderClasses').value = value;
    assert.equal(c.opsScenarioBuilderState().classes.length,0);
  }
  field('opsScenarioBuilderClasses').value = '*';
  assert.deepEqual([...c.opsScenarioBuilderState().classes],['person','vehicle']);
  for (const [type,key,value] of [
    ['intrusion-dwell','candidateTimeMs',2000],['re-entry','reEntryWindowMs',10000],
    ['wrong-direction','allowedDirection','forward'],['intrusion-after-line-crossing','maxDelayAfterCrossingMs',10000],
    ['loitering','minDwellTimeMs',30000],['zone-occupancy','occupancyThreshold',4],
  ]) {
    field('opsScenarioBuilderType').value = type;
    field('opsScenarioBuilderClasses').value = 'vehicle,vehicle';
    const draft = c.opsScenarioBuilderDraft();
    assert.equal(draft.scenario.presetId,'custom');
    assert.equal(draft.scenario[key],value);
    const saved = editor().save(draft);
    assert.equal(saved.scenario[key],value);
    assert.equal(saved.event.region.type,type === 'wrong-direction' ? 'line' : 'polygon');
    assert.deepEqual(saved.analysis.classes,['vehicle']);
  }
});

test('implicit type, nested trigger geometry, disabled flags and independent targets survive editing', () => {
  const triggerLine = {id:'east',direction:'reverse',points:[{x:0,y:1},{x:1,y:0}],revision:3};
  const item = {enabled:false,analysis:{classes:['person','vehicle']},event:{type:'intrusion-after-line-crossing',
    scenario:{enabled:false,requireStableTrack:true,triggerLine,targetClasses:['person']}}};
  const saved = editor().save(item);
  assert.equal(saved.enabled,false);
  assert.equal(saved.scenario.enabled,false);
  assert.equal(saved.scenario.requireStableTrack,true);
  assert.deepEqual(saved.scenario.triggerLine,triggerLine);
  assert.deepEqual(saved.scenario.targetClasses,['person']);
  assert.equal(saved.event.scenario,undefined);
  assert.equal(item.event.scenario.triggerLine,triggerLine);
});

test('legacy field precedence, mirrored targets and type changes', () => {
  const {context:c,field,save} = editor();
  const item = {analysis:{classes:['person']},event:{type:'zone-occupancy'},
    scenario:{minOccupancy:5,threshold:9,windowMs:3000,cooldownMs:8000,targetClasses:['person']}};
  const saved = save(item);
  assert.deepEqual(saved.scenario.targetClasses,['vehicle']);
  assert.equal(saved.scenario.occupancyThreshold,5);
  assert.equal(saved.scenario.minDwellTimeMs,3000);
  assert.equal(c.opsRulesEnglishCondition(c.opsRulesConditionSummaryText(item)),'Threshold 5 · Dwell 3 s · Cooldown 8 s');
  assert.equal(c.opsRulesEnglishCondition('영역 동쪽 · 체류 250ms'),'Zones 동쪽 · Dwell 250 ms');
  field('opsEventRuleTypeSelect').value = 'wrong-direction';
  assert.equal(c.opsRulesReadEventTemplateForm(item,'42').scenario.minOccupancy,undefined);
  const loiter = save({...item,scenario:{type:'loitering',minDwellTimeMs:0,dwellTimeMs:400,movementRadius:0.13,targetClass:'other'}});
  assert.equal(loiter.scenario.minDwellTimeMs,0);
  assert.equal(loiter.scenario.maxMovementRadius,0.13);
  assert.deepEqual(loiter.scenario.targetClasses,['other']);
  assert.equal(save({...item,scenario:{type:'wrong-direction',lineDirection:'reverse'}}).scenario.allowedDirection,'reverse');
});

test('effective zone aliases can be replaced and cleared without reviving a lower-priority destination', () => {
  const {context:c,field,save} = editor();
  const item = {analysis:{classes:['vehicle']},event:{type:'intrusion-after-line-crossing'},
    scenario:{restrictedZoneIds:['A'],targetZoneIds:['old'],targetZones:['older'],zoneId:'fallback'}};
  save(item);
  assert.equal(field('opsEventRuleTargetZonesInput').value,'A');
  assert.match(c.opsRulesConditionSummaryText(item),/대상 A/);
  field('opsEventRuleTargetZonesInput').value = 'B';
  const changed = c.opsRulesReadEventTemplateForm(item,'42').scenario;
  assert.deepEqual([...changed.targetZoneIds],['B']);
  for (const key of ['restrictedZoneIds','targetZones','zoneId']) assert.equal(changed[key],undefined);
  const entry = {...item,event:{type:'re-entry'},scenario:{zoneId:'origin',reEntryMode:'configured-zones',reEntryZoneId:'destination'}};
  save(entry);
  assert.equal(field('opsEventRuleRestrictedZonesInput').value,'origin');
  assert.equal(field('opsEventRuleReEntryZonesInput').value,'destination');
  field('opsEventRuleReEntryModeSelect').value = 'same-zone';
  field('opsEventRuleRestrictedZonesInput').value = '';
  field('opsEventRuleReEntryZonesInput').value = '';
  const cleared = c.opsRulesReadEventTemplateForm(entry,'42').scenario;
  assert.equal(cleared.reEntryZoneIds.length + cleared.restrictedZoneIds.length,0);
  assert.equal(cleared.reEntryZoneId,undefined);
  assert.equal(cleared.zoneId,undefined);
});
