// 파일 용도: 라이브와 저장 이벤트 화면에서 같은 이벤트 종류의 한영 이름을 제공한다.
const names: Record<string, readonly [string, string]> = {
  intrusion: ['구역 침입', 'Intrusion'],
  linecrossing: ['선 통과', 'Line crossing'],
  presence: ['감지', 'Detection'],
  entry: ['진입', 'Entry'],
  exit: ['이탈', 'Exit'],
  dwell: ['체류', 'Dwell'],
  intrusiondwell: ['침입 후 체류', 'Intrusion and dwell'],
  linecrossingthenintrusion: ['선 통과 후 침입', 'Intrusion after line crossing'],
  reentry: ['재진입', 'Re-entry'],
  wrongdirection: ['역방향 이동', 'Wrong direction'],
  loitering: ['배회', 'Loitering'],
  zoneoccupancy: ['구역 점유', 'Zone occupancy'],
};

export function eventLabel(type: string, en: boolean): string {
  const key = typeof type === 'string' ? type.toLowerCase().replace(/[-_]/g, '') : '';
  const label = Object.hasOwn(names, key) ? names[key] : undefined;
  return label?.[en ? 1 : 0] ?? (en ? 'Event' : '이벤트');
}
