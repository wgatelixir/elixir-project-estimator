"use client";

import { useEffect, useRef } from "react";
import { t } from "@/lib/i18n";
import type { Locale, LocalizedString } from "@/lib/types";

/**
 * Renders a StandardLineItem/ThirdPartyLineItem's free-text `comment`, straight from the
 * source spreadsheet's own Comment column (e.g. deliverable notes, "Only for
 * uni-dimensional projects" scope tags). A dimension tag gets a small badge
 * since it's a scope rule to act on, not just descriptive text.
 *
 * Pass `onChange` to make it editable (the editor's own line detail panel) -
 * a textarea replaces the read-only paragraph, and renders even while empty
 * so there's somewhere to type a first note. It grows with its own content
 * (no internal scrollbar) instead of staying pinned to one line. A dimension
 * tag stays read-only either way: it's a sheet-sourced scope rule, not free
 * text to edit here.
 */
export function LineItemNote({
  comment,
  locale = "en",
  onChange,
  placeholder,
}: {
  comment?: LocalizedString | null;
  locale?: Locale;
  onChange?: (comment: LocalizedString | null) => void;
  placeholder?: string;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const value = comment?.[locale] ?? "";

  // Re-measure whenever the text changes (including on mount, for a note
  // loaded with existing multi-line content) - a textarea never reports its
  // own content height, so this is the only way to size it without a
  // scrollbar.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // Checked against the English text regardless of display locale, since
  // both language variants of the tag mean the same scope rule.
  const isDimensionTag = comment != null && /^only for /i.test(comment.en);
  if (isDimensionTag) {
    return (
      <span className="mt-1 inline-flex w-fit items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
        {t(comment, locale)}
      </span>
    );
  }

  if (onChange) {
    return (
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          const next: LocalizedString = { ...(comment ?? { en: "", nl: "" }), [locale]: e.target.value };
          onChange(next.en === "" && next.nl === "" ? null : next);
        }}
        placeholder={placeholder}
        rows={1}
        className="mt-0.5 w-full resize-none overflow-hidden rounded border border-transparent px-1.5 py-0.5 text-[11px] leading-snug text-slate-600 placeholder:text-slate-400 hover:border-slate-200 focus:border-brand-indigo focus:outline-none"
      />
    );
  }

  if (!comment) return null;
  return <p className="mt-0.5 text-[11px] leading-snug text-slate-600 print:text-[12px]">{t(comment, locale)}</p>;
}
