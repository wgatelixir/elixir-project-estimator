"use client";

import { ChevronDown, X, Plus, iconProps } from "@/components/ui/icons";
import { useState } from "react";
import type { ElixirSyncIntegrationState, ElixirSyncLineItem, ElixirSyncStream, Locale } from "@/lib/types";
import { elixirSyncStreamHours } from "@/lib/calculations";
import { formatCurrency, formatHours, formatPercent } from "@/lib/format";
import { DEFAULT_HOURLY_RATES } from "@/lib/templates";
import { t, UI_STRINGS } from "@/lib/i18n";
import { RateHint } from "./RateHint";

function slugId() {
  return `es-${Math.random().toString(36).slice(2, 9)}`;
}

function StreamRow({
  stream,
  onChange,
  locale,
}: {
  stream: ElixirSyncStream;
  onChange: (next: ElixirSyncStream) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.elixirSyncPanel;
  const [open, setOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");

  function updateItem(id: string, patch: Partial<ElixirSyncLineItem>) {
    onChange({ ...stream, items: stream.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) });
  }

  function removeItem(id: string) {
    onChange({ ...stream, items: stream.items.filter((it) => it.id !== id) });
  }

  function addItem() {
    if (!newLabel.trim()) return;
    const item: ElixirSyncLineItem = {
      id: slugId(),
      label: newLabel.trim(),
      optimistic: 0,
      pessimistic: 0,
      realistic: 0,
    };
    onChange({ ...stream, items: [...stream.items, item] });
    setNewLabel("");
  }

  const hours = elixirSyncStreamHours(stream);

  return (
    <div className="border-b border-slate-100 last:border-b-0">
      <div className="flex items-center gap-3 px-4 py-3">
        <input
          type="checkbox"
          checked={stream.included}
          onChange={(e) => onChange({ ...stream, included: e.target.checked })}
          className="h-4 w-4 rounded border-slate-300 accent-brand-indigo"
        />
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex flex-1 items-center justify-between text-left text-sm"
        >
          <span className={stream.included ? "font-medium text-brand-ink" : "text-slate-500"}>
            {stream.label}
          </span>
          <span className="ml-3 flex items-center gap-2 text-slate-400">
            <span className="tabular-nums">{formatHours(hours, locale)}</span>
            <ChevronDown {...iconProps} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </span>
        </button>
      </div>

      {open && (
        <div className="bg-slate-50 px-4 py-3">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400">
              <tr>
                <th className="py-1 pr-2 font-medium">{t(s.columnTask, locale)}</th>
                <th className="py-1 px-2 text-right font-medium">{t(s.columnOptimistic, locale)}</th>
                <th className="py-1 px-2 text-right font-medium">{t(s.columnPessimistic, locale)}</th>
                <th className="py-1 px-2 text-right font-medium">{t(s.columnRealistic, locale)}</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {stream.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1 pr-2">
                    <input
                      value={item.label}
                      onChange={(e) => updateItem(item.id, { label: e.target.value })}
                      className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-slate-200 focus:border-brand-indigo focus:outline-none"
                    />
                  </td>
                  {(["optimistic", "pessimistic", "realistic"] as const).map((field) => (
                    <td key={field} className="px-2 py-1 text-right">
                      <input
                        type="number"
                        step="0.25"
                        value={item[field]}
                        onChange={(e) => updateItem(item.id, { [field]: Number(e.target.value) })}
                        className="w-16 rounded border border-slate-200 px-1 py-0.5 text-right tabular-nums"
                      />
                    </td>
                  ))}
                  <td className="text-right">
                    <button
                      onClick={() => removeItem(item.id)}
                      className="rounded p-0.5 text-slate-300 hover:bg-brand-crimson/5 hover:text-brand-crimson"
                    >
                      <X {...iconProps} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex gap-2">
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={t(s.newTaskPlaceholder, locale)}
              className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
            />
            <button
              onClick={addItem}
              className="btn btn-sm btn-primary"
            >
              <Plus {...iconProps} />
          {t(s.add, locale)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ElixirSyncPanel({
  state,
  onChange,
  hourlyRate,
  pmPercent,
  pmRate,
  locale = "en",
}: {
  state: ElixirSyncIntegrationState;
  onChange: (next: ElixirSyncIntegrationState) => void;
  hourlyRate: number;
  pmPercent: number;
  pmRate: number;
  locale?: Locale;
}) {
  const s = UI_STRINGS.elixirSyncPanel;
  const includedHours = state.streams.reduce(
    (sum, stream) => (stream.included ? sum + elixirSyncStreamHours(stream) : sum),
    0
  );
  const pmHours = includedHours * pmPercent;
  const pmPrice = pmHours * pmRate;

  function updateStream(id: string, next: ElixirSyncStream) {
    onChange({ ...state, streams: state.streams.map((stream) => (stream.id === id ? next : stream)) });
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="h-1 bg-teal-500" />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
        <label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
          <input
            type="checkbox"
            checked={state.enabled}
            onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 accent-brand-indigo"
          />
          {t(s.includeElixirSync, locale)}
        </label>
        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-500">
          <label className="flex items-center gap-1.5">
            {t(s.hourlyRate, locale)}
            <input
              type="number"
              min={0}
              value={state.hourlyRate}
              onChange={(e) => onChange({ ...state, hourlyRate: Number(e.target.value) })}
              className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right tabular-nums focus:border-brand-indigo focus:outline-none focus:ring-1 focus:ring-brand-indigo"
            />
          </label>
          <RateHint rate={state.hourlyRate} defaultRate={DEFAULT_HOURLY_RATES.elixirsync_integration} locale={locale} />
          <label className="flex items-center gap-1.5">
            {t(s.subscriptionQty, locale)}
            <input
              type="number"
              min={0}
              value={state.subscriptionQty}
              onChange={(e) => onChange({ ...state, subscriptionQty: Number(e.target.value) })}
              className="w-16 rounded border border-slate-300 px-1.5 py-1 text-right tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5">
            {t(s.unitPrice, locale)}
            <input
              type="number"
              min={0}
              value={state.subscriptionUnitPrice}
              onChange={(e) => onChange({ ...state, subscriptionUnitPrice: Number(e.target.value) })}
              className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right tabular-nums"
            />
          </label>
          <span className={`font-medium ${state.enabled ? "text-brand-ink" : "text-slate-400"}`}>
            {formatHours(includedHours, locale)} &middot; {formatCurrency(includedHours * hourlyRate, locale)}
          </span>
        </div>
      </div>

      {!state.enabled && (
        <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{t(s.excludedNotice, locale)}</p>
      )}

      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs text-slate-600">
        <span>
          {t(UI_STRINGS.workstreamPanel.projectManagement, locale)} ({formatPercent(pmPercent)} &middot; {formatHours(pmHours, locale)})
        </span>
        <span className="font-medium tabular-nums">{formatCurrency(pmPrice, locale)}</span>
      </div>
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-brand-ink">
        <span>{t(UI_STRINGS.workstreamPanel.total, locale)}</span>
        <span className="tabular-nums">{formatCurrency(includedHours * hourlyRate + pmPrice, locale)}</span>
      </div>

      <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">{t(s.instructions, locale)}</p>

      <div>
        {state.streams.map((stream) => (
          <StreamRow key={stream.id} stream={stream} onChange={(next) => updateStream(stream.id, next)} locale={locale} />
        ))}
      </div>
    </div>
  );
}
