import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="animate-rise">
      <p className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
        <span className="h-px w-8 bg-border" />
        {eyebrow}
      </p>
      <h1 className="mt-6 text-[clamp(2.25rem,4.5vw,3.5rem)] font-light leading-[1.02] tracking-[-0.03em]">{title}</h1>
      {children && <div className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[var(--radius)] border border-border bg-card ${className}`}>{children}</div>;
}

export const buttonPrimary =
  "inline-flex items-center justify-center rounded-full bg-foreground px-6 py-2.5 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-40";
export const buttonOutline =
  "inline-flex items-center justify-center rounded-full border border-border px-6 py-2.5 text-sm transition-colors hover:bg-secondary disabled:opacity-40";
export const inputClass =
  "w-full rounded-[var(--radius)] border border-border bg-background px-3 py-2 text-sm outline-none transition-colors focus:border-foreground";

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  const styles = {
    info: "border-border bg-secondary text-foreground",
    warn: "border-amber-300 bg-amber-50 text-amber-950",
    error: "border-red-300 bg-red-50 text-red-900",
  }[tone];
  return <div className={`rounded-[var(--radius)] border px-4 py-3 text-sm leading-relaxed ${styles}`}>{children}</div>;
}
