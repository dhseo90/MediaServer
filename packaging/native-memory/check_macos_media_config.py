"""파일 용도: 컴파일 전에 macOS 사설 GStreamer의 Meson 설치 대상과 Vulkan 원본을 확인한다."""
import json
import sys
from pathlib import Path


def check(build, source, prefix):
    info = build / "meson-info"

    def read(name):
        return json.loads((info / name).read_bytes())

    directories = read("meson-info.json")["directories"]
    if Path(directories["source"]).resolve() != source or Path(directories["build"]).resolve() != build:
        raise ValueError("Meson build or source identity differs")
    options = {row["name"]: row["value"] for row in read("intro-buildoptions.json")}
    if options["gst-plugins-bad:vulkan"] != "enabled" or Path(options["prefix"]).resolve() != prefix:
        raise ValueError("Expected required Vulkan support in the selected prefix")
    projects = {p["name"]: p["version"] for p in read("intro-projectinfo.json")["subprojects"]}
    if projects.get("moltenvk") != "1.4.341.0":
        raise ValueError("Missing pinned MoltenVK subproject")

    targets = read("intro-targets.json")
    installed = {Path(f).name for t in targets if t["installed"] for f in t["filename"]}
    required = {
        "libgstvulkan-1.0.0.dylib", "libgstvulkan.dylib", "libgstwebrtchttp.dylib",
        "libgstwebrtc.dylib", "libgstlibav.dylib", "gst-plugin-scanner", "gst-dots-viewer",
    }
    if required - installed:
        raise ValueError(f"Missing media installation targets: {sorted(required - installed)}")
    provider = source / "subprojects/moltenvk/sdk-1.4.341.0/macOS/lib/libMoltenVK.dylib"
    data = read("intro-install_plan.json")["data"]
    if data.get(str(provider), {}).get("destination") != "{libdir}/libMoltenVK.dylib":
        raise ValueError("MoltenVK installation source or destination differs")


if __name__ == "__main__":
    check(*(Path(arg).resolve(strict=True) for arg in sys.argv[1:]))
