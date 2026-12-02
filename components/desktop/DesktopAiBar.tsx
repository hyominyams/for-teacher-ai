"use client";

import { useCallback, useEffect, useState } from "react";
import { DesktopModelPicker } from "./DesktopModelPicker";
import {
    DESKTOP_CONFIG_CHANGED_EVENT,
    DESKTOP_PROVIDER_META,
    fetchDesktopConfig,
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
import { ChevronDown, LogIn, Sparkles } from "lucide-react";

const PROVIDER_ORDER: DesktopAiProvider[] = ["web", "codex", "agy", "claude"];

export function DesktopAiBar({ disabled }: { disabled?: boolean }) {
    const [mounted, setMounted] = useState(false);
    const [config, setConfig] = useState<DesktopConfig | null>(null);
    const [statusNote, setStatusNote] = useState("");

    const loadConfig = useCallback(async () => {
        try {
            const { config: next } = await fetchDesktopConfig();
            setConfig(next);
        } catch {
            /* Ignore if non-desktop server */
        }
    }, []);

    useEffect(() => {
        setMounted(true);
        if (!isDesktopApp()) return;
        void loadConfig();
        const onChanged = (event: Event) => {
            const detail = (event as CustomEvent<DesktopConfig>).detail;
            if (detail) {
                setConfig(detail);
            } else {
                void loadConfig();
            }
        };
        window.addEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged);
        return () => window.removeEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged);
    }, [loadConfig]);

    if (!mounted || !isDesktopApp() || !config) return null;

    const activeProvider = config.provider;
    const isLocal = activeProvider !== "web";
    const handleProviderChange = async (value: string) => {
        const nextProvider = value as DesktopAiProvider;
        setStatusNote("");
        try {
            const saved = await saveDesktopConfig({ provider: nextProvider });
            setConfig(saved);
        } catch (error) {
            setStatusNote(error instanceof Error ? error.message : "AI 계정 변경 실패");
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
        <details className="desktop-ai-actions relative col-span-2">
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900">
                <Sparkles aria-hidden="true" className="size-3.5 text-sky-700 dark:text-sky-300" />
                {DESKTOP_PROVIDER_META[activeProvider].shortLabel}<ChevronDown aria-hidden="true" className="size-3.5" />
            </summary>
            <div className="desktop-ai-picker absolute left-0 top-full z-30 mt-2 w-[min(22rem,72vw)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900">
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

            {isLocal && <DesktopModelPicker key={activeProvider} provider={activeProvider as LocalAiProvider} config={config} onSave={setConfig} disabled={disabled} />}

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

            {statusNote && (
                <p role="status" className="w-full break-words text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    {statusNote}
                </p>
            )}
            </div>
        </details>
    );
}
