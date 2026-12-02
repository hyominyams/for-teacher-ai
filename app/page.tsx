import ScrollExpandMedia from "@/components/blocks/scroll-expansion-hero";
import { DisplayCard, GridContainer } from "@/components/ui/display-elements";
import { FeaturesGrid } from "@/components/blocks/features-grid";
import { LandingCTA } from "@/components/blocks/landing-cta";
import { Download, Monitor, ShieldCheck, SlidersHorizontal, ClipboardCheck } from "lucide-react";
import { DESKTOP_DOWNLOAD_PATH } from "@/lib/desktop-download";

const FEATURES = [
  {
    title: "행동특성 및 종합의견",
    description: "학생분석 키워드로 1분 완성",
    url: "/korean_behavioral_traits_kids_v2_1769013615764.png",
    badge: "Start"
  },
  {
    title: "교과 학기말 종합의견",
    description: "교과별 평가기준 및 성취수준을 고려한 개인 맞춤형 시스템",
    url: "/korean_studying_hand_pencil_v2_1769013648129.png",
    badge: "Start"
  },
  {
    title: "창의적 체험활동",
    description: "학생이 참여한 활동에 맞춰 자동 작성",
    url: "/korean_creative_activities_kids_v2_1769013677774.png",
    badge: "Start"
  },
  {
    title: "문서작성",
    description: "일지 작성, 공문 작성 등 선생님의 업무 보조",
    url: "/korean_teacher_at_computer_v2_1769013704052.png",
    badge: "Waiting"
  }
];

export default function Home() {
  const downloadUrl = DESKTOP_DOWNLOAD_PATH;
  return (
    <main className="min-h-screen bg-background pb-32">
      <ScrollExpandMedia
        mediaType="video"
        mediaSrc="/A_calm_premium_1080p_202601220123.mp4"
        bgImageSrc="/background.jpeg"
        titleLeft="혁신적인"
        titleRight="교육의 시작"
        date="For Teacher AI"
        scrollToExpand="Scroll to Experience"
        textBlend
      >
        <div className="space-y-64 py-20">
          <section id="philosophy" className="max-w-4xl mx-auto space-y-12 px-6 scroll-mt-32">
            <h3 className="text-sm font-black text-primary tracking-[0.4em] uppercase flex items-center gap-3">
              <span className="w-8 h-px bg-primary" /> Philosophy
            </h3>
            <h2 className="text-4xl md:text-7xl font-black leading-[1.05] tracking-tight text-foreground text-balance">
              기록의 가치를 더하고 <br />
              시간의 무게를 덜다
            </h2>
            <p className="text-xl md:text-2xl text-muted-foreground leading-relaxed font-medium">
              선생님은 전문적인 시선으로 아이들의 성장을 담고,
              복잡한 과정은 AI가 대신합니다
            </p>
          </section>

          <section id="vision" className="max-w-4xl mx-auto space-y-12 text-right px-6 scroll-mt-32">
            <h3 className="text-sm font-black text-primary tracking-[0.4em] uppercase flex items-center justify-end gap-3">
              Vision <span className="w-8 h-px bg-primary" />
            </h3>
            <h2 className="text-4xl md:text-7xl font-black leading-[1.05] tracking-tight text-foreground text-balance">
              교육의 본질에 <br />
              집중할 수 있도록
            </h2>
            <p className="text-xl md:text-2xl text-muted-foreground leading-relaxed font-medium">
              수업에 집중할 수 있도록
              불필요한 문서는 AI Assistant가 대신합니다
            </p>
          </section>

          <section id="services" className="container mx-auto space-y-16 px-6 scroll-mt-32">
            <div className="text-center space-y-6">
              <h3 className="text-sm font-black text-primary tracking-[0.4em] uppercase">
                Services
              </h3>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight">
                선생님을 위한 <br className="md:hidden" />
                최적의 솔루션
              </h2>
            </div>
            <GridContainer cols={2}>
              {FEATURES.map((feature, i) => (
                <DisplayCard
                  key={i}
                  title={feature.title}
                  description={feature.description}
                  imageUrl={feature.url}
                  badge={feature.badge}
                />
              ))}
            </GridContainer>
          </section>

          <section id="features" className="container mx-auto space-y-16 px-6 scroll-mt-32">
            <div className="text-center space-y-6">
              <h3 className="text-sm font-black text-primary tracking-[0.4em] uppercase">
                Features
              </h3>
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight">
                AI 기술이 더하는 <br className="md:hidden" />
                섬세한 기록의 힘
              </h2>
            </div>
            <FeaturesGrid />
          </section>
        </div>
      </ScrollExpandMedia>

      <section id="desktop-download" aria-labelledby="desktop-download-title" className="container mx-auto scroll-mt-32 px-6 py-24 md:py-32">
        <div className="grid overflow-hidden rounded-[2.5rem] border border-sky-100 bg-sky-50/60 dark:border-slate-800 dark:bg-slate-900/50 lg:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col items-start bg-slate-950 p-8 text-white sm:p-12 lg:p-14">
            <div className="mb-12 flex items-center gap-3 text-xs font-bold tracking-[0.2em] text-sky-300">
              <Monitor className="size-5" aria-hidden="true" /> FOR TEACHER AI · DESKTOP
            </div>
            <h2 id="desktop-download-title" className="text-4xl font-black leading-[1.15] tracking-tight md:text-5xl">
              선생님의 PC에,<br />
              <span className="text-sky-300">기록의 작업실을.</span>
            </h2>
            <p className="mt-6 max-w-md text-base leading-relaxed text-slate-300 sm:text-lg">
              Windows PC 설치판으로 기록 작성부터 나이스 입력까지.
              내 PC에 기록을 보관하고, 익숙한 AI 계정으로 작업하세요.
            </p>
            <div className="mt-10 w-full border-t border-white/15 pt-8">
              <a href={downloadUrl} download className="inline-flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-sky-300 px-6 py-4 text-base font-bold text-slate-950 transition-colors hover:bg-sky-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300 sm:w-auto">
                <Download className="size-5 shrink-0" aria-hidden="true" /> Windows PC 다운로드
              </a>
              <p className="mt-4 text-sm text-slate-400">Windows 10/11 64비트 · 최신 안정 버전</p>
            </div>
          </div>
          <div className="grid content-center gap-8 p-8 sm:p-12 lg:p-14">
            {[
              { icon: Monitor, title: "독립 실행형 Windows 프로그램", description: "ForTeacherAI.exe로 실행하는 선생님만의 기록 작업실.", color: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
              { icon: ShieldCheck, title: "내 PC 로컬 암호화 DB", description: "SQLite + AES-256-GCM + Windows DPAPI로 내 PC의 저장 데이터를 보호합니다.", color: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" },
              { icon: SlidersHorizontal, title: "내 AI 계정으로, 원하는 모델로", description: "ChatGPT · Antigravity · Claude 본인 계정 로그인 및 모델 선택을 지원합니다.", color: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
              { icon: ClipboardCheck, title: "나이스 자동 붙여넣기 내장", description: "확장 프로그램 기능 그대로, 작성한 기록을 나이스에 자동으로 붙여넣습니다.", color: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" },
            ].map(({ icon: Icon, title, description, color }) => (
              <div key={title} className="flex items-start gap-4">
                <div className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${color}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-foreground">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <LandingCTA downloadUrl={downloadUrl} />
    </main>
  );
}
