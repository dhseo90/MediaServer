# 파일 용도: 단기 Smoke의 Source·외부 Build·Helper 계보와 파일 해시를 검사하고 결속 결과를 반환한다.
"""단기 Smoke 전용 외부 Build 결속. 제품 Build나 State45 승인을 수행하지 않는다."""
from pathlib import Path
import hashlib,json,os,subprocess,sys,shutil
from recording_build_freshness import check

def sha(p):
 with Path(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def need(ok,message):
 if not ok:raise ValueError(message)
def bound(e):
 p=Path(e['path']);need(p.is_absolute() and p.resolve()==p and p.is_file(),'smoke-bound-path');need(p.stat().st_size==e['bytes'] and sha(p)==e['sha256'],'smoke-bound-hash');return p
def select(repo,env=os.environ):
 file=env.get('MEDIA_SERVER_SMOKE_BUILD_BINDING');expected=env.get('MEDIA_SERVER_SMOKE_BUILD_SHA256')
 if file is None and expected is None:return None
 need(file and expected,'smoke-binding-required');need(sha(file)==expected,'smoke-binding-hash');b=json.loads(Path(file).read_text());repo=Path(repo).resolve()
 need(b['schema']=='recording-short-external-build-v1' and b['repository']==str(repo),'smoke-repository')
 need(not env.get('MEDIA_SERVER_STATE_INPUT_PROFILE'),'smoke-state-conflict')
 need(subprocess.check_output(['git','-C',str(repo),'rev-parse','HEAD'],text=True).strip()==b['sourceCommit'],'smoke-source-commit')
 source=json.loads(bound(b['executionSource']).read_text())
 names=set(subprocess.check_output(['git','-C',str(repo),'ls-files','-z','--cached','--others','--exclude-standard'],text=True).split('\0'))-{''}
 need(names==set(source),'smoke-source-set')
 for n,h in source.items():need(sha(repo/n)==h,'smoke-source-bytes:'+n)
 original=json.loads(bound(b['buildSnapshot']).read_text())['files']
 allowed=set(b['testOnlyFiles']);need(all(n.startswith('scripts/internal/') and n.endswith(('.py','.mjs','.sh')) for n in allowed),'smoke-test-only-scope')
 need({n for n in set(source)|set(original) if source.get(n)!=original.get(n)}==allowed,'smoke-test-only-diff')
 buildSource=Path(b['buildSource']);build=Path(b['buildDirectory'])
 need(buildSource.resolve()==buildSource and build.resolve()==build,'smoke-build-path')
 for n,h in original.items():need(sha(buildSource/n)==h,'smoke-build-source-bytes:'+n)
 inputs=json.loads(bound(b['buildInputs']).read_text());need(inputs['sourceRoot']==str(buildSource) and inputs['buildRoot']==str(build),'smoke-build-roots')
 for e in inputs['files']:
  p=bound(e)
  if p.is_relative_to(buildSource):need(sha(repo/p.relative_to(buildSource))==e['sha256'],'smoke-product-input')
 for e in json.loads(bound(b['externalAssets']).read_text())['files']:bound(e)
 need(b['product']==str(build/'media_server') and b['runtime']==str(build/'libmedia_server_runtime.a'),'smoke-product-selection')
 fresh=check(buildSource,build,b['sha256']['product'],b['sha256']['runtime'])
 if b.get('helpers'):
  receipt=json.loads(bound(b['helpers']).read_text());need(receipt['runtimeSha256']==b['sha256']['runtime'] and receipt['source']==source,'smoke-helper-lineage')
  need(set(receipt['files'])=={'normalize','process-metrics','review-seed','catalog-instrumented.cpp'},'smoke-helper-set')
  for e in receipt['files'].values():bound(e)
 return b

def artifact(p):return dict(path=str(p),bytes=p.stat().st_size,sha256=sha(p))
if __name__=='__main__':
 repo=Path(__file__).resolve().parents[2];b=select(repo);mode=sys.argv[1:]
 if mode and mode[0]=='--shell':
  need(b is not None,'smoke-binding-required');dest=Path(mode[1]);installed=False
  if b.get('helpers'):
   for n,e in json.loads(bound(b['helpers']).read_text())['files'].items():shutil.copy2(bound(e),dest/n)
   installed=True
  print(str(b['buildSource'])+'\t'+str(b['buildDirectory'])+'\t'+('yes' if installed else 'no'))
 elif mode and mode[0]=='--record-helpers':
  dest=Path(mode[1]);need(b is not None,'smoke-binding-required');receipt=dict(runtimeSha256=b['sha256']['runtime'],source=json.loads(bound(b['executionSource']).read_text()),files={n:artifact(dest/n) for n in ['normalize','process-metrics','review-seed','catalog-instrumented.cpp']});(dest/'smoke-helper-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
 else:print(json.dumps(b))
