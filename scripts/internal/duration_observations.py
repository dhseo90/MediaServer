# 파일 용도: 격리된 장시간 서버의 번들 요청 전후 값과 같은 빌드의 사건별 인코딩 실측을 보존한다.
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

from predev_idle_sample import unique_object
from recording_archive_fixture import compile_command

ROOT = Path(__file__).resolve().parents[2]


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_json(data):
    return json.loads(data, object_pairs_hook=unique_object)


def counters(obj, names):
    result = {key: obj[key] for key in names.split()}
    require(all(type(n) is int and 0 <= n < 2**53 for n in result.values()), "invalid counter")
    return result


def runtime(data):
    require(data["ok"] is True, "runtime unavailable")
    lifecycle = data["sourceLifecycle"]
    require(lifecycle["idle"] is True, "asset baseline must be idle")
    http = data["webrtcHttp"]
    channels = http["metadataDataChannel"]
    require(http["publishSources"] == [] and channels["sessions"] == [], "active media")
    return {
        "activity": counters(data["debugCounters"], "rtspEgressSessionCreatedCount rtspEgressSessionDestroyedCount "
                             "sharedStreamSubscriberAddedCount sharedStreamSubscriberRemovedCount analysisTapCreatedCount "
                             "analysisTapAttachedCount analysisTapDetachedCount metadataJsonBuildCount"),
        "sessions": counters(data["sessionManager"], "activeSessions resourceActiveSessions resourceActiveStreams "
                            "registryActiveStreams activeAnalysisTaps"),
        "lifecycle": counters(lifecycle, "clientSessionAliases activePublishSources activeMetadataClients"),
        "http": counters(http, "egressSessions publishSessions"),
        "subscriptions": counters(http["metadataSideChannel"], "activeSseClients activeWebSocketClients"),
        "dataChannel": counters(channels, "sentCount droppedCount skippedCount sendFailureCount"),
        "analysis": counters(data["analysisMatching"], "profileDocumentCount ruleDocumentCount activeTapCount"),
    }


def state(request):
    hashes = {}

    def get(route):
        body, _ = request("GET", route)
        hashes[route] = digest(body)
        return read_json(body)

    lab = runtime(get("/lab/runtime/status"))
    ops = runtime(get("/ops/api/runtime/status"))
    require(lab == ops, "lab and ops disagree")
    health = get("/ops/api/source-health")
    require(health["ok"] is True and health["schema"] == "media-server.ops.source-health.v1"
            and isinstance(health["sourceHealth"], list)
            and len(health["sourceHealth"]) == health["summary"]["total"], "source health differs")
    post = get("/lab/analysis/event-post/status")
    storage = get("/lab/analysis/event-storage/status")
    require(type(post["enabled"]) is bool and type(storage["enabled"]) is bool, "invalid event state")
    common = "queueSize enqueuedCount failedCount droppedCount "
    return {"lab": lab, "ops": ops,
            "health": counters(health["summary"], "total live connecting stale offline unknown"),
            "post": {"enabled": post["enabled"], **counters(post, common + "sentCount suppressedCount")},
            "storage": {"enabled": storage["enabled"], **counters(storage, common + "storedCount writeFailedCount")},
            "responseSha256": hashes, "monotonicNs": str(time.monotonic_ns())}


def assets():
    frontend = ROOT / "frontend"
    for surface in ("ops", "client"):
        directory = frontend / "dist" / surface
        entry, = read_json((directory / ".vite/manifest.json").read_bytes()).values()
        require(entry["isEntry"] is True and entry["src"] == f"src/{surface}.tsx" and entry["css"], "bundle entry")
        prefix = f"/{surface}/assets/vms/"
        for index, name in enumerate([entry["file"], *entry["css"]]):
            extension = "css" if index else "js"
            require(re.fullmatch(r"assets/[\w-]+-[\w-]+\." + extension, name, re.ASCII), "bundle filename")
            yield prefix + Path(name).name, (directory / name).read_bytes(), "text/css" if index else "text/javascript"
        yield prefix + "THIRD_PARTY_NOTICES.txt", (frontend / "THIRD_PARTY_NOTICES.txt").read_bytes(), "text/plain"


def probe(port):
    requests = []

    def request(method, route):
        # 리다이렉트·프록시·페이지 실행 없이 같은 loopback 대상의 요청 전부를 기록한다.
        started = time.monotonic_ns()
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            connection.request(method, route, headers={"Connection": "close"})
            response = connection.getresponse()
            # HTTPResponse.read는 HEAD 본문을 무조건 비운다. 연결 종료까지 실제 헤더 뒤 바이트를 검사한다.
            try:
                body = response.fp.read(1) if method == "HEAD" else response.read(8 * 1024 * 1024 + 1)
            finally:
                response.close()
            requests.append({"method": method, "route": route, "status": response.status, "readBytes": len(body),
                             "startedNs": str(started), "finishedNs": str(time.monotonic_ns())})
            require(response.status == 200 and len(body) <= 8 * 1024 * 1024, f"{method} {route} failed")
            return body, response.headers
        finally:
            connection.close()

    samples = [state(request)]
    for route, expected, mime in assets():
        for method in ("GET", "HEAD"):
            body, headers = request(method, route)
            require(headers.get_content_type() == mime and body == (expected if method == "GET" else b""),
                    "asset bytes or MIME differ")
            length = int(headers["Content-Length"])
            require(length == len(expected) > 0, "asset length differs")
            requests[-1].update(mime=mime, contentLength=length, bodySha256=digest(body))
            sample = state(request)
            for key in ("lab", "ops", "health", "post", "storage"):
                require(sample[key] == samples[0][key], f"{method} changed {key}")
            samples.append(sample)
    require(len(samples) > 1, "no asset requests")
    return {"loopbackPort": port, "requests": requests, "samples": samples}


def queued_files(root):
    # 각 사건의 자체 manifest와 실제 파일을 대조한다. 경로와 원문 대신 순서·크기·지문을 남긴다.
    identities = set()
    jobs = set()

    def media(file):
        stat = file.stat()
        identity = (stat.st_dev, stat.st_ino)
        require(identity not in identities and stat.st_nlink == 1 and stat.st_size > 0, "shared or empty artifact")
        identities.add(identity)
        return {"bytes": stat.st_size, "sha256": digest(file.read_bytes())}

    rows = []
    for i in range(42):
        event = f"queued-{i}"
        directory = root / "clips" / (event + ".clip")
        manifest = directory / "encoded/encoded-manifest.json"
        webm = directory / "encoded/event-clip.webm"
        encoded = read_json(manifest.read_bytes())
        bundle = read_json((directory / "frame-bundle-manifest.json").read_bytes())
        record = read_json((directory / "manifest.json").read_bytes())
        clip = record["encodedClip"]
        job = encoded["jobId"]
        require(bundle["eventId"] == encoded["eventId"] == event and bundle["captureWindow"]["eventMs"] == 200
                and encoded["captureWindow"]["eventMs"] == 200 and encoded["status"] == "completed"
                and re.fullmatch(event + r"-[0-9]+", job) and job == clip["jobId"] and job not in jobs,
                "event or job differs")
        require(record["eventId"] == event and record["timestampMs"] == 200 and bundle["frameCount"] == 14
                and len(bundle["frames"]) == 14, "record or bundle differs")
        jobs.add(job)
        require(clip["manifestPath"] == str(manifest) and clip["mediaPath"] == encoded["clip"]["storageKey"] == str(webm)
                and clip["byteSize"] == encoded["clip"]["byteSize"] == webm.stat().st_size
                and clip["frameCount"] == encoded["clip"]["frameCount"] == len(encoded["frameMap"]) == 14,
                "clip binding differs")
        frames = []
        for index, frame in enumerate(encoded["frameMap"]):
            file = directory / f"frame-{index + 1:04d}.jpg"
            pts = 100 * (index + 1)
            require(frame["sourceFrame"] == str(file) and frame["frameIndex"] == frame["encodedFrameIndex"] == index
                    and frame["ptsMs"] == pts and frame["relativeToEventMs"] == pts - 200, "frame mapping differs")
            original = bundle["frames"][index]
            require(original["path"] == str(file) and original["frameRef"]["ptsMs"] == pts, "bundle differs")
            frames.append({"index": frame["frameIndex"], "ptsMs": frame["ptsMs"],
                           "sequence": counters(original["frameRef"], "frameSeq")["frameSeq"],
                           "relativeToEventMs": frame["relativeToEventMs"], **media(file)})
        row = {"event": event, "job": job, "eventMs": bundle["captureWindow"]["eventMs"], "webm": media(webm),
               "frames": frames, "manifestSha256": digest(manifest.read_bytes())}
        require(len({frame["sequence"] for frame in frames}) == 14, "duplicate input sequence")
        if rows:
            require(row["webm"] == rows[0]["webm"] and frames == rows[0]["frames"], "reused media differs")
        rows.append(row)
    return rows


def file_digest(path):
    checksum = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            checksum.update(block)
    return checksum.hexdigest()


def event_clip(build, work):
    source = Path(__file__).with_name("event_clip_reuse_smoke.cpp").resolve()
    binary = work / "clip-smoke"
    output = work / "artifacts"
    archive = build / "libmedia_server_runtime.a"
    command = compile_command([str(source), str(archive), "-o", str(binary)])
    subprocess.run(command, check=True, timeout=120)
    launch = [str(binary), str(output)]
    if os.environ.get("MEDIA_SERVER_NATIVE_MEMORY_PREFIX"):
        os.environ.setdefault("MEDIA_SERVER_GST_CACHE_DIR", str(ROOT / ".media_server.gstreamer"))
        launch[:0] = ["bash", str(source.with_name("official_test_environment.sh")), "--private-media-child"]
    run = subprocess.run(launch, cwd=work, check=True, timeout=60, stdout=subprocess.PIPE)
    line, = re.findall(rb"^clip-observation=(.+)$", run.stdout, re.M)
    counts = counters(read_json(line), "frameEncodes webmEncodes enqueued stored queue failed dropped snapshotFailures "
                      "clipFailures reversedMatch replacedMatch blockedWrite mixedWrite retainedAfterFailure retryBytes "
                      "limit remainingAtLimit")
    attempts = {}
    for event in ("first", "second", "third", "retry"):
        directory = output / (event + ".clip")
        manifest = read_json((directory / "encoded/encoded-manifest.json").read_bytes())
        media = directory / "encoded/event-clip.webm"
        require(manifest["eventId"] == event and manifest["clip"]["byteSize"] == media.stat().st_size,
                "retry artifact differs")
        attempts[event] = {"eventMs": manifest["captureWindow"]["eventMs"], "frames": len(manifest["frameMap"]),
                           "bytes": media.stat().st_size, "sha256": file_digest(media)}
    return {"attempts": attempts, "sourceSha256": digest(source.read_bytes()), "binarySha256": file_digest(binary),
            "archiveSha256": file_digest(archive), "counts": counts, "events": queued_files(output)}


def step_detail(name, path):
    data = path.read_bytes()
    print(f"duration-step={name} {digest(data)}")
    if not name.startswith("codec-"):
        return
    text = data.decode("utf-8", errors="replace")
    routes = re.findall(r"^\[pass\] .*: RTSP (/[a-z0-9/]+) -> ([a-z0-9_]+/[a-z0-9_]+)$", text, re.M)
    offers = len(re.findall(r"^\[pass\] .*: WebRTC signaling session created \(.+\)$", text, re.M))
    (passed, failed, skipped), = re.findall(r"^\[summary\] pass=(\d+) fail=(\d+) skip=(\d+)$", text, re.M)
    require(int(passed) == len(routes) + offers and int(failed) == 0, "unaccounted codec results")
    print(f"duration-codec={name} {offers} {skipped} " + ",".join(route + "=" + pair for route, pair in routes))


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "step":
        step_detail(sys.argv[2], Path(sys.argv[3]))
        return
    port, build, parent = sys.argv[1:]
    require(0 < int(port) <= 65535, "loopback port required")
    os.umask(0o077)
    work = Path(parent).resolve(strict=True) / "duration-observations"
    work.mkdir(mode=0o700)
    report = {"assetProbe": probe(int(port)), "eventClip": event_clip(Path(build).resolve(strict=True), work)}
    raw = json.dumps(report, separators=(",", ":"), allow_nan=False).encode() + b"\n"
    with (work / "observed.json").open("xb") as output:
        output.write(raw)
    print("duration-observations-sha256=" + digest(raw))


if __name__ == "__main__":
    main()
