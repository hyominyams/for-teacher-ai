"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
    DESKTOP_CREDIT_EXHAUSTED_EVENT,
    DESKTOP_PROVIDER_META,
    isDesktopApp,
    launchDesktopProviderLogin,
    saveDesktopConfig,
    type LocalAiProvider,
} from "@/lib/desktop-client";
import { Button } from "@/components/ui/button";
import { Sparkles, X, LogIn, Settings2 } from "lucide-react";

const LOCAL_PROVIDERS: LocalAiProvider[] = ["codex", "agy", "claude"];

export function DesktopSessionSync() {
    const [showCreditBanner, setShowCreditBanner] = useState(false);
    const [bannerMessage, setBannerMessage] = useState("");
    const [switching, setSwitching] = useState<LocalAiProvider | null>(null);

    useEffect(() => {
        if (!isDesktopApp()) return;

        const sync = (session: Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"]) => {
            const bridge = window.forTeacherDesktop;
            if (!bridge?.syncAuthSession) return;
            if (session?.access_token && session.user?.id) {
                void bridge.syncAuthSession({
                    access_token: session.access_token,
                    user: { id: session.user.id, email: session.user.email },
                });
            } else {
                void bridge.syncAuthSession(null);
            }
        };

        void supabase.auth.getSession().then(({ data: { session } }) => sync(session));
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            sync(session);
        });

        const onCreditExhausted = () => {
            setBannerMessage("");
            setShowCreditBanner(true);
        };
        window.addEventListener(DESKTOP_CREDIT_EXHAUSTED_EVENT, onCreditExhausted);

        return () => {
            subscription.unsubscribe();
            window.removeEventListener(DESKTOP_CREDIT_EXHAUSTED_EVENT, onCreditExhausted);
        };
    }, []);

    if (!showCreditBanner) return null;

    const handleQuickSwitch = async (provider: LocalAiProvider) => {
        setSwitching(provider);
        setBannerMessage("");
        try {
            await saveDesktopConfig({ provider });
            setBannerMessage(`${DESKTOP_PROVIDER_META[provider].shortLabel} 계정으로 전환했습니다. 로그인되어 있다면 생성을 다시 눌러주세요.`);
        } catch (error) {
            setBannerMessage(error instanceof Error ? error.message : "계정 전환에 실패했습니다.");
        } finally {
            setSwitching(null);
        }
    };

    const handleQuickLogin = async (provider: LocalAiProvider) => {
        setSwitching(provider);
        setBannerMessage("");
        try {
            await saveDesktopConfig({ provider });
            await launchDesktopProviderLogin(provider);
            setBannerMessage(`${DESKTOP_PROVIDER_META[provider].shortLabel} 로그인 창을 열었습니다.`);
        } catch (error) {
            setBannerMessage(error instanceof Error ? error.message : "로그인 창을 열지 못했습니다.");
        } finally {
            setSwitching(null);
        }
    };

    return (
        <aside
            role="alert"
            className="fixed bottom-4 right-4 max-h-[calc(100dvh-2rem)] overflow-y-auto z-[100] w-[min(420px,calc(100vw-32px))] rounded-2xl border border-sky-200 bg-white p-5 shadow-2xl shadow-slate-900/15 dark:border-sky-800 dark:bg-slate-900"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400">
                        <Sparkles className="size-3.5" /> 포티처AI Windows 설치판
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                        무료 크레딧을 모두 사용했습니다
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        본인 AI 계정으로 로그인·전환하면 지금 작성 중인 기록에서 본인 구독 사용량으로 이어서 생성할 수 있습니다.
                    </p>
                </div>
                <button
                    type="button"
                    aria-label="닫기"
                    onClick={() => setShowCreditBanner(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                >
                    <X className="size-4" />
                </button>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
                {LOCAL_PROVIDERS.map((provider) => (
                    <div key={provider} className="flex flex-col gap-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={switching !== null}
                            onClick={() => void handleQuickSwitch(provider)}
                            className="h-9 rounded-xl border-slate-200 text-xs font-bold dark:border-slate-700"
                        >
                            {DESKTOP_PROVIDER_META[provider].shortLabel}
                        </Button>
                        <button
                            type="button"
                            disabled={switching !== null}
                            onClick={() => void handleQuickLogin(provider)}
                            className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline disabled:opacity-50 dark:text-sky-400"
                        >
                            <LogIn className="size-3" /> 로그인
                        </button>
                    </div>
                ))}
            </div>

            {bannerMessage && (
                <p role="status" className="mt-3 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {bannerMessage}
                </p>
            )}

            <div className="mt-3.5 flex items-center justify-end gap-2">
                <Button asChild size="sm" className="h-9 rounded-xl text-xs font-bold">
                    <Link href="/app/desktop-settings" onClick={() => setShowCreditBanner(false)}>
                        <Settings2 className="mr-1.5 size-3.5" /> AI 계정 · 모델 설정
                    </Link>
                </Button>
            </div>
        </aside>
    );
}
