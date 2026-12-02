"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DesktopModelPicker } from "./DesktopModelPicker";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppSession } from "@/components/auth/use-app-session";
import { supabase } from "@/lib/supabase";
import {
    checkDesktopProviderStatus,
    DESKTOP_PROVIDER_META,
    fetchDesktopConfig,
    launchDesktopProviderLogin,
    openDesktopExternal,
    openDesktopNeisWindow,
    saveDesktopConfig,
    type DesktopAiProvider,
    type DesktopConfig,
    type LocalAiProvider,
} from "@/lib/desktop-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
    CheckCircle2,
    CloudDownload,
    Database,
    Download,
    ExternalLink,
    HardDrive,
    Loader2,
    LogIn,
    RefreshCw,
    ShieldCheck,
    Sparkles,
    Upload,
    MonitorPlay,
} from "lucide-react";

const LOCAL_PROVIDERS: LocalAiProvider[] = ["codex", "agy", "claude"];

interface ProviderRuntimeState {
    checking: boolean;
    connected: boolean | null;
    installed: boolean;
    message: string;
}

interface DbStats {
    savedCount: number;
    archivedCount: number;
    draftCount: number;
    projectCount: number;
}

function emptyProviderState(installed = false): ProviderRuntimeState {
    return {
        checking: false,
        connected: null,
        installed,
        message: "",
    };
}

export function DesktopSettingsView() {
    const { ready } = useAppSession({ includeName: false });
    const router = useRouter();
    const params = useSearchParams();
    const section = params.get("tab");
    const tab = section === "db" || section === "neis" ? section : "ai";
    const [config, setConfig] = useState<DesktopConfig>({
        provider: "web",
        models: { codex: "", agy: "", claude: "" },
        neisUrl: "https://neis.go.kr",
    });
    const [version, setVersion] = useState("0.3.4");
    const [providerStates, setProviderStates] = useState<Record<LocalAiProvider, ProviderRuntimeState>>({
        codex: emptyProviderState(),
        agy: emptyProviderState(),
        claude: emptyProviderState(),
    });
    const [globalNotice, setGlobalNotice] = useState("");
    const [neisUrlInput, setNeisUrlInput] = useState("https://neis.go.kr");
    const [neisNotice, setNeisNotice] = useState("");

    // Local DB state
    const [dbStats, setDbStats] = useState<DbStats | null>(null);
    const [dbBusy, setDbBusy] = useState(false);
    const [dbNotice, setDbNotice] = useState("");
    const [backupPassphrase, setBackupPassphrase] = useState("");
    const [backupNotice, setBackupNotice] = useState("");
    const backupFileInputRef = useRef<HTMLInputElement | null>(null);

    const handleCheckProvider = useCallback(async (provider: LocalAiProvider) => {
        setProviderStates((prev) => ({
            ...prev,
            [provider]: { ...prev[provider], checking: true, message: "연결 상태를 확인하고 있습니다…" },
        }));
        try {
            const res = await checkDesktopProviderStatus(provider);
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    checking: false,
                    connected: res.connected,
                    installed: res.installed,
                    message: res.message,
                },
            }));
        } catch (error) {
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    checking: false,
                    connected: null,
                    message: error instanceof Error ? error.message : "연결 확인에 실패했습니다.",
                },
            }));
        }
    }, []);

    const loadAll = useCallback(async () => {
        try {
            const { config: nextConfig, version: nextVersion, installedCli } = await fetchDesktopConfig();
            setConfig(nextConfig);
            setNeisUrlInput(nextConfig.neisUrl || "https://neis.go.kr");
            setVersion(nextVersion);
            setProviderStates({
                codex: emptyProviderState(installedCli.codex),
                agy: emptyProviderState(installedCli.agy),
                claude: emptyProviderState(installedCli.claude),
            });
            // Only these providers have a status check without a test generation.
            void handleCheckProvider("codex");
            void handleCheckProvider("claude");
        } catch (error) {
            setGlobalNotice(error instanceof Error ? error.message : "설치판 설정을 불러오지 못했습니다.");
        }
    }, [handleCheckProvider]);

    const getAuthHeaders = useCallback(async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("먼저 포티처AI 계정에 로그인해주세요.");
        return {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
        };
    }, []);

    const loadDbStats = useCallback(async () => {
        setDbNotice("");
        try {
            const headers = await getAuthHeaders();
            const res = await fetch("/api/desktop/db/stats", { headers, cache: "no-store" });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "로컬 DB 상태를 확인하지 못했습니다.");
            setDbStats({
                savedCount: data.savedCount ?? 0,
                archivedCount: data.archivedCount ?? 0,
                draftCount: data.draftCount ?? 0,
                projectCount: data.projectCount ?? 0,
            });
        } catch (error) {
            setDbNotice(error instanceof Error ? error.message : "로컬 보안 DB 조회에 실패했습니다.");
        }
    }, [getAuthHeaders]);

    useEffect(() => {
        if (!ready) return;
        void loadAll();
        void loadDbStats();
    }, [ready, loadAll, loadDbStats]);

    const handleSelectProvider = async (provider: DesktopAiProvider) => {
        setGlobalNotice("");
        try {
            const next = await saveDesktopConfig({ provider });
            setConfig(next);
            setGlobalNotice(`${DESKTOP_PROVIDER_META[provider].label}로 전환했습니다. 다음 생성부터 바로 적용됩니다.`);
        } catch (error) {
            setGlobalNotice(error instanceof Error ? error.message : "AI 계정 전환에 실패했습니다.");
        }
    };

    const handleLoginProvider = async (provider: LocalAiProvider) => {
        setProviderStates((prev) => ({
            ...prev,
            [provider]: { ...prev[provider], message: "로그인 창을 여는 중…" },
        }));
        try {
            await launchDesktopProviderLogin(provider);
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    message: `로그인을 마친 뒤 상태를 확인해 주세요.`,
                },
            }));
        } catch (error) {
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    message: error instanceof Error ? error.message : "로그인 창을 열지 못했습니다.",
                },
            }));
        }
    };

    const handleImportCloud = async () => {
        setDbBusy(true);
        setDbNotice("기존 웹(클라우드) 저장본을 로컬 보안 DB로 가져오는 중…");
        try {
            const headers = await getAuthHeaders();
            const res = await fetch("/api/desktop/db/import-cloud", { method: "POST", headers });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "클라우드 저장본을 가져오지 못했습니다.");
            setDbNotice(`가져오기 완료: 저장본 ${data.importedSaved}건 · 임시 작업 ${data.importedDrafts}건 · 프로젝트 ${data.importedProjects}건을 내 PC 로컬 보안 DB에 반영했습니다.`);
            await loadDbStats();
        } catch (error) {
            setDbNotice(error instanceof Error ? error.message : "가져오기에 실패했습니다.");
        } finally {
            setDbBusy(false);
        }
    };

    const handleExportBackup = async () => {
        if (backupPassphrase.length < 4) {
            setBackupNotice("백업 비밀번호를 4자 이상 입력해주세요.");
            return;
        }
        setDbBusy(true);
        setBackupNotice("암호화 백업 파일을 생성하는 중…");
        try {
            const headers = await getAuthHeaders();
            const res = await fetch("/api/desktop/db/export-backup", {
                method: "POST",
                headers,
                body: JSON.stringify({ passphrase: backupPassphrase }),
            });
            const data = await res.json();
            if (!res.ok || !data.backup) throw new Error(data?.error || "백업 생성에 실패했습니다.");
            const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `forteacher-local-backup-${new Date().toISOString().slice(0, 10)}.ftbackup`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            setBackupNotice("암호화 백업 파일(.ftbackup)을 내려받았습니다. 비밀번호를 꼭 기억해 두세요.");
        } catch (error) {
            setBackupNotice(error instanceof Error ? error.message : "백업 내보내기에 실패했습니다.");
        } finally {
            setDbBusy(false);
        }
    };

    const handleImportBackupFile = async (file: File | undefined) => {
        if (!file) return;
        if (backupPassphrase.length < 4) {
            setBackupNotice("복원할 백업 파일의 비밀번호(4자 이상)를 먼저 입력해주세요.");
            return;
        }
        setDbBusy(true);
        setBackupNotice("백업 파일을 복호화해 복원하는 중…");
        try {
            const backup = JSON.parse(await file.text());
            const headers = await getAuthHeaders();
            const res = await fetch("/api/desktop/db/import-backup", {
                method: "POST",
                headers,
                body: JSON.stringify({ backup, passphrase: backupPassphrase }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "백업 복원에 실패했습니다.");
            setBackupNotice(`복원 완료: 저장본 ${data.importedSaved}건 · 임시 작업 ${data.importedDrafts}건 · 프로젝트 ${data.importedProjects}건을 로컬 보안 DB에 복원했습니다.`);
            await loadDbStats();
        } catch (error) {
            setBackupNotice(error instanceof Error ? error.message : "백업 파일을 읽을 수 없습니다.");
        } finally {
            setDbBusy(false);
        }
    };

    const handleOpenNeis = async () => {
        setNeisNotice("");
        try {
            const address = URL.canParse(neisUrlInput) ? new URL(neisUrlInput) : null;
            if (!address || address.protocol !== "https:" || address.username || address.password || address.port ||
                !/(^|\.)(?:neis\.go\.kr|eduptl\.kr)$/.test(address.hostname)) {
                throw new Error("교육청 업무포털(eduptl.kr) 또는 나이스(neis.go.kr)의 HTTPS 주소를 입력하세요.");
            }
            const saved = await saveDesktopConfig({ neisUrl: address.href });
            setConfig(saved);
            setNeisUrlInput(saved.neisUrl);
            await openDesktopNeisWindow(saved.neisUrl);
            setNeisNotice("내장 나이스 자동 입력 창을 열었습니다.");
        } catch (error) {
            setNeisNotice(error instanceof Error ? error.message : "나이스 창을 열지 못했습니다.");
        }
    };

    if (!ready) {
        return (
            <main className="flex min-h-screen items-center justify-center pt-20">
                <Loader2 className="size-6 animate-spin text-primary" />
            </main>
        );
    }

    return (
        <main className="app-page min-h-screen bg-slate-50/70 pb-20 pt-28 dark:bg-slate-950">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
                <header className="mb-4 flex flex-wrap items-baseline gap-3">
                    <h1 className="text-2xl font-bold tracking-tight">{tab === "ai" ? "AI 계정" : "설정"}</h1>
                    <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">v{version}</span>
                </header>

                {globalNotice && (
                    <div role="status" className="mb-5 flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
                        <CheckCircle2 className="size-4 shrink-0" />
                        <span>{globalNotice}</span>
                    </div>
                )}

                <Tabs value={tab} onValueChange={next => {
                    const query = new URLSearchParams(params);
                    if (next === "ai") query.delete("tab");
                    else query.set("tab", next);
                    router.replace("/app/desktop-settings" + (query.size ? "?" + query.toString() : ""), { scroll: false });
                }} className="space-y-5">
                    <TabsList className="grid w-full max-w-md grid-cols-3 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                        <TabsTrigger value="ai" className="rounded-xl text-xs font-bold">
                            <Sparkles className="mr-1.5 size-3.5" /> AI 계정
                        </TabsTrigger>
                        <TabsTrigger value="db" className="rounded-xl text-xs font-bold">
                            <ShieldCheck className="mr-1.5 size-3.5" /> 저장·백업
                        </TabsTrigger>
                        <TabsTrigger value="neis" className="rounded-xl text-xs font-bold">
                            <MonitorPlay className="mr-1.5 size-3.5" /> 나이스 접속
                        </TabsTrigger>
                    </TabsList>

                    {/* Tab 1: AI Accounts & Model Picker */}
                    <TabsContent value="ai" className="space-y-4">
                        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex items-center gap-3">
                                <h2 className="text-sm font-bold">포티처AI 크레딧</h2>
                                {config.provider === "web" && <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">사용 중</span>}
                            </div>
                            {config.provider !== "web" && <Button type="button" variant="outline" size="sm" onClick={() => void handleSelectProvider("web")}>크레딧 사용</Button>}
                        </section>
                        <div className="desktop-provider-grid grid items-start gap-3">
                            {LOCAL_PROVIDERS.map(provider => {
                                const meta = DESKTOP_PROVIDER_META[provider];
                                const state = providerStates[provider];
                                const active = config.provider === provider;
                                const label = state.checking ? "확인 중" : state.connected ? "연결됨"
                                    : state.installed ? "연결 필요" : "설치 필요";
                                return <section key={provider} aria-label={meta.shortLabel} className={cn(
                                    "space-y-3 rounded-xl border bg-white p-4 dark:bg-slate-900",
                                    active ? "border-sky-500 dark:border-sky-600" : "border-slate-200 dark:border-slate-800"
                                )}>
                                    <div>
                                        <h2 className="text-base font-bold">{meta.shortLabel}</h2>
                                        <div className="mt-1 flex flex-wrap gap-x-2 text-xs">
                                            <span role="status" className={state.connected ? "text-emerald-700 dark:text-emerald-300" : "text-slate-600 dark:text-slate-400"}>{label}</span>
                                            {active && <span className="font-semibold text-sky-700 dark:text-sky-300">사용 중</span>}
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {state.connected || (provider === "agy" && state.installed) ? (
                                            <DesktopModelPicker provider={provider} config={config} onSave={setConfig} />
                                        ) : <Button type="button" size="sm" onClick={() => void handleLoginProvider(provider)}>
                                            <LogIn aria-hidden="true" /> 연결
                                        </Button>}
                                        {!active && (state.connected || state.installed) && <Button type="button" size="sm" variant="outline"
                                            onClick={() => void handleSelectProvider(provider)}>이 계정 사용</Button>}
                                    </div>
                                    <details className="border-t border-slate-200 pt-2 dark:border-slate-800">
                                        <summary className="cursor-pointer text-xs font-medium text-slate-600 dark:text-slate-300">연결 관리</summary>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {state.connected || provider === "agy" ? <Button type="button" variant="outline" size="sm"
                                                onClick={() => void handleLoginProvider(provider)}>{state.connected ? "다시 연결" : "연결"}</Button> : null}
                                            <Button type="button" variant="outline" size="sm" disabled={state.checking} onClick={() => void handleCheckProvider(provider)}>
                                                {provider === "agy" ? "시험 생성" : "상태 확인"}
                                            </Button>
                                            {meta.installUrl && <Button type="button" variant="ghost" size="sm" onClick={() => void openDesktopExternal(meta.installUrl!)}>
                                                설치 도움말 <ExternalLink aria-hidden="true" />
                                            </Button>}
                                        </div>
                                        {provider === "agy" && <p className="mt-1 text-xs text-slate-500">확인 시 구독 사용량을 사용합니다.</p>}
                                    </details>
                                    {state.message && !state.connected && !state.checking && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{state.message}</p>}
                                </section>;
                            })}
                        </div>
                    </TabsContent>

                    {/* Tab 2: Local Encrypted SQLite DB */}
                    <TabsContent value="db" className="space-y-4">
                        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <div className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-300">
                                        <Database className="size-5" />
                                    </div>
                                    <div>
                                        <h2 className="text-base font-bold text-slate-900 dark:text-white">내 PC 로컬 암호화 DB</h2>
                                        <p className="text-xs text-slate-600 dark:text-slate-300">
                                            학생 기록은 이 PC에 암호화해 저장합니다.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <Button type="button" variant="outline" size="sm" onClick={() => void loadDbStats()} disabled={dbBusy} className="h-9 rounded-xl text-xs font-bold">
                                        <RefreshCw className="mr-1.5 size-3.5" /> 새로고침
                                    </Button>
                                    <Button type="button" variant="outline" size="sm" onClick={() => void handleImportCloud()} disabled={dbBusy} className="h-9 rounded-xl text-xs font-bold">
                                        <CloudDownload className="mr-1.5 size-3.5" /> 기존 웹 저장본 가져오기
                                    </Button>
                                </div>
                            </div>

                            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                                <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950/60">
                                    <dt className="text-[11px] font-bold text-slate-500">보관 현황</dt>
                                    <dd className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                                        {dbStats
                                            ? `저장본 ${dbStats.savedCount}건 · 보관본 ${dbStats.archivedCount}건 · 임시 작업 ${dbStats.draftCount}건 · 교과 프로젝트 ${dbStats.projectCount}건`
                                            : "확인 중…"}
                                    </dd>
                                </div>
                            </dl>

                            {dbNotice && (
                                <p role="status" className="mt-4 text-xs font-semibold text-sky-700 dark:text-sky-300">
                                    {dbNotice}
                                </p>
                            )}
                        </section>

                        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex items-center gap-3">
                                <div className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300">
                                    <HardDrive className="size-5" />
                                </div>
                                <div>
                                    <h2 className="text-base font-bold text-slate-900 dark:text-white">암호화 백업 · 복원 (.ftbackup)</h2>
                                    <p className="text-xs text-slate-600 dark:text-slate-300">
                                        PC 교체나 포맷 전에 비밀번호로 암호화된 백업 파일을 안전하게 내려받아 보관하세요.
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4 max-w-md space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="backup-passphrase" className="text-xs font-bold">백업 비밀번호 (4자 이상)</Label>
                                    <Input
                                        id="backup-passphrase"
                                        type="password"
                                        value={backupPassphrase}
                                        onChange={(e) => setBackupPassphrase(e.target.value)}
                                        placeholder="백업 암호화 및 복원에 사용할 비밀번호"
                                        className="h-10 rounded-xl"
                                    />
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <Button type="button" onClick={() => void handleExportBackup()} disabled={dbBusy} className="h-10 rounded-xl text-xs font-bold">
                                        <Download className="mr-1.5 size-4" /> 암호화 백업 내보내기
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={dbBusy}
                                        onClick={() => {
                                            if (backupFileInputRef.current) {
                                                backupFileInputRef.current.value = "";
                                                backupFileInputRef.current.click();
                                            }
                                        }}
                                        className="h-10 rounded-xl text-xs font-bold"
                                    >
                                        <Upload className="mr-1.5 size-4" /> 백업 파일에서 복원
                                    </Button>
                                    <input
                                        ref={backupFileInputRef}
                                        type="file"
                                        accept=".ftbackup,application/json"
                                        className="hidden"
                                        onChange={(e) => void handleImportBackupFile(e.target.files?.[0])}
                                    />
                                </div>
                                {backupNotice && (
                                    <p role="status" className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                                        {backupNotice}
                                    </p>
                                )}
                            </div>
                        </section>
                    </TabsContent>

                    {/* Tab 3: Built-in NEIS Auto-Paste Window */}
                    <TabsContent value="neis" className="space-y-4">
                        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                            <h2 className="text-base font-bold text-slate-900 dark:text-white">내장 나이스 자동 붙여넣기</h2>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                학교에서 사용하는 업무포털 주소를 입력하세요.
                            </p>

                            <div className="mt-5 max-w-lg space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="neis-url" className="text-xs font-bold">교육청 업무포털 또는 나이스 시작 주소</Label>
                                    <Input
                                        id="neis-url"
                                        type="url"
                                        value={neisUrlInput}
                                        onChange={(e) => setNeisUrlInput(e.target.value)}
                                        placeholder="https://jne.eduptl.kr"
                                        className="h-10 rounded-xl"
                                    />
                                </div>
                                <Button type="button" onClick={() => void handleOpenNeis()} className="h-10 rounded-xl bg-teal-600 px-5 text-xs font-bold text-white hover:bg-teal-700">
                                    <MonitorPlay className="mr-1.5 size-4" /> 저장하고 열기
                                </Button>
                                {neisNotice && (
                                    <p role="status" className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                                        {neisNotice}
                                    </p>
                                )}
                            </div>

                            <p className="mt-4 text-xs text-slate-600 dark:text-slate-300">
                                기록을 저장한 뒤 나이스에서 첫 학생 칸을 선택하세요. 붙여넣은 내용은 나이스에서 직접 저장합니다.
                            </p>
                        </section>
                    </TabsContent>
                </Tabs>
            </div>
        </main>
    );
}
