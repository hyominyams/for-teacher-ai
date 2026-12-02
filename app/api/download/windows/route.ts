import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { DESKTOP_INSTALLER_FILENAME, getWindowsRelease } from "@/lib/desktop-download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const manifest = new URL(request.url).searchParams.get("format") === "json";
  const localFile = process.env.NODE_ENV === "development" && process.env.DESKTOP_INSTALLER_DEV_FILE;
  if (localFile && !manifest) {
    const file = await open(localFile, "r");
    return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>, {
      headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${DESKTOP_INSTALLER_FILENAME}"`, "Cache-Control": "no-store" },
    });
  }

  try {
    const release = await getWindowsRelease();
    const headers = { "Cache-Control": "public, max-age=0, s-maxage=60" };
    return manifest ? Response.json(release, { headers }) : new Response(null, { status: 307, headers: { ...headers, Location: release.url } });
  } catch {
    // GitHub also maintains this public alias for the latest release marked Latest.
    if (!manifest) return new Response(null, { status: 307, headers: { "Cache-Control": "no-store", Location: `https://github.com/hyominyams/for-teacher-ai/releases/latest/download/${DESKTOP_INSTALLER_FILENAME}` } });
    return Response.json({ error: "잠시 후 업데이트를 다시 확인해 주세요." }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
}
