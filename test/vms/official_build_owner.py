#!/usr/bin/env python3
"""파일 용도: 공식 macOS 빌드를 한 번 생산하고 동일 실행의 하위 기동에는 봉인된 제품만 제공한다."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / 'build-gst-onnx'
AREA = ROOT / '.media_server.test'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    require(path.resolve(strict=True) == path, f'noncanonical ownership record: {path}')
    return json.loads(path.read_bytes())


def create(path, value):
    with path.open('x', encoding='utf-8') as handle:
        json.dump(value, handle, separators=(',', ':'))


def invocation():
    active = read(AREA / 'official-active.json')
    directory = Path(active['directory'])
    require(directory.is_absolute() and directory.resolve(strict=True) == directory,
            'foreign invocation directory')
    identity = read(directory / 'identity.json')
    require(identity['id'] == active['id'] and identity['suite'] == active['suite']
            and identity.get('purpose') == active.get('purpose'), 'invocation identity differs')
    for key, expected in [('RUN', active['id']), ('DIRECTORY', str(directory)), ('OUTPUT', identity['output'])]:
        actual = os.environ.get('MEDIA_SERVER_OFFICIAL_' + key)
        require(actual is None or actual == expected, f'foreign official {key}')
    supervisor = ROOT / 'scripts/internal/official_run.py'
    runpy.run_path(str(supervisor))['confirm_owner'](AREA, active['id'])
    keys = supervisor.with_name('official_sdk_child.keys').read_text().splitlines() + ['MEDIA_SERVER_ONNXRUNTIME_ROOT']
    values = [[key, os.environ.get(key, '')] for key in keys]
    digest = hashlib.sha256(json.dumps(values, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
    require(read(directory / 'sdk.json')['digest'] == digest, 'official SDK environment differs')
    return directory, active


def file_id(path):
    st = path.stat()
    return {key: getattr(st, 'st_' + key) for key in ('dev', 'ino', 'size', 'mtime_ns', 'ctime_ns')}


def receipts():
    paths = [BUILD / ('official-build-' + part + '.json') for part in ('inputs', 'configured', 'profile')]
    result = []
    for path in paths:
        require(path.resolve(strict=True) == path, f'foreign build receipt: {path}')
        before = file_id(path)
        raw = path.read_bytes()
        require(file_id(path) == before, f'build receipt changed while reading: {path}')
        result.append((path, json.loads(raw), hashlib.sha256(raw).hexdigest(), before))
    return result


def check_seal(seal, run):
    files = receipts()
    require(seal == seal_identity(files, run), 'sealed build receipts changed')
    inputs, graph, product = (row[1] for row in files)
    require(inputs['sourceRoot'] == str(ROOT) and inputs['buildDirectory'] == str(BUILD)
            and inputs['buildIdentity'] == [BUILD.stat().st_dev, BUILD.stat().st_ino]
            and inputs['prefix'] == os.environ['MEDIA_SERVER_NATIVE_MEMORY_PREFIX'], 'foreign build or SDK')
    entries = [*inputs['models'].values(), *inputs['fixtures'].values(), *inputs['sdk'].values(),
               *graph['graph'].values(), *graph['tools'].values(), *graph['linkInputs'], *product['products'].values()]
    for entry in entries:
        path = Path(entry['path'])
        observed = file_id(path)
        require(path.resolve(strict=True) == path and observed == {k: entry[k] for k in observed},
                f'sealed input changed: {path}')


def seal_identity(files, run):
    return {'invocation': run, 'receipts': {p.name: [digest, metadata] for p, _, digest, metadata in files}}


def selections():
    for key, expected in [('MEDIA_SERVER_BUILD_DIR', BUILD), ('MEDIA_SERVER_BIN_PATH', BUILD / 'media_server'),
                          ('MEDIA_SERVER_VERIFY_PREDEV_BUILD_DIR', BUILD)]:
        value = os.environ.get(key)
        require(not value or Path(os.path.abspath(value)) == expected, f'foreign {key}')
    require(os.environ.get('MEDIA_SERVER_ENABLE_AI', '1') == '1'
            and os.environ.get('MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE', '0') == '0', 'foreign product profile')


def process_field(pid, field):
    return subprocess.check_output(['/bin/ps', '-ww', '-p', str(pid), '-o', field + '='], text=True).strip()


def require_producer(directory, active):
    runner = os.getppid()
    # 위임 런처는 Node로 전환하고 사용자 런처는 직접 시작한 Node 자식을 기다린다.
    parent = int(process_field(runner, 'ppid'))
    if directory.parent != AREA / 'delegated':
        parent = int(process_field(parent, 'ppid'))
    require(parent == active['owner'], 'only the supervising runner may produce the build')
    name = ('verify_v390_server_longrun.mjs' if active['suite'] in ('server-30', 'server-120')
            else 'verify_v390_test_acceptance_bundle.mjs')
    script = ROOT / 'scripts/internal' / name
    command = process_field(runner, 'command')
    program, separator, arguments = command.partition(' ' + str(script))
    require(separator and (not arguments or arguments.startswith(' ')) and Path(program).name == 'node',
            'unexpected official build producer')


def main(action, *args):
    directory, active = invocation()
    run = active['id']
    owner = directory / 'official-product-builder.json'
    seal = directory / 'official-product-seal.json'
    selections()
    if action == 'produce':
        require(not args, 'unexpected build arguments')
        if not os.path.lexists(seal):
            require_producer(directory, active)
            create(owner, {'invocation': run, 'pid': os.getpid()})
            subprocess.run([str(ROOT / 'server.sh'), 'build', '--official-full-profile'], cwd=ROOT, check=True)
            create(seal, seal_identity(receipts(), run))
        check_seal(read(seal), run)
    elif action in ('consume', 'detached', 'final'):
        require(not args, 'unexpected consumer arguments')
        check_seal(read(seal), run)
        if action == 'final':
            subprocess.run([sys.executable, '-IB', str(ROOT / 'test/vms/official_build_profile.py'),
                            'consume', '--root', str(ROOT), '--build', str(BUILD),
                            '--prefix', os.environ['MEDIA_SERVER_NATIVE_MEMORY_PREFIX']], check=True)
        if action == 'detached':
            state = directory / 'server-state'
            require(os.environ.get('MEDIA_SERVER_STATE_DIR', str(state)) == str(state)
                    and os.environ.get('MEDIA_SERVER_START_MODE', 'nohup') == 'nohup',
                    'detached launcher requires invocation-owned state')
            require(not state.is_symlink(), 'foreign detached state')
            state.mkdir(mode=0o700, exist_ok=True)
            require(state.is_dir() and state.stat().st_uid == os.getuid() and not state.stat().st_mode & 0o077,
                    'unsafe detached state')
            print(state)
    elif action in ('builder', 'configure', 'compile'):
        require(not os.path.lexists(seal), 'official product is already sealed')
        record = read(owner)
        # server.sh가 exec한 빌드 셸의 실제 부모를 기록된 생산자 PID와 대조한다.
        parent = int(process_field(os.getppid(), 'ppid'))
        require(record == {'invocation': run, 'pid': parent}, 'caller does not own the official build')
        if action == 'builder':
            require(list(args) == ['--official-full-profile'], 'official Full Profile required')
        else:
            require(len(args) == 1 and Path(os.path.abspath(args[0])) == BUILD, 'foreign product build directory')
    else:
        raise ValueError('unknown build ownership operation')


if __name__ == '__main__':
    try:
        main(*sys.argv[1:])
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(f'Official build ownership failed: {error}')
