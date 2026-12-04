import { NextResponse } from "next/server";
import { isUuid, parseSavedLogInput } from "@/lib/work-logs";
import { workLogFailure, workLogUser } from "@/lib/server/work-log-access";

export async function PUT(req: Request) {
    try {
        const { client } = await workLogUser(req);
        const body = await req.json().catch(() => null);
        let input;
        try {
            input = parseSavedLogInput(body);
            const target = body.expectedTarget;
            if (target !== null && !isUuid(target?.detached)
                && (!isUuid(target?.id) || !Number.isInteger(target.revision) || target.revision < 1 || typeof target.title !== "string")) throw new Error("작업기록을 다시 불러와 주세요.");
            if (body.projectId != null && !isUuid(body.projectId)) throw new Error("작업을 다시 선택해주세요.");
            if (body.startNew != null && typeof body.startNew !== "boolean") throw new Error("새 작업 요청을 확인해주세요.");
        } catch (error) {
            return NextResponse.json({ error: error instanceof Error ? error.message : "입력을 확인해주세요." }, { status: 400 });
        }
        const { data, error } = await client.rpc("save_live_workspace", {
            p_id: input.id, p_category: input.category, p_title: input.title, p_data: input.data,
            p_scope_key: input.source_scope_key, p_scope_label: typeof body.scopeLabel === "string" ? body.scopeLabel.slice(0, 120) : null,
            p_project_id: body.projectId ?? null, p_expected_target: body.expectedTarget, p_start_new: body.startNew ?? false,
        });
        if (error) throw error;
        return NextResponse.json(data);
    } catch (error) { return workLogFailure(error); }
}
