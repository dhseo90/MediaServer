// 파일 용도: lockfile의 운영 의존성별 설치 버전과 배포 라이선스 원문을 대조한다.
import { readFileSync, writeFileSync } from 'node:fs';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const notices = [];
for (const [directory, dependency] of Object.entries(lock.packages)) {
  if (!directory || dependency.dev) continue;
  const pkg = JSON.parse(readFileSync(`${directory}/package.json`, 'utf8'));
  if (dependency.version !== pkg.version || dependency.license !== pkg.license) {
    throw new Error(`Unexpected package identity: ${directory}`);
  }
  const license = readFileSync(`${directory}/LICENSE`, 'utf8').trimEnd();
  notices.push(`${pkg.name} ${pkg.version} (${pkg.license})\n\n${license}`);
}
writeFileSync('THIRD_PARTY_NOTICES.txt', notices.join('\n\n') + '\n');
