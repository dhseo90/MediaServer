# 파일 용도: 검증한 Vite 산출물에서 네이티브 제품 자산 표와 페이지 링크를 생성한다.

import hashlib
import json
from pathlib import Path
import re
import sys

MIME = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8"}
ASSET = re.compile(r"assets/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]+\.(?:css|js)\Z")


def generate(root):
    declarations = []
    rows = []
    heads = {}
    blobs = set()

    def add_asset(uri, mime, content):
        symbol = "asset_" + hashlib.sha256(content).hexdigest()
        if symbol not in blobs:
            # JS 및 라이선스의 UTF-8 바이트와 줄바꿈을 컴파일러 이스케이프 처리 없이 유지한다.
            octets = [",".join(str(byte) for byte in content[n:n + 32]) for n in range(0, len(content), 32)]
            declarations.append("const unsigned char " + symbol + "[]={\n" + ",\n".join(octets) + "\n};")
            blobs.add(symbol)
        rows.append('    {"%s","%s",{reinterpret_cast<const char*>(%s),sizeof(%s)}}'
                    % (uri, mime, symbol, symbol))

    for surface in ("ops", "client"):
        directory = root / "dist" / surface
        manifest = json.loads((directory / ".vite/manifest.json").read_text())
        entries = [entry for entry in manifest.values() if entry.get("isEntry")]
        if len(entries) != 1 or entries[0].get("src") != f"src/{surface}.tsx":
            raise ValueError(f"{surface}: expected one role-specific entry")
        entry = entries[0]
        prefix = f"/{surface}/assets/vms/"
        names = set()
        for file in sorted((directory / "assets").rglob("*")):
            if file.is_dir():
                continue
            name = file.relative_to(directory).as_posix()
            if not ASSET.fullmatch(name):
                raise ValueError(f"{surface}: unsupported asset {name}")
            names.add(name)
            add_asset(prefix + file.name, MIME[file.suffix], file.read_bytes())
        notice = 'THIRD_PARTY_NOTICES.txt'
        add_asset(prefix + notice, 'text/plain; charset=utf-8', (root / notice).read_bytes())
        css = entry.get("css", [])
        if not css or any(name not in names or not name.endswith(".css") for name in css):
            raise ValueError(f"{surface}: missing entry styles")
        js = entry["file"]
        if js not in names or not js.endswith(".js"):
            raise ValueError(f"{surface}: missing entry script")
        links = [f'<link rel="stylesheet" href="{prefix}{name[7:]}">' for name in css]
        links.append(f'<link rel="license" href="{prefix}{notice}">')
        links.append(f'<script type="module" src="{prefix}{js[7:]}"></script>')
        heads[surface] = json.dumps("\n".join(links))
    return '\n'.join([
        '// Generated at build time from the verified frontend bundle.',
        '#include "ingress/vms_bundle.h"', 'namespace ingress {', 'namespace {',
        *declarations, 'const VmsAsset assets[]={', ',\n'.join(rows), '};', '}',
        'std::string_view VmsBundleHead(VmsSurface surface) {',
        '    return surface == VmsSurface::Ops ? ' + heads["ops"] + ' : ' + heads["client"] + ';', '}',
        'const VmsAsset* FindVmsAsset(std::string_view path) {',
        '    for (const auto& asset : assets) if (asset.path == path) return &asset;',
        '    return nullptr;', '}', '}  // namespace ingress', ''])


if __name__ == "__main__":
    source, output = map(Path, sys.argv[1:])
    result = generate(source).encode()
    if not output.exists() or output.read_bytes() != result:
        temporary = output.with_suffix(".tmp")
        temporary.write_bytes(result)
        temporary.replace(output)
