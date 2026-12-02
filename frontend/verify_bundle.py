# 파일 용도: 고정된 입력과 역할별 배포 파일을 표준 라이브러리로 대조한다.

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile


ROOT = Path(__file__).resolve().parent
LOCK = 'bundle-lock.json'
NOTICES = 'THIRD_PARTY_NOTICES.txt'
INPUT_FILES = {'.npmrc', 'package.json', 'package-lock.json', 'tsconfig.json',
               'vite.config.ts', 'verify_bundle.py'}
INPUT_DIRS = {'src', 'scripts'}
IGNORED = {'.gitignore', '.npm-cache', 'node_modules'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def file_set(directory):
    require(directory.is_dir() and not directory.is_symlink(),
            f'Missing or linked directory: {directory.name}')
    files = set()
    for item in directory.rglob('*'):
        require(not item.is_symlink(), f'Linked package input: {item.relative_to(ROOT)}')
        if item.is_dir():
            continue
        require(item.is_file(), f'Invalid package input: {item.relative_to(ROOT)}')
        files.add(item.relative_to(ROOT).as_posix())
    return files


def hashes(names):
    result = {}
    for name in sorted(names):
        path = ROOT / name
        require(path.is_file() and not path.is_symlink(), f'Missing or linked file: {name}')
        result[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    return result


def distribution(role):
    directory = ROOT / 'dist' / role
    actual = file_set(directory)
    manifest_path = directory / '.vite' / 'manifest.json'
    manifest = json.loads(manifest_path.read_bytes())
    entry = f'src/{role}.tsx'
    require([key for key, row in manifest.items() if row.get('isEntry')] == [entry],
            f'Unexpected {role} entry')
    require(manifest[entry].get('src') == entry and manifest[entry].get('css'),
            f'Missing {role} entry source or stylesheet')
    pending = [entry]
    seen = set()
    expected = {manifest_path.relative_to(ROOT).as_posix()}
    while pending:
        key = pending.pop()
        if key in seen:
            continue
        seen.add(key)
        row = manifest[key]
        for dep in [*row.get('imports', []), *row.get('dynamicImports', [])]:
            require(dep in manifest, f'Unknown {role} import: {dep}')
            pending.append(dep)
        require(row['file'].endswith('.js'), f'Invalid {role} JS entry: {key}')
        for css in row.get('css', []):
            require(css.endswith('.css'), f'Invalid {role} stylesheet: {css}')
        for asset in [row['file'], *row.get('css', []), *row.get('assets', [])]:
            require(re.fullmatch(r'assets/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+', asset),
                    f'Invalid {role} asset path: {asset}')
            expected.add(f'dist/{role}/{asset}')
    require(seen == set(manifest), f'Unreachable {role} manifest entry')
    require(actual == expected, f'{role} manifest files differ: {sorted(actual ^ expected)}')
    return actual


def inventory():
    known = INPUT_FILES | INPUT_DIRS | IGNORED | {'dist', NOTICES, LOCK}
    unexpected = {item.name for item in ROOT.iterdir()} - known
    require(not unexpected, f'Unexpected frontend files: {sorted(unexpected)}')
    inputs = set(INPUT_FILES)
    for name in INPUT_DIRS:
        inputs.update(file_set(ROOT / name))
    dist_root = ROOT / 'dist'
    require(not dist_root.is_symlink() and {entry.name for entry in dist_root.iterdir()} == {'ops', 'client'},
            'Expected ops and client distributions')
    outputs = {NOTICES} | distribution('ops') | distribution('client')
    return {'schema': 1, 'inputs': hashes(inputs), 'outputs': hashes(outputs)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='record new hashes after a clean bundle build')
    args = parser.parse_args()
    actual = inventory()
    lock = ROOT / LOCK
    require(not lock.is_symlink(), 'Linked bundle lock')
    if args.write:
        with tempfile.NamedTemporaryFile('w', dir=ROOT, delete=False, encoding='utf-8') as temp:
            json.dump(actual, temp, indent=2)
            temp.write('\n')
        Path(temp.name).replace(lock)
    else:
        recorded = json.loads(lock.read_bytes())
        require(recorded == actual, 'UI bundle inputs or outputs differ from bundle-lock.json')


if __name__ == '__main__':
    try:
        main()
    except (KeyError, OSError, TypeError, ValueError) as error:
        sys.exit(f'UI bundle verification failed: {error}')
