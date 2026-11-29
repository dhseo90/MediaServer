#!/usr/bin/env python3
# 파일 용도: 준비된 SigLIP2와 격리된 writer로 검색 입력·색인·화면 상태를 확인한다.
import os
import pathlib
import shlex
import shutil
import subprocess
import tempfile

from recording_archive_fixture import compile_command
from recording_native_isolation import environment

repo = pathlib.Path(__file__).resolve().parents[2]
build = repo / 'build-gst-onnx'
models = repo / 'models/v430-siglip2'
scripts = repo / 'scripts/internal'


def run(args, *, cwd=repo, env=None):
    print('[command]', shlex.join(map(str, args)), flush=True)
    result = subprocess.run(args, cwd=cwd, env=env, timeout=90)
    print('[exit]', result.returncode, flush=True)
    result.check_returncode()


def main():
    archive = str(build / 'libmedia_server_runtime.a')

    # Native writer의 기존 경계는 정규 /tmp 바로 아래의 소유 namespace부터 검사한다.
    root = pathlib.Path(tempfile.mkdtemp(prefix='media-server-v450-search-', dir=pathlib.Path('/tmp').resolve()))
    identity = root.lstat()
    try:
        app = root / 'app'
        app.mkdir(mode=0o700)
        writer_env = environment(app)
        cases = [
            ('siglip2_encoder_smoke', ['query', models], repo, None),
            ('visual_index_worker_smoke', [root / 'worker'], repo, None),
            ('visual_search_application_smoke', [app, models, '--scope-only'], app, writer_env),
        ]
        for name, args, cwd, env in cases:
            binary = root / name
            run(compile_command([str(scripts / (name + '.cpp')), archive, '-o', str(binary)]))
            # cwd가 fixture인 경우에도 같은 SDK 설정을 읽는다. 설정에 실패하면 자식을 시작하지 않는다.
            cache = (app if cwd == app else root) / 'gst-cache'
            run(['bash', '-c',
                 'source "$1" && export MEDIA_SERVER_GST_CACHE_DIR="$2" && '
                 'media_server_apply_homebrew_gst_env && exec "${@:3}"',
                 'search', scripts / 'env_common.sh', cache, binary, *args], cwd=cwd, env=env)

        run(['node', '--test', 'scripts/internal/visual_search_ui_state.test.mjs',
             'scripts/internal/recording_search_ui_state.test.mjs'])
    finally:
        current = root.lstat()
        if (root.is_symlink() or root.resolve() != root or
                (current.st_dev, current.st_ino, current.st_uid) !=
                (identity.st_dev, identity.st_ino, os.getuid())):
            raise RuntimeError('owned search root identity changed')
        shutil.rmtree(root)
        if root.exists():
            raise RuntimeError('owned search root cleanup incomplete')
        print('[cleanup] owned search root absent', flush=True)


if __name__ == '__main__':
    main()
