import type { TierMastery } from "../../types/curriculum";

interface MasteryMatrixProps {
  label?: string;
  tiers: Record<"1" | "2" | "3" | "4", TierMastery>;
  compact?: boolean;
}

const TIER_STYLES: Array<{
  key: "1" | "2" | "3" | "4";
  short: string;
  full: string;
  color: string;
}> = [
  {
    key: "1",
    short: "T1",
    full: "T1 Fundament",
    color:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  {
    key: "2",
    short: "T2",
    full: "T2 Standard",
    color:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300",
  },
  {
    key: "3",
    short: "T3",
    full: "T3 Zaawansowany",
    color:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  },
  {
    key: "4",
    short: "T4",
    full: "T4 Wyzwanie",
    color:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300",
  },
];

export function MasteryMatrix({ label, tiers, compact = false }: MasteryMatrixProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label && (
        <span className="mr-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {label}
        </span>
      )}
      {TIER_STYLES.map((tier) => {
        const stat = tiers[tier.key];
        const mastered = stat.total > 0 && stat.solved >= stat.total;
        return (
          <span
            key={tier.key}
            title={`${tier.full}: ${stat.solved}/${stat.total}`}
            className={`inline-flex items-center gap-1 rounded-md border font-mono ${
              compact ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"
            } ${tier.color} ${mastered ? "ring-1 ring-current" : ""}`}
          >
            <span className="font-semibold">{compact ? tier.short : tier.full}:</span>
            <span>
              {stat.solved}/{stat.total}
            </span>
          </span>
        );
      })}
    </div>
  );
}
