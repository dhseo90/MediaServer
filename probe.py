# 파일 용도: 실제 제품 링크 명령으로 사설 Linux SDK의 구성과 로더 경로를 검증한다.
import json,os,re,shlex,subprocess
from pathlib import Path
os.chdir('/build')
prefix='/opt/mediaserver-sdk'
os.environ['PKG_CONFIG_PATH']=prefix+'/lib/pkgconfig'
def output(args):return subprocess.check_output(args,text=True)
def run(args):subprocess.run(args,check=True)
roots='gstreamer-1.0 gstreamer-rtsp-server-1.0 gstreamer-pbutils-1.0 gstreamer-app-1.0 gstreamer-webrtc-1.0 gstreamer-sdp-1.0 pangocairo sqlite3 libsodium openssl glib-2.0 libavutil ms-native-memory libonnxruntime'.split()
names=set();todo=list(roots)
while todo:
    pkg=todo.pop()
    if pkg in names:continue
    names.add(pkg)
    pc=output(['pkg-config','--path',pkg]).strip()
    if pkg.startswith(('gstreamer','libav','ms-native','libonnx')):assert pc.startswith(prefix+'/'),(pkg,pc)
    deps=output(['pkg-config','--print-requires','--print-requires-private',pkg]).splitlines()
    print('PC',pkg,pc,deps,flush=True);todo.extend(l.split()[0] for l in deps if l.strip())
assert {'libunwind','libdw'}<=names
src=Path('/tmp/mediaserver-link.cpp')
src.write_text('''#include <gst/gst.h>
#include <gst/rtsp-server/rtsp-server.h>
#include <gst/app/gstappsrc.h>
#include <gst/pbutils/pbutils.h>
#include <gst/webrtc/webrtc.h>
#include <gst/sdp/sdp.h>
#include <pango/pangocairo.h>
#include <sqlite3.h>
#include <sodium.h>
#include <openssl/ssl.h>
#include <sentencepiece_processor.h>
#include <onnxruntime_cxx_api.h>
#include <ms_native_memory.h>
#include <libavutil/avutil.h>
#include <zlib.h>
int main() { return OrtGetApiBase() && zlibVersion() && sqlite3_libversion_number() ? 0 : 1; }
''')
c=next(x for x in json.load(open('compile_commands.json')) if 'media_server_runtime.dir/' in x['command'])
args=shlex.split(c['command']);args[args.index('-o')+1]='/tmp/mediaserver-link.o';args[args.index('-c')+1]=str(src)
run(args)
lines=output(['ninja','-t','commands','media_server']).splitlines()
cmd=next(l for l in reversed(lines) if ' -o media_server ' in l)
args=shlex.split(cmd)
a=args.index('-o'); start=next(i for i,x in enumerate(args) if Path(x).name in ('c++','g++'))
end=args.index('&&',a) if '&&' in args[a:] else len(args)
args=args[start:end];args[args.index('-o')+1]='/tmp/mediaserver-link'
expected=set()
for c in json.load(open('compile_commands.json')):
    words=shlex.split(c['command']);obj=os.path.relpath(Path(c['directory'])/words[words.index('-o')+1],'/build')
    if obj.startswith('CMakeFiles/media_server.dir/'):
        expected.add(obj)
objects=[x for x in args if x.endswith('.o')]
assert expected and set(objects)==expected and len(objects)==len(expected), (expected,objects)
i=args.index(objects[0]);args=[x for x in args if x not in expected]
args[i:i]=['/tmp/mediaserver-link.o','-Wl,--no-as-needed']
args.remove('libmedia_server_runtime.a')
run(args);run(['/tmp/mediaserver-link'])
ld=output(['ldd','/tmp/mediaserver-link']);print(ld,flush=True)
assert 'not found' not in ld and all(prefix+'/lib/'+n in ld for n in ['libonnxruntime','libms_native_memory','libavutil','libgstreamer'])
