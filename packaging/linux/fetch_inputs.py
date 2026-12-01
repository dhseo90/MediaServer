# 파일 용도: 고정 아키텍처의 오프라인 빌드 입력을 준비한다.
"""제품이나 컴파일러를 실행하지 않고, 고정한 아키텍처의 오프라인 빌드 입력을 준비한다."""
import argparse
import concurrent.futures
import hashlib
import json
import os
import tarfile
import tempfile
import tomllib
import urllib.error
import urllib.request
from pathlib import Path

DEBIAN = "https://snapshot.debian.org/archive/debian/20260310T000000Z/"
CRATES = "https://static.crates.io/crates/"
WHEP = "gst-plugin-webrtchttp-0.14.4"
ORT = "https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.25.0/microsoft.ml.onnxruntime.1.25.0.nupkg"
ORT_SHA512 = "15b4963111e4095e99f4556e55b9b4b2a22aa494c42d0ece510376af8365c07013b42b5a2bdc792ced3071877d2c2adb12a65efb9fbf7c2cbd2e0550a933cb20"
INDEX = {
    "InRelease": "3415dbc5b91578db2ee872279c0497c74c1e46c006203f637e1eb37a9feaa5cb",
    "main/binary-amd64/Packages.xz": "3240c06a6f2e05409c977c84ae548c4db2c01d22a7da769db561b1a83892e1dd",
    "main/binary-arm64/Packages.xz": "297c73196c020280ddd67bdb732b59ff9857abdf4dea359c1a30416941d1f255",
}

def obtain(path, urls, expected, size=None, algorithm="sha256"):
    if path.is_symlink():
        raise ValueError("unexpected symlink " + str(path))
    if path.is_file():
        with path.open("rb") as reader:
            if hashlib.file_digest(reader, algorithm).hexdigest() != expected:
                raise ValueError("existing file digest mismatch " + str(path))
        return
    path.parent.mkdir(exist_ok=True, parents=True)
    for index, url in enumerate(urls):
        try:
            with tempfile.NamedTemporaryFile(dir=path.parent) as temp, urllib.request.urlopen(url, timeout=45) as response:
                h = hashlib.new(algorithm)
                while block := response.read(1024 * 1024):
                    h.update(block)
                    temp.write(block)
                if h.hexdigest() != expected or (size is not None and temp.tell() != size):
                    raise ValueError("download digest/size mismatch " + url)
                temp.flush()
                os.chmod(temp.name, 0o644)
                os.link(temp.name, path)
            return
        except (OSError, EOFError) as exc:
            if index + 1 == len(urls):
                raise
            print("mirror", str(path.name), str(exc), flush=True)

def locked_packages(arch, native=False):
    if arch not in ("amd64", "arm64") or (native and arch != "amd64"):
        raise ValueError("native profile requires amd64; stock supports amd64 and arm64")
    files = [f"debian-{arch}.lock.json"]
    if native:
        files.append("debian-native-amd64.supplement.json")
    packages = {}
    for file in files:
        entries = json.loads(Path(__file__).with_name(file).read_text())
        if packages.keys() & entries.keys():
            raise ValueError("overlapping Debian package locks")
        packages.update(entries)
    return packages


def main(directory, arch, native=False):
    lock = locked_packages(arch, native)
    root = Path(directory)
    root.mkdir(exist_ok=True, parents=True)
    if root.is_symlink() or root.resolve() == Path("/"):
        raise ValueError("use a private input directory")
    obtain(root/"ort.zip", [ORT], ORT_SHA512, 129983052, "sha512")
    crate = root/"whep.crate"
    obtain(crate, [CRATES+"gst-plugin-webrtchttp/"+WHEP+".crate"], "c3ca46357f2097dbcfc0915b01b49d3fbe5cc5bee9e4450eb49d7d7adb900e43")
    with tarfile.open(crate) as archive:
        raw = archive.extractfile(WHEP+"/Cargo.lock").read()
    if hashlib.sha256(raw).hexdigest() != "fafdb92dc60b31aaaa2f4cf1a27f244c26e6bf3d2a13dc1a13459da35892dd7e":
        raise ValueError("unexpected WHEP lock")
    jobs = []
    for entry in tomllib.loads(raw.decode())["package"]:
        if "source" not in entry:
            continue
        if entry["source"] != "registry+https://github.com/rust-lang/crates.io-index":
            raise ValueError("unexpected dependency source")
        filename = entry["name"] + "-" + entry["version"] + ".crate"
        jobs.append((root/"crates"/filename, [CRATES+entry["name"]+"/"+filename], entry["checksum"]))
    for rel in ("InRelease", "main/binary-"+arch+"/Packages.xz"):
        name = "dists/sid/" + rel
        jobs.append((root/"debian"/name,[DEBIAN+name],INDEX[rel]))
    for name, (_, platform, size, digest) in lock.items():
        if platform not in (arch,"all") or not name.startswith("pool/main/") or ".." in Path(name).parts:
            raise ValueError("unexpected APT entry")
        jobs.append((root/"debian"/name, [DEBIAN+name, "https://deb.debian.org/debian/"+name,
                     DEBIAN.replace("snapshot.debian.org","snapshot-cloudflare.debian.org")+name], digest, size))
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        futures = {executor.submit(obtain,*j): j[0].name for j in jobs}
        for i,future in enumerate(concurrent.futures.as_completed(futures), 1):
            try:
                future.result()
            except Exception as exc:
                failures.append((futures[future], str(exc)))
            if i % 100 == 0:
                print(i, "/", len(jobs), "errors", len(failures), flush=True)
    if failures:
        raise RuntimeError(failures)
    print("qualified", arch, len(lock), "APT packages", len(jobs)-len(lock)-2, "Rust crates", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory")
    parser.add_argument("arch", choices=("amd64", "arm64"))
    parser.add_argument("--native", action="store_true", help="include the locked native SDK build dependencies")
    args = parser.parse_args()
    main(args.directory, args.arch, args.native)
