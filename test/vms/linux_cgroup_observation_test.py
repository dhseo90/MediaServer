# 파일 용도: 제품 실행 없이 Linux 자원 관측의 정상·실패·경계 사례를 독립 기대값으로 확인한다.

import copy
import errno
from pathlib import Path
import unittest
from unittest.mock import Mock, patch
import json
import tempfile
import threading
import time

import linux_cgroup_observation as resource


HOST = "f" * 64
S = resource.SECOND
GROUP = dict(host=HOST[:12], namespace="cgroup:[123]", boot="0"*8 + "-0000-0000-0000-" + "0"*12,
             fs="cgroup2", directory=[5, 100], membership="0::/", kernel="7.0.14-linuxkit", controllers=["io"], storage=dict(disk="254:0", device="254:1", fs="ext4"),
             mount="88", root="/")


def devices(value):
    return f"254:0 rbytes=0 wbytes={value} rios=0 wios=4 dbytes=0 dios=0\n"


def io(row, payload):
    row.update({"io.stat": payload, "ioRead": {"bytes": len(payload), "errno": None}})


def sample(ns, last=False):
    row = {"ns": ns, "cgroup": copy.deepcopy(GROUP), "process": {"absent": 8} if last else
           {"pid": 8, "start": 1, "membership": "0::/"}, "memory.current": "4096", "memory.peak": "8192",
           "memory.events": "max 0\noom 0\noom_kill 0", "pids.current": "4",
           "memory.stat": "anon 12\nfile 20\nfile_dirty 5\nfile_writeback 1\nkernel 4\nslab 3",
           "cpu.stat": "usage_usec 500\nuser_usec 450\nsystem_usec 50\nnr_periods 4\nnr_throttled 1\nthrottled_usec 15"}
    for field in resource.PSI:
        row[field] = "some avg10=0 avg60=0 avg300=0 total=2\nfull avg10=0 avg60=0 avg300=0 total=1"
    io(row, devices(ns // S))
    return row


class ResourceContract(unittest.TestCase):
    def setUp(self):
        self.rows = [sample(i*S, i==8) for i in range(1,9)]
        for i, row in enumerate(self.rows):
            row["sequence"] = i
        self.receipt = dict(count=len(self.rows), pid=8, host=HOST[:12])
        self.limits = {"first":sample(0), "cpu.max":"400000 100000", "cpuset.cpus.effective":"0-4",
                       "affinity":[0,1,2,3,4], "memory.max":str(6<<30), "memory.swap.max":"0", "pids.max":"128"}
        io(self.limits["first"], "")
        io(self.rows[0], "")
        self.window = {"start":3*S, "end":6*S}
        self.exit = {"term":6*S+1, "end":8*S, "pid":8}

        self.details = [dict(sequence=0, ns=4*S, process=self.rows[0]["process"].copy(), openTypes={},
                             processIO="read_bytes: 0\nwrite_bytes: 0\n", processMemory={"VmRSS":"4 kB", "VmHWM":"8 kB"},
                             tasks=[["8", "worker", "0", "0", "1 2 3\n", "errno=13"]])]
        for items, a, b in [(self.rows,"reads","writes"), (self.details,"detailReads","detailWrites")]:
            self.receipt[a] = [[i, *([row["ns"]] * 3)] for i, row in enumerate(items)]
            self.receipt[b] = [[i, *([row["ns"]] * 4)] for i, row in enumerate(items)]

    def test_delay_and_drain(self):
        stop, release = threading.Event(), threading.Event()
        encode = json.dumps
        calls = []
        def delayed(row, **kwargs):
            if "cgroup" in row:
                self.assertTrue(release.wait(3))
            return encode(row, **kwargs)
        def detail(pid):
            self.assertTrue(release.wait(3))
            return self.details[0].copy()
        def read(pid):
            calls.append(time.monotonic_ns())
            if len(calls) == 6:
                release.set()
                stop.set()
            return sample(calls[-1], stop.is_set())
        with tempfile.TemporaryDirectory() as directory, patch.object(resource, "process_identity",
                return_value=self.rows[0]["process"]), patch.object(json, "dumps", delayed):
            out = Path(directory)
            resource.collect(8, out, stop, read, detail)
            receipt = json.loads((out / "observer-return.json").read_text())
            rows = list(map(json.loads, (out / "samples.jsonl").read_text().splitlines()))
            self.assertEqual(len(rows), 7)
            self.assertTrue(receipt["detailReads"][0][2] > calls[4])
            self.assertTrue(receipt["writes"][0][2] > calls[4])
            resource.check_times(rows, receipt["reads"], receipt["writes"], critical=True)

    def test_completed_window_reads(self):
        for i, row in enumerate(self.rows):
            if i:
                io(row, devices(0 if row["ns"] < self.window["end"] else 100))
            at = row["ns"]
            done = at + S//2
            self.receipt["reads"][i] = [i, at, done, done]
            self.receipt["writes"][i] = [i, done, done, done, done]
        with self.assertRaisesRegex(ValueError, "no observed writes"):
            self.audit()
        io(self.rows[4], devices(10))
        self.assertEqual(self.audit()["comparison"], 3)

    def test_detail_loss_and_exit_race(self):
        for mutate in [lambda: self.details.clear(), lambda: self.details[0].update(tasks=[]),
                       lambda: self.details[0].update(processIO="unread_bytes: unavailable"),
                       lambda: self.details[0]["processMemory"].update(VmRSS=""),
                       lambda: self.details[0].update(tasks=[["8"] + ["errno=2"] * 5]),
                       lambda: self.details[0]["process"].update(start=2),
                       lambda: self.receipt["writes"][-1].__setitem__(-1, 0),
                       lambda: self.rows[2].update(ns=3*S+1)]:
            self.setUp()
            mutate()
            with self.assertRaises(ValueError):
                self.audit()
        stop = threading.Event()
        def detail(pid):
            stop.set()
            return {}
        with tempfile.TemporaryDirectory() as directory, patch.object(resource, "process_identity",
                side_effect=[self.rows[0]["process"], {"absent":8}]):
            with self.assertRaisesRegex(ValueError, "incomplete observer"):
                resource.collect(8, Path(directory), stop, lambda pid: sample(time.monotonic_ns()), detail)
            self.assertFalse((Path(directory)/"observer-return.json").exists())

    def audit(self):
        return resource.validate(self.limits, self.rows, self.window, self.exit, HOST, "12 1 254:1 /vol /var/lib/mediaserver rw - ext4 /dev/vda1 rw", self.receipt, self.details)

    def test_success(self):
        report = self.audit()
        self.assertEqual((report["samples"], report["comparison"], report["initialEmptyReads"]), (8,4,2))

    def test_archive_originals(self):
        import hashlib
        import io as streams
        import json
        import tarfile
        import tempfile

        binary = "2" * 64
        self.exit.update(active=True, forced=False, notified=self.exit["end"], sent=self.exit["term"], code=0)
        rows = {"process-samples.jsonl": self.details, "limits.json": self.limits, "window.json": self.window, "exit.json": self.exit,
                "observer-return.json": self.receipt, "fs.json": {"binary": binary,
                "mount": "12 1 254:1 /vol /var/lib/mediaserver rw - ext4 /dev/vda1 rw"}}
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "evidence.tar"

            def write(samples, skip=None):
                with tarfile.open(file, "w") as tar:
                    for name, value in [*rows.items(), ("samples.jsonl", samples)]:
                        if name == skip:
                            continue
                        body = ("\n".join(map(json.dumps, value)) if name.endswith(".jsonl") else json.dumps(value)).encode()
                        entry = tarfile.TarInfo("./" + name)
                        entry.size = len(body)
                        tar.addfile(entry, streams.BytesIO(body))
                return hashlib.sha256(file.read_bytes()).hexdigest()

            read = resource.read_resource_archive
            valid = write(self.rows)
            self.assertEqual(read(file, valid, HOST, binary), self.audit())
            for host, executable in [("a"*64, binary), (HOST, "3"*64)]:
                with self.assertRaises(ValueError):
                    read(file, valid, host, executable)
            for path in [*rows, "samples.jsonl"]:
                with self.assertRaises(ValueError):
                    read(file, write(self.rows, path), HOST, binary)
            for replacement in [self.rows[:3]+self.rows[4:], self.rows+self.rows[-1:]]:
                changed = write(replacement)
                for seal in (valid, changed):
                    with self.assertRaises(ValueError):
                        read(file, seal, HOST, binary)

    def test_process_exit_deadline(self):
        child = Mock(pid=42, returncode=0)
        child.poll.return_value = None
        import select
        with patch.object(resource.os, "pidfd_open", create=True, return_value=9), \
                patch.object(resource.os, "close") as close, patch.object(select, "poll") as poll:
            poll.return_value.poll.return_value = [(9, select.POLLIN)]
            status = resource.stop_owned(child, iter([1, 2, 5*S-1, 5*S]).__next__)
            child.wait.assert_called_once_with()
            close.assert_called_once_with(9)
            self.assertTrue(resource.valid_exit(status))
            for change in [dict(end=5*S+1), dict(notified=None), dict(sent=5*S),
                           dict(active=False), dict(forced=True), dict(code=1)]:
                self.assertFalse(resource.valid_exit({**status, **change}))

    def test_kernel_peak_above_configured_limit(self):
        limit = int(self.limits["memory.max"])
        for excess in (1, 2**20):
            with self.subTest(excess=excess):
                for row in self.rows[3:]:
                    row.update({"memory.peak": str(limit + excess),
                                "memory.events": "max 7\noom 0\noom_kill 0"})
                report = self.audit()
                self.assertEqual(report["memoryMax"], limit)
                self.assertEqual(report["peakMemory"], limit + excess)
                self.assertEqual(report["peakExcessBytes"], excess)
                self.assertEqual(report["peakReadingsAboveMax"], len(self.rows[3:]))
                self.assertEqual(report["memoryEventsMax"], 7)

    def test_read_errors(self):
        for number in (errno.EIO, errno.EACCES, errno.ENOENT, errno.EPERM):
            with self.subTest(number=number):
                path = Mock(spec=Path)
                path.read_bytes.side_effect = OSError(number, "fixture")
                status, raw = resource.read_io(path)
                self.assertEqual((status,raw), ({"errno":number},None))
                self.rows[0].update({"io.stat":"", "ioRead":status})
                with self.assertRaises(ValueError):
                    self.audit()

    def test_single_dropped_poll(self):
        for row in self.rows:
            row["ns"] //= 4
        for data in (self.window, self.exit):
            for key in data.keys() - {"pid"}:
                data[key] //= 4
        del self.rows[3]
        with self.assertRaisesRegex(ValueError, "sequence"):
            self.audit()

    def test_device_io(self):
        text = devices(50) + devices(40).replace("254:0", "7:7")
        a = resource.device_stats(text)
        b = resource.device_stats(text.replace("wbytes=50","wbytes=65").replace("wbytes=40","wbytes=47"))
        self.assertEqual({k:v["wbytes"] for k,v in resource.device_deltas(a,b).items()}, {"254:0":15,"7:7":7})
        self.assertEqual(resource.device_deltas({}, b), {})
        for raw in [text+devices(12), "254:0", "254:0 wbytes=1", devices(12)+"bad", devices(-1), devices(0)+"\ninvalid"]:
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                resource.device_stats(raw)

    def test_observation_faults(self):
        changes = {
            "all empty": lambda: [io(r,"") for r in self.rows],
            "missing comparison read": lambda: io(self.rows[3],""),
            "read failure during load": lambda: self.rows[4].update(ioRead={"errno":5}),
            "stopped after activation": lambda: self.rows.__delitem__(slice(2,None)),
            "missing start": lambda: self.rows.__delitem__(slice(1,4)),
            "missing end": lambda: self.rows.__delitem__(slice(4,7)),
            "consistent wrong device": lambda: [io(r, devices(5).replace("254:0","7:7")) for r in self.rows[1:]],
            "unexamined kernel": lambda: [r["cgroup"].update(kernel="other") for r in [self.limits["first"],*self.rows]],
            "wrong device": lambda: io(self.rows[3], devices(4).replace("254:0","7:7")),
            "rollback": lambda: io(self.rows[3], devices(1)),
            "duplicate time": lambda: self.rows[3].update(ns=self.rows[2]["ns"]),
            "partial read": lambda: self.rows[4].update(ioRead={"errno":None,"bytes":0}),
            "generation": lambda: self.rows[1]["cgroup"].update(directory=[5,102]),
            "wrong observer": lambda: self.rows[1]["cgroup"].update(host="other"),
            "wrong process group": lambda: self.rows[1]["process"].update(membership="0::/wrong"),
            "pid reuse": lambda: self.rows[1]["process"].update(start=12),
            "process gone early": lambda: self.rows[3].update(process={"absent":8}),
            "no exit witness": lambda: self.rows[-1].update(process=self.rows[1]["process"]),
            "OOM": lambda: self.rows[4].update({"memory.events":"max 0\noom 1\noom_kill 0"}),
            "OOM kill": lambda: self.rows[4].update({"memory.events":"max 0\noom 1\noom_kill 1"}),
            "PID ceiling": lambda: self.rows[2].update({"pids.current":"129"}),
            "peak reset": lambda: self.rows[3].update({"memory.peak":"4096"}),
            "memory limit changed": lambda: self.limits.update({"memory.max":str(7<<30)}),
            "memory limit removed": lambda: self.limits.update({"memory.max":"max"}),
            "inconsistent memory": lambda: self.rows[2].update({"memory.current":"8193"}),
            "missing memory event": lambda: self.rows[2].update({"memory.events":"oom 0\noom_kill 0"}),
            "memory event reset": lambda: self.rows[1].update({"memory.events":"max 2\noom 0\noom_kill 0"}),
            "throttle reset": lambda: self.rows[2].update({"cpu.stat":self.rows[2]["cpu.stat"].replace("usec 15","usec 0")}),
            "throttle missing": lambda: self.rows[2].update({"cpu.stat":"usage_usec 500"}),
            "missing pressure": lambda: self.rows[2].update({"io.pressure":""}),
            "quota": lambda: self.limits.update({"cpu.max":"100000 100000"}),
            "swap": lambda: self.limits.update({"memory.swap.max":"max"}),
            "wrong path": lambda: [r["cgroup"].update(root="/unrelated/"+HOST[:12]+"-wrong") for r in [self.limits["first"],*self.rows]],
        }
        for name, change in changes.items():
            with self.subTest(name=name):
                self.setUp()
                change()
                with self.assertRaises((ValueError,KeyError)):
                    self.audit()


if __name__ == "__main__":
    unittest.main()
