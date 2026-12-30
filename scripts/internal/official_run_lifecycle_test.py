#!/usr/bin/env python3
"""파일 용도: 제품 없이 공식 감독기의 획득·종료·증거 귀속을 한 번 관측한다."""
import concurrent.futures
import contextlib
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('official_run', HERE / 'official_run.py')
api = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(api)
PYTHON = [sys.executable, '-IB', '-c']
CHILD = """
import json, os, signal, socket, subprocess, sys, time
from pathlib import Path
mode = sys.argv[1]
output = Path(sys.argv[2] if len(sys.argv)>2 else os.environ['MEDIA_SERVER_OFFICIAL_OUTPUT'])
id = sys.argv[3] if len(sys.argv)>3 else os.environ['MEDIA_SERVER_OFFICIAL_RUN']
if mode == 'abnormal': sys.exit(23)
if mode == 'malformed':
    (output/'summary.json').write_text('{')
    sys.exit(19)
if mode == 'ignored':
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    descendant = subprocess.Popen([sys.executable,'-IB','-c','import time; time.sleep(60)'])
    (output/'descendant').write_text(str(descendant.pid))
if mode in ('timeout','interrupt','ignored'):
    (output/'ready').touch()
    time.sleep(60)
if mode == 'partial':
    (output/'partial').write_text('original')
    (output/'summary.json').write_text(json.dumps({'invocationId':id,'result':'FAIL','firstFailure':{'stage':'acquire-step-2','exitCode':17},'failures':[{'stage':'acquire-step-2'},{'stage':'independent'}],'cleanup':{'status':'FAIL'}}))
    sys.exit(17)
with socket.socket() as listener:
    listener.bind(('127.0.0.1',0))
    listener.listen()
    (output/'port').write_text(str(listener.getsockname()[1]))
(output/'summary.json').write_text(json.dumps({'invocationId':id,'result':'PASS','cleanup':{'status':'PASS'}}))
"""


def require(value, detail):
    if not value:
        raise AssertionError(detail)


def absent(port):
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', port))


def collection_offline(root):
    """실행 없이 감독 종료와 수집 원본의 결속, 일반 게시와의 분리를 검사한다."""
    from unittest.mock import patch
    (root / 'VERSION').write_text('0.0.0\n')
    policy = dict(schema='media-server.ui-exact-collection.v1', exactComplete=True,
                  uiFulltestPass=False, qualification={'uiFulltestPass':False})
    collected = dict(schema='media-server.v390-test-acceptance-bundle.v1', suite='ui',
                     executionMode='actual-ui-only', purpose='collect-ui', result='COLLECTED',
                     dryRun=False, fixtureMode=False, firstFailure=None, actualBrowserExecution=True,
                     uiFulltestPass=False, finalEvidenceEligible=False, releaseVerified=False,
                     automatedAcceptanceStatus='awaiting-independent-review',
                     uiFulltestQualification=dict(uiFulltestPass=False, finalEvidenceEligible=False),
                     uiFinalIntegrity=dict(status='PASS', finalEvidenceEligible=False),
                     uiRetainedArtifactSecretIntegrity={'status':'PASS'},
                     policyV4Evaluation=policy, cleanup={'status':'PASS'})

    def finish(run, summary, **cleanup):
        raw = (json.dumps(dict(summary, invocationId=run.id), indent=2) + '\n').encode()
        (run.output / 'summary.json').write_bytes(raw)
        with patch.object(api, 'OwnedSession') as session:
            session.return_value.exited.return_value = True
            ended = dict(groupAbsent=True, exitCode=0, errors=[], signals=[], residualAtFinish=0)
            session.return_value.finish.return_value = {**ended, **cleanup}
            outcome = api.supervise(run, [], {})
        require(json.loads((run.directory / 'outcome.json').read_bytes()) == outcome, outcome)
        require(outcome['summarySha256'] == hashlib.sha256(raw).hexdigest(), outcome)
        if run.purpose:
            require(outcome['purpose'] == 'collect-ui' and not outcome['publishProducer'], outcome)
        return outcome

    with api.Run(root, 'ui').acquire() as run:
        require(finish(run, collected)['result'] == 'FAIL', 'ordinary launcher accepted collection')
        previous = os.readlink(run.shared / 'latest')
    with api.Run(root, 'ui', purpose='collect-ui').acquire() as run:
        # 오프라인에서는 부모 프로세스 조회만 대체한다. 실제 계보는 --macos I에서 검사한다.
        probe = """
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {syncBuiltinESMExports} from 'node:module';
import {activeInvocation,sdkIdentity} from 'BINDING';
cp.execFileSync = (_, args) => assert.equal(args.at(-3), 'check-owner');
syncBuiltinESMExports();
const [repo,output,directory,id] = process.argv.slice(1);
const env = {MEDIA_SERVER_OFFICIAL_RUN:id, MEDIA_SERVER_OFFICIAL_OUTPUT:output,
  MEDIA_SERVER_OFFICIAL_DIRECTORY:directory, SDKROOT:directory};
fs.writeFileSync(path.join(directory,'SDKSettings.json'), '{}');
fs.writeFileSync(path.join(directory,'sdk.json'), JSON.stringify({digest:sdkIdentity(env)}));
const identity = path.join(directory,'identity.json');
const raw = fs.readFileSync(identity);
assert.equal(activeInvocation(repo,path.join(output,'nested'),env).purpose, 'collect-ui');
fs.writeFileSync(identity, JSON.stringify({...JSON.parse(raw),purpose:undefined}));
assert.throws(()=>activeInvocation(repo,output,env), /foreign official purpose/);
fs.writeFileSync(identity, raw);
"""
        subprocess.run(['node', '--input-type=module', '-e',
                        probe.replace('BINDING', (HERE / 'official_run_binding.mjs').as_uri()),
                        str(root), str(run.output), str(run.directory), run.id], check=True, timeout=8)
        outcome = finish(run, collected)
        require(outcome['result'] == 'COLLECTED' and not run.active.exists(), outcome)
    changes = [
        ({'result':'PASS'}, {}, 'FAIL'),
        ({'failures':[{'stage':'independent'}]}, {}, 'FAIL'),
        ({'purpose':None}, {}, 'FAIL'),
        ({'fixtureMode':True}, {}, 'FAIL'),
        ({'actualBrowserExecution':False}, {}, 'FAIL'),
        ({'finalEvidenceEligible':True}, {}, 'FAIL'),
        ({'policyV4Evaluation':dict(policy, exactComplete=False)}, {}, 'FAIL'),
        ({'uiFulltestQualification':{'uiFulltestPass':True}}, {}, 'FAIL'),
        ({'uiRetainedArtifactSecretIntegrity':{'status':'FAIL'}}, {}, 'FAIL'),
        ({}, {'signals':['SIGTERM']}, 'FAIL'),
        ({}, {'residualAtFinish':1}, 'FAIL'),
        ({'result':'FAIL', 'firstFailure':{'stage':'ui-exact-424'}}, {'exitCode':19}, 'FAIL'),
        ({'cleanup':{'status':'FAIL'}}, {}, 'FAIL'),
    ]
    for fields, cleanup, expected in changes:
        with api.Run(root, 'ui', purpose='collect-ui').acquire() as run:
            require(json.loads(run.active.read_bytes())['purpose'] == 'collect-ui', 'active purpose')
            require(json.loads((run.directory / 'identity.json').read_bytes())['purpose'] == 'collect-ui',
                    'identity purpose')
            outcome = finish(run, {**collected, **fields}, **cleanup)
            require(outcome['result'] == expected, outcome)
            require(os.readlink(run.shared / 'latest') == previous, 'collection moved ordinary alias')
            require(not (run.directory / 'published-summary.json').exists(), 'collection published')
            require(run.active.exists() == outcome['resourceHold'], outcome)
            if fields.get('firstFailure'):
                require(outcome['firstFailure'] == {'stage':'ui-exact-424', 'exitCode':19}, outcome)
    require(run.active.exists(), 'cleanup failure lost hold')


def area_offline(root):
    """실제 제품을 시작하지 않고 종료 원본의 범위·지문과 누락 거부를 확인한다."""
    from types import SimpleNamespace
    base = root / 'area-sample'
    output = base / 'result'
    output.mkdir(parents=True)
    binary = base / 'build-gst-onnx/media_server'
    binary.parent.mkdir()
    binary.write_bytes(b'build')
    digest = hashlib.sha256(binary.read_bytes()).hexdigest()
    (base / 'sdk.json').write_text(json.dumps(dict(digest='a'*64)))
    run = SimpleNamespace(root=base, directory=base, output=output, suite='stabilization', id='b'*32)
    log = output / 'gate.log'
    log.write_bytes(b'control')
    summary = dict(uiBuildBinding=dict(buildSha256=digest), stages=[
        dict(id='feature-gates', checks=[dict(logPath=str(log), command='check')])])
    observed = api.area_evidence(run, summary)
    require(observed['files'] == {'gate.log':hashlib.sha256(b'control').hexdigest()}, observed)
    summary['stages'][0]['checks'][0]['id'] = 'ops-source-registry-api'
    original = output / 'managed-post-originals.json'
    original.write_bytes(b'original')
    sealed = api.area_evidence(run, summary)
    require(sealed['files'][original.name] == hashlib.sha256(b'original').hexdigest(), sealed)
    original.unlink()
    try:
        api.area_evidence(run, summary)
    except FileNotFoundError:
        pass
    else:
        raise AssertionError('missing private POST data accepted')
    summary['stages'][0]['checks'][0]['id'] = 'v390-review4-lab-core-api'
    metadata = output / 'managed-metadata-originals.json'
    metadata.write_bytes(b'receiver')
    sealed = api.area_evidence(run, summary)
    require(sealed['files'][metadata.name] == hashlib.sha256(b'receiver').hexdigest(), sealed)
    metadata.unlink()
    try:
        api.area_evidence(run, summary)
    except FileNotFoundError:
        pass
    else:
        raise AssertionError('missing private metadata accepted')
    binary.write_bytes(b'other')
    try:
        api.area_evidence(run, summary)
    except ValueError:
        pass
    else:
        raise AssertionError('changed build accepted')
    run.suite = 'server-30'
    predev = output / 'predev-summary.json'
    name = 'soak-1-va-events'
    log = output / 'measurements' / (name + '.json')
    log.parent.mkdir()
    log.write_text(json.dumps(dict(schema='media-server.longrun-step-measurements.v1', invocationId=run.id,
                                   fixture=False, step=name, sourceSha256=dict(stdout=digest), observed=dict(count=0))))
    step = dict(name=name, result='pass', measurements=str(log),
                measurementsSha256=hashlib.sha256(log.read_bytes()).hexdigest())
    predev.write_text(json.dumps(dict(steps=[step])))
    summary = dict(durationMinutes=30, ports={}, command='test')
    observed = api.area_evidence(run, summary)
    require(set(observed['files']) == {'measurements/'+name+'.json','predev-summary.json'}, observed)
    # 동일 실행·회차의 각 조작 원본도 개별 파일로 봉인한다.
    screen = log.with_name(name+'-VMS-LIVE.json')
    screen.write_text('[{"id":"VMS-LIVE-VIEWER"}]')
    pin = hashlib.sha256(screen.read_bytes()).hexdigest()
    def observe_screen(owner='VMS-LIVE', iteration=1, expected=pin):
        data=json.loads(log.read_bytes())
        data['observed']={'cycle':{'screens':dict(invocation=run.id,iteration=iteration,
                          features={owner:dict(rawSha256=expected)})}}
        log.write_text(json.dumps(data))
        step['measurementsSha256']=hashlib.sha256(log.read_bytes()).hexdigest()
        predev.write_text(json.dumps(dict(steps=[step])))
        return api.area_evidence(run,summary)['files']
    require(observe_screen()['measurements/'+screen.name]==pin,'unsealed screen original')
    for kwargs, reason in [({'iteration':2},'invalid-step-screen-ownership'),
                           ({'owner':'../VMS-LIVE'},'invalid-step-screen-owner'),
                           ({'expected':'0'*64},'step-screen-original-drift')]:
        try:
            observe_screen(**kwargs)
        except ValueError as error:
            require(str(error)==reason,error)
        else:
            raise AssertionError('foreign screen original accepted')
    observe_screen()
    # 집계와 실제 요청·수신·응답을 서로 다른 단계에서 가져올 수 없다.
    case = output / 'media_server_evtpost-1-2.abc'
    case.mkdir()
    body = dict(eventId='evt_10_1', source=dict(key='file', clientId='owned', pts=7),
                object=dict(trackId=2, classId=3, **{'class':'person'}), rule=dict(id=4), timestampMs=10)
    sent = dict(result=dict(sourceKey='file', context=dict(clientId='owned'), pts=7),
                events=[dict(ruleId=4, object=dict(trackId=2, classId=3, label='person'),
                             action=dict(post=dict(url='http://127.0.0.1/slow')))])
    (case / 'case.txt').write_bytes(b'event-post-queue\n')
    summary = dict(kind='event-post', mode='queue', receivedFile=str(case / 'received.ndjson'),
                   receivedCount=1, receivedPathCounts={'/slow':1})
    (case / 'summary.json').write_text(json.dumps(summary))
    request = 'evtpost-1-2-dispatch-1'
    (case / 'dispatch-1.json').write_text(json.dumps(dict(case='event-post-queue', mode='queue', requestId=request,
                                                        rawFile='dispatch-1.body', startedMs=9, endedMs=11)))
    (case / 'dispatch-1.body').write_text(json.dumps(sent))
    (case / 'received.ndjson').write_text(json.dumps(dict(body=json.dumps(body), path='/slow', receivedMs=11, selectedStatus=204)))
    (case / 'received.ndjson.responses').write_text(json.dumps(dict(eventId='evt_10_1', httpStatus=204)))
    receipt = dict(eventId='evt_10_1', receivedOrdinal=1, eventIndex=1, requestIds=[request], endpoint='/slow', receivedMs=11,
                   pts=7, ruleId='4', httpStatus=204, responseError=None)
    link = dict(requests=[request], errors=[], receipts=[receipt])
    # 운영 shell의 원본 결속 함수를 그대로 사용하되 네트워크나 제품은 시작하지 않는다.
    runner = (HERE / 'verify_event_post_dispatch.sh').read_text()
    binder = runner.split('bind_received_events() {', 1)[1].split("<<'PY'\n", 1)[1].split('\nPY\n', 1)[0]
    def bind():
        subprocess.run([sys.executable, '-IB', '-c', binder, str(case), str(case/'received.ndjson'), 'queue'], check=True)
    bind()
    require(json.loads((case/'delivery-binding.json').read_bytes()) == link, 'event-post producer projection')
    source = dict(case=hashlib.sha256(b'event-post-queue\n').hexdigest(), summary=hashlib.sha256((case / 'summary.json').read_bytes()).hexdigest())
    sealed = {}
    def retain(file):
        sealed[file.name] = hashlib.sha256(file.read_bytes()).hexdigest()
        return sealed[file.name]
    wire = case / 'received.ndjson'
    before = wire.read_bytes()
    wire.write_text(json.dumps({**json.loads(before), 'selectedStatus':500}))
    try:
        api.retain_post_delivery(case, 'event-post-queue', source, retain, output)
    except ValueError as exc:
        require(str(exc) == 'event-post-response-drift', exc)
    else:
        raise AssertionError('different callback status accepted')
    wire.write_bytes(before)
    sealed.clear()

    def sequence(mode, *pairs):
        api.check_post_sequence(mode, [dict(endpoint=k, httpStatus=v) for k, v in pairs])
    failure, success = ('/flaky', 500), ('/flaky', 204)
    sequence('recovery', failure, failure, failure, success, success)
    sequence('queue', ('/slow', 204), ('/slow', None))
    sequence('schema', ('/event', 204), ('/fail', 500))
    for args in [('recovery', success, failure, failure, failure),
                 ('recovery', failure, failure, failure, failure),
                 ('schema', ('/event', 500), ('/fail', 204)),
                 ('queue', ('/slow', None))]:
        try:
            sequence(*args)
        except ValueError as exc:
            require(str(exc) == 'event-post-response-sequence', exc)
        else:
            raise AssertionError('foreign response sequence accepted')
    api.retain_post_delivery(case, 'event-post-queue', source, retain, output)
    require(set(sealed) == {file.name for file in case.iterdir()}, sealed)
    for field, reason in [('eventIndex','event-post-unbound-delivery'),('receivedOrdinal','event-post-admission-order')]:
        (case / 'delivery-binding.json').write_text(json.dumps(dict(link,receipts=[dict(receipt,**{field:2})])))
        try:
            api.retain_post_delivery(case, 'event-post-queue', source, retain, output)
        except ValueError as error:
            require(str(error) == reason, error)
        else:
            raise AssertionError('foreign dispatch position accepted')
    (case / 'delivery-binding.json').write_text(json.dumps(link))
    # PTS·객체는 같고 접수 창만 다른 두 건에서 수신 순서를 다시 매겨도 이식을 거부한다.
    saved = {file:file.read_bytes() for file in case.iterdir()}
    second = dict(body,eventId='evt_20_4',timestampMs=20)
    (case/'dispatch-2.json').write_text(json.dumps(dict(json.loads((case/'dispatch-1.json').read_bytes()),
        startedMs=19,endedMs=20,requestId=request[:-1]+'2',rawFile='dispatch-2.body')))
    (case/'dispatch-2.body').write_text(json.dumps(sent))
    (case/'summary.json').write_text(json.dumps(dict(summary,receivedCount=2,receivedPathCounts={'/slow':2})))
    responses=case/'received.ndjson.responses'
    responses.write_text(responses.read_text()+'\n'+json.dumps(dict(eventId=second['eventId'],httpStatus=204)))
    other=dict(json.loads(before),body=json.dumps(second),receivedMs=21)
    refs={**source,'summary':retain(case/'summary.json')}
    for swapped in [False,True]:
        items=[before.decode(),json.dumps(other)]
        wire.write_text('\n'.join(reversed(items) if swapped else items))
        (case/'delivery-binding.json').unlink()
        bind()
        try:
            api.retain_post_delivery(case,'event-post-queue',refs,retain,output)
        except ValueError as error:
            require(swapped and str(error)=='event-post-admission-order',error)
        else:
            require(not swapped,'reordered callbacks accepted')
    for file in case.iterdir():
        if file in saved:
            file.write_bytes(saved[file])
        else:
            file.unlink()
    foreign = json.loads((case / 'dispatch-1.json').read_bytes())
    foreign['requestId'] = 'evtpost-3-4-dispatch-1'
    original = (case / 'dispatch-1.json').read_bytes()
    (case / 'dispatch-1.json').write_text(json.dumps(foreign))
    (case / 'delivery-binding.json').write_text(json.dumps(link).replace(request, foreign['requestId']))
    try:
        api.retain_post_delivery(case, 'event-post-queue', source, retain, output)
    except ValueError as error:
        require(str(error) == 'event-post-request-drift', error)
    else:
        raise AssertionError('foreign run accepted')
    (case / 'dispatch-1.json').write_bytes(original)
    (case / 'delivery-binding.json').write_text(json.dumps(link))
    for file, value in [
            ('delivery-binding.json', dict(link, requests=['other'])),
            ('delivery-binding.json', dict(link, errors=['unbound'])),
            ('delivery-binding.json', dict(link, receipts=[])),
            ('delivery-binding.json', dict(link, receipts=[dict(receipt, requestIds=['other'])])),
            ('received.ndjson', dict(body=json.dumps(dict(body, eventId='evt_other')), path='/slow', receivedMs=11, selectedStatus=204)),
            ('received.ndjson.responses', dict(eventId='evt_10_1', httpStatus=500)),
            ('dispatch-1.body', dict(sent, events=[]))]:
        target = case / file
        before = target.read_bytes()
        target.write_text(json.dumps(value))
        try:
            api.retain_post_delivery(case, 'event-post-queue', source, retain, output)
        except ValueError:
            continue
        else:
            raise AssertionError('foreign delivery accepted')
        finally:
            target.write_bytes(before)
    # 수신기에서 관측한 진행이 첫 500 응답 안에 있는지 실제 shell 생산자와 감독기가 함께 판독한다.
    window = output / 'media_server_evtpost-1-2.window'
    media = window / 'media'
    media.mkdir(parents=True)
    name = 'soak-1-event-post-recovery'
    (window/'case.txt').write_text(name+'\n')
    for i in range(1,73):
        frame = media / f'{i:03d}.jpg'
        frame.write_bytes(bytes([255,216,i,255,217]))
        os.utime(frame, ns=(i*100000000, i*100000000))
    receiver = runner.split('start_receiver() {',1)[1].split("<<'PY' &\n",1)[1].split('received_path = sys.argv',1)[0]
    scope = {}
    exec(receiver,scope)
    held = scope['held_frames'](media,250)
    require([point['frame'] for point in held] == [3,4], 'earlier frame substituted for held progress')
    events, records, replies = [], [], []
    for i, stamp in enumerate([250,510,540,580], 1):
        key, status = 'evt_10_'+str(i), 500 if i<=3 else 204
        events.append(dict(sent['events'][0],ruleId=i,action=dict(post=dict(url='http://127.0.0.1/flaky'))))
        payload=dict(body,rule=dict(id=i),eventId=key)
        records.append(dict(receivedMs=stamp,selectedStatus=status,path='/flaky',body=json.dumps(payload)))
        replies.append(dict(eventId=key,httpStatus=status))
    replies[0].update(heldFrames=held,sentMs=441)
    (window/'dispatch-1.json').write_text(json.dumps(dict(json.loads(original),case=name,mode='recovery')))
    (window/'dispatch-1.body').write_text(json.dumps(dict(sent,events=events)))
    receipts=window/'received.ndjson'
    receipts.write_text('\n'.join(map(json.dumps,records)))
    ack=window/'received.ndjson.responses'
    ack.write_text('\n'.join(map(json.dumps,replies)))
    subprocess.run([sys.executable,'-IB','-c',binder,str(window),str(receipts),'recovery'],check=True)
    writer=runner.split('write_summary() {',1)[1].split("<<'PY'\n",1)[1].split('\nPY\n',1)[0]
    subprocess.run([sys.executable,'-IB','-c',writer,str(window/'summary.json'),'recovery',
                    'http://127.0.0.1:8000','imports/va_tracking_event_1280x720_30fps_h264.mp4',
                    '1','0','0',str(window/'before'),str(window/'after'),str(receipts),'{}'],check=True,
                   env=dict(os.environ,MEDIA_SERVER_DURATION_POST_PRIMARY_PID='11',MEDIA_SERVER_LISTEN_PORT='8551',
                            MEDIA_SERVER_LONGRUN_INVOCATION='offline',MEDIA_SERVER_VERIFY_EVENT_POST_CASE=name))
    refs = dict(case=retain(window/'case.txt'),summary=retain(window/'summary.json'))
    api.retain_post_delivery(window,name,refs,retain,output)
    for change in [dict(sentMs=390),dict(heldFrames=held[::-1]),dict(heldFrames=[])]:
        ack.write_text('\n'.join(map(json.dumps,[dict(replies[0],**change),*replies[1:]])))
        try:
            api.retain_post_delivery(window,name,refs,retain,output)
        except ValueError as error:
            require(str(error)=='event-post-recovery-held-frames',error)
        else:
            raise AssertionError('missing decoder progress before 500 accepted')
    log.write_bytes(log.read_bytes()+b' ')
    try:
        api.area_evidence(run, summary)
    except ValueError as error:
        require(str(error) == 'invalid-step-measurements', error)
    else:
        raise AssertionError('changed measurements accepted')
    log.unlink()
    log.symlink_to(binary)
    try:
        api.area_evidence(run, summary)
    except ValueError:
        pass
    else:
        raise AssertionError('foreign observation accepted')


def metadata_offline(root, fault, mode=api.METADATA_DIAGNOSTIC):
    """실제 두 임시 원장의 예약·감독·반환과 실패 보존을 외부 프로세스 대역으로 대조한다."""
    from unittest.mock import Mock, patch
    screens = mode in api.SCREEN_SELECTIONS
    journey = mode in api.USER_PATHS
    solo = mode == api.WHEP_DIAGNOSTIC or journey
    group = root/'.media_server.test/v460-vms'
    unit = group/'VMS-ACCEPTANCE'
    private = unit/'metadata'
    build = unit/'isolated/native' if solo else root/'build-gst-onnx'
    for directory in (private,group/'VMS-BUNDLE',build,root/'video',root/'lib/gstreamer-1.0'):
        directory.mkdir(mode=0o700,parents=True)
    if solo:
        build.parent.chmod(0o700)
    binary = build/'media_server'
    browser = Path(sys.executable).resolve()
    def put(path, data):
        path.write_bytes(json.dumps(data).encode())
        return hashlib.sha256(path.read_bytes()).hexdigest()
    side = build/'media_server.native-sdk'
    side.write_text(str(root)+'\n')
    origin = dict(commit='c'*40,tree='d'*40)
    source = dict(commit='a'*40,tree='b'*40)
    if solo and not journey:
        origin = source
    ledger, feature = group/'VMS-BUNDLE/correction-record.json',unit/'feature-run.json'
    execution = api.runpy.run_path(str(HERE/'development_unit.py'))
    totals = dict.fromkeys(execution['EXECUTION_AREAS'],0)
    initial = {str(ledger):put(ledger,dict(processOwnership=[],finalAcceptanceFocused=[],executions=dict(totals,L2=1))),
               str(feature):put(feature,dict(feature='VMS-ACCEPTANCE',finalAcceptanceFocused=[],officialExecutions=0))}
    chrome = dict(path=str(browser),sha256=hashlib.sha256(browser.read_bytes()).hexdigest())
    tools = {name:put(private/name,data) for name,data in [
        ('scope.json',{}),('official-env.json',dict(environment={},browser=chrome)),
        ('official-build-inputs.json',dict(source=origin,buildDirectory=str(build)))]}
    identity = dict(buildSource=origin,binary=put(binary,{}),sdk='e'*64,platform='test',cmakeCacheSha256='f'*64,
                    bindingSha256=hashlib.sha256(side.read_bytes()).hexdigest())
    measured = dict(identity,product=str(binary),prefix=str(root),source=source,ref='refs/heads/test')
    grant = dict(kind='diagnostic',media=[mode],browser=[],conditional={},focused=[1,2],official=[0,0],
                 noRetry=True,initial=initial,candidate=source['commit'],tree=source['tree'],
                 diagnostic=dict(identity,video=put(root/'video/sample_h264.mp4',{}),browser=chrome['sha256'],
                    plugin=put(root/'lib/gstreamer-1.0/libgstwebrtc.dylib',{}),
                    profile=put(build/'official-build-profile.json',{})))
    if screens:
        ids=api.SCREEN_SELECTIONS[mode]
        if journey:
            tools['paths.json']=put(private/'paths.json',dict(areas=[dict(batch=mode,id='SRC-004')]))
            grant.update(userPaths=tools['paths.json'],limits=dict(screenSeconds=900))
        grant.update(media=[],conditional={mode:ids})
        grant['diagnostic'].update(videoOnly=put(root/'video/sample_h264_video_only.mp4',{}),
                                   whep=put(root/'lib/gstreamer-1.0/libgstwebrtchttp.dylib',{}))
    request = private/'approval.json'
    plan = dict(source,order=[mode],tools=tools,priorL2=1,maxL2=2,official=0,
                approvalFile=str(request),approvalSha256=put(request,grant))
    planfile = private/'plan.json'
    digest = put(planfile,plan)
    if fault=='input':
        put(root/('video/sample_h264_video_only.mp4' if solo else 'video/sample_h264.mp4'),42)
    identity_hash=identity['binary']
    monitor = Mock(births={101:1,102:2,103:3},products={101:str(binary)},images={103:(str(browser),b'fixture')},errors=[])
    monitor.host_limit.return_value = False
    monitor.process.return_value = None
    monitor.remaining.return_value = []
    monitor.measurement.return_value = dict(observerErrors=[])
    def session(command, *, env, stdout, **kwargs):
        require(command==['node','scripts/internal/verify_v390_review4_lab_core_api.mjs','--'+mode+'-only']
                and env['MEDIA_SERVER_BIN_PATH']==str(binary) and env['MEDIA_SERVER_API_OBSERVATIONS']=='1'
                and env['MEDIA_SERVER_METADATA_DIAGNOSTIC']==digest, 'metadata child dispatch')
        require(json.loads(feature.read_text())['ownedRun']==json.loads(ledger.read_text())['finalAcceptanceFocused'][-1],
                'launch before both reservations')
        state = Path(env['TMPDIR'])/'media-server-review4-lab-core-test'
        out = private/mode
        http = 'http://127.0.0.1:51001'
        owner = dict(plan=digest,pid=103,userDataDir=str(state/'media-server-chrome-test'),exitCode=0,signal=None)
        report = dict(ok=True,browserOwner=owner,file='sample_h264.mp4',httpBase=http,debugPort=51003)
        names = ['stdout.log','stderr.log','chrome.log','managed-metadata-originals.json']
        files = {name:put(out/name,{}) for name in names}
        files['webrtc-metadata.json'] = put(out/'webrtc-metadata.json',report)
        args = ['verify-webrtc-va-metadata','--http-base',http,'--file',report['file'],'--debug-port','51003',
                '--summary-file',str(state/'webrtc-metadata.json'),'--log-file',str(state/'chrome.log')]
        failed = fault in ('failure','early','early-mixed','partial-mixed','startup','startup-live','startup-foreign')
        child = dict(pid=102,args=args,exitCode=int(failed),signal=None)
        isolation = dict(originalSha256=files[names[-1]],probe=dict(reportSha256=files['webrtc-metadata.json']))
        sample = dict(pid=101,httpBase=http,command=args[0],observed=dict(isolation=isolation))
        result = dict(serverReturned=True,directoryReturned=True,plan=digest,files=files,child=child,sample=sample)
        if fault=='journal':
            put(private/'pending-reservation.json',{})
        if fault=='mixed':
            owner['plan']='0'*64
            files['webrtc-metadata.json']=put(out/'webrtc-metadata.json',report)
            isolation['probe']['reportSha256']=files['webrtc-metadata.json']
        if fault=='missing':
            (out/'stderr.log').unlink()
        conditions = [dict(id=i,kind=k,evidence=[1]) for i in ('MEDIA-018','MEDIA-020') for k in ('normal','error','boundary')]
        ports=[51001,51002] if screens else [51001,51002,51003]
        records=[dict(ownedDirectory=str(state),pid=101),dict(serverExit=dict(pid=101,requested=True,
                    forced=fault=='return',elapsedMs=30,signal=None,exitCode=0)),dict(releasedLoopbackPorts=ports)]
        if screens:
            monitor.products[102]=str(binary)
            identity=dict(invocation='e'*32,pid=102,localIcePort=54010,httpPort=51004,rtspPort=51005,
                          binarySha256=identity_hash)
            cleanup=dict(status='PASS',runtimeEvidence=True,fixtureMode=False,serversStopped=True,
                         portsClean=True,temporaryArtifactsRemoved=True,serverExit=dict(exitCode=0,signalCode=None))
            folder=str(state.parent/'media_server_v390_ui-test')
            if fault in ('foreign-root','startup-foreign'):
                folder=str(state.parent.parent/'media_server_v390_ui-test')
            cleanup.update(removedTemporaryArtifacts=[folder],measurement=dict(
                processes=[dict(pid=102,aliveBefore=True,aliveAfter=False,ownedPorts=[51004,51005])],
                ports=[dict(port=p,bindableAfter=True,listenerPidsAfter=[]) for p in (51004,51005)],
                artifacts=[dict(path=folder,existedBefore=True,contained=True,existsAfter=False,bytesAfter=0)]))
            proof=dict(plan=digest,identity=identity,cleanup=cleanup,primaryPid=101,invocation=identity['invocation'],
                       icePort=54010,iceReturned=True,serverReturned=True,directoryReturned=True,cycles=[1,2])
            partial = fault in ('failure','partial-mixed')
            startup = fault in ('startup','startup-live','startup-foreign')
            if solo:
                proof['cycles']=[1]
            if startup:
                proof['cycles']=[]
                proof.pop('identity')
                proof.update(failure=dict(stage='screen-auth'),startup=dict(runId=identity['invocation'],serverPid=102,
                             httpPort=51004,rtspPort=51005,temporaryRoot=folder))
                cleanup.update(runtimeEvidence=False,removedTemporaryArtifacts=[folder],portsClean=fault!='startup-live')
            elif partial:
                proof.update(cycles=[] if solo else [1],failure=dict(feature=ids[-1]))
            elif not solo:
                proof['nextEntry']=api.DURATION_SCREENS[0]
            for n in ([] if startup or (solo and partial) else [1] if partial or solo else [1,2,3]):
                directory=out/('cycle-'+str(n))
                directory.mkdir(mode=0o700)
                rows={key:dict(rawSha256=put(directory/(key+'.json'),[key,n])) for key in (ids if n<3 else ids[:1])}
                if journey:
                    leaf=put(directory/'SRC-004.json',dict(key='SRC-004'))
                    batch=dict(mode=mode,invocation=identity['invocation'],criteria=grant['userPaths'],
                               records=[dict(id='SRC-004',sha256=leaf)])
                    rows[mode]['rawSha256']=put(directory/(mode+'.json'),batch)
                cycle=dict(identity,iteration=n,features=rows,primaryPid=101)
                if (n==(1 if solo else 2) and fault=='mixed') or fault=='partial-mixed':
                    cycle['invocation']='f'*32
                put(out/('cycle-'+str(n)+'.json'),cycle)
            if fault=='missing':
                proof['cycles']=[] if solo else [1]
            if fault=='entry':
                proof.pop('nextEntry')
            put(out/'screen-return.json',proof)
            if not failed:
                records.append(dict(screenReadback=dict(ids=ids,cycles=[1],invocation=identity['invocation']) if solo else
                    dict(ids=ids,cycles=[1,2],invocation=identity['invocation'],nextEntry=ids[0])))
        else:
            if fault in ('early','early-mixed'):
                ports.pop()
                if fault=='early':
                    monitor.images.clear()
                for name in ('chrome.log','managed-metadata-originals.json','webrtc-metadata.json'):
                    (out/name).unlink()
                    del files[name]
                result=dict(serverReturned=True,directoryReturned=True,plan=digest,files=files,
                            firstError='fixture',phase='selected-tap')
            elif mode=='safe-029':
                monitor.births[104]=4
                sealed=put(out/'managed-post-originals.json',{})
                files['managed-post-originals.json']=sealed
                post=dict(original=dict(sha256=sealed),firstFailure=None,registryAssets=dict(requests=12),
                          cleanup=dict(tap=404,rule=404,receiverClosed=True,portRebound=True,baselineTaps=True))
                if fault=='post':
                    post['original']['sha256']='0'*64
                records.append(dict(managedPost=post))
                result['ws']=dict(pid=104,exitCode=0,signal=None,args=['verify-ws-metadata','--http-base',http,'--file',report['file']])
                isolation['assetWindow']={'first':1}
                records.extend([dict(method='SSE'),dict(method='SSE'),dict(activeTapAssets=dict(requests=12)),
                                dict(assetEndpoints=[5,6,7])])
            records.append(dict(metadataReturn=result))
            if mode!='safe-029':
                records.append(dict(metadataConditions=conditions))
        for row in records:
            stdout.write(json.dumps(row,separators=(',',':')).encode()+b'\n')
        child_process=Mock(pid=100)
        child_process.exited.return_value = fault!='timeout'
        def finish(*args, **kwargs):
            if fault=='owner':
                put(private/(mode+'-owner.json'),{'pid':999})
            return dict(pid=100,groupAbsent=True,errors=[],residualAtFinish=0,signals=[],exitCode=child['exitCode'])
        child_process.finish.side_effect = finish
        return child_process
    execution['published_head']=Mock()
    # 실제 사후 문맥에는 두 원장이 모두 필요하다. 다른 부모, 승인, 파일 및 반환 불일치는 재판독할 수 없다.
    real_output = subprocess.check_output
    def read_plan(command, **kwargs):
        if len(command)==8:
            script = """
import {withFocusedReturn} from './scripts/internal/current_feature_registry.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [root,scope,file,mode,raw]=process.argv.slice(1),pins=JSON.parse(raw);
const plan=JSON.parse(fs.readFileSync(file)),input=JSON.parse(fs.readFileSync(scope));
const check=(p,src={commit:plan.commit,tree:plan.tree})=>
  withFocusedReturn(root,file,plan,mode,src,scope,input,p,()=>true);
assert(check(pins));
const alias=file.replace(/plan[.]json$/,'aux-plan.json');
fs.copyFileSync(file,alias,fs.constants.COPYFILE_EXCL);
assert.throws(()=>withFocusedReturn(root,alias,plan,mode,{commit:plan.commit,tree:plan.tree},scope,input,pins,()=>true),
  /foreign focused path/);
assert.throws(()=>check({...pins,planFile:scope}),/foreign focused path/);
assert(withFocusedReturn(root,alias,plan,mode,{commit:plan.commit,tree:plan.tree},scope,input,
  {...pins,planFile:alias},()=>true));
const spaced=alias.replace('aux-plan','집중 계획');
fs.copyFileSync(file,spaced,fs.constants.COPYFILE_EXCL);
assert(withFocusedReturn(root,spaced,plan,mode,{commit:plan.commit,tree:plan.tree},scope,input,
  {...pins,planFile:spaced},()=>true));
const {createHash}=await import('node:crypto');
const base=root+'/.media_server.test/v460-vms/VMS-BUNDLE/correction-record.json';
const ledger=fs.readFileSync(base);
try{
  const changed=JSON.stringify({...JSON.parse(ledger),processOwnership:[{pid:100}]});
  fs.writeFileSync(base,changed);
  const ledgers=[createHash('sha256').update(changed).digest('hex'),pins.ledgers[1]];
  assert.throws(()=>check({...pins,ledgers}),/foreign focused reservation/);
}finally{fs.writeFileSync(base,ledger)}
for(const key of ['owner','host','pending','approval','plan'])assert.throws(()=>check({...pins,[key]:'0'.repeat(64)}));
for(const key of ['ledgers','before'])assert.throws(()=>check({...pins,[key]:pins[key].slice().reverse()}));
assert.throws(()=>check(pins,{commit:plan.commit,tree:'1'.repeat(40)}));
"""
            real_output(['node','--input-type=module','-e',script,str(root),*command[3:5],*command[6:]],
                        cwd=HERE.parents[1],timeout=30)
        return json.dumps(measured)
    def run(check=False):
        return api.focused_run(root,planfile,digest,mode,check)
    with patch.object(api,'__file__',str(root/'scripts/internal/official_run.py')), \
         patch.object(api.runpy,'run_path',return_value=execution), patch.object(api.socket,'socket'), \
         patch.object(api.subprocess,'check_output',side_effect=read_plan), \
         patch.object(api.subprocess,'call',return_value=0),patch.object(api,'FocusedObservation',return_value=monitor), \
         patch.object(api,'OwnedSession',side_effect=session) as launch,patch.object(api.signal,'signal'), \
         patch.object(api.time,'monotonic',side_effect=[0,901 if screens else 181,902,903,904,905] if fault=='timeout' else [0,1,2,3,4]):
        try:
            run(True)
            require(fault!='input','wrong input accepted')
        except ValueError as error:
            require(fault=='input' and 'diagnostic inputs' in str(error),error)
        require(all(hashlib.sha256(Path(k).read_bytes()).hexdigest()==v for k,v in initial.items())
                and not launch.called,'check consumed reservation')
        if fault=='input':
            return
        try:
            code=run()
            require(fault in ('ok','failure','timeout','early','startup') and code==int(fault!='ok'),'wrong metadata result')
        except ValueError as error:
            require(fault in ('missing','mixed','return','post','entry','early-mixed','partial-mixed','startup-live','startup-foreign','foreign-root') and ('screen diagnostic' if screens else 'metadata') in str(error)
                    or fault in ('journal','owner') and 'focused return owner' in str(error),error)
        base=json.loads(ledger.read_bytes())
        done=json.loads(feature.read_bytes())
        row=base['finalAcceptanceFocused'][-1]
        require(base['executions']['L2']==2 and row['kind']=='diagnostic' and done['officialExecutions']==0,'wrong cost')
        if fault in ('missing','mixed','return','journal','owner','post','entry','early-mixed','partial-mixed','startup-live','startup-foreign','foreign-root'):
            require(row['cleanup']=='unconfirmed' and done['ownedRun']==row and done['resourceHold'],'ownership lost')
        else:
            require(done['finalAcceptanceFocused']==[row] and row['cleanup']=='returned' and not done['ownedRun']
                    and row['result']=={'ok':'success','failure':'child-exit','startup':'child-exit','early':'child-exit','timeout':'time-limit'}[fault],'wrong return')
            if screens and fault in ('failure','startup'):
                require(row['cycles']==([1] if fault=='failure' and not solo else []) and row['nextEntry'] is None,'unmeasured screen')
            if fault=='early':
                require(row['failedPhase']=='selected-tap' and row['ports']==[51001,51002] and 'browser' not in row,'phantom child')
            if fault=='ok':
                require(not row.get('commandResultOnly'),'missing return')
                if solo:
                    require(row['cycles']==[1] and row['nextEntry'] is None,'wrong single WHEP return')
                elif screens:
                    require(row['cycles']==[1,2] and row['nextEntry']==api.DURATION_SCREENS[0],'missing second cycle or entry')
                elif mode=='safe-029':
                    require(row['assetEndpoints']==[5,6,7],'missing asset readback')
                else:
                    require(row['conditions']==6,'unbound metadata result')
        try:
            run()
            raise AssertionError('duplicate reservation')
        except ValueError:
            require(launch.call_count==1,'duplicate launch')


def focused_offline(root):
    from unittest.mock import patch
    unit = root/'.media_server.test'/'v460-vms'/'VMS-ACCEPTANCE'
    scope = unit/'plan'
    scope.mkdir(parents=True)
    # G의 미실행 행과 자식이 생성하지 못한 행을 구분한다.
    diagnostic = dict(cases=[dict(caseId='G-one',status='FAIL',actualBrowserExecution=True),
                             dict(caseId='G-two',status='not-run',actualBrowserExecution=False)],
                      counts={'target':3,'attempted':1,'pass':0,'fail':1,'notRun':2,'unsupported':0},
                      cleanup=[],environments=[])
    diagnostic['actualBrowserExecution']=True
    diagnostic['sourceBinding']=dict(gitCommit='a'*40,buildSha256='b'*64,
        selectionIdsSha256=api.hashlib.sha256(b'G-one\nG-two\nG-three').hexdigest())
    runtime_path = str(scope/'removed')
    runtime = dict(pid=50,httpPort=60400,rtspPort=60401,runtimeRoot=runtime_path,
                   runtimeRootSha256=api.hashlib.sha256(runtime_path.encode()).hexdigest())
    diagnostic['cases'][0]['environmentGeneration']=1
    diagnostic['environments']=[dict(generation=1,status='started',runtimeOwnership=runtime)]
    diagnostic['cleanup']=[dict(generation=1,status='PASS',serversStopped=True,temporaryArtifactsRemoved=True,
                                portsClean=True,runtimeOwnership=runtime)]
    record = scope/'summary.json'
    record.write_text(json.dumps(diagnostic))
    modes = {'conditional':{'response-impact':['G-one','G-two','G-three']}}
    with patch.object(api.socket,'socket'):
        returned = api.focused_return('response-impact',scope,None,1,modes,{},{'commit':'a'*40},'b'*64)
    require(returned['absentCases']==['G-three'] and returned['notExecutedCases']==['G-two'],'diagnostic execution coverage')
    for environments, cleanup in [([],[]),(diagnostic['environments'],[dict(diagnostic['cleanup'][0],generation=2)])]:
        record.write_text(json.dumps(dict(diagnostic,environments=environments,cleanup=cleanup)))
        try:
            api.focused_return('response-impact',scope,None,1,modes,{},{'commit':'a'*40},'b'*64)
        except ValueError:
            pass
        else:
            raise AssertionError('diagnostic environment or cleanup generation is missing')
    diagnostic['counts']['pass']=1
    record.write_text(json.dumps(diagnostic))
    try:
        api.focused_return('response-impact',scope,None,1,modes,{},{'commit':'a'*40},'b'*64)
    except ValueError:
        pass
    else:
        raise AssertionError('diagnostic counts hide an unexecuted case')
    source = dict(commit='a'*40, tree='b'*40)
    plan_digest, approval_digest = 'c'*64, 'd'*64
    plan = dict(source, priorL2=244, maxL2=246, order=['ops-source-registry-api','events'], official=0)
    grant = dict(candidate=source['commit'], tree=source['tree'], focused=[244,246], noRetry=True,
                 media=['ops-source-registry-api'], browser=['events'], conditional={}, official=[31,31])
    feature = dict(officialExecutions=31, ownedRun=None, resourceHold=False, finalAcceptanceFocused=[])
    baseline = dict(executions={'L2':244}, processOwnership=[], finalAcceptanceFocused=[])

    def approve(selected, authority, feature_record, baseline_record, mode):
        return api.focused_scope(selected,authority,feature_record,baseline_record,mode,plan_digest,approval_digest)

    def rejects(selected, authority, feature_record, baseline_record, mode):
        try:
            approve(selected,authority,feature_record,baseline_record,mode)
        except ValueError:
            return
        raise AssertionError('invalid or duplicate focused reservation accepted')

    require(approve(plan,grant,feature,baseline,'ops-source-registry-api') == (source,245),'approved focused reservation')
    try:
        api.focused_scope(plan,grant,feature,baseline,'ops-source-registry-api',plan_digest,approval_digest,
                          dict(approval120=dict(minutes=120)))
    except ValueError as error:
        require('mixed focused' in str(error),error)
    else:
        raise AssertionError('reserved a focused run with a 120-minute approval')
    rejects(plan,grant,feature,dict(baseline,processOwnership=None),'ops-source-registry-api')
    for invalid in (dict(grant,tree='f'*40),dict(grant,focused=[244,244]),dict(grant,official=[31,32]),
                    dict(grant,noRetry=False),dict(grant,browser=['events','events']),
                    dict(grant,limits={'browserSeconds':3600})):
        rejects(plan,invalid,feature,baseline,'ops-source-registry-api')
    returned = dict(source=source,mode='ops-source-registry-api',cleanup='returned',cumulative=245,
                    plan=plan_digest,approval=approval_digest,officialAtReservation=31,exit=1)
    baseline['executions']['L2'] = 245
    baseline['finalAcceptanceFocused'].append(returned)
    feature['finalAcceptanceFocused'].append(returned)
    require(approve(plan,grant,feature,baseline,'events') == (source,246),
            'returned failure preserves its first exit and allows the next approved mode')
    require(approve(plan,grant,dict(feature,officialExecutions=32),baseline,'events') == (source,246),
            'a later official return does not invalidate an approval already started')
    rejects(plan,grant,feature,baseline,'ops-source-registry-api')
    rejects(plan,grant,dict(feature,resourceHold=True),baseline,'events')
    rejects(plan,grant,dict(feature,finalAcceptanceFocused=[]),baseline,'events')
    for changed in (dict(returned,plan='e'*64),dict(returned,approval='e'*64),
                    dict(returned,cleanup='unconfirmed'),dict(returned,cumulative=244)):
        rejects(plan,grant,dict(feature,finalAcceptanceFocused=[changed]),
                dict(baseline,finalAcceptanceFocused=[changed]),'events')

    # 이미 반환된 모드는 재예약할 수 없다. 새 승인은 소비 누계에서 필요한 모드만 고른다.
    dedicated = dict(plan,priorL2=245,maxL2=246,order=['v420-search'])
    search = dict(grant,focused=[245,246],media=[],browser=['v420-search'],official=[32,32],
                  limits={'recordingSeconds':3600},stabilizationInvocation='1'*32)
    feature = dict(feature,officialExecutions=32)
    require(approve(dedicated,search,feature,baseline,'v420-search') == (source,246),
            'returned candidate can receive a later approval for a single dedicated mode')
    for invalid in (dict(search,searchReference={}),dict(search,focused=[244,245]),dict(search,official=[31,31]),
                    dict(search,stabilizationInvocation=None),dict(search,limits={'recordingSeconds':180})):
        rejects(dedicated,invalid,feature,baseline,'v420-search')
    repeated = dict(dedicated,order=['ops-source-registry-api'])
    rejects(repeated,dict(search,media=['ops-source-registry-api'],browser=[]),feature,baseline,'ops-source-registry-api')
    rejects(dedicated,search,dict(feature,ownedRun='pending'),baseline,'v420-search')
    rejects(dedicated,search,feature,dict(baseline,processOwnership=9),'v420-search')
    baseline['executions']['L2'] = 246
    rejects(dedicated,search,feature,baseline,'v420-search')

    # 실제 입력 또는 영수증을 새로 쓰지 않고 snapshot에 전달한 공식 원본 정수를 확인한다.
    first_ns, second_ns = 1797052296574923732, 1797053450434522772
    inputs = scope/'official-build-inputs.json'
    inputs.write_text(json.dumps(dict(buildDirectory='/original',buildIdentity=[1,2],
        sdk={'gstreamer':{'mtime_ns':first_ns,'ctime_ns':second_ns}})))
    native = scope/'native'
    native.mkdir()

    def observed(root, build, prefix, expected):
        require(expected['sdk']['gstreamer'] == {'mtime_ns':first_ns,'ctime_ns':second_ns},
                'official input lost nanosecond precision')
        require(expected['buildDirectory'] == str(native) and expected['buildIdentity'] ==
                [native.stat().st_dev,native.stat().st_ino], 'focused input uses the reserved build identity')
        return expected

    with patch.object(api.runpy,'run_path',return_value={'input_snapshot':observed}):
        api.compare_focused_inputs(root,native,scope,inputs)
    with patch.object(api.runpy,'run_path',return_value={'input_snapshot':lambda *args: {}}):
        try:
            api.compare_focused_inputs(root,native,scope,inputs)
        except ValueError:
            pass
        else:
            raise AssertionError('changed SDK, model or fixture input was accepted')

    # UI가 뒤에 종료된 경우에도 승인한 안정화 출처만 읽으며 seal 변경이나 다른 예약으로 대체할 수 없다.
    invocation = search['stabilizationInvocation']
    original = scope/invocation
    original.mkdir()
    outcome = original/'outcome.json'
    log = original/'summary.json'
    seal = original/'official-product-seal.json'
    binary = str(root/'build-gst-onnx'/'media_server')
    tools = {seal.name:'seal','official-build-profile.json':'profile'}
    proof = dict(path=str(outcome),status='collected',invocation=invocation,sourceVerified=True,
                 cleanup='returned',summarySha256='summary')
    row = dict(area='stabilization',head=source['commit'],tree=source['tree'],ref='refs/heads/v4.6.0',
               status='collected',approval='approved',ended='ended',cleanup='returned',invocation=invocation,evidence=proof)
    later = dict(area='actualUI',invocation='2'*32,status='collected',cleanup='returned')
    measured = dict(source=source,ref=row['ref'],prefix=str(scope),product=binary,binary='product')
    stage = dict(id='build',status='PASS',exitCode=0,details=dict(officialBuildProfileSha256='profile',
                 uiBuildBinding=dict(sourceCommitSha=source['commit'],buildSha256='product',buildPath=binary)))
    originals = {seal:(dict(invocation=invocation,receipts={'official-build-profile.json':['profile',{}]}),'seal'),
                 original/'identity.json':(dict(output=str(original)), 'identity'),
                 log:(dict(stages=[stage]),'summary')}
    policy = dict(execution_evidence=lambda *args:proof,read_record=originals.__getitem__,
                  timestamped_file=lambda filename,*args:filename)
    with patch.object(api.subprocess,'run') as preflight:
        result = api.recording_build(root,policy,dict(acceptanceRuns=[row,later]),measured,tools,{},invocation)
        require(result == dict(productPath=binary,buildInvocation=invocation,sealSha256='seal')
                and preflight.call_count==1,'later official UI changes neither anchor nor sealed original')
        for anchor, ledger, pins in [
                (later['invocation'],[row,later],tools),
                (invocation,[dict(row,head='e'*40),later],tools),
                (invocation,[dict(row,cleanup='unconfirmed'),later],tools),
                (invocation,[row,dict(row)],tools),
                (invocation,[row,later],dict(tools,**{seal.name:'changed'}))]:
            try:
                api.recording_build(root,policy,dict(acceptanceRuns=ledger),measured,pins,{},anchor)
            except ValueError:
                continue
            raise AssertionError('invalid anchor, ownership or original seal was accepted')
        require(preflight.call_count==1,'invalid anchor did not reach profile consumer')

    # 실패에서 멈춘 두 형식의 원본을 분리한다. 실행 영수증이나 성공 관측은 만들지 않는다.
    demand = dict(recording=[dict(id='first',feature='I27',title='filter'),dict(id='second',feature='I28',title='event')],
                  search=['first','second'])
    (scope/'campaign-demand.json').write_text(json.dumps(demand))
    measured = dict(binary='b'*64,runner='c'*64,manifest='d'*64)
    # 준비 실패에서 자원이 생성되지 않은 경우만 미실행으로 반환한다. 재기동 중 ready로 돌아가도 진입 이력은 남는다.
    from types import SimpleNamespace
    empty = scope/'empty'
    empty.mkdir()
    observation = SimpleNamespace(products={},births={})
    cleanup = dict(root=str(scope/'media-server-v410-s06-absent'),rootAbsent=True,uiStage='seed',uiDriverEntered=False,
                   failureCount=0,uiUdpClosed=True,ports=[],
                   process=dict(notStarted=True,pid=None,graceful=True,exitCode=None,signalCode=None))
    log = SimpleNamespace(read_bytes=lambda:b'[cleanup] PASS '+json.dumps(cleanup).encode())
    def preparation():
        return api.recording_return('v420-search',empty,log,1,source,measured,scope,observation,{})
    require(preparation()[2]['resultCounts']=={'pass':0,'fail':0,'notRun':2},'failed seed consumed UI actions')
    cleanup.update(uiDriverEntered=True,uiStage='ready')
    try:
        preparation()
    except FileNotFoundError:
        pass
    else:
        raise AssertionError('missing driver originals accepted as preparation failure')
    for mode in api.RECORDING_COMMANDS:
        output = scope/mode
        output.mkdir()
        search = mode == 'v420-search'
        results = [dict(id='first',status='fail'),dict(id='second',status='notRun')]
        summary = {'results':results,'pass':0,'fail':1,'notRun':1,'browserClosed':True,'failure':'first',
                   'visualReviewRequired':True,'uiFulltestPass':False}
        origin = dict(evidenceMode='qualified-native-automation',manualIntervention=False,actionManifestSha256=measured['manifest'])
        if search:
            summary.update(selectedActions=demand['search'],excludedActions=[],m03Only=False,m03Diagnostic=False,c03Observe=False)
            origin.update(head=source['commit'],productSha256=measured['binary'],runnerSha256=measured['runner'],
                          selectionMode='existing-default',patchSha256=hashlib.sha256(b'').hexdigest())
        else:
            summary.update(mode='--all')
            for item, meta in zip(results,demand['recording']):
                item.update(meta)
            origin.update(sourceCommit=source['commit'],productHash=measured['binary'],runnerHash=measured['runner'])
        files = {'trace.json':[], 'network.json':[], 'seed-oracle.json':{}, 'server-log.txt':'', 'provenance.json':origin,
                 'screenshots.json' if search else 'media.json':[], 'console.json' if search else 'browser-console.json':[]}
        if search:
            files['results.json'] = summary
        artifacts, pins = [], {}
        for name, value in files.items():
            raw = json.dumps(value).encode()
            (output/name).write_bytes(raw)
            pins[mode+'/'+name] = digest = hashlib.sha256(raw).hexdigest()
            artifacts.append(dict(path=name,bytes=len(raw),sha256=digest))
        if search:
            (output/'artifacts.json').write_text(json.dumps(artifacts))
        else:
            (output/'results.json').write_text(json.dumps(dict(summary,artifacts=artifacts)))
        require(api.recording_results(mode,output,1,source,measured,pins)=={'pass':0,'fail':1,'notRun':1},'partial recording')
        for code, build, hashes in [(0,measured,pins),(1,dict(measured,binary='f'*64),pins),
                                    (1,dict(measured,manifest='f'*64),pins),(1,measured,{**pins,mode+'/trace.json':'f'*64})]:
            try:
                api.recording_results(mode,output,code,source,build,hashes)
            except ValueError:
                continue
            raise AssertionError('misreported recording exit, input or artifact accepted')
    require(not api.focused_reservation_pending(unit),'unexpected reservation')
    (scope/'pending-reservation.json').write_text('partial original')
    require(api.focused_reservation_pending(unit),'interrupted reservation was skipped')
    try:
        with api.Run(root, 'ui').acquire():
            raise AssertionError('official execution acquired interrupted focused resources')
    except RuntimeError as error:
        require(str(error) == 'prior-run-cleanup-unconfirmed',error)
    observer = api.FocusedObservation.__new__(api.FocusedObservation)
    observer.births = {100:1,101:2,102:3}
    observer.sent = []
    observer.signals = []
    def process(pid):
        sample = [0]*18
        # 재사용된 PID 102의 새 세대는 이 실행의 소유 대상에서 제외한다.
        sample[8] = {100:1,101:2,102:4}[pid]
        return sample
    observer.process = process
    with patch.object(api.os,'getpgid',return_value=200), patch.object(api.os,'kill') as signal_pid:
        observer.signal_detached(100,api.signal.SIGTERM)
        signal_pid.assert_called_once_with(101,api.signal.SIGTERM)
    require(observer.sent == [[101,'SIGTERM']],'detached owned instance not recorded')

    require(observer.signals[0]['birth']==2 and observer.signals[0]['pgid']==200 and
            observer.signals[0]['target']=='detached' and observer.signals[0]['at'],'signal identity missing')

    # 직접 소유한 비제품 자식에서 관측한 macOS 순서를 재현한다.
    # 회수 전에는 rusage의 세대가 남고 pidpath/getpgid만 ESRCH가 될 수 있다.
    from unittest import TestCase
    from unittest.mock import Mock
    check = TestCase()
    state = {100:2, 101:2}
    flags = {}
    def usage(pid, version, pointer):
        sample = pointer._obj.values
        sample[8] = pid + 10
        sample[6] = 1 << 30
        return 0
    def info(pid, flavor, arg, result, size):
        check.assertEqual((flavor,arg,size), (13,1,64))
        result[:4] = (pid,100 if pid != 100 else 1,100,state[pid])
        result[8] = flags.get(pid,0)
        return size
    def path(pid, name, size):
        if pid == 101:
            state[pid] = 5
            api.ctypes.set_errno(api.errno.ESRCH)
            return 0
        name.value = b'/owned/worker'
        return len(name.value)
    with patch.object(api.sys,'platform','darwin'), patch.object(api.ctypes,'CDLL'):
        observer = api.FocusedObservation(root)
    observer.usage,observer.info,observer.path = usage,info,path
    with patch.object(api.subprocess,'check_output',return_value='100 1 100 S\n101 100 100 R\n') as ps:
        require(not observer.sample(100) and not observer.remaining(100,live_only=True),'zombie still live')
        check.assertEqual(observer.remaining(100),[101])
        with patch.object(api.os,'kill') as send:
            observer.signal_detached(100,signal.SIGTERM)
            send.assert_not_called()
        check.assertEqual((observer.births,observer.peak[0]),({100:110,101:111},2 << 30))
        state[101] = 2
        def unavailable(*args):
            api.ctypes.set_errno(api.errno.ESRCH)
            return 0
        check.assertEqual(observer.departed[101],'zombie')
        flags[101] = 4
        observer.path = lambda pid,*args: unavailable() if pid == 101 else path(pid,*args)
        require(not observer.sample(100) and observer.remaining(100)==[101],'INEXIT mistaken for drained')
        check.assertEqual(observer.exiting[101]['birth'],111)
        check.assertEqual(observer.targets({101},100)['processes'],[dict(pid=101,birth=111,pgid=100,ppid=100)])
        check.assertEqual(observer.scanner_peak,1)
        flags[101] = 0x4000
        with check.assertRaisesRegex(RuntimeError,'proc_pidpath pid=101'):
            observer.sample(100)
        def scanner(pid,name,size):
            name.value=b'/sdk/gst-plugin-scanner'
            return len(name.value)
        # 한 표본에서 일시 소실 후 다시 읽은 경로를 사용하며 같은 세대의 exec도 다시 분류한다.
        calls=[]
        def transient(pid,name,size):
            calls.append(pid)
            return unavailable() if len(calls)==1 else scanner(pid,name,size)
        observer.path = transient
        require(not observer.sample(100) and calls==[100,100,101] and observer.scanner_peak==2,'path resample')
        def high_usage(pid,version,pointer):
            usage(pid,version,pointer)
            pointer._obj.values[7]=4 << 30
            return 0
        observer.usage=high_usage
        require(observer.sample(100) and observer.peak[1]==8 << 30,'footprint limit missing')
        observer.usage=usage
        observer.peak=[0,0]
        state[102]=2
        ps.return_value += '102 100 100 S\n'
        check.assertIsNone(observer.measurement()['firstScannerExcess'])
        require(observer.sample(100) and observer.scanner_peak==3,'scanner limit missing')
        first = observer.measurement()['firstScannerExcess']
        check.assertEqual((first['confirmed'],first['unknown'],first['total']), (3,0,3))
        check.assertEqual({(p['pid'],p['birth']) for p in first['processes']}, {(100,110),(101,111),(102,112)})
        flags[101] = 4
        observer.path = lambda pid,*args: unavailable() if pid == 101 else scanner(pid,*args)
        with patch.object(api.sys,'platform','darwin'), patch.object(api.ctypes,'CDLL'):
            racing = api.FocusedObservation(root)
        racing.usage,racing.info,racing.path = usage,info,observer.path
        check.assertTrue(racing.sample(100))
        mixed = racing.measurement()['firstScannerExcess']
        check.assertEqual((mixed['confirmed'],mixed['unknown'],mixed['total']), (2,1,3))
        unknown, = [p for p in mixed['processes'] if not p['confirmed']]
        check.assertEqual((unknown['pid'],unknown['path'],unknown['exit']['errno']), (101,None,api.errno.ESRCH))
        racing.path = scanner
        check.assertTrue(racing.sample(100))
        check.assertEqual(racing.measurement()['firstScannerExcess']['unknown'],1)
        flags[101] = 0
        observer.path = scanner
        ps.return_value = '100 1 100 S\n101 100 100 R\n'
        state[102]=5
        def product(pid,name,size):
            name.value=b'/build/media_server'
            return len(name.value)
        observer.path=product
        observer.sample(100)
        check.assertEqual(observer.products[100],'/build/media_server')
        observer.path=scanner
        with check.assertRaisesRegex(RuntimeError,'product image changed'):
            observer.sample(100)
        observer.path=product
        def exec_image(pid,version,pointer):
            pointer._obj.uuid[0]=1
            return usage(pid,version,pointer)
        observer.usage=exec_image
        with check.assertRaisesRegex(RuntimeError,'product image changed'):
            observer.sample(100)
        observer.usage=usage
        def reused(pid,name,size):
            def changed_generation(pid,version,pointer):
                usage(pid,version,pointer)
                pointer._obj.values[8]=999
                return 0
            observer.usage=changed_generation
            return product(pid,name,size)
        observer.path=reused
        with check.assertRaisesRegex(RuntimeError,'pid reused during proc_pidpath'):
            observer.sample(100)
        observer.usage=usage
        observer.path = unavailable
        with check.assertRaisesRegex(RuntimeError,'proc_pidpath pid=100 birth=110 rc=0 errno=3') as failed:
            observer.sample(100)
        observer.record_error('sample',100,failed.exception)
        check.assertIn('proc_pidpath',observer.measurement()['observerErrors'][0]['detail'])
        observer.usage = unavailable
        with check.assertRaisesRegex(RuntimeError,'proc_pid_rusage'):
            observer.sample(100)
        observer.info = unavailable
        with patch.object(api.os,'kill',side_effect=ProcessLookupError):
            check.assertIsNone(observer.process(101))
            check.assertEqual(observer.remaining(100),[])
        with patch.object(api.os,'kill',return_value=None), check.assertRaisesRegex(RuntimeError,'proc_pidinfo'):
            observer.process(101)
        ps.return_value = ''
        with check.assertRaisesRegex(RuntimeError,'table unavailable'):
            observer.sample(100)
        ps.side_effect = subprocess.CalledProcessError(1, 'ps')
        with check.assertRaises(subprocess.CalledProcessError):
            observer.sample(100)

    # ps의 자손이 재부모화되면 명백히 소실된 경우에만 계속한다. 소유 등록과 신호는 금지한다.
    table = '100 1 100 S\n101 100 101 S\n102 101 101 S\n'
    for end in ['absent','zombie','live','reused']:
        with patch.object(api.sys,'platform','darwin'), patch.object(api.ctypes,'CDLL'):
            observer = api.FocusedObservation(root)
        calls = []
        def measure(pid):
            if pid==101 or (pid==102 and calls and end in ('absent','zombie')):
                observer.departed[pid] = 'absent' if pid==101 else end
                return None
            sample=[0]*18
            sample[8]=999 if pid==102 and calls and end=='reused' else pid
            if pid==102:
                sample[6] = sample[7] = 8 << 30
                calls.append(pid)
            return sample,[pid,1,100 if pid==100 else 101],b'image'
        observer.measure=measure
        with patch.object(api.subprocess,'check_output',return_value=table), patch.object(observer,'scanner_cost',return_value=0):
            if end=='absent':
                check.assertFalse(observer.sample(100))
                check.assertEqual(observer.peak,[0,0])
            else:
                with check.assertRaisesRegex(RuntimeError,'unconfirmed descendant'):
                    observer.sample(100)
            check.assertEqual(observer.births,{100:100})
            check.assertEqual(observer.sent,[])

    # 최초 지도 이후의 로그 추가·변경은 최초 exit나 지도를 덮어쓸 수 없다.
    owned = api.runpy.run_path(str(HERE/'development_unit.py'))['owned_file']
    folder=root/'partial'
    folder.mkdir()
    (folder/'runner.log').write_bytes(b'first')
    snapshot=root/'initial-map.files'
    host=root/'host.json'
    api.json_write(host,dict(exit=None,reason='observer-error:RuntimeError'))
    args=(folder,[host],root,root,owned,root/'map.json',root/'initial-map.json')
    with check.assertRaisesRegex(ValueError,'evidence changed'):
        with api.focused_map(*args) as initial:
            (folder/'runner.log').write_bytes(b'first and late')
            (folder/'exit.json').write_bytes(b'{}')
    check.assertFalse((root/'map.json').exists())
    final=api.focused_pins(folder,[host],root,root,owned,previous=initial)
    check.assertEqual((snapshot/'partial/runner.log').read_bytes(),b'first')
    check.assertIsNone(json.loads((snapshot/'host.json').read_bytes())['exit'])
    check.assertNotIn('host.json',final)
    with check.assertRaises(FileExistsError):
        api.focused_pins(folder,[host],root,root,owned,capture=snapshot)
    check.assertNotEqual(initial['partial/runner.log'],final['partial/runner.log'])
    check.assertNotIn('partial/exit.json',initial)
    check.assertIn('partial/exit.json',final)
    check.assertEqual(json.loads((root/'initial-map.json').read_bytes()),initial)

    with check.assertRaisesRegex(ValueError,'return unconfirmed'):
        with api.focused_map(*args[:-1],root/'failed.json'):
            raise ValueError('return unconfirmed')
    check.assertIsNone(json.loads((root/'failed.files/host.json').read_bytes())['exit'])
    with api.focused_map(*args[:-1],root/'unused.json') as stable:
        check.assertFalse((root/'map.json').exists())
    check.assertEqual(json.loads((root/'map.json').read_bytes()),stable)
    check.assertFalse((root/'unused.files').exists())

    # 그룹에서 이탈한 PID는 신호 직전에도 같은 생성 시각이어야 한다.
    with patch.object(observer,'process',side_effect=[process(101),process(102)]), \
         patch.object(api.os,'getpgid',return_value=999), patch.object(api.os,'kill') as send:
        observer.births = {101:2}
        observer.signal_detached(100,signal.SIGKILL)
        send.assert_not_called()
    with patch.object(api.subprocess,'Popen') as launch, patch.object(api,'group_members',return_value=[]), \
         patch.object(api.os,'killpg') as group_signal, patch.object(api.os,'getpgid',return_value=100) as pgid:
        child = launch.return_value
        child.pid,child.returncode = 100,None
        monitor = Mock()
        monitor.remaining.return_value = []
        owner = api.OwnedSession(['offline'],observation=monitor)
        owner.exited = Mock(side_effect=[False,False,True,True])
        child.wait.return_value = -9
        result = owner.finish(stop=True,grace=0,force=0)
        check.assertEqual((result['exitCode'],result['signals'],result['errors']),(-9,['SIGTERM','SIGKILL'],[]))
        group_signal.reset_mock()
        pgid.side_effect = ProcessLookupError
        owner = api.OwnedSession(['offline'],observation=monitor)
        owner.exited = Mock(return_value=True)
        child.wait.return_value = 0
        result = owner.finish(stop=True)
        check.assertEqual((result['exitCode'],result['groupAbsent'],result['errors']),(0,True,[]))
        group_signal.assert_not_called()
        # 리더가 먼저 종료해도 잔여 자손의 정리 신호와 최초 잔여 수를 남긴다.
        owner = api.OwnedSession(['offline'],observation=monitor)
        owner.exited = Mock(return_value=True)
        monitor.remaining.side_effect = [[101],[],[],[]]
        result = owner.finish(stop=True)
        check.assertEqual((result['exitCode'],result['residualAtFinish'],result['signals']),(0,1,['SIGTERM']))
        group_signal.assert_called_once_with(100,signal.SIGTERM)
        monitor.targets.assert_called_with({101},100)
        monitor.record_signal.assert_called_with(100,100,signal.SIGTERM,'group')
        monitor.remaining.side_effect = RuntimeError('live child status unknown')
        owner = api.OwnedSession(['offline'],observation=monitor)
        owner.exited = Mock(return_value=True)
        result = owner.finish()
        require(result['errors'] and not result['groupAbsent'] and result['exitCode'] is None,result)


def offline():
    from unittest.mock import patch
    spec = importlib.util.spec_from_file_location('native_isolation', HERE / 'recording_native_isolation.py')
    native = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(native)
    with tempfile.TemporaryDirectory(prefix='media-server-p03-', dir=Path('/tmp').resolve()) as private:
        root = Path(private)
        collection_offline(root)
        area_offline(root)
        focused_offline(root)
        metadata_offline(root/'missing-entry','entry',api.SCREEN_DIAGNOSTIC)
        metadata_offline(root/'foreign-post','post','safe-029')
        for fault in ('early','early-mixed'):
            metadata_offline(root/fault,fault,'safe-029')
        for fault in ('partial-mixed','startup','startup-live','startup-foreign','foreign-root'):
            metadata_offline(root/fault,fault,api.SCREEN_DIAGNOSTIC)
        for fault in ('ok','input','mixed','missing','return','failure','timeout','owner','journal'):
            metadata_offline(root/fault,fault)
            for mode in ('safe-029',api.SCREEN_DIAGNOSTIC,api.WHEP_DIAGNOSTIC,'user-media'):
                metadata_offline(root/(mode+'-'+fault),fault,mode)
        with patch.dict(os.environ, {'PATH':'/bin','GH_TOKEN':'fixture','DYLD_INSERT_LIBRARIES':'fixture',
                                     'MEDIA_SERVER_AUTH_USERS_FILE':'foreign'},clear=True):
            child = native.environment(root)
            require(child['PATH']=='/bin' and 'GH_TOKEN' not in child and 'DYLD_INSERT_LIBRARIES' not in child and
                    Path(child['MEDIA_SERVER_AUTH_USERS_FILE']).parent == root, 'native isolation environment')
        # bind/spawn 오용은 guard가 별도 오류를 내며 아래 예상 거부 코드와 구별한다.
        guard = ('import net from "node:net"; import cp from "node:child_process"; '
                 'import {syncBuiltinESMExports} from "node:module"; '
                 'net.Server.prototype.listen=cp.spawn=()=>{throw Error("UNEXPECTED_DISPATCH")}; syncBuiltinESMExports()')
        import urllib.parse
        script = str(HERE/'verify_v390_server_longrun.mjs')
        args = ['node','--import','data:text/javascript,'+urllib.parse.quote(guard),script,'--duration-minutes','120',
                '--output-dir',str(root/'never-created')]
        for extra,message in [([], 'explicit 120-minute authorization'),(['--user-launcher','test_server_120min'],'missing official invocation'),
                              (['--approved-commit','f'*40],'approved 120-minute commit differs'),
                              (['--approved-commit','f'*40,'--user-launcher','test_server_120min'],'conflicting authority sources')]:
            result = subprocess.run([*args,*extra],cwd=HERE.parents[1],env={'PATH':os.environ['PATH']},
                                    capture_output=True,text=True,timeout=8)
            require(result.returncode and message in result.stderr and 'unexpected runtime dispatch' not in result.stderr.lower()
                    and not (root/'never-created').exists(), result.stderr[-500:])
    print('offline PASS: collection ownership, focused budget and pending reservation, detached PID identity, native allowlist, four pre-allocation refusals')
    return 0


def main():
    if sys.argv[1:] == ['--offline']:
        return offline()
    if sys.platform != 'darwin' or sys.argv[1:] != ['--macos']:
        raise SystemExit('requires authorized Darwin --macos invocation')
    started = time.monotonic()
    # 사례에 사용하는 실제 자식은 60초 이내 스스로 종료한다. 전체 상한 전 정리 시간을 남긴다.
    root = Path(tempfile.mkdtemp(prefix='media-server-p03-',dir=Path('/tmp').resolve())).resolve()
    owner = api.owned_dir(root)
    info = owner.stat()
    results = []
    owners = []
    original = api.OwnedSession
    class RegisteredSession(original):
        def __init__(self,*args,**kwargs):
            super().__init__(*args,**kwargs)
            owners.append(self)
    api.OwnedSession = RegisteredSession
    def run_case(label, check):
        try:
            observed = check()
            results.append({'case':label, 'pass':True, **observed})
        except Exception as exc:
            results.append({'case':label, 'pass':False,'firstError':str(exc)})
        print(json.dumps(results[-1]),flush=True)

    def repo(name):
        target = root / name
        target.mkdir(mode=0o700)
        (target / 'VERSION').write_text('0.0.0\n')
        return target

    def scenario(label, mode, *, exit_code=None, stage=None):
        with api.Run(repo(label), 'ui').acquire() as run:
            def interrupted():
                return mode == 'interrupt' and (run.output / 'ready').exists() and bool(interrupts)
            def trigger():
                limit = time.monotonic()+5
                while not (run.output/'ready').exists() and time.monotonic()<limit:
                    time.sleep(0.02)
                os.kill(os.getpid(),signal.SIGTERM)
            interrupts = []
            if mode == 'interrupt':
                previous = signal.signal(signal.SIGTERM,lambda number,frame:interrupts.append(number))
                thread = threading.Thread(target=trigger)
                thread.start()
            try:
                command = [str(root/'absent-executable')] if mode == 'missing' else [*PYTHON, CHILD, mode]
                if mode == 'ignored':
                    native_root = run.directory / 'native'
                    native_root.mkdir(mode=0o700)
                    command = [sys.executable,'-IB',str(HERE/'recording_native_isolation.py'),str(native_root),'--',
                               *PYTHON,CHILD,mode,str(run.output),run.id]
                record = api.supervise(run, command, {'PATH':os.environ['PATH']}, timeout=1.2 if mode in ('ignored','timeout') else 8,
                                       grace=0.35, interrupt=interrupted)
            finally:
                if mode == 'interrupt':
                    thread.join(6)
                    signal.signal(signal.SIGTERM, previous)
            cleanup = record['cleanup']
            details = {'stage':(record['firstFailure'] or {}).get('stage'), 'exit':cleanup['exitCode'],
                       'groupAbsent':cleanup['groupAbsent'], 'signals':cleanup['signals'],
                       'summaryErrors':record['summaryErrors'],'reportedCleanup':record['reportedCleanup']}
            require(cleanup['groupAbsent'] and not cleanup['errors'], details)
            if cleanup.get('pid'):
                require(not api.group_members(cleanup['pid']), details)
            require(record['result'] == ('PASS' if mode == 'normal' else 'FAIL'), details)
            if stage: require(details['stage'] == stage, details)
            if exit_code is not None: require(cleanup['exitCode']==exit_code,details)
            if mode=='normal':
                absent(int((run.output/'port').read_text()))
                require(not cleanup['signals'] and not run.active.exists(), details)
                details['portReturned'] = True
            if mode=='partial':
                require([f['stage'] for f in record['failures']]==['acquire-step-2','independent'],details)
                require(record['resourceHold'] and run.active.exists() and (run.output/'partial').read_text()=='original',details)
            if mode in ('ignored','timeout','interrupt'): require('SIGTERM' in cleanup['signals'], details)
            if mode=='ignored':
                require('SIGKILL' in cleanup['signals'] and (run.output/'descendant').is_file(),details)
                details['grandchildGroupReturned'] = True
            if mode in ('malformed','abnormal'):
                require('missing-invalid-or-foreign-summary' in record['summaryErrors'],details)
            return details

    def duplicate():
        with api.Run(repo('duplicate'), 'ui').acquire() as run:
            child = api.OwnedSession([*PYTHON,'import time; time.sleep(20)'])
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as workers:
                records = list(workers.map(lambda _:child.finish(stop=True,grace=1),range(2)))
                require(records[0] is records[1] and records[0]['groupAbsent'] and len(records[0]['signals'])==1,records)
                outcome = {'id':run.id, 'result':'FAIL','firstFailure':None,'cleanup':records[0]}
                list(workers.map(lambda _:run.publish(outcome), range(2)))
            require(json.loads((run.directory/'outcome.json').read_text())==outcome and not run.active.exists(),outcome)
            return {'shutdownCalls':2,'signals':records[0]['signals'],'finalizeCalls':2,'outcomes':1}

    def isolation():
        project = repo('isolation')
        foreign = project/'foreign.txt'
        foreign.write_text('intact')
        sentinel = api.OwnedSession([*PYTHON,'import time; time.sleep(35)'])
        try:
            with socket.socket() as listener:
                listener.bind(('127.0.0.1',0)); listener.listen()
                previous = None
                for _ in range(2):
                    with api.Run(project,'ui').acquire() as run:
                        try:
                            with api.Run(project,'release').acquire(): raise AssertionError('concurrent dispatch')
                        except BlockingIOError: pass
                        if previous is not None:
                            require(run.id!=previous and os.readlink(run.shared/'latest')=='invocations/'+previous,'previous publication lost')
                        result=api.supervise(run,[*PYTHON,CHILD,'normal'],{'PATH':os.environ['PATH']},timeout=5)
                        require(result['result']=='PASS' and json.loads((run.shared/'summary.json').read_text())['invocationId']==run.id,result)
                        previous=run.id
                require(not sentinel.exited() and foreign.read_text()=='intact','foreign owner touched')
                with socket.create_connection(listener.getsockname(),timeout=2): pass
                port=listener.getsockname()[1]
        finally:
            state=sentinel.finish(stop=True,grace=1)
            require(state['groupAbsent'],state)
        absent(port)
        return {'isolatedRuns':2,'contendersRejected':2,'foreignFile':'intact','foreignPort':'reachable','foreignChild':'alive-before-owner-cleanup'}

    def owned_controller():
        control=repo('controller')
        with contextlib.ExitStack() as stack:
            child = api.OwnedSession([sys.executable,'-IB',str(HERE/'official_run.py'),'owned-command',str(control),
                                      *PYTHON,'import signal,time,sys; from pathlib import Path; signal.signal(signal.SIGTERM,lambda *_:sys.exit(0)); Path(sys.argv[1]).touch(); time.sleep(30)',str(control/'ready')])
            stack.callback(lambda:child.finish(stop=True,grace=1))
            require(child.wait_for(lambda:(control/'ready').exists(),5),'owned command readiness')
            (control/'stop').touch()
            require(child.wait_for(child.exited,10),'owned command failed to finish')
            record=json.loads((control/'exit.json').read_text())
            require(record['groupAbsent'] and record['exitCode']==0 and record['signals']==['SIGTERM'],record)
            require(child.finish()['exitCode']==0,'controller did not exit normally')
            return {'innerExit':0,'innerSignals':record['signals'],'innerAndOuterAbsent':True}

    def node_owner():
        script = """
import assert from 'node:assert/strict';
import {spawnOwnedGroup} from 'GROUP';
const c = await spawnOwnedGroup(process.execPath,['-e','process.on("SIGTERM",()=>process.exit(0)); console.log(process.pid);setInterval(()=>{},1000)'],
  {env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});
const observed = await new Promise(resolve => c.stdout.once('data',b=>resolve(Number(String(b).trim()))));
assert.equal(observed,c.pid);
c.stop();c.stop();
const exit=await c.closed;
assert.equal(exit.code,0);assert.equal(exit.clean,true);assert.equal(exit.forced,false);
console.log(JSON.stringify({observedPid:observed,groupAbsent:exit.clean,signalsViaOwnedFd:true}));
"""
        result = subprocess.run(['node','--input-type=module','-e',script.replace('GROUP',(HERE/'recording_process_cleanup.mjs').as_uri())],
                                env={'PATH':os.environ['PATH']},capture_output=True,text=True,timeout=12,check=True)
        observed = json.loads(result.stdout)
        require(not api.group_members(observed['observedPid']),observed)
        return observed

    def binding():
        with api.Run(repo('binding'),'ui').acquire() as run:
            js = """
import {activeInvocation,sdkIdentity} from 'BINDING';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [repo,output,dir]=process.argv.slice(1);
const env=process.env;
const dispatch=[];
const enter=(over={})=>{activeInvocation(repo,output,{...env,...over});dispatch.push(1);};
assert.throws(()=>enter());
fs.writeFileSync(path.join(dir,'sdk.json'),JSON.stringify({digest:sdkIdentity(env)}));
for(const change of [{SDKROOT:''},{MEDIA_SERVER_TEST_SDK_VERSION:'conflicting-version'},{MEDIA_SERVER_OFFICIAL_RUN:'0'.repeat(32)},{MEDIA_SERVER_OFFICIAL_DIRECTORY:''}])
  assert.throws(()=>enter(change));
assert.equal(dispatch.length,0);
enter();assert.equal(dispatch.length,1);
"""
            sdk=subprocess.check_output(['/usr/bin/xcrun','--sdk','macosx','--show-sdk-path'],text=True).strip()
            env=dict(PATH=os.environ['PATH'],SDKROOT=sdk,MEDIA_SERVER_OFFICIAL_RUN=run.id,
                     MEDIA_SERVER_OFFICIAL_OUTPUT=str(run.output),MEDIA_SERVER_OFFICIAL_DIRECTORY=str(run.directory))
            subprocess.run(['node','--input-type=module','-e',js.replace('BINDING',(HERE/'official_run_binding.mjs').as_uri()),
                            str(run.root),str(run.output),str(run.directory)],check=True,timeout=12,env=env)
            run.publish({'id':run.id,'result':'FAIL','firstFailure':None,'cleanup':{'errors':[],'groupAbsent':True}})
            return {'invalidBindingDispatches':0,'validNonproductCallback':1,'negativeCases':5}
    try:
        for label, function in [
                ('A',lambda:scenario('normal','normal',exit_code=0)),('A-owned-command',owned_controller),('A-node-owner',node_owner),
                ('B-before',lambda:scenario('before','missing',stage='startup-or-observation')),
                ('B-partial/H-cleanup',lambda:scenario('partial','partial',exit_code=17,stage='acquire-step-2')),
                ('C/H-missing',lambda:scenario('abnormal','abnormal',exit_code=23,stage='runner-exit')),
                ('D-timeout',lambda:scenario('timeout','timeout',stage='timeout')),
                ('D-signal',lambda:scenario('interrupt','interrupt',stage='interrupted')),
                ('E',lambda:scenario('ignored','ignored',stage='timeout')),('F',duplicate),('G',isolation),
                ('H-malformed',lambda:scenario('malformed','malformed',exit_code=19,stage='runner-exit')),('I',binding)]:
            require(time.monotonic()-started<780,'native budget work cutoff')
            run_case(label,function)
            if not results[-1]['pass']:
                break
    finally:
        api.OwnedSession = original
        uncertain = []
        for child in owners:
            record = child.finish(stop=True,grace=1)
            if not record['groupAbsent'] or record['errors']:
                uncertain.append(child.pid)
        require(root.stat().st_ino==info.st_ino and root.stat().st_dev==info.st_dev,'root owner changed')
        passed = all(row['pass'] for row in results)
        if passed and not uncertain:
            shutil.rmtree(root)
        else:
            api.json_write(root/'first-failure.json',{'cases':results,'unconfirmedGroups':uncertain})
            print('privateFailureEvidence='+str(root),flush=True)
        print(json.dumps({'nativeCases':len(results),'pass':sum(row['pass'] for row in results),'temporaryRootAbsent':not root.exists(),
                          'unconfirmedGroups':uncertain,'elapsedSeconds':round(time.monotonic()-started,2)}), flush=True)
    return int(bool(uncertain) or not passed)


if __name__ == '__main__':
    sys.exit(main())
