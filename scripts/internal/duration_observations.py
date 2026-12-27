# 파일 용도: 격리된 장시간 서버의 번들 요청 전후 값과 같은 빌드의 사건별 인코딩 실측을 보존한다.
from decimal import Decimal
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import tempfile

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

    def request(method, route, status=200):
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
            require(response.status == status and len(body) <= 8 * 1024 * 1024, f"{method} {route} failed")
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
    # 정적 자산 대조가 끝난 뒤 같은 감독 서버의 잘못된 ID를 각각 확인한다.
    asset_requests, requests = requests, []
    rejected = []
    for prefix, message in MISSING_SESSION.items():
        route = prefix + "/" + os.urandom(20).hex() + "/ice"
        body, _ = request("GET", route, 404)
        require(body == message, "unexpected unknown session response")
        after = state(request)
        for key in ("lab", "ops", "health", "post", "storage"):
            require(after[key] == samples[0][key], "invalid session changed " + key)
        rejected.append({"requests": requests, "errorSha256": digest(body), "after": after})
        requests = []
    return {"loopbackPort": port, "requests": asset_requests, "samples": samples, "rejected": rejected}


MISSING_SESSION = {"/webrtc/session": b"unknown session", "/whep/session": b"unknown session",
                   "/whip/publish/session": b"unknown source session"}


def decoded_clip(file, count):
    # 같은 바이트는 한 번 판독한다. 컨테이너의 문서 유형과 실제 디코딩 프레임을 함께 확인한다.
    with file.open("rb") as stream:
        header = stream.read(64)
    require(header.startswith(bytes.fromhex("1a45dfa3")) and
            any(bytes.fromhex("4282") + bytes([132 + n]) + b"webm" + bytes(n) in header for n in range(5)),
            "WebM document type differs")
    run = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries",
                          "stream=codec_name,nb_read_frames:format=format_name:frame=pts_time", "-of", "json", str(file)],
                         capture_output=True, check=True, timeout=15)
    data = read_json(run.stdout)
    require(not run.stderr and "webm" in data["format"]["format_name"].split(",")
            and data["streams"] == [{"codec_name": "vp8", "nb_read_frames": str(count)}], "decoded clip differs")
    pts = [Decimal(row["pts_time"]) * 1000 for row in data["frames"]]
    require(len(pts) == count and all(v.is_finite() and v == int(v) for v in pts), "decoded PTS missing")
    return {"ptsMs": list(map(int, pts)), "container": "webm", "codec": "vp8", "decodedFrames": int(data["streams"][0]["nb_read_frames"])}


def clip_evidence(directory, trigger, count, decoded):
    # 저장 시각이 다른 사건도 각자의 원본·선택 근거와 상대 시각으로 판독한다.
    event = directory.name.removesuffix(".clip")
    files = ["manifest.json", "frame-bundle-manifest.json", "evidence-manifest.json", "encoded/encoded-manifest.json"]
    raw_manifests = {f: (directory / f).read_bytes() for f in files}
    record, bundle, evidence, encoded = [read_json(raw_manifests[f]) for f in files]
    clip = record["encodedClip"]
    links = encoded["evidenceLinks"]
    artifacts = evidence["artifacts"]
    webm = directory / "encoded/event-clip.webm"
    require(all(x["eventId"] == event for x in (record, bundle, evidence, encoded))
            and record["recorded"] is True and record["captureStatus"] == "recorded"
            and record["timestampMs"] == trigger == bundle["captureWindow"]["eventMs"]
            and record["captureWindow"] == bundle["captureWindow"] == encoded["captureWindow"]
            and record["frameBundleManifest"] == links["frameBundleManifestStorageKey"]
            == artifacts["frameBundle"]["manifestPath"] == str(directory / files[1])
            and record["evidenceManifest"] == links["evidenceManifestStorageKey"] == str(directory / files[2])
            and clip["manifestPath"] == str(directory / files[3]) and clip["mediaPath"] == str(webm)
            and clip["status"] == encoded["status"] == "completed"
            and clip["jobId"] == encoded["jobId"] and clip["byteSize"] == webm.stat().st_size
            and clip["cleanupDeletedEntries"] == encoded["cleanup"]["deletedEntries"]
            and encoded["cleanup"]["partialOutputDeleted"] is True, "clip evidence linkage differs")
    for boundary in (clip, evidence["nonVmsBoundary"], encoded["nonVmsBoundary"]):
        require(boundary["continuousRecording"] is False and boundary["archiveApi"] is False, "archive scope changed")
    require(evidence["nonVmsBoundary"]["vmsNvrArchiveApi"] is False
            and encoded["nonVmsBoundary"]["vmsArchiveApi"] is False
            and encoded["nonVmsBoundary"]["boundedShortSegment"] is True, "clip scope changed")
    # 저장 여부 플래그와 실물 필드를 따로 검사한다. 중첩된 원문도 허용하지 않는다.
    pending = [record, bundle, evidence, encoded]
    fields = 0
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            fields += len(value)
            require(not any(re.fullmatch(r"(raw[_-]?)?(prompt|providerRequestBody|providerResponse|rawResponse)",
                                         key, re.I) for key in value), "raw prompt or provider material")
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)
    for policy in (evidence["privacy"], encoded["privacy"]):
        require(policy["rawPromptStored"] is False and all(value is False for value in policy.values()),
                "clip privacy differs")
    require(count == len(record["frames"]) == len(bundle["frames"]) == len(encoded["frameMap"]), "frame count differs")
    offsets = []
    phases = {"pre": 0, "event": 0, "post": 0}
    for index, (row, frame, mapped) in enumerate(zip(record["frames"], bundle["frames"], encoded["frameMap"])):
        pts = (index + 1) * 100
        offset = pts - trigger
        phase = "pre" if offset < 0 else "post" if offset > 0 else "event"
        file = directory / f"frame-{index + 1:04d}.jpg"
        ref = frame["frameRef"]
        require(row["index"] == frame["index"] == mapped["frameIndex"] == mapped["encodedFrameIndex"] == index
                and row["path"] == frame["path"] == mapped["sourceFrame"] == str(file) and file.is_file()
                and row["ptsMs"] == ref["ptsMs"] == mapped["ptsMs"] == pts and frame["phase"] == phase
                and ref["relativeToEventMs"] == mapped["relativeToEventMs"] == offset, "foreign frame or time")
        phases[phase] += 1
        offsets.append(offset)
        if phase == "event":
            for key in ("eventFrame", "representativeImage"):
                selected = artifacts[key]
                require(selected["path"] == str(file) and selected["frameRef"] == ref
                        and selected["artifactId"] == links[key + "ArtifactId"], "foreign selected frame")
    choice = artifacts["representativeImage"]
    require(phases["event"] == 1 and bundle["phaseCounts"] == phases and choice["selected"] is True
            and choice["sameAsEventFrame"] is True and choice["selectionReason"] == "event-frame-is-trigger-time-evidence",
            "representative selection differs")
    key = (file_digest(webm), count)
    if key not in decoded:
        decoded[key] = decoded_clip(webm, count)
    # 원본 PTS와 WebM의 상대 PTS는 다른 축이다. 같은 FrameRef로 양쪽 시간축을 잇는다.
    clock = encoded["ptsMapping"]
    actual = decoded[key]["ptsMs"]
    mapped_pts = [r["clipPtsMs"] for r in clock["frames"]]
    require(clock["timescale"] == 1000 and clock["eventSourcePtsMs"] == trigger
            and mapped_pts == actual and actual[0] == 0
            and all(a < b for a, b in zip(actual, actual[1:]))
            and clock["eventClipPtsMs"] == actual[offsets.index(0)]
            and all(link["frameRef"] == frame["frameRef"] and link["relativeToEventMs"] == offset
                    for link, frame, offset in zip(clock["frames"], bundle["frames"], offsets)),
            "decoded PTS and FrameRef differ")
    return {"mappedPtsMs": mapped_pts, "eventClipPtsMs": clock["eventClipPtsMs"],
            "manifestDigests": {f: file_digest(directory / f) for f in files}, "triggerMs": trigger,
            "privacyScan": {"event": event, "fields": fields, "rawFields": 0,
                            "files": {f: digest(raw_manifests[f]) for f in files}},
            "relativeMs": offsets, "phases": phases, "selectedIndex": offsets.index(0),
            "selectionReason": choice["selectionReason"], "cleanup": encoded["cleanup"],
            "privacy": [evidence["privacy"], encoded["privacy"]], "scope": [evidence["nonVmsBoundary"],
            encoded["nonVmsBoundary"]], "media": decoded[key], "mediaSha256": key[0]}


def reference_privacy(refs):
    # 경로는 이후 원본 디렉터리와 직접 대조한다. 자유 필드나 바이트 본문을 참조로 보고하지 않는다.
    flags = ("rawMediaEmbedded", "sourceUrlExposed", "credentialMaterialExposed")
    kinds = {"eventFrame": "snapshot", "temporalContext": "clip-manifest",
             "evidenceManifest": "evidence-manifest", "bboxCrop": "bbox-crop"}
    require(set(refs) == {"schema", "inputMode", *flags, *kinds}
            and refs["inputMode"] == "event-short-evidence-ref-only"
            and all(refs[k] is False for k in flags), "private event material")
    for key, kind in kinds.items():
        item = refs[key]
        extra = {"bboxCrop": {"bbox"}, "evidenceManifest": {"schema"},
                 "temporalContext": {"previousFrameRef", "eventFrameRef", "nextFrameRef", "frameBundleManifest"}}
        require(set(item) == {"kind", "available", "path"} | extra.get(key, set())
                and item["kind"] == kind and type(item["available"]) is bool, "unknown reference content")
    require(refs["evidenceManifest"]["schema"] == "media-server.event-evidence-contract.v1"
            and all(refs["temporalContext"][k + "Ref"] == "vlmInputRefs." + k
                    for k in ("previousFrame", "eventFrame", "nextFrame")), "wrong frame reference")
    box = refs["bboxCrop"]["bbox"]
    require(set(box) == {"x", "y", "width", "height"} and all(type(v) in (int, float) for v in box.values()),
            "invalid reference bounds")
    return {k: refs[k] for k in flags}


def evidence_refs(refs, expected):
    require(refs["schema"] == "media-server.vlm-event-evidence-refs.v1" and
            all(refs[key] is False for key in ("rawMediaEmbedded", "sourceUrlExposed", "credentialMaterialExposed")),
            "unsafe media reference")
    samples = {}
    for key, file in expected.items():
        ref = refs[key]
        exists = file.is_file() and not file.is_symlink() and file.stat().st_size > 0
        require(ref["available"] is exists and ref["path"] == str(file), "media reference differs")
        samples[key] = {"available": ref["available"], "exists": exists}
    return samples


def missing_refs(work, refs):
    # 제품의 빈 manifest 참조와 표식 이름을 구분하고 실제 자식 작업 디렉터리에서 부재를 관측한다.
    names = {"eventFrame": "absent.snapshot.json", "bboxCrop": "absent.bbox-crop.json",
             "temporalContext": "absent.clip.json", "evidenceManifest": ""}
    samples = evidence_refs(refs, {})
    for key, name in names.items():
        require(refs[key]["path"] == name and refs[key]["available"] is False, "wrong absent reference")
        entry = work / (name or "evidence-manifest.json")
        try:
            entry.lstat()
        except FileNotFoundError:
            samples[key] = {"available": refs[key]["available"], "exists": False, "path": name}
        else:
            raise ValueError("missing reference points to an existing entry")
    return samples


def queue_sidecars(root, rows, count=42):
    records = [read_json(line) for line in (root / "events.jsonl").read_bytes().splitlines()]
    by_id = {r["eventId"]: r for r in records}
    require(len(records) == len(by_id) == len(rows) == count, "missing or duplicate event")
    for row in rows:
        event = row["event"]
        record = by_id[event]
        image = root / "snapshots" / (event + ".snapshot.jpg")
        sidecar = image.with_suffix(".json")
        snapshot = read_json(sidecar.read_bytes())
        require(record["updateTime"] == snapshot["timestampMs"] == snapshot["framePtsMs"] == row["eventMs"]
                and snapshot["eventId"] == event and snapshot["recorded"] is True
                and record["snapshotPath"] == snapshot["mediaPath"] == str(image)
                and snapshot["byteSize"] == image.stat().st_size > 0
                and record["clipPath"] == str(root / "clips" / (event + ".clip") / "manifest.json"),
                "event sidecar differs")
        directory = root / "clips" / (event + ".clip")
        refs = record["metadata"]["vlmEvidenceRefs"]
        if count == 440:
            row["referencePrivacy"] = reference_privacy(refs)
            crop = refs["bboxCrop"]
            require(not crop["available"] and crop["path"] == "" and
                    refs["temporalContext"]["frameBundleManifest"] == str(directory / "frame-bundle-manifest.json"),
                    "unowned reference")
            row["referenceSha256"] = digest(json.dumps(refs, sort_keys=True).encode())
        row["references"] = evidence_refs(refs, {
            "eventFrame": image, "temporalContext": directory / "manifest.json",
            "evidenceManifest": directory / "evidence-manifest.json"})
        row["snapshot"] = {"ptsMs": snapshot["framePtsMs"], "bytes": snapshot["byteSize"],
                           "sha256": file_digest(image), "sidecarSha256": file_digest(sidecar)}
    return rows


def queued_files(root, decoded=None, *, series=False):
    count, frame_count = (440, 15) if series else (42, 14)
    if decoded is None:
        decoded = {}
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
    for i in range(count):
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
        require(record["eventId"] == event and record["timestampMs"] == 200 and bundle["frameCount"] == frame_count
                and len(bundle["frames"]) == frame_count, "record or bundle differs")
        jobs.add(job)
        require(clip["manifestPath"] == str(manifest) and clip["mediaPath"] == encoded["clip"]["storageKey"] == str(webm)
                and clip["byteSize"] == encoded["clip"]["byteSize"] == webm.stat().st_size
                and clip["frameCount"] == encoded["clip"]["frameCount"] == len(encoded["frameMap"]) == frame_count,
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
        require(len({frame["sequence"] for frame in frames}) == frame_count, "duplicate input sequence")
        if rows:
            require(row["webm"] == rows[0]["webm"] and frames == rows[0]["frames"], "reused media differs")
        row["evidence"] = clip_evidence(directory, 200, frame_count, decoded)
        rows.append(row)
    return queue_sidecars(root, rows, count)


def file_digest(path):
    checksum = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            checksum.update(block)
    return checksum.hexdigest()


def run_media_child(launch, work, *, capture=True):
    # 컴파일 환경은 유지한다. 실행 자식마다 소유한 캐시와 registry만 쓰고 예외 경로도 회수한다.
    env = os.environ.copy()
    if not env.get("MEDIA_SERVER_NATIVE_MEMORY_PREFIX"):
        return subprocess.run(launch, cwd=work, check=True, timeout=60, stdout=subprocess.PIPE if capture else None, env=env)
    prefix = Path(env["MEDIA_SERVER_NATIVE_MEMORY_PREFIX"])
    require(prefix.is_absolute() and prefix.is_dir(), "invalid private SDK prefix")
    wrapper = Path(__file__).with_name("official_test_environment.sh").resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix=".private-gst-", dir=work) as cache:
        directory = Path(cache).resolve(strict=True)
        require(directory.parent == work and directory.owner() == work.owner() and
                not directory.stat().st_mode & 0o077, "unowned media cache")
        for key in ("GST_REGISTRY", "GST_REGISTRY_1_0", "MEDIA_SERVER_GST_MANAGED_REGISTRY"):
            env.pop(key, None)
        env["MEDIA_SERVER_GST_CACHE_DIR"] = str(directory)
        return subprocess.run(["bash", str(wrapper), "--private-media-child", *launch],
                              cwd=work, check=True, timeout=60, stdout=subprocess.PIPE if capture else None, env=env)


def event_clip(build, work, *, series=False, prepared=None):
    source = Path(__file__).with_name("event_clip_reuse_smoke.cpp").resolve()
    binary = work / "clip-smoke"
    output = work / "artifacts"
    archive = build / "libmedia_server_runtime.a"
    if prepared is None:
        command = compile_command([str(source), str(archive), "-o", str(binary)])
        subprocess.run(command, check=True, timeout=120)
    else:
        # 같은 감독의 통합 smoke가 이미 만든 바이너리만 회차별 새 작업 디렉터리에서 사용한다.
        binary = prepared / "clip-smoke"
        original = read_json((prepared / "observed.json").read_bytes())["eventClip"]
        require(not binary.is_symlink() and binary.is_file() and binary.stat().st_nlink == 1
                and file_digest(binary) == original["binarySha256"] and file_digest(source) == original["sourceSha256"]
                and file_digest(archive) == original["archiveSha256"], "different prepared clip input")
    launch = [str(binary), str(output)] + (["--series"] if series else [])
    run = run_media_child(launch, work)
    if series:
        require(run.stdout.splitlines().count(b"quality85-encodes=1") == 1, "missing JPEG reuse measurement")
    marker, = re.findall(rb"^missing-event-refs=(.+)$", run.stdout, re.M)
    missing = missing_refs(work, read_json(marker))
    line, = re.findall(rb"^clip-observation=(.+)$", run.stdout, re.M)
    counts = counters(read_json(line), "frameEncodes webmEncodes enqueued stored queue failed dropped snapshotFailures "
                      "clipFailures reversedMatch replacedMatch blockedWrite mixedWrite retainedAfterFailure retryBytes "
                      "limit remainingAtLimit")
    if series:
        counts["quality85Encodes"] = int(re.search(rb"^quality85-encodes=([0-9]+)$", run.stdout, re.M).group(1))
    decoded = {}
    attempts = {}
    for event in ("first", "second", "third", "retry"):
        directory = output / (event + ".clip")
        manifest = read_json((directory / "encoded/encoded-manifest.json").read_bytes())
        media = directory / "encoded/event-clip.webm"
        require(manifest["eventId"] == event and manifest["clip"]["byteSize"] == media.stat().st_size,
                "retry artifact differs")
        attempts[event] = {"eventMs": manifest["captureWindow"]["eventMs"], "frames": len(manifest["frameMap"]),
                           "bytes": media.stat().st_size, "sha256": file_digest(media)}
        attempts[event]["evidence"] = clip_evidence(directory, 100 if event == "first" else 200,
                                                   2 if event in ("first", "second") else 3, decoded)
    # 혼합 크기 인코딩 실패에는 입력 프레임이 남을 수 있지만 성공 기록이나 재생 파일이 없어야 한다.
    mixed = output / "mixed.clip"
    absent = [name for name in ("manifest.json", "encoded/event-clip.webm", "encoded/encoded-manifest.json")
              if not (mixed / name).exists()]
    require(len(absent) == 3 and (output / "blocked.clip").is_file(), "failed clip published")
    return {"missingReferences": missing, "failureAbsent": absent, "eventLogSha256": file_digest(output / "events.jsonl"), "attempts": attempts, "sourceSha256": digest(source.read_bytes()), "binarySha256": file_digest(binary),
            "archiveSha256": file_digest(archive), "counts": counts, "events": queued_files(output, decoded, series=series)}


def codec_session(request, observed):
    """등록된 세션만 회수한다. 실패한 단계와 독립적인 후속 반환 결과를 함께 남긴다."""
    owner = None
    observed.update(steps=[], errors=[])

    def call(phase, method, path, expected):
        step = {"phase": phase}
        observed["steps"].append(step)
        status, raw = request(method, path)
        step.update(status=status, bodySha256=digest(raw))
        require(status == expected, phase)
        return raw

    def absent(phase, route, error):
        require(call(phase, "GET", route + "/ice", 404) == error, phase)

    def alive(phase):
        rows = read_json(call(phase, "GET", owner + "/ice", 200))["candidates"]
        require(isinstance(rows, list) and all(isinstance(row["candidate"], str) and row["candidate"]
                and type(row["sdpMLineIndex"]) is int and row["sdpMLineIndex"] >= 0 for row in rows), phase)
        observed["steps"][-1]["candidateCount"] = len(rows)

    def failure(exc):
        observed["errors"].append({"phase": observed["steps"][-1]["phase"], "type": type(exc).__name__})

    try:
        payload = read_json(call("create", "POST", "/webrtc/session", 200))
        sid = payload["sessionId"]
        require(isinstance(sid, str) and re.fullmatch(r"[a-zA-Z0-9_-]+", sid), "invalid owner")
        owner = "/webrtc/session/" + sid
        observed["ownerSha256"] = digest(sid.encode())
        offer = payload["offer"]
        require(offer.splitlines()[0] == "v=0" and re.search(r"^m=(video|audio) ", offer, re.M), "invalid offer")
        observed["offerSha256"] = digest(offer.encode())
        alive("before")
        # 다른 실제 세션을 조작하지 않고 미등록 ID 접근 전후에 소유 세션을 확인한다.
        missing = "/" + os.urandom(20).hex()
        for label, (prefix, message) in zip(("invalid", "invalidWhep", "invalidWhip"), MISSING_SESSION.items()):
            absent(label, prefix + missing, message)
        alive("after")
    except Exception as exc:
        failure(exc)
    finally:
        if owner:
            try:
                require(read_json(call("delete", "DELETE", owner, 200))["ok"] is True, "delete")
            except Exception as exc:
                failure(exc)
            try:
                absent("absent", owner, b"unknown session")
            except Exception as exc:
                failure(exc)
    require(not observed["errors"], "codec lifecycle failed")


def retired_publisher(text, source, request, trace=None):
    """게시자의 DELETE와 상위 소유자의 조회를 구분한다. 비상 회수는 정상 반환이 아니다."""
    sid, = re.findall(r"^\[publisher\] session created: ([\w-]+) sourceId=" + re.escape(source) + "$", text, re.M | re.ASCII)
    owner = digest(sid.encode())
    create, = [read_json(row) for row in re.findall(r"^\[publisher-offer\] (.+)$", text, re.M)]
    require(create["ownerSha256"] == owner and create["status"] == 201
            and create["sourceSha256"] == digest(source.encode())
            and re.fullmatch("[0-9a-f]{64}", create["offerSha256"]), "foreign publisher")
    route = "/whip/publish/session/" + sid

    def call(phase, method, path):
        stage = {"phase": phase, "ownerSha256": owner}
        if trace is not None:
            trace.append(stage)
        try:
            status, raw = request(method, path)
            stage.update(status=status, bodySha256=digest(raw))
            return status, raw
        except Exception as exc:
            stage["error"] = type(exc).__name__
            raise

    status, raw = call("afterChild", "GET", route + "/ice")
    if status == 200:
        # 기존 비상 회수 범위는 정확히 해당 게시자 소유 세션 하나다.
        try:
            deleted, body = call("emergencyDelete", "DELETE", route)
        finally:
            # 응답이 유실되어도 소멸 확인은 독립적으로 수행한다. 유실 자체는 실패로 남긴다.
            check, gone = call("afterEmergency", "GET", route + "/ice")
            require(check == 404 and gone == b"unknown source session", "publisher still active")
        require(deleted == 200 and read_json(body)["ok"] is True, "publisher delete failed")
        raise ValueError("publisher needed emergency cleanup")
    require(status == 404 and raw == b"unknown source session", "publisher absence unconfirmed")
    delete, = [read_json(row) for row in re.findall(r"^\[publisher-delete\] (.+)$", text, re.M)]
    require(delete["ownerSha256"] == owner and delete["status"] == 200
            and re.fullmatch("[0-9a-f]{64}", delete["bodySha256"]), "foreign publisher")
    code, body = call("registry", "GET", "/lab/runtime/status")
    rows = read_json(body)["webrtcHttp"]["publishSources"]
    require(code == 200 and isinstance(rows, list) and all(row["sourceId"] != source for row in rows),
            "publisher registry still active")
    require(re.findall(r"^\[publisher-ready\] (.+)$", text, re.M) == [owner] and
            re.fullmatch("[0-9a-f]{64}", create["answerSha256"]), "publisher negotiation incomplete")
    return {"created": create, "deleted": delete, "absent": status, "absentSha256": digest(raw),
            "registryStatus": code, "registrySha256": digest(body)}



def codec_request(base, query, timeout, cookie):
    # 응답·SDP·자격 증명은 출력하지 않는다. 하나의 POST로 얻은 소유권만 사용한다.
    def request(method, path, payload=None):
        args = ["curl", "-q", "-sS", "--globoff", "--max-time", timeout, "-w", "\n%{http_code}"]
        if payload is not None:
            args.extend(["-H", "Content-Type: application/json", "--data-binary", json.dumps(payload)])
        if cookie:
            args.extend(["-b", cookie])
        url = base + path + ("?" + query if method == "POST" and path == "/webrtc/session" else "")
        raw = subprocess.run([*args, "-X", method, url], capture_output=True, check=True).stdout
        body, _, status = raw.rpartition(b"\n")
        return int(status), body

    return request


def cycle_streams(request, port, observed):
    from va_metadata_stream_smoke import read_sse_metadata

    base = f"http://127.0.0.1:{port}"
    tail = "intervalMs=100&maxMessages=30&streamMaxDurationMs=7000"

    def sample(route):
        rows = []

        def capture(payload):
            require(payload["schema"] == "media-server.va.runtime-metadata.v1"
                    and all(isinstance(payload[k], list) for k in ("tracks", "events", "scenarios"))
                    and isinstance(payload["metrics"], dict), "invalid stream payload")
            point = {key: payload[key] for key in ("schema", "frameId", "pts")}
            require(all(type(point[k]) is int and 0 <= point[k] < 2**53 for k in ("frameId", "pts")),
                    "invalid stream coordinate")
            require(isinstance(payload["streamId"], str) and payload["streamId"], "missing SSE stream ID")
            point["stream"] = digest(payload["streamId"].encode())
            require(not rows or rows[0]["stream"] == point["stream"], "changed SSE stream ID")
            point["sha256"] = digest(json.dumps(payload, separators=(",", ":")).encode())
            if rows and point["frameId"] == rows[0]["frameId"] and point["pts"] == rows[0]["pts"]:
                return False
            rows.append(point)
            return len(rows) == 2

        read_sse_metadata(base, route, 8, 30, observe=capture)
        require(len(rows) == 2 and rows[1]["frameId"] > rows[0]["frameId"] and rows[1]["pts"] > rows[0]["pts"],
                "SSE stream did not advance")
        return dict(route=route.split("?")[0], samples=rows)

    def taps():
        status, body = request("GET", "/lab/analysis/taps")
        result = read_json(body)
        require(status == 200 and result["activeTaps"] == len(result["taps"]), "invalid tap registry")
        return {item["tapId"] for item in result["taps"]}

    require(not taps(), "existing tap at SSE entry")
    observed["file"] = sample("/lab/analysis/metadata/stream?file=sample_h264.mp4&va=1&" + tail)
    deadline = time.monotonic() + 5
    while taps():
        require(time.monotonic() < deadline, "temporary SSE tap retained")
        time.sleep(.1)
    status, body = request("POST", "/lab/analysis/taps?file=sample_h264.mp4&va=1")
    tap = read_json(body)["tapId"]
    require(status == 200 and isinstance(tap, str) and re.fullmatch(r"[A-Za-z0-9_-]+", tap), "invalid tap owner")
    target = "/lab/analysis/taps/" + tap
    try:
        require(taps() == {tap}, "foreign explicit tap")
        observed["tap"] = sample(target + "/metadata/stream?" + tail)
    finally:
        observed["deleted"] = request("DELETE", target)[0]
        observed["absent"] = request("GET", target)[0]
        require(observed["deleted"] == 200 and observed["absent"] == 404 and not taps(), "SSE tap retained")


def cycle_tracker(request, iteration, observed):
    from contextlib import ExitStack
    from secrets import randbelow
    root = "/lab/analysis/"
    file = "imports/va_tracking_event_1280x720_30fps_h264.mp4"

    def api(method, path, expected, body=None):
        code, raw = request(method, path, body) if body is not None else request(method, path)
        require(code == expected, f"tracker {method} {path}: {code}")
        return read_json(raw)

    def retire(path, record):
        record["deleted"] = request("DELETE", path)[0]
        record["absent"] = request("GET", path)[0]
        require((record["deleted"], record["absent"]) == (200, 404), "owned tracker object retained")

    def documents():
        return [digest(json.dumps(api("GET", root + name, 200)[key], sort_keys=True).encode())
                for name, key in [("rules", "rules"), ("va-rules", "vaRules")]]

    observed["before"] = documents()
    observed["policies"] = []
    with ExitStack() as stack:
        rule = str(100000000 + randbelow(900000000))
        event = {"type": "presence", "minConfidence": 0.1, "region": {"type": "polygon",
                 "points": [{"x": 0, "y": 0}, {"x": 1, "y": 0}, {"x": 1, "y": 1}, {"x": 0, "y": 1}]}}
        path = root + "rules/" + rule
        result = api("POST", root + "rules", 201, {"id": rule, "enabled": True, "ruleKind": "basic",
                     "analysis": {"classes": ["person", "vehicle"]}, "event": event})
        require(result["rule"]["id"] == rule, "wrong rule creation")
        observed["rule"] = {"id": rule}
        stack.callback(retire, path, observed["rule"])
        for tracker, reid in [("lite", "off"), ("kalman-lite", "off"), ("bytetrack", "assist")]:
            with ExitStack() as phase:
                policy = {"tracker": tracker, "reid": reid}
                va = str(100000000 + randbelow(900000000))
                record = {"iteration": iteration, "vaRule": va, "template": rule}
                observed["policies"].append(record)
                doc = {"id": va, "enabled": True, "priority": 900000, "source": {"kind": "file", "file": file},
                       "analysis": {"profileId": "3", "classes": ["person", "vehicle"], "trackingPolicy": policy},
                       "templateStart": {"ruleId": rule}, "event": event}
                result = api("POST", root + "va-rules", 201, doc)
                require(result["vaRule"]["id"] == va, "wrong tracker rule creation")
                path = root + "va-rules/" + va
                phase.callback(retire, path, record)
                saved = api("GET", path, 200)["vaRule"]
                require(saved["id"] == va and saved["templateStart"]["ruleId"] == rule
                        and saved["source"]["file"] == file, "wrong stored policy")
                record["saved"] = {k: saved["analysis"]["trackingPolicy"][k] for k in policy}
                require(record["saved"] == policy, "tracker policy not saved")
                tap = api("POST", root + "taps?vaRule=" + va + "&fps=8&maxQueue=1&trackIds=1", 200)["tapId"]
                require(isinstance(tap, str) and re.fullmatch("[A-Za-z0-9_-]+", tap), "missing tracker tap")
                path = root + "taps/" + tap
                record["tap"] = {"id": tap}
                phase.callback(retire, path, record["tap"])
                record["samples"] = []
                deadline = time.monotonic() + 9
                while len(record["samples"]) < 2:
                    require(time.monotonic() < deadline, "tracker progress missing")
                    data = api("GET", path, 200)["tap"]
                    require(data["tapId"] == tap and data["profileSelection"]["ruleId"] == va, "foreign tracker tap")
                    active = data["trackingPolicy"]
                    require(active["tracker"] == active["effectiveTracker"] == tracker and active["reid"] == reid,
                            "unexpected active tracker")
                    sample = {**counters(data, "decodedFrames analyzedPackets"),
                              **counters(data["analyticsState"]["trackState"], "totalTracks appearanceProfiles")}
                    if sample["totalTracks"] and sample["analyzedPackets"] and sample["decodedFrames"] and (
                            not record["samples"] or all(sample[k] > record["samples"][0][k]
                                                         for k in ("decodedFrames", "analyzedPackets"))):
                        record["samples"].append(sample)
                        record["effective"] = {k: active[k] for k in ("tracker", "effectiveTracker", "reid")}
                    if len(record["samples"]) < 2:
                        time.sleep(.1)
    observed["after"] = documents()
    require(observed["before"] == observed["after"], "tracker documents not restored")


def bind_receiver(row, observed, report_bytes, log, started, returned):
    """회차의 주 서버 로그와 브라우저 자식의 수신 한도 관측을 결속한다."""
    probe = observed["isolation"]["probe"]
    owner = probe["ownerSha256"]
    require(owner != observed["ownerSha256"], "receiver used reference session")
    lines = log.split(b"\n")
    for error in probe["writeErrors"]:
        number = error["number"]
        require(type(number) is int and 0 < number <= len(lines), "missing receiver trace")
        raw = lines[number - 1].removesuffix(b"\r")
        session = raw.removeprefix(b"[webrtc-metadata] send failed session=").split(b" ", 1)[0]
        prefix = b"[webrtc-metadata] send failed session=" + session + b" error="
        limited = raw == prefix + b"Requested to send a string that is too large"
        require(digest(raw) == error["line"] and digest(session) == owner == error["session"] and
                raw.startswith(prefix) and error["receiverLimit"] is limited, "foreign receiver trace")
    probe.update(invocation=row["invocation"], iteration=row["iteration"], pid=row["pid"],
                 startedNs=str(started), returnedNs=str(returned), childNs=str(returned - started),
                 reportSha256=digest(report_bytes))


def cycle_transports(row, request, rtsp_port):
    import socket
    port = row["port"]
    base = f"http://127.0.0.1:{port}"
    file = "sample_h264.mp4"
    work = Path(os.environ["MEDIA_SERVER_PREDEV_OWNED_WORK"]) / ("transport-" + str(row["iteration"]))
    work.mkdir(mode=0o700)
    child_env = {**os.environ, "MEDIA_SERVER_API_OBSERVATIONS": "1", "MEDIA_SERVER_DURATION_TRANSPORT": "1", "TMPDIR": str(work)}

    def run(tag, args):
        stdout, stderr = work / (tag + ".stdout"), work / (tag + ".stderr")
        with stdout.open("xb") as out, stderr.open("xb") as err:
            result = subprocess.run(args, stdout=out, stderr=err, env=child_env)
        require(result.returncode == 0, f"{tag} exit {result.returncode}")
        return stdout.read_bytes()

    rtsp = run("rtsp", ["node", "test/vms/bundle_browser.mjs", "--duration-rtsp",
                         str(row["iteration"]), str(port), str(rtsp_port)])
    row["rtsp"] = read_json(rtsp)
    cycle_streams(request, port, row.setdefault("sse", {}))
    cycle_tracker(request, row["iteration"], row.setdefault("trackingPolicies", {}))
    for cmd in ("verify-ws-metadata", "verify-webrtc-va-metadata"):
        args = ["./server.sh", cmd, "--http-base", base, "--file", file]
        if cmd == "verify-webrtc-va-metadata":
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                debug_port = sock.getsockname()[1]
            args.extend(["--debug-port", str(debug_port), "--summary-file", str(work / "rtc.json"),
                         "--hold-ms", "1000", "--log-file", str(work / "chrome.log")])
        started = time.monotonic_ns()
        raw = run(cmd, args)
        returned = time.monotonic_ns()
        if cmd == "verify-ws-metadata":
            observed, = [read_json(line)["webSocket"] for line in raw.splitlines() if line.startswith(b'{"webSocket":')]
        else:
            report_bytes = (work / "rtc.json").read_bytes()
            report = read_json(report_bytes)
            require(report["ok"] and not report.get("cleanupError") and report["httpBase"] == base
                    and report["file"] == file and report["debugPort"] == debug_port, "unbound WebRTC report")
            with socket.socket() as sock:
                require(sock.connect_ex(("127.0.0.1", debug_port)) != 0, "Chrome port retained")
            keys = ("offerVideo offerH264 answerVideo answerAccepted acceptedIce decodedFrames videoCodec videoTrack trackKinds "
                    "connectionState iceConnectionState deleteStatus retiredStatus dataChannelLabel metadataMessageCount "
                    "metadataSequence metadataSequenceFirst metadataSequenceLast metadataSchema metadataFieldTypes "
                    "metadataStalled postedIce invalidIce isolation whep offerH264Pts answerH264Pts videoPayloadType missingAnswer emptyAnswer").split()
            observed = {k: report[k] for k in keys}
            observed["ownerSha256"] = digest(report["sessionId"].encode())
            if os.environ["MEDIA_SERVER_DURATION_MINUTES"] == "30":
                bind_receiver(row, observed, report_bytes, (work.parent / "product-256.log").read_bytes(),
                              started, returned)
            for phase in ("before", "failure", "closed", "after"):
                point = observed["isolation"].get(phase)
                if point:
                    require(point.pop("session") == report["sessionId"], "foreign metadata failure")
                    point["ownerSha256"] = observed["ownerSha256"]
        row.setdefault("transports", []).append(dict(command=cmd, exit=0, signal=None, role="development-off",
            httpBase=base, inputSha256=digest(file.encode()), stdoutSha256=digest(raw), observed=observed))


def observe_iteration(invocation, iteration, pid, port, request, rtsp_port=None):
    """직전 반환 이후 같은 서버에서 상태를 읽고 한 세션을 만들고 돌려준다."""
    row = dict(invocation=invocation, iteration=iteration, pid=pid, port=port,
               startedNs=str(time.monotonic_ns()), requests=[], session={})

    def get(method, route):
        status, body = request(method, route)
        if route in ("/lab/runtime/status", "/ops/api/runtime/status"):
            # idle 판정 전에 실패 원인을 보존한다. 원본 URL, 세션 및 인증 자료는 출력하지 않는다.
            entry = dict(route=route, http=status, monotonicNs=str(time.monotonic_ns()), sha256=digest(body),
                         pid=pid, port=port, invocation=invocation)
            row.setdefault("entry", []).append(entry)
            data = read_json(body)
            for group, fields in (
                ("sourceLifecycle", "idle activeSessions resourceActiveSessions resourceActiveStreams registryActiveStreams "
                 "activeAnalysisTaps clientSessionAliases httpEgressSessions whipPublishSessions activePublishSources activeMetadataClients"),
                ("debugCounters", "sharedStreamSubscriberAddedCount sharedStreamSubscriberRemovedCount analysisTapCreatedCount "
                 "analysisTapAttachedCount analysisTapDetachedCount")):
                entry[group] = {k:v for k,v in data[group].items() if k in fields.split() and type(v) in (int,bool)}
                require(set(entry[group]) == set(fields.split()), "missing lifecycle counters")
            life = entry["sourceLifecycle"]
            require(life["idle"] is True and all(type(n) is int and n == 0 for k,n in life.items() if k != "idle"),
                    "asset baseline must be idle")
            if row.get("handoffs"):
                last = row["handoffs"][-1]["samples"][-1]
                require(last["activity"] == entry["debugCounters"], "reactivated media before cycle")
        row["requests"].append(dict(method=method, route=route, status=status, sha256=digest(body)))
        require(status == 200, "iteration readback failed: " + route)
        if route == "/ops/api/source-health":
            row["sourceHealth"] = {"role": "development-off", "before": health_sample(body)}
        return body, None

    def health_sample(raw):
        # 같은 주 서버와 세대의 원문만 보존한다. 제품의 checkedAt과 측정 시계의 정밀도를 섞지 않는다.
        return dict(raw=raw.decode("utf-8"), monotonicNs=str(time.monotonic_ns()))

    try:
        require(os.getpgid(pid) == pid, "foreign runtime process")
        if rtsp_port is not None:
            control = Path(os.environ["MEDIA_SERVER_DURATION_CONTROL"]).resolve(strict=True)
            require(control.parent == Path(os.environ["MEDIA_SERVER_PREDEV_OWNED_WORK"]).resolve(strict=True)
                    and not (control / "exit.json").exists() and read_json((control / "pid.json").read_bytes()) == pid,
                    "foreign server generation")
            if iteration == 1:
                names = ["integrated-smoke"]
                if os.environ["MEDIA_SERVER_DURATION_TURN"] == "1":
                    names.append("external-turn-hard-gate")
                row["handoffs"] = []
                for name in names:
                    proof = read_json((control / (name + ".json")).read_bytes())
                    require(proof["owner"] == name and proof["pid"] == pid and proof["invocation"] == invocation and
                            proof["httpBase"] == f"http://127.0.0.1:{port}", "foreign duration handoff")
                    row["handoffs"].append(proof)
        row["state"] = state(get)
        if rtsp_port is not None:
            with os.fdopen(os.dup(3), "r+b", buffering=0) as screen_pipe:
                screen_pipe.write(f"{iteration} {pid}\n".encode())
                require(screen_pipe.readline(64) == f"ok {iteration}\n".encode(), "duration screen cycle failed")
            screen = Path(os.environ["MEDIA_SERVER_PREDEV_OWNED_WORK"]) / f"screens-{iteration}" / "cycle.json"
            row["screens"] = read_json(screen.read_bytes())
            require(row["screens"]["invocation"] == invocation and row["screens"]["primaryPid"] == pid
                    and row["screens"]["iteration"] == iteration, "foreign screen observation")
            cycle_transports(row, request, rtsp_port)
            root = Path(os.environ["MEDIA_SERVER_PREDEV_OWNED_WORK"]).resolve(strict=True)
            build = Path(os.environ.get("MEDIA_SERVER_VERIFY_PREDEV_BUILD_DIR", "build-gst-onnx")).resolve(strict=True)
            started = time.monotonic_ns()
            with tempfile.TemporaryDirectory(prefix=f"clip-{iteration}-", dir=root) as tmp:
                work = Path(tmp)
                clip = event_clip(build, work, prepared=root / "duration-observations")
            require(not work.exists(), "clip trial retained")
            row["encoding"] = dict(invocation=invocation, iteration=iteration, primaryPid=pid,
                                   begin=str(started), returned=str(time.monotonic_ns()), eventClip=clip)
        codec_session(request, row["session"])
        status, body = request("GET", "/ops/api/source-health")
        require(status == 200, "source health return failed")
        row["sourceHealth"]["after"] = dict(health_sample(body), method="GET", route="/ops/api/source-health",
                                           status=status, sha256=digest(body))
        require(os.getpgid(pid) == pid, "runtime exited during iteration")
    finally:
        row["finishedNs"] = str(time.monotonic_ns())
        print("duration-cycle " + json.dumps(row, separators=(",", ":"), allow_nan=False), flush=True)


def run_codec(base, query, timeout, cookie="", *, publisher=None):
    request = codec_request(base, query, timeout, cookie)
    if publisher:
        trace = []
        try:
            row = retired_publisher(Path(publisher).read_text(errors="replace"), query, request, trace)
        except Exception as exc:
            # 비공개 원문은 게시자 로그에 남긴다. 식별자를 포함하는 예외는 전파하지 않는다.
            print("WHIP retirement failed:", type(exc).__name__, json.dumps(trace, separators=(",", ":")))
            raise SystemExit(2)
        print("[publisher-retired] " + json.dumps(row, separators=(",", ":")))
        return
    observed = {}
    try:
        codec_session(request, observed)
    except ValueError:
        print(json.dumps(observed, separators=(",", ":")))
        # POST 응답 유실 또는 소멸 미확인은 후속 동일 서버의 검증을 중단한다.
        confirmed = observed["steps"][-1]["phase"] == "absent" and not any(
            error["phase"] == "absent" for error in observed["errors"])
        raise SystemExit(1 if confirmed else 2)
    print(observed["ownerSha256"])
    print(json.dumps(observed, separators=(",", ":")))



def step_detail(name, path):
    data = path.read_bytes()
    print(f"duration-step={name} {digest(data)}")
    if not name.startswith("codec-"):
        return
    text = data.decode("utf-8", errors="replace")
    routes = re.findall(r"^\[pass\] .*: RTSP (/[a-z0-9/]+) -> ([a-z0-9_]+/[a-z0-9_]+)$", text, re.M)
    owners = re.findall(r"^\[pass\] .*: WebRTC signaling session created \(([0-9a-f]{64})\)$", text, re.M)
    sessions = [read_json(row) for row in re.findall(r"^\[codec-session\] (.+)$", text, re.M)]
    offers = len(owners)
    require([row["ownerSha256"] for row in sessions] == owners and len(set(owners)) == offers
            and not any(row["errors"] for row in sessions), "codec ownership differs")
    print(f"duration-sessions={name} " + json.dumps(sessions, separators=(",", ":")))
    if name == "codec-webrtc_local_publish_h264_opus":
        publisher, = re.findall(r"^\[publisher-retired\] (.+)$", text, re.M)
        ready, = re.findall(r"^publisher-tracks=([0-9a-f]{64})$", text, re.M)
        row = read_json(publisher)
        require(row["created"]["sourceSha256"] == ready, "publisher source differs")
        print(f"duration-publisher={name} " + json.dumps({**row, "readySourceSha256":ready}, separators=(",", ":")))
    (passed, failed, skipped), = re.findall(r"^\[summary\] pass=(\d+) fail=(\d+) skip=(\d+)$", text, re.M)
    require(int(passed) == len(routes) + offers and int(failed) == 0, "unaccounted codec results")
    print(f"duration-codec={name} {offers} {skipped} " + ",".join(route + "=" + pair for route, pair in routes))


# 기존 장시간 42건의 모수와 별도로 안정화에서만 정해진 연속 사건과 녹화 계약을 수집한다.
def storage_contracts(build=None):
    build = build or ROOT / "build-gst-onnx"
    archive = build / "libmedia_server_runtime.a"
    archive_hash = file_digest(archive)
    with tempfile.TemporaryDirectory(prefix="vms-storage-contracts-") as directory:
        work = Path(directory).resolve(strict=True)
        for stem in ("recording_search_application_smoke", "recording_public_timeline_smoke",
                     "recording_location_resolution_smoke", "recording_search_seek_smoke"):
            source = Path(__file__).with_name(stem + ".cpp").resolve()
            binary, output = work / stem, work / (stem + "-data")
            output.mkdir(mode=0o700)
            subprocess.run(compile_command([str(source), str(archive), "-o", str(binary)]),
                           check=True, timeout=120)
            launch = [str(binary), str(output)]
            print(stem, file_digest(source), file_digest(binary), archive_hash, flush=True)
            run_media_child(launch, work, capture=False)
        series = event_clip(build, work, series=True)
        require(series["archiveSha256"] == archive_hash, "changed runtime archive")
        # 긴 로그 한 줄로 합치지 않고 각 사건의 독립적인 파일, 순서, PTS를 남긴다.
        rows = series.pop("events")
        print("storage-series", json.dumps(series, separators=(",", ":")))
        for row in rows:
            print("storage-event", json.dumps(row, separators=(",", ":")))
    require(not work.exists(), "storage test directory retained")


def screen_span(first, latest, minutes, iteration, pid, invocation):
    require(minutes in (30, 120) and iteration >= 1 and pid > 1, "invalid screen span request")
    require(first["iteration"] == 1 and latest["iteration"] == iteration
            and first["primaryPid"] == latest["primaryPid"] == pid
            and first["invocation"] == latest["invocation"] == invocation
            and first["pid"] == latest["pid"] != pid
            and set(first["features"]) == set(latest["features"]) and first["features"], "foreign screen span")
    spans = []
    for key, before in first["features"].items():
        after = latest["features"][key]
        t0, t1 = int(before["startNs"]), int(after["finishNs"])
        require(t1 >= int(after["startNs"]) >= t0 > 0, "invalid screen clock")
        spans.append(t1 - t0)
    return iteration >= 2 and min(spans) >= minutes * 60_000_000_000


def main():
    if len(sys.argv) == 5 and sys.argv[1] == "screen-span":
        minutes, iteration, pid = map(int, sys.argv[2:])
        work = Path(os.environ["MEDIA_SERVER_PREDEV_OWNED_WORK"])
        def cycle(number):
            return read_json((work / f"screens-{number}" / "cycle.json").read_bytes())
        complete = screen_span(cycle(1), cycle(iteration), minutes, iteration, pid,
                               os.environ["MEDIA_SERVER_LONGRUN_INVOCATION"])
        print(0 if complete else 1)
        return
    if len(sys.argv) == 6 and sys.argv[1] == "cycle":
        iteration, pid, port, rtsp_port = map(int, sys.argv[2:])
        require(iteration > 0 and pid > 1 and 0 < port <= 65535 and 0 < rtsp_port <= 65535 and rtsp_port != port, "invalid owned iteration")
        request = codec_request(f"http://127.0.0.1:{port}", "file=sample_h264.mp4", "10", "")
        observe_iteration(os.environ["MEDIA_SERVER_LONGRUN_INVOCATION"], iteration, pid, port, request, rtsp_port)
        return
    if sys.argv[1:] == ["--acceptance-contracts"]:
        storage_contracts()
        return
    if len(sys.argv) == 3 and sys.argv[1] == "--acceptance-contracts":
        build = Path(sys.argv[2])
        require(build.is_absolute() and build.resolve(strict=True) == build, "invalid owned archive directory")
        storage_contracts(build)
        return
    if len(sys.argv) in (6, 7) and sys.argv[1] == "publisher":
        run_codec(*sys.argv[3:], publisher=sys.argv[2])
        return
    if len(sys.argv) in (5, 6) and sys.argv[1] == "codec-session":
        run_codec(*sys.argv[2:])
        return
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
