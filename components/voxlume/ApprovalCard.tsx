"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Loader2, Pencil, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { istTime12 } from "@/lib/time";
import type { Approval } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Sensitive-action approval: Approve / Edit / Cancel. Nothing external happens
 * until the owner approves. Blocked entirely while VOXLUME is paused.
 */
export function ApprovalCard({ approval, compact }: { approval: Approval; compact?: boolean }) {
  const { decideApproval, settings, toast } = useVoxlume();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => JSON.stringify(approval.payload, null, 2));
  const [err, setErr] = useState<string | null>(null);

  const decide = async (status: "approved" | "rejected") => {
    if (status === "approved" && settings.paused) {
      toast({ tone: "warning", title: "VOXLUME is paused", body: "Resume VOXLUME in Settings to run actions." });
      return;
    }
    let payload = approval.payload;
    if (editing) {
      try {
        payload = JSON.parse(draft) as Record<string, unknown>;
      } catch {
        setErr("Invalid JSON");
        return;
      }
    }
    setBusy(true);
    const d = await decideApproval(approval.id, status, payload);
    setBusy(false);
    if (!d) return;
    const demo = (d.result as { demo?: boolean } | undefined)?.demo;
    toast({
      tone: status === "approved" ? "success" : "info",
      title: status === "approved" ? (demo ? "Approved — demo run" : "Approved & executed") : "Cancelled",
      body: status === "approved" ? (demo ? `${approval.tool} ran in DEMO mode — nothing was sent externally.` : approval.title) : approval.title,
    });
  };

  const done = approval.status !== "pending";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "rounded-2xl border-[1.5px] p-4",
        done ? "border-hud-line bg-white/[0.03] opacity-70" : "border-u-orange/40 bg-u-orange/[0.06]",
      )}
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className={cn("mt-0.5 size-4 shrink-0", done ? "text-u-muted" : "text-u-orange")} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-grotesk text-sm font-bold text-white">{approval.title}</p>
            <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-u-muted">{approval.tool}</span>
          </div>
          <p className="mt-0.5 text-xs text-u-muted">
            {approval.summary} · {istTime12(approval.createdAt)}
          </p>
          {!compact && !editing && typeof approval.payload.text === "string" && (
            <p className="mt-2 rounded-lg border border-hud-line bg-black/20 p-2.5 text-sm text-white/85">
              {approval.payload.text}
            </p>
          )}
          {editing && (
            <div className="mt-2">
              <Textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setErr(null);
                }}
                className="min-h-28 font-mono text-xs"
                aria-label="Edit action payload"
              />
              {err && <p className="mt-1 text-xs text-red-400">{err}</p>}
            </div>
          )}
          {done ? (
            <p className={cn("mt-2 font-mono text-[11px] uppercase", approval.status === "approved" ? "text-u-success" : "text-u-muted")}>
              {approval.status}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => void decide("approved")} className="bg-u-success text-white hover:bg-u-success/85">
                {busy ? <Loader2 className="animate-spin" /> : <Check />} Approve
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditing((v) => !v)}>
                <Pencil /> {editing ? "Done editing" : "Edit"}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void decide("rejected")} className="text-red-300 hover:text-red-200">
                <X /> Cancel
              </Button>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
