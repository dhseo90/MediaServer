#!/usr/bin/env python3
# 파일 용도: 제품과 같은 ABI로 녹화 검증 코드를 현재 아카이브에 연결한다.
"""현재 runtime archive를 연결하는 검증용 소스를 제품과 같은 ABI로 컴파일한다."""
import os
from pathlib import Path
import shlex
import sys

from recording_build_freshness import make_assignment

ARCHIVE = 'libmedia_server_runtime.a'


def compile_command(args):
    archives = [i for i, arg in enumerate(args) if Path(arg).name == ARCHIVE]
    if len(archives) != 1:
        raise ValueError('expected exactly one runtime archive')
    pivot = archives[0]
    archive = Path(args[pivot]).resolve(strict=True)
    build = archive.parent
    targets = build / 'CMakeFiles'
    flags_text = (targets / 'media_server_runtime.dir/flags.make').read_text()
    link = shlex.split((targets / 'media_server.dir/link.txt').read_text())
    if link.count(ARCHIVE) != 1 or not Path(link[0]).is_absolute():
        raise ValueError('unrecognized product linker recipe')
    before = link[1:link.index(ARCHIVE)]
    # 현재 공식 Unix Makefiles의 단일 driver 실행만 지원한다.
    # main object와 결과 이름만 제거하고 앞쪽 rpath, framework, 순서는 유지한다.
    if link.count('-o') != 1 or '-o' not in before or any(x.startswith('@') for x in link):
        raise ValueError('unsupported product object/output layout')
    output = before.index('-o')
    after_output = before[output + 2:]
    # CMake는 출력 파일과 아카이브 사이에 두 번째 런타임 검색 경로를 넣을 수 있다.
    # 두 경로 모두 아카이브에 대한 원래 상대 순서를 유지한다.
    if before[output + 1:output + 2] != ['media_server'] or any(
        not token.startswith('-Wl,-rpath,') or token.count(',') != 2 or not token.split(',', 2)[2]
        for token in after_output
    ):
        raise ValueError('unsupported product object/output layout')
    before = before[:output] + after_output
    product_objects = [x for x in before if x.startswith('CMakeFiles/media_server.dir/') and x.endswith('.o')]
    if not product_objects or any(x.endswith('.o') and x not in product_objects for x in before):
        raise ValueError('unrecognized product object in link recipe')
    if '# compile CXX with ' + link[0] not in flags_text.splitlines():
        raise ValueError('runtime compile driver and product link driver differ')
    defines = shlex.split(make_assignment(flags_text, 'CXX_DEFINES'))
    includes = shlex.split(make_assignment(flags_text, 'CXX_INCLUDES'))
    flags = shlex.split(make_assignment(flags_text, 'CXX_FLAGS'))
    fixtures = args[:pivot]
    required = {x.split('=', 1)[0]: x for x in defines if x.startswith('-D')}
    source_names = {Path(x).name for x in fixtures if x.endswith('.cpp')}
    # OPENSSL=0의 대체 object는 명시된 검사에서만 현재 archive 멤버를 대신한다.
    for arg in fixtures:
        key = arg.split('=', 1)[0]
        if key not in required or required[key] == arg:
            continue
        if (arg == '-DMEDIA_SERVER_USE_OPENSSL=0' and required[key] == '-DMEDIA_SERVER_USE_OPENSSL=1'
                and ('recording_derived_event_worker.cpp' in source_names or
                     ('-DLP18_LOCATION_CRYPTO_OFF=1' in fixtures and
                      {'recording_journal.cpp', 'recording_catalog.cpp'} <= source_names))):
            defines.remove(required[key])
        else:
            raise ValueError('fixture disagrees with product definition: ' + arg)
    sdk = os.environ.get('MEDIA_SERVER_NATIVE_MEMORY_PREFIX')
    if bool(sdk) != ('-DMEDIA_SERVER_NATIVE_MEMORY=1' in defines):
        raise ValueError('archive memory profile and selected SDK environment differ')
    if sdk:
        cache = (build / 'CMakeCache.txt').read_text().splitlines()
        roots = [line.partition('=')[2] for line in cache if line.startswith('MEDIA_SERVER_NATIVE_MEMORY_PREFIX:PATH=')]
        if len(roots) != 1 or Path(roots[0]).resolve(strict=True) != Path(sdk).resolve(strict=True):
            raise ValueError('fixture SDK and configured archive SDK differ')
    # caller의 계측 include와 대체 소스 우선순위는 보존한다.
    # 제품이 쓰는 전이 헤더는 archive에서 재구성하며 pkg-config를 다시 실행하지 않는다.
    def absolute_inputs(tokens):
        result = []
        takes_path = False
        for token in tokens:
            if takes_path:
                result.append(str(build / token))
                takes_path = False
            elif token in ('-I', '-isystem', '-isysroot', '-L', '-F', '-iquote', '-include'):
                result.append(token)
                takes_path = True
            elif token.startswith(('-I', '-L', '-F')) and len(token) > 2:
                result.append(token[:2] + str(build / token[2:]))
            elif not token.startswith('-') and (build / token).is_file():
                result.append(str(build / token))
            else:
                result.append(token)
        if takes_path:
            raise ValueError('incomplete product path option')
        return result
    link_options = [x for x in before if x not in product_objects]
    if sys.platform == 'darwin':
        # Apple ld는 같은 runpath의 두 번째 인자를 무시한다. 첫 위치와 나머지 링크 인자의 순서는 보존한다.
        seen_rpaths = set()
        unique_options = []
        for option in link_options:
            if option.startswith('-Wl,-rpath,') and option.count(',') == 2:
                if option in seen_rpaths:
                    continue
                seen_rpaths.add(option)
            unique_options.append(option)
        link_options = unique_options
    libraries = link[link.index(ARCHIVE) + 1:]
    assertion_flags = ['-UNDEBUG'] if '-DNDEBUG' in flags and '-DNDEBUG' not in fixtures else []
    return [link[0], *defines, *fixtures, *absolute_inputs(includes), *absolute_inputs(flags),
            *absolute_inputs(link_options), *assertion_flags, str(archive),
            *absolute_inputs(libraries), *args[pivot + 1:]]


if __name__ == '__main__':
    command = compile_command(sys.argv[1:])
    print('[fixture compiler]', shlex.join(command), flush=True)
    os.execv(command[0], command)
