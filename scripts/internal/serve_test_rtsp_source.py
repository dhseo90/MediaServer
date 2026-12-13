#!/usr/bin/env python3
# 파일 용도: 로컬 샘플 파일을 RTSP test source로 제공하는 검증용 서버를 실행한다.

import argparse
import ctypes
import json
import os
import pathlib
import re
import signal
import sys


def report_provider_identity(namespaces, factories):
    """Inspect the current provider after its real pipeline has been prepared."""
    import gi
    from gi.module import repository
    from gi.repository import Gst

    if sys.platform == "darwin":
        dyld = ctypes.CDLL(None)
        dyld._dyld_get_image_name.argtypes = [ctypes.c_uint32]
        dyld._dyld_get_image_name.restype = ctypes.c_char_p
        images = [os.fsdecode(dyld._dyld_get_image_name(i))
                  for i in range(dyld._dyld_image_count())]
    else:
        images = [line.split(None, 5)[-1].strip() for line in pathlib.Path("/proc/self/maps").read_text().splitlines()]
    libraries = {}
    for name in ("glib-2.0", "gobject-2.0", "gio-2.0", "gstreamer-1.0", "girepository-2.0"):
        match = re.compile(r"^lib" + re.escape(name) + r"\.")
        libraries[name] = sorted({os.path.realpath(p) for p in images if match.match(os.path.basename(p))})
    loaded = set(repository.get_loaded_namespaces())
    relevant = set(namespaces) | {"Gio", "GstRtsp", "GstSdp", "GstBase", "GstNet"}
    typelibs = {ns: repository.get_typelib_path(ns) for ns in sorted(loaded & relevant)}
    plugins = {}
    for factory in factories:
        element = Gst.ElementFactory.find(factory)
        plugin = element.get_plugin() if element else None
        plugins[factory] = (os.path.realpath(plugin.get_filename())
                            if plugin and plugin.is_loaded() and plugin.get_filename() else None)
    registry = os.environ.get("GST_REGISTRY_1_0") or os.environ.get("GST_REGISTRY")
    paths = [sys.executable, gi.__file__, *typelibs.values(), *plugins.values()]
    print("[provider-identity] " + json.dumps({
        "python": sys.executable, "pygobject": gi.__file__, "pygobjectVersion": gi.__version__,
        "gstreamer": Gst.version_string(), "libraries": libraries, "typelibs": typelibs,
        "plugins": plugins, "registry": registry, "scanner": os.environ.get("GST_PLUGIN_SCANNER"),
    }, sort_keys=True), flush=True)
    if not set(namespaces).issubset(loaded) or any(not p or not os.path.isfile(p) for p in paths):
        raise RuntimeError("provider dependency path unavailable")
    if any(len(libraries[k]) != 1 for k in ("glib-2.0", "gobject-2.0", "gio-2.0", "gstreamer-1.0")):
        raise RuntimeError("provider runtime libraries are missing or mixed")
    if sys.platform == "darwin":
        root = pathlib.Path(os.environ["HOMEBREW_PREFIX"]).resolve(strict=True)
        paths.extend(p for family in libraries.values() for p in family)
        if not all(pathlib.Path(p).resolve(strict=True).is_relative_to(root) for p in paths):
            raise RuntimeError("provider dependency outside the selected Homebrew installation")
        if not registry or not os.path.isfile(registry):
            raise RuntimeError("provider registry missing")


def build_video_branch(codec: str) -> str:
    if codec == "h265":
        return "demux.video_0 ! queue ! h265parse config-interval=-1 ! rtph265pay name=pay0 pt=96"
    return "demux.video_0 ! queue ! h264parse config-interval=-1 ! rtph264pay name=pay0 pt=96 config-interval=1"


def build_audio_branch(codec: str) -> str:
    if codec == "aac":
        return "demux.audio_0 ! queue ! aacparse ! rtpmp4gpay name=pay1 pt=97"
    if codec == "opus":
        return (
            "demux.audio_0 ! queue ! decodebin ! audioconvert ! audioresample "
            "! audio/x-raw,rate=48000,channels=1 ! opusenc ! rtpopuspay name=pay1 pt=97"
        )
    if codec == "pcmu":
        return (
            "demux.audio_0 ! queue ! decodebin ! audioconvert ! audioresample "
            "! audio/x-raw,rate=8000,channels=1 ! mulawenc ! rtppcmupay name=pay1 pt=0"
        )
    if codec == "pcma":
        return (
            "demux.audio_0 ! queue ! decodebin ! audioconvert ! audioresample "
            "! audio/x-raw,rate=8000,channels=1 ! alawenc ! rtppcmapay name=pay1 pt=8"
        )
    raise ValueError(f"unsupported audio codec: {codec}")


def build_launch(input_path: pathlib.Path, video_codec: str, audio_codec: str) -> str:
    return (
        f'( filesrc location="{input_path}" ! qtdemux name=demux '
        f"{build_video_branch(video_codec)} "
        f"{build_audio_branch(audio_codec)} "
        ")"
    )


def main() -> int:
    import gi
    gi.require_version("Gst", "1.0")
    gi.require_version("GstRtspServer", "1.0")
    from gi.repository import GLib, Gst, GstRtspServer

    parser = argparse.ArgumentParser(description="Serve a local MP4 as a test RTSP source.")
    parser.add_argument("--port", required=True)
    parser.add_argument("--mount", required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--video-codec", choices=["h264", "h265"], required=True)
    parser.add_argument("--audio-codec", choices=["aac", "opus", "pcmu", "pcma"], required=True)
    parser.add_argument("--observe-provider", action="store_true")
    args = parser.parse_args()

    input_path = pathlib.Path(args.input).resolve()
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 1

    Gst.init(None)

    server = GstRtspServer.RTSPServer()
    server.set_address("127.0.0.1")
    server.set_service(str(args.port))

    factory = GstRtspServer.RTSPMediaFactory()
    factory.set_shared(True)
    factory.set_launch(build_launch(input_path, args.video_codec, args.audio_codec))

    mounts = server.get_mount_points()
    mounts.add_factory(args.mount, factory)
    source = server.attach(None)
    if not source:
        raise RuntimeError("RTSP provider failed to attach its listener")
    loop = GLib.MainLoop()
    def stop():
        loop.quit()
        return GLib.SOURCE_CONTINUE
    signals = [GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, sig, stop)
               for sig in (signal.SIGTERM, signal.SIGINT)]

    print(
        f"test rtsp source ready: rtsp://127.0.0.1:{args.port}{args.mount} "
        f"video={args.video_codec} audio={args.audio_codec}",
        flush=True,
    )
    try:
        loop.run()
    finally:
        for handle in signals:
            GLib.source_remove(handle)
        GLib.source_remove(source)
        mounts.remove_factory(args.mount)
    if args.observe_provider:
        report_provider_identity(("GLib", "GObject", "Gst", "GstRtspServer"),
                                 ("qtdemux", "h265parse", "rtph265pay", "opusenc", "rtpopuspay"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
