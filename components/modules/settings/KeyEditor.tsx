"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2, Lock, Save, Trash2 } from "lucide-react";
import { apiPut } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface KeyInfo {
  key: string;
  service: string;
  label: string;
  secret: boolean;
  options?: string[];
  placeholder?: string;
  /** env = hosting env var (read-only) · app = saved from this page · none = not set */
  source: "env" | "app" | "none";
  /** Masked preview — full secrets never reach the browser. */
  preview: string;
}

export interface KeysResponse {
  storage: "blob" | "file" | "none";
  keys: KeyInfo[];
}

const field =
  "w-full min-w-0 rounded-lg border border-hud-line bg-[#0b1120] px-2.5 py-1.5 font-mono text-[11px] text-white placeholder:text-white/25 outline-none focus:border-u-cyan/60";

function SourceChip({ source }: { source: KeyInfo["source"] }) {
  if (source === "env")
    return (
      <span title="Set in the hosting environment (Vercel) — change it there" className="inline-flex items-center gap-1 text-u-cyan">
        <Lock className="size-2.5" /> ENV
      </span>
    );
  if (source === "app") return <span className="text-u-success">SAVED</span>;
  return <span className="text-white/30">—</span>;
}

/**
 * Per-integration key editor. Values are sent once to the server, encrypted there
 * (AES-256-GCM) and never shown again — only a masked preview comes back.
 */
export function KeyEditor({
  keys,
  storage,
  onSaved,
  onError,
}: {
  keys: KeyInfo[];
  storage: KeysResponse["storage"];
  onSaved: (r: KeysResponse) => void | Promise<void>;
  onError: (e: unknown) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [show, setShow] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(draft).length > 0;
  const readOnly = storage === "none";

  const save = async (values: Record<string, string>) => {
    setSaving(true);
    try {
      const r = await apiPut<KeysResponse>("/api/settings/keys", { values });
      setDraft({});
      await onSaved(r);
    } catch (e) {
      onError(e);
    }
    setSaving(false);
  };

  return (
    <div className="mt-3 space-y-2">
      {keys.map((k) => {
        const locked = k.source === "env" || readOnly;
        const val = draft[k.key];
        const set = (v: string) =>
          setDraft((d) => {
            const n = { ...d };
            if (v === "") delete n[k.key];
            else n[k.key] = v;
            return n;
          });
        return (
          <div key={k.key}>
            <div className="mb-0.5 flex items-center justify-between gap-2 font-mono text-[10px]">
              <span className="truncate text-u-muted" title={k.key}>
                {k.label} <span className="text-white/25">· {k.key}</span>
              </span>
              <SourceChip source={k.source} />
            </div>
            {k.options ? (
              <select
                className={field}
                disabled={locked}
                value={val ?? (k.preview || "")}
                onChange={(e) => set(e.target.value === k.preview ? "" : e.target.value)}
                aria-label={k.key}
              >
                {!k.preview && <option value="">(default)</option>}
                {k.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center gap-1">
                <span className="relative block flex-1">
                  <input
                    className={cn(field, k.secret && "pr-7")}
                    type={k.secret && !show[k.key] ? "password" : "text"}
                    autoComplete="off"
                    spellCheck={false}
                    disabled={locked}
                    value={val ?? ""}
                    placeholder={k.preview ? `${k.preview}  (type to replace)` : k.placeholder ?? "not set"}
                    onChange={(e) => set(e.target.value)}
                    aria-label={k.key}
                  />
                  {k.secret && !locked && (
                    <button
                      type="button"
                      onClick={() => setShow((s) => ({ ...s, [k.key]: !s[k.key] }))}
                      className="absolute inset-y-0 right-1.5 grid place-items-center text-u-muted hover:text-white"
                      aria-label={show[k.key] ? "Hide value" : "Show value"}
                    >
                      {show[k.key] ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                    </button>
                  )}
                </span>
                {k.source === "app" && !readOnly && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void save({ [k.key]: "" })}
                    className="grid size-7 shrink-0 place-items-center rounded-lg border border-hud-line text-u-muted hover:border-u-danger/50 hover:text-red-300"
                    aria-label={`Remove ${k.key}`}
                    title="Remove saved value"
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void save(draft)}
          className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-full bg-signature px-3 py-1.5 font-grotesk text-xs font-bold text-ink transition hover:brightness-105 disabled:opacity-40"
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save &amp; test
        </button>
      )}
    </div>
  );
}
