import { Suspense } from "react";
import { DesktopSettingsView } from "@/components/desktop/DesktopSettingsView";

export default function DesktopSettingsPage() {
    return <Suspense fallback={<main className="app-page px-6 pt-28">설정을 불러오는 중…</main>}><DesktopSettingsView /></Suspense>;
}
