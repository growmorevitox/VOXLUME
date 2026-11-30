"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, Check, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { DemoBadge, GlassPanel, LiveBadge } from "@/components/voxlume";
import { Switch } from "@/components/ui/switch";
import { useModes, useVoxlume } from "@/lib/store/voxlume-store";
import { istDate } from "@/lib/time";
import type { Memory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldHud, HudButton } from "../shared";

const CATEGORIES = ["Name", "Channel", "Niche", "Upload days", "Likes", "Voice", "Other"] as const;

function MemoryChip({ m }: { m: Memory }) {
  const { updateMemory, removeMemory } = useVoxlume();
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(m.value);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="group rounded-2xl border border-hud-line bg-white/[0.04] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-u-cyan/40 bg-u-cyan/10 px-2 py-0.5 font-mono text-[10px] tracking-wider text-u-cyan uppercase">
          {m.key}
        </span>
        <div className="flex gap-1 opacity-60 group-hover:opacity-100">
          {!edit && (
            <button onClick={() => setEdit(true)} className="rounded p-1 text-u-muted hover:text-white" aria-label="Edit memory">
              <Pencil className="size-3.5" />
            </button>
          )}
          <button onClick={() => removeMemory(m.id)} className="rounded p-1 text-u-muted hover:text-red-400" aria-label="Delete memory">
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>
      {edit ? (
        <div className="mt-2 flex gap-1.5">
          <input className={fieldHud} value={val} onChange={(e) => setVal(e.target.value)} autoFocus aria-label="Memory value" />
          <button
            onClick={() => {
              updateMemory(m.id, { value: val.trim() || m.value });
              setEdit(false);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-u-success/20 text-u-success"
            aria-label="Save"
          >
            <Check className="size-4" />
          </button>
          <button
            onClick={() => {
              setVal(m.value);
              setEdit(false);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/5 text-u-muted"
            aria-label="Cancel"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <p className="mt-2 font-grotesk text-sm text-white/90">{m.value}</p>
      )}
      <p className="mt-2 font-mono text-[10px] text-u-muted/70">saved {istDate(m.createdAt)}</p>
    </motion.li>
  );
}

export function MemoryView() {
  const modes = useModes();
  const { memories, addMemory, settings, updateSettings, toast, suggestions, acceptSuggestion, dismissSuggestion } = useVoxlume();
  const [key, setKey] = useState<string>("Other");
  const [value, setValue] = useState("");

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <GlassPanel
        title={`Long-term memory · ${memories.length}`}
        icon={<Brain />}
        action={modes.supabase === "live" ? <LiveBadge /> : <DemoBadge label="LOCAL" />}
      >
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-hud-line bg-white/[0.03] p-3">
          <div>
            <p className="font-grotesk text-sm font-bold text-white">Long-term Memory</p>
            <p className="text-xs text-u-muted">
              {settings.longTermMemory
                ? "Relevant memories (top-k) are added to VOXLUME's context."
                : "Off — VOXLUME won't read or save memories."}
            </p>
          </div>
          <Switch checked={settings.longTermMemory} onCheckedChange={(v) => updateSettings({ longTermMemory: v })} aria-label="Long-term memory" />
        </div>
        <ul className={cn("grid gap-3 sm:grid-cols-2", !settings.longTermMemory && "opacity-40")}>
          <AnimatePresence mode="popLayout">
            {memories.map((m) => (
              <MemoryChip key={m.id} m={m} />
            ))}
          </AnimatePresence>
        </ul>
        {memories.length === 0 && <p className="text-sm text-u-muted">No memories yet.</p>}
      </GlassPanel>

      <div className="space-y-5">
        <GlassPanel title="Add memory" icon={<Plus />} index={1}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!value.trim()) return;
              addMemory(key, value.trim());
              setValue("");
              toast({ tone: "success", title: "Memory saved" });
            }}
            className="space-y-2"
          >
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setKey(c)}
                  aria-pressed={key === c}
                  className={cn(
                    "rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase",
                    key === c ? "border-u-orange/50 bg-u-orange/15 text-u-peach" : "border-hud-line text-u-muted",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
            <textarea
              className={cn(fieldHud, "min-h-20")}
              placeholder="e.g. Prefers Hinglish replies after 9 PM"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={500}
            />
            <HudButton type="submit" variant="gradient" disabled={!value.trim() || !settings.longTermMemory}>
              <Plus /> Save memory
            </HudButton>
          </form>
        </GlassPanel>

        <GlassPanel title="Save this?" icon={<Sparkles />} index={2}>
          <p className="mb-3 text-xs text-u-muted">VOXLUME suggests memories after conversations. Nothing is saved without your OK.</p>
          <ul className="space-y-2.5">
            <AnimatePresence>
              {suggestions.map((s) => (
                <motion.li
                  key={s.id}
                  layout
                  exit={{ opacity: 0, x: 30 }}
                  className="rounded-2xl border border-u-orange/30 bg-u-orange/[0.06] p-3"
                >
                  <p className="font-mono text-[10px] text-u-peach uppercase">{s.key}</p>
                  <p className="mt-1 text-sm text-white/90">{s.value}</p>
                  <div className="mt-2 flex gap-2">
                    <HudButton
                      variant="gradient"
                      className="py-1 text-xs"
                      onClick={() => acceptSuggestion(s.id)}
                    >
                      <Check /> Save
                    </HudButton>
                    <HudButton className="py-1 text-xs" onClick={() => dismissSuggestion(s.id)}>
                      <X /> Not now
                    </HudButton>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
            {suggestions.length === 0 && <p className="text-sm text-u-muted">No pending suggestions.</p>}
          </ul>
        </GlassPanel>
      </div>
    </div>
  );
}
