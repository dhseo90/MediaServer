#!/usr/bin/env python3
# 파일 용도: 공식 macOS 빌드의 입력, 실제 빌드 그래프와 소비할 제품을 결속한다.
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/internal'))
from recording_build_freshness import make_assignment


SCHEMA = 'media-server.official-macos-full-profile.v1'
RECEIPTS = {
    'inputs': 'official-build-inputs.json',
    'configured': 'official-build-configured.json',
    'built': 'official-build-profile.json',
}
RUNTIME = 'media_server_runtime'
ARCHIVE = f'lib{RUNTIME}.a'
BINARY = 'media_server'
STAMP = BINARY + '.native-sdk'
GENERATION = 'MEDIA_SERVER_ENABLE_RECORDING_GENERATION_BACKEND'
COMPILE_DEFINES = {
    **{f'MEDIA_SERVER_USE_{name}': '1' for name in
       ('GSTREAMER', 'ONNXRUNTIME', 'SIGLIP2', 'PANGOCAIRO', 'SQLITE3', 'LIBSODIUM', 'OPENSSL')},
    'MEDIA_SERVER_NATIVE_MEMORY': '1',
    'MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE': '0',
}
PRIVATE_LIBRARIES = {
    **{f'pkgcfg_lib_GSTREAMER_{name}-1.0': f'lib/lib{name}-1.0.dylib' for name in
       ('gstreamer', 'gstrtspserver', 'gstapp', 'gstwebrtc', 'gstsdp',
        'gstpbutils', 'gstvideo', 'gstaudio', 'gstbase')},
    'ONNXRUNTIME_LIBRARY': 'lib/libonnxruntime.dylib',
    'NATIVE_MEMORY_LIBRARY': 'lib/libms_native_memory.dylib',
    'NATIVE_AVUTIL_LIBRARY': 'lib/libavutil.dylib',
}
MODEL_FILES = {
    'upstream/tokenizer.model': 'Tokenizer',
    'onnx/image_encoder.onnx': 'ImageOnnx',
    'onnx/text_encoder.onnx': 'TextOnnx',
}
ENCODER = 'src/analysis/siglip2_encoder.cpp'
SPM_LOAD = 'SentencePieceProcessor23LoadFromSerializedProto'
QUERY_FIXTURE_IDS = (0, 1, 2, 3, 6, 7, 8, 9)


class ProfileError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise ProfileError(message)


def command(*args, cwd=None, env=None, binary=False):
    result = subprocess.run(args, cwd=cwd, env=env, capture_output=True, check=False, timeout=120)
    require(result.returncode == 0,
            f'{Path(args[0]).name} exited {result.returncode}: {result.stderr.decode(errors="replace").strip()}')
    return result.stdout if binary else result.stdout.decode()


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def physical(path, parent=None, *, directory=False, exact=False):
    resolved = path.resolve(strict=True)
    require(not exact or resolved == path, f'noncanonical path: {path}')
    require(parent is None or resolved.is_relative_to(parent), f'path outside {parent}: {path}')
    require(resolved.is_dir() if directory else resolved.is_file(), f'invalid path: {path}')
    return resolved


def identity(path):
    info = path.stat()
    return {name: getattr(info, 'st_' + name) for name in ('dev', 'ino', 'size', 'mtime_ns', 'ctime_ns')}


def measure(path, previous=None):
    observed = identity(path)
    metadata = {'path': str(path), **observed}
    require(metadata['size'] > 0, f'empty file: {path}')
    if previous is not None:
        expected = {key: value for key, value in previous.items() if key != 'sha256'}
        require(metadata == expected, f'input bytes or identity changed: {path}')
        digest = previous['sha256']
    else:
        digest = sha256(path)
    require(identity(path) == observed, f'file changed while being measured: {path}')
    return {**metadata, 'sha256': digest}


def arm64(path):
    require(command('/usr/bin/lipo', '-archs', path).split() == ['arm64'],
            f'expected an arm64 Mach-O or archive: {path}')


def source_identity(root):
    env = {key: value for key, value in os.environ.items() if not key.startswith('GIT_')}
    env.update(GIT_NO_REPLACE_OBJECTS='1', GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1')
    def git(*args, binary=False):
        return command('git', *args, cwd=root, env=env, binary=binary)

    require(Path(git('rev-parse', '--show-toplevel').strip()) == root, 'source root differs from Git checkout')
    version = git('show', 'HEAD:VERSION').strip()
    require(re.fullmatch(r'\d+\.\d+\.\d+', version), 'invalid candidate product version')
    # validation_scope_lib.mjs의 공식 checkout 검사와 같은 공개 결과 경계다.
    generated = f':(top,exclude)docs/release-artifacts/v{version}/test-acceptance-current-final'
    return {
        'commit': git('rev-parse', 'HEAD').strip(),
        'tree': git('rev-parse', 'HEAD^{tree}').strip(),
        'trackedDiffSha256': hashlib.sha256(
            git('diff', '--no-ext-diff', '--no-textconv', '--binary', 'HEAD', '--', '.', generated,
                binary=True)).hexdigest(),
        'guardSha256': sha256(Path(__file__).resolve()),
    }


def search_inputs(root, previous):
    header = physical(root / 'include/analysis/siglip2_encoder.h', root, exact=True).read_text()
    model_root = physical(root / 'models/v430-siglip2', root, directory=True, exact=True)
    models = {}
    for relative, name in MODEL_FILES.items():
        size = re.search(rf'\bk{name}Bytes\s*=\s*(\d+)\s*;', header)
        digest = re.search(rf'\bk{name}Sha256\s*=\s*"([a-f0-9]{{64}})"\s*;', header)
        require(size and digest, f'missing product model identity: {relative}')
        path = physical(model_root / relative, model_root, exact=True)
        model = measure(path, previous['models'][relative] if previous else None)
        require((model['size'], model['sha256']) == (int(size[1]), digest[1]),
                f'product model bytes differ: {relative}')
        models[relative] = model
    # v450-search의 query smoke가 직접 읽는 기존 토큰 및 임베딩 기준 파일이다.
    fixtures = {}
    for case in QUERY_FIXTURE_IDS:
        for directory, extension, size in (('fixtures', 'txt', None), ('results', 'i64', 64 * 8),
                                           ('results', 'f32', 768 * 4)):
            relative = f'adapter/{directory}/text-{case}.{extension}'
            path = physical(model_root / relative, model_root, exact=True)
            fixture = measure(path, previous['fixtures'][relative] if previous else None)
            require(size is None or fixture['size'] == size, f'SigLIP2 query fixture size differs: {relative}')
            fixtures[relative] = fixture
    return models, fixtures


def sdk_layout(prefix):
    # binary-binding.cmake의 전체 SDK 바이트 검증 뒤 동일 설치가 유지되는지 확인한다.
    digest = hashlib.sha256()
    for name in ('bin', 'lib', 'lib64', 'libexec', 'include', 'share/pkgconfig', 'share/licenses'):
        for directory, directories, files in os.walk(prefix / name):
            directories.sort()
            for entry in sorted(directories + files):
                path = Path(directory) / entry
                info = path.lstat()
                target = os.readlink(path) if path.is_symlink() else None
                if target is not None:
                    require(path.resolve(strict=True).is_relative_to(prefix), f'SDK link escapes prefix: {path}')
                row = [str(path.relative_to(prefix)), info.st_dev, info.st_ino, info.st_mode,
                       info.st_size, info.st_mtime_ns, info.st_ctime_ns, target]
                digest.update(json.dumps(row).encode() + b'\n')
    return digest.hexdigest()


def input_snapshot(root, build, prefix, previous=None):
    # 같은 영수증을 재사용할 때도 현 감독 실행이 고른 Apple SDK와 배포 대상을 대조한다.
    key_file = Path(__file__).resolve().parents[2] / 'scripts/internal/official_sdk_child.keys'
    environment = {key: os.environ.get(key, '') for key in key_file.read_text().splitlines()}
    require(Path(environment['SDKROOT']).is_absolute() and environment['MACOSX_DEPLOYMENT_TARGET'],
            'official Apple SDK and deployment target required')
    onnx_root = os.environ.get('MEDIA_SERVER_ONNXRUNTIME_ROOT') or environment['MEDIA_SERVER_NATIVE_MEMORY_PREFIX']
    require(Path(environment['MEDIA_SERVER_NATIVE_MEMORY_PREFIX']).resolve() == prefix
            and Path(onnx_root).resolve() == prefix,
            'official SDK selection differs from build prefix')
    sentencepiece = physical(prefix.parent / 'tools/sentencepiece', prefix.parent, directory=True, exact=True)
    sdk_paths = {
        **{key: physical(prefix / path, prefix) for key, path in PRIVATE_LIBRARIES.items()},
        'onnxruntime_c_api.h': physical(prefix / 'include/onnxruntime/onnxruntime_c_api.h', prefix),
        'onnxruntime_cxx_api.h': physical(prefix / 'include/onnxruntime/onnxruntime_cxx_api.h', prefix),
        'ms_native_memory.h': physical(prefix / 'include/ms_native_memory.h', prefix),
        'ms_native_storage.hpp': physical(prefix / 'include/ms_native_storage.hpp', prefix),
        'gst.h': physical(prefix / 'include/gstreamer-1.0/gst/gst.h', prefix),
        'SENTENCEPIECE_LIBRARY': physical(sentencepiece / 'lib/libsentencepiece.a', sentencepiece, exact=True),
        'sentencepiece_processor.h': physical(sentencepiece / 'include/sentencepiece_processor.h', sentencepiece, exact=True),
    }
    if previous is None:
        for name in (*PRIVATE_LIBRARIES, 'SENTENCEPIECE_LIBRARY'):
            arm64(sdk_paths[name])
    sdk = {key: measure(value, previous['sdk'][key] if previous else None)
           for key, value in sdk_paths.items()}
    models, fixtures = search_inputs(root, previous)
    directory = build.stat()
    return {
        'schema': SCHEMA, 'sourceRoot': str(root), 'source': source_identity(root),
        'buildDirectory': str(build), 'buildIdentity': [directory.st_dev, directory.st_ino],
        'prefix': str(prefix), 'sentencepiece': str(sentencepiece), 'sdk': sdk, 'environment': environment,
        'sdkLayoutSha256': sdk_layout(prefix),
        'models': models, 'fixtures': fixtures,
    }


def cache_settings(cache):
    settings = {}
    for line in cache.read_text().splitlines():
        match = re.fullmatch(r'([^/#:=][^:=]*):[A-Z]+=(.*)', line)
        if match:
            key, value = match.groups()
            require(key not in settings, f'duplicate cache value: {key}')
            settings[key] = value
    return settings


def cache_path(settings, key, *, directory=False):
    value = Path(settings.get(key, ''))
    require(value.is_absolute(), f'expected an absolute cache path: {key}')
    return physical(value, directory=directory)


def architecture_flags(tokens, settings):
    arch = [tokens[i + 1:i + 2] for i, token in enumerate(tokens) if token == '-arch']
    require(arch == [['arm64']], 'compile or link command does not select only arm64')
    for flag, key in (('-isysroot', 'CMAKE_OSX_SYSROOT'), ('-mmacosx-version-min=', 'CMAKE_OSX_DEPLOYMENT_TARGET')):
        if settings.get(key):
            expected = ['-isysroot', settings[key]] if flag == '-isysroot' else [flag + settings[key]]
            require(any(tokens[i:i + len(expected)] == expected for i in range(len(tokens))),
                    f'compile or link command differs from {key}')


def make_flags(path, compiler, target):
    flags = path.read_text()
    require('# compile CXX with ' + compiler in flags.splitlines(), f'compiler differs in {target} flags.make')
    tokens = [token for label in ('CXX_DEFINES', 'CXX_INCLUDES', 'CXX_FLAGS')
              for token in shlex.split(make_assignment(flags, label))]
    defines = {**COMPILE_DEFINES, **({GENERATION: '1'} if target == RUNTIME else {})}
    for key, value in defines.items():
        active = [token for token in tokens if token == '-D' + key or token.startswith(f'-D{key}=')]
        require(active == [f'-D{key}={value}'] and '-U' + key not in tokens,
                f'expected {key}={value} in {target} compile flags')
    require(not any(token.startswith('@') or token in ('-D', '-U', '-include', '-imacros') for token in tokens),
            f'unsupported injected compile input in {target}')
    return tokens


def include_paths(tokens, build):
    paths = {token[2:] for token in tokens if token.startswith('-I') and len(token) > 2}
    paths.update(tokens[i + 1] for i, token in enumerate(tokens[:-1]) if token in ('-I', '-isystem'))
    return {(build / value).resolve() for value in paths}


def compile_graph(root, build, settings, targets):
    compiler = settings['CMAKE_CXX_COMPILER']
    commands = json.loads(physical(build / 'compile_commands.json', build, exact=True).read_text())
    objects = {target: {} for target in targets}
    for row in commands:
        output = Path(row['output'])
        target = next((name for name in targets
                       if output.is_relative_to(f'CMakeFiles/{name}.dir')), None)
        require(target is not None and Path(row['directory']) == build, 'unexpected compile output or directory')
        require(output not in objects[target] and '..' not in output.parts and output.suffix == '.o',
                f'invalid or duplicate compile output: {output}')
        source = Path(row['file'])
        if source != build / 'vms_bundle_data.cpp':
            physical(source, root, exact=True)
            require(source.is_relative_to(root / 'src') and source.suffix == '.cpp',
                    f'foreign product source: {source}')
        relative = source.relative_to(build) if source == build / 'vms_bundle_data.cpp' else source.relative_to(root)
        require(output == Path(f'CMakeFiles/{target}.dir') / (str(relative) + '.o'),
                f'source and compile object differ: {source}')
        require(shlex.split(row['command']) ==
                [compiler, *targets[target], '-o', str(output), '-c', str(source)],
                f'compile command differs from its actual Make flags: {source}')
        objects[target][output] = source
    require(root / ENCODER in objects[RUNTIME].values() and
            build / 'vms_bundle_data.cpp' in objects[RUNTIME].values() and
            set(objects[BINARY].values()) == {root / 'src/main.cpp', root / 'src/application/media_server_application.cpp'},
            'required product source missing from compile graph')
    return objects


def configured_snapshot(root, build, inputs):
    cache = build / 'CMakeCache.txt'
    settings = cache_settings(physical(cache, build, exact=True))
    required = {
        **{key: 'ON' for key in ('MEDIA_SERVER_REQUIRE_FULL_PROFILE', 'MEDIA_SERVER_USE_SIGLIP2',
                                'MEDIA_SERVER_USE_GSTREAMER', 'MEDIA_SERVER_USE_ONNXRUNTIME', 'CMAKE_EXPORT_COMPILE_COMMANDS')},
        'MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE': 'OFF',
        'CMAKE_OSX_ARCHITECTURES': 'arm64',
        'CMAKE_OSX_DEPLOYMENT_TARGET': inputs['environment']['MACOSX_DEPLOYMENT_TARGET'],
        'CMAKE_GENERATOR': 'Unix Makefiles',
    }
    for key, value in required.items():
        accepted = {'ON': ('ON', '1', 'TRUE'), 'OFF': ('OFF', '0', 'FALSE')}.get(value, (value,))
        require(settings.get(key) in accepted, f'expected {key}={value}; observed {settings.get(key, "missing")}')
    prefix = Path(inputs['prefix'])
    sentencepiece = Path(inputs['sentencepiece'])
    directories = {
        'CMAKE_OSX_SYSROOT': Path(inputs['environment']['SDKROOT']).resolve(strict=True),
        'CMAKE_HOME_DIRECTORY': root, 'CMAKE_CACHEFILE_DIR': build,
        'MEDIA_SERVER_CONFIGURED_SDK': prefix, 'MEDIA_SERVER_NATIVE_MEMORY_PREFIX': prefix,
        'MEDIA_SERVER_ONNXRUNTIME_ROOT': prefix, 'MEDIA_SERVER_SENTENCEPIECE_ROOT': sentencepiece,
        'ONNXRUNTIME_INCLUDE_DIR': prefix / 'include/onnxruntime', 'NATIVE_MEMORY_INCLUDE_DIR': prefix / 'include',
        'SENTENCEPIECE_INCLUDE_DIR': sentencepiece / 'include',
    }
    for key, expected in directories.items():
        require(cache_path(settings, key, directory=True) == expected, f'configured path differs: {key}')
    libraries = {key: Path(inputs['sdk'][key]['path']) for key in (*PRIVATE_LIBRARIES, 'SENTENCEPIECE_LIBRARY')}
    for key, expected in libraries.items():
        require(cache_path(settings, key) == expected, f'configured library differs: {key}')
    tools = {key: cache_path(settings, key) for key in ('CMAKE_CXX_COMPILER', 'CMAKE_AR', 'CMAKE_RANLIB', 'PKG_CONFIG_EXECUTABLE')}
    flags = {target: build / f'CMakeFiles/{target}.dir/flags.make' for target in (RUNTIME, BINARY)}
    targets = {target: make_flags(physical(file, build, exact=True), settings['CMAKE_CXX_COMPILER'], target)
               for target, file in flags.items()}
    for target, tokens in targets.items():
        architecture_flags(tokens, settings)
        includes = {root / 'include', prefix / 'include', prefix / 'include/onnxruntime',
                    prefix / 'include/gstreamer-1.0'}
        if target == RUNTIME:
            includes.add(sentencepiece / 'include')
        require(includes <= include_paths(tokens, build), f'missing private headers in {target} compile flags')
    objects = compile_graph(root, build, settings, targets)
    recipes = {target: physical(file.with_name('link.txt'), build, exact=True) for target, file in flags.items()}
    archive, index = [shlex.split(row) for row in recipes[RUNTIME].read_text().splitlines() if row]
    require(archive[:3] == [settings['CMAKE_AR'], 'qc', ARCHIVE] and
            index == [settings['CMAKE_RANLIB'], ARCHIVE] and
            [Path(path) for path in archive[3:]] == list(objects[RUNTIME]),
            'runtime archive recipe differs from compile graph')
    link = shlex.split(recipes[BINARY].read_text())
    architecture_flags(link, settings)
    require(link[0] == settings['CMAKE_CXX_COMPILER'] and
            link.count('-o') == 1 and link[link.index('-o') + 1] == BINARY and link.count(ARCHIVE) == 1 and
            [Path(token) for token in link if token.endswith('.o')] == list(objects[BINARY]) and
            not any(token.startswith(('@', '-l')) for token in link),
            'unexpected executable link recipe')
    dependencies = [physical(Path(token)) for token in link if Path(token).is_absolute() and
                    token.endswith(('.a', '.dylib', '.tbd'))]
    require(set(libraries.values()) <= set(dependencies), 'missing approved private library in executable link')
    require(all(any(dep.name.startswith(name + '.') for dep in dependencies) for name in
                ('libpangocairo-1.0', 'libcairo', 'libsqlite3', 'libsodium', 'libssl', 'libcrypto', 'libglib-2.0', 'libz')),
            'missing a Full Profile support library in executable link')
    for dep in dependencies:
        if dep.name.startswith(('libgst', 'libonnxruntime.', 'libms_native_memory.', 'libavutil.', 'libsentencepiece.')):
            require(dep in libraries.values(), f'foreign media SDK library in executable link: {dep}')
    require('-Wl,-rpath,' + str(prefix / 'lib') in link, 'missing private SDK runpath in executable link')
    files = [cache, build / 'compile_commands.json', build / 'Makefile',
             *flags.values(), *recipes.values(), *(file.with_name('build.make') for file in flags.values())]
    snapshot = {
        'graph': {str(path.relative_to(build)): measure(physical(path, build, exact=True)) for path in files},
        'linkInputs': [measure(path) for path in dependencies],
        'tools': {key: measure(path) for key, path in tools.items()},
        'privateLibraries': {key: str(libraries[key]) for key in PRIVATE_LIBRARIES},
    }
    return snapshot, objects


def product_paths(root, build, objects):
    encoder = next(path for path, source in objects[RUNTIME].items() if source == root / ENCODER)
    return [physical(build / path, build, exact=True)
            for path in (BINARY, ARCHIVE, STAMP, 'vms_bundle_data.cpp', encoder)]


def built_snapshot(root, build, inputs, configured, objects, configured_at):
    paths = product_paths(root, build, objects)
    binary, archive, stamp, _, encoder = paths
    require(os.access(binary, os.X_OK), 'product is not executable')
    require(all(path.stat().st_mtime_ns >= configured_at for path in (binary, archive, stamp)),
            'build output predates configured profile')
    arm64(binary)
    arm64(archive)
    names = [path.name for path in objects[RUNTIME]]
    contents = command('/usr/bin/ar', '-t', archive).splitlines()
    require([name for name in contents if name not in ('__.SYMDEF', '__.SYMDEF SORTED')] == names,
            'runtime archive members differ from configured graph')
    require(names.count(encoder.name) == 1 and hashlib.sha256(
        command('/usr/bin/ar', '-p', archive, encoder.name, binary=True)).hexdigest() == sha256(encoder),
        'runtime archive encoder differs from its compiled object')
    encoder_symbols = command('/usr/bin/nm', '-m', encoder)
    require(all(any('(undefined)' in line and symbol in line for line in encoder_symbols.splitlines())
                for symbol in (SPM_LOAD, '_OrtGetApiBase', '_g_utf8_strdown')),
            'runtime archive encoder lacks active SentencePiece/ORT/GLib code')
    binary_symbols = command('/usr/bin/nm', '-m', binary)
    require(any(SPM_LOAD in line and '(__TEXT,__text)' in line for line in binary_symbols.splitlines()),
            'executable lacks statically linked SentencePiece code')
    loads = [line.strip().split(' (compatibility version ', 1)[0]
             for line in command('/usr/bin/otool', '-L', binary).splitlines()[1:]]
    prefix = Path(inputs['prefix'])
    commands = command('/usr/bin/otool', '-l', binary)
    rpaths = re.findall(r'cmd LC_RPATH\s+cmdsize \d+\s+path (.*?) \(offset \d+\)', commands)
    require(rpaths == [str(prefix / 'lib')], 'executable has an unexpected native SDK runpath')
    native_names = ('libgst', 'libonnxruntime.', 'libms_native_memory.', 'libavutil.')
    private = {physical(Path(value.replace('@rpath/', str(prefix / 'lib') + '/', 1)), prefix)
               for value in loads if Path(value).name.startswith(native_names)}
    require(private == {Path(value) for value in configured['privateLibraries'].values()},
            'executable loader imports differ from configured private SDK')
    command('cmake', f'-DBINARY={binary}', f'-DSDK_PREFIX={prefix}', '-DMODE=check', '-P',
            root / 'packaging/native-memory/binary-binding.cmake')
    return {path.name: measure(path) for path in paths}


def receipt_path(build, stage):
    return build / RECEIPTS[stage]


def read_receipt(build, stage):
    path = physical(receipt_path(build, stage), build, exact=True)
    return json.loads(path.read_text())


def write_receipt(build, stage, record):
    path = receipt_path(build, stage)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as output:
        json.dump(record, output, indent=2, sort_keys=True)
        output.write('\n')


def check(stage, root, build, prefix):
    if stage == 'inputs':
        require(not any(build.iterdir()), 'input preflight requires a fresh build directory')
        write_receipt(build, stage, input_snapshot(root, build, prefix))
        return
    inputs = read_receipt(build, 'inputs')
    require(inputs == input_snapshot(root, build, prefix, inputs), 'source or approved build input differs')
    graph, objects = configured_snapshot(root, build, inputs)
    configured = {'schema': SCHEMA, 'inputsSha256': sha256(receipt_path(build, 'inputs')), **graph}
    if stage == 'configured':
        require(not any(os.path.lexists(build / name) for name in (BINARY, ARCHIVE, STAMP)),
                'product outputs already exist before configured check')
        write_receipt(build, stage, configured)
        return
    require(configured == read_receipt(build, 'configured'), 'configured build graph or input differs')
    if stage == 'built':
        products = built_snapshot(root, build, inputs, configured, objects, receipt_path(build, 'configured').stat().st_mtime_ns)
    else:
        paths = product_paths(root, build, objects)
        require(os.access(paths[0], os.X_OK), 'product is not executable')
        products = {path.name: measure(path) for path in paths}
    record = {'schema': SCHEMA, 'configuredSha256': sha256(receipt_path(build, 'configured')), 'products': products}
    if stage == 'built':
        write_receipt(build, stage, record)
    else:
        require(record == read_receipt(build, 'built'), 'verified product outputs or configured receipt differ')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', choices=(*RECEIPTS, 'consume'))
    for key in ('root', 'build', 'prefix'):
        parser.add_argument('--' + key, type=Path, required=True)
    args = parser.parse_args()
    try:
        require(sys.platform == 'darwin', 'official macOS Full Profile requires Darwin')
        require(all(path.is_absolute() and not path.is_symlink() for path in (args.root, args.build, args.prefix)),
                'source, build and SDK must be absolute physical directories')
        root, build, prefix = (physical(path, directory=True) for path in (args.root, args.build, args.prefix))
        require(len({root, build, prefix}) == 3 and prefix != Path('/'), 'invalid build or SDK directory')
        check(args.stage, root, build, prefix)
    except (OSError, ValueError, KeyError, IndexError, TypeError, subprocess.TimeoutExpired) as error:
        print(f'Official macOS Full Profile {args.stage} failed: {error}', file=sys.stderr)
        return 1
    print(f'Official macOS Full Profile {args.stage} verified')
    return 0


if __name__ == '__main__':
    sys.exit(main())
