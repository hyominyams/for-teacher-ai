"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Coins, History, LayoutDashboard, LogOut, PanelLeftClose, PanelLeftOpen, Settings2, Sparkles } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { ModeToggle } from "@/components/mode-toggle";
import { useCreditSummary } from "@/components/credits/CreditBalance";
import { formatCredits } from "@/lib/credits";
import { DEMO_AUTO_LOGIN_KEY } from "@/lib/auth-storage";
import { fetchDesktopConfig, isDesktopApp, openDesktopNeisWindow } from "@/lib/desktop-client";
import { supabase } from "@/lib/supabase";
import styles from "./desktop-frame.module.css";

const subscribeDesktop = () => () => {};
const serverDesktop = () => process.env.NEXT_PUBLIC_FORTEACHER_DESKTOP === "1";
const LeaveContext = createContext<((guard: () => Promise<boolean>) => () => void) | null>(null);

export function useDesktopLeaveGuard(guard: () => Promise<boolean>) {
    const register = useContext(LeaveContext);
    useEffect(() => register?.(guard), [register, guard]);
}

export function DesktopAppFrame({ children }: { children: ReactNode }) {
    const desktop = useSyncExternalStore(subscribeDesktop, isDesktopApp, serverDesktop);
    const pathname = usePathname();
    const appPage = pathname === "/app" || pathname?.startsWith("/app/");
    const [authenticated, setAuthenticated] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const leaveGuard = useRef<(() => Promise<boolean>) | null>(null);
    const registerGuard = useCallback((guard: () => Promise<boolean>) => {
        leaveGuard.current = guard;
        return () => { if (leaveGuard.current === guard) leaveGuard.current = null; };
    }, []);

    useEffect(() => {
        if (!desktop) return;
        setCollapsed(localStorage.getItem("ftai:sidebar-collapsed") === "1");
        let active = true;
        let changed = false;
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, current) => {
            changed = true;
            setAuthenticated(Boolean(current));
        });
        void supabase.auth.getSession().then(({ data }) => {
            if (active && !changed) setAuthenticated(Boolean(data.session));
        }).catch(() => { if (active && !changed) setAuthenticated(false); });
        return () => { active = false; subscription.unsubscribe(); };
    }, [desktop]);

    if (!desktop || !appPage) return <><Navbar />{children}<Footer /></>;
    return <LeaveContext.Provider value={registerGuard}>
        <div className="desktop-app" data-navigation={authenticated ? (collapsed ? "compact" : "full") : undefined}>
            {authenticated && <Suspense fallback={null}>
                <Sidebar leaveGuard={leaveGuard} collapsed={collapsed} toggle={() => {
                    localStorage.setItem("ftai:sidebar-collapsed", collapsed ? "0" : "1");
                    setCollapsed(!collapsed);
                }} />
            </Suspense>}
            <div className="desktop-content">{children}<Footer /></div>
        </div>
    </LeaveContext.Provider>;
}

function Sidebar({ leaveGuard, collapsed, toggle }: {
    leaveGuard: { current: (() => Promise<boolean>) | null }; collapsed: boolean; toggle: () => void;
}) {
    const pathname = usePathname();
    const params = useSearchParams();
    const router = useRouter();
    const { wallet, error: balanceError } = useCreditSummary();
    const [notice, setNotice] = useState("");
    const [opening, setOpening] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const navigating = useRef(false);
    const tab = params.get("tab");
    const settingsPage = pathname === "/app/desktop-settings";

    async function navigate(href: string) {
        if (!leaveGuard.current || navigating.current) return;
        navigating.current = true;
        try {
            if (await leaveGuard.current()) router.push(href);
        } catch {
            setNotice("현재 작업을 저장한 뒤 이동해 주세요.");
        } finally { navigating.current = false; }
    }

    function navLink(href: string, label: string, Icon: typeof History, active: boolean, note?: string) {
        return <Link href={href} data-save-before-navigation className={styles.item} title={label} aria-label={note ? label + " " + note : label} aria-current={active ? "page" : undefined}
            onNavigate={event => { if (leaveGuard.current) { event.preventDefault(); void navigate(href); } }}>
            <Icon size={17} aria-hidden="true" />
            <span className={styles.label}>{label}</span>
            {note && <span aria-hidden="true" className={styles.note}>{note}</span>}
        </Link>;
    }

    async function openNeis() {
        setOpening(true); setNotice("");
        try {
            const { config } = await fetchDesktopConfig();
            await openDesktopNeisWindow(config.neisUrl);
        } catch (error) { setNotice(error instanceof Error ? error.message : "나이스 창을 열지 못했습니다."); }
        finally { setOpening(false); }
    }

    async function signOut() {
        setSigningOut(true);
        try {
            if (leaveGuard.current && !await leaveGuard.current()) return;
            localStorage.removeItem(DEMO_AUTO_LOGIN_KEY);
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
            window.location.replace("/login");
        } catch { setNotice("로그아웃에 실패했습니다. 다시 시도해 주세요."); }
        finally { setSigningOut(false); }
    }

    return <aside className={styles.sidebar} aria-label="설치판 탐색">
        <div className={styles.heading}>
            <Link href="/app" data-save-before-navigation aria-label="포티처AI 메인" title="메인" className={styles.brand}
                onNavigate={event => { if (leaveGuard.current) { event.preventDefault(); void navigate("/app"); } }}>
                <span>FOR TEACHER </span><i>AI</i>
            </Link>
            <button type="button" className={styles.collapse} onClick={toggle} aria-expanded={!collapsed}
                aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"} title={collapsed ? "사이드바 펼치기" : "사이드바 접기"}>
                {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
        </div>
        <nav className={styles.menu} aria-label="작업">
            {navLink("/app", "메인", LayoutDashboard, pathname === "/app" || !!pathname?.startsWith("/app/workspace/"))}
            {navLink("/app/logs", "작업로그", History, !!pathname?.startsWith("/app/logs"))}
            {navLink("/app/credits", "크레딧", Coins, pathname === "/app/credits", wallet ? formatCredits(wallet.available_units) + " C" : balanceError ? "확인 필요" : undefined)}
            <button type="button" className={styles.item} onClick={() => void openNeis()} disabled={opening} title="나이스 입력" aria-label="나이스 입력">
                <ClipboardList size={17} aria-hidden="true" /><span className={styles.label}>{opening ? "여는 중…" : "나이스 입력"}</span>
            </button>
        </nav>
        <div className={styles.lower}>
            {notice && <p className={styles.notice} role="alert">{notice}</p>}
            <nav className={styles.menu} aria-label="환경">
                {navLink("/app/desktop-settings", "AI 계정", Sparkles, settingsPage && tab !== "db" && tab !== "neis")}
                {navLink("/app/desktop-settings?tab=db", "설정", Settings2, settingsPage && (tab === "db" || tab === "neis"))}
            </nav>
            <div className={styles.utilities}>
                <button type="button" className={styles.item} onClick={() => void signOut()} disabled={signingOut} title="로그아웃" aria-label="로그아웃">
                    <LogOut size={17} aria-hidden="true" /><span className={styles.label}>로그아웃</span>
                </button>
                <ModeToggle />
            </div>
        </div>
    </aside>;
}
