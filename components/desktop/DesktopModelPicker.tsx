"use client";

import { useId, useRef, useState } from "react";
import { DESKTOP_PROVIDER_META, fetchDesktopProviderModels, saveDesktopConfig, type DesktopConfig, type DesktopModelChoice, type LocalAiProvider } from "@/lib/desktop-client";

const effortLabels: Record<string, string> = { none: "없음", minimal: "최소", low: "낮음", medium: "보통", high: "높음", xhigh: "매우 높음", max: "최대", ultra: "울트라" };
const button = "rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-sky-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800";

export function DesktopModelPicker({ provider, config, onSave, disabled }: {
    provider: LocalAiProvider; config: DesktopConfig; onSave: (next: DesktopConfig) => void; disabled?: boolean;
}) {
    const fieldId = useId();
    const dialog = useRef<HTMLDialogElement>(null);
    const request = useRef(0);
    const [choices, setChoices] = useState<DesktopModelChoice[]>([]);
    const [selected, setSelected] = useState("");
    const [effort, setEffort] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const current = choices.find(choice => choice.id === selected);

    async function load() {
        const seq = ++request.current;
        setBusy(true); setError(""); setChoices([]);
        try {
            const result = await fetchDesktopProviderModels(provider);
            if (seq !== request.current) return;
            if (!result.ok || !result.choices.length) throw Error("모델 목록을 불러오지 못했습니다. 연결을 확인해 주세요.");
            const list = result.choices;
            const saved = config.models[provider];
            const restored = list.find(item => item.id === saved || Object.values(item.variants || {}).includes(saved));
            setChoices(list);
            setSelected(restored?.id || "");
            const prior = config.efforts?.[provider] || (restored?.id !== saved && restored?.variants
                ? Object.keys(restored.variants).find(key => restored.variants?.[key] === saved) : "") || "";
            setEffort(restored?.efforts.includes(prior) ? prior : "");
            if (saved && !restored) setError("이전 모델을 사용할 수 없습니다. 새 모델을 선택하세요.");
        } catch (e) {
            if (seq === request.current) setError(e instanceof Error ? e.message : "목록을 불러오지 못했습니다.");
        } finally { if (seq === request.current) setBusy(false); }
    }
    async function apply() {
        if (!current || busy) return;
        setBusy(true); setError("");
        try {
            const model = current.variants?.[effort] || current.id;
            onSave(await saveDesktopConfig({ modelSelection: { provider, model, effort } }));
            dialog.current?.close();
        } catch (e) { setError(e instanceof Error ? e.message : "선택을 저장하지 못했습니다."); }
        finally { setBusy(false); }
    }
    return <>
        <button type="button" className={button} disabled={disabled} onClick={() => { dialog.current?.showModal(); void load(); }}>모델 선택</button>
        <dialog ref={dialog} aria-label={DESKTOP_PROVIDER_META[provider].shortLabel + " 모델 선택"} onClose={() => { request.current++; }}
            className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/30 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-4 dark:border-slate-700">
                <h2 className="font-bold">{DESKTOP_PROVIDER_META[provider].shortLabel} · 모델 선택</h2>
                <button type="button" className={button} disabled={busy} onClick={() => void load()}>새로고침</button>
            </div>
            <div className="grid max-h-[60vh] gap-4 overflow-y-auto p-4 sm:grid-cols-[1.25fr_1fr]">
                <fieldset disabled={busy}><legend className="mb-2 text-sm font-bold">모델</legend>
                    {choices.map(item => <label key={item.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm has-checked:bg-sky-50 dark:has-checked:bg-slate-800">
                        <input type="radio" name={fieldId + "-model"} checked={selected === item.id} onChange={() => { setSelected(item.id); setEffort(""); setError(""); }} />{item.label}
                    </label>)}
                </fieldset>
                <fieldset disabled={busy || !current}><legend className="mb-2 text-sm font-bold">추론 강도</legend>
                    {current && ["", ...current.efforts].map(level => <label key={level} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                        <input type="radio" name={fieldId + "-effort"} checked={effort === level} onChange={() => setEffort(level)} />{level ? effortLabels[level] || level : "기본"}
                    </label>)}
                </fieldset>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-700">
                <span role="status" className="mr-auto text-xs">{busy ? "확인 중…" : error}</span>
                <button className={button} type="button" onClick={() => dialog.current?.close()}>닫기</button>
                <button className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-45" type="button" disabled={busy || !current} onClick={() => void apply()}>적용</button>
            </div>
        </dialog>
    </>;
}
