export const DESKTOP_INSTALLER_FILENAME = "ForTeacherAI-Setup-x64.exe";
export const DESKTOP_DOWNLOAD_PATH = "/api/download/windows";

type ReleaseAsset = {
  name: string;
  state: string;
  size: number;
  digest?: string;
  browser_download_url: string;
};

type GitHubRelease = {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  body?: string;
  assets: ReleaseAsset[];
};

const repository = "hyominyams/for-teacher-ai";
const github = `https://github.com/${repository}`;

export async function getWindowsRelease() {
  let latest: { version: string; url: string; sha256: string; size: number; notes: string } | undefined;
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "ForTeacherAI-release-feed" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`GitHub release lookup failed (${response.status})`);
    const releases: GitHubRelease[] = await response.json();
    for (const release of releases) {
      const version = /^windows-installer-v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
      if (!version || release.draft || release.prerelease) continue;
      if (latest && version.localeCompare(latest.version, "en", { numeric: true }) <= 0) continue;
      const url = `${github}/releases/download/${release.tag_name}/${DESKTOP_INSTALLER_FILENAME}`;
      const asset = release.assets.find(item => item.name === DESKTOP_INSTALLER_FILENAME && item.state === "uploaded" && item.browser_download_url === url);
      if (!asset?.size || !asset.digest?.match(/^sha256:[\da-f]{64}$/)) continue;
      latest = { version, url, sha256: asset.digest.slice(7), size: asset.size, notes: (release.body || "").slice(0, 1600) };
    }
    if (!response.headers.get("link")?.includes('rel="next"')) break;
  }
  if (!latest) throw new Error("No published Windows installer");
  return latest;
}
