// 파일 용도: 브라우저에 저장하는 현장·이벤트 우선순위를 항목별로 편집한다.
import { useState } from 'react';
import { viewerText } from './client-dashboard-data';
import { useEnglish } from './skip-link';

type Preset = {key: string; label: string; weight: number; terms: string[]};
type Group = 'placePresets' | 'eventPresets';
export type PresetConfig = Record<Group, Preset[]>;
const groups: Group[] = ['placePresets', 'eventPresets'];

export function Presets({initial, save, onDirty}: {onDirty: (dirty:boolean)=>void; initial: PresetConfig; save: (config: PresetConfig | null) => void}) {
  const english = useEnglish();
  const t = (ko: string, en: string) => english ? en : ko;
  const [rows, setRows] = useState(() => groups.flatMap(group => initial[group].map((item, index) => ({
    group, id: group + index, ...item, weight: String(item.weight), terms: item.terms.join(', '),
  }))));
  const [status, setStatus] = useState('');
  const messages: Record<string, string> = {
    saved: t('저장됨', 'Saved'), reset: t('초기화됨', 'Reset'),
    invalid: t('항목을 모두 입력하고 같은 그룹 안에서 서로 다른 키를 사용하세요.', 'Complete every field and use distinct keys within each group.'),
    failed: t('브라우저에 저장하지 못했습니다.', 'Could not save in this browser.'),
  };
  function apply(reset: boolean) {
    const config: PresetConfig = {placePresets: [], eventPresets: []};
    if (!reset) {
      for (const row of rows) {
        const key = row.key.trim();
        const label = row.label.trim();
        const weight = Number(row.weight);
        const previous = initial[row.group].find(item => item.key === key);
        const terms = previous && previous.terms.join(', ') === row.terms
          ? previous.terms
          : row.terms.split(',').map(term => term.trim().toLowerCase()).filter(Boolean);
        if (!viewerText(key) || !viewerText(label) || terms.some(term => !viewerText(term)) || !row.weight.trim() || !Number.isFinite(weight) || !terms.length ||
            config[row.group].some(item => item.key === key)) {
          setStatus('invalid');
          return;
        }
        config[row.group].push({key, label, weight, terms});
      }
    }
    try {
      save(reset ? null : config);
      if (reset) setRows([]);
      setStatus(reset ? 'reset' : 'saved');
    } catch {
      setStatus('failed');
    }
  }
  return <form data-i18n-skip="" onSubmit={event => { event.preventDefault(); apply(false); }}>
    {groups.map(group => <fieldset key={group} data-preset-group={group}>
      <legend>{group === 'placePresets' ? t('현장', 'Site') : t('이벤트', 'Event')}</legend>
      {rows.filter(row => row.group === group).map(row => <div key={row.id} className="client-preset-row">
        {(['key', 'label', 'weight', 'terms'] as const).map(name => <label key={name}>
          {{key: t('키', 'Key'), label: t('표시 이름', 'Label'), weight: t('가중치', 'Weight'), terms: t('검색어 (쉼표 구분)', 'Terms (comma separated)')}[name]}
          <input required name={name} type={name === 'weight' ? 'number' : 'text'} step={name === 'weight' ? 'any' : undefined}
            value={row[name]} onChange={event => {
              setRows(rows.map(item => item === row ? {...item, [name]: event.target.value} : item));
              onDirty(true); setStatus('');
            }} />
        </label>)}
        <button type="button" onClick={() => { setRows(rows.filter(item => item !== row)); onDirty(true); setStatus(''); }}>{t('삭제', 'Remove')}</button>
      </div>)}
      <button type="button" data-add-preset={group} onClick={() => {
        setRows([...rows, {group, id: group + '-' + Date.now(), key: '', label: '', weight: '0', terms: ''}]);
        onDirty(true); setStatus('');
      }}>{group === 'placePresets' ? t('현장 추가', 'Add site') : t('이벤트 추가', 'Add event')}</button>
    </fieldset>)}
    <div className="actions">
      <button id="clientDashboardPresetApply" type="submit">{t('적용', 'Apply')}</button>
      <button id="clientDashboardPresetReset" type="button" onClick={() => apply(true)}>{t('초기화', 'Reset')}</button>
      <span id="clientDashboardPresetStatus" role="status">{messages[status]}</span>
    </div>
  </form>;
}
