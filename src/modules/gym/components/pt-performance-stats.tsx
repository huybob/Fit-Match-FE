"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { PtPerformance } from "@/types/Trainer";

export function PtPerformanceStats({ performance }: { performance: PtPerformance }) {
  const t = useTranslations("gym.ptOps");
  const fmt = useFormatter();
  const asRate = (value?: number | null) => value == null
    ? "—"
    : fmt.number(value, { style: "percent", maximumFractionDigits: 1 });
  const stats = [
    [t("rating"), performance.averageRating == null ? "—" : `${fmt.number(performance.averageRating, { maximumFractionDigits: 1 })} ★ (${performance.reviewCount ?? 0})`],
    [t("completedSessions"), performance.completedBookings ?? 0],
    [t("cancelledSessions"), `${performance.cancelledBookings ?? 0} · ${asRate(performance.cancellationRate)}`],
    [t("noShows"), `${performance.noShowBookings ?? 0} · ${asRate(performance.noShowRate)}`],
    [t("disputes"), performance.disputes ?? 0],
    [t("incidents"), performance.incidents ?? 0],
  ];

  return (
    <dl className="grid grid-cols-2 gap-3">
      {stats.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-border p-3">
          <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-lg font-bold text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
