#!/usr/bin/env python3
"""파일 용도: 공식 런처의 실행별 출력과 직접 생성한 POSIX 세션을 소유한다."""
import contextlib
from collections import Counter
from datetime import datetime, timezone
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import select
import shutil
import signal
import socket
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

    def __init__(self, argv, *, observation=None, **options):
        self.observation = observation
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
        if self.observation:
            self.observation.signal_detached(self.pid, sig)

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
        def residual_processes():
            group = [p for p in group_members(self.pid) if p != self.pid]
            detached = self.observation.remaining(self.pid) if self.observation else ()
            return set(group).union(detached)
        def drained():
            return self.exited() and not residual_processes()
        self.result = {'pid': self.pid, 'pgid': self.pid, 'signals': self.signals,
                       'groupAbsent': False, 'exitCode': None, 'errors': []}
        try:
            if not stop and self.exited():
                self.wait_for(drained, min(grace, 1))
            residual = residual_processes()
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
            self.result['groupAbsent'] = not group_members(self.pid) and not (
                self.observation and self.observation.remaining(self.pid))
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
            self.result['errors'].append(type(error).__name__ + ':' + str(error))
            # ps 관측 오류 뒤에도 직접 생성하고 회수하지 않은 세대의 종료는 시도한다.
            if self.child.returncode is None:
                try:
                    self.send(signal.SIGTERM)
                    if not self.wait_for(self.exited, grace):
                        self.send(signal.SIGKILL)
                        self.wait_for(self.exited, force)
                    if drained():
                        self.result['exitCode'] = self.child.wait(timeout=force)
                        self.result['groupAbsent'] = not group_members(self.pid)
                except (OSError, RuntimeError, subprocess.SubprocessError) as recovery:
                    self.result['errors'].append('recovery:' + type(recovery).__name__)
        return self.result


class FocusedObservation:
    """집중 실행에서 그룹을 이탈한 자손과 기존 macOS 호스트 한도를 관측한다."""

    class Usage(ctypes.Structure):
        _fields_ = [('uuid', ctypes.c_uint8 * 16), ('values', ctypes.c_uint64 * 18)]

    def __init__(self, directory):
        if sys.platform != 'darwin':
            raise ValueError('focused observations require the qualified macOS host')
        lib = ctypes.CDLL('/usr/lib/libproc.dylib', use_errno=True)
        self.usage = lib.proc_pid_rusage
        self.usage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        self.path = lib.proc_pidpath
        self.path.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_uint32]
        self.directory = directory
        self.births = {}
        self.io = {}
        self.groups = set()
        self.sent = []
        self.peak = [0, 0]
        self.process_peak = self.scanner_peak = self.samples = 0

    def process(self, pid):
        sample = self.Usage()
        if self.usage(pid, 2, ctypes.byref(sample)) == 0 and sample.values[8]:
            return sample.values
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return None
        raise RuntimeError('cannot identify an observed child generation')

    def remaining(self, leader):
        result = []
        for pid, birth in self.births.items():
            if pid == leader:
                continue
            sample = self.process(pid)
            if sample is not None and sample[8] == birth:
                result.append(pid)
        return result

    def signal_detached(self, leader, sig):
        for pid in self.remaining(leader):
            try:
                if os.getpgid(pid) != leader:
                    sample = self.process(pid)
                    if sample is not None and sample[8] == self.births[pid]:
                        os.kill(pid, sig)
                        self.sent.append([pid, sig.name])
            except ProcessLookupError:
                pass

    def host_limit(self):
        pressure = subprocess.check_output(
            ['/usr/sbin/sysctl', '-n', 'kern.memorystatus_vm_pressure_level'], text=True, timeout=2)
        return int(pressure) != 1 or shutil.disk_usage(self.directory).free < 24 << 30

    def sample(self, leader):
        table = subprocess.check_output(['/bin/ps','-axo','pid=,ppid=,pgid=,stat='], text=True, timeout=3)
        if not table.strip():
            raise RuntimeError('process table unavailable')
        children, groups = {}, {}
        for row in table.splitlines():
            pid, parent, group, status = row.split()
            if not status.startswith('Z'):
                pid, parent, group = map(int, (pid, parent, group))
                children.setdefault(parent, []).append(pid)
                groups[pid] = group
        todo = [leader, *self.remaining(leader)]
        seen = set()
        rss = footprint = scanners = 0
        while todo:
            pid = todo.pop()
            if pid in seen or pid not in groups:
                continue
            seen.add(pid)
            sample = self.process(pid)
            if sample is None or self.births.setdefault(pid, sample[8]) != sample[8]:
                continue
            todo.extend(children.get(pid, ()))
            self.groups.add(groups[pid])
            self.io[pid] = (sample[16], sample[17])
            rss += sample[6]
            footprint += sample[7]
            name = ctypes.create_string_buffer(4096)
            if self.path(pid, name, len(name)) <= 0 and self.process(pid) is not None:
                raise RuntimeError('cannot observe owned executable path')
            scanners += name.value.endswith(b'/gst-plugin-scanner')
        self.samples += 1
        self.peak = [max(self.peak[0], rss), max(self.peak[1], footprint)]
        self.scanner_peak = max(scanners, self.scanner_peak)
        self.process_peak = max(len(seen), self.process_peak)
        return (max(self.peak) >= 8 << 30 or self.scanner_peak > 2 or self.process_peak >= 128)

    def measurement(self):
        return {'births': self.births, 'pgids': sorted(self.groups), 'sent': self.sent, 'samples': self.samples,
                'sampledDiskBytes': [sum(row[i] for row in self.io.values()) for i in (0,1)],
                'observedRSSAndFootprintPeak': self.peak, 'observedScannerPeak': self.scanner_peak,
                'observedProcessPeak': self.process_peak}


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
            if (os.path.lexists(active)
                    or focused_reservation_pending(self.area/'v460-vms'/'VMS-ACCEPTANCE')):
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


def focused_scope(plan, grant, feature, baseline, mode):
    modes = grant['media'] + grant['browser'] + list(grant['conditional'])
    initial, cap = grant['focused']
    consumed = baseline['executions']['L2']
    source = {'commit':plan['commit'], 'tree':plan['tree']}
    history = [row for row in baseline['finalAcceptanceFocused'] if row.get('source') == source]
    if (source != {'commit':grant['candidate'], 'tree':grant['tree']} or not grant['noRetry']
            or not set(grant['media']).issubset({'ops-source-registry-api','storage-contracts-with-440'})
            or not set(grant['conditional']).issubset({'response-impact'})
            or plan['order'] != modes or len(modes) != len(set(modes)) or mode not in modes
            or [initial, cap] != [plan['priorL2'], plan['maxL2']]
            or not initial <= consumed < cap or cap - initial != len(modes)
            or plan['official'] != 0 or grant['official'] != [feature['officialExecutions']] * 2
            or feature.get('ownedRun') or feature.get('resourceHold')
            or baseline.get('processOwnership') or baseline.get('resourceHold')
            or history != [row for row in feature['finalAcceptanceFocused'] if row.get('source') == source]
            or consumed != initial + len(history) or [row['mode'] for row in history] != modes[:len(history)]
            or mode != modes[consumed-initial]
            or any(row['mode'] not in modes or row['mode'] == mode or row['cleanup'] != 'returned' for row in history)):
        raise ValueError('focused approval, consumed budget or ownership differs')
    return source, consumed + 1


def focused_reservation_pending(unit):
    return any(os.path.lexists(path) for level in ('*','*/*')
               for path in unit.glob(level+'/pending-reservation.json'))


def focused_logs(temporary, leader, retained):
    paths = list(temporary.glob('media_server_v390_ui-*/media-server.log'))
    for folder in temporary.parent.glob('media_server_ops-source-registry-api-*-'+str(leader)+'-*'):
        paths.extend((folder/'stdout.log',folder/'stderr.log'))
    for path in paths:
        if path in retained:
            continue
        try:
            if path.resolve(strict=True) != path:
                continue
            owned_dir(path.parent)
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        except FileNotFoundError:
            continue
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
            os.close(fd)
            raise ValueError('foreign focused product log')
        retained[path] = os.fdopen(fd, 'rb')


def focused_return(mode, output, log, status, grant, plan, source, binary_digest):
    """기존 하위 판독과 부모의 임시 경로·포트 반환을 함께 대조한다."""
    paths, ports, metadata = [], [], {}
    if mode == 'ops-source-registry-api':
        rows = [json.loads(line) for line in log.read_bytes().splitlines()
                if line.startswith((b'{"ownedDirectory":', b'{"serverExit":', b'{"releasedLoopbackPorts":'))]
        owner, ended, returned = rows
        server = ended['serverExit']
        if server['pid'] != owner['pid'] or server['exitCode'] != 0 or server['forced']:
            raise ValueError('focused API product exit not confirmed')
        state = Path(owner['ownedDirectory'])
        if state.parent != Path('/tmp') or not state.name.startswith('media_server_ops-source-registry-api-'):
            raise ValueError('foreign focused API fixture')
        if status and state.exists():
            owned_dir(state)
            metadata['retainedPrivateFailure'] = str(state)
        else:
            paths.append(state)
        ports = returned['releasedLoopbackPorts']
        metadata['commandResultOnly'] = True
    elif mode in grant['conditional']:
        summary = json.loads((output/'summary.json').read_bytes())
        expected = grant['conditional'][mode]
        cases = summary['cases']
        ids = [item['caseId'] for item in cases]
        counts = Counter(item['status'] for item in cases)
        binding = summary['sourceBinding']
        actual = any(item.get('actualBrowserExecution') is True for item in cases)
        if (summary['actualBrowserExecution'] is not actual or binding['gitCommit'] != source['commit']
                or binding['selectionIdsSha256'] != hashlib.sha256('\n'.join(expected).encode()).hexdigest()
                or ((actual or 'buildSha256' in binding) and binding.get('buildSha256') != binary_digest)):
            raise ValueError('focused diagnostic source, binary or selection differs')
        absent = [item for item in expected if item not in ids]
        not_executed = [item['caseId'] for item in cases if item.get('actualBrowserExecution') is not True]
        if (set(counts) - {'PASS','FAIL','not-run'} or any(
                (item['status'] == 'PASS' and item.get('actualBrowserExecution') is not True)
                or (item['status'] == 'not-run' and item.get('actualBrowserExecution') is True) for item in cases)
                or summary['counts'] != {'target':len(expected), 'attempted':counts['PASS']+counts['FAIL'],
                    'pass':counts['PASS'], 'fail':counts['FAIL'], 'notRun':counts['not-run']+len(absent), 'unsupported':0}
                or not status and (not_executed or absent or counts['FAIL'])):
            raise ValueError('focused diagnostic outcomes differ from case observations')
        if ids != [item for item in expected if item in ids] or (not status and ids != expected):
            raise ValueError('focused diagnostic selection differs')
        generations = [item['generation'] for item in summary['environments']]
        if generations != list(range(1,len(generations)+1)) or [item['generation'] for item in summary['cleanup']] != generations:
            raise ValueError('focused diagnostic cleanup generation differs')
        environments = {item['generation']:item for item in summary['environments']}
        for item in cases:
            if item.get('actualBrowserExecution') is True:
                environment = environments.get(item.get('environmentGeneration'))
                if not environment or environment['status'] != 'started' or not environment.get('runtimeOwnership'):
                    raise ValueError('executed diagnostic case has no owned environment')
        for row in summary['cleanup']:
            if not (row['status'] == 'PASS' and row['serversStopped'] and row['temporaryArtifactsRemoved'] and row['portsClean']):
                raise ValueError('focused diagnostic cleanup incomplete')
            runtime = row.get('runtimeOwnership')
            environment = environments[row['generation']]
            if environment['status'] == 'started':
                if (not runtime or runtime != environment.get('runtimeOwnership') or runtime['pid'] <= 1
                        or not Path(runtime['runtimeRoot']).is_absolute() or runtime['runtimeRootSha256'] !=
                        hashlib.sha256(runtime['runtimeRoot'].encode()).hexdigest()
                        or not 0 < runtime['httpPort'] <= 65535 or not 0 < runtime['rtspPort'] <= 65535
                        or runtime['httpPort'] == runtime['rtspPort']):
                    raise ValueError('focused diagnostic runtime ownership differs')
                paths.append(Path(runtime['runtimeRoot']))
                ports.extend((runtime['httpPort'], runtime['rtspPort']))
            elif not (status and environment['status'] == 'bootstrap-failed' and not runtime and row.get('reason') == 'bootstrap-failure' and row.get('runtimeEvidence')
                      and row.get('checkCount', 0) > 0 and not row.get('failedCheckDigests')):
                raise ValueError('focused diagnostic ownership missing')
        metadata.update(resultCounts=summary['counts'], absentCases=absent, notExecutedCases=not_executed)
    elif mode in grant['browser']:
        directory, = [path for path in (output/'VMS-BUNDLE').iterdir() if path.is_dir()]
        end = json.loads((directory/'exit.json').read_bytes())
        if not end['groupAbsent'] or end['errors'] or end['residualAtFinish'] or end['signals']:
            raise ValueError('focused browser process return not confirmed')
        worker = json.loads((directory/'worker-cleanup.json').read_bytes())
        if not worker or any(item != 'PASS' for item in worker.values()):
            raise ValueError('focused browser worker cleanup not confirmed')
        filename = directory/'environment-cleanup.json'
        if filename.exists():
            cleanup = json.loads(filename.read_bytes())
            if not (cleanup['status'] == 'PASS' and cleanup['serversStopped']
                    and cleanup['temporaryArtifactsRemoved'] and cleanup['portsClean']):
                raise ValueError('focused browser environment return not confirmed')
            paths.extend(Path(item) for item in cleanup['removedTemporaryArtifacts'])
            ports = [row['port'] for row in cleanup['measurement']['ports']
                     if row['bindableAfter'] and not row['listenerPidsAfter']]
            metadata.update(invocation=directory.name, receipts=sorted(item.parent.name for item in output.glob('*/actual-ui.json')))
            if not status:
                planned = plan['roleActionPlans']['--'+mode]
                if mode == 'review-supplement':
                    collected = json.loads((directory/'observed.json').read_bytes())
                    actions = sorted(action for item in planned for action in item['actions'])
                    if (metadata['receipts'] or collected['result'] != 'COLLECTED' or collected['invocationId'] != directory.name
                            or any(collected[key] != value for key, value in source.items())
                            or sorted(item['id'] for item in collected['actions']) != actions):
                        raise ValueError('focused supplement differs from the approved selection')
                elif metadata['receipts'] != sorted(item['feature'] for item in planned):
                    raise ValueError('focused browser receipts missing')
        elif not status or (directory/'runtime-before-actions.json').exists():
            raise ValueError('focused browser environment observation missing')
        elif (directory/'sdk-probe-failure.json').exists():
            probe = json.loads((directory/'sdk-probe-failure.json').read_bytes())
            if probe['productStarted'] or probe['browserStarted']:
                raise ValueError('focused probe failed after runtime start')
        else:
            cleanup = json.loads((directory/'startup-cleanup.json').read_bytes())
            if not (cleanup['status'] == 'PASS' and cleanup['serversStopped']
                    and cleanup['temporaryArtifactsRemoved'] and cleanup['portsClean']):
                raise ValueError('focused startup cleanup not confirmed')
    else:
        metadata['commandResultOnly'] = True
    if any(os.path.lexists(path) for path in paths):
        raise ValueError('focused fixture path was not returned')
    if mode == 'ops-source-registry-api' or 'invocation' in metadata:
        if len(set(ports)) != 2:
            raise ValueError('focused loopback resource count differs')
    for port in ports:
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(('127.0.0.1', port))
    return dict(metadata, ports=ports)


def focused_run(root, plan_path, plan_hash, mode, check=False):
    root = Path(root).resolve(strict=True)
    if root != Path(__file__).resolve().parents[2]:
        raise ValueError('focused runs require the preparation checkout')
    area = root/'.media_server.test'
    group = area/'v460-vms'
    unit = group/'VMS-ACCEPTANCE'
    execution = runpy.run_path(str(Path(__file__).with_name('development_unit.py')))
    owned_file, read, save, locked = (execution[item] for item in ('owned_file','read_record','save','locked'))
    plan_path = owned_file(Path(plan_path), unit)
    private = owned_dir(plan_path.parent)
    if private.stat().st_mode & 0o077 or unit not in (private.parent, private.parent.parent):
        raise ValueError('focused evidence directory is not private')
    plan, digest = read(plan_path)
    if digest != plan_hash:
        raise ValueError('focused plan fingerprint differs')
    approval_path = owned_file(Path(plan['approvalFile']), private)
    grant, approval_digest = read(approval_path)
    if approval_digest != plan['approvalSha256']:
        raise ValueError('focused approval fingerprint differs')
    if not plan['tools'].get('scope.json') or not plan['tools'].get('official-env.json'):
        raise ValueError('focused impact scope or environment is missing')
    def check_inputs():
        if read(plan_path)[1] != digest or read(approval_path)[1] != approval_digest:
            raise ValueError('focused plan or approval changed')
        for name, expected in plan['tools'].items():
            path = owned_file(private/name, private)
            with path.open('rb') as raw:
                if hashlib.file_digest(raw, 'sha256').hexdigest() != expected:
                    raise ValueError('focused input fingerprint differs: '+name)
    binary = private/'native/media_server'
    output = (area/'v3.9.0'/'ui-diagnostic-sweep'/('u7-'+plan['commit'][:12]+'-'+mode)
              if mode in grant['conditional'] else private/mode)
    hold = private/'pending-reservation.json'
    if not re.fullmatch(r'[a-z0-9-]+', mode) or os.path.lexists(output) or os.path.lexists(hold):
        raise ValueError('focused output is occupied or a reservation needs recovery')
    feature_path = owned_file(unit/'feature-run.json', group)
    baseline_path = owned_file(group/'VMS-BUNDLE'/'correction-record.json', group)
    env_keys = {'PATH','HOME','USER','LOGNAME','LANG','LC_ALL','LC_CTYPE','TMPDIR',
                'MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT','MEDIA_SERVER_PLAYWRIGHT_MODULE_PATH',
                'CODEX_PRIMARY_RUNTIME_PLAYWRIGHT_PATH','CHROME_PATH'}
    env = {key:value for key,value in os.environ.items() if key in env_keys}
    environment = read(private/'official-env.json')[0]
    cfg = environment['environment']
    for key in ('DEVELOPER_DIR','SDKROOT','MACOSX_DEPLOYMENT_TARGET','MEDIA_SERVER_TEST_SDK_VERSION'):
        if key in cfg:
            env[key] = cfg[key]
    if 'reuse.json' in plan['tools']:
        env.update(MEDIA_SERVER_FOCUSED_SDK_RECEIPT=str(private/'reuse.json'),
                   MEDIA_SERVER_FOCUSED_SDK_SHA256=plan['tools']['reuse.json'])
    if mode in grant['browser'] or mode in grant['conditional']:
        chrome = environment['browser']
        browser = Path(chrome['path'])
        if not browser.is_absolute() or not os.access(browser,os.X_OK):
            raise ValueError('approved focused browser is unavailable')
        env['CHROME_PATH'] = str(browser)
        if mode in grant['conditional']:
            registered = read(root/'test/vms/u7_response_impact.json')[0]['caseIds']
            if mode != 'response-impact' or grant['conditional'][mode] != registered:
                raise ValueError('focused diagnostic selection differs from the fixed artifact')
    else:
        chrome = None
    archive = binary.parent/'libmedia_server_runtime.a'
    def check_archive(measured):
        if mode != 'storage-contracts-with-440':
            return
        if 'archive-proof.json' not in plan['tools']:
            raise ValueError('focused storage archive provenance is missing')
        proof = read(private/'archive-proof.json')[0]
        if (proof['current'] != measured['source'] or proof['sdk'] != measured['sdk'] or Path(proof['archive']) != archive
                or archive.name not in proof['native'] or proof['native'].get('media_server') != measured['binary']
                or 'duration_observations.py' not in proof['originals']):
            raise ValueError('focused storage archive owner differs')
        for section, base in (('native',binary.parent),('originals',root/'scripts/internal')):
            for name, expected in proof[section].items():
                with owned_file(base/name,base).open('rb') as raw:
                    if hashlib.file_digest(raw,'sha256').hexdigest() != expected:
                        raise ValueError('focused storage input differs: '+name)
    def observe_plan():
        return json.loads(subprocess.check_output(
            ['node','test/vms/bundle_browser.mjs','--focused-plan',str(private/'scope.json'),str(plan_path),str(binary)],
            cwd=root,env=env,text=True,timeout=120))
    def check_environment(measured):
        if chrome:
            with Path(chrome['path']).open('rb') as raw:
                if hashlib.file_digest(raw,'sha256').hexdigest() != chrome['sha256']:
                    raise ValueError('approved focused browser fingerprint differs')
        if 'official-candidate-inputs.json' not in plan['tools']:
            raise ValueError('focused SDK, model and fixture evidence is missing')
        pinned = read(private/'official-candidate-inputs.json')[0]['inputs']
        selected = dict(env, MEDIA_SERVER_NATIVE_MEMORY_PREFIX=measured['prefix'],
                        MEDIA_SERVER_ONNXRUNTIME_ROOT=measured['prefix'])
        # 공식 빌드가 쓴 원래 SDK, 모델, fixture 판독기를 같은 준비 입력에 적용한다.
        code = (
            'import json,runpy,sys; from pathlib import Path; '
            'root,build,prefix,receipt=map(Path,sys.argv[1:]); '
            'expected=json.loads(receipt.read_text())["inputs"]; '
            'observed=runpy.run_path("test/vms/official_build_profile.py")["input_snapshot"](root,build,prefix,expected); '
            'sys.exit(int(observed!=expected))'
        )
        if (any(pinned['source'][key] != value for key,value in measured['source'].items()) or subprocess.call(
                [sys.executable,'-IB','-c',code,str(root),str(binary.parent),measured['prefix'],
                 str(private/'official-candidate-inputs.json')], cwd=root, env=selected, timeout=120)):
            raise ValueError('focused SDK, model or fixture identity differs')
    def read_ledgers():
        feature, feature_hash = read(feature_path)
        baseline, baseline_hash = read(baseline_path)
        source, number = focused_scope(plan, grant, feature, baseline, mode)
        for previous in baseline['finalAcceptanceFocused']:
            if previous.get('source') == source and (previous.get('approval') != approval_digest or previous.get('plan') != digest):
                raise ValueError('focused reservation belongs to another approval or plan')
        if number == plan['priorL2'] + 1 and grant['initial'] != {
                str(baseline_path):baseline_hash, str(feature_path):feature_hash}:
            raise ValueError('existing focused ledgers differ from the approved starting point')
        return feature, baseline, [baseline_hash, feature_hash], source, number
    def prepare():
        check_inputs()
        feature, baseline, before, source, number = read_ledgers()
        measured = observe_plan()
        check_archive(measured)
        check_environment(measured)
        if mode in grant['browser'] and measured['buildSource'] != source:
            raise ValueError('focused UI evidence requires a build from the reserved candidate')
        if measured['source'] != source:
            raise ValueError('focused plan candidate differs')
        return measured, feature, baseline, before, source, number
    if check:
        measured, _, _, _, _, number = prepare()
        print(json.dumps(dict(measured, cumulative=number, mode=mode)))
        return 0
    caught = []
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda received, frame: caught.append(received))
    with locked(area/'official.lock', nonblocking=True), locked(unit/'integrated-correction.lock', nonblocking=True):
        if os.path.lexists(area/'official-active.json') or focused_reservation_pending(unit):
            raise ValueError('existing execution or pending reservation owns the checkout')
        measured, feature, baseline, before, source, number = prepare()
        if caught:
            raise ValueError('focused execution interrupted before reservation')
        execution['published_head'](dict(head=source['commit'], tree=source['tree'], ref=measured['ref']),
                                    measured['ref'].removeprefix('refs/heads/'))
        observation = FocusedObservation(private)
        if observation.host_limit():
            raise ValueError('host pressure or free-space rejects focused execution')
        log = private/(mode+'-launcher.log')
        owner_file = private/(mode+'-owner.json')
        host = private/(mode+'-host.json')
        listing = private/(mode+'-map.json')
        reservation = private/(mode+'-reservation.json')
        if any(os.path.lexists(path) for path in (log, owner_file, host, listing, reservation, output)):
            raise ValueError('focused execution evidence already exists')
        stamp = lambda: datetime.now(timezone.utc).isoformat()
        row = dict(cumulative=number, kind='diagnostic' if mode in grant['conditional'] else 'verification',
                   approval=approval_digest, collection='isolated-media-observation' if mode in grant['media'] else 'same-candidate-auxiliary', mode=mode,
                   state='reserved-start', startedAt=stamp(), feature='VMS-ACCEPTANCE', source=source,
                   buildSource=measured['buildSource'], platform=measured['platform'],
                   binarySha256=measured['binary'], sdk=measured['sdk'], plan=digest, output=str(output), owner=str(owner_file))
        with hold.open('x') as journal:
            json.dump(dict(row=row,before=before),journal)
            journal.flush()
            os.fsync(journal.fileno())
        baseline['executions']['L2'] = number
        baseline['finalAcceptanceFocused'].append(row)
        feature['ownedRun'] = row
        save(baseline_path,baseline)
        save(feature_path,feature)
        if read(baseline_path)[0]['finalAcceptanceFocused'][-1] != row or read(feature_path)[0]['ownedRun'] != row:
            raise ValueError('focused reservation was not written to both existing records')
        reserved = [read(path)[1] for path in (baseline_path,feature_path)]
        status = reason = None
        try:
            binding = Path(str(binary)+'.native-sdk')
            prefix = binding.read_text().splitlines()[0]
            env.update(MEDIA_SERVER_NATIVE_MEMORY_PREFIX=prefix, MEDIA_SERVER_ONNXRUNTIME_ROOT=prefix,
                       MEDIA_SERVER_SKIP_LOCAL_ENV='1', MEDIA_SERVER_SKIP_BUILD='1')
            if 'reuse.json' in plan['tools']:
                env['MEDIA_SERVER_GST_CACHE_DIR'] = read(private/'reuse.json')[0]['cache']
            if mode == 'ops-source-registry-api':
                output.mkdir(mode=0o700)
                env.update(MEDIA_SERVER_BIN_PATH=str(binary), MEDIA_SERVER_BUILD_DIR=str(binary.parent),
                           MEDIA_SERVER_API_OBSERVATIONS='1', MEDIA_SERVER_MANAGED_POST_ORIGINAL=str(output/'managed-post-originals.json'))
                command = ['./server.sh','verify-ops-source-registry-api']
            elif mode == 'storage-contracts-with-440':
                output.mkdir(mode=0o700)
                command = [sys.executable,'-B','scripts/internal/duration_observations.py','--acceptance-contracts',str(binary.parent)]
            elif mode in grant['conditional']:
                if mode != 'response-impact':
                    raise ValueError('unsupported conditional focused selection')
                command = ['node','scripts/internal/run_v390_ui_native_diagnostic_sweep.mjs',
                           '--selection-artifact','test/vms/u7_response_impact.json','--build-path',str(binary),'--output-dir',str(output)]
            else:
                command = ['node','test/vms/bundle_browser.mjs','--'+mode,str(binary),source['commit'],str(output)]
            temporary = Path(tempfile.mkdtemp(prefix='ms46-',dir=Path('/tmp').resolve()))
            env['TMPDIR'] = str(temporary)
            started = time.monotonic()
            parent = os.getppid()
            retained = {}
            with log.open('xb') as raw:
                child = OwnedSession(command, observation=observation, cwd=root, env=env, stdout=raw, stderr=subprocess.STDOUT)
                try:
                    json_write(owner_file, dict(pid=child.pid, tmp=str(temporary), command=command, candidate=source['commit']))
                    while not child.exited():
                        focused_logs(temporary, child.pid, retained)
                        if caught or os.getppid() != parent or (private/(mode+'-stop')).exists():
                            reason = 'operator-signal'
                        elif time.monotonic()-started >= (900 if mode in grant['conditional'] else 180):
                            reason = 'time-limit'
                        elif observation.sample(child.pid):
                            reason = 'owned-resource-cap'
                        elif observation.host_limit():
                            reason = 'host-safety-cap'
                        if reason:
                            break
                        time.sleep(.2)
                except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as error:
                    reason = 'observer-error:'+type(error).__name__
                finally:
                    end = child.finish(stop=reason is not None)
            status = end['exitCode']
            reason = reason or ('operator-signal' if caught else 'child-exit' if status else 'success')
            child_outcomes = [read(path)[0] for path in sorted(output.glob('VMS-BUNDLE/*/exit.json'))]
            system = os.uname()
            json_write(host, dict(observation.measurement(), candidate=source['commit'], ownerPid=child.pid,
                                 command=command, ownerOutcomes=child_outcomes, residual=observation.remaining(child.pid),
                                 platform=' '.join([sys.platform,system.release,system.machine]),
                                 exit=status, reason=reason, requestedSignals=caught, cleanup=end,
                                 elapsedSeconds=time.monotonic()-started))
            preserved = []
            for index, raw in enumerate(retained.values()):
                with raw:
                    destination = private/(mode+'-server-'+str(index)+'.log')
                    with destination.open('xb') as target:
                        shutil.copyfileobj(raw,target)
                preserved.append(destination)
            if not end['groupAbsent'] or end['errors'] or end['residualAtFinish'] or end['signals']:
                raise ValueError('focused process return requires recovery')
            temporary.rmdir()
            details = focused_return(mode,output,log,status,grant,plan,source,measured['binary'])
            check_inputs()
            check_archive(measured)
            check_environment(measured)
            if observe_plan() != measured:
                raise ValueError('focused build or inputs changed during execution')
            files = [item for item in output.rglob('*') if item.is_file()] + [log,owner_file,host,*preserved]
            pins = {}
            for path in files:
                with owned_file(path,area).open('rb') as raw:
                    pins[os.path.relpath(path,private)] = hashlib.file_digest(raw,'sha256').hexdigest()
            json_write(listing,pins)
            row.update(details, finishedAt=stamp(), state='observed', exit=status, result=reason,
                       elapsed=time.monotonic()-started,
                       cleanup='returned', map=hashlib.sha256(listing.read_bytes()).hexdigest())
            feature['ownedRun'] = None
            feature['finalAcceptanceFocused'].append(row)
            if [read(path)[1] for path in (baseline_path,feature_path)] != reserved:
                raise ValueError('focused execution ledgers changed before return')
            save(baseline_path,baseline)
            save(feature_path,feature)
            os.rename(hold,reservation)
            return int(status != 0 or reason != 'success')
        except BaseException as error:
            if [read(path)[1] for path in (baseline_path,feature_path)] == reserved:
                row.update(state='return-unconfirmed', exit=status, result=reason or type(error).__name__,
                           resourceHold=True, cleanup='unconfirmed', returnError=str(error)[:512])
                feature['ownedRun'] = row
                feature['resourceHold'] = True
                save(baseline_path,baseline)
                save(feature_path,feature)
            raise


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
    if sys.argv[1:2] == ['focused-command']:
        root, plan, fingerprint, mode, *check = sys.argv[2:]
        if check not in ([], ['--check']):
            raise ValueError('invalid focused execution options')
        return focused_run(root,plan,fingerprint,mode,bool(check))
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
