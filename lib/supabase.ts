import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const LOCAL_POSTGREST_PATHS = new Set([
    '/rest/v1/work_logs',
    '/rest/v1/saved_work_logs',
    '/rest/v1/subject_projects',
    '/rest/v1/subject_project_saved_logs',
    '/rest/v1/rpc/import_subject_plan_project',
    '/rest/v1/rpc/copy_subject_work_logs',
    '/rest/v1/rpc/save_subject_project',
]);

function isDesktopRuntime(): boolean {
    if (process.env.NEXT_PUBLIC_FORTEACHER_DESKTOP === '1') return true;
    return typeof window !== 'undefined' && Boolean((window as Window & { forTeacherDesktop?: { isDesktop?: boolean } }).forTeacherDesktop?.isDesktop);
}

const desktopAwareFetch: typeof fetch = async (input, init) => {
    if (typeof window === 'undefined' || !isDesktopRuntime()) {
        return fetch(input, init);
    }

    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : '';

    if (!supabaseOrigin || url.origin !== supabaseOrigin || !LOCAL_POSTGREST_PATHS.has(url.pathname)) {
        return fetch(input, init);
    }

    // Fail-closed: student records NEVER leave the local PC for Supabase cloud in desktop mode.
    const req = new Request(input, init);
    const method = req.method.toUpperCase();
    let body: unknown = null;
    if (method !== 'GET' && method !== 'HEAD') {
        const text = await req.text();
        if (text) {
            try {
                body = JSON.parse(text);
            } catch {
                body = text;
            }
        }
    }

    try {
        const localRes = await fetch('/api/desktop/local-postgrest', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: req.headers.get('authorization') || '',
            },
            body: JSON.stringify({
                method,
                path: url.pathname,
                search: url.search,
                accept: req.headers.get('accept') || '',
                body,
            }),
            signal: req.signal,
            cache: 'no-store',
        });
        return localRes;
    } catch (error) {
        if (req.signal.aborted) throw error;
        return new Response(
            JSON.stringify({
                error: '로컬 보안 DB에 연결하지 못했습니다. 클라우드로 전송하지 않고 중단했습니다.',
                code: 'LOCAL_DB_UNAVAILABLE',
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
    }
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
        fetch: desktopAwareFetch,
    },
});
