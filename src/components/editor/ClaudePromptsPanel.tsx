"use client";

import { useMemo, useState } from "react";
import type { EstimationState, Locale, TeamState } from "@/lib/types";
import type { ExportMeta } from "@/lib/export/model";
import { t, UI_STRINGS } from "@/lib/i18n";
import { buildClaudeContext } from "@/lib/claudeExport";
import { CLAUDE_PROMPTS, promptText, renderClaudePrompts, type ClaudePromptId, type ClaudePromptsState } from "@/lib/claudePrompts";
import { exportFileBaseName } from "@/lib/export/model";
import { GroupCard } from "./GroupCard";
import { Check, ChevronDown, ChevronUp, Copy, FileText, iconProps } from "@/components/ui/icons";

/**
 * The "Claude prompts" tab: tick which prompts (SOW, proposal as Google Doc,
 * proposal as Elixir Slides) to hand to Claude, optionally edit their text,
 * then copy/download them bundled with this estimation's data. The ticks and
 * edits live on the estimation (EstimationState.claudePrompts) so they're
 * still there when it's reopened.
 */
export function ClaudePromptsPanel({
  data,
  meta,
  team,
  onChange,
  locale,
}: {
  data: EstimationState;
  meta: ExportMeta;
  team: TeamState;
  onChange: (next: ClaudePromptsState) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.claudePanel;
  const state = useMemo<ClaudePromptsState>(() => data.claudePrompts ?? { selected: {} }, [data.claudePrompts]);
  const [openEditors, setOpenEditors] = useState<Set<ClaudePromptId>>(new Set());
  const [showPreview, setShowPreview] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const context = useMemo(() => buildClaudeContext(meta, data, team), [meta, data, team]);
  const rendered = useMemo(
    () => renderClaudePrompts(state, context, { clientName: meta.clientName, projectName: meta.projectName, locale: data.locale }),
    [state, context, meta.clientName, meta.projectName, data.locale]
  );
  const selectedCount = CLAUDE_PROMPTS.filter((p) => state.selected[p.id]).length;

  function toggleSelected(id: ClaudePromptId, value: boolean) {
    onChange({ ...state, selected: { ...state.selected, [id]: value } });
  }
  function setOverride(id: ClaudePromptId, text: string | null) {
    const overrides = { ...(state.overrides ?? {}) };
    if (text === null) delete overrides[id];
    else overrides[id] = text;
    onChange({ ...state, overrides });
  }
  function toggleEditor(id: ClaudePromptId) {
    setOpenEditors((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(rendered);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    setTimeout(() => setCopyState("idle"), 2500);
  }

  function download() {
    const blob = new Blob([rendered], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${exportFileBaseName(meta)}-claude-prompts.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-semibold text-brand-ink">{t(s.heading, locale)}</h2>
        <p className="mt-1 text-sm text-slate-600">{t(s.intro, locale)}</p>
      </div>

      <div className="space-y-3">
        {CLAUDE_PROMPTS.map((def) => {
          const checked = Boolean(state.selected[def.id]);
          const edited = state.overrides?.[def.id] !== undefined && state.overrides[def.id]!.trim() !== "";
          const open = openEditors.has(def.id);
          return (
            <div
              key={def.id}
              className={`rounded-lg border bg-white shadow-sm transition-colors ${checked ? "border-brand-indigo/40 ring-1 ring-brand-indigo/15" : "border-slate-200"}`}
            >
              <div className="flex items-start gap-3 p-4">
                <input
                  id={`claude-prompt-${def.id}`}
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => toggleSelected(def.id, e.target.checked)}
                  className="mt-1 h-4 w-4 flex-shrink-0 accent-brand-indigo"
                  aria-label={`${t(s.useThisPrompt, locale)}: ${t(def.title, locale)}`}
                />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`claude-prompt-${def.id}`} className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-semibold text-brand-ink">
                    {t(def.title, locale)}
                    {edited && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">{t(s.edited, locale)}</span>}
                  </label>
                  <p className="mt-0.5 text-sm text-slate-500">{t(def.description, locale)}</p>
                  <button
                    type="button"
                    onClick={() => toggleEditor(def.id)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-indigo hover:underline"
                  >
                    {open ? <ChevronUp {...iconProps} size={14} /> : <ChevronDown {...iconProps} size={14} />}
                    {open ? t(s.hidePrompt, locale) : t(s.editPrompt, locale)}
                  </button>
                </div>
              </div>
              {open && (
                <div className="border-t border-slate-100 bg-slate-50/50 p-4">
                  <textarea
                    value={promptText(state, def)}
                    onChange={(e) => setOverride(def.id, e.target.value)}
                    rows={16}
                    spellCheck={false}
                    className="w-full rounded border border-slate-300 bg-white p-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-brand-indigo focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{t(s.placeholdersHint, locale)}</span>
                    {edited && (
                      <button type="button" onClick={() => setOverride(def.id, null)} className="font-medium text-brand-crimson hover:underline">
                        {t(s.reset, locale)}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <GroupCard title={t(s.handoffTitle, locale)} tone="crimson">
        <div className="space-y-3 p-4 text-sm">
          <p className="text-slate-700">{selectedCount > 0 ? t(s.selectedCount, locale).replace("{count}", String(selectedCount)) : t(s.nothingSelected, locale)}</p>
          <p className="text-xs text-slate-500">
            {t(s.languageNote, locale).replace("{lang}", data.locale === "nl" ? "Nederlands" : "English")} {t(s.unsavedNote, locale)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={copy} disabled={selectedCount === 0} className="btn btn-primary btn-sm disabled:cursor-not-allowed disabled:opacity-50">
              {copyState === "copied" ? <Check {...iconProps} size={14} /> : <Copy {...iconProps} size={14} />}
              {copyState === "copied" ? t(s.copied, locale) : copyState === "failed" ? t(s.copyFailed, locale) : t(s.copy, locale)}
            </button>
            <button type="button" onClick={download} disabled={selectedCount === 0} className="btn btn-secondary btn-sm disabled:cursor-not-allowed disabled:opacity-50">
              <FileText {...iconProps} size={14} />
              {t(s.download, locale)}
            </button>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              disabled={selectedCount === 0}
              className="text-xs font-medium text-brand-indigo hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showPreview ? t(s.hidePreview, locale) : t(s.preview, locale)}
            </button>
          </div>
          <p className="text-xs text-slate-500">{t(s.howTo, locale)}</p>
          {showPreview && selectedCount > 0 && (
            <textarea readOnly value={rendered} rows={24} className="w-full rounded border border-slate-300 bg-slate-50 p-2 font-mono text-xs leading-relaxed text-slate-800" />
          )}
        </div>
      </GroupCard>
    </div>
  );
}
