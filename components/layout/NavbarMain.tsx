"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { User, LogOut, Menu, X, LayoutDashboard, Loader2, Sparkles, MonitorPlay } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { supabase } from "@/lib/supabase"
import { ModeToggle } from "@/components/mode-toggle"
import { CreditBalance } from "@/components/credits/CreditBalance"
import { NavbarFrame } from "./NavbarFrame"
import { DEMO_AUTO_LOGIN_KEY } from "@/lib/auth-storage"
import {
    DESKTOP_CONFIG_CHANGED_EVENT,
    DESKTOP_PROVIDER_META,
    fetchDesktopConfig,
    isDesktopApp,
    openDesktopNeisWindow,
    type DesktopConfig,
    type LocalAiProvider,
} from "@/lib/desktop-client"

export function NavbarMain() {
    const pathname = usePathname()
    const [isScrolled, setIsScrolled] = React.useState(false)
    const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false)
    const [userName, setUserName] = React.useState<string | null>(null)
    const [isLoggingOut, setIsLoggingOut] = React.useState(false)
    const [desktopMode, setDesktopMode] = React.useState(false)
    const [desktopConfig, setDesktopConfig] = React.useState<DesktopConfig | null>(null)

    React.useEffect(() => {
        if (!isDesktopApp()) return
        setDesktopMode(true)
        const load = () => {
            void fetchDesktopConfig().then(({ config }) => setDesktopConfig(config)).catch(() => {})
        }
        load()
        const onChanged = (event: Event) => {
            const detail = (event as CustomEvent<DesktopConfig>).detail
            if (detail) setDesktopConfig(detail)
            else load()
        }
        window.addEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged)
        return () => window.removeEventListener(DESKTOP_CONFIG_CHANGED_EVENT, onChanged)
    }, [])

    React.useEffect(() => {
        const handleScroll = () => {
            setIsScrolled(window.scrollY > 20)
        }
        window.addEventListener("scroll", handleScroll)
        return () => window.removeEventListener("scroll", handleScroll)
    }, [])

    React.useEffect(() => {
        let mounted = true

        const loadProfile = async (userId: string, fallbackEmail?: string | null) => {
            const { data: profile } = await supabase
                .from('profiles')
                .select('full_name')
                .eq('id', userId)
                .single()

            if (!mounted) return
            setUserName(profile?.full_name || fallbackEmail?.split('@')[0] || "선생님")
        }

        supabase.auth.getSession().then(({ data: { session } }) => {
            if (!mounted) return
            if (session?.user) {
                loadProfile(session.user.id, session.user.email)
            } else {
                setUserName(null)
            }
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            if (!mounted) return
            if (session?.user) {
                loadProfile(session.user.id, session.user.email)
            } else {
                setUserName(null)
            }
        })

        return () => {
            mounted = false
            subscription.unsubscribe()
        }
    }, [])

    const handleLogout = async () => {
        setIsLoggingOut(true)
        try {
            localStorage.removeItem(DEMO_AUTO_LOGIN_KEY)
            await supabase.auth.signOut()
        } finally {
            setIsMobileMenuOpen(false)
            window.location.replace(desktopMode ? "/login" : "/")
        }
    }

    const navItems = desktopMode
        ? [
            { name: "메인", href: "/app", icon: LayoutDashboard },
            { name: "작업로그", href: "/app/logs" },
            { name: "크레딧", href: "/app/credits" },
            { name: "AI 계정 · 보안", href: "/app/desktop-settings" },
        ]
        : [
            { name: "메인", href: "/app", icon: LayoutDashboard },
            { name: "작업로그", href: "/app/logs" },
            { name: "크레딧", href: "/app/credits" },
            { name: "확장 프로그램", href: "/app/extension" },
        ]

    const desktopProviderLabel = desktopConfig
        ? desktopConfig.provider === "web"
            ? DESKTOP_PROVIDER_META.web.shortLabel
            : `${DESKTOP_PROVIDER_META[desktopConfig.provider].shortLabel}${desktopConfig.models[desktopConfig.provider as LocalAiProvider] ? ` · ${desktopConfig.models[desktopConfig.provider as LocalAiProvider]}` : ""}`
        : null

    return (
        <header
            className={cn(
                "fixed top-0 left-0 right-0 z-50 h-20 transition-colors duration-300",
                isScrolled
                    ? "bg-white/70 dark:bg-slate-950/90 backdrop-blur-2xl border-b border-black/5 dark:border-white/5 shadow-sm"
                    : "bg-white/90 dark:bg-slate-950/90 border-b border-black/5 dark:border-white/5 backdrop-blur-xl"
            )}
        >
            <NavbarFrame className="h-full">
                <Link href="/app" className="flex shrink-0 items-center gap-2 group tracking-tighter">
                    <span className="text-xl md:text-2xl font-black text-foreground group-hover:opacity-70 transition-all duration-300">
                        FOR TEACHER <span className="text-primary italic">AI</span>
                    </span>
                    <span className="hidden md:inline-block px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-black uppercase tracking-wider ml-1">
                        {desktopMode ? "Desktop" : "App"}
                    </span>
                </Link>

                <nav className="hidden min-[1440px]:flex shrink-0 items-center gap-5">
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                "text-[13px] font-bold tracking-tight transition-all relative group",
                                pathname === item.href
                                    ? "text-primary"
                                    : "text-muted-foreground/60 hover:text-foreground"
                            )}
                        >
                            {item.name}
                            <span className={cn(
                                "absolute -bottom-1 left-0 w-0 h-0.5 bg-primary transition-all duration-300 group-hover:w-full",
                                pathname === item.href ? "w-full" : ""
                            )} />
                        </Link>
                    ))}
                </nav>

                <div className="hidden min-[1440px]:flex shrink-0 items-center gap-2">
                    {desktopMode && (
                        <>
                            <Link
                                href="/app/desktop-settings"
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                                title="AI 계정 · 모델 변경"
                            >
                                <Sparkles className="size-3.5" />
                                <span className="max-w-36 truncate">{desktopProviderLabel || "AI 계정"}</span>
                            </Link>
                            <button
                                type="button"
                                onClick={() => void openDesktopNeisWindow(desktopConfig?.neisUrl)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300"
                                title="내장 나이스 자동 입력 창 열기"
                            >
                                <MonitorPlay className="size-3.5" />
                                나이스 입력
                            </button>
                        </>
                    )}
                    <CreditBalance />
                    <ModeToggle />
                    <div className="hidden lg:flex items-center gap-2 px-4 py-2 rounded-full bg-black/5 border border-black/5 dark:bg-white/5 dark:border-white/10">
                        <User className="size-4 text-primary" />
                        <span className="max-w-24 xl:max-w-40 truncate text-xs font-bold text-foreground">
                            {userName ? `${userName} 선생님` : "선생님"}
                        </span>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleLogout}
                        disabled={isLoggingOut}
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full transition-all font-bold"
                    >
                        {isLoggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4 mr-2" />}
                        로그아웃
                    </Button>
                </div>

                <button
                    className="min-[1440px]:hidden p-2 text-muted-foreground hover:bg-black/5 rounded-full transition-all"
                    aria-label={isMobileMenuOpen ? "메뉴 닫기" : "메뉴 열기"}
                    aria-expanded={isMobileMenuOpen}
                    aria-controls="app-mobile-menu"
                    onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                >
                    {isMobileMenuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
                </button>
            </NavbarFrame>

            <div
                id="app-mobile-menu"
                inert={!isMobileMenuOpen}
                className={cn(
                    "min-[1440px]:hidden absolute top-full left-4 right-4 bg-white/95 dark:bg-slate-950/95 backdrop-blur-3xl border border-black/5 dark:border-white/10 rounded-[2rem] mt-4 transition-all duration-500 shadow-2xl overflow-hidden",
                    isMobileMenuOpen ? "max-h-[calc(100dvh-7rem)] overflow-y-auto opacity-100 p-6" : "max-h-0 opacity-0 p-0"
                )}
            >
                <div className="flex flex-col gap-6">
                    <div className="flex items-center justify-between gap-4"><span className="text-sm font-bold">{userName ? `${userName} 선생님` : "선생님"}</span><ModeToggle /></div>
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                "text-2xl font-black tracking-tighter",
                                pathname === item.href ? "text-primary" : "text-muted-foreground"
                            )}
                            onClick={() => setIsMobileMenuOpen(false)}
                        >
                            {item.name}
                        </Link>
                    ))}
                    {desktopMode && (
                        <button type="button" onClick={() => { void openDesktopNeisWindow(desktopConfig?.neisUrl); setIsMobileMenuOpen(false) }}
                            className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-bold text-teal-700 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300">
                            <MonitorPlay className="size-4" /> 나이스 입력
                        </button>
                    )}
                    <CreditBalance />
                    <div className="h-px bg-black/5 w-full" />
                    <Button
                        variant="outline"
                        className="w-full h-14 rounded-2xl text-destructive border-destructive/20 hover:bg-destructive/10 font-bold"
                        onClick={handleLogout}
                        disabled={isLoggingOut}
                    >
                        {isLoggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4 mr-2" />}
                        로그아웃
                    </Button>
                </div>
            </div>
        </header>
    )
}
