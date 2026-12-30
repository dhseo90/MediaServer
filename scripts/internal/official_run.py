#!/usr/bin/env python3
"""파일 용도: 공식 런처의 실행별 출력과 직접 생성한 POSIX 세션을 소유한다."""
import contextlib
from collections import Counter
from datetime import datetime, timezone
import ctypes
import errno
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
        if self.child.returncode is not None:
            raise RuntimeError('unowned-process-generation')
        # macOS는 회수 전 종료한 리더의 getpgid에도 ESRCH를 반환한다.
        # setsid로 생성한 그룹 번호는 직접 자식의 wait 전까지만 보존된다.
        try:
            if os.getpgid(self.pid) != self.pid:
                raise RuntimeError('unowned-process-generation')
        except ProcessLookupError:
            if not self.exited():
                raise
        try:
            os.killpg(self.pid, sig)
            self.signals.append(sig.name)
            if self.observation:
                self.observation.record_signal(self.pid, self.pid, sig, 'group')
        except ProcessLookupError:
            if not self.exited() or any(p != self.pid for p in group_members(self.pid)):
                raise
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
            if self.observation:
                self.result['residualTargets'] = self.observation.targets(residual, self.pid)
            if residual or (stop and not self.observation) or not self.exited():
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
                        self.result['groupAbsent'] = not group_members(self.pid) and not (
                            self.observation and self.observation.remaining(self.pid))
                except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as recovery:
                    self.result['errors'].append('recovery:' + type(recovery).__name__ + ':' + str(recovery))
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
        self.info = lib.proc_pidinfo
        self.info.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_uint64, ctypes.c_void_p, ctypes.c_int]
        self.directory = directory
        self.births = {}
        self.products = {}
        self.io = {}
        self.groups = set()
        self.sent = []
        self.signals = []
        self.images = {}
        self.image_changes = []
        self.exiting = {}
        self.departed = {}
        self.errors = []
        self.peak = [0, 0]
        self.process_peak = self.scanner_peak = self.samples = 0
        self.first_scanner_excess = None

    def live_info(self, pid):
        # proc_bsdshortinfo 첫 네 필드는 pid, ppid, pgid, status다.
        # PROC_PIDT_SHORTBSDINFO의 arg=1은 회수 대기(SZOMB)도 조회한다.
        info = (ctypes.c_uint32 * 16)()
        ctypes.set_errno(0)
        size = self.info(pid, 13, 1, info, ctypes.sizeof(info))
        code = ctypes.get_errno()
        if size == ctypes.sizeof(info) and info[0] == pid and info[3]:
            if info[3] != 5:
                return info
            self.departed[pid] = 'zombie'
            return None
        if size == 0 and code == errno.ESRCH:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                self.departed[pid] = 'absent'
                return None
        raise RuntimeError(f'proc_pidinfo pid={pid} birth={self.births.get(pid)} rc={size} errno={code}')

    def measure(self, pid):
        sample = self.Usage()
        ctypes.set_errno(0)
        rc = self.usage(pid, 2, ctypes.byref(sample))
        code = ctypes.get_errno()
        info = self.live_info(pid)
        if info is None and (rc == 0 or code == errno.ESRCH):
            if not rc and sample.values[8] and self.births.get(pid, sample.values[8]) != sample.values[8]:
                self.departed[pid] = 'reused'
            return None
        if rc or not sample.values[8]:
            raise RuntimeError(f'proc_pid_rusage pid={pid} birth={self.births.get(pid)} '
                               f'observed={sample.values[8]} rc={rc} errno={code}')
        return sample.values, info, bytes(sample.uuid)

    def process(self, pid):
        measured = self.measure(pid)
        return None if measured is None else measured[0]

    def targets(self, pids, leader):
        targets = []
        for pid in sorted(pids):
            current = self.measure(pid)
            if current is None:
                targets.append(dict(pid=pid, birth=self.births.get(pid), state=self.departed.get(pid)))
                continue
            sample, info, _ = current
            if self.births.get(pid, sample[8]) != sample[8] or (pid not in self.births and info[2] != leader):
                raise RuntimeError(f'unconfirmed residual pid={pid} birth={sample[8]} pgid={info[2]}')
            self.births[pid] = sample[8]
            targets.append(dict(pid=pid, birth=sample[8], pgid=info[2], ppid=info[1]))
        return dict(at=datetime.now(timezone.utc).isoformat(), processes=targets)

    def record_signal(self, pid, pgid, sig, target):
        self.signals.append(dict(at=datetime.now(timezone.utc).isoformat(), pid=pid, birth=self.births.get(pid),
                                 pgid=pgid, signal=sig.name, target=target))

    def scanner_cost(self, pid, birth, image, charges):
        def charge(reason, *, confirmed=False, path=None, observation=None):
            charges.append(dict(pid=pid, birth=birth, image=image.hex(), path=os.fsdecode(path) if path else None,
                                confirmed=confirmed, reason=reason, exit=observation))
            return 1

        # 경로는 매 표본에서 다시 읽는다. EXEC 플래그는 같은 실행 이미지임을 보장하지 않는다.
        for _ in range(2):
            name = ctypes.create_string_buffer(4096)
            ctypes.set_errno(0)
            rc = self.path(pid, name, len(name))
            code = ctypes.get_errno()
            measured = self.measure(pid)
            if measured is None:
                if rc > 0 and name.value or rc == 0 and code == errno.ESRCH:
                    if rc > 0:
                        self.observe_image(pid, name.value, image)
                    if self.departed.get(pid) == 'reused':
                        raise RuntimeError(f'pid reused during proc_pidpath pid={pid} birth={birth}')
                    if name.value.endswith(b'/gst-plugin-scanner'):
                        return charge('departed-before-recheck', path=name.value, observation=self.departed.get(pid))
                    return 0
                break
            current, info, after = measured
            if current[8] != birth:
                raise RuntimeError(f'pid reused during proc_pidpath pid={pid} birth={birth} observed={current[8]}')
            if rc > 0 and name.value and image == after:
                self.observe_image(pid, name.value, after)
                if name.value.endswith(b'/gst-plugin-scanner'):
                    return charge('verified-image', confirmed=True, path=name.value,
                                  observation=dict(flags=info[8], exitTime=current[9]))
                return 0
            if rc == 0 and code == errno.ESRCH:
                # PROC_FLAG_INEXIT는 아직 살아 있는 세대다. 자원·소유권 및 scanner 한 자리를 계속 점유한다.
                if info[8] & 4 or current[9]:
                    if pid in self.products and self.images[pid][1] != after:
                        raise RuntimeError(f'product image changed on exit pid={pid} birth={birth}')
                    self.exiting[pid] = dict(birth=birth, flags=info[8], exitTime=current[9], rc=rc, errno=code)
                    return charge('exiting-without-path', observation=self.exiting[pid])
            elif rc <= 0 or not name.value:
                break
            # 같은 표본 안에서만 일시적인 경로 소실 또는 exec 경계를 한 번 더 대조한다.
            image = after
        raise RuntimeError(f'proc_pidpath pid={pid} birth={birth} rc={rc} errno={code} image unconfirmed')

    def observe_image(self, pid, path, image):
        current = (os.fsdecode(path), image)
        previous = self.images.get(pid)
        if previous and previous != current:
            self.image_changes.append(dict(pid=pid, birth=self.births[pid], before=previous[0], after=current[0],
                                           beforeUuid=previous[1].hex(), afterUuid=image.hex()))
            if pid in self.products:
                raise RuntimeError(f'product image changed pid={pid} birth={self.births[pid]}')
        self.images[pid] = current
        if path.endswith(b'/media_server'):
            self.products[pid] = current[0]

    def remaining(self, leader, *, live_only=False):
        result = []
        for pid, birth in self.births.items():
            if pid == leader:
                continue
            sample = self.process(pid)
            # 그룹 밖의 회수 대기도 반환 확인을 막되 신호·실행 이미지 조회 대상에는 넣지 않는다.
            if sample is not None and sample[8] == birth:
                result.append(pid)
            elif not live_only and sample is None and self.departed.get(pid) == 'zombie':
                result.append(pid)
        return result

    def signal_detached(self, leader, sig):
        for pid in self.remaining(leader, live_only=True):
            try:
                group = os.getpgid(pid)
                if group != leader:
                    sample = self.process(pid)
                    if sample is not None and sample[8] == self.births[pid]:
                        os.kill(pid, sig)
                        self.sent.append([pid, sig.name])
                        self.record_signal(pid, group, sig, 'detached')
            except ProcessLookupError:
                sample = self.process(pid)
                if sample is not None and sample[8] == self.births[pid]:
                    raise

    def host_limit(self):
        pressure = subprocess.check_output(
            ['/usr/sbin/sysctl', '-n', 'kern.memorystatus_vm_pressure_level'], text=True, timeout=2)
        return int(pressure) != 1 or shutil.disk_usage(self.directory).free < 24 << 30

    def record_error(self, stage, leader, error):
        self.errors.append(dict(stage=stage, leader=leader, birth=self.births.get(leader),
                                error=type(error).__name__, detail=str(error)[:512],
                                errno=getattr(error, 'errno', None), rc=getattr(error, 'returncode', None)))

    def sample(self, leader):
        table = subprocess.check_output(['/bin/ps','-axo','pid=,ppid=,pgid=,stat='], text=True, timeout=3)
        if not table.strip():
            raise RuntimeError('process table unavailable')
        children, groups, parents = {}, {}, {}
        for row in table.splitlines():
            pid, parent, group, status = row.split()
            pid, parent, group = map(int, (pid, parent, group))
            if not status.startswith('Z'):
                children.setdefault(parent, []).append(pid)
                groups[pid] = group
                parents[pid] = parent
        # 표를 읽은 직후 부모가 종료돼도 표에 있던 자손과 세션 그룹을 추적한다.
        todo = [*(p for p, g in groups.items() if g == leader), *self.remaining(leader, live_only=True), leader]
        seen = set()
        charges = []
        rss = footprint = scanners = 0
        while todo:
            pid = todo.pop()
            if pid in seen:
                continue
            seen.add(pid)
            todo.extend(children.get(pid, ()))
            if pid not in groups:
                if self.process(pid) is not None:
                    raise RuntimeError(f'live pid={pid} birth={self.births.get(pid)} missing from ps')
                continue
            measured = self.measure(pid)
            if measured is None:
                continue
            sample, info, image = measured
            birth = sample[8]
            if pid not in self.births and info[2] != leader:
                parent = self.process(info[1]) if info[1] in self.births else None
                if parent is None or parent[8] != self.births[info[1]]:
                    # ps와 proc 사이에 그룹 리더가 종료된 경우만 같은 표본에서 소실 여부를 재확인한다.
                    # 살아 있거나 회수 대기인 고아, 세대·그룹 변경에는 소유권을 부여하지 않는다.
                    former = parents[pid]
                    if (info[1] == 1 and former == info[2] == groups[pid] and former in seen
                            and self.departed.get(former) == 'absent' and self.process(former) is None
                            and self.departed.get(former) == 'absent' and self.process(pid) is None
                            and self.departed.get(pid) == 'absent'):
                        continue
                    raise RuntimeError(f'unconfirmed descendant pid={pid} birth={birth} ppid={info[1]} '
                                       f'pgid={info[2]} ps_ppid={former} ps_pgid={groups[pid]}')
            if self.births.setdefault(pid, birth) != birth:
                raise RuntimeError(f'pid reused pid={pid} birth={self.births[pid]} observed={birth}')
            rss += sample[6]
            footprint += sample[7]
            self.groups.add(info[2])
            self.io[pid] = (sample[16], sample[17])
            scanners += self.scanner_cost(pid, birth, image, charges)
            if scanners > 2 and self.first_scanner_excess is None:
                confirmed = sum(row['confirmed'] for row in charges)
                self.first_scanner_excess = dict(sample=self.samples + 1, at=datetime.now(timezone.utc).isoformat(),
                    confirmed=confirmed, unknown=scanners - confirmed, total=scanners, processes=list(charges))
        if self.first_scanner_excess and self.first_scanner_excess['sample'] == self.samples + 1:
            confirmed = sum(row['confirmed'] for row in charges)
            self.first_scanner_excess.update(confirmed=confirmed, unknown=scanners - confirmed,
                                             total=scanners, processes=charges)
        self.samples += 1
        self.peak = [max(self.peak[0], rss), max(self.peak[1], footprint)]
        self.scanner_peak = max(scanners, self.scanner_peak)
        self.process_peak = max(len(seen), self.process_peak)
        return (max(self.peak) >= 8 << 30 or self.scanner_peak > 2 or self.process_peak >= 128)

    def measurement(self):
        return {'births': self.births, 'products': self.products, 'pgids': sorted(self.groups), 'sent': self.sent,
                'observerErrors': self.errors, 'samples': self.samples, 'signalTargets': self.signals,
                'exiting': self.exiting, 'departed': self.departed, 'imageChanges': self.image_changes,
                'sampledDiskBytes': [sum(row[i] for row in self.io.values()) for i in (0,1)],
                'observedRSSAndFootprintPeak': self.peak, 'observedScannerPeak': self.scanner_peak,
                'observedProcessPeak': self.process_peak, 'firstScannerExcess': self.first_scanner_excess}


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
    if 'recoveryMedia' in summary:
        media = summary['recoveryMedia']
        if (summary['mode'] != 'recovery' or media['case'] != name or media['decoded'] != 72
                or len(media['frames']) != 4):
            raise ValueError('event-post-recovery-context')
        earlier, first, second, later = media['frames']
        if (not 1 <= earlier['frame'] < first['frame'] < second['frame'] < later['frame'] <= 72
                or earlier['sha256'] == later['sha256'] or first['sha256'] == second['sha256']
                or not earlier['savedMs'] < first['savedMs'] < second['savedMs'] < later['savedMs']):
            raise ValueError('event-post-recovery-progress')
        for point in media['frames']:
            raw = pinned(directory / 'media' / f"{point['frame']:03d}.jpg")
            if (len(raw) != point['bytes'] or hashlib.sha256(raw).hexdigest() != point['sha256']
                    or not raw.startswith(b'\xff\xd8') or not raw.endswith(b'\xff\xd9')):
                raise ValueError('event-post-recovery-frame')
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
    if re.fullmatch(r'soak-[1-9][0-9]*-event-post-recovery', name):
        reply = responses.get(json.loads(deliveries[0]['body'])['eventId'], {})
        if ('recoveryMedia' not in summary or reply.get('httpStatus') != 500
                or not earlier['savedMs'] < deliveries[0]['receivedMs'] < first['savedMs']
                or not second['savedMs'] <= reply.get('sentMs', -1) < later['savedMs']
                or later['savedMs'] <= max(row['receivedMs'] for row in deliveries)
                or reply.get('heldFrames') != [{k: row[k] for k in ('frame','savedMs','sha256')}
                                                for row in (first, second)]):
            raise ValueError('event-post-recovery-held-frames')
    # 수신 순서와 원본의 source·규칙·객체를 실제 dispatch와 다시 결속한다.
    # 느린 큐에서 아직 응답하지 않은 수신 건에 성공 상태를 채우지 않는다.
    seen = set()
    # 발급 번호는 억제나 queue drop으로 비연속일 수 있다. 실제 접수·벡터 위치와 수신 순서를 대조한다.
    if requests != [generation.group(1)+'-dispatch-'+str(i+1) for i in range(len(recorded))]:
        raise ValueError('event-post-dispatch-order')
    frontier = -1
    for request in requests:
        meta = recorded[request][0]
        if not frontier < meta['startedMs'] <= meta['endedMs']:
            raise ValueError('event-post-dispatch-window')
        frontier = meta['endedMs']
    previous = (0, 0)
    last_sequence = 0
    for ordinal, (wire, receipt) in enumerate(zip(deliveries, binding['receipts']), 1):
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
        identity = re.fullmatch(r'evt_([0-9]+)_([1-9][0-9]*)', event)
        if (not identity or identity[1] != str(body['timestampMs']) or int(identity[2]) <= last_sequence
                or type(receipt.get('receivedOrdinal')) is not int or receipt['receivedOrdinal'] != ordinal
                or type(receipt.get('eventIndex')) is not int or body['timestampMs'] > wire['receivedMs']):
            raise ValueError('event-post-admission-order')
        last_sequence = int(identity[2])
        matches = []
        for request, (meta, payload) in recorded.items():
            result = payload['result']
            if (meta['startedMs'] <= body['timestampMs'] <= meta['endedMs']
                    and (source['key'], source['clientId'], source['pts']) ==
                    (result['sourceKey'], result['context']['clientId'], result['pts'])):
                for index, e in enumerate(payload['events'], 1):
                    if (str(e['ruleId']) == receipt['ruleId']
                            and (e['object']['trackId'], e['object']['classId'], e['object']['label']) ==
                            (obj['trackId'], obj['classId'], obj['class'])
                            and e['action']['post']['url'].endswith(wire['path'])):
                        matches.append((requests.index(request)+1, index))
        if (len(matches) != 1 or matches[0][1] != receipt['eventIndex']
                or receipt['requestIds'] != [requests[matches[0][0]-1]]):
            raise ValueError('event-post-unbound-delivery')
        if matches[0] <= previous:
            raise ValueError('event-post-admission-order')
        previous = matches[0]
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
            if check.get('id') == 'v230-vlm-opt-in-operational-evidence':
                # 두 자식 명령의 실제 stdout, 최초 exit와 신호가 기록된 기존 보고서를 함께 봉인한다.
                retain(Path(check['logPath']).parent / 'vlm-operational.json')
            if check.get('id') == 'v390-review4-lab-core-api':
                # 자식 임시 디렉터리의 정리와 무관하게 수신 한도 검사 원문을 같은 실행에 봉인한다.
                retain(run.output / 'managed-metadata-originals.json')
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
                if name.endswith('-va-events'):
                    screens = item['observed'].get('cycle', {}).get('screens')
                    if screens is not None or 'durationScreens' in summary:
                        if (not isinstance(screens, dict) or screens.get('invocation') != run.id
                                or screens.get('iteration') != int(name.split('-')[1])
                                or not isinstance(screens.get('features'), dict) or not screens['features']):
                            raise ValueError('invalid-step-screen-ownership')
                        for owner, sample in screens['features'].items():
                            if not re.fullmatch(r'SRC-00[2-5]|VMS-[A-Z]+(?:-[A-Z]+)*', owner):
                                raise ValueError('invalid-step-screen-owner')
                            original = file.with_name(name+'-'+owner+'.json')
                            if retain(original) != sample.get('rawSha256'):
                                raise ValueError('step-screen-original-drift')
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


RECORDING_COMMANDS = {
    'recording': ['scripts/internal/run_recording_ui_acceptance.mjs','--all','--output-dir'],
    'v420-search': ['scripts/internal/run_recording_search_ui_acceptance.mjs'],
}


METADATA_DIAGNOSTIC = 'webrtc-va-metadata'
SCREEN_DIAGNOSTIC = 'duration-screens'
WHEP_DIAGNOSTIC = 'src-004'
MEDIA_DIAGNOSTICS = {METADATA_DIAGNOSTIC, 'safe-029'}
DURATION_SCREENS = ['VMS-INTEGRATIONS','VMS-CLIENT-DASHBOARD','VMS-EVIDENCE','VMS-REVIEW','VMS-EVENTS',
                    'VMS-CHANNELS','VMS-RULES','VMS-LIVE','VMS-OPS-DASHBOARD','VMS-TIMELINE','VMS-SEARCH',
                    'VMS-SEARCH-DETAIL','SRC-002','SRC-003','SRC-004','SRC-005']


# 독립 재현은 대상과 증거가 서로 다른 일곱 묶음으로 고정한다. 공식 실행에는 연결하지 않는다.
USER_PATHS = {'user-'+key for key in ('media','cameras','people','rules','incidents','dashboard','access')}
SCREEN_SELECTIONS = {SCREEN_DIAGNOSTIC: DURATION_SCREENS, WHEP_DIAGNOSTIC: ['SRC-004'],
                     **{key:[key] for key in USER_PATHS}}


def focused_scope(plan, grant, feature, baseline, mode, plan_digest, approval_digest, scope=None):
    # 공식 120분 전용 승인을 포함한 범위는 집중 예약 전에 차단한다.
    if (scope or {}).get('approval120') is not None:
        raise ValueError('mixed focused and official ownership')
    modes = grant['media'] + grant['browser'] + list(grant['conditional'])
    inherited = grant.get('inheritedFocused', [])
    # scope 자체는 예약 직전 focusedPlan의 resolveValidationScope가 최초 원본으로 검증한다.
    selected = set((scope or {}).get('inherit', []))
    expected = [key for run in (scope or {}).get('evidence', []) if 'campaign' in run
                for key in run['claimIds'] if key not in ('actual-ui', 'cleanMacOS', 'cleanLinux')
                and run['runId'] + '/' + key in selected]
    if not isinstance(inherited, list) or sorted(inherited) != sorted(expected):
        raise ValueError('inherited focused selection differs from approved scope')
    if (not isinstance(inherited, list) or len(inherited) != len(set(inherited))
            or set(inherited).intersection(modes) or set(inherited).intersection(plan['order'])
            or 'v420-search' in inherited and 'searchReference' in grant):
        raise ValueError('inherited evidence cannot also be reserved or cited')
    if 'searchReference' in grant and 'v420-search' in modes:
        raise ValueError('search cannot be both reserved and cited')
    if set(modes).intersection(MEDIA_DIAGNOSTICS | set(SCREEN_SELECTIONS)) and (
            modes != [mode] or grant.get('kind') != 'diagnostic'
            or (grant['conditional'] != {mode:SCREEN_SELECTIONS[mode]} if mode in SCREEN_SELECTIONS else grant['media'] != modes)
            or grant.get('diagnostic') is None or 'reuse.json' in plan['tools']
            or 'searchReference' in grant or 'stabilizationInvocation' in grant
            or feature['officialExecutions'] != grant['official'][0]):
        raise ValueError('metadata requires one independent diagnostic')
    if mode in USER_PATHS and (not re.fullmatch('[0-9a-f]{64}',plan['tools'].get('paths.json',''))
            or grant.get('userPaths') != plan['tools']['paths.json'] or inherited or selected
            or grant['limits'].get('screenSeconds') != 900):
        raise ValueError('independent user path scope differs')
    limits = grant.get('limits', {})
    stabilization = grant.get('stabilizationInvocation')
    if stabilization is not None and (not isinstance(stabilization, str) or not re.fullmatch(r'[a-f0-9]{32}', stabilization)):
        raise ValueError('invalid approved stabilization invocation')
    if set(modes).intersection(RECORDING_COMMANDS) and (stabilization is None or limits.get('recordingSeconds') != 3600):
        raise ValueError('recording requires an approved stabilization invocation and dedicated time limit')
    initial, cap = grant['focused']
    consumed = baseline['executions']['L2']
    source = {'commit':plan['commit'], 'tree':plan['tree']}
    history = baseline['finalAcceptanceFocused']
    if history != feature['finalAcceptanceFocused']:
        raise ValueError('focused ledgers differ')
    counts = [row['cumulative'] for row in history]
    if (any(type(number) is not int or not 0 < number <= consumed for number in counts)
            or counts != sorted(set(counts)) or any(row['cleanup'] != 'returned' or row.get('resourceHold') for row in history)):
        raise ValueError('focused history has an unreturned or invalid reservation')
    current = [row for row in history if row['cumulative'] > initial]
    previous = [row for row in history if row['cumulative'] <= initial and row['source'] == source]
    approved_official = grant['official'][0]
    official = feature['officialExecutions']
    # 처음에는 승인 당시 두 원장을 확인한다. 이어서 동일 승인 구간을 확인할 때는 최초 예약의 공식 누계를 사용한다.
    start_official = current[0].get('officialAtReservation', official) if current else official
    if (source != {'commit':grant['candidate'], 'tree':grant['tree']} or grant['noRetry'] is not True
            or not set(grant['media']).issubset({'ops-source-registry-api','storage-contracts-with-440',*MEDIA_DIAGNOSTICS})
            or not set(grant['conditional']).issubset({'response-impact',*SCREEN_SELECTIONS})
            or plan['order'] != modes or len(modes) != len(set(modes)) or mode not in modes
            or limits.get('browserSeconds', 180) != 180
            or [initial, cap] != [plan['priorL2'], plan['maxL2']]
            or not initial <= consumed < cap or cap - initial != len(modes)
            or plan['official'] != 0 or grant['official'] != [start_official] * 2 or official < approved_official
            or feature.get('ownedRun') or feature.get('resourceHold') or feature.get('hold')
            or baseline.get('processOwnership') != [] or baseline.get('resourceHold')
            or [row['cumulative'] for row in current] != list(range(initial + 1, consumed + 1))
            or [row['mode'] for row in current] != modes[:len(current)]
            or any(row['source'] != source or row['plan'] != plan_digest or row['approval'] != approval_digest
                   for row in current)
            or any(row['mode'] in modes for row in previous)
            or mode != modes[consumed-initial]):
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


def recording_build(root, execution, feature, measured, tools, selected, invocation):
    """안정화 종료 원본과 승인 시 보존한 Full Profile 영수증을 전용 실행 전후에 대조한다."""
    area = root/'.media_server.test'
    rows = feature['acceptanceRuns']
    matches = [row for row in rows if row['area'] == 'stabilization' and row.get('invocation') == invocation]
    if len(matches) != 1 or not matches[0].get('evidence'):
        raise ValueError('approved stabilization invocation has no unique original outcome')
    row, = matches
    proof = row['evidence']
    outcome = Path(proof['path'])
    if (not row['approval'] or not row['ended'] or row['head'] != measured['source']['commit']
            or row['tree'] != measured['source']['tree']
            or row['ref'] != measured['ref'] or row['cleanup'] != 'returned'
            or row['status'] not in ('collected', 'failed') or row['status'] != proof['status']
            or row['invocation'] != proof['invocation'] or not proof['sourceVerified']
            or execution['execution_evidence'](outcome,area,row,rows) != proof):
        raise ValueError('focused recording requires the original returned stabilization invocation')
    if proof['cleanup'] != 'returned':
        recovery = row['cleanupProof']
        if execution['recovered_cleanup'](area/recovery['path'],area,row,proof) != recovery:
            raise ValueError('stabilization recovery differs')
    seal_file = execution['timestamped_file'](outcome.parent/'official-product-seal.json', area, row)
    seal, pin = execution['read_record'](seal_file)
    build = root/'build-gst-onnx'
    identity, _ = execution['read_record'](outcome.parent/'identity.json')
    summary, digest = execution['read_record'](Path(identity['output'])/'summary.json')
    stage, = [item for item in summary['stages'] if item['id'] == 'build']
    binding = stage['details']['uiBuildBinding']
    if (tools.get(seal_file.name) != pin or seal['invocation'] != row['invocation']
            or digest != proof['summarySha256'] or stage['status'] != 'PASS' or stage['exitCode'] != 0
            or stage['details']['officialBuildProfileSha256'] != tools.get('official-build-profile.json')
            or binding['sourceCommitSha'] != row['head'] or binding['buildSha256'] != measured['binary']
            or binding['buildPath'] != measured['product']
            or measured['product'] != str(build/'media_server')
            or any(tools.get(name) != value[0] for name,value in seal['receipts'].items())):
        raise ValueError('focused recording approval differs from stabilization build')
    # 기존 소비 경로만 호출한다. produce는 집중 실행에서 허용하지 않는다.
    code = (
        'import json,runpy,sys; from pathlib import Path; '
        'owner=runpy.run_path("test/vms/official_build_owner.py"); '
        'owner["check_seal"](json.loads(Path(sys.argv[1]).read_bytes()),sys.argv[2]); '
        'runpy.run_path("test/vms/official_build_profile.py")["check"]('
        '"consume",owner["ROOT"],owner["BUILD"],Path(sys.argv[3]))'
    )
    subprocess.run([sys.executable,'-IB','-c',code,str(seal_file),row['invocation'],measured['prefix']],
                   cwd=root,env=selected,check=True,timeout=120)
    return dict(productPath=measured['product'], buildInvocation=row['invocation'], sealSha256=pin)


def compare_focused_inputs(root, build, prefix, official_file, diagnostic=False):
    # 공식 snapshot의 ns 정수를 Python에서 직접 읽고 격리 위치와 소유 inode만 대조 위치에서 얻는다.
    profile = runpy.run_path(str(root/'test/vms/official_build_profile.py'))
    approved = json.loads(official_file.read_bytes())
    directory = owned_dir(build).stat()
    expected = dict(approved, buildDirectory=str(build), buildIdentity=[directory.st_dev, directory.st_ino])
    actual = profile['input_snapshot'](root, build, prefix, expected)
    if diagnostic:
        # 원래 프로필은 불변이다. 두 후보의 관계는 계획에서 검증하고 현재 경로·소유권과 빌드 산출물을 재측정한다.
        if (approved != expected or approved != profile['read_receipt'](build,'inputs')
                or actual['source']['trackedDiffSha256'] != hashlib.sha256(b'').hexdigest()):
            raise ValueError('diagnostic build provenance differs')
        expected['source'] = dict(approved['source'], **{key:actual['source'][key] for key in ('commit','tree')})
        graph, objects = profile['configured_snapshot'](root, build, approved)
        configured = profile['read_receipt'](build,'configured')
        products = {path.name:profile['measure'](path) for path in profile['product_paths'](root, build, objects)}
        if (configured != dict(graph, schema=profile['SCHEMA'], inputsSha256=profile['sha256'](official_file))
                or profile['read_receipt'](build,'built') != dict(schema=profile['SCHEMA'], products=products,
                    configuredSha256=profile['sha256'](profile['receipt_path'](build,'configured')))):
            raise ValueError('diagnostic configured graph or product differs')
    if actual != expected:
        raise ValueError('focused SDK, model or fixture identity differs')


def recording_results(mode, output, status, source, measured, pins, restarts=()):
    """전용 결과의 전체 선택과 실제 보존 파일을 대조한다. 관측 수는 UI 인수 판정과 구별한다."""
    search = mode == 'v420-search'
    result = json.loads((output/'results.json').read_bytes())
    origin = json.loads((output/'provenance.json').read_bytes())
    demand = json.loads((output.parent/'campaign-demand.json').read_bytes())
    actions = demand['search'] if search else [item['id'] for item in demand['recording']]
    results = result['results']
    counts = Counter(item['status'] for item in results)
    if (origin['head' if search else 'sourceCommit'] != source['commit']
            or origin['productSha256' if search else 'productHash'] != measured['binary']
            or origin['runnerSha256' if search else 'runnerHash'] != measured['runner']
            or origin['actionManifestSha256'] != measured['manifest']
            or origin['evidenceMode'] != 'qualified-native-automation' or origin['manualIntervention'] is not False
            or result['browserClosed'] is not True or result['visualReviewRequired'] is not True
            or result['uiFulltestPass'] is not False or [item['id'] for item in results] != actions
            or set(counts) - {'pass','fail','notRun'} or any(result[k] != counts[k] for k in ('pass','fail','notRun'))
            or not status and (result['failure'] is not None or counts['pass'] != len(actions))):
        raise ValueError('recording selection, outcome, browser return or provenance differs')
    if search:
        if (result['selectedActions'] != actions or result['excludedActions'] != []
                or any(result[k] for k in ('c03Observe','m03Only','m03Diagnostic'))
                or origin['selectionMode'] != 'existing-default' or origin['patchSha256'] != hashlib.sha256(b'').hexdigest()):
            raise ValueError('search requires the full unmodified selection')
        # 성공한 검색 조작이 보고한 재기동과 제품 준비 로그는 같은 종료·다음 PID를 가리켜야 한다.
        mutations = {'C02-restart':'restart','L01-add-restart':'add','M03-capacity':'capacity'}
        if [item['action'] for item in restarts] != list(mutations.values())[:len(restarts)]:
            raise ValueError('search restart order differs')
        for item in results:
            if item['id'] not in mutations or item['status'] != 'pass':
                continue
            lifecycle = item['observation']['lifecycle']
            expected = dict(action=mutations[item['id']],previousStop=lifecycle['previousStop'],
                            pid=lifecycle['readiness']['pid'],ready=True)
            if (expected not in restarts or lifecycle['action'] != expected['action']
                    or lifecycle['ready'] is not True or lifecycle['readinessContractPassed'] is not True):
                raise ValueError('search action lacks its observed restart')
        artifacts = json.loads((output/'artifacts.json').read_bytes())
        index = 'artifacts.json'
    else:
        if result['mode'] != '--all' or [{k:r[k] for k in ('id','feature','title')} for r in results] != demand['recording']:
            raise ValueError('recording requires the full selection')
        artifacts, index = result['artifacts'], 'results.json'
    names = {item['path'] for item in artifacts}
    required = {'trace.json','network.json','seed-oracle.json','server-log.txt','provenance.json',
                'screenshots.json' if search else 'media.json', 'console.json' if search else 'browser-console.json'}
    if (len(names) != len(artifacts) or not required <= names or names != {p.name for p in output.iterdir()} - {index}
            or any(pins[mode+'/'+a['path']] != a['sha256'] or (output/a['path']).stat().st_size != a['bytes']
                   for a in artifacts)):
        raise ValueError('recording originals missing or changed')
    return {key:counts[key] for key in ('pass','fail','notRun')}


def recording_return(mode, output, log, status, source, measured, temporary, observation, pins):
    """검색 재기동을 포함해 모든 세대가 관측한 실행 파일로 시작하고 정상 반환했는지 확인한다."""
    lines = log.read_bytes().splitlines()
    cleanup, = [json.loads(line.removeprefix(b'[cleanup] PASS ')) for line in lines if line.startswith(b'[cleanup] PASS ')]
    state = Path(cleanup['root'])
    process = cleanup['process']
    ports = [p['port'] for p in cleanup['ports']]
    kinds = [p['kind'] for p in cleanup['ports']]
    if (state.parent != temporary or not state.name.startswith('media-server-v410-s06-')
            or cleanup['rootAbsent'] is not True or cleanup['uiUdpClosed'] is not True or cleanup['failureCount']
            or process['graceful'] is not True or process['signalCode'] is not None
            or kinds != ['rtsp','http'][:len(ports)] or len(ports) != len(set(ports))
            or not all(p['closed'] is True and p['evidence']=='ECONNREFUSED' and 0 < p['port'] <= 65535 for p in cleanup['ports'])):
        raise ValueError('recording cleanup not confirmed')
    events = [json.loads(line.removeprefix(b'[ui-readiness] ')) for line in lines if line.startswith(b'[ui-readiness] ')]
    restarts = [json.loads(line.removeprefix(b'[ui-search-restart] ')) for line in lines if line.startswith(b'[ui-search-restart] ')]
    if (status and cleanup.get('uiDriverEntered') is False and not restarts and not any(output.iterdir())
            and cleanup.get('uiStage') in ('seed','spawn','ready','bootstrap','ice','source','proxy')):
        # UI driver 이전 실패는 실제 미실행으로 남긴다. 기동한 제품에는 아래와 동일한 종료 대조가 필요하다.
        demand = json.loads((output.parent/'campaign-demand.json').read_bytes())
        count = len(demand['recording' if mode == 'recording' else 'search'])
        details = dict(resultCounts={'pass':0,'fail':0,'notRun':count}, preparationFailure=cleanup['uiStage'])
        if (process.get('notStarted') is True and process['pid'] is None and process['exitCode'] is None
                and cleanup['uiStage'] == 'seed' and not events and not restarts and not observation.products):
            return [state], ports, details
    else:
        if cleanup.get('uiDriverEntered') is not True:
            raise ValueError('recording driver entry not confirmed')
        details = dict(resultCounts=recording_results(mode,output,status,source,measured,pins,restarts), visualReviewRequired=True)
    sequence = [e for e in events if e['kind'] in ('spawn-request','spawned','exit')]
    pids = []
    for offset in range(0,len(sequence),3):
        request, start, end = sequence[offset:offset+3]
        pid = start['pid']
        if ([e['kind'] for e in (request,start,end)] != ['spawn-request','spawned','exit']
                or any(e['epoch'] != len(pids)+1 for e in (request,start,end))
                or [request['rtspPort'],request['httpPort']] != ports or request['productHash'] != measured['binary']
                or request['environmentHash'] != sequence[0]['environmentHash'] or pid != end['pid'] or pid in pids
                or not observation.births.get(pid) or observation.products.get(pid) != measured['product']
                or end['exitCode'] != 0 or end['signalCode'] is not None):
            raise ValueError('recording product generation or shutdown differs')
        pids.append(pid)
    if not pids or pids[-1] != process['pid'] or process['exitCode'] != 0 or set(pids) != set(observation.products) or len(ports) != 2:
        raise ValueError('recording product or port ownership differs')
    if (mode == 'recording' and (restarts or len(pids) != 1) or len(restarts) > len(pids)-1
            or not status and len(restarts) != len(pids)-1):
        raise ValueError('unexpected product restart')
    for index, restart in enumerate(restarts):
        if (restart['pid'] != pids[index+1] or restart['ready'] is not True
                or restart['previousStop'] != dict(pid=pids[index],exited=True,forced=False,exitCode=0,signalCode=None)):
            raise ValueError('search restart differs from observed generations')
    return [state], ports, dict(details, productPids=pids)


def replay_focused(private, source, grant_pin, plan_pin, bindings, visual, selected=None):
    """예약시 최초 파일, 최종 반환 원장과 당시의 고정 원본을 재대조한다. 예약/실행 없음."""
    from types import SimpleNamespace
    private = Path(private)
    if private.resolve(strict=True) != private:
        raise ValueError('foreign focused root')

    def original(name, pin):
        file = private/name
        if (not name or Path(name).is_absolute() or '..' in Path(name).parts
                or file.resolve(strict=True) != file or not file.is_file()):
            raise ValueError('foreign focused artifact')
        data = file.read_bytes()
        if hashlib.sha256(data).hexdigest() != pin:
            raise ValueError('changed focused artifact: ' + name)
        return data

    grant = json.loads(original('approval.json', grant_pin))
    plan = json.loads(original('aux-plan.json', plan_pin))
    modes = plan['order']
    if (not modes or len(set(modes)) != len(modes) or set(bindings) != set(modes)
            or modes != grant['browser'] or grant['candidate'] != source['commit']
            or grant['tree'] != source['tree'] or plan['approvalSha256'] != grant_pin
            or any(plan[k] != v for k, v in source.items()) or plan['priorL2'] != grant['focused'][0]
            or plan['maxL2'] != grant['focused'][1] or plan['maxL2'] < plan['priorL2'] + len(modes)):
        raise ValueError('different original focused approval or plan')
    wanted = set(modes if selected is None else selected)
    if not wanted or not wanted.issubset(modes):
        raise ValueError('missing focused mode')
    tools = plan['tools']
    for name, pin in tools.items():
        original(name, pin)
    environment = json.loads(original('official-env.json', tools['official-env.json']))
    chrome = environment['browser']
    cfg = environment['environment']
    resolve = ('import {resolvePlaywrightModule,resolveNativeBrowserExecutable} from "./scripts/internal/v390_ui_native_adapter.mjs";'
               'const {moduleVersion,modulePath}=resolvePlaywrightModule();'
               'console.log(JSON.stringify({moduleVersion,modulePath,browser:resolveNativeBrowserExecutable()}));')
    current = json.loads(subprocess.check_output(['node','--input-type=module','-e',resolve],
                        cwd=Path(__file__).resolve().parents[2]))
    if (current['browser'] != chrome['path'] or current['moduleVersion'] == 'unknown'
            or any(os.environ.get(key, cfg[key]) != cfg[key] for key in cfg)
            or not all(Path(cfg[key]).is_dir() for key in ('SDKROOT','DEVELOPER_DIR','MEDIA_SERVER_NATIVE_MEMORY_PREFIX'))):
        raise ValueError('different focused environment')
    with Path(current['browser']).open('rb') as raw:
        if hashlib.file_digest(raw, 'sha256').hexdigest() != chrome['sha256']:
            raise ValueError('different focused browser')
    package = hashlib.sha256((Path(current['modulePath'])/'package.json').read_bytes()).hexdigest()
    platform = sys.platform + ' ' + os.uname().release + ' ' + os.uname().machine
    build = json.loads(original('official-build-inputs.json', tools['official-build-inputs.json']))
    if any(build['source'][k] != v for k, v in source.items()):
        raise ValueError('different original build')
    for group in ('sdk', 'models', 'fixtures'):
        if not build[group]:
            raise ValueError('empty official inputs')
        for entry in build[group].values():
            file = Path(entry['path'])
            if file.stat().st_size != entry['size'] or hashlib.sha256(file.read_bytes()).hexdigest() != entry['sha256']:
                raise ValueError('different official input: '+group)
    ledger = json.loads((private.parent/'feature-run.json').read_bytes())
    history = ledger['finalAcceptanceFocused']
    visual_bytes = original(visual['file'], visual['sha256']) if wanted.intersection(RECORDING_COMMANDS) else b''
    seen = set()
    for index, mode in enumerate(modes, plan['priorL2']+1):
        if mode not in wanted:
            continue
        ref = bindings[mode]
        row, = (item for item in history if item['cumulative'] == index)
        initial = json.loads(original(mode+'-reservation.json', ref['reservation']))['row']
        if (initial['state'] != 'reserved-start' or row['state'] != 'observed'
                or any(row[k] != v for k, v in initial.items() if k != 'state')
                or row['mode'] != mode or row['source'] != source or row['buildSource'] != source
                or row['output'] != str(private/mode) or row['owner'] != str(private/(mode+'-owner.json'))
                or row['plan'] != plan_pin or row['approval'] != grant_pin or row['kind'] != 'verification'
                or row['cleanup'] != 'returned' or row['exit'] != 0 or row['result'] != 'success'
                or row.get('firstFailure') or row.get('resourceHold') or row['map'] != ref['map']
                or datetime.fromisoformat(row['startedAt']) >= datetime.fromisoformat(row['finishedAt'])):
            raise ValueError('different focused reservation or failed return: '+mode)
        pins = json.loads(original(mode+'-map.json', row['map']))
        for file, pin in pins.items():
            original(file, pin)
        def artifact(suffix):
            name = mode + suffix
            return json.loads(original(name, pins[name]))
        host, owner = artifact('-host.json'), artifact('-owner.json')
        cleanup = host['cleanup']
        if (owner['candidate'] != source['commit'] or host['candidate'] != source['commit']
                or host['command'] != owner['command'] or host['exit'] != 0 or host['reason'] != 'success'
                or any(host[k] for k in ('sent','requestedSignals','residual','observerErrors'))
                or not host['writersDrained'] or cleanup['pid'] != owner['pid'] or cleanup['pgid'] != owner['pid']
                or not cleanup['groupAbsent'] or cleanup['exitCode'] or cleanup['errors']
                or cleanup['signals'] or cleanup['residualAtFinish']):
            raise ValueError('different original focused supervisor')
        measured = json.loads(original(mode+'-check.json', ref['check']))
        if (measured['binary'] != row['binarySha256'] or measured['platform'] != platform or
                any(measured[key] != row[key] for key in ('source','buildSource','mode','cumulative','sdk','platform'))):
            raise ValueError('different focused run check')
        if mode in RECORDING_COMMANDS:
            if artifact('/provenance.json')['moduleVersion'] != current['moduleVersion']:
                raise ValueError('different dedicated Playwright')
            seal = json.loads(original('official-product-seal.json', row['sealSha256']))
            if (row['map'].encode() not in visual_bytes or measured['sealSha256'] != row['sealSha256']
                    or row['sealSha256'] != tools['official-product-seal.json']
                    or row['buildInvocation'] != grant['stabilizationInvocation']
                    or row['buildInvocation'] != measured['buildInvocation'] or row['buildInvocation'] != seal['invocation']
                    or measured['binary'] != row['binarySha256'] or measured['sdk'] != row['sdk']
                    or measured['source'] != source or measured['mode'] != mode
                    or any(info[0] != tools[file] for file, info in seal['receipts'].items())):
                raise ValueError('unbound dedicated visual review or build')
            observation = SimpleNamespace(**{k:{int(pid):v for pid,v in host[k].items()} for k in ('births','products')})
            log = private/(mode+'-launcher.log')
            original(log.name, pins[log.name])
            marker, = [json.loads(line[len(b'[cleanup] PASS '):]) for line in log.read_bytes().splitlines()
                       if line.startswith(b'[cleanup] PASS ')]
            _, ports, details = recording_return(mode, private/mode, log, 0, source, measured,
                                                 Path(marker['root']).parent, observation, pins)
            if row['ports'] != ports or any(row[k] != v for k,v in details.items()):
                raise ValueError('different dedicated result or return')
        else:
            invocation = row['invocation']
            config = artifact('/VMS-BUNDLE/'+invocation+'/configuration.json')
            if (config['playwrightVersion'] != current['moduleVersion'] or config['playwrightPackageSha256'] != package
                    or config['browserExecutableSha256'] != chrome['sha256']):
                raise ValueError('different focused browser inputs')
            identity = artifact('/VMS-BUNDLE/'+invocation+'/identity.json')
            outcome, = host['ownerOutcomes']
            if (identity['id'] != invocation or invocation in seen or identity['pid'] != outcome['pid']
                    or any(identity[k] != v for k,v in source.items()) or not outcome['groupAbsent']
                    or outcome['exitCode'] or outcome['errors'] or outcome['signals'] or outcome['residualAtFinish']):
                raise ValueError('different browser invocation or owner')
            seen.add(invocation)
    return [mode for mode in modes if mode in wanted]


def recording_search_reference(root, history, reference, measured, inputs, environment, actions, env):
    """전용 검색의 원래 귀속을 유지한다. 현행 Ops 검색·녹화나 공식 UI 영수증으로 바꾸지 않는다."""
    from types import SimpleNamespace
    mode = 'v420-search'
    row, = (item for item in history if item['cumulative'] == reference['cumulative'])
    source = row['source']
    output = Path(row['output'])
    private = owned_dir(output.parent)
    unit = root/'.media_server.test/v460-vms/VMS-ACCEPTANCE'
    if (private.parent != unit or output != private/mode or output.resolve(strict=True) != output
            or row['mode'] != mode or row['buildSource'] != source or row['state'] != 'observed'
            or row['cleanup'] != 'returned' or row['exit'] != 0 or row['result'] != 'success'
            or row['map'] != reference['map'] or row['binarySha256'] != measured['binary']
            or row['sdk'] != measured['sdk'] or row['platform'] != measured['platform']):
        raise ValueError('prior search owner, return or environment differs')
    owned = runpy.run_path(str(root/'scripts/internal/development_unit.py'))['owned_file']

    def original(name, pin):
        data = owned(private/name, private).read_bytes()
        if hashlib.sha256(data).hexdigest() != pin:
            raise ValueError('prior search evidence changed: '+name)
        return data

    # 독립 시각 판정은 승인 입력이 직접 지정한다. 자동 38조건만으로 판정을 생성하지 않는다.
    review = original('review-recording-search.md', reference['reviewSha256'])
    if row['map'].encode() not in review or b'V420-U02' not in review:
        raise ValueError('prior search visual review does not identify its originals')
    tools = json.loads(original('aux-plan.json', row['plan']))['tools']
    original('approval.json', row['approval'])
    approved = json.loads(original('official-build-inputs.json', tools['official-build-inputs.json']))
    seal = json.loads(original('official-product-seal.json', row['sealSha256']))
    if (seal['invocation'] != row['buildInvocation'] or
            seal['receipts']['official-build-inputs.json'][0] != tools['official-build-inputs.json'] or
            json.loads(original('official-env.json', tools['official-env.json'])) != environment or
            any(approved['source'][k] != v for k,v in source.items()) or
            any(inputs['source'][k] != v for k,v in measured['source'].items())):
        raise ValueError('prior search build seal or environment differs')
    def comparable(value):
        # 모델의 ctime만 달라질 수 있다. 경로와 내용·크기·나머지 식별자는 모두 대조한다.
        models = {k:{f:x for f,x in info.items() if f!='ctime_ns'} for k,info in value['models'].items()}
        return dict({k:v for k,v in value.items() if k not in ('source','buildIdentity')}, models=models)
    if comparable(approved) != comparable(inputs):
        raise ValueError('prior search SDK, model or fixture differs')
    pins = json.loads(original(mode+'-map.json', row['map']))
    for name, pin in pins.items():
        original(name,pin)
    host = json.loads((private/(mode+'-host.json')).read_bytes())
    owner = json.loads((private/(mode+'-owner.json')).read_bytes())
    origin = json.loads((output/'provenance.json').read_bytes())
    log = private/(mode+'-launcher.log')
    required = {log.name,mode+'-host.json',mode+'-owner.json'} | {mode+'/'+f.name for f in output.iterdir()}
    if (set(pins) != required or owner['candidate'] != source['commit'] or host['candidate'] != source['commit']
            or host['command'] != owner['command'] or host['exit'] != 0 or host['reason'] != 'success'
            or any(host[k] for k in ('sent','requestedSignals','residual','observerErrors'))
            or host['cleanup'] != dict(pid=owner['pid'],pgid=owner['pid'],signals=[],groupAbsent=True,
                                       exitCode=0,errors=[],residualAtFinish=0)
            or actions != json.loads(original('campaign-demand.json',tools['campaign-demand.json']))['search']):
        raise ValueError('prior search supervision or selection differs')
    runner, = RECORDING_COMMANDS[mode]
    files = {**origin['fingerprints'],runner:origin['runnerSha256'],'docs/manual-ui-fulltest.md':origin['policySha256']}
    git = lambda *args: subprocess.check_output(['git',*args],cwd=root).strip()
    git('merge-base','--is-ancestor',source['commit'],measured['source']['commit'])
    # 기존 검색이 가져온 두 모듈은 파일 전체가 같아야 한다. adapter는 독립 대조한 판본에서
    # 브라우저 탐색·격리 함수가 동일하고 다른 화면의 네이티브 조작만 바뀌었다.
    for name in ('official_test_browser.mjs','run_recording_ui_acceptance.mjs'):
        file = 'scripts/internal/'+name
        files[file] = hashlib.sha256(subprocess.check_output(
            ['git','show',source['commit']+':'+file],cwd=root)).hexdigest()
    adapter = 'scripts/internal/v390_ui_native_adapter.mjs'
    reviewed = {'18a185c72acac1b542bac617706318c090f36894d7c9c3b7ba7c7f415a109b33',
                'a3a69b853205a36539495b545ec493eacc5cb8b94ea467ebe02f3a05f61c1612',
                '1cd4f4072a2f5cacf32250317b653cb0ab298397fe79884980d674f479c3c30d'}
    changes = git('rev-list',source['commit']+'..'+measured['source']['commit'],'--',adapter).decode().split()
    for commit in [source['commit'],*changes]:
        if hashlib.sha256(subprocess.check_output(['git','show',commit+':'+adapter],cwd=root)).hexdigest() not in reviewed:
            raise ValueError('unreviewed search adapter change')
    if (root/adapter).read_bytes() != subprocess.check_output(
            ['git','show',measured['source']['commit']+':'+adapter],cwd=root):
        raise ValueError('uncommitted search adapter change')
    resolve = ('import {resolvePlaywrightModule,resolveNativeBrowserExecutable} from "./'+adapter+'";'
               'const {moduleVersion,modulePath}=resolvePlaywrightModule();'
               'console.log(JSON.stringify({moduleVersion,modulePath,browser:resolveNativeBrowserExecutable()}));')
    selected = json.loads(subprocess.check_output(['node','--input-type=module','-e',resolve],cwd=root,env=env))
    if (selected['moduleVersion'] != origin['moduleVersion'] or selected['moduleVersion']=='unknown'
            or selected['browser'] != environment['browser']['path'] or not Path(selected['modulePath']).is_dir()):
        raise ValueError('prior search browser or Playwright differs')
    if (any(git('rev-parse',x['commit']+'^{tree}').decode()!=x['tree'] for x in (source,measured['source']))
            or git('rev-list','-1',source['commit']+'..'+measured['source']['commit'],'--',
                   'src','include','frontend','CMakeLists.txt',*files)
            or any(hashlib.sha256((root/file).read_bytes()).hexdigest()!=pin for file,pin in files.items())):
        raise ValueError('prior search product, runner or expectation changed')
    observed = SimpleNamespace(**{k:{int(p):v for p,v in host[k].items()} for k in ('births','products')})
    build = dict(binary=measured['binary'],runner=files[runner],product=row['productPath'],
                 manifest=hashlib.sha256(json.dumps(actions,separators=(',',':')).encode()).hexdigest())
    _, ports, result = recording_return(mode,output,log,0,source,build,Path(owner['tmp']),observed,pins)
    if ports != row['ports'] or any(result[k]!=row[k] for k in result):
        raise ValueError('prior search generation or return differs')
    return dict(source=source, resolver=selected, **reference, **result)


def metadata_return(output, log, status, measured, temporary, observation, pins):
    """세 포트와 세 프로세스, 브라우저 프로필 및 소유 서버 원문을 최초 예약에 묶는다."""
    def one(key):
        row, = [json.loads(line) for line in log.read_text().splitlines() if line.startswith('{"'+key+'":')]
        return row
    owner, server = one('ownedDirectory'), one('serverExit')['serverExit']
    ports = one('releasedLoopbackPorts')['releasedLoopbackPorts']
    proof = one('metadataReturn')['metadataReturn']
    state = Path(owner['ownedDirectory'])
    # 실제로 시작한 자식만 반환한다. 조기 중단은 성공 결과와 별도로 기록한다.
    if output.name == 'safe-029' and status and proof.get('phase') in ('selected-tap','ws'):
        files = {Path(k).name:v for k,v in pins.items() if Path(k).parent == Path(output.name)}
        primary = owner['pid']
        ws = proof.get('ws')
        if (not proof.get('firstError') or 'child' in proof or set(files) != {'stdout.log','stderr.log'}
                or files != proof['files'] or proof['plan'] != hashlib.sha256((output.parent/'plan.json').read_bytes()).hexdigest()
                or proof['directoryReturned'] is not True or proof['serverReturned'] is not True
                or state.parent != temporary or not state.name.startswith('media-server-review4-lab-core-')
                or len(ports) != 2 or len(set(ports)) != 2 or any(type(p) is not int or not 0 < p < 65536 for p in ports)
                or primary != server['pid'] or primary not in observation.births or observation.process(primary) is not None
                or observation.products != {primary:measured['product']} or server['requested'] is not True
                or server['forced'] is not False or not 0 <= server['elapsedMs'] < 3000
                or server['exitCode'] != 0 or server['signal'] is not None
                or any(v[0] == measured['browser'] for v in observation.images.values())
                or ws is not None and (proof['phase'] != 'ws' or ws['pid'] == primary
                    or ws['pid'] not in observation.births or observation.process(ws['pid']) is not None
                    or (ws['exitCode'] is None) == (ws['signal'] is None)
                    or ws['args'] != ['verify-ws-metadata','--http-base','http://127.0.0.1:'+str(ports[0]),'--file','sample_h264.mp4'])):
            raise ValueError('focused metadata partial return differs')
        return [state], ports, dict(server=server,files=files,ws=ws,failedPhase=proof['phase'])
    report = json.loads((output/'webrtc-metadata.json').read_bytes())
    child, browser = proof['child'], report['browserOwner']
    profile = Path(browser['userDataDir'])
    http, rtsp, debug = ports
    base = 'http://127.0.0.1:'+str(http)
    plan = hashlib.sha256((output.parent/'plan.json').read_bytes()).hexdigest()
    if (proof['plan'] != plan or browser['plan'] != plan or state.parent != temporary
            or not state.name.startswith('media-server-review4-lab-core-') or profile.parent != state
            or not profile.name.startswith('media-server-chrome-') or report.get('cleanupError')
            or proof['directoryReturned'] is not True or proof['serverReturned'] is not True
            or len(set(ports)) != 3 or any(type(port) is not int or not 0 < port < 65536 for port in ports)
            or child['args'] != ['verify-webrtc-va-metadata','--http-base',base,'--file','sample_h264.mp4',
                '--debug-port',str(debug),'--summary-file',str(state/'webrtc-metadata.json'),'--log-file',str(state/'chrome.log')]
            or report['debugPort'] != debug or report['httpBase'] != base or report['file'] != 'sample_h264.mp4'):
        raise ValueError('focused metadata owner, ports or summary differ')
    pids = [owner['pid'], child['pid'], browser['pid']]
    if (len(set(pids)) != 3 or any(type(pid) is not int or pid <= 1 or pid not in observation.births
            or observation.process(pid) is not None for pid in pids)
            or observation.products != {owner['pid']:measured['product']}
            or observation.images[browser['pid']][0] != measured['browser']
            or server['pid'] != owner['pid'] or server['requested'] is not True or server['forced'] is not False
            or not 0 <= server['elapsedMs'] < 3000 or server['exitCode'] != 0 or server['signal'] is not None
            or (browser['exitCode'],browser['signal']) not in ((0,None),(None,'SIGTERM'))
            or (child['exitCode'] is None) == (child['signal'] is None)):
        raise ValueError('focused metadata process return unconfirmed')
    files = {Path(k).name:v for k,v in pins.items() if Path(k).parent == Path(output.name)}
    required = {'stdout.log','stderr.log','chrome.log','webrtc-metadata.json'}
    extra = {'managed-post-originals.json'} if output.name == 'safe-029' else set()
    if (not required.issubset(files) or files != proof['files']
            or set(files) - required - {'managed-metadata-originals.json'} - extra):
        raise ValueError('focused metadata originals differ')
    details = dict(server=server, child=child, browser=browser, files=files)
    if not status:
        sample = proof['sample']
        if output.name == 'safe-029':
            ws = proof['ws']
            post = one('managedPost')['managedPost']
            if (post['original']['sha256'] != files.get('managed-post-originals.json')
                    or post['firstFailure'] is not None or post['registryAssets']['requests'] != 12
                    or post['cleanup'] != dict(tap=404,rule=404,receiverClosed=True,portRebound=True,baselineTaps=True)):
                raise ValueError('focused metadata POST transport or cleanup differs')
            positions = one('assetEndpoints')['assetEndpoints']
            rows = log.read_text().splitlines()
            if (child['exitCode'] != 0 or report['ok'] is not True or not sample['observed']['isolation']['assetWindow']
                    or sample['pid'] != server['pid'] or sample['httpBase'] != base
                    or sample['observed']['isolation']['originalSha256'] != files['managed-metadata-originals.json']
                    or sample['observed']['isolation']['probe']['reportSha256'] != files['webrtc-metadata.json']
                    or ws['args'] != ['verify-ws-metadata','--http-base',base,'--file','sample_h264.mp4']
                    or ws['pid'] in pids or ws['pid'] not in observation.births or observation.process(ws['pid']) is not None
                    or (ws['exitCode'],ws['signal']) != (0,None) or len(positions)!=3
                    or not 0 < positions[0] < positions[1] < positions[2] <= len(rows)
                    or any(json.loads(rows[n-1]).get('method')!='SSE' for n in positions[:2])
                    or json.loads(rows[positions[2]-1])['activeTapAssets']['requests']!=12):
                raise ValueError('focused metadata asset return incomplete')
            return [state,profile], ports, dict(details,ws=ws,assetEndpoints=positions)
        conditions = one('metadataConditions')['metadataConditions']
        if (child['exitCode'] != 0 or report['ok'] is not True or sample['pid'] != server['pid']
                or sample['httpBase'] != base or sample['command'] != 'verify-webrtc-va-metadata'
                or sample['observed']['isolation']['originalSha256'] != files['managed-metadata-originals.json']
                or sample['observed']['isolation']['probe']['reportSha256'] != files['webrtc-metadata.json']
                or [(v['id'],v['kind']) for v in conditions] != [(i,k) for i in ('MEDIA-018','MEDIA-020')
                    for k in ('normal','error','boundary')] or any(not v.get('evidence') or 'error' in v for v in conditions)):
            raise ValueError('focused metadata diagnostic proof incomplete')
        details['conditions'] = len(conditions)
    return [state,profile], ports, details


def screen_return(output, log, status, measured, temporary, observation, pins):
    """진단의 상류 서버, 화면 서버, 브라우저, 두 회차 원본과 실제 종료를 함께 대조한다."""
    def one(key):
        row, = [json.loads(line) for line in log.read_text().splitlines() if line.startswith('{"'+key+'":')]
        return row
    def original(name):
        raw = (output/name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != pins[output.name+'/'+name]:
            raise ValueError('screen diagnostic original changed')
        return json.loads(raw)
    owner, server = one('ownedDirectory'), one('serverExit')['serverExit']
    state, ports = Path(owner['ownedDirectory']), one('releasedLoopbackPorts')['releasedLoopbackPorts']
    proof = original('screen-return.json')
    # 다른 실행에서 반환한 디렉터리명은 이 예약의 정리 근거가 아니다.
    cleanup = proof['cleanup']
    folders = cleanup.get('removedTemporaryArtifacts', [])
    if (len(folders) != 1 or Path(folders[0]).parent != temporary
            or not Path(folders[0]).name.startswith('media_server_v390_ui-') or os.path.lexists(folders[0])):
        raise ValueError('screen diagnostic temporary directory differs')
    folder = Path(folders[0])
    # 환경 준비 실패도 실제 획득한 서버·브라우저·경로의 반환이 모두 확인되어야 한다.
    if status and 'startup' in proof:
        startup = proof['startup']
        primary, screen = owner['pid'], startup['serverPid']
        chrome = [pid for pid,image in observation.images.items() if image[0] == measured['browser']]
        products = {primary:measured['product']}
        if screen:
            products[screen] = measured['product']
        allocated = [p for p in (startup['httpPort'],startup['rtspPort']) if p]
        if (not proof.get('failure') or 'identity' in proof or proof['cycles'] or 'nextEntry' in proof
                or any(output.glob('cycle-*')) or proof['invocation'] != startup['runId']
                or proof['plan'] != hashlib.sha256((output.parent/'plan.json').read_bytes()).hexdigest()
                or state.parent != temporary or not state.name.startswith('media-server-review4-lab-core-')
                or primary != server['pid'] or primary != proof['primaryPid'] or screen == primary
                or server['requested'] is not True or server['forced'] is not False or server['signal'] is not None
                or server['exitCode'] != 0 or not 0 <= server['elapsedMs'] < 3000
                or observation.products != products or any(p not in observation.births or observation.process(p) is not None
                                                           for p in [*products,*chrome])
                or len(ports) != 2 or (screen and len(allocated)!=2) or len(set(ports+allocated)) != 2+len(allocated)
                or any(type(p) is not int or not 0 < p < 65536 for p in ports+allocated)
                or any(proof[k] is not True for k in ('iceReturned','serverReturned','directoryReturned'))
                or cleanup['status'] != 'PASS' or cleanup['fixtureMode'] or not folder.is_absolute()
                or startup['temporaryRoot'] != str(folder)
                or any(cleanup[k] is not True for k in ('serversStopped','portsClean','temporaryArtifactsRemoved'))
                or (screen and (not cleanup['serverExit'] or cleanup['serverExit'].get('stopError')
                                or (cleanup['serverExit']['exitCode'] is None)==(cleanup['serverExit']['signalCode'] is None)))):
            raise ValueError('screen diagnostic startup return differs')
        return [state,folder],ports+allocated,dict(screenInvocation=proof['invocation'],cycles=[],nextEntry=None,
                server=server,screen=screen,browsers=chrome,startupFailure=proof['failure'])
    identity = proof['identity']
    primary, screen = owner['pid'], identity['pid']
    chrome = [pid for pid, image in observation.images.items() if image[0] == measured['browser']]
    if (state.parent != temporary or not state.name.startswith('media-server-review4-lab-core-')
            or proof['plan'] != hashlib.sha256((output.parent/'plan.json').read_bytes()).hexdigest()
            or proof['invocation'] != identity['invocation'] or proof['icePort'] != identity['localIcePort']
            or identity['binarySha256'] != measured['binary'] or primary != proof['primaryPid']
            or primary != server['pid'] or primary == screen or not chrome or len(ports) != 2
            or observation.products != {primary:measured['product'],screen:measured['product']}
            or any(pid not in observation.births or observation.process(pid) is not None for pid in [primary,screen,*chrome])
            or any(proof[k] is not True for k in ('iceReturned','serverReturned','directoryReturned'))
            or server['requested'] is not True or server['forced'] is not False or server['signal'] is not None
            or server['exitCode'] != 0 or not 0 <= server['elapsedMs'] < 3000
            or cleanup['status'] != 'PASS' or not cleanup['runtimeEvidence'] or cleanup['fixtureMode']
            or any(cleanup[k] is not True for k in ('serversStopped','portsClean','temporaryArtifactsRemoved'))
            or cleanup['serverExit']['exitCode'] != 0 or cleanup['serverExit']['signalCode'] is not None):
        raise ValueError('screen diagnostic owner or return differs')
    measurement = cleanup['measurement']
    process, = measurement['processes']
    artifact, = measurement['artifacts']
    if (artifact['path'] != str(folder) or artifact['existsAfter'] or not artifact['existedBefore']
            or not artifact['contained'] or artifact['bytesAfter'] != 0 or process['pid'] != screen
            or not process['aliveBefore'] or process['aliveAfter']
            or set(process['ownedPorts']) != {identity['httpPort'], identity['rtspPort']}
            or any(not any(p['port']==port and p['bindableAfter'] and p['listenerPidsAfter']==[]
                           for p in measurement['ports']) for port in process['ownedPorts'])):
        raise ValueError('screen diagnostic cleanup measurement differs')
    ports.extend([identity['httpPort'],identity['rtspPort']])
    if len(set(ports))!=4 or any(type(p) is not int or not 0 < p < 65536 for p in ports):
        raise ValueError('screen diagnostic ports differ')
    solo = output.name == WHEP_DIAGNOSTIC or output.name in USER_PATHS
    ids = SCREEN_SELECTIONS[output.name]
    entry = ids[0]
    cycles = proof['cycles']
    has_entry = 'nextEntry' in proof
    expected = dict(ids=ids,cycles=[1] if solo else [1,2],invocation=identity['invocation'])
    if not solo:
        expected['nextEntry'] = entry
    if (cycles not in ([],[1],[1,2]) or (solo and (has_entry or len(cycles)>1))
            or (has_entry and (cycles != [1,2] or proof['nextEntry'] != entry))
            or (not status and ('failure' in proof or has_entry == solo or cycles != expected['cycles']
                or one('screenReadback')['screenReadback'] != expected))):
        raise ValueError('incomplete screen diagnostic')
    # 중간 실패도 완료를 주장한 회차의 개별 원본을 대조한다. 부분 디렉터리는 완료로 세지 않는다.
    claimed = cycles + ([3] if has_entry else [])
    if {p.name for p in output.glob('cycle-*.json')} != {'cycle-'+str(n)+'.json' for n in claimed}:
        raise ValueError('screen diagnostic completion differs')
    for n in claimed:
        cycle = original('cycle-'+str(n)+'.json')
        selected = ids if n < 3 else [entry]
        if (any(cycle[k]!=v for k,v in identity.items()) or cycle['iteration']!=n or cycle['primaryPid']!=primary
                or list(cycle['features'])!=selected
                or any(item['rawSha256']!=pins[output.name+'/cycle-'+str(n)+'/'+key+'.json']
                       for key,item in cycle['features'].items())):
            raise ValueError('screen diagnostic case or cycle differs')
    if output.name in USER_PATHS and claimed:
        # 수집 종료를 개별 조건의 합격으로 해석하지 않는다. 반환 원본의 대상과 바이트를 다시 대조한다.
        batch = original('cycle-1/'+output.name+'.json')
        plan = json.loads((output.parent/'plan.json').read_bytes())
        criteria = (output.parent/'paths.json').read_bytes()
        digest = hashlib.sha256(criteria).hexdigest()
        expected_ids = [r['id'] for r in json.loads(criteria)['areas'] if r['batch']==output.name]
        if (not expected_ids or batch['mode']!=output.name or batch['invocation']!=proof['invocation']
                or batch['criteria']!=digest or digest!=plan['tools']['paths.json']
                or [v['id'] for v in batch['records']]!=expected_ids
                or any(v['sha256']!=pins[output.name+'/cycle-1/'+v['id']+'.json'] for v in batch['records'])):
            raise ValueError('independent observation record differs')
    return [state,folder], ports, dict(screenInvocation=proof['invocation'],cycles=proof['cycles'],nextEntry=proof.get('nextEntry'),
                                server=server,screen=screen,browsers=chrome)


def focused_return(mode, output, log, status, grant, plan, source, binary_digest, *, recording=None):
    """기존 하위 판독과 부모의 임시 경로·포트 반환을 함께 대조한다."""
    paths, ports, metadata = [], [], {}
    if mode in MEDIA_DIAGNOSTICS:
        paths, ports, metadata = metadata_return(output,log,status,*recording)
    elif mode in SCREEN_SELECTIONS:
        paths, ports, metadata = screen_return(output,log,status,*recording)
    elif mode == 'ops-source-registry-api':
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
    elif mode in RECORDING_COMMANDS:
        paths, ports, metadata = recording_return(mode,output,log,status,source,*recording)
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


def focused_pins(output, artifacts, private, area, owned_file, *, capture=None, previous=None):
    """미반환 시 관측한 바이트를 고정하고, 기존 수동 반환은 작성자 종료 확인 후 lateAfterMap만 얻는다."""
    if capture:
        capture.mkdir(mode=0o700)
    pins = {}
    for path in [item for item in output.rglob('*') if item.is_file()] + artifacts:
        relative = os.path.relpath(path, private)
        with owned_file(path, area).open('rb') as raw:
            if capture:
                # 조건부 진단은 private 밖에 있다. 기존 지도 키는 유지하고 복사 경로만 소유 루트 안에 둔다.
                target = capture/relative if private in path.parents else capture/'external'/path.relative_to(area)
                target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                # 작성 중인 로그의 끝을 쫓지 않는다. 열린 순간의 길이까지만 별도 파일에 보존한다.
                remaining = os.fstat(raw.fileno()).st_size
                with target.open('xb') as saved:
                    while remaining:
                        block = raw.read(min(remaining, 1 << 20))
                        if not block:
                            break
                        saved.write(block)
                        remaining -= len(block)
                with target.open('rb') as saved:
                    pins[relative] = hashlib.file_digest(saved, 'sha256').hexdigest()
            else:
                pins[relative] = hashlib.file_digest(raw, 'sha256').hexdigest()
    if previous is not None:
        # 최초 지도와 합치지 않는다. 이후 사라진 파일도 변경으로 기록한다.
        return {key:pins.get(key) for key in sorted(pins.keys() | previous.keys()) if pins.get(key) != previous.get(key)}
    return pins


@contextlib.contextmanager
def focused_map(output, artifacts, private, area, owned_file, listing, initial):
    """먼저 읽은 바이트는 반환 대조가 끝날 때까지 보유한다. 실패 시에만 별도 원본으로 남긴다."""
    with tempfile.TemporaryDirectory(dir=private) as scratch:
        capture = Path(scratch)/'files'
        pins = focused_pins(output, artifacts, private, area, owned_file, capture=capture)
        try:
            yield pins
            if focused_pins(output, artifacts, private, area, owned_file, previous=pins):
                raise ValueError('focused evidence changed during return')
            json_write(listing, pins)
        except BaseException:
            capture.rename(initial.with_suffix('.files'))
            json_write(initial, pins)
            raise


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
    diagnostic = mode in MEDIA_DIAGNOSTICS or mode in SCREEN_SELECTIONS
    if diagnostic and plan_path != private/'plan.json':
        raise ValueError('metadata child requires the approved plan.json')
    binary = root/'build-gst-onnx/media_server' if diagnostic else private/'native/media_server'
    if mode in SCREEN_SELECTIONS:
        # 두 진단은 같은 후보로 구성하고 봉인한 격리 빌드만 공유할 수 있다.
        build = owned_dir(Path(read(owned_file(private/'official-build-inputs.json',private))[0]['buildDirectory']))
        if build != binary.parent:
            if (build.name != 'native' or build.parent.parent != unit or build.parent.stat().st_mode & 0o077
                    or build.resolve(strict=True) != build or build.parent.stat().st_uid != os.getuid()):
                raise ValueError('foreign isolated diagnostic build')
            binary = owned_file(build/'media_server', build)
        elif mode == WHEP_DIAGNOSTIC or mode in USER_PATHS:
            raise ValueError('WHEP requires the isolated candidate build')
    dedicated = mode in RECORDING_COMMANDS
    output = (area/'v3.9.0'/'ui-diagnostic-sweep'/('u7-'+plan['commit'][:12]+'-'+mode)
              if mode == 'response-impact' and mode in grant['conditional'] else private/mode)
    hold = private/'pending-reservation.json'
    if not re.fullmatch(r'[a-z0-9-]+', mode) or os.path.lexists(output) or os.path.lexists(hold):
        raise ValueError('focused output is occupied or a reservation needs recovery')
    feature_path = owned_file(unit/'feature-run.json', group)
    baseline_path = owned_file(group/'VMS-BUNDLE'/'correction-record.json', group)
    env_keys = {'PATH','HOME','USER','LOGNAME','LANG','LC_ALL','LC_CTYPE','TMPDIR',
                'MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT','MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT','MEDIA_SERVER_PLAYWRIGHT_MODULE_PATH',
                'CODEX_PRIMARY_RUNTIME_PLAYWRIGHT_PATH','CHROME_PATH'}
    env = {key:value for key,value in os.environ.items() if key in env_keys}
    for key in ('MEDIA_SERVER_VALIDATION_STABILIZATION_EVIDENCE_ROOT','MEDIA_SERVER_VALIDATION_RESOURCE_EVIDENCE_ROOT'):
        if diagnostic and key in os.environ:
            env[key]=os.environ[key]
    environment = read(private/'official-env.json')[0]
    cfg = environment['environment']
    for key in ('DEVELOPER_DIR','SDKROOT','MACOSX_DEPLOYMENT_TARGET','MEDIA_SERVER_TEST_SDK_VERSION'):
        if key in cfg:
            env[key] = cfg[key]
    if 'reuse.json' in plan['tools']:
        env.update(MEDIA_SERVER_FOCUSED_SDK_RECEIPT=str(private/'reuse.json'),
                   MEDIA_SERVER_FOCUSED_SDK_SHA256=plan['tools']['reuse.json'])
    if diagnostic or mode in grant['browser'] or mode in grant['conditional']:
        chrome = environment['browser']
        browser = Path(chrome['path'])
        if not browser.is_absolute() or not os.access(browser,os.X_OK):
            raise ValueError('approved focused browser is unavailable')
        env['CHROME_PATH'] = str(browser)
        if mode in grant['conditional'] and mode not in SCREEN_SELECTIONS:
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
    def observe_plan(replay=None):
        command = ['node','test/vms/bundle_browser.mjs','--focused-plan',str(private/'scope.json'),
                   str(plan_path),str(binary),mode]
        if replay is not None:
            command.append(json.dumps(replay))
        measured = json.loads(subprocess.check_output(command, cwd=root,env=env,text=True,timeout=120))
        if diagnostic:
            measured['browser'] = str(browser.resolve(strict=True))
        if dedicated:
            measured['runner'] = hashlib.sha256((root/RECORDING_COMMANDS[mode][0]).read_bytes()).hexdigest()
        return measured
    def check_environment(measured, feature):
        if chrome:
            with Path(chrome['path']).open('rb') as raw:
                if hashlib.file_digest(raw,'sha256').hexdigest() != chrome['sha256']:
                    raise ValueError('approved focused browser fingerprint differs')
        if 'official-build-inputs.json' not in plan['tools']:
            raise ValueError('focused SDK, model and fixture evidence is missing')
        approved_file = private/'official-build-inputs.json'
        approved = read(approved_file)[0]
        selected = dict(env, MEDIA_SERVER_NATIVE_MEMORY_PREFIX=measured['prefix'],
                        MEDIA_SERVER_ONNXRUNTIME_ROOT=measured['prefix'])
        origin = measured['buildSource'] if diagnostic else measured['source']
        if any(approved['source'][key] != value for key,value in origin.items()):
            raise ValueError('focused build inputs belong to another candidate')
        if dedicated:
            # 녹화는 원래 Full Profile만 실행한다. 기존 consume이 canonical 경로에서 동일한 입력을 검사한다.
            return recording_build(root,execution,feature,measured,plan['tools'],selected,grant['stabilizationInvocation'])
        # 공식 빌드가 쓴 원래 SDK, 모델, fixture 판독기를 같은 준비 입력에 적용한다.
        code = (
            'import runpy,sys; from pathlib import Path; '
            'check=runpy.run_path("scripts/internal/official_run.py")["compare_focused_inputs"]; '
            'check(*map(Path,sys.argv[1:5]),diagnostic=sys.argv[5]=="diagnostic")'
        )
        if subprocess.call(
                [sys.executable,'-IB','-c',code,str(root),str(binary.parent),measured['prefix'],str(approved_file),'diagnostic' if diagnostic else mode],
                cwd=root, env=selected, timeout=120):
            raise ValueError('focused SDK, model or fixture identity differs')
        if diagnostic:
            paths = dict(video=root/'video/sample_h264.mp4',
                         plugin=Path(measured['prefix'])/'lib/gstreamer-1.0/libgstwebrtc.dylib',
                         profile=binary.parent/'official-build-profile.json')
            identity = {k:measured[k] for k in ('binary','buildSource','bindingSha256','sdk','platform','cmakeCacheSha256')}
            identity['browser'] = chrome['sha256']
            if mode in SCREEN_SELECTIONS:
                paths.update(videoOnly=root/'video/sample_h264_video_only.mp4',
                             whep=Path(measured['prefix'])/'lib/gstreamer-1.0/libgstwebrtchttp.dylib')
                if mode not in USER_PATHS and binary.parent != root/'build-gst-onnx' and measured['buildSource'] != measured['source']:
                    raise ValueError('isolated screen build must match the execution candidate')
            for key, target in paths.items():
                with target.open('rb') as raw:
                    identity[key] = hashlib.file_digest(raw,'sha256').hexdigest()
            if identity != grant['diagnostic'] or Path(measured['product']) != binary:
                raise ValueError('approved metadata diagnostic inputs differ')
            return {'diagnostic':identity}
        if grant.get('stabilizationInvocation'):
            product = root/'build-gst-onnx/media_server'
            if Path(str(product)+'.native-sdk').read_bytes() != Path(str(binary)+'.native-sdk').read_bytes():
                raise ValueError('Full Profile and focused SDK bindings differ')
            recording_build(root,execution,feature,dict(measured,product=str(product)),
                            plan['tools'],selected,grant['stabilizationInvocation'])
        return {}
    def read_ledgers():
        feature, feature_hash = read(feature_path)
        baseline, baseline_hash = read(baseline_path)
        scope, scope_hash = read(owned_file(private/'scope.json', private))
        if scope_hash != plan['tools']['scope.json']:
            raise ValueError('focused inheritance scope changed')
        source, number = focused_scope(plan, grant, feature, baseline, mode, digest, approval_digest, scope)
        execution['execution_counts'](feature,baseline)
        if number == plan['priorL2'] + 1 and grant['initial'] != {
                str(baseline_path):baseline_hash, str(feature_path):feature_hash}:
            raise ValueError('existing focused ledgers differ from the approved starting point')
        return feature, baseline, [baseline_hash, feature_hash], source, number
    def prepare():
        check_inputs()
        feature, baseline, before, source, number = read_ledgers()
        measured = observe_plan()
        check_archive(measured)
        sealed = check_environment(measured,feature)
        if mode in grant['browser'] and measured['buildSource'] != source:
            raise ValueError('focused UI evidence requires a build from the reserved candidate')
        if measured['source'] != source:
            raise ValueError('focused plan candidate differs')
        return measured, feature, baseline, before, source, number, sealed
    if check:
        measured, feature, _, _, _, number, sealed = prepare()
        if mode == 'recording' and 'searchReference' in grant:
            sealed['priorSearch'] = recording_search_reference(root,feature['finalAcceptanceFocused'],
                grant['searchReference'],measured,read(private/'official-build-inputs.json')[0],
                read(private/'official-env.json')[0],read(private/'campaign-demand.json')[0]['search'],env)
        print(json.dumps(dict(measured, cumulative=number, mode=mode, **sealed)))
        return 0
    caught = []
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, lambda received, frame: caught.append(received))
    with locked(area/'official.lock', nonblocking=True), locked(unit/'integrated-correction.lock', nonblocking=True):
        if os.path.lexists(area/'official-active.json') or focused_reservation_pending(unit):
            raise ValueError('existing execution or pending reservation owns the checkout')
        measured, feature, baseline, before, source, number, sealed = prepare()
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
        initial = private/(mode+'-initial-map.json')
        reservation = private/(mode+'-reservation.json')
        captured = initial.with_suffix('.files')
        if any(os.path.lexists(path) for path in (log, owner_file, host, listing, initial, captured, reservation, output)):
            raise ValueError('focused execution evidence already exists')
        stamp = lambda: datetime.now(timezone.utc).isoformat()
        row = dict(cumulative=number, kind='diagnostic' if diagnostic or mode in grant['conditional'] else 'verification',
                   approval=approval_digest, collection='isolated-media-observation' if mode in grant['media'] else 'same-candidate-auxiliary', mode=mode,
                   state='reserved-start', startedAt=stamp(), feature='VMS-ACCEPTANCE', source=source, supervisor=os.getpid(),
                   officialAtReservation=feature['officialExecutions'],
                   buildSource=measured['buildSource'], platform=measured['platform'],
                   binarySha256=measured['binary'], sdk=measured['sdk'], plan=digest, output=str(output), owner=str(owner_file), **sealed)
        with hold.open('x') as journal:
            json.dump(dict(row=row,before=before),journal)
            journal.flush()
            os.fsync(journal.fileno())
        pending_pin = read(owned_file(hold, private))[1]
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
            binding = Path(str(measured['product'] if dedicated else binary)+'.native-sdk')
            prefix = binding.read_text().splitlines()[0]
            if prefix != measured['prefix']:
                raise ValueError('focused product SDK changed after reservation')
            env.update(MEDIA_SERVER_NATIVE_MEMORY_PREFIX=prefix, MEDIA_SERVER_ONNXRUNTIME_ROOT=prefix,
                       MEDIA_SERVER_SKIP_LOCAL_ENV='1', MEDIA_SERVER_SKIP_BUILD='1')
            if 'reuse.json' in plan['tools']:
                env['MEDIA_SERVER_GST_CACHE_DIR'] = read(private/'reuse.json')[0]['cache']
            original_env = env.copy()
            temporary = Path(tempfile.mkdtemp(prefix='ms46-',dir=Path('/tmp').resolve()))
            env['TMPDIR'] = str(temporary)
            limit = 900 if mode in grant['conditional'] and mode != WHEP_DIAGNOSTIC else 180
            if dedicated:
                limit = grant['limits']['recordingSeconds']
                # 전용 실행기는 TMPDIR 직계의 빈 소유 디렉터리만 받는다. 종료 후 같은 볼륨에서 원본을 이동한다.
                staged = Path(tempfile.mkdtemp(prefix='media-server-recording-ui-acceptance-',dir=temporary))
                owner = owned_dir(staged).stat()
                if (staged.resolve(strict=True) != staged or owner.st_dev != private.stat().st_dev
                        or stat.S_IMODE(owner.st_mode) != 0o700 or any(staged.iterdir())):
                    raise ValueError('recording requires an empty private temporary directory on the evidence volume')
                command = ['node',*RECORDING_COMMANDS[mode],str(staged)]
            elif diagnostic:
                output.mkdir(mode=0o700)
                env.update(MEDIA_SERVER_BIN_PATH=str(binary), MEDIA_SERVER_BUILD_DIR=str(binary.parent),
                           MEDIA_SERVER_API_OBSERVATIONS='1', MEDIA_SERVER_METADATA_DIAGNOSTIC=digest,
                           MEDIA_SERVER_METADATA_ORIGINAL=str(output/'managed-metadata-originals.json'))
                command = ['node','scripts/internal/verify_v390_review4_lab_core_api.mjs','--'+mode+'-only']
            elif mode == 'ops-source-registry-api':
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
            started = time.monotonic()
            parent = os.getppid()
            retained = {}
            with log.open('xb') as raw:
                child = OwnedSession(command, observation=observation, cwd=root, env=env, stdout=raw, stderr=subprocess.STDOUT)
                stage = 'owner'
                try:
                    json_write(owner_file, dict(pid=child.pid, supervisor=os.getpid(), tmp=str(temporary),
                                                command=command, candidate=source['commit'],
                                                limitSeconds=limit, **(dict(outputIdentity=[owner.st_dev,owner.st_ino]) if dedicated else {})))
                    owner_pin = read(owned_file(owner_file, private))[1]
                    leader = observation.process(child.pid)
                    if leader is not None:
                        observation.births[child.pid] = leader[8]
                    while True:
                        stage = 'child-exited'
                        if child.exited():
                            if diagnostic and time.monotonic()-started >= limit:
                                reason = 'time-limit'
                            break
                        stage = 'focused-logs'
                        focused_logs(temporary, child.pid, retained)
                        stage = 'operator-stop'
                        if caught or os.getppid() != parent or (private/(mode+'-stop')).exists():
                            reason = 'operator-signal'
                        elif time.monotonic()-started >= limit:
                            reason = 'time-limit'
                        else:
                            stage = 'sample'
                            if observation.sample(child.pid):
                                reason = 'owned-resource-cap'
                            else:
                                stage = 'host-limit'
                                if observation.host_limit():
                                    reason = 'host-safety-cap'
                        if reason:
                            break
                        time.sleep(.2)
                except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as error:
                    observation.record_error(stage, child.pid, error)
                    reason = 'observer-error:'+type(error).__name__
                finally:
                    end = child.finish(stop=reason is not None)
            status = end['exitCode']
            try:
                residual = observation.remaining(child.pid)
            except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as error:
                observation.record_error('remaining', child.pid, error)
                residual = None
            if residual != []:
                end['groupAbsent'] = False
            returned = (end['groupAbsent'] and status is not None and not observation.errors
                        and not end['errors'] and not end['residualAtFinish'] and not end['signals'])
            reason = reason or ('operator-signal' if caught else 'cleanup-unconfirmed' if not returned
                                else 'child-exit' if status else 'success')
            child_outcomes = []
            for path in sorted(output.glob('VMS-BUNDLE/*/exit.json')):
                try:
                    child_outcomes.append(read(path)[0])
                except (OSError, ValueError) as error:
                    observation.record_error('child-outcome', child.pid, error)
                    returned = False
                    if reason == 'success':
                        reason = 'cleanup-unconfirmed'
            system = os.uname()
            json_write(host, dict(observation.measurement(), candidate=source['commit'], ownerPid=child.pid,
                                 command=command, ownerOutcomes=child_outcomes, residual=residual,
                                 platform=' '.join([sys.platform,system.release,system.machine]),
                                 exit=status, reason=reason, requestedSignals=caught, cleanup=end,
                                 writersDrained=end['groupAbsent'] and status is not None and residual == [],
                                 elapsedSeconds=time.monotonic()-started))
            host_pin = read(owned_file(host, private))[1]
            preserved = []
            for index, raw in enumerate(retained.values()):
                with raw:
                    destination = private/(mode+'-server-'+str(index)+'.log')
                    with destination.open('xb') as target:
                        shutil.copyfileobj(raw,target)
                preserved.append(destination)
            if dedicated:
                if (staged.resolve(strict=True) != staged or not os.path.samestat(owned_dir(staged).stat(),owner)
                        or stat.S_IMODE(staged.stat().st_mode) != 0o700 or os.path.lexists(output)):
                    raise ValueError('recording output ownership changed')
                staged.rename(output)
            artifacts = [log,owner_file,host,*preserved]
            with focused_map(output, artifacts, private, area, owned_file, listing, initial) as pins:
                if not returned:
                    # 작성자 종료 불명·감독 실패 시 최초 지도만 보존한다. 복구 자료로 최초 exit를 대체하지 않는다.
                    raise ValueError('focused process return requires recovery')
                temporary.rmdir()
                env.clear()
                env.update(original_env)
                check_inputs()
                details = focused_return(mode,output,log,status,grant,plan,source,measured['binary'],
                                         recording=(measured,temporary,observation,pins))
                check_archive(measured)
                # 자원 반환을 실증한 뒤에도 두 잠금과 예약을 유지한다. 원장 선해제나 새 예약 없는 사후 대조다.
                def check_owner():
                    if ([read(path)[1] for path in (baseline_path,feature_path)] != reserved
                            or read(owned_file(hold, private)) != (dict(row=row,before=before),pending_pin)
                            or pins[owner_file.name] != owner_pin or pins[host.name] != host_pin):
                        raise ValueError('focused return owner or pending reservation changed')
                check_owner()
                replay = dict(ledgers=reserved, pending=pending_pin, owner=owner_pin, host=host_pin,
                              planFile=str(plan_path), plan=digest, approval=approval_digest, before=before)
                if check_environment(measured,feature) != sealed or observe_plan(replay) != measured:
                    raise ValueError('focused build or inputs changed during execution')
                check_inputs()
                check_owner()
            row.update(details, finishedAt=stamp(), state='observed', exit=status, result=reason,
                       elapsed=time.monotonic()-started,
                       cleanup='returned', map=hashlib.sha256(listing.read_bytes()).hexdigest())
            feature['ownedRun'] = None
            feature['finalAcceptanceFocused'].append(row)
            if [read(path)[1] for path in (baseline_path,feature_path)] != reserved:
                raise ValueError('focused execution ledgers changed before return')
            save(baseline_path,baseline)
            save(feature_path,feature)
            if read(baseline_path)[0] != baseline or read(feature_path)[0] != feature or os.path.lexists(reservation):
                raise ValueError('focused return differs from the two owned ledgers')
            os.rename(hold,reservation)
            return int(status != 0 or reason != 'success')
        except BaseException as error:
            if [read(path)[1] for path in (baseline_path,feature_path)] == reserved:
                row.update(state='return-unconfirmed', exit=status,
                           result=reason if reason and reason != 'success' else type(error).__name__,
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
