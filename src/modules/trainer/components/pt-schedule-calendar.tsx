"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Ban, CalendarCheck, CalendarMinus, ChevronLeft, ChevronRight, CircleCheck, Clock, Lock, Moon, RefreshCw } from "lucide-react";
import { ptScheduleService, type PtSchedule, type PtScheduleSource } from "@/services/pt-schedule.service";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/shared/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { toErrorMessage } from "@/shared/utils/error.util";
import { addDays, fromIsoDate, startOfWeek, todayIso } from "@/modules/ticket/calendar-date.util";
import { cn } from "@/shared/utils/cn.util";

const slotStyles = {
  FREE: { Icon: CircleCheck, color: "border-success/25 bg-success-muted/65 text-[color:color-mix(in_srgb,var(--success)_75%,var(--foreground))]" },
  BUSY: { Icon: Lock, color: "border-border bg-muted text-muted-foreground" },
  HELD: { Icon: Clock, color: "border-warning/30 bg-warning-muted text-[color:color-mix(in_srgb,var(--warning)_75%,var(--foreground))]" },
  LEAVE: { Icon: Moon, color: "border-destructive/20 bg-destructive/10 text-[color:color-mix(in_srgb,var(--destructive)_75%,var(--foreground))]" },
  UNAVAILABLE: { Icon: Ban, color: "border-border bg-muted/60 text-muted-foreground" },
} as const;

function ScheduleSlots({ day, weekView = false }: { day: PtSchedule["days"][number]; weekView?: boolean }) {
  const t = useTranslations("ptSchedule");

  if (day.slots.length === 0) {
    const onLeave = day.status === "LEAVE";
    const Icon = onLeave ? Moon : CalendarMinus;
    return (
      <div className={cn(
        "flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-1.5 py-2 text-center text-xs text-muted-foreground",
        onLeave ? slotStyles.LEAVE.color : "border-border bg-muted/50",
      )}>
        <Icon aria-hidden="true" className="size-4" />
        <p>{t(onLeave ? "dayOff" : day.workingHours.length ? "UNAVAILABLE" : "noSchedule")}</p>
      </div>
    );
  }

  return (
    <ul className={cn("grid gap-2", !weekView && "@min-[540px]/pt-calendar:grid-cols-2")}>
      {day.slots.map(({ start, end, status }) => {
        const { Icon, color } = slotStyles[status];
        return (
          <li key={`${start}-${end}`} className={cn(
            "flex min-h-11 items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold tabular-nums",
            weekView ? "px-1.5 text-[13px] @min-[1030px]/pt-calendar:px-2" : "text-sm",
            color,
          )}>
            <span className="whitespace-nowrap"><time>{start.slice(0, 5)}</time>–<time>{end.slice(0, 5)}</time></span>
            <span className="inline-flex items-center gap-1.5 text-xs">
              <Icon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className={cn(weekView && "sr-only")}>{t(status)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function PtScheduleCalendar({ ptId, source = "public", compact = false }: {
  ptId: number; source?: PtScheduleSource; compact?: boolean;
}) {
  const t = useTranslations("ptSchedule");
  const locale = useLocale() === "vi" ? "vi-VN" : "en-GB";
  const branchLabelId = useId();
  const titleId = useId();
  const today = todayIso();
  const currentWeek = startOfWeek(today);
  const [anchor, setAnchor] = useState(currentWeek);
  const [selectedDate, setSelectedDate] = useState(today);
  const [branchId, setBranchId] = useState<number>();
  const to = addDays(anchor, 6);
  const query = useQuery({
    queryKey: ["pt-schedule", source, ptId, branchId, anchor, to],
    queryFn: () => ptScheduleService.get(source, ptId, anchor, to, branchId),
    enabled: ptId > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });

  const { data } = query;
  const day = data?.days.find(item => item.date === selectedDate) ?? data?.days[0];
  const weekLabel = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" })
    .formatRange(fromIsoDate(anchor), fromIsoDate(to));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const weekdayShort = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "numeric" });
  const statusKeys = Object.keys(slotStyles) as (keyof typeof slotStyles)[];
  const hasBranches = Boolean(data?.branches.length);

  function showWeek(start: string) {
    setAnchor(start);
    setSelectedDate(start === currentWeek ? today : start);
  }

  function shiftLabel(item: PtSchedule["days"][number]) {
    return t("work", { hours: item.workingHours.map(({ start, end }) => `${start.slice(0, 5)}–${end.slice(0, 5)}`).join(", ") });
  }

  return (
    <section className="@container/pt-calendar min-w-0 rounded-2xl border border-border bg-card shadow-sm" aria-labelledby={titleId}>
      <div className="space-y-4 p-3 @min-[640px]/pt-calendar:space-y-5 @min-[640px]/pt-calendar:p-5 @min-[900px]/pt-calendar:p-6">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary @min-[640px]/pt-calendar:size-11">
              <CalendarCheck aria-hidden="true" className="size-5" />
            </span>
            <h2 id={titleId} className="text-xl font-bold tracking-tight @min-[640px]/pt-calendar:text-2xl">{t("title")}</h2>
          </div>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock aria-hidden="true" className="size-3.5" />{t("timezone")}
          </p>
        </header>

        <div className={cn(
          "grid items-end gap-2 rounded-2xl border border-border bg-muted/45 p-2.5 @min-[640px]/pt-calendar:gap-3 @min-[640px]/pt-calendar:p-3",
          hasBranches ? "@min-[640px]/pt-calendar:grid-cols-[minmax(0,1fr)_auto] @min-[820px]/pt-calendar:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" : "@min-[640px]/pt-calendar:grid-cols-[minmax(0,1fr)_auto]",
        )}>
          {data && hasBranches ? (
            <div className="min-w-0 @min-[640px]/pt-calendar:col-span-2 @min-[820px]/pt-calendar:col-span-1 @min-[820px]/pt-calendar:max-w-56">
              <span id={branchLabelId} className="mb-1.5 block px-0.5 text-xs font-semibold text-muted-foreground">{t("branchLabel")}</span>
              <Select
                value={String((query.isPlaceholderData ? branchId : data.branchId) ?? data.branchId ?? "")}
                onValueChange={value => setBranchId(Number(value))}
              >
                <SelectTrigger aria-labelledby={branchLabelId} className="[&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent>{data.branches.map(branch => <SelectItem key={branch.id} value={String(branch.id)}>{branch.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="flex min-w-0 items-center justify-between gap-2 @min-[640px]/pt-calendar:justify-center">
            <Button type="button" variant="outline" size="icon" aria-label={t("previous")} onClick={() => showWeek(addDays(anchor, -7))}>
              <ChevronLeft aria-hidden="true" />
            </Button>
            <p className="text-center text-sm font-bold tabular-nums" aria-live="polite">{weekLabel}</p>
            <Button type="button" variant="outline" size="icon" aria-label={t("next")} onClick={() => showWeek(addDays(anchor, 7))}>
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <div className="flex gap-2 @min-[640px]/pt-calendar:justify-end">
            <Button type="button" variant="outline" className="flex-1 px-3 text-xs @min-[640px]/pt-calendar:flex-none" onClick={() => showWeek(currentWeek)}>
              {t("today")}
            </Button>
            <Button type="button" variant="outline" size="icon" disabled={query.isFetching} onClick={() => query.refetch()} aria-label={t("refresh")}>
              <RefreshCw aria-hidden="true" className={cn(query.isFetching && "motion-safe:animate-spin")} />
            </Button>
          </div>
        </div>

        {query.isLoading || query.isPlaceholderData ? <LoadingSkeleton /> : query.isError ? (
          <div role="alert" className="space-y-2 text-sm text-destructive">
            <p>{toErrorMessage(query.error)}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => query.refetch()}>{t("retry")}</Button>
          </div>
        ) : !data || !hasBranches || !day ? (
          <p className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            {t(hasBranches ? "noSchedule" : "noBranch")}
          </p>
        ) : (
          <div className="space-y-3">
            <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              {statusKeys.map(status => {
                const { Icon, color } = slotStyles[status];
                return (
                  <li className="inline-flex items-center gap-1.5" key={status}>
                    <span className={cn("grid size-5 place-items-center rounded-md", color)}><Icon aria-hidden="true" className="size-3.5" /></span>
                    {t(status)}
                  </li>
                );
              })}
            </ul>

            {!compact ? (
              <div className="hidden grid-cols-7 overflow-hidden rounded-2xl border border-border @min-[900px]/pt-calendar:grid">
                {data.days.map(item => {
                  const date = fromIsoDate(item.date);
                  const isToday = item.date === today;
                  return (
                    <article key={item.date} className={cn(
                      "row-span-2 grid min-w-0 grid-rows-subgrid border-e border-border last:border-e-0",
                      isToday && "bg-primary/5",
                    )} aria-current={isToday ? "date" : undefined}>
                      <header className={cn(
                        "grid min-h-27 content-center gap-1 border-b border-t-[3px] border-b-border border-t-transparent bg-muted/50 p-2.5",
                        isToday && "border-t-primary bg-primary/10",
                      )}>
                        <h3 className="grid gap-1">
                          <span className="flex flex-wrap items-center gap-x-1 text-xs font-semibold text-muted-foreground">
                            {weekday.format(date)}
                            {isToday ? <span className="text-primary">· {t("today")}</span> : null}
                          </span>
                          <time dateTime={item.date} className="text-2xl leading-none font-bold tracking-tight tabular-nums">{item.date.slice(8, 10)}/{item.date.slice(5, 7)}</time>
                        </h3>
                        {item.workingHours.length > 0 ? <p className="text-xs text-muted-foreground tabular-nums">{shiftLabel(item)}</p> : null}
                      </header>
                      <div className="p-2 @min-[1030px]/pt-calendar:p-2.5"><ScheduleSlots day={item} weekView /></div>
                    </article>
                  );
                })}
              </div>
            ) : null}

            <Tabs value={day.date} onValueChange={setSelectedDate} className={cn(!compact && "@min-[900px]/pt-calendar:hidden")}>
              <TabsList aria-label={t("daysLabel")} className="grid h-auto w-full grid-cols-7 gap-1 border-0 bg-transparent p-0">
                {data.days.map(item => {
                  const date = fromIsoDate(item.date);
                  return (
                    <TabsTrigger key={item.date} value={item.date} aria-label={dayLabel.format(date)}
                      aria-current={item.date === today ? "date" : undefined}
                      className="relative h-15 min-w-0 flex-col gap-0.5 border-input bg-card px-0.5 text-xs text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-[inset_0_-2px_var(--primary)] aria-[current=date]:after:absolute aria-[current=date]:after:bottom-1 aria-[current=date]:after:size-1 aria-[current=date]:after:rounded-full aria-[current=date]:after:bg-primary">
                      <span>{weekdayShort.format(date)}</span>
                      <time dateTime={item.date} className="text-sm tabular-nums">{date.getDate()}</time>
                    </TabsTrigger>
                  );
                })}
              </TabsList>
              {data.days.map(item => (
                <TabsContent key={item.date} value={item.date} className="rounded-xl border border-border bg-muted/35 p-3 focus-visible:ring-2 focus-visible:ring-ring">
                  <header className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <h3 className="font-bold"><time dateTime={item.date}>{dayLabel.format(fromIsoDate(item.date))}</time></h3>
                    {item.workingHours.length > 0 ? <p className="text-xs text-muted-foreground tabular-nums">{shiftLabel(item)}</p> : null}
                  </header>
                  <ScheduleSlots day={item} />
                </TabsContent>
              ))}
            </Tabs>
            <p className="text-xs text-muted-foreground">{t("updated", { time: data.updatedAt.slice(11, 19) })}</p>
          </div>
        )}
      </div>
    </section>
  );
}
