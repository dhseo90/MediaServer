// 파일 용도: 고정 Node와 npm 버전을 빌드 전에 확인한다.
import { readFileSync } from 'node:fs';

const { engines } = JSON.parse(readFileSync('package.json', 'utf8'));
const npm = process.env.npm_config_user_agent?.split(' ')[0];
if (process.versions.node !== engines.node || npm !== `npm/${engines.npm}`) {
  throw new Error(`The UI build requires Node ${engines.node} and npm ${engines.npm}`);
}
