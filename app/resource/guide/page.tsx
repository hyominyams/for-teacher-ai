import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
    Archive,
    ArrowRight,
    BookOpen,
    CheckCircle2,
    Coins,
    HelpCircle,
    KeyRound,
    LayoutDashboard,
    Lightbulb,
    MessagesSquare,
    NotebookPen,
    PlugZap,
    Shapes,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type AccentTone = "sky" | "indigo" | "amber" | "emerald";

interface GuideSection {
    id: string;
    navLabel: string;
    eyebrow: string;
    title: string;
    summary: string;
    icon: React.ElementType;
    tone: AccentTone;
    image: string;
    imageAlt: string;
    highlights: string[];
    steps: Array<{
        title: string;
        detail: string;
    }>;
    tip?: string;
}

const toneStyles: Record<
    AccentTone,
    { iconBox: string; badge: string; check: string; tipBox: string; tipIcon: string }
> = {
    sky: {
        iconBox: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-900",
        badge: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
        check: "text-sky-600 dark:text-sky-400",
        tipBox: "border-sky-200/80 bg-sky-50/70 text-sky-950 dark:border-sky-900/80 dark:bg-sky-950/30 dark:text-sky-100",
        tipIcon: "text-sky-600 dark:text-sky-400",
    },
    indigo: {
        iconBox: "bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-900",
        badge: "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300",
        check: "text-indigo-600 dark:text-indigo-400",
        tipBox: "border-indigo-200/80 bg-indigo-50/70 text-indigo-950 dark:border-indigo-900/80 dark:bg-indigo-950/30 dark:text-indigo-100",
        tipIcon: "text-indigo-600 dark:text-indigo-400",
    },
    amber: {
        iconBox: "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900",
        badge: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
        check: "text-amber-600 dark:text-amber-400",
        tipBox: "border-amber-200/80 bg-amber-50/70 text-amber-950 dark:border-amber-900/80 dark:bg-amber-950/30 dark:text-amber-100",
        tipIcon: "text-amber-600 dark:text-amber-400",
    },
    emerald: {
        iconBox: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900",
        badge: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
        check: "text-emerald-600 dark:text-emerald-400",
        tipBox: "border-emerald-200/80 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/80 dark:bg-emerald-950/30 dark:text-emerald-100",
        tipIcon: "text-emerald-600 dark:text-emerald-400",
    },
};

const workflowSteps = [
    { step: "01", title: "로그인 · 대시보드", text: "Google·이메일·체험 계정으로 들어가 최근 작업을 이어가거나 작성실을 고릅니다." },
    { step: "02", title: "학생별 근거 입력", text: "키워드, HWPX 평가계획·성취수준, 참여 활동·임원 기간을 입력하거나 CSV로 불러옵니다." },
    { step: "03", title: "생성 · 표현 다듬기", text: "전체·선택·개별 생성 후 학급 표현 다듬기나 교과 겹침 제거로 문장을 정돈합니다." },
    { step: "04", title: "저장 · 기록 보관함", text: "작업 이름과 함께 저장하고, 완성된 기록은 보관함에서 열람·잠금·CSV 내보내기 합니다." },
    { step: "05", title: "나이스 연계 입력", text: "Chrome 확장 프로그램으로 저장본을 불러와 나이스 입력칸에 순서대로 옮깁니다." },
];

const sections: GuideSection[] = [
    {
        id: "login",
        navLabel: "시작하기",
        eyebrow: "01 · ACCOUNT",
        title: "로그인 및 체험 시작",
        summary: "Google 계정, 이메일 계정, 또는 체험 계정으로 바로 기록 작성실을 열어볼 수 있습니다.",
        icon: KeyRound,
        tone: "sky",
        image: "/manual-assets/00-login.png",
        imageAlt: "For Teacher AI 로그인 화면",
        highlights: ["Google 로그인", "체험 계정 바로 시작", "신규 가입 30C 지급"],
        steps: [
            {
                title: "편한 방식으로 로그인",
                detail: "Google 로그인이나 이메일 로그인으로 본인 계정에 접속합니다. 계정이 없다면 하단 ‘회원가입 하기’로 가입할 수 있습니다.",
            },
            {
                title: "체험 계정으로 미리 둘러보기",
                detail: "‘체험 계정으로 시작하기’를 누르면 별도 가입 없이 대시보드와 세 가지 기록 작성실을 먼저 확인해 볼 수 있습니다.",
            },
            {
                title: "공용 기기 보안 유지",
                detail: "학교 교무실 등 공용 PC에서는 자동 로그인을 끄고, 작업이 끝난 뒤 우측 상단 ‘로그아웃’을 눌러 마무리하세요.",
            },
        ],
    },
    {
        id: "dashboard",
        navLabel: "대시보드",
        eyebrow: "02 · DASHBOARD",
        title: "대시보드와 좌측 메뉴",
        summary: "최근 작성하던 기록을 한 번에 이어서 열고, 좌측 메뉴에서 모든 작성실과 보관함·크레딧·나이스 연계로 이동합니다.",
        icon: LayoutDashboard,
        tone: "sky",
        image: "/manual-assets/01-dashboard.png",
        imageAlt: "For Teacher AI 대시보드 화면",
        highlights: ["최근 기록 이어서 작성", "좌측 고정 메뉴", "상단 크레딧 잔액 표시"],
        steps: [
            {
                title: "최근 작성 중인 기록 이어쓰기",
                detail: "상단 카드에 마지막으로 수정한 영역과 과목이 표시됩니다. ‘이어서 작성’을 누르면 직전 초안 상태로 바로 복귀합니다.",
            },
            {
                title: "세 가지 기록 작성실 선택",
                detail: "행동특성 및 종합의견, 교과 학기말 종합의견, 창의적 체험활동 카드 또는 좌측 사이드바에서 작성할 영역을 선택합니다.",
            },
            {
                title: "보관함 · 크레딧 · 나이스 연계",
                detail: "좌측 메뉴와 하단 카드에서 저장본을 관리하는 ‘기록 보관함’, 잔액을 보는 ‘크레딧’, ‘나이스 연계’ 화면으로 이동할 수 있습니다.",
            },
        ],
    },
    {
        id: "behavior",
        navLabel: "행동특성",
        eyebrow: "03 · BEHAVIOR",
        title: "행동특성 및 종합의견",
        summary: "학생별 관찰 키워드와 직접 추가 키워드를 바탕으로 문장을 생성하고, 이어쓰기와 학급 표현 다듬기로 완성도를 높입니다.",
        icon: NotebookPen,
        tone: "sky",
        image: "/manual-assets/02-behavior.png",
        imageAlt: "행동특성 및 종합의견 작성실 화면",
        highlights: ["새로 쓰기 · 이어쓰기", "학급 표현 다듬기", "CSV 가져오기 · 내보내기", "펼쳐서 편집 · 전체화면"],
        steps: [
            {
                title: "상단 바에서 학급 설정 및 저장",
                detail: "작업 이름(예: 6학년 2반 · 2학기 행동특성), 학생 수(1~40명), 목표 글자 수를 맞추고 CSV 가져오기·내보내기나 ‘저장’, ‘다른 이름으로 저장’을 실행합니다.",
            },
            {
                title: "관찰 키워드 선택 및 직접 추가",
                detail: "학생별로 기본 키워드를 2개 이상 고르거나 ‘+ 키워드 직접 추가’로 구체적인 관찰 내용을 넣으세요. ‘키워드 자동생성’으로 빠른 예시 배정도 가능합니다.",
            },
            {
                title: "새로 쓰기 · 이어쓰기 선택 생성",
                detail: "행별 버튼이나 하단 고정 바의 ‘선택 생성’·‘전체 생성’에서 ‘새로 쓰기’(문장 교체)와 ‘이어쓰기’(기존 문장 뒤에 새 근거만 추가) 중 선택할 수 있습니다.",
            },
            {
                title: "학급 표현 다듬기와 넓게 편집",
                detail: "2명 이상 작성되면 ‘학급 표현 다듬기’로 반복 표현을 비교·선택 적용할 수 있고, 원문 되돌리기도 지원합니다. 긴 문장은 ‘펼쳐서 편집’이나 전체화면 버튼으로 편하게 수정하세요.",
            },
        ],
        tip: "작성 중 입력을 멈추면 초안이 자동으로 임시 저장됩니다. 정식 기록으로 남기려면 상단 ‘저장’을, 현재 기록을 유지한 채 사본을 만들려면 ‘다른 이름으로 저장’을 사용하세요.",
    },
    {
        id: "subject",
        navLabel: "교과 학기말",
        eyebrow: "04 · SUBJECT",
        title: "교과 학기말 종합의견",
        summary: "평가계획(HWPX) 자동 분석부터 과목별 참고 평어, 평가별 일괄 입력, 교과 겹침 제거까지 한 화면에서 처리합니다.",
        icon: BookOpen,
        tone: "indigo",
        image: "/manual-assets/03-subject.png",
        imageAlt: "교과 학기말 종합의견 작성실 화면",
        highlights: ["평가계획 가져오기(HWPX)", "다중 교과 탭 관리", "과목별 참고 평어", "겹침 제거 · 승인"],
        steps: [
            {
                title: "평가계획 HWPX 가져오기 또는 직접 입력",
                detail: "평가 기준 영역의 ‘평가계획 가져오기 · HWPX’로 학교 평가계획 파일을 올리면 교과별 성취기준과 상·중·하 기준을 자동 추출합니다. 미리보기에서 필요한 교과만 골라 적용하거나 ‘+ 평가정보 추가’로 직접 입력하세요.",
            },
            {
                title: "다중 교과 탭과 과목별 참고 평어",
                detail: "상단 교과 탭을 클릭해 과목을 오가고, 드래그로 순서를 바꾸거나 × 버튼으로 개별 삭제할 수 있습니다. ‘과목별 평어 추가’를 펼치면 공통·상·중·하 참고 평어를 넣어 문장 톤을 맞출 수 있습니다.",
            },
            {
                title: "학생별 성취수준 일괄 적용 및 개별 메모",
                detail: "표 머리의 평가 제목을 눌러 선택한 학생들에게 상·중·하를 일괄 적용하고, 학생별 ‘개별 특이사항’ 칸에 수업 중 관찰 메모를 덧붙인 뒤 생성하세요.",
            },
            {
                title: "겹침 제거와 교과 프로젝트 저장",
                detail: "‘겹침 제거’로 학생 간 중복 표현을 원문·제안·평가 근거와 함께 비교해 개별 승인·거절 또는 전체 승인할 수 있습니다. ‘다른 이름으로 저장’에서는 현재 과목만 저장하거나 전체 과목을 한 프로젝트로 묶어 저장합니다.",
            },
        ],
        tip: "‘과목별 평어 추가’에 입력한 공통 평어는 각 학생의 실제 성취수준(상·중·하)과 해당 평가기준에 맞춰 자연스럽게 표현이 조정되어 반영됩니다.",
    },
    {
        id: "creative",
        navLabel: "창의적 체험활동",
        eyebrow: "05 · CREATIVE",
        title: "창의적 체험활동",
        summary: "학생별 참여 행사를 검색·일괄 배정하고, 임원 직책과 임원 기간까지 정확히 반영해 창체 기록을 작성합니다.",
        icon: Shapes,
        tone: "amber",
        image: "/manual-assets/04-creative.png",
        imageAlt: "창의적 체험활동 작성실 화면",
        highlights: ["활동 검색 · 직접 추가", "자동배정 · 선택 일괄추가", "임원 직책 9종 · 기간", "새로 쓰기 · 이어쓰기"],
        steps: [
            {
                title: "학생별 참여 행사 선택 및 직접 추가",
                detail: "각 학생 행의 ‘+ 활동 선택’을 눌러 자율·동아리·진로 등 기본 활동 목록을 검색해 고르거나, 학교 특색 행사를 직접 입력해 추가합니다.",
            },
            {
                title: "활동 자동배정과 선택 학생 일괄추가",
                detail: "학급 공통 행사는 여러 학생을 체크한 뒤 ‘선택 학생 활동 일괄추가’로 한 번에 넣고, 다양한 활동 조합이 필요할 때는 ‘활동 자동배정’을 활용하세요.",
            },
            {
                title: "임원 직책과 임원 기간 입력",
                detail: "학급회장·학급부회장·전교임원 등 임원 활동을 한 학생만 ‘임원 여부’를 고르고 ‘임원 기간’(예: 2026.03.01.~2026.08.31.)을 함께 입력합니다.",
            },
            {
                title: "이어쓰기와 학급 표현 다듬기",
                detail: "학기 중 추가된 행사가 있다면 ‘이어쓰기’로 기존 문장 뒤에 새 활동만 덧붙이고, 작성 완료 후 ‘학급 표현 다듬기’로 비슷한 문장을 정리합니다.",
            },
        ],
    },
    {
        id: "logs",
        navLabel: "기록 보관함",
        eyebrow: "06 · ARCHIVE",
        title: "기록 보관함과 저장 관리",
        summary: "저장한 행동특성·교과 프로젝트·창체 기록을 한곳에서 검색하고, 다시 열어 수정하거나 읽기 전용 보관본으로 안전하게 잠급니다.",
        icon: Archive,
        tone: "sky",
        image: "/manual-assets/05-logs.png",
        imageAlt: "기록 보관함 화면",
        highlights: ["교과 프로젝트 묶음", "편집 · 보기 · 삭제", "읽기 전용 보관본 잠금", "CSV 내보내기"],
        steps: [
            {
                title: "교과 프로젝트 묶음과 검색 · 필터",
                detail: "프로젝트로 저장한 교과들은 폴더 형태로 깔끔하게 묶여 표시됩니다. 작업 이름 검색창과 영역 필터(행동특성·교과·창체)로 원하는 기록을 바로 찾으세요.",
            },
            {
                title: "보기 · 편집하기 · CSV 내보내기",
                detail: "‘보기’로 학생별 완성 문장을 미리 확인하고, ‘편집하기’를 누르면 해당 저장본이 작성실로 열려 수정 후 같은 저장본에 바로 반영됩니다. ‘내보내기’로 언제든 CSV 파일을 받을 수 있습니다.",
            },
            {
                title: "완성 기록 보관 잠금과 삭제",
                detail: "최종 확정된 기록을 ‘보관하기’로 옮기면 ‘읽기 전용 보관본’ 탭으로 이동해 수정·삭제가 잠깁니다. 불필요한 편집 가능 기록은 휴지통 아이콘으로 삭제할 수 있습니다.",
            },
        ],
        tip: "작성실 상단 ⋯ 메뉴의 ‘저장 후 새 작업’을 누르면 현재 기록을 보관함에 안전하게 저장한 뒤 화면을 비워 다음 반이나 다음 학기 작업을 바로 시작할 수 있습니다.",
    },
    {
        id: "extension",
        navLabel: "나이스 연계",
        eyebrow: "07 · NEIS EXTENSION",
        title: "나이스 연계 (Chrome 확장 프로그램)",
        summary: "완성한 기록을 하나씩 복사·붙여넣기하지 않고, Chrome 확장 프로그램으로 나이스 입력칸에 학생 번호순으로 옮깁니다.",
        icon: PlugZap,
        tone: "emerald",
        image: "/manual-assets/06-extension.png",
        imageAlt: "나이스 연계 Chrome 확장 프로그램 안내 화면",
        highlights: ["Chrome 웹 스토어 공식 배포", "웹앱 계정 연결", "패널 내 과목 전환", "CSV · XLSX 파일 불러오기"],
        steps: [
            {
                title: "STEP 01 · Chrome에 설치 및 고정",
                detail: "좌측 ‘나이스 연계’ 메뉴에서 Chrome 웹 스토어로 이동해 ‘ForTeacher AI NEIS Uploader’를 설치하고, 브라우저 상단 도구 모음에 고정하세요.",
            },
            {
                title: "STEP 02 · 웹앱 기록 또는 파일 불러오기",
                detail: "확장 프로그램에서 ‘웹앱 계정 연결’을 누르면 기록 보관함의 행특·교과·창체 저장본을 바로 선택할 수 있습니다. 교과는 나이스 화면 안 패널에서도 같은 프로젝트의 다른 과목으로 전환할 수 있으며, 내 CSV·XLSX 파일도 직접 불러올 수 있습니다.",
            },
            {
                title: "STEP 03 · 나이스 입력칸 선택 후 시작",
                detail: "해당 영역의 나이스 입력 화면에서 첫 학생 입력칸을 클릭한 뒤 패널의 ‘시작’을 누르세요(이어쓰기·덮어쓰기 지원). 입력이 끝나면 내용을 확인하고 나이스에서 직접 저장 버튼을 눌러 완료합니다.",
            },
        ],
        tip: "웹앱 작성실에서 문장을 수정했다면 상단 ‘저장’을 먼저 눌러야 확장 프로그램에서 최신 저장본을 읽어올 수 있습니다.",
    },
    {
        id: "credits",
        navLabel: "크레딧",
        eyebrow: "08 · CREDITS",
        title: "내 크레딧과 AI 사용 내역",
        summary: "실제 사용한 AI 토큰만큼만 투명하게 차감되며, 최근 24시간 내 생성 결과도 추가 비용 없이 다시 확인할 수 있습니다.",
        icon: Coins,
        tone: "sky",
        image: "/manual-assets/07-credits.png",
        imageAlt: "내 크레딧 및 AI 사용 내역 화면",
        highlights: ["최초 30C 기본 지급", "100C = API 원가 $1", "오류 시 미차감", "24시간 결과 다시 보기"],
        steps: [
            {
                title: "실사용량 기반 투명한 차감",
                detail: "최초 가입 시 30크레딧이 지급됩니다. 문장 생성, 평가계획 분석, 표현 다듬기를 실행하면 실제 소비된 토큰 원가(100크레딧 = $1)만 소수 단위까지 정확히 차감됩니다.",
            },
            {
                title: "실패한 요청은 자동 예약 해제",
                detail: "AI 요청 중 필요한 금액을 잠시 예약한 뒤 완료 시 실제 사용량만 정산합니다. 오류가 발생해 결과를 받지 못한 요청은 차감되지 않고 예약이 해제됩니다.",
            },
            {
                title: "최근 AI 사용과 24시간 결과 다시 보기",
                detail: "‘최근 AI 사용’ 목록에서 각 작업의 토큰 사용량과 비용을 펼쳐 볼 수 있으며, 완료 후 24시간 이내에는 ‘결과 다시 보기’로 추가 크레딧 없이 생성 결과를 다시 열람할 수 있습니다.",
            },
        ],
    },
];

export default function GuidebookPage() {
    return (
        <div className="min-h-screen bg-[#f6f8fa] text-slate-900 dark:bg-background dark:text-foreground transition-colors duration-300">
            <main className="pt-28 pb-24">
                <div className="mx-auto max-w-6xl px-5 sm:px-8 space-y-14">
                    {/* Hero Header */}
                    <header className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-7 sm:p-10 shadow-sm dark:border-border dark:bg-card">
                        <div className="grid gap-8 lg:grid-cols-[1fr_300px] lg:items-end">
                            <div className="space-y-4">
                                <Badge
                                    variant="outline"
                                    className="w-fit rounded-full border-sky-200 bg-sky-50 px-3.5 py-1 text-xs font-bold text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300"
                                >
                                    사용자 매뉴얼 · 최신 화면 기준
                                </Badge>
                                <h1 className="break-keep text-3xl sm:text-5xl font-black tracking-tight text-slate-950 dark:text-foreground leading-[1.15]">
                                    For Teacher AI
                                    <span className="block text-sky-700 dark:text-sky-400">사용 가이드</span>
                                </h1>
                                <p className="max-w-2xl text-base sm:text-lg font-medium leading-7 text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                    로그인부터 행동특성·교과·창체 작성, 평가계획(HWPX) 가져오기, 표현 다듬기, 기록 보관함과 나이스 연계까지 현재 화면 그대로 안내합니다.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-slate-200 bg-[#f6f8fa] p-5 dark:border-border dark:bg-slate-900/60">
                                <div className="flex items-center gap-3">
                                    <div className="flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                        <LayoutDashboard className="size-5" />
                                    </div>
                                    <div>
                                        <div className="text-sm font-bold text-slate-900 dark:text-foreground">바로 시작하기</div>
                                        <div className="text-xs font-medium text-slate-500 dark:text-muted-foreground">체험 계정으로 미리 볼 수 있어요</div>
                                    </div>
                                </div>
                                <div className="mt-4 grid gap-2">
                                    <Button asChild className="h-11 w-full rounded-xl bg-[#164259] hover:bg-[#1d5370] text-white font-bold">
                                        <Link href="/login">
                                            작성실 로그인
                                            <ArrowRight className="ml-2 size-4" />
                                        </Link>
                                    </Button>
                                    <Button asChild variant="outline" className="h-10 w-full rounded-xl font-semibold">
                                        <Link href="/resource/faq">자주 묻는 질문 보기</Link>
                                    </Button>
                                </div>
                            </div>
                        </div>

                        {/* Section Jump Navigation */}
                        <nav
                            aria-label="가이드 목차"
                            className="mt-8 flex flex-wrap gap-2 border-t border-slate-100 pt-6 dark:border-border"
                        >
                            {sections.map((section, index) => (
                                <a
                                    key={section.id}
                                    href={`#${section.id}`}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 dark:border-border dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-sky-800 dark:hover:bg-sky-950/50 dark:hover:text-sky-200"
                                >
                                    <span className="font-mono text-[11px] font-bold text-slate-400 dark:text-slate-500">
                                        0{index + 1}
                                    </span>
                                    {section.navLabel}
                                </a>
                            ))}
                        </nav>
                    </header>

                    {/* 5-Step Quick Workflow */}
                    <section aria-labelledby="quick-workflow-heading" className="space-y-4">
                        <div className="flex items-center justify-between gap-4">
                            <h2 id="quick-workflow-heading" className="text-lg font-bold tracking-tight text-slate-900 dark:text-foreground">
                                한눈에 보는 5단계 작업 흐름
                            </h2>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            {workflowSteps.map((item) => (
                                <div
                                    key={item.step}
                                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-card"
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="inline-flex size-6 items-center justify-center rounded-lg bg-sky-50 font-mono text-xs font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                            {item.step}
                                        </span>
                                        <h3 className="text-sm font-bold text-slate-900 dark:text-foreground">{item.title}</h3>
                                    </div>
                                    <p className="mt-3 text-xs sm:text-sm font-medium leading-6 text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                        {item.text}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </section>

                    {/* Detailed Sections */}
                    <section className="space-y-16" aria-label="화면별 상세 가이드">
                        {sections.map((section) => {
                            const Icon = section.icon;
                            const style = toneStyles[section.tone];
                            return (
                                <article
                                    key={section.id}
                                    id={section.id}
                                    className="scroll-mt-28 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm space-y-6 dark:border-border dark:bg-card"
                                >
                                    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                                        <div className="flex items-start gap-4">
                                            <div
                                                className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ring-1 ${style.iconBox}`}
                                            >
                                                <Icon className="size-6" />
                                            </div>
                                            <div className="space-y-1">
                                                <p className="font-mono text-[11px] font-bold tracking-wider text-slate-400 dark:text-slate-500">
                                                    {section.eyebrow}
                                                </p>
                                                <h2 className="break-keep text-2xl sm:text-3xl font-black tracking-tight text-slate-950 dark:text-foreground">
                                                    {section.title}
                                                </h2>
                                                <p className="max-w-2xl text-sm sm:text-base font-medium leading-6 text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                                    {section.summary}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                            {section.highlights.map((tag) => (
                                                <Badge
                                                    key={tag}
                                                    variant="outline"
                                                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${style.badge}`}
                                                >
                                                    {tag}
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Screenshot Frame */}
                                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                                        <Image
                                            src={section.image}
                                            alt={section.imageAlt}
                                            width={1440}
                                            height={900}
                                            className="h-auto w-full block"
                                            sizes="(max-width: 768px) 100vw, 1100px"
                                        />
                                    </div>

                                    {/* Step Cards */}
                                    <div
                                        className={`grid gap-3 ${
                                            section.steps.length === 4 ? "md:grid-cols-2" : "md:grid-cols-3"
                                        }`}
                                    >
                                        {section.steps.map((step) => (
                                            <div
                                                key={step.title}
                                                className="flex gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 sm:p-5 dark:border-border dark:bg-slate-900/50"
                                            >
                                                <CheckCircle2 className={`mt-0.5 size-5 shrink-0 ${style.check}`} />
                                                <div className="space-y-1">
                                                    <h3 className="text-sm font-bold text-slate-900 dark:text-foreground [word-break:keep-all]">
                                                        {step.title}
                                                    </h3>
                                                    <p className="text-xs sm:text-sm font-medium leading-6 text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                                        {step.detail}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Practical Tip */}
                                    {section.tip && (
                                        <div className={`flex items-start gap-3 rounded-2xl border p-4 text-sm leading-6 ${style.tipBox}`}>
                                            <Lightbulb className={`mt-0.5 size-5 shrink-0 ${style.tipIcon}`} />
                                            <p className="font-medium [word-break:keep-all]">
                                                <strong className="mr-1.5 font-bold">활용 팁</strong>
                                                {section.tip}
                                            </p>
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </section>

                    {/* Footer CTA */}
                    <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm dark:border-border dark:bg-card">
                        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                            <div className="space-y-2">
                                <div className="inline-flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-400">
                                    <HelpCircle className="size-4" />
                                    도움이 더 필요하신가요?
                                </div>
                                <h2 className="text-2xl font-black tracking-tight text-slate-950 dark:text-foreground [word-break:keep-all]">
                                    지금 바로 작성실을 열어보세요.
                                </h2>
                                <p className="text-sm font-medium leading-6 text-slate-600 dark:text-muted-foreground [word-break:keep-all]">
                                    자주 묻는 질문에서 빠르게 해답을 찾거나, 1:1 문의로 오류 제보와 개선 의견을 보내실 수 있습니다.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2.5 shrink-0">
                                <Button asChild variant="outline" className="h-11 rounded-xl font-bold">
                                    <Link href="/resource/faq">자주 묻는 질문</Link>
                                </Button>
                                <Button asChild variant="outline" className="h-11 rounded-xl font-bold">
                                    <Link href="/resource/contact">
                                        <MessagesSquare className="mr-2 size-4" />
                                        1:1 문의
                                    </Link>
                                </Button>
                                <Button asChild className="h-11 rounded-xl bg-[#164259] hover:bg-[#1d5370] text-white font-bold">
                                    <Link href="/login">
                                        작성실 열기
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
