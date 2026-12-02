import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

export const dynamic = "force-dynamic";

export async function GET() {
    const file = process.env.DESKTOP_INSTALLER_DEV_FILE;
    if (process.env.NODE_ENV !== "development" || !file) {
        return new Response(null, { status: 404 });
    }
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return new Response(null, { status: 404 });

    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, {
        headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(info.size),
            "Content-Disposition": 'attachment; filename="ForTeacherAI-Studio-Setup-x64.exe"',
            "Cache-Control": "no-store",
        },
    });
}
