# 파일 용도: 제품을 띄우지 않고 장시간 관측의 요청 순서와 누락·변동 거부를 확인한다.
from contextlib import redirect_stdout
from email.message import Message
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import duration_observations as observations


class Connection:
    def __init__(self, host, port, timeout):
        if host != "127.0.0.1" or port != 12345 or timeout <= 0:
            raise AssertionError("wrong target")

    head_body = b""

    def request(self, method, route, headers):
        if headers != {"Connection": "close"}:
            raise AssertionError("missing close")
        self.method = method

    def getresponse(self):
        self.fp = io.BytesIO(self.head_body)
        self.status = 200
        self.headers = Message()
        self.headers["Content-Type"] = "text/javascript"
        self.headers["Content-Length"] = "3"
        return self

    def read(self, limit):
        return b"abc" if self.method == "GET" else b""

    def close(self):
        pass


def sample(value):
    return dict.fromkeys(("lab", "ops", "health", "post", "storage"), value)


class Observations(unittest.TestCase):
    @patch.object(observations.http.client, "HTTPConnection", Connection)
    @patch.object(observations, "assets", lambda: [("/asset", b"abc", "text/javascript")])
    def test_each_request_has_its_own_readback(self):
        with patch.object(observations, "state", return_value=sample(0)):
            report = observations.probe(12345)
        self.assertEqual(len(report["samples"]), 3)
        self.assertEqual([(r["method"], r["readBytes"]) for r in report["requests"]], [("GET", 3), ("HEAD", 0)])
        with patch.object(Connection, "head_body", b"x"), patch.object(observations, "state", return_value=sample(0)):
            with self.assertRaisesRegex(ValueError, "asset bytes"):
                observations.probe(12345)
        for changed in (1, 2):
            samples = [sample(0) for _ in range(3)]
            samples[changed]["post"] = 1
            with patch.object(observations, "state", side_effect=samples), self.assertRaisesRegex(ValueError, "changed post"):
                observations.probe(12345)

    def test_projection(self):
        self.assertEqual(observations.counters({"a": 2, "private": "omit"}, "a"), {"a": 2})
        for value in (None, True, -1, 2**53):
            with self.assertRaises(ValueError):
                observations.counters({"a": value}, "a")
        with self.assertRaises(KeyError):
            observations.counters({}, "a")
        with self.assertRaises(ValueError):
            observations.read_json('{"a":0,"a":1}')

    def test_codec_projection(self):
        with tempfile.TemporaryDirectory() as parent:
            path = Path(parent) / "codec.log"
            path.write_text("[pass] file: RTSP /default -> h264/aac\n"
                            "[pass] file: WebRTC signaling session created (private)\n"
                            "[summary] pass=2 fail=0 skip=1\n")
            output = io.StringIO()
            with redirect_stdout(output):
                observations.step_detail("codec-file", path)
            self.assertIn("duration-codec=codec-file 1 1 /default=h264/aac", output.getvalue())
            self.assertNotIn("private", output.getvalue())
            path.write_text("[summary] pass=2 fail=0 skip=1\n")
            with redirect_stdout(io.StringIO()), self.assertRaises(ValueError):
                observations.step_detail("codec-file", path)

    def test_decoded_media_requires_webm_vp8_and_every_frame(self):
        with tempfile.TemporaryDirectory() as parent, patch.object(observations.subprocess, "run") as run:
            file = Path(parent) / "clip.webm"
            file.write_bytes(b"not webm")
            with self.assertRaisesRegex(ValueError, "document type"):
                observations.decoded_clip(file, 14)
            run.assert_not_called()
            file.write_bytes(bytes.fromhex("1a45dfa301000000000000104282857765626d00"))
            for codec, frames, error in [("vp8", "14", b""), ("vp9", "14", b""),
                                         ("vp8", "13", b""), ("vp8", "14", b"decode error")]:
                run.return_value.stderr = error
                run.return_value.stdout = json.dumps({"format": {"format_name": "matroska,webm"},
                    "streams": [{"codec_name": codec, "nb_read_frames": frames}]}).encode()
                if codec == "vp8" and frames == "14" and not error:
                    self.assertEqual(observations.decoded_clip(file, 14)["decodedFrames"], 14)
                else:
                    with self.assertRaisesRegex(ValueError, "decoded clip"):
                        observations.decoded_clip(file, 14)

    def test_duplicate_sidecar_is_not_coverage(self):
        with tempfile.TemporaryDirectory() as parent:
            root = Path(parent)
            (root / "events.jsonl").write_text(('{"eventId":"same"}\n') * 42)
            with self.assertRaisesRegex(ValueError, "duplicate event"):
                observations.queue_sidecars(root, [{}] * 42)

    def test_foreign_job_rejected_before_media_read(self):
        with tempfile.TemporaryDirectory() as parent:
            directory = Path(parent) / "clips/queued-0.clip"
            (directory / "encoded").mkdir(parents=True)
            event = {"eventId": "queued-0", "captureWindow": {"eventMs": 200}}
            (directory / "frame-bundle-manifest.json").write_text(json.dumps(event))
            (directory / "manifest.json").write_text(json.dumps({"encodedClip": {"jobId": "queued-1-7"}}))
            (directory / "encoded/encoded-manifest.json").write_text(
                json.dumps(dict(event, status="completed", jobId="queued-1-7")))
            with self.assertRaisesRegex(ValueError, "event or job differs"):
                observations.queued_files(Path(parent))


if __name__ == "__main__":
    unittest.main()
