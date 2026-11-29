# 파일 용도: 사설 SDK 경로에 맞춰 GI 메타데이터를 설치한다.
"""사설 SDK를 실제 설치 위치에 결속한 GI 메타데이터를 한 묶음으로 발행한다."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

namespace_tag = '{http://www.gtk.org/introspection/core/1.0}namespace'


def bind_typelibs(prefix, destination):
    root = prefix.resolve(strict=True)
    lib = root / 'lib'
    source = root / 'share/gir-1.0'
    original = lib / 'girepository-1.0'
    if destination.exists() or destination.is_symlink():
        raise ValueError('GI metadata output already exists')
    for directory in (source, original, lib):
        if not directory.resolve(strict=True).is_relative_to(root):
            raise ValueError(f'external SDK directory: {directory}')
    inputs = {p.stem: p for p in source.glob('*.gir')}
    binaries = {p.stem for p in original.glob('*.typelib')}
    if inputs.keys() != binaries or not {'Gst-1.0', 'GstSdp-1.0', 'GstWebRTC-1.0', 'Nice-0.1'} <= binaries:
        raise ValueError('incomplete SDK introspection inputs')
    compiler = shutil.which('gi-compile-repository')
    inspector = shutil.which('gi-inspect-typelib')
    if not compiler or not inspector:
        raise RuntimeError('GLib introspection compiler and inspector are required')

    with tempfile.TemporaryDirectory(dir=destination.parent, prefix='.gi-build-') as scratch:
        output = Path(scratch) / 'namespaces'
        output.mkdir()
        for name, gir in sorted(inputs.items()):
            if not gir.resolve(strict=True).is_relative_to(root) or not (original / (name + '.typelib')).resolve(strict=True).is_relative_to(root):
                raise ValueError(f'external SDK metadata: {name}')
            namespace = ET.parse(gir).getroot().find(namespace_tag)
            if namespace is None or namespace.get('name', '') + '-' + namespace.get('version', '') != name:
                raise ValueError(f'namespace identity mismatch: {name}')
            libraries = []
            for filename in namespace.get('shared-library', '').split(','):
                if not filename or Path(filename).name != filename:
                    raise ValueError(f'unexpected library in {name}: {filename}')
                library = (lib / filename).resolve(strict=True)
                if not library.is_file() or not library.is_relative_to(lib):
                    raise ValueError(f'external SDK library: {library}')
                libraries.extend(['--shared-library', str(library)])
            target = output / (name + '.typelib')
            subprocess.run([compiler, '--includedir', source, *libraries, '--output', target, gir], check=True)
            # Inspector는 GStreamer를 초기화하거나 로드하지 않고 메타데이터를 조회한다.
            expected = ['shlib: ' + path for path in libraries[1::2]]
            result = subprocess.run([inspector, '--print-shlibs', '--typelib-version=' + namespace.get('version'),
                                     namespace.get('name')], env={**os.environ, 'GI_TYPELIB_PATH': str(output) + os.pathsep + str(original),
                                     'LC_ALL': 'C'}, text=True, capture_output=True, check=True)
            if result.stdout.splitlines() != expected:
                raise ValueError(f'compiled library identities differ: {name}: {result.stdout.strip()}')
        output.rename(destination)


if __name__ == '__main__':
    bind_typelibs(Path(sys.argv[1]), Path(sys.argv[2]))
