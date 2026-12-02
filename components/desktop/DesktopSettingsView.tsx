"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAppSession } from "@/components/auth/use-app-session";
import { supabase } from "@/lib/supabase";
import {
    checkDesktopProviderStatus,
    DESKTOP_PROVIDER_META,
    fetchDesktopConfig,
    fetchDesktopProviderModels,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
    ArrowLeft,
    CheckCircle2,
    CloudDownload,
    Database,
    Download,
    ExternalLink,
    HardDrive,
    KeyRound,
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
    models: string[];
    loadingModels: boolean;
    modelsError: string;
}

interface DbStats {
    email: string;
    encryptionMode: string;
    dbPath: string;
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
        models: [],
        loadingModels: false,
        modelsError: "",
    };
}

export function DesktopSettingsView() {
    const { ready } = useAppSession();
    const [config, setConfig] = useState<DesktopConfig>({
        provider: "web",
        models: { codex: "", agy: "", claude: "" },
        neisUrl: "https://neis.go.kr",
    });
    const [version, setVersion] = useState("0.3.1");
    const [providerStates, setProviderStates] = useState<Record<LocalAiProvider, ProviderRuntimeState>>({
        codex: emptyProviderState(),
        agy: emptyProviderState(),
        claude: emptyProviderState(),
    });
    const [customModels, setCustomModels] = useState<Record<LocalAiProvider, string>>({ codex: "", agy: "", claude: "" });
    const [savingModel, setSavingModel] = useState(false);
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

    const loadModelsFor = useCallback(async (provider: LocalAiProvider) => {
        setProviderStates((prev) => ({
            ...prev,
            [provider]: { ...prev[provider], loadingModels: true, modelsError: "" },
        }));
        try {
            const res = await fetchDesktopProviderModels(provider);
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    loadingModels: false,
                    models: res.models,
                    modelsError: res.ok ? "" : (res.error || ""),
                },
            }));
        } catch (error) {
            setProviderStates((prev) => ({
                ...prev,
                [provider]: {
                    ...prev[provider],
                    loadingModels: false,
                    models: [],
                    modelsError: error instanceof Error ? error.message : "모델 목록 조회 실패",
                },
            }));
        }
    }, []);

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
            if (res.connected) {
                void loadModelsFor(provider);
            }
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
    }, [loadModelsFor]);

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
            for (const p of LOCAL_PROVIDERS) {
                if (installedCli[p] || p === "claude") {
                    void loadModelsFor(p);
                }
            }
        } catch (error) {
            setGlobalNotice(error instanceof Error ? error.message : "설치판 설정을 불러오지 못했습니다.");
        }
    }, [loadModelsFor, handleCheckProvider]);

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
                email: data.email || "",
                encryptionMode: data.encryptionMode || "AES-256-GCM",
                dbPath: data.dbPath || "",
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
            if (provider !== "web") {
                void loadModelsFor(provider);
            }
        } catch (error) {
            setGlobalNotice(error instanceof Error ? error.message : "AI 계정 전환에 실패했습니다.");
        }
    };

    const handleSelectModel = async (provider: LocalAiProvider, value: string) => {
        const nextModel = value === "__default__" ? "" : value.trim();
        setSavingModel(true);
        setGlobalNotice("");
        try {
            const next = await saveDesktopConfig({
                provider: config.provider,
                models: { ...config.models, [provider]: nextModel },
            });
            setConfig(next);
            setCustomModels((prev) => ({ ...prev, [provider]: "" }));
            setGlobalNotice(`${DESKTOP_PROVIDER_META[provider].shortLabel} 모델을 ${nextModel || "계정 기본 모델"}로 저장했습니다.`);
        } catch (error) {
            setGlobalNotice(error instanceof Error ? error.message : "모델 선택 저장에 실패했습니다.");
        } finally {
            setSavingModel(false);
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
                    message: `${DESKTOP_PROVIDER_META[provider].shortLabel} 로그인 창을 열었습니다. 로그인을 마친 뒤 [연결 상태 확인]을 눌러주세요.`,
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
        <main className="min-h-screen bg-slate-50/70 pb-20 pt-28 dark:bg-slate-950">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <Link
                            href="/app"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                            <ArrowLeft className="size-3.5" /> 메인 작업 공간으로
                        </Link>
                        <div className="mt-2 flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                                설치판 AI 계정 · 보안 설정
                            </h1>
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                Windows Desktop v{version}
                            </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                            ChatGPT · Antigravity · Claude 본인 계정으로 로그인해 모델을 고르고 개별 사용량으로 학생 기록을 생성하세요.
                        </p>
                    </div>
                    <Button type="button" onClick={() => void handleOpenNeis()} className="h-10 rounded-xl bg-teal-600 px-4 text-xs font-bold text-white hover:bg-teal-700">
                        <MonitorPlay className="mr-1.5 size-4" /> 나이스 자동 입력 열기
                    </Button>
                </div>

                {globalNotice && (
                    <div role="status" className="mb-5 flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
                        <CheckCircle2 className="size-4 shrink-0" />
                        <span>{globalNotice}</span>
                    </div>
                )}

                <Tabs defaultValue="ai" className="space-y-6">
                    <TabsList className="grid w-full max-w-md grid-cols-3 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                        <TabsTrigger value="ai" className="rounded-xl text-xs font-bold">
                            <Sparkles className="mr-1.5 size-3.5" /> AI 계정 · 모델
                        </TabsTrigger>
                        <TabsTrigger value="db" className="rounded-xl text-xs font-bold">
                            <ShieldCheck className="mr-1.5 size-3.5" /> 로컬 보안 DB
                        </TabsTrigger>
                        <TabsTrigger value="neis" className="rounded-xl text-xs font-bold">
                            <MonitorPlay className="mr-1.5 size-3.5" /> 나이스 입력
                        </TabsTrigger>
                    </TabsList>

                    {/* Tab 1: AI Accounts & Model Picker */}
                    <TabsContent value="ai" className="space-y-4">
                        {/* 포티처AI 무료 크레딧 기본 카드 */}
                        <section
                            className={cn(
                                "rounded-2xl border bg-white p-5 transition-all dark:bg-slate-900",
                                config.provider === "web"
                                    ? "border-sky-400 ring-2 ring-sky-100 dark:border-sky-600 dark:ring-sky-950"
                                    : "border-slate-200 dark:border-slate-800"
                            )}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                            {DESKTOP_PROVIDER_META.web.label}
                                        </h2>
                                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                            {DESKTOP_PROVIDER_META.web.badge}
                                        </span>
                                        {config.provider === "web" && (
                                            <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                                현재 사용 중
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        {DESKTOP_PROVIDER_META.web.description}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant={config.provider === "web" ? "secondary" : "outline"}
                                    disabled={config.provider === "web"}
                                    onClick={() => void handleSelectProvider("web")}
                                    className="h-9 rounded-xl px-4 text-xs font-bold"
                                >
                                    {config.provider === "web" ? "선택됨" : "포티처AI 크레딧 사용"}
                                </Button>
                            </div>
                        </section>

                        {/* Personal AI Subscription Cards: ChatGPT, Antigravity, Claude */}
                        <div className="grid gap-4 md:grid-cols-3">
                            {LOCAL_PROVIDERS.map((provider) => {
                                const meta = DESKTOP_PROVIDER_META[provider];
                                const state = providerStates[provider];
                                const active = config.provider === provider;
                                const selectedModel = config.models[provider] || "";
                                const modelChoices = Array.from(new Set([...state.models, selectedModel].filter(Boolean)));

                                return (
                                    <section
                                        key={provider}
                                        className={cn(
                                            "flex min-w-0 flex-col justify-between rounded-2xl border bg-white p-5 transition-all dark:bg-slate-900",
                                            active
                                                ? "border-sky-400 ring-2 ring-sky-100 dark:border-sky-600 dark:ring-sky-950"
                                                : "border-slate-200 dark:border-slate-800"
                                        )}
                                    >
                                        <div className="space-y-4">
                                            <div>
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                                        {meta.label}
                                                    </h2>
                                                    {active && (
                                                        <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                                            사용 중
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                                        {meta.badge}
                                                    </span>
                                                    <span role="status" className={cn(
                                                        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold",
                                                        state.checking || state.connected === null
                                                            ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                                            : state.connected
                                                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                                    )}>
                                                        {state.checking ? <Loader2 aria-hidden="true" className="size-3 animate-spin" /> : <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
                                                        {state.checking ? "확인 중" : state.connected === true ? "연결됨" : state.connected === false ? (state.installed ? "로그인 필요" : "CLI 설치 필요") : "미확인"}
                                                    </span>
                                                </div>
                                                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                                    {meta.description}
                                                </p>
                                            </div>

                                            {/* Login & Connection Check Buttons */}
                                            <div className="grid grid-cols-1 gap-2">
                                                <Button
                                                    type="button"
                                                    onClick={() => void handleLoginProvider(provider)}
                                                    className="h-10 w-full rounded-xl bg-slate-900 text-xs font-bold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                                                >
                                                    <LogIn className="mr-1.5 size-4" />
                                                    {meta.loginLabel}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    disabled={state.checking}
                                                    onClick={() => void handleCheckProvider(provider)}
                                                    className="h-9 w-full rounded-xl border-slate-200 text-xs font-semibold dark:border-slate-700"
                                                >
                                                    {state.checking ? (
                                                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                                    ) : (
                                                        <KeyRound className="mr-1.5 size-3.5" />
                                                    )}
                                                    {meta.checkLabel}
                                                </Button>
                                            </div>

                                            {/* Model Selector */}
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor={`model-${provider}`} className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                                        사용할 모델 선택
                                                    </Label>
                                                    <button
                                                        type="button"
                                                        disabled={state.loadingModels}
                                                        onClick={() => void loadModelsFor(provider)}
                                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline disabled:opacity-50 dark:text-sky-400"
                                                    >
                                                        {state.loadingModels ? (
                                                            <Loader2 className="size-3 animate-spin" />
                                                        ) : (
                                                            <RefreshCw className="size-3" />
                                                        )}
                                                        목록 불러오기
                                                    </button>
                                                </div>
                                                <Select
                                                    value={selectedModel || "__default__"}
                                                    disabled={savingModel}
                                                    onValueChange={(v) => void handleSelectModel(provider, v)}
                                                >
                                                    <SelectTrigger
                                                        id={`model-${provider}`}
                                                        className="h-10 w-full rounded-xl border-slate-200 text-xs font-semibold dark:border-slate-700"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="__default__">계정 기본 모델</SelectItem>
                                                        {modelChoices.map((id) => (
                                                            <SelectItem key={id} value={id}>
                                                                {id}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <form onSubmit={(event) => {
                                                    event.preventDefault();
                                                    if (!savingModel && customModels[provider].trim()) void handleSelectModel(provider, customModels[provider]);
                                                }} className="space-y-1.5 pt-2">
                                                    <Label htmlFor={`custom-model-${provider}`} className="text-xs font-bold text-slate-700 dark:text-slate-200">모델 ID 직접 입력 (선택)</Label>
                                                    <div className="flex min-w-0 gap-2">
                                                        <Input id={`custom-model-${provider}`} value={customModels[provider]}
                                                            onChange={(event) => setCustomModels((prev) => ({ ...prev, [provider]: event.target.value }))}
                                                            placeholder="모델 ID 또는 별칭" autoComplete="off" autoCapitalize="none" spellCheck={false}
                                                            aria-describedby={`model-hint-${provider}`} disabled={savingModel}
                                                            className="h-10 min-w-0 rounded-xl text-xs" />
                                                        <Button type="submit" variant="outline" disabled={savingModel || !customModels[provider].trim()} className="h-10 shrink-0 rounded-xl text-xs">적용</Button>
                                                    </div>
                                                    <p id={`model-hint-${provider}`} className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">목록이 없어도 직접 입력할 수 있습니다. 계정에서 사용 가능한 모델 ID를 입력하세요.</p>
                                                </form>
                                                {provider === "agy" && <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">연결 확인은 시험 생성을 실행하며 본인 구독 사용량을 사용합니다.</p>}
                                                {state.modelsError && (
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        {state.modelsError}
                                                    </p>
                                                )}
                                            </div>

                                            {state.message && (
                                                <p role="status" className="rounded-xl bg-slate-50 px-3 py-2 text-[11.5px] font-medium leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                                                    {state.message}
                                                </p>
                                            )}
                                        </div>

                                        <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                                            <Button
                                                type="button"
                                                variant={active ? "secondary" : "default"}
                                                disabled={active}
                                                onClick={() => void handleSelectProvider(provider)}
                                                className="h-10 w-full rounded-xl text-xs font-bold"
                                            >
                                                {active ? "이 계정으로 생성 중" : `${meta.shortLabel} 계정으로 생성하기`}
                                            </Button>
                                            {meta.installUrl && (
                                                <button
                                                    type="button"
                                                    onClick={() => void openDesktopExternal(meta.installUrl!)}
                                                    className="inline-flex w-full items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-sky-600 dark:text-slate-400"
                                                >
                                                    공식 CLI 설치 안내 <ExternalLink className="size-3" />
                                                </button>
                                            )}
                                        </div>
                                    </section>
                                );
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
                                            모든 학생 기록과 저장본은 외부 서버가 아니라 이 PC 내부에 AES-256-GCM + Windows DPAPI로 암호화해 보관합니다.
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
                                <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                                    <dt className="text-[11px] font-bold text-slate-500">로그인 계정</dt>
                                    <dd className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{dbStats?.email || "확인 중…"}</dd>
                                </div>
                                <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                                    <dt className="text-[11px] font-bold text-slate-500">암호화 방식</dt>
                                    <dd className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">{dbStats?.encryptionMode || "확인 중…"}</dd>
                                </div>
                                <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950/60">
                                    <dt className="text-[11px] font-bold text-slate-500">저장 경로</dt>
                                    <dd className="mt-1 break-all font-mono text-xs text-slate-700 dark:text-slate-300">{dbStats?.dbPath || "확인 중…"}</dd>
                                </div>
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
                                크롬 확장 프로그램 설치나 계정 재연결 없이, 설치판 앱 안의 전용 나이스 창에서 내 PC 로컬 보안 DB 저장본을 바로 붙여넣습니다.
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
                                    <MonitorPlay className="mr-1.5 size-4" /> 내장 나이스 창 열기
                                </Button>
                                {neisNotice && (
                                    <p role="status" className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                                        {neisNotice}
                                    </p>
                                )}
                            </div>

                            <ol className="mt-6 grid gap-3 sm:grid-cols-3">
                                <li className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                                    <p className="text-xs font-black text-sky-600">STEP 1</p>
                                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">작업실에서 저장</p>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        행특·교과·창체 기록을 작성하고 [저장]을 누르면 내 PC 로컬 보안 DB에 암호화 보관됩니다.
                                    </p>
                                </li>
                                <li className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                                    <p className="text-xs font-black text-indigo-600">STEP 2</p>
                                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">내장 나이스 창 열기</p>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        [나이스 입력]을 열고 업무포털에 직접 로그인하세요. 나이스를 선택하면 같은 창에서 업무 화면으로 이동합니다.
                                    </p>
                                </li>
                                <li className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                                    <p className="text-xs font-black text-teal-600">STEP 3</p>
                                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">패널에서 자동 입력</p>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        우측 [붙여넣기]에서 저장본이나 파일을 고르세요. 첫 학생 칸을 선택하고 입력한 뒤 나이스에서 직접 저장하세요.
                                    </p>
                                </li>
                            </ol>
                        </section>
                    </TabsContent>
                </Tabs>
            </div>
        </main>
    );
}
