"""Build from the repository root after npm ci and npm ci --prefix desktop."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import urllib.request
import zipfile

from PIL import Image

root = Path(__file__).resolve().parents[2]
os.chdir(root)
build = root / ".local/build"
stage = build / "stage"
stage.mkdir(parents=True, exist_ok=True)

def download(url, dest, digest):
    if not dest.exists() or hashlib.file_digest(dest.open("rb"), "sha256").hexdigest() != digest:
        urllib.request.urlretrieve(url, dest)
    with dest.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError(f"Download checksum mismatch: {dest.name}")

if not (stage / "chrome-win64" / "chrome.exe").exists():
    download("https://storage.googleapis.com/chrome-for-testing-public/158.0.8127.88/win64/chrome-win64.zip",
             build / "browser.zip", "fda73ca9ffc7f02c5c85165cb472152540a76a7cecd8ec11314ea781e4454109")
    with zipfile.ZipFile(build / "browser.zip") as archive:
        archive.extractall(stage)
download("https://nodejs.org/dist/v24.23.0/win-x64/node.exe", stage / "node.exe",
         "1a86b01b32f129527aaf4226c334a8f75a0d318fd021c9f05112f3b8bac08c25")
download("https://raw.githubusercontent.com/nodejs/node/v24.23.0/LICENSE", stage / "Node-LICENSE.txt",
         "0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b")
subprocess.run(["node", "desktop/build.mjs"], check=True)
subprocess.run(["go", "build", "-trimpath", "-o", str(stage / "host.exe"), "desktop/windows/host.go", "desktop/windows/dpapi_windows.go"],
               env=dict(os.environ, GOOS="windows", GOARCH="amd64", GOCACHE=str(root / ".local/gocache")), check=True)
Image.open("extension/icons/icon128.png").save(stage / "app.ico", sizes=[(16,16),(32,32),(48,48),(128,128)])
entries = sorted(stage.rglob("*"), key=lambda p: len(p.parts), reverse=True)
lines = []
for item in entries:
    relative = str(item.relative_to(stage)).replace("/", "\\").replace("$", "$$")
    command = "RMDir" if item.is_dir() else "Delete"
    lines.append(f'{command} "$INSTDIR\\{relative}"')
(build / "uninstall.nsh").write_text("\n".join(lines), encoding="utf-8-sig")
(root / "output/windows").mkdir(parents=True, exist_ok=True)
subprocess.run([os.environ.get("MAKENSIS", "makensis"), "-V2", "desktop/windows/installer.nsi"], check=True)
