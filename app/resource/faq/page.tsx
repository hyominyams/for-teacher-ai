"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, HelpCircle, MessagesSquare } from "lucide-react";
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";

const FAQS = [
    {
        category: "보안 · 개인정보",
        question: "입력한 학생 정보는 안전하게 보관되나요?",
        answer: "네. For Teacher AI는 학생 실명 대신 번호와 관찰 키워드·평가 수준 중심으로 작성하도록 설계되어 있습니다. 저장한 기록은 로그인한 본인 계정에서만 조회·수정·삭제할 수 있으며, 공용 PC에서는 사용 후 로그아웃을 권장합니다.",
    },
    {
        category: "교과 평가계획",
        question: "학교 평가계획(HWPX) 파일을 올려서 평가 기준을 한 번에 불러올 수 있나요?",
        answer: "네. ‘교과 학기말’ 작성실의 평가 기준 영역에서 ‘평가계획 가져오기 · HWPX’ 버튼을 누르면 AI가 파일 안의 교과명, 학년, 평가 영역, 성취기준, 상·중·하 평가기준을 자동으로 추출합니다. 미리보기 화면에서 필요한 교과만 골라 적용할 수 있습니다.",
    },
    {
        category: "생성 · 다듬기",
        question: "AI 생성 결과가 마음에 들지 않거나 기존 문장에 내용을 덧붙이고 싶을 때는 어떻게 하나요?",
        answer: "학생 행의 ‘재생성’ 버튼으로 다시 작성하거나 결과 칸을 클릭해 직접 수정할 수 있습니다(‘펼쳐서 편집’으로 넓게 보기 가능). 행동특성과 창의적 체험활동에서는 ‘새로 쓰기’ 외에 기존 문장 뒤에 새 관찰·활동 근거만 덧붙이는 ‘이어쓰기’도 지원합니다.",
    },
    {
        category: "생성 · 다듬기",
        question: "비슷한 문장이나 반복 표현을 한 번에 정리하는 기능이 있나요?",
        answer: "네. 행동특성과 창의적 체험활동에서는 ‘학급 표현 다듬기’로 학급 전체의 반복 표현을 검토해 필요한 학생만 선택 적용할 수 있습니다. 교과 학기말에서는 ‘겹침 제거’로 중복 표현을 비교한 뒤 개별 승인·거절 또는 전체 승인이 가능하며, 적용 후에도 원문 되돌리기를 지원합니다.",
    },
    {
        category: "저장 · 보관함",
        question: "임시 자동 저장과 ‘저장’, 그리고 ‘읽기 전용 보관본’은 어떻게 다른가요?",
        answer: "작성 중 입력을 멈추면 초안이 자동으로 임시 저장되어 새로고침해도 이어서 작업할 수 있습니다. 상단 ‘저장’ 버튼을 누르면 기록 보관함에 정식 저장본으로 등록·갱신되며, ‘다른 이름으로 저장’으로 사본(교과는 현재 과목 또는 전체 과목 프로젝트)을 만들 수 있습니다. 작성이 끝난 기록을 보관함에서 ‘보관하기’로 옮기면 실수로 수정·삭제되지 않도록 읽기 전용으로 잠깁니다.",
    },
    {
        category: "CSV · 파일",
        question: "CSV 가져오기와 내보내기는 어디서 사용하나요?",
        answer: "각 작성실(행동특성, 교과 학기말, 창의적 체험활동) 상단 바의 ‘CSV’ 메뉴에서 현재 데이터를 CSV로 내보내거나 파일에서 불러올 수 있습니다. 기존 학생 메모·평가 기준을 유지한 채 필요한 항목만 안전하게 병합하며, ‘기록 보관함’에서도 저장본별로 CSV를 내려받을 수 있습니다.",
    },
    {
        category: "나이스 연계",
        question: "작성한 문장을 나이스(NEIS)에 바로 옮길 수 있나요?",
        answer: "네. 로그인 후 좌측 ‘나이스 연계’ 메뉴에서 Chrome 확장 프로그램(ForTeacher AI NEIS Uploader)을 설치하고 웹앱 계정을 연결하세요. 저장된 행특·교과·창체 기록(또는 내 CSV·XLSX 파일)을 불러와 나이스 입력 화면의 첫 학생 칸부터 번호 순서대로 이어쓰기·덮어쓰기할 수 있습니다. 입력 결과 확인 후 나이스에서 직접 저장해 마무리하세요.",
    },
    {
        category: "크레딧 · 요금",
        question: "크레딧은 어떻게 지급되고 차감되나요?",
        answer: "신규 가입 시 30크레딧이 기본 지급됩니다(100크레딧 = API 원가 $1 기준). 문장 생성, 평가계획 분석, 표현 다듬기 등 AI 요청마다 실제 사용한 토큰만큼만 소수 단위까지 정확히 차감되며, 오류가 발생해 결과를 받지 못한 요청은 차감되지 않습니다. ‘크레딧’ 메뉴에서 잔액과 최근 사용 내역(24시간 내 결과 다시 보기 포함)을 확인할 수 있습니다.",
    },
    {
        category: "이용 환경",
        question: "태블릿이나 모바일에서도 사용할 수 있나요?",
        answer: "네, 반응형 화면을 지원해 모바일·태블릿에서도 기록 확인과 간단한 편집이 가능합니다. 다만 학급 전체 문장 검토, 평가계획 파일 업로드, 나이스 확장 프로그램 연계 작업은 PC Chrome 환경을 권장합니다.",
    },
];

export default function FAQPage() {
    return (
        <div className="min-h-screen bg-[#f6f8fa] dark:bg-background transition-colors duration-300">
            <main className="pt-28 pb-24">
                <div className="mx-auto max-w-4xl px-5 sm:px-8 space-y-12">
                    {/* Header */}
                    <header className="text-center space-y-4">
                        <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3.5 py-1.5 text-xs font-bold text-sky-700 shadow-sm dark:border-sky-900 dark:bg-card dark:text-sky-300">
                            <HelpCircle className="size-3.5" />
                            Support Center
                        </div>
                        <h1 className="break-keep text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-foreground">
                            자주 묻는 <span className="text-sky-600 dark:text-sky-400">질문</span>
                        </h1>
                        <p className="mx-auto max-w-2xl text-base sm:text-lg font-medium leading-relaxed text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                            작성실 사용법부터 평가계획 가져오기, 저장·보관, 나이스 연계, 크레딧까지 궁금한 내용을 정리했습니다.
                        </p>
                    </header>

                    {/* Accordion */}
                    <section
                        aria-label="자주 묻는 질문 목록"
                        className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm dark:border-border dark:bg-card"
                    >
                        <Accordion type="single" collapsible className="w-full divide-y divide-slate-100 dark:divide-border">
                            {FAQS.map((faq, idx) => (
                                <AccordionItem key={idx} value={`item-${idx}`} className="border-0 py-1">
                                    <AccordionTrigger className="gap-4 py-5 text-left hover:no-underline group">
                                        <div className="space-y-1.5 pr-2">
                                            <span className="inline-block rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                                                {faq.category}
                                            </span>
                                            <div className="text-base sm:text-lg font-bold text-slate-900 group-hover:text-sky-700 dark:text-foreground dark:group-hover:text-sky-300 transition-colors [word-break:keep-all]">
                                                {faq.question}
                                            </div>
                                        </div>
                                    </AccordionTrigger>
                                    <AccordionContent className="pb-5">
                                        <div className="rounded-2xl bg-slate-50 p-5 text-sm sm:text-base font-medium leading-7 text-slate-600 dark:bg-slate-900/70 dark:text-slate-300 [word-break:keep-all]">
                                            {faq.answer}
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    </section>

                    {/* Contact & Guide CTA */}
                    <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm dark:border-border dark:bg-card">
                        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-4">
                                <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                                    <MessagesSquare className="size-6" />
                                </div>
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-foreground">찾으시는 답변이 없나요?</h2>
                                    <p className="mt-1 text-sm text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                        화면별 상세 가이드를 확인하거나 1:1 문의로 상황을 남겨주시면 답변드립니다.
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2.5 shrink-0">
                                <Button asChild variant="outline" className="h-11 rounded-xl font-bold">
                                    <Link href="/resource/guide">
                                        <BookOpen className="mr-2 size-4" />
                                        사용 가이드
                                    </Link>
                                </Button>
                                <Button asChild className="h-11 rounded-xl bg-[#164259] hover:bg-[#1d5370] text-white font-bold">
                                    <Link href="/resource/contact">
                                        1:1 문의하기
                                        <ArrowRight className="ml-2 size-4" />
                                    </Link>
                                </Button>
                            </div>
                        </div>
                    </section>
                </div>
            </main>
        </div>
    );
}
