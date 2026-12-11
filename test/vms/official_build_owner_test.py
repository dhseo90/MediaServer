#!/usr/bin/env python3
"""파일 용도: 실제 감독 lock과 제품 런처에서 CMake·제품 대신 명령 기록기를 실행한다."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
INTERNAL = Path('scripts/internal')
OWNER = Path('test/vms/official_build_owner.py')


def put(path, text, executable=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    if executable:
        path.chmod(0o700)


def dump(path, value):
    put(path, json.dumps(value))


class LauncherTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.internal = self.root / INTERNAL
        self.build = self.root / 'build-gst-onnx'
        self.sdk = self.root / 'sdk'
        self.bin = self.root / 'commands'
        self.trace = self.root / 'observations'
        self.area = self.root / '.media_server.test'
        self.run = '1' * 32
        self.directory = self.area / 'delegated' / self.run
        self.directory.mkdir(parents=True)
        for name in ['server.sh', 'VERSION', 'include/stdafx.h', OWNER,
                     *(INTERNAL / n for n in ['run_server_foreground.sh', 'start_server.sh', 'restart_server.sh',
                       'env_common.sh', 'build_server.sh', 'official_run.py', 'official_sdk_child.keys',
                       'official_test_environment.sh', 'official_sdk_child.mjs', 'verify_predev_stability.sh'])]:
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / name, target)
        self.env = {'HOME': str(self.root), 'PATH': str(self.bin) + ':' + os.environ['PATH'],
                    'TRACE': str(self.trace), 'FIX': str(self.root), 'MEDIA_SERVER_SKIP_ENV_CHECK': '1',
                    'SDKROOT': str(self.sdk), 'MACOSX_DEPLOYMENT_TARGET': '14.0',
                    'MEDIA_SERVER_NATIVE_MEMORY_PREFIX': str(self.sdk), 'MEDIA_SERVER_ONNXRUNTIME_ROOT': str(self.sdk),
                    'MEDIA_SERVER_HTTP_LISTEN_PORT': '41234', 'MEDIA_SERVER_LISTEN_PORT': '41235',
                    'MEDIA_SERVER_PORT_CANDIDATES': '41235', 'MEDIA_SERVER_LISTEN_ADDRESS': '127.0.0.1',
                    'MEDIA_SERVER_START_STABILITY_WAIT_S': '0', 'MEDIA_SERVER_AUTO_DIAGNOSE': '0'}
        self.trace.touch()
        for name in ['include/onnxruntime_cxx_api.h', 'lib/mediaserver-girepository/Gst-1.0.typelib',
                     'lib/scanner/gst-plugin-scanner', 'bin/gst-inspect-1.0', 'bin/gst-launch-1.0']:
            put(self.sdk / name, '#!/bin/sh\nexit 0\n', True)
        (self.sdk / 'lib/plugins').mkdir()
        for name in ['models/yolo11n.onnx', 'models/coco.names']:
            put(self.root / name, 'fixture')
        put(self.root / 'packaging/native-memory/pkgconfig_path.py', """
import sys, os
from pathlib import Path
sdk=Path(os.environ['MEDIA_SERVER_NATIVE_MEMORY_PREFIX'])
print(sdk / {'pcfiledir':'lib','pluginsdir':'lib/plugins','pluginscannerdir':'lib/scanner'}.get(sys.argv[-2], 'lib'))
""")
        put(self.internal / 'gst_plugin_cache.py', "import sys\nfrom pathlib import Path\n(Path(sys.argv[1])/'plugins/sdk').mkdir(parents=True,exist_ok=True)\nprint(sys.argv[1])\n")
        for name, body in {'pkg-config':'exit 0', 'launchctl':'exit 1', 'curl':'exit 0',
                           'lsof':'[[ -f "$FIX/started" ]] && echo fixture-listener',
                           'cmake':'echo "cmake $*" >> "$TRACE"; if [[ "$1" == --build ]]; then cp "$FIX/spy" "$2/media_server"; fi',
                           'uname':'if [[ "$1" == -s ]]; then echo Darwin; else echo arm64; fi'}.items():
            put(self.bin / name, '#!/bin/bash\n' + body + '\n', True)
        put(self.root / 'spy', '#!/bin/sh\necho "launch $0" >> "$TRACE"\ntouch "$FIX/started"\nsleep 0.65\n', True)
        for name, body in [('diagnose_media_server','echo diagnose >> "$TRACE"'),
                           ('stop_server','echo stop >> "$TRACE"; rm -f "$FIX/started" "$MEDIA_SERVER_STATE_DIR/.media_server.pid"')]:
            put(self.internal / (name+'.sh'), '#!/bin/sh\n'+body+'\n', True)
        # 컴파일러와 프로필 판독기는 명령 기록기로 대체한다. 실제 판독기는 별도 그래프 검사에서 검증한다.
        put(self.root / 'test/vms/official_build_profile.py', """
import json, os, sys
from pathlib import Path
stage=sys.argv[1]; root=Path(os.environ['FIX']); b=root/'build-gst-onnx'
def record(p):
 s=p.stat();return dict(path=str(p),**{k:getattr(s,'st_'+k) for k in ('dev','ino','size','ctime_ns','mtime_ns')})
def save(s,v):
 (b/('official-build-'+s+'.json')).write_text(json.dumps(v))
if stage=='inputs':
 save('inputs',dict(sourceRoot=str(root),buildDirectory=str(b),buildIdentity=[b.stat().st_dev,b.stat().st_ino],
      prefix=os.environ['MEDIA_SERVER_NATIVE_MEMORY_PREFIX'],models={},fixtures={},sdk={}))
elif stage=='configured':
 f=b/'Makefile'; f.write_text('fixture');save(stage,dict(graph={'Makefile':record(f)},tools={},linkInputs=[]))
elif stage=='built':
 save('profile',dict(products={'media_server':record(b/'media_server')}))
elif stage!='consume':
 sys.exit(2)
""")
        put(self.root / 'scripts/.media_server.env', 'echo local-env >> "$TRACE"\nMEDIA_SERVER_SKIP_BUILD=0\n')
        self.lock = (self.area / 'official.lock').open('w')
        self.addCleanup(self.lock.close)
        fcntl.flock(self.lock, fcntl.LOCK_EX)
        self.bind()

    def bind(self, suite='stabilization'):
        self.directory.mkdir(parents=True, exist_ok=True)
        identity = {'suite':suite, 'id':self.run}
        dump(self.area / 'official-active.json', dict(identity, directory=str(self.directory), owner=os.getpid()))
        dump(self.directory / 'identity.json', dict(identity, output=str(self.directory / 'result')))
        keys = (self.internal / 'official_sdk_child.keys').read_text().splitlines() + ['MEDIA_SERVER_ONNXRUNTIME_ROOT']
        digest = hashlib.sha256(json.dumps([[k,self.env.get(k,'')] for k in keys], separators=(',',':')).encode()).hexdigest()
        dump(self.directory / 'sdk.json', {'digest':digest})

    def call(self, command, *, ok=True, env=None):
        proc = subprocess.run(command, cwd=self.root, env=dict(self.env, **(env or {})), capture_output=True,
                              text=True, timeout=15)
        self.assertEqual(proc.returncode == 0, ok, f'{command} exit {proc.returncode}: {proc.stdout[-600:]} {proc.stderr[-600:]}')
        return proc

    def produce(self, suite='stabilization', nested=False):
        runner = self.internal / ('verify_v390_server_longrun.mjs' if suite.startswith('server-') else 'verify_v390_test_acceptance_bundle.mjs')
        # 실제 JS 실행기의 빌드 명령 선택식을 실행하고 선택한 명령과 인자를 그대로 호출한다.
        src = (ROOT / INTERNAL / runner.name).read_text()
        start = src.index('    const build = ',src.index('async function runRealPhase(') if suite.startswith('server-')
                          else src.index('if (stageId === "build")'))
        end = src.index(';',start) + 1
        put(runner, """import {spawnSync} from 'node:child_process';
import path from 'node:path';
const rootDir=process.cwd(), invocation={}, officialMacBuild=true, command=(name,args)=>[name,...args];
""" + src[start:end] + """
const result=spawnSync(build[0],build.slice(1),{stdio:'inherit'});process.exit(result.status??1);
""")
        args = ['node',str(runner)]
        if nested:
            args = ['/bin/bash','-c','"$@"; rc=$?; exit "$rc"','user-launcher',*args]
        return self.call(args)

    def test_official_start_restart_and_foreground(self):
        self.produce()
        before = self.trace.read_text()
        self.assertEqual(before.count('cmake -S'),1)
        self.assertEqual(before.count('cmake --build'),1)
        for env in [{}, {'MEDIA_SERVER_SKIP_BUILD':'0'}, {'MEDIA_SERVER_SKIP_BUILD':'unexpected',
                     'MEDIA_SERVER_SKIP_LOCAL_ENV':'0'}]:
            self.call(['./server.sh','foreground'], env=env)
        (self.root / 'started').unlink()
        self.call(['./server.sh','start'])
        self.call(['./server.sh','restart'])
        self.produce()  # 같은 실행의 재호출은 봉인된 제품을 소비한다.
        trace=self.trace.read_text()
        self.assertEqual(trace.count('launch '+str(self.build/'media_server')),5)
        self.assertEqual(trace.count('cmake --build'),1)
        self.assertEqual(trace.count('cmake -S'),1)
        self.assertNotIn('local-env',trace)
        self.assertIn('stop',trace)

    def test_refused_before_write_or_stop(self):
        self.call([sys.executable,'-IB',str(OWNER),'produce'],ok=False)
        self.assertFalse((self.directory/'official-product-builder.json').exists())
        self.call(['./server.sh','build','--official-full-profile'],ok=False)
        self.produce()
        before=self.trace.read_text()
        receipt=self.directory/'official-product-seal.json'
        saved=receipt.read_bytes()
        dump(receipt,{'invocation':'foreign','receipts':{}})
        self.call(['./server.sh','foreground'],ok=False)
        receipt.write_bytes(saved)
        with (self.area/'official.lock').open('r') as handle:
            fcntl.flock(self.lock,fcntl.LOCK_UN)
            self.call(['./server.sh','start'],ok=False)
            fcntl.flock(self.lock,fcntl.LOCK_EX)
        for env in [{'MEDIA_SERVER_BUILD_DIR':'stale'},{'MEDIA_SERVER_BIN_PATH':'other'},{'SDKROOT':'/other'},
                    {'MEDIA_SERVER_OFFICIAL_RUN':'2'*32},{'MEDIA_SERVER_OFFICIAL_DIRECTORY':'/other'},
                    {'MEDIA_SERVER_NATIVE_MEMORY_PREFIX':''}]:
            self.call(['./server.sh','restart'],env=env,ok=False)
        for action in ['configure_build','compile_product']:
            self.call(['/bin/bash','-c',f'source scripts/internal/env_common.sh; media_server_{action} "$PWD" "$PWD/build-gst-onnx"'],ok=False)
        self.call(['./server.sh','build'],ok=False)
        self.call([sys.executable,'-IB',str(OWNER),'final'])
        f=self.build/'Makefile'; new=f.with_suffix('.tmp');new.write_bytes(f.read_bytes());new.replace(f)
        self.call(['./server.sh','foreground'],ok=False)
        self.call([sys.executable,'-IB',str(OWNER),'final'],ok=False)
        self.assertEqual(before,self.trace.read_text())

    def test_unsealed_development_and_test_compile(self):
        self.produce()
        src=self.root/'fixture.cpp';put(src,'int main() {return 0;}\n')
        self.call(['c++','-c',str(src),'-o',str(self.root/'fixture.o')],env={'SDKROOT':''})
        self.assertTrue((self.root/'fixture.o').stat().st_size>0)
        (self.area/'official-active.json').unlink()
        self.call(['./server.sh','build'])
        trace=self.trace.read_text()
        self.assertIn('local-env',trace)
        self.assertEqual(trace.count('cmake --build'),2)

    def test_predev_build_decision_and_direct_binary(self):
        self.produce()
        # 실제 인자 판독과 소유권 분기를 통과한 뒤 첫 Fixture 분기에서 결과를 읽는다.
        # 장시간 검사나 미디어 기동 전에 종료한다.
        source=(self.internal/'verify_predev_stability.sh').read_text()
        setup=source[source.index('parse_args() {'):source.index('\n}',source.index('parse_args() {'))+2]
        main=source[source.index('main() {\n  parse_args'):source.index('    run_failure_contract_fixture\n')]
        script=(f'SCRIPT_DIR="{self.internal}"; ROOT_DIR="{self.root}"; SKIP_BUILD=0; '
                'FIXTURE_FIRST_FAIL=1; FIXTURE_CUMULATIVE_FAIL=0; set -eu\n'+setup+'\n'+main+
                '    [[ "$SKIP_BUILD" = 1 && "$BUILD_DIR" = "$ROOT_DIR/build-gst-onnx" ]]; return $?; fi; }\nmain "$@"')
        self.call(['/bin/bash','-c',script,'predev'])
        self.call(['/bin/bash','-c',script,'predev'],env={'MEDIA_SERVER_VERIFY_PREDEV_BUILD_DIR':'stale'},ok=False)
        js="""import {sdkChildCommand} from './scripts/internal/official_sdk_child.mjs';
import {spawnSync} from 'node:child_process';
const [binary,mode]=process.argv.slice(1),env={...process.env};
if(mode==='missing')delete env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX;
const [exe,args]=sdkChildCommand(binary,[],env,true);
const r=spawnSync(exe,args,{env,stdio:'inherit'});process.exit(r.status??1);"""
        self.env['MEDIA_SERVER_GST_CACHE_DIR']=str(self.root/'gst-cache')
        self.call(['node','--input-type=module','-e',js,str(self.build/'media_server'),'valid'])
        self.call(['node','--input-type=module','-e',js,str(self.root/'spy'),'foreign'],ok=False)
        self.call(['node','--input-type=module','-e',js,str(self.root/'spy'),'missing'],ok=False)

    def test_direct_longrun_and_release_directories(self):
        for suite in ('server-30','server-120','release','ui'):
            self.directory=self.root/'user-runs'/suite
            self.bind(suite)
            self.produce(suite,nested=True)
            self.call([sys.executable,'-IB',str(OWNER),'consume'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
