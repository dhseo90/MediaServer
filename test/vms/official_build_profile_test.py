#!/usr/bin/env python3
# 파일 용도: 공식 빌드 프로파일의 정상 전이와 불일치 판정을 제품 실행 없이 검사한다.
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import official_build_profile as profile


class FullProfileTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name).resolve()
        self.root, self.build, self.prefix = [self.base / name for name in ('source', 'build', 'sdk/prefix')]
        self.sentencepiece = self.prefix.parent / 'tools/sentencepiece'
        self.apple_sdk = self.base / 'MacOSX.sdk'
        self.apple_sdk.mkdir()
        self.system_flags = ['-isysroot', str(self.apple_sdk), '-mmacosx-version-min=27.0']
        environment = patch.dict(os.environ, {'SDKROOT':str(self.apple_sdk), 'MACOSX_DEPLOYMENT_TARGET':'27.0',
                                              'MEDIA_SERVER_NATIVE_MEMORY_PREFIX':str(self.prefix),
                                              'MEDIA_SERVER_ONNXRUNTIME_ROOT':str(self.prefix)})
        environment.start()
        self.addCleanup(environment.stop)
        self.model = self.root / 'models/v430-siglip2'
        self.build.mkdir()
        self.tools = dict.fromkeys(('CMAKE_AR', 'CMAKE_RANLIB', 'CMAKE_CXX_COMPILER', 'PKG_CONFIG_EXECUTABLE'))
        for index, name in enumerate(self.tools):
            self.tools[name] = self.write(self.base / 'tools' / name, name + str(index))
        self.libraries = [self.write(self.prefix / path, key) for key, path in profile.PRIVATE_LIBRARIES.items()]
        self.spm = self.write(self.sentencepiece / 'lib/libsentencepiece.a', 'static SentencePiece')
        for relative in ('include/onnxruntime/onnxruntime_c_api.h', 'include/onnxruntime/onnxruntime_cxx_api.h',
                         'include/ms_native_memory.h', 'include/ms_native_storage.hpp', 'include/gstreamer-1.0/gst/gst.h'):
            self.write(self.prefix / relative, relative)
        self.write(self.sentencepiece / 'include/sentencepiece_processor.h', 'SentencePiece declarations')
        self.support_libs = [self.write(self.base / 'support' / (name + '.dylib'), name) for name in
                             ('libpangocairo-1.0', 'libcairo', 'libsqlite3', 'libsodium', 'libssl', 'libcrypto', 'libglib-2.0', 'libz')]
        header = []
        for relative, name in profile.MODEL_FILES.items():
            data = relative.encode()
            self.write(self.model / relative, data)
            header.append(f'k{name}Bytes = {len(data)}; k{name}Sha256 = "{hashlib.sha256(data).hexdigest()}";')
        self.write(self.root / 'include/analysis/siglip2_encoder.h', '\n'.join(header))
        for index in profile.QUERY_FIXTURE_IDS:
            self.write(self.model / f'adapter/fixtures/text-{index}.txt', f'text {index}')
            self.write(self.model / f'adapter/results/text-{index}.i64', bytes(512))
            self.write(self.model / f'adapter/results/text-{index}.f32', bytes(3072))
        self.sources = {
            profile.RUNTIME: [self.write(self.root / profile.ENCODER, 'encoder'), self.build / 'vms_bundle_data.cpp'],
            profile.BINARY: [self.write(self.root / source, source) for source in
                             ('src/main.cpp', 'src/application/media_server_application.cpp')],
        }
        self.objects = {}
        self.commands = []
        self.binary = self.build / profile.BINARY
        self.archive = self.build / profile.ARCHIVE
        self.flags = self.build / f'CMakeFiles/{profile.RUNTIME}.dir/flags.make'
        self.cache = self.build / 'CMakeCache.txt'
        self.architectures = 'arm64'
        self.symbols = '\n'.join('(undefined) external ' + name for name in
                                 (profile.SPM_LOAD, '_OrtGetApiBase', '_g_utf8_strdown'))
        self.loads = list(self.libraries)
        self.source = self.start_patch(patch.object(profile, 'source_identity', return_value={'commit': 'a', 'tree': 'b'}))
        self.start_patch(patch.object(profile, 'command', side_effect=self.native_tool))

    def start_patch(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    @staticmethod
    def write(path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(data, bytes):
            path.write_bytes(data)
        else:
            path.write_text(data)
        return path

    def stage(self, stage):
        profile.check(stage, self.root, self.build, self.prefix)

    def native_tool(self, *args, binary=False, **_):
        tool = Path(args[0]).name
        if tool == 'lipo':
            return self.architectures
        if tool == 'ar':
            if args[1] == '-t':
                return '\n'.join(['__.SYMDEF', *(path.name for path in self.objects[profile.RUNTIME])])
            return (self.build / self.objects[profile.RUNTIME][0]).read_bytes()
        if tool == 'nm':
            return f'(__TEXT,__text) external {profile.SPM_LOAD}' if Path(args[-1]) == self.binary else self.symbols
        if tool == 'otool' and args[1] == '-L':
            return f'{self.binary}:\n' + '\n'.join(f'\t{path} (compatibility version 1.0)' for path in self.loads)
        if tool == 'otool':
            return 'cmd LC_RPATH\ncmdsize 32\npath ' + str(self.prefix / 'lib') + ' (offset 12)'
        self.assertEqual(tool, 'cmake')
        return ''

    def configure_files(self):
        settings = {
            **dict.fromkeys(('MEDIA_SERVER_REQUIRE_FULL_PROFILE', 'MEDIA_SERVER_USE_SIGLIP2',
                             'MEDIA_SERVER_USE_GSTREAMER', 'MEDIA_SERVER_USE_ONNXRUNTIME',
                             'CMAKE_EXPORT_COMPILE_COMMANDS'), 'ON'),
            'MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE': 'OFF',
            'CMAKE_OSX_ARCHITECTURES': 'arm64', 'CMAKE_GENERATOR': 'Unix Makefiles',
            'CMAKE_OSX_SYSROOT': self.apple_sdk, 'CMAKE_OSX_DEPLOYMENT_TARGET': '27.0',
            'CMAKE_HOME_DIRECTORY': self.root, 'CMAKE_CACHEFILE_DIR': self.build,
            'MEDIA_SERVER_CONFIGURED_SDK': self.prefix, 'MEDIA_SERVER_NATIVE_MEMORY_PREFIX': self.prefix,
            'MEDIA_SERVER_ONNXRUNTIME_ROOT': self.prefix, 'MEDIA_SERVER_SENTENCEPIECE_ROOT': self.sentencepiece,
            'ONNXRUNTIME_INCLUDE_DIR': self.prefix / 'include/onnxruntime',
            'NATIVE_MEMORY_INCLUDE_DIR': self.prefix / 'include',
            'SENTENCEPIECE_INCLUDE_DIR': self.sentencepiece / 'include',
            **dict(zip(profile.PRIVATE_LIBRARIES, self.libraries)), 'SENTENCEPIECE_LIBRARY': self.spm, **self.tools,
        }
        self.write(self.cache, ''.join(f'{key}:STRING={value}\n' for key, value in settings.items()))
        for target, sources in self.sources.items():
            directory = Path(f'CMakeFiles/{target}.dir')
            defines = dict(profile.COMPILE_DEFINES)
            includes = [self.root / 'include', self.prefix / 'include',
                        self.prefix / 'include/onnxruntime', self.prefix / 'include/gstreamer-1.0']
            if target == profile.RUNTIME:
                includes.append(self.sentencepiece / 'include')
                defines[profile.GENERATION] = '1'
            groups = {
                'CXX_DEFINES': [f'-D{key}={value}' for key, value in defines.items()],
                'CXX_INCLUDES': ['-I' + str(path) for path in includes],
                'CXX_FLAGS': ['-O2', '-arch', 'arm64', *self.system_flags],
            }
            compiler = str(self.tools['CMAKE_CXX_COMPILER'])
            self.write(self.build / directory / 'flags.make', '# compile CXX with ' + compiler + '\n' +
                       '\n'.join(f'{key} = {shlex.join(tokens)}' for key, tokens in groups.items()))
            self.write(self.build / directory / 'build.make', 'generated target rules')
            self.objects[target] = []
            for source in sources:
                relative = source.relative_to(self.build if source.is_relative_to(self.build) else self.root)
                output = directory / (str(relative) + '.o')
                self.objects[target].append(output)
                arguments = [compiler, *sum(groups.values(), []), '-o', str(output), '-c', str(source)]
                self.commands.append({'file': str(source), 'directory': str(self.build), 'output': str(output),
                                      'command': shlex.join(arguments)})
        self.write(self.build / 'compile_commands.json', json.dumps(self.commands))
        self.write(self.build / 'Makefile', 'generated Makefile')
        self.write(self.build / f'CMakeFiles/{profile.RUNTIME}.dir/link.txt', '\n'.join(
            shlex.join(map(str, args)) for args in
            ([self.tools['CMAKE_AR'], 'qc', profile.ARCHIVE, *self.objects[profile.RUNTIME]],
             [self.tools['CMAKE_RANLIB'], profile.ARCHIVE])))
        self.link = self.build / f'CMakeFiles/{profile.BINARY}.dir/link.txt'
        self.write(self.link, shlex.join(map(str, [
            self.tools['CMAKE_CXX_COMPILER'], '-arch', 'arm64', *self.system_flags, '-Wl,-rpath,' + str(self.prefix / 'lib'),
            *self.objects[profile.BINARY], '-o', profile.BINARY, profile.ARCHIVE, *self.libraries,
            self.spm, *self.support_libs])))

    def build_files(self):
        for path, data in ((self.binary, 'arm64 executable'), (self.archive, 'arm64 runtime archive'),
                           (self.build / profile.STAMP, 'SDK stamp'), (self.build / 'vms_bundle_data.cpp', 'generated bundle'),
                           (self.build / self.objects[profile.RUNTIME][0], 'encoder object')):
            self.write(path, data)
        self.binary.chmod(0o700)

    def configure(self):
        self.stage('inputs')
        self.configure_files()
        self.stage('configured')

    def test_qualified_transitions_and_consume_are_read_only(self):
        self.configure()
        self.build_files()
        self.stage('built')
        receipts = {path: path.read_bytes() for path in self.build.glob('official-build-*.json')}
        self.stage('consume')
        self.assertEqual(receipts, {path: path.read_bytes() for path in receipts})
        record = json.loads(receipts[self.build / profile.RECEIPTS['built']])
        self.assertEqual(record['products'][profile.BINARY]['sha256'],
                         hashlib.sha256(b'arm64 executable').hexdigest())
        self.assertEqual(record['products'][profile.ARCHIVE]['sha256'],
                         hashlib.sha256(b'arm64 runtime archive').hexdigest())

    def test_reduced_cache_or_unbound_sdk_rejected(self):
        self.stage('inputs')
        self.configure_files()
        good = self.cache.read_text()
        for key, replacement in (('MEDIA_SERVER_REQUIRE_FULL_PROFILE', 'OFF'),
                                 ('MEDIA_SERVER_USE_SIGLIP2', 'OFF'),
                                 ('MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE', 'ON'),
                                 ('CMAKE_OSX_ARCHITECTURES', 'x86_64'),
                                 ('SENTENCEPIECE_LIBRARY', str(self.support_libs[0]))):
            with self.subTest(key=key), self.assertRaisesRegex(profile.ProfileError, key):
                self.write(self.cache, re.sub(rf'({key}:STRING=).*', rf'\g<1>{replacement}', good))
                self.stage('configured')

    def test_actual_compile_and_link_must_match_configured_sdk(self):
        self.stage('inputs')
        self.configure_files()
        flags = self.flags.read_text()
        self.write(self.flags, flags.replace('MEDIA_SERVER_USE_SQLITE3=1', 'MEDIA_SERVER_USE_SQLITE3=0'))
        with self.assertRaisesRegex(profile.ProfileError, 'MEDIA_SERVER_USE_SQLITE3'):
            self.stage('configured')
        self.write(self.flags, flags)
        link = self.link.read_text()
        self.write(self.link, link.replace(shlex.quote(str(self.spm)), ''))
        with self.assertRaisesRegex(profile.ProfileError, 'missing approved private library'):
            self.stage('configured')
        self.write(self.link, link)
        self.commands[0]['command'] = self.commands[0]['command'].replace('USE_SIGLIP2=1', 'USE_SIGLIP2=0')
        self.write(self.build / 'compile_commands.json', json.dumps(self.commands))
        with self.assertRaisesRegex(profile.ProfileError, 'compile command differs'):
            self.stage('configured')

    def test_invalid_input_model_fixture_or_architecture_rejected(self):
        self.architectures = 'x86_64 arm64'
        with self.assertRaisesRegex(profile.ProfileError, 'arm64 Mach-O'):
            self.stage('inputs')
        self.architectures = 'arm64'
        text = self.model / 'onnx/text_encoder.onnx'
        original = text.read_bytes()
        self.write(text, b'x' * len(original))
        with self.assertRaisesRegex(profile.ProfileError, 'model bytes differ'):
            self.stage('inputs')
        self.write(text, original)
        with self.assertRaisesRegex(profile.ProfileError, 'query fixture size differs'):
            self.write(self.model / 'adapter/results/text-9.f32', b'x')
            self.stage('inputs')

    def test_changed_input_and_source_identity_rejected(self):
        self.stage('inputs')
        self.configure_files()
        self.source.return_value = {'commit': 'other', 'tree': 'b'}
        with self.assertRaisesRegex(profile.ProfileError, 'source or approved build input differs'):
            self.stage('configured')
        self.source.return_value = {'commit': 'a', 'tree': 'b'}
        self.write(self.model / 'adapter/results/text-6.i64', b'x' * 512)
        with self.assertRaisesRegex(profile.ProfileError, 'input bytes or identity changed'):
            self.stage('configured')

    def test_new_apple_sdk_or_deployment_target_cannot_reuse_product(self):
        self.configure()
        self.build_files()
        self.stage('built')
        for key, value in [('SDKROOT', str(self.base)), ('MACOSX_DEPLOYMENT_TARGET', '26.0')]:
            with self.subTest(key=key), patch.dict(os.environ, {key:value}):
                with self.assertRaisesRegex(profile.ProfileError, 'input differs'):
                    self.stage('consume')

    def test_archive_symbols_and_linked_private_libraries_are_required(self):
        self.configure()
        self.build_files()
        original = self.symbols
        self.symbols = ''
        with self.assertRaisesRegex(profile.ProfileError, 'encoder lacks active'):
            self.stage('built')
        self.symbols = original
        self.loads.pop()
        with self.assertRaisesRegex(profile.ProfileError, 'loader imports differ'):
            self.stage('built')

    def test_tampered_build_outputs_and_receipt_are_rejected(self):
        self.configure()
        self.build_files()
        self.stage('built')
        for path in (self.binary, self.archive, self.build / profile.RECEIPTS['built']):
            with self.subTest(path=path.name):
                original = path.read_bytes()
                self.write(path, original.replace(b'arm64', b'Xrm64') if path.suffix != '.json' else b'{}')
                with self.assertRaisesRegex(profile.ProfileError, 'verified product outputs'):
                    self.stage('consume')
                self.write(path, original)
                # 파일의 정체성이 달라졌으므로 원본 이력도 복원하지 않는다.
                self.build_files()
                receipt = self.build / profile.RECEIPTS['built']
                receipt.unlink()
                self.stage('built')


if __name__ == '__main__':
    unittest.main()
