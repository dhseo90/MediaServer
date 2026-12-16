#!/usr/bin/env python3
"""파일 용도: 공식 런처의 실행별 출력과 직접 생성한 POSIX 세션을 소유한다."""
import contextlib
from collections import Counter
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import select
import signal
import stat
import subprocess
import sys
import threading
import tempfile
import time
import uuid

SUITES = ('release', 'ui', 'server-30', 'server-120', 'stabilization')
ALIASES = ('summary.json', 'report.md', 'test-run-summary.json', 'test-run-summary.md',
           'failure-handoff.json', 'failure-handoff.md', 'first-failure.json', 'first-failure.md')


def owned_dir(path, create=False):
    if create:
        path.mkdir(mode=0o700, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
        raise ValueError('directory-owner-type-mode')
    return path


def json_write(path, value):
    fd, temp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as handle:
            json.dump(value, handle, ensure_ascii=False)
            handle.write('\n')
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def symlink_replace(path, target):
    temp = path.parent / ('.link-' + uuid.uuid4().hex)
    os.symlink(target, temp)
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def group_members(pgid):
    # 전역 표에서 사설 세션 그룹 번호만 선택한다. ps 실패와 빈 행을 구별한다.
    data = subprocess.check_output(['/bin/ps', '-axo', 'pid=,pgid='], text=True, timeout=3)
    rows = [list(map(int, line.split())) for line in data.splitlines() if line.strip()]
    if not rows:
        raise RuntimeError('process-table-unavailable')
    return [pid for pid, group in rows if group == pgid]


def child_exited(child):
    if child.returncode is not None:
        return True
    # waitid(WNOWAIT)로 세대를 회수하지 않고 종료를 관측한다.
    if hasattr(os, 'waitid'):
        event = os.waitid(os.P_PID, child.pid, os.WEXITED | os.WNOWAIT | os.WNOHANG)
        return event is not None and event.si_pid == child.pid
    state = subprocess.check_output(['/bin/ps', '-p', str(child.pid), '-o', 'stat='],
                                    text=True, timeout=2).strip()
    if not state:
        raise RuntimeError('child-state-unavailable')
    return state.startswith('Z')



class OwnedSession:
    """직접 자식의 wait를 마지막까지 미뤄 회수 전에는 PID/PGID 세대를 재사용할 수 없게 한다."""

    def __init__(self, argv, **options):
        self.child = subprocess.Popen(argv, start_new_session=True, **options)
        self.pid = self.child.pid
        self.result = None
        self.signals = []
        self.lock = threading.Lock()

    def exited(self):
        return child_exited(self.child)

    def send(self, sig):
        if self.child.returncode is not None or os.getpgid(self.pid) != self.pid:
            raise RuntimeError('unowned-process-generation')
        os.killpg(self.pid, sig)
        self.signals.append(sig.name)

    def wait_for(self, predicate, seconds):
        end = time.monotonic() + seconds
        while not predicate():
            if time.monotonic() >= end:
                return False
            time.sleep(0.05)
        return True

    def finish(self, *, stop=False, grace=4, force=2):
        with self.lock:
            return self._finish(stop, grace, force)

    def _finish(self, stop, grace, force):
        if self.result is not None:
            return self.result
        def drained():
            return self.exited() and not [p for p in group_members(self.pid) if p != self.pid]
        self.result = {'pid': self.pid, 'pgid': self.pid, 'signals': self.signals,
                       'groupAbsent': False, 'exitCode': None, 'errors': []}
        try:
            if not stop and self.exited():
                self.wait_for(drained, min(grace, 1))
            residual = [p for p in group_members(self.pid) if p != self.pid]
            self.result['residualAtFinish'] = len(residual)
            if stop or residual or not self.exited():
                self.send(signal.SIGTERM)
                if not self.wait_for(drained, grace):
                    self.send(signal.SIGKILL)
                    if not self.wait_for(drained, force):
                        raise RuntimeError('owned-group-exit-unconfirmed')
            if not drained():
                raise RuntimeError('owned-group-not-drained')
            self.result['exitCode'] = self.child.wait(timeout=force)
            self.result['groupAbsent'] = not group_members(self.pid)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
            self.result['errors'].append(type(error).__name__ + ':' + str(error))
            # ps 관측 오류 뒤에도 직접 생성하고 회수하지 않은 세대의 종료는 시도한다.
            if self.child.returncode is None:
                try:
                    self.send(signal.SIGTERM)
                    if not self.wait_for(self.exited, grace):
                        self.send(signal.SIGKILL)
                        self.wait_for(self.exited, force)
                    if self.exited() and not [p for p in group_members(self.pid) if p != self.pid]:
                        self.result['exitCode'] = self.child.wait(timeout=force)
                        self.result['groupAbsent'] = not group_members(self.pid)
                except (OSError, RuntimeError, subprocess.SubprocessError) as recovery:
                    self.result['errors'].append('recovery:' + type(recovery).__name__)
        return self.result


class Run:
    def __init__(self, root, suite, requested=None, *, purpose=None):
        self.root = Path(root).resolve(strict=True)
        if suite not in SUITES:
            raise ValueError('unknown-suite')
        self.suite = suite
        if purpose is not None and (purpose != 'collect-ui' or suite != 'ui' or requested is not None):
            raise ValueError('invalid-collection-purpose')
        self.purpose = purpose
        self.requested = requested
        self.area = owned_dir(self.root / '.media_server.test', True)
        self.id = uuid.uuid4().hex
        self.shared = None
        self.published = None
        self.lock = threading.Lock()

    @contextlib.contextmanager
    def acquire(self):
        # 파일을 지우지 않는 kernel lock과 중단 흔적을 구분한다.
        fd = os.open(self.area / 'official.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        try:
            entry = os.fstat(fd)
            if entry.st_uid != os.getuid() or not stat.S_ISREG(entry.st_mode) or entry.st_nlink != 1:
                raise ValueError('unowned-lock')
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            active = self.area / 'official-active.json'
            if active.exists() or active.is_symlink():
                raise RuntimeError('prior-run-cleanup-unconfirmed')
            version = (self.root / 'VERSION').read_text().strip()
            if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
                raise ValueError('invalid-version')
            if self.requested:
                parent = self.requested.parent
                if self.suite == 'stabilization':
                    expected = self.area / ('v' + version) / 'stabilization-current'
                    if self.requested != expected:
                        raise ValueError('foreign-stabilization-output')
                    owned_dir(parent, True)
                if self.requested.is_symlink() or parent.resolve(strict=True) != parent:
                    raise ValueError('foreign-delegate-parent')
                runs = owned_dir(self.area / 'delegated', True)
                self.directory = runs / self.id
                self.directory.mkdir(mode=0o700)
            elif self.suite in ('ui', 'release'):
                parts = ('.media_server.test', 'v' + version, 'ui-acceptance-current') if self.suite == 'ui' else (
                    'docs', 'release-artifacts', 'v' + version, 'test-acceptance-current-final')
                self.shared = self.root
                for part in parts:
                    self.shared = owned_dir(self.shared / part, True)
                runs = owned_dir(self.shared / 'invocations', True)
                self.directory = runs / self.id
                self.directory.mkdir(mode=0o700)
            else:
                self.directory = Path(tempfile.mkdtemp(prefix='media_server_v390_' + self.suite.replace('-', '_') + '_')).resolve()
            self.output = self.requested or self.directory / 'result'
            self.output.mkdir(mode=0o700)
            self.active = active
            binding = {'id':self.id, 'suite':self.suite}
            if self.purpose:
                binding['purpose'] = self.purpose
            self.identity = dict(binding, output=str(self.output))
            self.ownership = dict(binding, directory=str(self.directory), owner=os.getpid())
            json_write(self.directory / 'identity.json', self.identity)
            json_write(active, self.ownership)
            yield self
        finally:
            os.close(fd)

    def publish(self, record):
        with self.lock:
            if self.published is not None:
                if record != self.published:
                    raise ValueError('conflicting-finalization')
                return
            self._publish(record)
            self.published = record

    def _publish(self, record):
        if json.loads(self.active.read_text()) != self.ownership:
            raise ValueError('active-owner-changed')
        if json.loads((self.directory / 'identity.json').read_text()) != self.identity:
            raise ValueError('invocation-identity-changed')
        json_write(self.directory / 'outcome.json', record)
        if self.shared and not self.purpose:
            # 기존 원본 파일은 같은 FS의 전용 디렉터리에 보존한 뒤 호환 alias를 설치한다.
            latest = self.shared / 'latest'
            if os.path.lexists(latest) and (not latest.is_symlink() or not re.fullmatch(r'invocations/[a-f0-9]{32}', os.readlink(latest))):
                raise ValueError('foreign-publication-pointer')
            targets = {name: ('latest/published-summary.json' if name == 'summary.json' else 'latest/result/' + name)
                       for name in ALIASES}
            prior = []
            for name, expected in targets.items():
                alias = self.shared / name
                if alias.is_symlink():
                    if os.readlink(alias) != expected:
                        raise ValueError('foreign-current-alias')
                elif alias.exists():
                    meta = alias.lstat()
                    if not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid() or meta.st_nlink != 1:
                        raise ValueError('foreign-current-file')
                    prior.append(name)
            if prior:
                # 기존 current의 출처를 확인한 뒤에만 호환 참조로 교체한다.
                if 'summary.json' not in prior:
                    raise ValueError('unbound-legacy-artifacts')
                old = json.loads((self.shared / 'summary.json').read_text())
                if old.get('schema') != 'media-server.v390-test-acceptance-bundle.v1' or not (
                        old.get('outputDir') == str(self.shared) or old.get('outputPreparation',{}).get('sourceContractFailureEvidence') is True):
                    raise ValueError('unbound-legacy-summary')
                legacy = owned_dir(self.directory / 'previous-current', True)
                for name in prior:
                    os.link(self.shared / name, legacy / name)
            publication = self.directory / 'published-summary.json'
            if record.get('publishProducer'):
                symlink_replace(publication, 'result/summary.json')
            elif (self.output / 'summary.json').exists():
                json_write(publication, {'invocationId':self.id, 'result':'FAIL', 'firstFailure':record['firstFailure'],
                                         'supervisorOutcome':'outcome.json', 'cleanup':{'status':'unqualified'}})
            for name, expected in targets.items():
                if not (self.shared / name).is_symlink():
                    symlink_replace(self.shared / name, expected)
            symlink_replace(latest, 'invocations/' + self.id)
        if record['cleanup']['groupAbsent'] and not record['cleanup']['errors'] and not record.get('resourceHold'):
            if json.loads(self.active.read_text()) != self.ownership:
                raise ValueError('active-owner-changed')
            self.active.unlink()


def collection_complete(summary):
    # 수집 완료는 제품 합격과 구분한다. 원본 재판독은 감독 종료 후에만 가능하다.
    policy = summary.get('policyV4Evaluation') or {}
    qualification = summary.get('uiFulltestQualification') or {}
    integrity = summary.get('uiFinalIntegrity') or {}
    return (summary.get('schema') == 'media-server.v390-test-acceptance-bundle.v1'
            and summary.get('suite') == 'ui' and summary.get('executionMode') == 'actual-ui-only'
            and summary.get('purpose') == 'collect-ui' and summary.get('result') == 'COLLECTED'
            and summary.get('dryRun') is False and summary.get('fixtureMode') is False
            and 'firstFailure' in summary and summary['firstFailure'] is None
            and summary.get('actualBrowserExecution') is True
            and summary.get('uiFulltestPass') is False and summary.get('finalEvidenceEligible') is False
            and summary.get('releaseVerified') is False
            and policy.get('schema') == 'media-server.ui-exact-collection.v1'
            and policy.get('exactComplete') is True and policy.get('uiFulltestPass') is False
            and (policy.get('qualification') or {}).get('uiFulltestPass') is False
            and summary.get('automatedAcceptanceStatus') == 'awaiting-independent-review'
            and qualification.get('uiFulltestPass') is False and qualification.get('finalEvidenceEligible') is False
            and integrity.get('status') == 'PASS' and integrity.get('finalEvidenceEligible') is False
            and (summary.get('uiRetainedArtifactSecretIntegrity') or {}).get('status') == 'PASS')


def check_longrun_location(root, requested):
    # 예약·잠금·종료 원장은 주 checkout이 소유한다. 연결 worktree의 사본으로 같은 예약을 쓸 수 없다.
    root = Path(root).resolve(strict=True)
    worktrees = subprocess.check_output(['git', 'worktree', 'list', '--porcelain', '-z'], cwd=root,
                                       env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')})
    primary = Path(os.fsdecode(worktrees.split(b'\0', 1)[0]).removeprefix('worktree '))
    if primary != root:
        raise ValueError('120-minute reservation requires the primary checkout')
    if requested is not None and (not requested.is_relative_to(root / '.media_server.test')
                                  or requested.resolve() != requested):
        raise ValueError('120-minute output must be under the primary .media_server.test')


def bind_longrun_approval(run, scope):
    # 격리 Python에서도 감독기와 같은 checkout의 예약 검사를 사용한다.
    check_longrun_location(run.root, None)
    unit = runpy.run_path(str(Path(__file__).with_name('development_unit.py')))
    previous = Path.cwd()
    try:
        os.chdir(run.root)
        run.claim = unit['reserve_longrun_identity'](run.area, scope, run.id, run.directory, run.output)
    finally:
        os.chdir(previous)
    run.scope = scope
    run.identity['approvalFile'] = str(run.claim.relative_to(run.area))
    for key, source, name in [('approvalSha256', run.claim, 'approval-120.json'),
                              ('scopeSha256', scope, 'scope-120.json')]:
        raw = source.read_bytes()
        with (run.output / name).open('xb') as target:
            target.write(raw)
        run.identity[key] = hashlib.sha256(raw).hexdigest()
    json_write(run.directory / 'identity.json', run.identity)


def check_post_sequence(mode, receipts):
    """수신기의 경로별 응답을 접수 순서로 대조한다. 아직 없는 slow 응답은 채우지 않는다."""
    pairs = [(row['endpoint'], row['httpStatus']) for row in receipts]
    if mode == 'recovery':
        valid = len(pairs) >= 4 and all(pair == ('/flaky', 500 if i < 3 else 204)
                                        for i, pair in enumerate(pairs))
    elif mode == 'schema':
        valid = set(pairs) == {('/event', 204), ('/fail', 500)}
    elif mode == 'queue':
        valid = ('/slow', 204) in pairs and all(path == '/slow' and code in (None, 204)
                                               for path, code in pairs)
    else:
        valid = False
    if not valid:
        raise ValueError('event-post-response-sequence')


def retain_post_delivery(directory, name, hashes, retain, output):
    """실행기가 판독한 같은 요청의 비공개 송신·수신·응답 바이트만 측정 파일로 봉인한다."""
    def pinned(file):
        seal = retain(file)
        raw = file.read_bytes()
        if hashlib.sha256(raw).hexdigest() != seal:
            raise ValueError('event-post-changed-during-read')
        return raw

    for file, key in [('case.txt', 'case'), ('summary.json', 'summary')]:
        if hashlib.sha256(pinned(directory / file)).hexdigest() != hashes[key]:
            raise ValueError('event-post-step-identity-drift')
    if pinned(directory / 'case.txt') != (name + '\n').encode():
        raise ValueError('event-post-case-drift')
    summary = json.loads(pinned(directory / 'summary.json'))
    generation = re.fullmatch(r'media_server_(evtpost-[0-9]+-[0-9]+)\.[A-Za-z0-9]+', directory.name)
    if (not generation or summary.get('receivedFile') != str(output / directory.name / 'received.ndjson')
            or summary.get('mode') != name.split('-')[-1] or summary.get('kind') != 'event-post'):
        raise ValueError('event-post-run-drift')
    binding = json.loads(pinned(directory / 'delivery-binding.json'))
    requests = binding['requests']
    if not requests or binding['errors'] or len(set(requests)) != len(requests):
        raise ValueError('event-post-request-binding')
    recorded = {}
    for file in directory.glob('dispatch-*.json'):
        if not re.fullmatch(r'dispatch-[0-9]+\.json', file.name):
            raise ValueError('event-post-dispatch-path')
        row = json.loads(pinned(file))
        if (row['case'] != name or row['mode'] != summary['mode']
                or row['requestId'] != generation.group(1) + '-' + file.stem
                or row['rawFile'] != file.with_suffix('.body').name
                or row['requestId'] in recorded):
            raise ValueError('event-post-request-drift')
        recorded[row['requestId']] = row, json.loads(pinned(file.with_suffix('.body')))
    deliveries = [json.loads(line) for line in pinned(directory / 'received.ndjson').splitlines()]
    replies = [json.loads(line) for line in pinned(directory / 'received.ndjson.responses').splitlines()]
    responses = {row['eventId']: row for row in replies}
    if (set(recorded) != set(requests) or not deliveries or len(deliveries) != len(binding['receipts'])
            or summary.get('receivedCount') != len(deliveries)
            or summary.get('receivedPathCounts') != dict(Counter(item['path'] for item in deliveries))
            or not replies or len(responses) != len(replies)):
        raise ValueError('event-post-incomplete-delivery')
    # 수신 순서와 원본의 source·규칙·객체를 실제 dispatch와 다시 결속한다.
    # 느린 큐에서 아직 응답하지 않은 수신 건에 성공 상태를 채우지 않는다.
    seen = set()
    for wire, receipt in zip(deliveries, binding['receipts']):
        body = json.loads(wire['body'])
        event, source, obj = body['eventId'], body['source'], body['object']
        reply = responses.get(event, {})
        if (event in seen or not event.startswith('evt_') or event != receipt['eventId']
                or wire['receivedMs'] != receipt['receivedMs'] or wire['path'] != receipt['endpoint']
                or receipt['ruleId'] != str(body['rule']['id']) or receipt['pts'] != source['pts']
                or reply.get('httpStatus') != receipt['httpStatus'] or reply.get('error') != receipt['responseError']
                or wire['selectedStatus'] != (204 if receipt['httpStatus'] is None else receipt['httpStatus'])
                or receipt['responseError']):
            raise ValueError('event-post-response-drift')
        seen.add(event)
        matches = []
        for request, (meta, payload) in recorded.items():
            result = payload['result']
            if (meta['startedMs'] <= body['timestampMs'] <= meta['endedMs']
                    and (source['key'], source['clientId'], source['pts']) ==
                    (result['sourceKey'], result['context']['clientId'], result['pts'])
                    and any(str(e['ruleId']) == receipt['ruleId']
                            and (e['object']['trackId'], e['object']['classId'], e['object']['label']) ==
                            (obj['trackId'], obj['classId'], obj['class'])
                            and e['action']['post']['url'].endswith(wire['path']) for e in payload['events'])):
                matches.append(request)
        if len(matches) != 1 or matches != receipt['requestIds']:
            raise ValueError('event-post-unbound-delivery')
    if not responses.keys() <= seen:
        raise ValueError('event-post-foreign-response')
    check_post_sequence(summary['mode'], binding['receipts'])


def area_evidence(run, summary):
    """정리 후 남은 입력과 관측 원본을 같은 감독 결과에 고정한다."""
    def digest(file, root):
        file.relative_to(root)
        if not file.is_absolute() or file.resolve(strict=True) != file:
            raise ValueError('foreign-area-file')
        if not stat.S_ISREG(file.lstat().st_mode):
            raise ValueError('invalid-area-file')
        with os.fdopen(os.open(file, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), 'rb') as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
                raise ValueError('invalid-area-file')
            value = hashlib.sha256()
            for chunk in iter(lambda: source.read(1024 * 1024), b''):
                value.update(chunk)
            return value.hexdigest()

    binary = digest(run.root / 'build-gst-onnx/media_server', run.root)
    sdk_file = run.directory / 'sdk.json'
    digest(sdk_file, run.directory)
    sdk = json.loads(sdk_file.read_bytes())['digest']
    if not re.fullmatch('[0-9a-f]{64}', sdk):
        raise ValueError('invalid-area-sdk')
    files = {}

    def retain(file):
        file = Path(file)
        relative = file.relative_to(run.output).as_posix()
        if relative not in files:
            files[relative] = digest(file, run.output)
        return files[relative]

    if run.suite == 'stabilization':
        if summary['uiBuildBinding']['buildSha256'] != binary:
            raise ValueError('area-build-drift')
        gates, = [stage for stage in summary['stages'] if stage['id'] == 'feature-gates']
        for stage in summary['stages']:
            if stage['id'] in ('preflight', 'build', 'cleanup') and stage.get('logPath'):
                retain(stage['logPath'])
        for check in gates['checks']:
            retain(check['logPath'])
            if check.get('id') == 'ops-source-registry-api':
                # 수신·저장 원본은 일반 로그에서 분리해 같은 실행의 봉인 목록에만 결속한다.
                retain(run.output / 'managed-post-originals.json')
        config = [check['command'] for check in gates['checks']]
    else:
        predev = run.output / 'predev-summary.json'
        retain(predev)
        # 같은 단계 로그를 공유하는 서버 시작·통합 검사·유휴 점검은 한 번만 봉인한다.
        for file in {row['logPath'] for row in summary.get('phases', []) if row.get('logPath')}:
            retain(file)
        launcher = run.output / 'launcher-contract.log'
        if launcher.exists():
            retain(launcher)
        post_cases = {}
        for directory in run.output.glob('media_server_evtpost-*'):
            if not re.fullmatch(r'media_server_evtpost-[0-9]+-[0-9]+\.[A-Za-z0-9]+', directory.name):
                raise ValueError('invalid-event-post-directory')
            case = directory / 'case.txt'
            digest(case, run.output)
            name = case.read_text().strip()
            if name in post_cases:
                raise ValueError('duplicate-event-post-case')
            post_cases[name] = directory
        for step in json.loads(predev.read_bytes())['steps']:
            name = step['name']
            if step.get('result') != 'pass':
                continue
            if name.endswith('-runtime-idle'):
                retain(step['logFile'])
            elif re.fullmatch(r'integrated-smoke|event-post-queue|soak-[1-9][0-9]*-(va-events|event-post-schema|event-post-recovery|redaction)', name):
                relative = 'measurements/' + name + '.json'
                file = run.output / relative
                if step.get('measurements') != str(file):
                    raise ValueError('missing-step-measurements')
                retain(file)
                item = json.loads(file.read_bytes())
                if (files[relative] != step.get('measurementsSha256') or
                        item.get('schema') != 'media-server.longrun-step-measurements.v1' or
                        item.get('fixture') is not False or item.get('invocationId') != run.id or
                        item.get('step') != name or not item.get('observed') or
                        not re.fullmatch('[0-9a-f]{64}', item['sourceSha256']['stdout'])):
                    raise ValueError('invalid-step-measurements')
                if 'event-post-' in name:
                    if name not in post_cases:
                        raise ValueError('missing-event-post-case')
                    retain_post_delivery(post_cases[name], name, item['sourceSha256'], retain, run.output)
        if not any(key.startswith('measurements/') for key in files):
            raise ValueError('missing-step-measurements')
        config = [summary['durationMinutes'], summary['ports'], summary['command']]
        if run.suite == 'server-120':
            auth = summary['authorization']
            source = summary['sourceProvenance']
            if (auth['status'] != 'approved' or auth['candidate'] != source['commitSha']
                    or summary['durationMinutes'] != 120):
                raise ValueError('longrun-candidate-drift')
            if 'approvalSha256' in run.identity:
                for key, original, name in [('approvalSha256', run.claim, 'approval-120.json'),
                                            ('scopeSha256', run.scope, 'scope-120.json')]:
                    retain(run.output / name)
                    if not (files[name] == run.identity[key] == auth[key] == digest(original, run.area)):
                        raise ValueError('longrun-approval-drift')
                retain(run.output / 'dispatch-120.json')
                dispatch = json.loads((run.output / 'dispatch-120.json').read_bytes())
                if (not source['worktreeClean'] or dispatch['invocationId'] != run.id
                        or dispatch['authorization'] != auth or dispatch['binary'] != binary
                        or dispatch['sdk'] != sdk or dispatch['command'] != summary['command']
                        or not re.fullmatch('[0-9a-f]{64}', dispatch['settingsSha256'])
                        or dispatch['ports'] != summary['ports']
                        or dispatch['runner'] != digest(run.root / 'scripts/internal/verify_v390_server_longrun.mjs', run.root)
                        or files['dispatch-120.json'] != summary['dispatchSha256']):
                    raise ValueError('longrun-dispatch-drift')
                config = files['dispatch-120.json']
    if not files:
        raise ValueError('missing-area-measurements')
    return dict(binary=binary, sdk=sdk, platform=sys.platform+'-'+os.uname().machine,
                configuration=config if isinstance(config, str) else hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest(),
                files=files)


def supervise(run, command, env, *, timeout=None, grace=12, interrupt=None):
    first = None
    cleanup = {'groupAbsent':True, 'exitCode':None, 'signals':[], 'errors':[]}
    owner = None
    previous_parent = os.getppid()
    start = time.monotonic()
    try:
        if run.suite == 'server-120' and (not run.requested or 'MEDIA_SERVER_VALIDATION_SCOPE' in env):
            if not env.get('MEDIA_SERVER_VALIDATION_SCOPE'):
                raise ValueError('120-minute approval scope required')
            bind_longrun_approval(run, Path(env['MEDIA_SERVER_VALIDATION_SCOPE']).absolute())
        owner = OwnedSession(command, env=dict(env, MEDIA_SERVER_OFFICIAL_RUN=run.id,
                             MEDIA_SERVER_OFFICIAL_OUTPUT=str(run.output), MEDIA_SERVER_OFFICIAL_DIRECTORY=str(run.directory)), cwd=run.root)
        while not owner.exited():
            if (interrupt and interrupt()) or os.getppid() != previous_parent:
                first = {'stage':'interrupted','exitCode':130}
                break
            if timeout is not None and time.monotonic() - start >= timeout:
                first = {'stage':'timeout','exitCode':124}
                break
            time.sleep(0.1)
    except Exception as error:
        first = {'stage':'startup-or-observation','code':type(error).__name__,'exitCode':1}
        if run.suite == 'server-120' and owner is None:
            print('[test] 120-minute approval or startup failed:', error, file=sys.stderr)
    finally:
        if owner:
            cleanup = owner.finish(stop=first is not None, grace=grace)
    child_exit = cleanup['exitCode']
    if not first and child_exit != 0:
        first = {'stage':'runner-exit','exitCode':child_exit}
    if run.purpose and not first and ((interrupt and interrupt()) or os.getppid() != previous_parent):
        first = {'stage':'interrupted','exitCode':130}
    errors = []
    summary = {}
    summary_digest = None
    bound = False
    try:
        file = run.output / 'summary.json'
        if run.purpose and run.output.resolve(strict=True) != run.output:
            raise ValueError('foreign-collection-output')
        info = file.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
            raise ValueError('summary-type')
        raw = file.read_bytes()
        summary = json.loads(raw)
        if summary.get('invocationId') != run.id:
            raise ValueError('summary-identity')
        if not isinstance(summary.get('cleanup'), dict):
            raise ValueError('summary-cleanup-invalid')
        bound = True
        # 일반 인수도 종료 후 판정에서 같은 실행 원본을 대조한다.
        summary_digest = hashlib.sha256(raw).hexdigest()
        detail = summary.get('firstFailure') or summary.get('failure')
        if isinstance(detail, dict) and (first is None or first['stage'] == 'runner-exit'):
            first = dict(detail, exitCode=(first or {}).get('exitCode') or detail.get('exitCode') or 1)
        valid = (collection_complete(summary) if run.purpose else
                 summary.get('result') == 'PASS' and summary.get('purpose') is None)
        # 수집 완료와 인수 합격은 별개다. 상위 결과가 잘못 성공이어도 실패 목록을 무시하지 않는다.
        if summary.get('failures', []) != [] or detail is not None:
            errors.append('runner-failures')
        if not valid or summary['cleanup'].get('status') != 'PASS':
            errors.append('runner-result-or-cleanup')
    except (OSError, ValueError, TypeError, AttributeError):
        errors.append('missing-invalid-or-foreign-summary')
    failure = bool(first or errors or cleanup['errors'] or not cleanup['groupAbsent'] or cleanup.get('residualAtFinish') or cleanup['signals'])
    evidence = None
    if not failure and run.suite in ('stabilization', 'server-30', 'server-120'):
        try:
            evidence = area_evidence(run, summary)
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
            reason = str(error) if re.fullmatch(r'[a-z-]+', str(error)) else type(error).__name__
            errors.append('area-evidence-' + reason)
            failure = True
    completed = 'COLLECTED' if run.purpose else 'PASS'
    record = {'id':run.id,'result':'FAIL' if failure else completed,'firstFailure':first,'summaryErrors':errors,'cleanup':cleanup}
    if bound and isinstance(summary.get('failures'), list):
        record['failures'] = summary['failures']
    if evidence:
        record['areaEvidence'] = evidence
    record['summarySha256'] = summary_digest
    if run.purpose:
        record.update(purpose=run.purpose)
    record['reportedCleanup'] = summary.get('cleanup',{}).get('status') if bound else None
    if errors and first is None:
        record['firstFailure'] = {'stage':'runner-summary','exitCode':1}
    if run.purpose and failure and record['firstFailure'] is None:
        record['firstFailure'] = {'stage':'supervisor-cleanup','exitCode':1}
    record['publishProducer'] = not run.purpose and bound and (not failure or summary.get('result') == 'FAIL')
    record['resourceHold'] = bool((bound and summary['cleanup'].get('status') == 'FAIL') or
                                  (owner and not bound and (run.directory / 'runtime-started').exists()))
    if record['reportedCleanup'] != 'PASS' and (run.directory / 'runtime-started').exists():
        record['resourceHold'] = True
    run.publish(record)
    return record


def owned_command(directory, argv):
    """The shell requests shutdown by file. Only this unreaped child's owner signals it."""
    directory = owned_dir(Path(directory))
    parent = os.getppid()
    stopped = []
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda number, frame: stopped.append(number))
    child = OwnedSession(argv)
    try:
        json_write(directory / 'pid.json', child.pid)
        while not child.exited() and not stopped and not (directory / 'stop').exists() and os.getppid() == parent:
            time.sleep(0.05)
    finally:
        result = child.finish(stop=not child.exited())
        json_write(directory / 'exit.json', result)
    return 0 if result['groupAbsent'] and not result['errors'] and 'SIGKILL' not in result['signals'] and result['exitCode'] == 0 else 1


def pipe_command(argv):
    """FD 3의 부모 요청/EOF를 관측한다. 생성한 그룹만 drain하고 실제 자식 exit를 반환한다."""
    parent = os.getppid()
    interrupted = []
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda number, frame: interrupted.append(number))
    child = OwnedSession(argv)
    stop = False
    try:
        os.write(3, (str(child.pid) + '\n').encode())
        while not child.exited():
            if interrupted or parent != os.getppid() or select.select([3], [], [], 0.05)[0]:
                stop = True
                break
    finally:
        record = child.finish(stop=stop or not child.exited(), grace=1)
    os.write(3, (json.dumps(record) + '\n').encode())
    return 0 if record['groupAbsent'] and not record['errors'] else 1


def confirm_owner(area, expected):
    record = json.loads((Path(area) / 'official-active.json').read_text())
    if record['id'] != expected:
        raise ValueError('inactive-run-id')
    fd = os.open(Path(area) / 'official.lock', os.O_RDONLY | os.O_NOFOLLOW)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            parents = dict(tuple(map(int, row.split())) for row in subprocess.check_output(
                ['/bin/ps', '-axo', 'pid=,ppid='], text=True, timeout=3).splitlines() if row.strip())
            pid = os.getppid()
            while pid > 1:
                if pid == record['owner']:
                    return 0
                pid = parents.get(pid, 0)
        raise ValueError('inactive-or-foreign-supervisor')
    finally:
        os.close(fd)


def main():
    if sys.argv[1:2] == ['pipe-command']:
        return pipe_command(sys.argv[2:])
    if sys.argv[1:2] == ['owned-command']:
        return owned_command(sys.argv[2], sys.argv[3:])
    if sys.argv[1:2] == ['check-owner']:
        return confirm_owner(*sys.argv[2:])
    delegate = sys.argv[1:2] == ['delegate']
    requested = None
    purpose = None
    if sys.argv[1:2] == ['collect-ui']:
        root, = sys.argv[2:]
        if Path(root).resolve(strict=True) != Path(__file__).resolve().parents[2]:
            raise ValueError('foreign-collection-root')
        suite = 'ui'
        purpose = 'collect-ui'
        shell = str(Path(__file__).resolve().with_name('user_test_launcher_common.sh'))
    elif delegate:
        root, suite, destination, *arguments = sys.argv[2:]
        if suite not in ('server-30', 'server-120', 'stabilization'):
            raise ValueError('invalid-delegate-suite')
        requested = Path(destination)
        script = 'verify_v390_test_acceptance_bundle.mjs' if suite == 'stabilization' else 'verify_v390_server_longrun.mjs'
        shell = str(Path(__file__).with_name('user_test_launcher_common.sh'))
    else:
        root, suite, shell = sys.argv[1:]
    caught = []
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda number, frame: caught.append(number))
    budget = int(os.environ.get('MEDIA_SERVER_OFFICIAL_TIMEOUT_SECONDS','18000'))
    if not 1 <= budget <= 18000:
        raise ValueError('invalid-official-timeout')
    if suite == 'server-120' and (not requested or 'MEDIA_SERVER_VALIDATION_SCOPE' in os.environ):
        check_longrun_location(root, requested)
    with Run(root, suite, requested, purpose=purpose).acquire() as run:
        command = ['/bin/bash','-c','set -euo pipefail; ROOT_DIR="$1"; source "$2"; media_server_user_test_body "$3" "$4"',
                   'official-run', str(run.root), shell, suite, purpose or '']
        if delegate:
            command = ['/bin/bash','-c','set -euo pipefail; source "$1"; shift; media_server_prepare_invocation; exec node "$@"',
                       'official-delegate', shell, str(Path(__file__).with_name(script)), *arguments]
        sdk = Path(__file__).with_name('official_sdk_child.keys').read_text().splitlines()
        allowed = {'PATH','HOME','USER','LOGNAME','LANG','LC_ALL','LC_CTYPE','TMPDIR','SSH_AUTH_SOCK',
                   'MEDIA_SERVER_VALIDATION_SCOPE','MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT',
                   'MEDIA_SERVER_ONNXRUNTIME_ROOT','MEDIA_SERVER_PLAYWRIGHT_MODULE_PATH',
                   'MEDIA_SERVER_VERIFY_RULE_UI_CHROME_PATH','MEDIA_SERVER_GST_PLUGIN_PROFILE','PKG_CONFIG_PATH', *sdk}
        if run.root != Path(__file__).resolve().parents[2] and not delegate:
            allowed.add('MEDIA_SERVER_USER_TEST_CONTRACT_ACTIVE')
        # RC workflow의 기존 300분 상한 안에 그룹 종료 여유를 남긴다.
        result = supervise(run, command, {k:v for k,v in os.environ.items() if k in allowed},
                           timeout=max(0, budget-15), interrupt=lambda: caught)
        print('[test] invocation=' + run.id + ' outcome=' + str(run.directory / 'outcome.json'), flush=True)
        if purpose:
            print('[test] collection=' + result['result'], flush=True)
        code = (result['firstFailure'] or {}).get('exitCode')
        if result['result'] == ('COLLECTED' if purpose else 'PASS'):
            return 0
        return code if isinstance(code,int) and 0 < code < 256 else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (ValueError, RuntimeError, OSError) as error:
        print('official-run: ' + str(error), file=sys.stderr)
        sys.exit(1)
