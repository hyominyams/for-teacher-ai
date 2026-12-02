"use client";

import React from "react";
import Link from "next/link";
import {
    Bell,
    BookOpen,
    Chrome,
    Coins,
    Database,
    ExternalLink,
    FileSpreadsheet,
    Layers,
    LayoutDashboard,
    Rocket,
    ShieldCheck,
    Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const UPDATES = [
    {
        version: "v2.0.0",
        date: "2026.12.01",
        title: "기록 작성실 · 대시보드 · 저장 방식 전면 개편",
        type: "Release",
        icon: LayoutDashboard,
        contents: [
            "좌측 고정 메뉴와 ‘최근 작성 중인 기록 이어서 작성’을 갖춘 새 대시보드 및 기록 보관함 적용",
            "행동특성·교과·창체 상단 바에 ‘저장’과 ‘다른 이름으로 저장’ 통일 및 교과 프로젝트 단위 묶음 저장 지원",
            "기록 보관함에서 편집 가능한 기록 삭제, 읽기 전용 보관본 잠금, CSV 내보내기 제공",
        ],
        internalHref: "/resource/guide",
        actionLabel: "최신 사용 가이드 보기",
    },
    {
        version: "v1.6.0",
        date: "2026.11.27",
        title: "과목별 참고 평어 및 교과 겹침 제거",
        type: "Major",
        icon: BookOpen,
        contents: [
            "교과 평가 기준 영역에 ‘과목별 평어 추가’(공통·상·중·하) 도입 및 학생 성취수준별 표현 자동 조정",
            "교과 ‘겹침 제거’ 추가: 원문·수정 제안·평가 근거 비교 후 개별/전체 승인 및 원문 되돌리기 지원",
            "나이스 확장 프로그램 패널 내 교과 전환 기능 및 마지막 선택 기록 복원 지원",
        ],
    },
    {
        version: "v1.5.0",
        date: "2026.11.16",
        title: "평가계획(HWPX) AI 분석 및 이어쓰기 · 학급 표현 다듬기",
        type: "Major",
        icon: FileSpreadsheet,
        contents: [
            "교과 작성실에서 HWPX 평가계획 파일의 교과·성취기준·상/중/하 평가기준을 자동 추출 및 미리보기 선택 적용",
            "행동특성·창의적 체험활동에 ‘새로 쓰기’/‘이어쓰기’ 생성 방식과 ‘학급 표현 다듬기’(원문 되돌리기) 추가",
            "교과 평가 기준 접기/펼치기와 학생별 표를 한 화면으로 통합하고 하단 고정 실행 바 도입",
        ],
    },
    {
        version: "v1.4.0",
        date: "2026.11.05",
        title: "크레딧 시스템 및 투명한 AI 사용 내역",
        type: "Major",
        icon: Coins,
        contents: [
            "신규 가입 시 30크레딧 기본 지급, 실제 API 토큰 원가(100크레딧 = $1) 기반 차감 및 오류 시 미차감 적용",
            "‘크레딧’ 화면에서 잔액·토큰 사용량·지급/차감 내역 조회 및 완료 후 24시간 결과 다시 보기 제공",
        ],
    },
    {
        version: "v1.3.0",
        date: "2026.06.11",
        title: "크롬 확장프로그램 정식 출시",
        type: "Release",
        icon: Chrome,
        contents: [
            "Chrome 웹 스토어에서 ForTeacher AI NEIS Uploader 제공",
            "웹앱 계정 연결 후 저장된 행특·창체·교과 결과 불러오기",
            "나이스 입력 화면에서 현재 칸부터 학생별 문장 입력 지원",
        ],
        href: "https://chromewebstore.google.com/detail/forteacher-ai-neis-upload/kccpnhgkaombpfajdjgonenibmglpcmp?hl=ko",
        actionLabel: "Chrome 웹 스토어",
    },
    {
        version: "v1.2.0",
        date: "2026.06.10",
        title: "교과별 저장 지원",
        type: "Major",
        icon: Layers,
        contents: [
            "교과 작업을 과목별 저장본으로 분리",
            "저장된 교과 목록 선택, 불러오기, 삭제 지원",
            "확장프로그램에서도 저장된 교과를 선택해 불러오기",
        ],
    },
    {
        version: "v1.1.0",
        date: "2026.05.28",
        title: "계정 기반 작업 저장",
        type: "Major",
        icon: Database,
        contents: [
            "로그인 계정별 행특·창체·교과 작업 데이터 저장",
            "기기나 브라우저가 바뀌어도 저장 기록 조회 가능",
            "기록 보관함에서 최근 작업 기록 확인",
        ],
    },
    {
        version: "v1.0.0",
        date: "2026.02",
        title: "For Teacher AI 정식 서비스 시작",
        type: "Release",
        icon: Rocket,
        contents: [
            "행동특성 및 종합의견, 교과, 창체 문장 생성 제공",
            "학생별 입력 데이터와 생성 결과를 한 화면에서 관리",
            "학교 생활기록부 작성 흐름에 맞춘 작업 환경 제공",
        ],
    },
    {
        version: "v0.9.0 (MVP)",
        date: "2026.01.23",
        title: "핵심 기능 구현 완료",
        type: "Major",
        icon: Sparkles,
        contents: [
            "행동특성 및 종합의견 AI 생성 기능 구현",
            "학기말 종합의견(교과) 평가 데이터 연동",
            "창의적 체험활동(자율/동아리/진로) 통합 관리 시스템 구축",
        ],
    },
    {
        version: "v0.1.0",
        date: "2026.01.21",
        title: "프로젝트 개발 착수",
        type: "Notice",
        icon: ShieldCheck,
        contents: [
            "For Teacher AI 프로젝트 기획 및 설계",
            "교사 업무 경감을 위한 핵심 기능 정의",
            "프로토타입 개발 시작",
        ],
    },
];

const typeStyles: Record<string, string> = {
    Release: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400",
    Major: "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300",
    Notice: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400",
};

export default function UpdatesPage() {
    return (
        <div className="min-h-screen bg-[#f6f8fa] dark:bg-background transition-colors duration-300">
            <main className="pt-28 pb-24">
                <div className="mx-auto max-w-4xl px-5 sm:px-8 space-y-12">
                    {/* Header */}
                    <div className="text-center space-y-4">
                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-bold text-emerald-700 shadow-sm dark:border-emerald-900 dark:bg-card dark:text-emerald-400">
                            <Bell className="size-3.5" />
                            News & Updates
                        </div>
                        <h1 className="text-3xl sm:text-5xl font-black text-slate-900 dark:text-foreground tracking-tight">
                            업데이트 <span className="text-emerald-600 dark:text-emerald-400">소식</span>
                        </h1>
                        <p className="mx-auto max-w-2xl text-base sm:text-lg text-slate-600 dark:text-muted-foreground font-medium [word-break:keep-all]">
                            For Teacher AI의 새로운 기능과 개선 사항을 확인하세요.
                        </p>
                    </div>

                    {/* Timeline List */}
                    <div className="relative space-y-8 before:absolute before:inset-0 before:left-8 md:before:left-12 before:h-full before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800 before:hidden md:before:block">
                        {UPDATES.map((update, idx) => (
                            <div key={update.version} className="relative flex flex-col md:flex-row gap-8 md:gap-12 items-start group">
                                {/* Timeline Dot & Date */}
                                <div className="hidden md:flex flex-col items-end w-48 shrink-0 space-y-2 pt-2 relative z-10">
                                    <div className="text-sm font-bold text-slate-500 dark:text-slate-400 font-mono tracking-tight">
                                        {update.date}
                                    </div>
                                    <Badge variant="outline" className="border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono text-[10px]">
                                        {update.version}
                                    </Badge>

                                    {/* Timeline Dot */}
                                    <div className="absolute right-[-29px] top-3 size-3 rounded-full border-2 border-white dark:border-slate-950 bg-slate-300 dark:bg-slate-700 group-hover:bg-emerald-500 group-hover:scale-125 transition-all shadow-sm" />
                                </div>

                                {/* Content Card */}
                                <div className="flex-1 w-full rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm hover:border-emerald-200 dark:border-border dark:bg-card dark:hover:border-emerald-900/60 transition-all">
                                    <div className="flex items-start justify-between gap-4 mb-4">
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-3 mb-2 md:hidden">
                                                <Badge variant="secondary" className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px]">
                                                    {update.date}
                                                </Badge>
                                                <span className="text-xs font-mono text-slate-300 dark:text-slate-600">|</span>
                                                <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                                                    {update.version}
                                                </span>
                                            </div>
                                            <div className="size-10 rounded-2xl bg-slate-50 dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                                                <update.icon className="size-5" />
                                            </div>
                                            <h2 className="text-xl font-bold text-slate-900 dark:text-foreground flex flex-wrap items-center gap-2.5 break-keep">
                                                {update.title}
                                                {idx === 0 && (
                                                    <Badge className="bg-sky-600 hover:bg-sky-700 text-white text-[10px] border-0">
                                                        NEW
                                                    </Badge>
                                                )}
                                            </h2>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className={`border-0 font-bold px-3 py-1 rounded-lg text-[10px] uppercase tracking-wider shrink-0 ${typeStyles[update.type]}`}
                                        >
                                            {update.type}
                                        </Badge>
                                    </div>

                                    <ul className="space-y-2.5">
                                        {update.contents.map((item, i) => (
                                            <li
                                                key={i}
                                                className="flex items-start gap-3 text-slate-600 dark:text-muted-foreground font-medium text-sm leading-6 [word-break:keep-all]"
                                            >
                                                <div className="mt-2 size-1.5 rounded-full bg-emerald-500 shrink-0" />
                                                {item}
                                            </li>
                                        ))}
                                    </ul>

                                    {"internalHref" in update && update.internalHref && update.actionLabel && (
                                        <Button asChild variant="outline" className="mt-6 rounded-xl h-10 px-4 font-bold gap-2">
                                            <Link href={update.internalHref}>
                                                {update.actionLabel}
                                            </Link>
                                        </Button>
                                    )}

                                    {"href" in update && update.href && update.actionLabel && (
                                        <Button asChild variant="outline" className="mt-6 rounded-xl h-10 px-4 font-bold gap-2">
                                            <a href={update.href} target="_blank" rel="noreferrer">
                                                {update.actionLabel}
                                                <ExternalLink className="size-4" />
                                            </a>
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </main>
        </div>
    );
}
