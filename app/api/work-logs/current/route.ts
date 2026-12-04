import { NextResponse } from "next/server";
import { isUuid, parseSavedLogInput } from "@/lib/work-logs";
import { workLogFailure, workLogUser } from "@/lib/server/work-log-access";

export async function PUT(req: Request) {
    try {
        const { client } = await workLogUser(req);
        const body = await req.json().catch(() => null);
        let input;
        try {
            input = parseSavedLogInput(body, body?.revision != null);
            const target = body.expectedTarget;
            if (target !== null && !isUuid(target?.detached)
                && (!isUuid(target?.id) || !Number.isInteger(target.revision) || target.revision < 1 || typeof target.title !== "string")) {
                throw new Error("현재 작업로그를 다시 불러와 주세요.");
            }
        } catch (error) {
            return NextResponse.json({ error: error instanceof Error ? error.message : "입력을 확인해주세요." }, { status: 400 });
        }
        const { data, error } = await client.rpc(input.category === "subject" ? "save_subject_workspace" : "save_workspace_work_log", {
            p_id: input.id, p_category: input.category, p_title: input.title, p_data: input.data,
            p_scope_key: input.source_scope_key, p_revision: body.revision ?? null, p_expected_target: body.expectedTarget,
        });
        if (error) throw error;
        return NextResponse.json(data);
    } catch (error) { return workLogFailure(error); }
}
