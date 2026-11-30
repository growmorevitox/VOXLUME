import { Check, Loader2, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type StepStatus = "running" | "done" | "error" | "approval";

/** Tool-execution step indicator shown inline in the conversation. */
export function StepChip({ name, status, className }: { name: string; status: StepStatus; className?: string }) {
  const Icon = { running: Loader2, done: Check, error: X, approval: ShieldAlert }[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px]",
        status === "running" && "border-u-cyan/40 bg-u-cyan/10 text-u-cyan",
        status === "done" && "border-u-success/40 bg-u-success/10 text-u-success",
        status === "error" && "border-u-danger/50 bg-u-danger/10 text-red-300",
        status === "approval" && "border-u-orange/50 bg-u-orange/10 text-u-peach",
        className,
      )}
    >
      <Icon className={cn("size-3", status === "running" && "animate-spin")} />
      {name}
    </span>
  );
}
