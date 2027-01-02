// 파일 용도: 제품 인증 정책을 만족하는 일회용 시험 비밀번호를 생성한다.
import {randomInt} from 'node:crypto';

const characterClasses = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!%~^'];

export function generateTestPassword(username = '') {
  if (typeof username !== 'string') throw new TypeError('invalid temporary password account name');
  const initial = username.toLowerCase()[0];
  const available = characterClasses.map(group => [...group].filter(character => character.toLowerCase() !== initial));

  // 문자 종류를 교차해 동일 문자, 연속 숫자와 자판 패턴을 막는다.
  // 계정명의 첫 글자를 양쪽 대소문자에서 제외하므로 짧은 이름에도 재시도가 필요 없다.
  return Array.from({length: 48}, (_, index) => {
    const group = available[index % available.length];
    return group[randomInt(group.length)];
  }).join('');
}
