"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
    DESKTOP_CONFIG_CHANGED_EVENT,
    DESKTOP_PROVIDER_META,
    fetchDesktopConfig,
    fetchDesktopProviderModels,
    isDesktopApp,
    launchDesktopProviderLogin,
    saveDesktopConfig,
    type DesktopAiProvider,
    type DesktopConfig,
    type LocalAiProvider,
} from "@/lib/desktop-client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { workspaceControlClassName } from "@/components/workspace/WorkspaceControls";
import { cn } from "@/lib/utils";
import { Loader2, LogIn, RefreshCw, Settings2 } from "lucide-react";

const PROVIDER_ORDER: DesktopAiProvider[] = ["web", "codex", "agy", "claude"];

export function DesktopAiBar({ disabled }: { disabled?: boolean }) {
    const [mounted, setMounted] = useState(false);
    const [config, setConfig] = useState<DesktopConfig | null>(null);
    const [models, setModels] = useState<string[]>([]);
    const [loadingModels, setLoadingModels] = useState(false);
    const [statusNote, setStatusNote] = useState("");

    const modelRequest = useRef(0);

    const loadModels = useCallback(async (provider: DesktopAiProvider) => {
        const request = ++modelRequest.current;
        setModels([]);
        if (provider === "web") {
            setLoadingModels(false);
            return;
        }
        setLoadingModels(true);
        try {
            const res = await fetchDesktopProviderModels(provider);
            if (request === modelRequest.current) setModels(res.models);
        } catch {
            if (request === modelRequest.current) setModels([]);
        } finally {
            if (request === modelRequest.current) setLoadingModels(false);
        }
    }, []);

    const loadConfig = useCallback(async () => {
        try {
            const { config: next } = await fetchDesktopConfig();
            setConfig(next);
            void loadModels(next.provider);
        } catch {
            /* Ignore if non-desktop server */
        }
    }, [loadModels]);

    useEffect(() => {
        setMounted(true);
        if (!isDesktopApp()) return;
        void loadConfig();
        const onChanged = (event: Event) => {
            const detail = (event as CustomEvent<DesktopConfig>).detail;
            if (detail) {
                setConfig(detail);
                void loadModels(detail.provider);
            } else {
                void loadConfig();
            }
        };
        window.addEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged);
        return () => window.removeEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged);
    }, [loadConfig, loadModels]);

    if (!mounted || !isDesktopApp() || !config) return null;

    const activeProvider = config.provider;
    const isLocal = activeProvider !== "web";
    const selectedModel = isLocal ? config.models[activeProvider as LocalAiProvider] || "" : "";
    const modelOptions = Array.from(new Set([...models, selectedModel].filter(Boolean)));

    const handleProviderChange = async (value: string) => {
        const nextProvider = value as DesktopAiProvider;
        setStatusNote("");
        try {
            const saved = await saveDesktopConfig({ provider: nextProvider });
            setConfig(saved);
            void loadModels(nextProvider);
        } catch (error) {
            setStatusNote(error instanceof Error ? error.message : "AI 계정 변경 실패");
        }
    };

    const handleModelChange = async (value: string) => {
        if (!isLocal) return;
        const nextModel = value === "__default__" ? "" : value;
        setStatusNote("");
        try {
            const saved = await saveDesktopConfig({
                provider: activeProvider,
                models: { ...config.models, [activeProvider]: nextModel },
            });
            setConfig(saved);
        } catch (error) {
            setStatusNote(error instanceof Error ? error.message : "모델 저장 실패");
        }
    };

    const handleQuickLogin = async () => {
        if (!isLocal) return;
        setStatusNote("");
        try {
            await launchDesktopProviderLogin(activeProvider as LocalAiProvider);
            setStatusNote(`${DESKTOP_PROVIDER_META[activeProvider].shortLabel} 로그인 창을 열었습니다.`);
        } catch (error) {
            setStatusNote(error instanceof Error ? error.message : "로그인 창 열기 실패");
        }
    };

    return (
        <div className="col-span-2 flex min-w-0 max-w-full flex-wrap items-end gap-2 sm:basis-full">
            <style jsx global>{`
                div:has(> fieldset #desktop-ai-provider) { flex-wrap: wrap; }
                div:has(> fieldset #desktop-ai-provider) > div:first-child { flex-basis: 100%; }
                fieldset:has(#desktop-ai-provider) { flex: 1 1 36rem; }
            `}</style>
            <div className="flex w-full items-center gap-2">
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold leading-4", isLocal
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                    : "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300")}>
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                    {isLocal ? "본인 구독 사용량" : "포티처AI 크레딧"}
                </span>
            </div>
            <div className="min-w-0 flex-[1_1_155px] space-y-2 sm:max-w-48">
                <label htmlFor="desktop-ai-provider" className="block text-xs font-semibold leading-4 text-slate-800 dark:text-slate-200">
                    생성 AI 계정
                </label>
                <Select value={activeProvider} onValueChange={(v) => void handleProviderChange(v)} disabled={disabled}>
                    <SelectTrigger
                        id="desktop-ai-provider"
                        aria-label="생성 AI 계정"
                        className={cn(workspaceControlClassName, "w-full data-[size=default]:h-11 border-sky-200 bg-sky-50/40 px-3 dark:border-sky-800 dark:bg-sky-950/30")}
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {PROVIDER_ORDER.map((provider) => (
                            <SelectItem key={provider} value={provider}>
                                {DESKTOP_PROVIDER_META[provider].shortLabel}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            {isLocal && (
                <div className="min-w-0 flex-[1_1_165px] space-y-2 sm:max-w-64">
                    <div className="flex items-center justify-between gap-2">
                        <label htmlFor="desktop-ai-model" className="block text-xs font-semibold leading-4 text-slate-800 dark:text-slate-200">
                            {DESKTOP_PROVIDER_META[activeProvider].shortLabel} 모델
                        </label>
                        <button
                            type="button"
                            disabled={loadingModels || disabled}
                            onClick={() => void loadModels(activeProvider)}
                            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-sky-600 hover:underline disabled:opacity-50 dark:text-sky-400"
                            aria-label="모델 목록 새로고침"
                            title="모델 목록 새로고침"
                        >
                            {loadingModels ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                        </button>
                    </div>
                    <Select value={selectedModel || "__default__"} onValueChange={(v) => void handleModelChange(v)} disabled={disabled}>
                        <SelectTrigger
                            id="desktop-ai-model"
                            aria-label="생성 모델"
                            className={cn(workspaceControlClassName, "w-full data-[size=default]:h-11 border-slate-200 px-3 dark:border-slate-700")}
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__default__">계정 기본 모델</SelectItem>
                            {modelOptions.map((modelId) => (
                                <SelectItem key={modelId} value={modelId}>
                                    {modelId}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}

            {isLocal && (
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleQuickLogin()}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] border border-sky-200 bg-sky-50 px-3 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                    title={`${DESKTOP_PROVIDER_META[activeProvider].shortLabel} 로그인 창 열기`}
                >
                    <LogIn className="size-3.5" />
                    로그인
                </button>
            )}

            <Link
                href="/app/desktop-settings"
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                title="AI 계정 · 모델 · 로컬 보안 DB 설정"
            >
                <Settings2 className="size-3.5" />
                계정 설정
            </Link>

            {statusNote && (
                <p role="status" className="w-full break-words text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    {statusNote}
                </p>
            )}
        </div>
    );
}
