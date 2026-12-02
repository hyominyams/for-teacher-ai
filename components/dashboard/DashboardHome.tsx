"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Archive, ArrowRight, ArrowUpRight, BookOpen, Clock3, NotebookPen, PlugZap, Shapes } from "lucide-react";
import { useAppSession } from "@/components/auth/use-app-session";
import { supabase } from "@/lib/supabase";

const areas = [
    { id: "behavior", title: "행동특성 및 종합의견", detail: "관찰 키워드와 개별 메모", icon: NotebookPen, color: "text-sky-700" },
    { id: "subject", title: "교과 학기말 종합의견", detail: "평가 기준과 학생별 성취 수준", icon: BookOpen, color: "text-indigo-700" },
    { id: "creative", title: "창의적 체험활동", detail: "참여 행사와 임원 활동", icon: Shapes, color: "text-amber-700" },
];
type Draft = {category:string; scope_key:string; scope_label:string; updated_at:string; save_target:{title?:string}|null};

export default function DashboardHome() {
    const { ready, userId } = useAppSession();
    const [recent, setRecent] = useState<{owner:string; draft:Draft|null; failed:boolean}>();
    useEffect(() => {
        if (!userId) return;
        let active = true;
        void supabase.from("work_logs").select("category,scope_key,scope_label,updated_at,save_target")
            .eq("user_id",userId).in("category",areas.map(area=>area.id)).order("updated_at",{ascending:false}).limit(1)
            .then(({data,error}) => { if (active) setRecent({owner:userId,draft:data?.[0] ?? null,failed:!!error}); });
        return () => { active = false; };
    }, [userId]);
    if (!ready) return <main className="p-10 pt-32" role="status">작업 공간을 여는 중입니다.</main>;
    const state = recent?.owner === userId ? recent : undefined;
    const draft = state?.draft;
    const area = areas.find(item => item.id === draft?.category);
    const href = draft && area ? '/app/workspace/'+area.id+(area.id==='subject' ? '?subjectScope='+encodeURIComponent(draft.scope_key) : '') : '#areas';
    return <main className="min-h-screen bg-[#f6f8fa] px-4 pt-28 pb-14 dark:bg-background sm:px-8">
        <div className="mx-auto max-w-6xl">
            <header className="mb-6 flex items-center justify-between gap-3"><h1 className="text-3xl font-bold tracking-tight">대시보드</h1><Link className="text-sm text-muted-foreground underline underline-offset-4" href="/resource/guide">사용 가이드</Link></header>
            <section className="relative isolate overflow-hidden rounded-3xl bg-[#e7f1f3] p-7 text-slate-900 sm:p-10">
                <Image src="/dashboard/record-studio.webp" alt="" fill sizes="80vw" className="-z-10 object-cover object-right"/>
                <div className="absolute inset-0 -z-10 bg-linear-to-r from-[#ecf5f6] via-[#ecf5f6]/95 to-transparent"/>
                <p className="flex items-center gap-2 text-sm font-semibold"><Clock3 size={16}/>{draft ? "최근 작성 중인 기록" : "기록 작성실"}</p>
                <h2 className="my-4 max-w-lg break-words text-3xl font-bold tracking-tight">{draft ? draft.save_target?.title || draft.scope_label || area?.title : "오늘의 기록을 시작하세요"}</h2>
                <p className="text-sm">{draft ? area?.title+" · "+new Date(draft.updated_at).toLocaleDateString("ko-KR")+" 수정" : state?.failed ? "최근 초안을 불러오지 못했습니다. 작성할 영역을 직접 선택하세요." : "관찰, 평가, 활동 중 작성할 영역을 선택하세요."}</p>
                <Link href={href} className="mt-6 inline-flex items-center gap-3 rounded-xl bg-[#214b5c] px-5 py-3 text-sm font-bold text-white">{draft ? "이어서 작성" : "작성실 선택"}<ArrowRight size={16}/></Link>
            </section>
            <h2 id="areas" className="mt-8 mb-3 scroll-mt-24 text-lg font-bold">영역별 작성실</h2>
            <div className="grid gap-3 md:grid-cols-3">{areas.map(({id,title,detail,icon:Icon,color})=>
                <Link key={id} href={'/app/workspace/'+id} className="group relative isolate overflow-hidden rounded-2xl border bg-card p-5 transition-shadow hover:shadow-md">
                    <Icon className={color} size={22}/><Image src={'/dashboard/'+id+'.webp'} alt="" width={130} height={92} className="absolute top-0 right-0 -z-10 h-24 w-32 object-cover opacity-65 [mask-image:radial-gradient(ellipse,#000_25%,transparent_74%)]"/>
                    <h3 className="mt-12 flex items-center justify-between gap-1 font-bold">{title}<ArrowUpRight size={16}/></h3><p className="mt-1 text-sm text-muted-foreground">{detail}</p>
                </Link>)}</div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">{[{href:"/app/logs",title:"기록 보관함",desc:"저장한 기록 열람·편집·내보내기",icon:Archive},{href:"/app/extension",title:"나이스 연계",desc:"완성한 기록을 나이스 입력칸으로",icon:PlugZap}].map(({href,title,desc,icon:Icon})=><Link key={href} href={href} className="flex items-center gap-4 rounded-2xl border bg-card p-5"><Icon className="text-muted-foreground"/><div><strong>{title}</strong><p className="text-sm text-muted-foreground">{desc}</p></div></Link>)}</div>
            <nav className="mt-6 flex gap-5 text-sm text-muted-foreground"><Link href="/app/workspace/docs">문서 작성 · 준비 중</Link><Link href="/resource/faq">자주 묻는 질문</Link></nav>
        </div>
    </main>;
}
