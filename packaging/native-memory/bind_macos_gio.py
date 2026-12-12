# 파일 용도: 사설 macOS SDK 내부의 GIO 의존 관계를 한 라이브러리에 결속한다.
"""Bind the macOS SDK and its GIO clients to one private, ABI-compatible GIO."""
from pathlib import Path
import os
import shutil
import subprocess
import sys


def output(*args):
    return subprocess.check_output(args, text=True)


def loads(file):
    lines = output("otool", "-arch", "arm64", "-L", file).splitlines()
    ids = output("otool", "-arch", "arm64", "-D", file).splitlines()[1:]
    return [line.strip().split(" (compatibility")[0] for line in lines if line.startswith("\t") and line.strip().split(" (compatibility")[0] not in ids]


def bind(prefix, built):
    lib = prefix / "lib"
    gio = "libgio-2.0.0.dylib"
    brew = Path("/opt/homebrew")
    glib = brew / "opt/glib/lib"
    original = (glib / gio).resolve(strict=True)
    if "2.86.4" not in original.parts or str(lib / "gio/modules").encode() not in built.read_bytes():
        raise ValueError("GIO version or module directory mismatch")
    if set(output("nm", "-gUj", original).split()) != set(output("nm", "-gUj", built).split()):
        raise ValueError("GIO exported symbol set changed")
    # 동적 모듈까지 역방향 의존 관계를 따라간다.
    # 직접 로더만 바꾸면 한 프로세스에 GIO가 두 번 적재된다.
    graph = {}
    soup = (brew / "opt/libsoup/lib/libsoup-3.0.0.dylib").resolve(strict=True)
    tls = (brew / "lib/gio/modules/libgiognutls.so").resolve(strict=True)
    cache = brew / "lib/gdk-pixbuf-2.0/2.10.0/loaders.cache"
    entries = cache.read_text()
    loaders = {Path(line[1:-1]).resolve(strict=True): line[1:-1]
               for line in entries.splitlines() if line.startswith('"/') and line.endswith('.so"')}
    if not loaders:
        raise ValueError("empty GdkPixbuf loader map")
    todo = [soup, tls, *loaders]
    for folder in (lib, prefix / "bin", prefix / "libexec"):
        for file in folder.rglob("*"):
            if file.is_file() and not file.is_symlink() and (
                    file.suffix in (".so", ".dylib") or os.access(file, os.X_OK)):
                with file.open("rb") as source:
                    if source.read(4) == bytes.fromhex("cffaedfe"):
                        todo.append(file)
    while todo:
        file = todo.pop()
        if file in graph:
            continue
        graph[file] = {}
        for name in loads(file):
            if file in loaders and name == "@rpath/librsvg-2.2.dylib":
                target = (brew / "opt/librsvg/lib/librsvg-2.2.dylib").resolve(strict=True)
                graph[file][name] = target
                todo.append(target)
            elif name.startswith(("/opt/homebrew/", str(prefix) + "/")):
                target = Path(name).resolve(strict=True)
                if target != file:
                    graph[file][name] = target
                    todo.append(target)
    affected = {original}
    while True:
        clients = {p for p, refs in graph.items() if affected.intersection(refs.values())}
        if clients <= affected:
            break
        affected.update(clients)
    if not {soup, tls} <= affected:
        raise ValueError("unexpected Soup or TLS dependency graph")
    affected.update(loaders)
    owned = {}
    for file in sorted(affected):
        dest = file if file.is_relative_to(prefix) else lib / file.name
        if file in loaders:
            dest = lib / "gdk-pixbuf-2.0" / "loaders" / Path(loaders[file]).name
            entries = entries.replace('"' + loaders[file] + '"', '"' + str(dest) + '"')
        if file == tls:
            dest = lib / "gio/modules" / file.name
        if dest != file:
            if dest.exists() or dest.is_symlink() or not file.is_relative_to(brew):
                raise ValueError(f"unexpected dependency destination {dest}")
            dest.parent.mkdir(exist_ok=True, parents=True)
            if not dest.parent.resolve().is_relative_to(prefix):
                raise ValueError("external dependency directory")
            shutil.copyfile(built if file == original else file, dest)
        owned[file] = dest
    for file, dest in owned.items():
        args = []
        if file == original:
            for name in loads(dest):
                if name.startswith("@rpath/") and Path(name).name != gio:
                    args += ["-change", name, (glib / Path(name).name)]
        for name, target in graph[file].items():
            if target in owned and target != owned[target]:
                args += ["-change", name, owned[target]]
        if file != dest and output("otool", "-D", dest).splitlines()[1:]:
            args += ["-id", dest]
        if args:
            dest.chmod(0o755)
            subprocess.run(["install_name_tool", *args, dest], check=True)
            subprocess.run(["codesign", "-f", "-s", "-", dest], check=True)
            subprocess.run(["codesign", "--verify", dest], check=True)
    (lib / "gdk-pixbuf-2.0/loaders.cache").write_text(entries)
    bind_pc(lib)


def bind_pc(lib):
    brew = Path("/opt/homebrew")
    for package in ("gio", "pango", "pangocairo", "pangoft2"):
        version = "2.0" if package == "gio" else "1.0"
        stem = package + "-" + version
        library = f"lib{stem}.0.dylib"
        (lib / library).resolve(strict=True)
        (lib / f"lib{stem}.dylib").symlink_to(library)
        source = brew / "opt" / ("glib" if package == "gio" else "pango") / "lib/pkgconfig"
        pc = (stem if package == "gio" else package) + ".pc"
        lines = (source / pc).read_text().splitlines()
        with (lib / "pkgconfig" / pc).open("x") as output_file:
            for line in lines:
                if line.startswith("libdir="):
                    line = "libdir=" + str(lib)
                elif line.startswith("giomoduledir="):
                    line = "giomoduledir=" + str(lib / "gio/modules")
                print(line, file=output_file)
    shutil.copyfile(brew / "lib/gio/modules/giomodule.cache", lib / "gio/modules/giomodule.cache")


if __name__ == "__main__":
    bind(*(Path(x).resolve(strict=True) for x in sys.argv[1:]))
