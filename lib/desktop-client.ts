"use client";

export type DesktopAiProvider = "web" | "codex" | "agy" | "claude";
export type LocalAiProvider = Exclude<DesktopAiProvider, "web">;

export interface DesktopModelChoice {
    id: string; label: string; efforts: string[]; defaultEffort?: string; variants?: Record<string, string>; isDefault?: boolean;
}
export interface DesktopConfig {
    provider: DesktopAiProvider;
    models: Record<LocalAiProvider, string>;
    efforts?: Record<LocalAiProvider, string>;
    neisUrl: string;
}

export type NeisSource = { category: "behavior" | "subject" | "creative"; logId?: string };

export interface DesktopBridgeApi {
    isDesktop: true;
    version: string;
    platform: string;
    openNeisWindow: (url?: string, source?: NeisSource) => Promise<{ ok: boolean; error?: string }>;
    openExternal: (url: string) => Promise<{ ok: boolean }>;
    syncAuthSession: (session: { access_token: string; user: { id: string; email?: string } } | null) => Promise<void>;
}

declare global {
    interface Window {
        forTeacherDesktop?: DesktopBridgeApi;
    }
}

export const DESKTOP_CONFIG_CHANGED_EVENT = "ftai:desktop-config-changed";
export const DESKTOP_CREDIT_EXHAUSTED_EVENT = "ftai:desktop-credit-exhausted";

export const DESKTOP_PROVIDER_META: Record<
    DesktopAiProvider,
    {
        label: string;
        shortLabel: string;
        badge: string;
        description: string;
        loginLabel?: string;
        checkLabel?: string;
        installUrl?: string;
    }
> = {
    web: {
        label: "포티처AI 크레딧",
        shortLabel: "포티처AI 크레딧",
        badge: "기본 무료·지급 크레딧",
        description: "포티처AI 계정의 무료·지급 크레딧으로 생성합니다. 크레딧이 소진되면 본인 AI 계정으로 바로 전환할 수 있습니다.",
    },
    codex: {
        label: "ChatGPT (Codex)",
        shortLabel: "ChatGPT",
        badge: "본인 ChatGPT 구독 사용량",
        description: "본인 ChatGPT 계정으로 로그인하고 원하는 GPT 모델을 선택해 개별 사용량으로 학생 기록을 생성합니다.",
        loginLabel: "ChatGPT 로그인",
        checkLabel: "연결 상태 확인",
        installUrl: "https://developers.openai.com/codex/cli/",
    },
    agy: {
        label: "Antigravity (Google)",
        shortLabel: "Antigravity",
        badge: "본인 Google 구독 사용량",
        description: "본인 Google Antigravity 계정으로 로그인하고 Gemini 등 원하는 모델을 선택해 개별 사용량으로 생성합니다.",
        loginLabel: "Antigravity 로그인",
        checkLabel: "시험 생성으로 연결 확인",
        installUrl: "https://antigravity.google/docs/cli/tutorial/",
    },
    claude: {
        label: "Claude (Claude Code)",
        shortLabel: "Claude",
        badge: "본인 Claude 구독 사용량",
        description: "본인 Claude 계정으로 로그인하고 Sonnet · Opus · Haiku 모델을 선택해 개별 사용량으로 생성합니다.",
        loginLabel: "Claude 로그인",
        checkLabel: "연결 상태 확인",
        installUrl: "https://code.claude.com/docs/en/setup",
    },
};

export function isDesktopApp(): boolean {
    if (process.env.NEXT_PUBLIC_FORTEACHER_DESKTOP === "1") return true;
    return typeof window !== "undefined" && Boolean(window.forTeacherDesktop?.isDesktop);
}

export async function fetchDesktopConfig(): Promise<{
    config: DesktopConfig;
    version: string;
    installedCli: Record<LocalAiProvider, boolean>;
}> {
    const res = await fetch("/api/desktop/config", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "설치판 설정을 불러오지 못했습니다.");
    return {
        config: data.config,
        version: data.version || "0.3.3",
        installedCli: data.installedCli || { codex: false, agy: false, claude: false },
    };
}

export async function saveDesktopConfig(patch: Partial<DesktopConfig> & { model?: string; modelSelection?: {provider: LocalAiProvider; model: string; effort: string} }): Promise<DesktopConfig> {
    const res = await fetch("/api/desktop/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "설정을 저장하지 못했습니다.");
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(DESKTOP_CONFIG_CHANGED_EVENT, { detail: data.config }));
    }
    return data.config;
}

export async function launchDesktopProviderLogin(provider: LocalAiProvider): Promise<void> {
    const res = await fetch("/api/desktop/ai/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "로그인 창을 열지 못했습니다.");
}

export async function checkDesktopProviderStatus(provider: LocalAiProvider): Promise<{
    connected: boolean;
    installed: boolean;
    message: string;
}> {
    const res = await fetch("/api/desktop/ai/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "연결 상태를 확인하지 못했습니다.");
    return {
        connected: Boolean(data.connected),
        installed: Boolean(data.installed),
        message: String(data.message || ""),
    };
}

export async function fetchDesktopProviderModels(provider: LocalAiProvider): Promise<{
    ok: boolean;
    models: string[];
    choices: DesktopModelChoice[];
    error?: string;
}> {
    const res = await fetch(`/api/desktop/ai/models?provider=${encodeURIComponent(provider)}`, {
        cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "모델 목록을 불러오지 못했습니다.");
    return {
        ok: Boolean(data.ok),
        models: Array.isArray(data.models) ? data.models : [],
        choices: Array.isArray(data.choices) ? data.choices : [],
        error: data.error,
    };
}

export async function openDesktopNeisWindow(url?: string, source?: NeisSource): Promise<void> {
    if (typeof window !== "undefined" && window.forTeacherDesktop?.openNeisWindow) {
        const res = await window.forTeacherDesktop.openNeisWindow(url, source);
        if (!res.ok) throw new Error(res.error || "나이스 창을 열지 못했습니다.");
        return;
    }
    window.open(url || "https://neis.go.kr", "_blank", "noopener,noreferrer");
}

export async function openDesktopExternal(url: string): Promise<void> {
    if (typeof window !== "undefined" && window.forTeacherDesktop?.openExternal) {
        await window.forTeacherDesktop.openExternal(url);
        return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
}
