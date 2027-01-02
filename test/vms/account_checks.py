# 파일 용도: 임시 디렉터리와 현재 제품의 링크 설정으로 계정 저장소 검사를 실행한다.
from pathlib import Path
import os
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
archive = Path(sys.argv[1]).resolve(strict=True) / 'libmedia_server_runtime.a'
failed = False
for name in ['auth_login_state', 'auth_transactions']:
    with tempfile.TemporaryDirectory(prefix='account-unit-') as folder:
        env = {**os.environ, 'TMPDIR': folder}
        binary = Path(folder) / name
        data = Path(folder) / 'data'
        data.mkdir()
        subprocess.run([sys.executable, '-B', 'scripts/internal/recording_archive_fixture.py',
                        str(root / 'test/vms' / (name + '.cpp')), str(archive), '-o', str(binary)],
                       cwd=root, check=True, env=env)
        result = subprocess.run([str(binary), str(data)], env=env, timeout=60)
        failed |= result.returncode != 0
sys.exit(int(failed))
