"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { User, LogOut, Menu, X, LayoutDashboard, Loader2, NotebookPen, BookOpen, Shapes, Archive, Coins, PlugZap } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { supabase } from "@/lib/supabase"
import { ModeToggle } from "@/components/mode-toggle"
import { CreditBalance } from "@/components/credits/CreditBalance"
import { NavbarFrame } from "./NavbarFrame"
import { DEMO_AUTO_LOGIN_KEY } from "@/lib/auth-storage"

export function NavbarMain() {
    const pathname = usePathname()
    const [isScrolled, setIsScrolled] = React.useState(false)
    const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false)
    const [userName, setUserName] = React.useState<string | null>(null)
    const [isLoggingOut, setIsLoggingOut] = React.useState(false)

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
            window.location.replace("/")
        }
    }

    function navigate(event: React.MouseEvent<HTMLAnchorElement>, href: string) {
        setIsMobileMenuOpen(false);
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !href.startsWith("/app/workspace/")) return;
        const switcher = document.getElementById("switch-area-" + href.split("/").pop());
        if (switcher instanceof HTMLButtonElement) {
            event.preventDefault();
            switcher.click();
        }
    }

    const navItems = [
        { name: "대시보드", href: "/app", icon: LayoutDashboard },
        { name: "행동특성", href: "/app/workspace/behavior", icon: NotebookPen },
        { name: "교과 학기말", href: "/app/workspace/subject", icon: BookOpen },
        { name: "창의적 체험활동", href: "/app/workspace/creative", icon: Shapes },
        { name: "기록 보관함", href: "/app/logs", icon: Archive },
        { name: "크레딧", href: "/app/credits", icon: Coins },
        { name: "나이스 연계", href: "/app/extension", icon: PlugZap },
    ]

    return (
        <>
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
                        App
                    </span>
                </Link>

                <div className="hidden lg:flex shrink-0 items-center gap-2 xl:gap-4">
                    <CreditBalance />
                    <ModeToggle />
                    <div className="hidden lg:flex items-center gap-2 px-4 py-2 rounded-full bg-black/5 border border-black/5">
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
                    className="lg:hidden p-2 text-muted-foreground hover:bg-black/5 rounded-full transition-all"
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
                    "lg:hidden absolute top-full left-4 right-4 bg-white/95 dark:bg-slate-950/95 backdrop-blur-3xl border border-black/5 dark:border-white/10 rounded-[2rem] mt-4 transition-all duration-500 shadow-2xl overflow-hidden",
                    isMobileMenuOpen ? "max-h-[80dvh] overflow-y-auto opacity-100 p-6" : "max-h-0 opacity-0 p-0"
                )}
            >
                <div className="flex flex-col gap-3">
                    <div className="md:hidden flex items-center justify-between gap-4"><span className="text-sm font-bold">{userName ? `${userName} 선생님` : "선생님"}</span><ModeToggle /></div>
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                "text-base font-bold tracking-tight",
                                pathname === item.href ? "text-primary" : "text-muted-foreground"
                            )}
                            onClick={event => navigate(event, item.href)}
                        >
                            {item.name}
                        </Link>
                    ))}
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
            <aside className="fixed z-40 inset-y-0 left-0 top-20 hidden w-48 overflow-y-auto border-r bg-background px-3 py-6 lg:block">
                <nav aria-label="주 메뉴" className="grid gap-1">
                    {navItems.map(({ name, href, icon: Icon }, index) => <React.Fragment key={href}>
                        {index === 1 && <p className="mx-3 mt-5 mb-1 text-xs text-muted-foreground">기록 작성실</p>}
                        <Link href={href} onClick={event => navigate(event, href)} aria-current={pathname === href ? "page" : undefined}
                            className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-muted", index === 4 && "mt-5", pathname === href && "bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200")}>
                            <Icon size={17} aria-hidden="true"/>{name}
                        </Link>
                    </React.Fragment>)}
                </nav>
            </aside>
        </>
    )
}
