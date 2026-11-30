"use client";

import { useTranslations } from "next-intl";

export interface ChartRow {
  key: string;
  label: string;
  value: number;
}

export function ReportBarChart({
  title,
  data,
  format = String,
}: {
  title: string;
  data: ChartRow[];
  format?: (value: number) => string;
}) {
  const t = useTranslations("reportPage");
  const rows = data.filter((row) => Number.isFinite(row.value));
  const max = Math.max(0, ...rows.map((row) => row.value));

  return (
    <figure className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <figcaption className="text-base font-semibold">{title}</figcaption>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("chartEmpty")}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => (
            <li key={row.key} className="space-y-1.5">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-sm">
                <span className="text-muted-foreground">{row.label}</span>
                <span className="ml-auto font-semibold tabular-nums">{format(row.value)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="h-full rounded-full bg-primary"
                  style={{ width: max > 0 ? `${Math.max(0, row.value) / max * 100}%` : 0 }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
