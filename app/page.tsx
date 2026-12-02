import { existsSync } from "node:fs";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Download,
  Lock,
  MonitorDown,
  NotebookPen,
  PlugZap,
  Shapes,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { FeaturesGrid } from "@/components/blocks/features-grid";

const desktopHighlights = [
  {
    icon: Lock,
    title: "내 PC 로컬 암호화 DB",
    desc: "학생 명단과 생기부 기록을 외부 서버가 아닌 PC 내부에 암호화해 보관합니다.",
    tone: "text-sky-700 bg-sky-100/80 dark:bg-sky-950/60 dark:text-sky-300",
  },
  {
    icon: Sparkles,
    title: "무료 크레딧 + 개인 AI 계정",
    desc: "무료 크레딧 소진 후 ChatGPT · Antigravity · Claude 계정으로 이어서 생성합니다.",
    tone: "text-indigo-700 bg-indigo-100/80 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  {
    icon: PlugZap,
    title: "앱 내장 나이스 붙여넣기",
    desc: "크롬 확장 프로그램 별도 설치 없이 로컬 DB 기록을 나이스에 바로 입력합니다.",
    tone: "text-amber-700 bg-amber-100/80 dark:bg-amber-950/60 dark:text-amber-300",
  },
];

const DEFAULT_DESKTOP_INSTALLER_URL =
  "https://github.com/hyominyams/for-teacher-ai/releases/download/windows-installer-v0.2.0/ForTeacherAI-Studio-Setup-x64.exe";

export default function Home() {
  const localInstaller = process.env.NODE_ENV === "development" && process.env.DESKTOP_INSTALLER_DEV_FILE;
  const downloadUrl =
    process.env.DESKTOP_INSTALLER_URL ||
    (localInstaller && existsSync(localInstaller) ? "/api/download/windows" : DEFAULT_DESKTOP_INSTALLER_URL);

  return (
    <main className="mx-auto max-w-[1440px] px-5 pb-20 pt-24 sm:px-10 lg:pt-28">
      <section id="philosophy" className="relative isolate overflow-hidden rounded-[32px] bg-[#e9f3f6] text-[#162d38]">
        <Image src="/dashboard/record-studio.webp" alt="" fill priority sizes="100vw" className="object-cover object-right" />
        <div className="relative w-full bg-linear-to-r from-[#edf6f7] via-[#edf6f7]/95 to-transparent px-7 py-16 sm:px-14 sm:py-24 lg:w-3/4 lg:px-20 lg:py-32">
          <h1 className="max-w-2xl text-4xl leading-[1.17] font-bold tracking-[-.065em] sm:text-6xl">
            학생별 관찰을<br />학교생활기록 문장으로
          </h1>
          <p className="mt-6 max-w-md text-base leading-7">
            관찰 키워드, 교과 평가, 참여 활동을 바탕으로<br />선생님의 기록을 작성하고 다듬으세요.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#164259] px-6 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-[#1d536f]"
            >
              작성실 로그인
            </Link>
            <Link
              href="/login#demo"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-6 py-3 font-semibold text-[#162d38] shadow-sm transition-colors hover:bg-white/90"
            >
              체험하기
            </Link>
            <a
              href="#desktop-install"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#164259]/20 bg-white/75 px-5 py-3 font-semibold text-[#164259] backdrop-blur-sm transition-all hover:border-[#164259]/35 hover:bg-white"
            >
              <MonitorDown size={18} aria-hidden="true" />
              <span>PC 설치하러 가기</span>
              <ArrowDownRight size={16} aria-hidden="true" className="opacity-70" />
            </a>
          </div>
        </div>
      </section>

      <section
        id="desktop-install"
        aria-labelledby="download-title"
        className="mt-6 scroll-mt-28 overflow-hidden rounded-[32px] border border-sky-200/80 bg-linear-to-br from-[#f4fafc] via-white to-[#eef6fb] p-7 shadow-xs dark:border-sky-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/30 sm:p-10"
      >
        <div className="grid items-center gap-8 lg:grid-cols-[1.35fr_0.85fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100/90 px-3.5 py-1 text-xs font-bold tracking-tight text-[#164259] dark:bg-sky-950 dark:text-sky-200">
              <ShieldCheck size={14} aria-hidden="true" />
              WINDOWS PC 설치판 · 로컬 보안 DB
            </span>
            <h2 id="download-title" className="mt-4 text-2xl font-bold tracking-[-0.04em] text-foreground sm:text-3xl">
              학생 기록은 내 PC에 안전하게,<br className="hidden sm:inline" /> 나이스 붙여넣기까지 한 번에
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              웹 접속과 동일한 작업실을 그대로 쓰면서 학생 데이터를 내 PC 로컬 보안 DB에 암호화 저장합니다.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {desktopHighlights.map(({ icon: Icon, title, desc, tone }) => (
                <div key={title} className="rounded-2xl border border-border/70 bg-card/90 p-4">
                  <span className={`inline-flex size-9 items-center justify-center rounded-xl ${tone}`}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-foreground">{title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-sky-200/80 bg-card p-6 shadow-sm dark:border-sky-900/60 sm:p-7">
            <div>
              <p className="text-xs font-bold tracking-wide text-sky-700 uppercase dark:text-sky-300">
                Desktop App · Windows x64
              </p>
              <h3 className="mt-2 text-xl font-bold tracking-tight text-foreground">
                포티처AI PC 설치 프로그램
              </h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                구글 로그인과 무료 크레딧을 그대로 이용하고, 크레딧 소진 후에는 개인 AI 구독으로 이어서 생성할 수 있습니다.
              </p>
            </div>

            <div className="mt-6 space-y-3">
              {downloadUrl ? (
                <a
                  href={downloadUrl}
                  download
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#164259] px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-[#164259]/15 transition-all hover:bg-[#1d536f]"
                >
                  <Download size={18} aria-hidden="true" />
                  <span>Windows 설치 파일 다운로드</span>
                </a>
              ) : (
                <div className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/50 px-5 py-3 text-sm font-semibold text-muted-foreground">
                  <MonitorDown size={17} aria-hidden="true" />
                  <span>Windows 설치판 배포 준비 중</span>
                </div>
              )}
              <p className="text-center text-xs text-muted-foreground">
                Windows 10 · 11 (64비트) · 일반 웹 버전도 기존대로 이용 가능
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="services" className="my-16 scroll-mt-24">
        <h2 className="mb-6 text-2xl font-bold tracking-tight">세 가지 기록 작성실</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: NotebookPen, title: "행동특성 및 종합의견", desc: "학생별 관찰 키워드와 개별 메모", tone: "text-sky-700" },
            { icon: BookOpen, title: "교과 학기말 종합의견", desc: "평가 기준과 학생별 성취 수준", tone: "text-indigo-600" },
            { icon: Shapes, title: "창의적 체험활동", desc: "참여 행사와 임원 직책·기간", tone: "text-amber-700" },
          ].map(({ icon: Icon, title, desc, tone }) => (
            <article key={title} className="rounded-3xl border bg-card p-7">
              <Icon className={tone} />
              <h3 className="mt-8 text-xl font-bold">{title}</h3>
              <p className="mt-2 text-muted-foreground">{desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="vision" className="mb-16 grid overflow-hidden rounded-3xl bg-muted md:grid-cols-2">
        <video
          controls
          preload="none"
          poster="/background.jpeg"
          aria-label="포티처AI 소개 영상"
          className="h-full max-h-80 w-full object-cover"
          src="/A_calm_premium_1080p_202601220123.mp4"
        />
        <div className="self-center p-8">
          <h2 className="text-2xl font-bold">작성에서 보관까지</h2>
          <p className="my-4 text-muted-foreground">작성실에서 문장을 검토하고 저장하면 기록 보관함에서 다시 열 수 있습니다.</p>
          <Link href="/resource/guide" className="inline-flex items-center gap-2 font-semibold">
            사용 가이드 <ArrowUpRight size={16} />
          </Link>
        </div>
      </section>

      <section id="features"><FeaturesGrid /></section>
    </main>
  );
}
