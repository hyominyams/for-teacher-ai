"""Build standalone Windows x64 Electron installer from the repository root."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import urllib.request
import zipfile

from PIL import Image

ELECTRON_VERSION = "45.6.0"
ELECTRON_URL = f"https://github.com/electron/electron/releases/download/v{ELECTRON_VERSION}/electron-v{ELECTRON_VERSION}-win32-x64.zip"
ELECTRON_SHA256 = "db3d574a51ccedc5b113002b364a9f5d89def2764dc42f9c3bbcf4fb49759ce9"

CODEX_VERSION = "0.165.0"
CODEX_URL = f"https://registry.npmjs.org/@openai/codex/-/codex-{CODEX_VERSION}-win32-x64.tgz"
CODEX_SHA256 = "53ebec84d5a380bbb654a796e695576a4dbd2c228ec9bc02982f2013f261969d"

NODE_URL = "https://nodejs.org/dist/v24.23.0/win-x64/node.exe"
NODE_SHA256 = "1a86b01b32f129527aaf4226c334a8f75a0d318fd021c9f05112f3b8bac08c25"
NODE_LICENSE_URL = "https://raw.githubusercontent.com/nodejs/node/v24.23.0/LICENSE"
NODE_LICENSE_SHA256 = "0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b"

root = Path(__file__).resolve().parents[2]
os.chdir(root)
build = root / ".local/build"
cache = build / "cache"
stage = build / "stage"
cache.mkdir(parents=True, exist_ok=True)


def sha256_file(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def ensure_cached(url: str, dest: Path, digest: str):
    if not dest.exists() or sha256_file(dest) != digest:
        print(f"Downloading {dest.name}...")
        urllib.request.urlretrieve(url, dest)
    if sha256_file(dest) != digest:
        raise ValueError(f"Download checksum mismatch: {dest.name}")


# Reuse previously downloaded artifacts if present in .local/build/
electron_zip = build / f"electron-v{ELECTRON_VERSION}-win32-x64.zip"
ensure_cached(ELECTRON_URL, electron_zip, ELECTRON_SHA256)

node_cache = cache / "node.exe"
if not node_cache.exists() and (stage / "node.exe").exists() and sha256_file(stage / "node.exe") == NODE_SHA256:
    shutil.copy2(stage / "node.exe", node_cache)
ensure_cached(NODE_URL, node_cache, NODE_SHA256)

node_license_cache = cache / "Node-LICENSE.txt"
if not node_license_cache.exists() and (stage / "Node-LICENSE.txt").exists() and sha256_file(stage / "Node-LICENSE.txt") == NODE_LICENSE_SHA256:
    shutil.copy2(stage / "Node-LICENSE.txt", node_license_cache)
ensure_cached(NODE_LICENSE_URL, node_license_cache, NODE_LICENSE_SHA256)

# Start with a clean stage directory so no legacy Chrome-wrapper files remain
if stage.exists():
    shutil.rmtree(stage)
stage.mkdir(parents=True, exist_ok=True)

print(f"Extracting Electron v{ELECTRON_VERSION} (win32-x64)...")
with zipfile.ZipFile(electron_zip) as archive:
    archive.extractall(stage)

shutil.copy2(node_cache, stage / "node.exe")
shutil.copy2(node_license_cache, stage / "Node-LICENSE.txt")

# Keep the official package layout so the CLI can find its Windows helpers.
codex_package = cache / f"codex-{CODEX_VERSION}-win32-x64.tgz"
ensure_cached(CODEX_URL, codex_package, CODEX_SHA256)
codex_dir = stage / "codex"
vendor_prefix = "package/vendor/x86_64-pc-windows-msvc/"
with tarfile.open(codex_package, "r:gz") as archive:
    for member in archive:
        if member.isfile() and member.name.startswith(vendor_prefix):
            target = codex_dir / member.name.removeprefix(vendor_prefix)
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as src, target.open("wb") as dest:
                shutil.copyfileobj(src, dest)
for name in ("LICENSE", "NOTICE"):
    shutil.copy2(root / "desktop/windows/codex-licenses" / name, codex_dir / name)

# Generate multi-resolution Windows icon
Image.open("extension/icons/icon128.png").save(
    stage / "app.ico",
    sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)

# Patch electron.exe -> ForTeacherAI.exe with custom icon & Windows metadata
subprocess.run(["node", "desktop/patch-exe.mjs", str(stage)], check=True)

# Cross-compile Go DPAPI helper (host.exe) for Windows x64
subprocess.run(
    ["go", "build", "-trimpath", "-o", str(stage / "host.exe"), "desktop/windows/host.go", "desktop/windows/dpapi_windows.go"],
    env=dict(os.environ, GOOS="windows", GOARCH="amd64", GOCACHE=str(root / ".local/gocache")),
    check=True,
)

# Build standalone Next.js frontend + desktop-server.cjs + Electron app resources
subprocess.run(["node", "desktop/build.mjs"], check=True)

# Generate exact NSIS uninstaller file list
entries = sorted(stage.rglob("*"), key=lambda p: len(p.parts), reverse=True)
lines = []
for item in entries:
    relative = str(item.relative_to(stage)).replace("/", "\\").replace("$", "$$")
    command = "RMDir" if item.is_dir() else "Delete"
    lines.append(f'{command} "$INSTDIR\\{relative}"')
(build / "uninstall.nsh").write_text("\n".join(lines), encoding="utf-8-sig")

# Locate makensis (bundled local NSIS 3.13 or system MAKENSIS)
makensis_env = os.environ.get("MAKENSIS")
nsis_env = dict(os.environ)
if makensis_env:
    makensis_bin = makensis_env
else:
    local_nsis = build / "makensis" / "3.13" / "bin" / "makensis"
    if local_nsis.exists():
        makensis_bin = str(local_nsis)
        nsis_env["NSISDIR"] = str(build / "makensis" / "3.13" / "share" / "nsis")
    else:
        makensis_bin = "makensis"

(root / "output/windows").mkdir(parents=True, exist_ok=True)
print("Building NSIS Windows installer...")
output_args = ["-DSETUP_OUTPUT=" + str(Path(os.environ["SETUP_OUTPUT"]).resolve())] if os.environ.get("SETUP_OUTPUT") else []
subprocess.run([makensis_bin, "-V2", *output_args, "desktop/windows/installer.nsi"], env=nsis_env, check=True)
print("Done:", os.environ.get("SETUP_OUTPUT", str(root / "output/windows/ForTeacherAI-Setup-x64.exe")))
