import test from "node:test";
import assert from "node:assert/strict";
import { getWindowsRelease, DESKTOP_INSTALLER_FILENAME } from "../lib/desktop-download.ts";

const stable = tag => ({
  tag_name: tag, draft: false, prerelease: false, body: "릴리스 소식",
  assets: [{ state: "uploaded", name: DESKTOP_INSTALLER_FILENAME, size: 100, digest: "sha256:" + "a".repeat(64),
    browser_download_url: `https://github.com/hyominyams/for-teacher-ai/releases/download/${tag}/${DESKTOP_INSTALLER_FILENAME}` }]
});

test("finds the highest published Windows release across pages, regardless of other product releases", async t => {
  const pages = [
    [stable("neis-uploader-v7.0.0"), { ...stable("windows-installer-v2.0.0"), draft: true }, stable("windows-installer-v0.3.2")],
    [stable("windows-installer-v0.3.10"), { ...stable("windows-installer-v1.0.0"), prerelease: true }, { ...stable("windows-installer-v3.0.0"), assets: [] }]
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(pages.shift(), { headers: pages.length ? { link: '<next>; rel="next"' } : {} }));
  const result = await getWindowsRelease();
  assert.equal(result.version, "0.3.10");
  assert.equal(result.sha256, "a".repeat(64));
});
