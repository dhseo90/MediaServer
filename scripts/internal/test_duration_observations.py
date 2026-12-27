# 파일 용도: 제품을 띄우지 않고 장시간 관측의 요청 순서와 누락·변동 거부를 확인한다.
from contextlib import redirect_stdout, redirect_stderr
from email.message import Message
import io
import json
from pathlib import Path
import tempfile
import subprocess
import unittest
from unittest.mock import MagicMock, patch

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
        self.route = route

    def getresponse(self):
        self.fp = io.BytesIO(self.head_body)
        self.status = 404 if self.route.endswith("/ice") else 200
        self.headers = Message()
        self.headers["Content-Type"] = "text/javascript"
        self.headers["Content-Length"] = "3"
        return self

    def read(self, limit):
        if self.status == 404:
            return b"unknown source session" if self.route.startswith("/whip/") else b"unknown session"
        return b"abc" if self.method == "GET" else b""

    def close(self):
        pass


def sample(value):
    return dict.fromkeys(("lab", "ops", "health", "post", "storage"), value)


class Observations(unittest.TestCase):
    def test_receiver_owner_and_raw_error_line(self):
        row = dict(invocation="cycle", iteration=2, pid=71)
        line = b"[webrtc-metadata] send failed session=peer error=Requested to send a string that is too large"
        owner = observations.digest(b"peer")
        error = dict(session=owner, number=2, ordinal=1, receiverLimit=True, line=observations.digest(line))
        probe = dict(ownerSha256=owner, writeErrors=[error])
        sample = dict(ownerSha256=observations.digest(b"other"), isolation=dict(probe=probe))
        bind = lambda log: observations.bind_receiver(row, sample, b"report", log, 1, 20)
        bind(b"start\n" + line + b"\n")
        self.assertEqual((probe["iteration"], probe["childNs"], probe["reportSha256"]),
                         (2, "19", observations.digest(b"report")))
        for raw in (b"start", b"start\n" + line + b"!", line):
            with self.assertRaises(ValueError):
                bind(raw)
        foreign = line.replace(b"peer", b"another")
        error["line"] = observations.digest(foreign)
        with self.assertRaises(ValueError):
            bind(b"start\n" + foreign)

    def test_busy_entry_preserves_only_targeted_fields_before_failure(self):
        for busy in (True,False):
            status = {"sourceLifecycle": dict.fromkeys(
                "activeSessions resourceActiveSessions resourceActiveStreams registryActiveStreams activeAnalysisTaps "
                "clientSessionAliases httpEgressSessions whipPublishSessions activePublishSources activeMetadataClients".split(),0),
                "debugCounters": dict.fromkeys(
                    "sharedStreamSubscriberAddedCount sharedStreamSubscriberRemovedCount analysisTapCreatedCount "
                    "analysisTapAttachedCount analysisTapDetachedCount".split(),0)}
            status["sourceLifecycle"].update(idle=not busy,resourceActiveStreams=1,private="dummy")
            if not busy:
                del status["debugCounters"]["analysisTapCreatedCount"]
            raw = json.dumps(status).encode()
            log = io.StringIO()
            with patch.object(observations.os, "getpgid", return_value=49), redirect_stdout(log):
                with self.assertRaisesRegex(Exception, "asset baseline|missing lifecycle"):
                    observations.observe_iteration("test",1,49,9001,lambda *_:(200,raw))
            self.assertNotIn("dummy",log.getvalue())
            entry, = json.loads(log.getvalue().split(" ",1)[1])["entry"]
            self.assertEqual((entry["pid"],entry["route"],entry["sha256"],entry["sourceLifecycle"]["resourceActiveStreams"]),
                             (49,"/lab/runtime/status",observations.digest(raw),1))
            self.assertGreater(int(entry["monotonicNs"]),0)

    def test_screen_span_requires_all_screens_same_session_and_full_interval(self):
        first = dict(iteration=1, primaryPid=81, pid=82, invocation="offline",
                     features={"live": {"startNs":"10","finishNs":"15"}, "search":{"startNs":"20","finishNs":"25"}})
        for minutes in (30, 120):
            end = minutes * 60_000_000_000
            last = {**first, "iteration": 2, "features":{key:{"startNs":str(end),"finishNs":str(end+n)}
                    for key, n in (("live", 10), ("search", 20))}}
            self.assertTrue(observations.screen_span(first, last, minutes, 2, 81, "offline"))
            last["features"]["search"]["finishNs"] = str(end+19)
            self.assertFalse(observations.screen_span(first, last, minutes, 2, 81, "offline"))
            for field, value in (("pid", 108), ("primaryPid", 108), ("invocation","other"), ("iteration",3)):
                with self.assertRaises(ValueError):
                    observations.screen_span(first, {**last, field:value}, minutes, 2, 81, "offline")


    def test_missing_media_rejects_substituted_path_existing_entry_and_symlink(self):
        with tempfile.TemporaryDirectory() as temp:
            work = Path(temp)
            names = dict(eventFrame="absent.snapshot.json", temporalContext="absent.clip.json",
                         bboxCrop="absent.bbox-crop.json", evidenceManifest="")
            refs = dict(schema="media-server.vlm-event-evidence-refs.v1", rawMediaEmbedded=False,
                        sourceUrlExposed=False, credentialMaterialExposed=False)
            refs.update({key: dict(path=name, available=False) for key, name in names.items()})
            self.assertEqual(set(observations.missing_refs(work, refs)), set(names))
            for key, name in names.items():
                bad = {**refs, key: dict(path="other", available=False)}
                with self.assertRaises(ValueError):
                    observations.missing_refs(work, bad)
                entry = work / (name or "evidence-manifest.json")
                for create in (entry.touch, lambda: entry.symlink_to(work / "unknown")):
                    create()
                    with self.assertRaises(ValueError):
                        observations.missing_refs(work, refs)
                    entry.unlink()

    def test_private_media_child(self):
        with tempfile.TemporaryDirectory() as temp:
            work = Path(temp).resolve()
            seen = []
            def child(command, **opts):
                self.assertEqual(command[2:], ["--private-media-child", "verification-only"])
                cache = Path(opts["env"]["MEDIA_SERVER_GST_CACHE_DIR"])
                self.assertEqual(cache.parent, work)
                self.assertEqual(cache.stat().st_mode & 0o777, 0o700)
                self.assertNotIn("GST_REGISTRY", opts["env"])
                self.assertTrue(opts["check"])
                self.assertEqual(opts["timeout"], 60)
                seen.append(cache)
                if len(seen) == 2:
                    raise subprocess.CalledProcessError(64, command)
            with patch.dict(observations.os.environ, {"MEDIA_SERVER_NATIVE_MEMORY_PREFIX":str(work),
                            "GST_REGISTRY":"foreign", "MEDIA_SERVER_GST_CACHE_DIR":"foreign"}), \
                    patch.object(observations.subprocess, "run", side_effect=child):
                observations.run_media_child(["verification-only"], work)
                with self.assertRaises(subprocess.CalledProcessError):
                    observations.run_media_child(["verification-only"], work, capture=False)
                self.assertEqual(observations.os.environ["GST_REGISTRY"], "foreign")
            self.assertEqual(len(set(seen)), 2)
            self.assertFalse(any(path.exists() for path in seen))

    @patch.object(observations.http.client, "HTTPConnection", Connection)
    @patch.object(observations, "assets", lambda: [("/asset", b"abc", "text/javascript")])
    def test_each_request_has_its_own_readback(self):
        with patch.object(observations, "state", return_value=sample(0)):
            report = observations.probe(12345)
        self.assertEqual(len(report["samples"]), 3)
        self.assertEqual([r["requests"][0]["status"] for r in report["rejected"]], [404]*3)
        with patch.object(observations,"state",side_effect=[sample(0)]*4+[sample(1)]):
            with self.assertRaisesRegex(ValueError, "invalid session changed"):
                observations.probe(12345)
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

    def codec_read(self, faults):
        trace, calls = {}, []
        sid = "/webrtc/session/secret-owner"
        def request(method, route):
            index = len(calls)
            calls.append((method, route))
            if index in faults:
                if faults[index] is None:
                    raise TimeoutError("private transport error")
                return faults[index]
            if index == 0:
                return 200, json.dumps({"sessionId":"secret-owner", "sessionToken":"private",
                                        "offer":"v=0\r\nm=video 9 RTP/AVP 96\r\n"}).encode()
            if method == "DELETE":
                return 200, b'{"ok":true}'
            if route == sid + "/ice" and ("DELETE", sid) not in calls:
                return 200, b'{"candidates":[]}'
            return 404, b"unknown source session" if route.startswith("/whip/") else b"unknown session"
        if faults:
            with self.assertRaises(ValueError):
                observations.codec_session(request, trace)
        else:
            observations.codec_session(request, trace)
        self.assertNotIn("private", json.dumps(trace))
        self.assertNotIn("secret-owner", json.dumps(trace))
        if 0 in faults and faults[0] is None:
            self.assertEqual(len(calls), 1)
        else:
            self.assertEqual(calls[-2:], [("DELETE", sid), ("GET", sid+"/ice")])
        return trace

    def test_codec_ownership_and_independent_retirement(self):
        self.codec_read({0:None})
        self.codec_read({0:(200,b'{"sessionId":"secret-owner","offer":""}')})
        for index in (1,2,3,4,5,6,7):
            trace = self.codec_read({index:(500,b"private")})
            self.assertEqual(trace["steps"][index]["status"], 500)
        self.codec_read({6:(200,b'{"ok":false}')})
        self.codec_read({7:(404,b"foreign")})
        trace = self.codec_read({2:None,3:None,4:(200,b"{}")})
        self.assertEqual([r["phase"] for r in trace["errors"]], ["invalid","delete","absent"])

    def test_codec_cli_preserves_auth_and_stops_on_unconfirmed_cleanup(self):
        # 실제 HTTP 어댑터의 상태 코드 분리와 로그 정제까지 검사한다. 외부 연결은 없다.
        created = json.dumps({"sessionId":"secret", "offer":"v=0\r\nm=video 9 RTP/AVP 96\r\n"}).encode()
        alive = b'{"candidates":[]}\n200'
        gone = b"unknown session\n404"
        for index, code in [(None,0),(0,2),(2,1),(6,1),(7,2)]:
            replies = [created+b"\n200", alive, gone, gone, b"unknown source session\n404",
                       alive,b'{"ok":true}\n200',gone]
            if index is not None:
                replies[index] = b"private\n500"
            if index == 2:
                # 첫 거부 판독 실패 후 남은 세 요청을 건너뛰고 즉시 반환을 수행한다.
                replies = replies[:3] + replies[-2:]
            out = io.StringIO()
            with patch.object(observations.subprocess,"run") as invoke, redirect_stdout(out):
                invoke.side_effect = [observations.subprocess.CompletedProcess([],0,stdout=row) for row in replies]
                try:
                    observations.run_codec("http://127.0.0.1","file=local","10","cookie-path")
                    actual = 0
                except SystemExit as error:
                    actual = error.code
            self.assertEqual(actual, code, index)
            self.assertNotRegex(out.getvalue(), "cookie-path|secret|private|m=video")
            commands = [c.args[0] for c in invoke.call_args_list]
            self.assertTrue(all(args[args.index("-b")+1] == "cookie-path" for args in commands))
            self.assertEqual(sum(args[-2] == "POST" for args in commands), 1)
            self.assertEqual(len(commands), 1 if index == 0 else (5 if index == 2 else 8))
            if index != 0:
                self.assertEqual([args[-2] for args in commands[-2:]], ["DELETE","GET"])
                self.assertTrue(commands[-1][-1].endswith("/session/secret/ice"))

    def test_whip_owner_precedes_cleanup(self):
        # 실제 게시자의 응답·종료 함수를 호출한다. 미디어와 전송은 시작하지 않는다.
        import runpy
        with patch.dict("sys.modules", {"gi":MagicMock(), "gi.repository":MagicMock()}):
            publisher = runpy.run_path(str(Path(__file__).with_name("whip_publish_test.py")))["WhipPublisher"]
        for code, name, sid, owned in [(200,"src","sid",False),(201,"other","sid",False),
                                      (201,"src","../",False),(201,"src","sid",True)]:
            peer = publisher("http://127.0.0.1", "src", 0)
            peer.webrtc = MagicMock()
            promise = MagicMock()
            promise.get_reply().get_value().sdp.as_text.return_value = "offer"
            peer.set_remote_answer = MagicMock(side_effect=ValueError("answer refused"))
            peer.http_json = MagicMock(side_effect=[
                (code, {}, json.dumps(dict(sessionId=sid,sourceId=name,answer="answer")).encode()),
                (200, {}, b'{"ok":true}')])
            captured = io.StringIO()
            with redirect_stdout(captured):
                peer.on_offer_created(promise)
                peer.cleanup()
                peer.cleanup()
            self.assertTrue(peer.negotiation_error)
            self.assertNotIn("[publisher-ready]",captured.getvalue())
            self.assertEqual("session created:" in captured.getvalue(),owned)
            if owned:
                reads = MagicMock(side_effect=[(404,b"unknown source session"),
                                               (200,b'{"webrtcHttp":{"publishSources":[]}}')])
                with self.assertRaisesRegex(ValueError,"publisher negotiation incomplete"):
                    observations.retired_publisher(captured.getvalue(), "src", reads)
                self.assertEqual([call.args for call in reads.call_args_list],
                                 [("GET","/whip/publish/session/sid/ice"),("GET","/lab/runtime/status")])
            self.assertEqual(peer.session_id, sid if owned else None)
            self.assertEqual([call.args[0] for call in peer.http_json.call_args_list],
                             ["POST","DELETE"] if owned else ["POST"])
            if owned:
                self.assertEqual(peer.http_json.call_args_list[-1].args[1], "/whip/publish/session/sid")

    def test_local_provider_offer_stops_before_http(self):
        import runpy
        with patch.dict("sys.modules", {"gi": MagicMock(), "gi.repository": MagicMock()}):
            module = runpy.run_path(str(Path(__file__).with_name("whip_publish_test.py")))
        publisher = module["WhipPublisher"]
        video = "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:v\r\na=rtpmap:96 H264/90000\r\n"
        audio = "m=audio 0 UDP/TLS/RTP/SAVPF 111\r\na=mid:a\r\na=bundle-only\r\na=rtpmap:111 OPUS/48000/2\r\n"
        good = "v=0\r\na=group:BUNDLE v a\r\n" + video + audio
        for text, expected in [
            (good, True), (good.replace("/2", "").replace("\r\n", "\n"), True),
            (good.replace("BUNDLE v a", "BUNDLE v b"), False),
            (good.replace("video 9", "video 0"), False),
            (good.replace("a=group", "a=recvonly\r\na=group"), False),
            (good.replace("a=group", "a=inactive\r\na=group"), False),
            (good.replace("a=group", "a=inactive\r\na=group").replace("a=mid:", "a=sendonly\r\na=mid:"), True),
            (good.replace(video, ""), False), (good.replace(audio, ""), False),
            (good.replace("96 H264", "111 H264"), False), (good.replace("111 OPUS", "96 OPUS"), False),
            (good.replace("SAVPF 96", "SAVPF 97"), False), (good.replace("H264", "VP8"), False),
            (good.replace("OPUS", "PCMU"), False), (good.replace("48000", "8000"), False),
            (good.replace("a=bundle-only", "a=inactive"), False), (good + audio, False),
            (good.replace("m=audio", "m=application"), False),
            (good + "a=rtpmap:111 PCMU/8000\r\n", False),
            (good.replace("a=rtpmap:96 H264/90000", "") + "a=rtpmap:96 H264/90000\r\n", False),
        ]:
            peer = publisher("http://127.0.0.1", "local", 0)
            peer.prepare_only = True
            peer.webrtc = MagicMock()
            peer.http_json = MagicMock(side_effect=AssertionError("unexpected HTTP"))
            promise = MagicMock()
            sdp = promise.get_reply().get_value().sdp
            sdp.as_text.return_value = text
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                peer.on_offer_created(promise)
            sdp.as_text.assert_called_once_with()
            sdp.get_media.assert_not_called()
            peer.webrtc.emit.assert_not_called()
            self.assertEqual(peer.negotiation_done.is_set(), expected)
            self.assertEqual(peer.negotiation_error is None, expected)
            peer.http_json.assert_not_called()

        peer = publisher("http://127.0.0.1", "local", 0)
        peer.prepare_only = True
        gst = module["Gst"]
        pipeline = gst.parse_launch.return_value
        pipeline.set_state.side_effect = [gst.StateChangeReturn.FAILURE, gst.StateChangeReturn.SUCCESS]
        with self.assertRaisesRegex(RuntimeError, "failed to start"):
            peer.start()
        pipeline.set_state.assert_called_with(gst.State.NULL)
        pipeline.get_bus().remove_signal_watch.assert_called_once()
        pipeline.set_state.side_effect = [gst.StateChangeReturn.FAILURE]
        with self.assertRaisesRegex(RuntimeError, "cleanup incomplete"):
            peer.cleanup()
        errors = io.StringIO()
        pipeline.set_state.side_effect = [gst.StateChangeReturn.FAILURE, gst.StateChangeReturn.FAILURE]
        with redirect_stderr(errors), self.assertRaisesRegex(RuntimeError, "cleanup incomplete"):
            peer.start()
        self.assertIn("failed to start publisher pipeline", errors.getvalue())
        self.assertIn("publisher-cleanup-failure", errors.getvalue())

    def test_provider_exec_isolates_macos_and_preserves_linux(self):
        shell = Path(__file__).with_name("verify_codec_matrix.sh").read_text()
        start = shell.index("run_python_media_provider() {")
        function = shell[start:shell.index("\n}", start) + 2]
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            for subdir in ("bin", "lib/girepository-1.0", "lib/gio/modules"):
                (base/subdir).mkdir(parents=True)
            python = base/"bin/python3"
            python.write_text('#!/bin/sh\nprintf "%s|%s|%s|%s\\n" "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX-unset}" '
                              '"${GI_TYPELIB_PATH-unset}" "${GST_REGISTRY-unset}" "$1"\nexit 17\n')
            python.chmod(0o700)
            (base/"env_common.sh").write_text('media_server_apply_homebrew_gst_env() { '
                'test -z "${DYLD_LIBRARY_PATH-}${GST_PLUGIN_PATH-}${PYTHONPATH-}" || return 1; '
                'export GI_TYPELIB_PATH="$HOMEBREW_PREFIX/lib/girepository-1.0" GST_REGISTRY=provider; }\n')
            env = {"HOME":directory, "PATH":f"{base}/bin:/usr/bin:/bin", "HOMEBREW_PREFIX":directory,
                   "SCRIPT_DIR":directory, "MEDIA_SERVER_NATIVE_MEMORY_PREFIX":"sdk", "GI_TYPELIB_PATH":"sdk",
                   "GST_REGISTRY":"sdk", "GST_PLUGIN_PATH":"sdk", "PYTHONPATH":"sdk", "DYLD_LIBRARY_PATH":"sdk"}
            for platform, expected in [("Darwin", f"unset|{base}/lib/girepository-1.0|provider|-EBsu"),
                                       ("Linux", "sdk|sdk|sdk|-u")]:
                shell = f'uname() {{ echo {platform}; }}\n{function}\nrun_python_media_provider "$SCRIPT_DIR/serve_test_rtsp_source.py"'
                result = subprocess.run(["/bin/bash","-c",shell], env=env, capture_output=True, text=True)
                self.assertEqual(result.returncode, 17, result.stderr)
                self.assertEqual(result.stdout.strip(), expected)

    def test_publish_and_consume_are_distinct(self):
        sha = observations.digest
        owner = sha(b"session")
        source = sha(b"source")
        offer = dict(sourceSha256=source, ownerSha256=owner, status=201,
                     offerSha256=sha(b"offer"), answerSha256=sha(b"answer"))
        deleted = dict(ownerSha256=owner, status=200, bodySha256=sha(b"ok"))
        text = ("[publisher-offer] " + json.dumps(offer) +
                "\n[publisher] session created: session sourceId=source\n[publisher-ready] " + owner +
                "\n[publisher-delete] " +
                json.dumps(deleted) + "\n")
        absent = 404, b"unknown source session"
        registry = 200, b'{"webrtcHttp":{"publishSources":[]}}'
        def inspect(log, replies):
            stream = iter(replies)
            return observations.retired_publisher(log, "source", lambda m,p: next(stream))
        for foreign in (text.replace(owner, "f"*64, 1), text.replace(source, "f"*64, 1), text+text):
            with self.assertRaises(ValueError):
                observations.retired_publisher(foreign, "source", lambda *_: self.fail("foreign access"))
        calls = []
        def lose_reply(method, path):
            calls.append((method, path))
            if method == "DELETE":
                raise TimeoutError("reply lost")
            return (200,b"{}") if len(calls) == 1 else absent
        with self.assertRaises(TimeoutError):
            observations.retired_publisher(text, "source", lose_reply)
        self.assertEqual([m for m,_ in calls], ["GET","DELETE","GET"])
        self.assertEqual(calls[0], calls[2])
        # 협상 이전 소유 기록만 남은 경우에도 실제 반환을 확인하며 두 실패를 분리한다.
        early = text.split("[publisher-ready]")[0]
        with self.assertRaises(ValueError):
            inspect(text.replace("[publisher-ready]", "[premature]"), [absent, registry])
        trace = []
        replies = MagicMock(side_effect=[(200,b"{}"), TimeoutError("private"), ConnectionError("private")])
        with self.assertRaises(ConnectionError):
            observations.retired_publisher(early, "source", replies, trace)
        self.assertEqual([(r["phase"],r.get("error")) for r in trace],
                         [("afterChild",None),("emergencyDelete","TimeoutError"),("afterEmergency","ConnectionError")])
        self.assertNotIn("private", json.dumps(trace))
        good = inspect(text, [absent, registry])
        self.assertEqual(good["deleted"], deleted)
        for wrong, replies in [
            (text.replace(owner, "f"*64, 1), [absent, registry]),
            (text.replace("201","400",1), [absent, registry]),
            (text, [absent, (200,b'{"webrtcHttp":{"publishSources":[{"sourceId":"source"}]}}')]),
            (text, [(200, b"{}"), (200,b'{"ok":true}'), absent]),
            (text, [(404,b"not found")]),
        ]:
            with self.assertRaises(ValueError):
                inspect(wrong, replies)

    def test_rtsp_probe_and_summary_reject_missing_or_mismatched_media(self):
        # 실제 셸 판독과 최종 집계를 호출한다. 네트워크와 ffprobe 입력만 격리한다.
        text = Path(__file__).with_name("verify_codec_matrix.sh").read_text()
        def function(name):
            start = text.index("\n"+name+"() {")
            return text[start:text.index("\n}", start)+2]
        summary = text[text.index('  echo "[summary] pass='):text.rindex('\n}')]
        script = "\n".join([function(name) for name in ("log_pass","log_fail","verify_rtsp_case")] + [
            'set -eu', 'PASS_COUNT=0 FAIL_COUNT=0 SKIP_COUNT=0 DIAG_FAILED=0 DIAG_DIR=',
            'RTSP_ADDRESS=127.0.0.1 RTSP_PORT=0 ROUTE=offline',
            'probe_rtsp_url() { printf "%s\\n" "$PROBE"; return "$EXIT"; }',
            'verify_rtsp_case file q /h265 hevc aac 1 || true', summary])
        good = "stream|hevc|video\nstream|aac|audio"
        for probe, status, expected in [(good,0,0),(good,1,1),("",0,1),
                                        (good.replace("hevc","h264"),0,1),(good.splitlines()[0],0,1)]:
            read = subprocess.run(["/bin/bash","-c",script], env={"PROBE":probe,"EXIT":str(status),
                                  "PATH":"/usr/bin:/bin"},capture_output=True,text=True)
            self.assertEqual(read.returncode,expected,read.stderr)
            self.assertIn(f"[summary] pass={1-expected} fail={expected} skip=0",read.stdout)
            self.assertEqual("[pass] file: RTSP /h265 -> hevc/aac" in read.stdout,expected==0)

    def test_preflight_early_return_releases_owned_rtsp_before_next_input(self):
        text = Path(__file__).with_name("verify_codec_matrix.sh").read_text()
        start = text.rindex('  while IFS= read -r source_json; do')
        loop = text[start:text.index('done < <(load_config)', start)+len('done < <(load_config)')]
        # 제품 기동 없이 실제 반복 경계를 사용해 조기 반환·정리 오류·정상 종료를 대조한다.
        shell = """
set -eu
RTSP_PROVIDER_PID=
load_config() { echo first; echo second; }
verify_source() {
  [[ -z "$RTSP_PROVIDER_PID" ]] || exit 9
  RTSP_PROVIDER_PID="$1"
  if [[ "$1" == first ]]; then echo preflight-failure; return; fi
  stop_rtsp_provider
}
stop_rtsp_provider() {
  echo "release-$RTSP_PROVIDER_PID"
  RTSP_PROVIDER_PID=
  return "$STOP"
}
""" + loop
        for status, wanted in [(0,0),(1,2)]:
            run = subprocess.run(["/bin/bash","-c",shell], env={"STOP":str(status)}, capture_output=True,text=True)
            self.assertEqual(run.returncode,wanted,run.stderr)
            self.assertEqual(run.stdout.splitlines(),["preflight-failure","release-first"]+([] if status else ["release-second"]))

    def test_codec_projection(self):
        with tempfile.TemporaryDirectory() as parent:
            path = Path(parent) / "codec.log"
            row = self.codec_read({})
            line = "[codec-session] " + json.dumps(row) + "\n"
            correct = ("[pass] file: RTSP /default -> h264/aac\n" + line +
                       "[pass] file: WebRTC signaling session created (" + row["ownerSha256"] +
                       ")\n[summary] pass=2 fail=0 skip=1\n")
            path.write_text(correct)
            output = io.StringIO()
            with redirect_stdout(output):
                observations.step_detail("codec-file", path)
            self.assertIn("duration-codec=codec-file 1 1 /default=h264/aac", output.getvalue())
            for bad in (correct.replace(line,""),correct.replace(line,line+line),
                        correct.replace(row["ownerSha256"], "0"*64, 1),"[summary] pass=2 fail=0 skip=1\n"):
                path.write_text(bad)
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
                    "frames":[{"pts_time":str(i / 10)} for i in range(14)],
                    "streams": [{"codec_name": codec, "nb_read_frames": frames}]}).encode()
                if codec == "vp8" and frames == "14" and not error:
                    media = observations.decoded_clip(file, 14)
                    self.assertEqual(media["decodedFrames"], 14)
                    self.assertEqual(media["ptsMs"], list(range(0,1400,100)))
                    for bad in ("nan","1.0011"):
                        altered = json.loads(run.return_value.stdout)
                        altered["frames"][-1]["pts_time"] = bad
                        run.return_value.stdout = json.dumps(altered).encode()
                        with self.assertRaisesRegex(ValueError,"decoded PTS"):
                            observations.decoded_clip(file,14)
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
