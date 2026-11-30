"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  UserRound,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/lib/toast-provider";
import { toErrorMessage } from "@/shared/utils/error.util";
import { gymService } from "@/services/gym.service";
import { ticketService } from "@/services/ticket.service";
import { PtCancellationHistory } from "./pt-session-actions";
import { AttendanceBadge, GymSessionTools } from "./session-records";
import { fromIsoDate, todayIso, vietnamClock } from "../calendar-date.util";
import { GroupClassCalendar } from "./group-classes";
import { SessionAttendance } from "./session-attendance";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { FileUpload } from "@/shared/components/common/file-upload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/utils/cn.util";
import { useConfirmPtSession, useGymCalendar } from "../hooks/use-ticket";
import type { GymCalendarDay, GymCalendarEntry } from "@/types/Ticket";

type ViewMode = "week" | "month";

/**
 * The calendar requests the visible week or month. Session details handle
 * acknowledgment, trainer reassignment and attendance recording.
 */
export function GymCalendarPage({ initialBranchId }: { initialBranchId: number }) {
  const t = useTranslations("gymCalendar");
  const [view, setView] = useState<ViewMode>("week");
  const [anchor, setAnchor] = useState(() => fromIsoDate(todayIso()));
  const [branchId, setBranchId] = useState(initialBranchId);
  const [detailId, setDetailId] = useState<number | null>(null);

  const { data: branches } = useQuery({
    queryKey: ["gym-branches"],
    queryFn: () => gymService.listOwnBranches(),
  });

  const range = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const effectiveBranchId = branches?.find((branch) => branch.id === branchId)?.id ?? branches?.[0]?.id ?? 0;

  const { data: calendar, isLoading } = useGymCalendar(
    effectiveBranchId,
    toIso(range.from),
    toIso(range.to),
  );

  // `calendar ?? []` tạo mảng mới mỗi lần render nên useMemo bên dưới sẽ chạy
  // lại vô ích — giữ tham chiếu ổn định trước rồi mới tổng hợp.
  const days = useMemo(() => calendar ?? [], [calendar]);
  const detail = detailId == null ? undefined
    : days.flatMap((day) => day.sessions).find((entry) => entry.sessionId === detailId);
  const stats = useMemo(() => summarise(days), [days]);

  const periodLabel = useMemo(() => {
    if (view === "month") {
      return anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    }
    return `${formatShort(range.from)} – ${formatShort(range.to)}`;
  }, [view, anchor, range.from, range.to]);

  function shift(direction: 1 | -1) {
    setAnchor((current) =>
      view === "week"
        ? addDays(current, 7 * direction)
        : new Date(current.getFullYear(), current.getMonth() + direction, 1),
    );
  }

  return (
    <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={String(effectiveBranchId)}
              onValueChange={(value) => setBranchId(Number(value))}
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder={t("pickBranch")} />
              </SelectTrigger>
              <SelectContent>
                {(branches ?? []).map((branch) => (
                  <SelectItem key={branch.id} value={String(branch.id)}>
                    {branch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Chuyển tuần/tháng */}
            <div className="flex items-center rounded-xl border border-border bg-card p-0.5">
              {(["week", "month"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setView(mode)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    view === mode
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(mode === "week" ? "viewWeek" : "viewMonth")}
                </button>
              ))}
            </div>

            <Button variant="outline" size="icon" aria-label={t("prev")} onClick={() => shift(-1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-44 text-center text-sm font-semibold capitalize">
              {periodLabel}
            </span>
            <Button variant="outline" size="icon" aria-label={t("next")} onClick={() => shift(1)}>
              <ChevronRight className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => setAnchor(fromIsoDate(todayIso()))}>
              {t("today")}
            </Button>
          </div>
        </div>

        {!effectiveBranchId ? (
          <EmptyState title={t("noBranch")} description={t("pickBranch")} />
        ) : isLoading ? (
          <LoadingSkeleton />
        ) : (
          <>
            <StatsRow stats={stats} />
            {view === "week" ? (
              <WeekGrid days={days} onPick={(entry) => setDetailId(entry.sessionId)} />
            ) : (
              <MonthGrid days={days} anchor={anchor} onPick={(entry) => setDetailId(entry.sessionId)} />
            )}
          </>
        )}
        <GroupClassCalendar provider="gym" branchId={effectiveBranchId}
          from={toIso(range.from)} to={toIso(range.to)} />
        <div className="mt-6"><PtCancellationHistory /></div>
      </div>

      {detail && <SessionDetailDialog key={detail.sessionId} entry={detail} branchId={effectiveBranchId} onClose={() => setDetailId(null)} />}
    </main>
  );
}

// ---------------------------------------------------------------------------

type Stats = { total: number; withPt: number; checkedIn: number; awaitingPt: number };

function summarise(days: GymCalendarDay[]): Stats {
  const all = days.flatMap((d) => d.sessions);
  return {
    total: all.length,
    withPt: all.filter((s) => s.ptName).length,
    checkedIn: all.filter((s) => s.checkedIn).length,
    // Buổi có PT mà gym chưa xác nhận — đây là việc tồn của phòng gym.
    awaitingPt: all.filter((s) => s.ptConfirmationAvailable).length,
  };
}

function StatsRow({ stats }: { stats: Stats }) {
  const t = useTranslations("gymCalendar");
  const cards = [
    { key: "total", value: stats.total, icon: CalendarDays },
    { key: "withPt", value: stats.withPt, icon: UserRound },
    { key: "checkedIn", value: stats.checkedIn, icon: CheckCircle2 },
    { key: "awaitingPt", value: stats.awaitingPt, icon: Clock },
  ] as const;
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cards.map(({ key, value, icon: Icon }) => (
        <div key={key} className="rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Icon className="size-3.5" />
            <span className="text-[11px] font-semibold">{t(`stat.${key}`)}</span>
          </div>
          <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
        </div>
      ))}
    </div>
  );
}

function WeekGrid({
  days,
  onPick,
}: {
  days: GymCalendarDay[];
  onPick: (entry: GymCalendarEntry) => void;
}) {
  const t = useTranslations("gymCalendar");
  return (
    <div className="grid gap-3 md:grid-cols-7">
      {days.map((day) => {
        const date = parseIso(day.date);
        return (
          <div
            key={day.date}
            className={cn(
              "min-h-40 rounded-xl border bg-card p-2.5",
              isToday(date) ? "border-primary ring-1 ring-primary/30" : "border-border",
            )}
          >
            <p className="mb-2 flex items-baseline justify-between">
              <span className="text-xs font-bold text-foreground">{weekdayShort(date)}</span>
              <span className="text-[11px] text-muted-foreground">{formatShort(date)}</span>
            </p>
            <div className="space-y-1.5">
              {day.sessions.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">{t("emptyDay")}</p>
              ) : (
                day.sessions.map((entry) => (
                  <EntryChip key={entry.sessionId} entry={entry} onPick={onPick} />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MonthGrid({
  days,
  anchor,
  onPick,
}: {
  days: GymCalendarDay[];
  anchor: Date;
  onPick: (entry: GymCalendarEntry) => void;
}) {
  const t = useTranslations("gymCalendar");
  const month = anchor.getMonth();
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[52rem]">
        <div className="mb-1 grid grid-cols-7 gap-2">
          {days.slice(0, 7).map((day) => (
            <p
              key={`head-${day.date}`}
              className="px-1 text-[11px] font-bold uppercase text-muted-foreground"
            >
              {weekdayShort(parseIso(day.date))}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {days.map((day) => {
            const date = parseIso(day.date);
            // Ngày đệm của tháng trước/sau vẫn hiện để lưới đủ 7 cột, nhưng làm
            // mờ đi để không đọc nhầm là thuộc tháng đang xem.
            const outside = date.getMonth() !== month;
            return (
              <div
                key={day.date}
                className={cn(
                  "min-h-28 rounded-lg border p-1.5",
                  outside ? "border-border/50 bg-muted/20" : "border-border bg-card",
                  isToday(date) && "border-primary ring-1 ring-primary/30",
                )}
              >
                <p
                  className={cn(
                    "mb-1 text-[11px] font-bold",
                    outside ? "text-muted-foreground/60" : "text-foreground",
                  )}
                >
                  {date.getDate()}
                </p>
                <div className="space-y-1">
                  {day.sessions.slice(0, 3).map((entry) => (
                    <EntryChip key={entry.sessionId} entry={entry} onPick={onPick} compact />
                  ))}
                  {day.sessions.length > 3 && (
                    <p className="px-1 text-[10px] font-semibold text-muted-foreground">
                      {t("moreSessions", { count: day.sessions.length - 3 })}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function EntryChip({
  entry,
  onPick,
  compact,
}: {
  entry: GymCalendarEntry;
  onPick: (entry: GymCalendarEntry) => void;
  compact?: boolean;
}) {
  const t = useTranslations("gymCalendar");
  const tStatus = useTranslations("common.sessionStatus");
  const status = entry.ptAttendanceStatus ?? (entry.ptConfirmed ? "PRESENT" : "UNRECORDED");
  const hasAbsence = entry.attendanceStatus === "ABSENT" || status === "ABSENT";
  const hasPresence = entry.attendanceStatus === "PRESENT" || status === "PRESENT";
  return (
    <button
      type="button"
      onClick={() => onPick(entry)}
      className={cn(
        "w-full rounded-md border border-border bg-background px-1.5 py-1 text-left transition hover:border-primary/50 hover:bg-muted",
        hasAbsence && "border-destructive/40 bg-destructive/10",
        !hasAbsence && hasPresence && "border-success/40 bg-success-muted/70",
      )}
    >
      <span className="flex items-center gap-1">
        {entry.slotStart ? (
          <span className="shrink-0 text-[10px] font-bold tabular-nums text-primary">
            {entry.slotStart.slice(0, 5)}
          </span>
        ) : null}
        <span className="truncate text-[11px] font-semibold">{entry.customerName}</span>
      </span>
      {entry.status === "CANCELLED_BY_GYM" && <span className="block text-[10px] font-medium text-muted-foreground">
        {tStatus("CANCELLED_BY_GYM")}
      </span>}
      {!compact && (
        <>
          <span className="block truncate text-[10px] text-muted-foreground">
            {entry.ticketKind === "PACKAGE"
              ? t("dayOf", { index: entry.dayIndex, total: entry.dayCount })
              : entry.ticketName}
          </span>
          {entry.ptName ? (
            <span className="block truncate text-[10px] text-muted-foreground">
              {entry.ptName}
            </span>
          ) : null}
        </>
      )}
      {(hasPresence || hasAbsence) && (
        <span className="mt-1 flex flex-wrap gap-1">
          {entry.attendanceStatus && entry.attendanceStatus !== "UNRECORDED" && <AttendanceBadge status={entry.attendanceStatus} />}
          {status !== "UNRECORDED" && <AttendanceBadge status={status} trainer />}
        </span>
      )}
    </button>
  );
}

/** Xác nhận đã nhận lịch và ghi bằng chứng có mặt. */
function SessionDetailDialog({
  entry,
  branchId,
  onClose,
}: {
  entry: GymCalendarEntry | null;
  branchId: number;
  onClose: () => void;
}) {
  const t = useTranslations("gymCalendar");
  const tr = useTranslations("ptRebooking");
  const records = useTranslations("sessionRecords");
  const client = useQueryClient();
  const acknowledge = useMutation({
    mutationFn: (id: number) => ticketService.acknowledgeGymSession(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["gym-calendar"] });
      onClose();
    },
  });
  const { toast } = useToast();
  const confirm = useConfirmPtSession();
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [ptAttendance, setPtAttendance] = useState<"PRESENT" | "ABSENT">("PRESENT");
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const cancel = useMutation({
    mutationFn: (id: number) => ticketService.cancelGymSession(id, cancelReason.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["gym-calendar"] });
      toast({ type: "success", title: records("gymCancelSuccess") });
      onClose();
    },
  });

  if (!entry) return null;
  const now = vietnamClock();
  const canMarkAbsent = entry.sessionDate < now.date || !entry.slotEnd || now.time >= entry.slotEnd;
  const canCancel = entry.status === "SCHEDULED" && !entry.checkedIn
    && (!entry.attendanceStatus || entry.attendanceStatus === "UNRECORDED")
    && (entry.sessionDate > now.date || (entry.sessionDate === now.date && (!entry.slotStart || now.time < entry.slotStart)));

  async function submit() {
    if (!entry) return;
    try {
      await confirm.mutateAsync({ sessionId: entry.sessionId, evidenceUrl, status: ptAttendance });
      toast({ type: "success", title: records("saved") });
      setEvidenceUrl("");
      onClose();
    } catch (error) {
      toast({ type: "error", title: toErrorMessage(error) });
    }
  }

  return (
    <Dialog open onClose={onClose} title={t("detailTitle")}>
      <div className="space-y-3 text-sm">
        {entry.status === "SCHEDULED" && <Button variant="outline" disabled={Boolean(entry.gymAcknowledgedAt) || acknowledge.isPending}
          onClick={() => acknowledge.mutate(entry.sessionId)}>
          {tr(entry.gymAcknowledgedAt ? "acknowledged" : "acknowledge")}
        </Button>}
        {acknowledge.isError && <p role="alert" className="text-destructive">{toErrorMessage(acknowledge.error)}</p>}
        <p>
          <span className="text-muted-foreground">{t("customer")}: </span>
          {entry.customerName}
        </p>
        <p>
          <span className="text-muted-foreground">{t("ticket")}: </span>
          {entry.ticketName}
          {entry.ticketKind === "PACKAGE"
            ? ` (${t("dayOf", { index: entry.dayIndex, total: entry.dayCount })})`
            : ""}
        </p>
        {entry.ptName ? (
          <p>
            <span className="text-muted-foreground">{t("pt")}: </span>
            {entry.ptName} · {entry.slotStart?.slice(0, 5)}–{entry.slotEnd?.slice(0, 5)}
          </p>
        ) : (
          <p className="text-muted-foreground">{t("noPt")}</p>
        )}

        {entry.gymCancellationReason && <p className="whitespace-pre-wrap">{records("gymCancelledReason", { reason: entry.gymCancellationReason })}</p>}
        <SessionAttendance session={{ ...entry, id: entry.sessionId, ptSlotStart: entry.slotStart }} provider="gym" />

        {(entry.status === "SCHEDULED" || entry.status === "DONE") && entry.ptName && (
          <div className="space-y-2 border-t pt-3">
            <h3 className="font-semibold">{records("ptAttendance")}</h3>
            <AttendanceBadge trainer status={entry.ptAttendanceStatus ?? (entry.ptConfirmed ? "PRESENT" : "UNRECORDED")} />
            {!entry.ptConfirmationAvailable && !entry.ptConfirmed
              && (!entry.ptAttendanceStatus || entry.ptAttendanceStatus === "UNRECORDED") && (
              <p className="text-xs text-muted-foreground">{records("ptAttendanceAvailableFromStart")}</p>
            )}
            {entry.ptConfirmationAvailable && <>
            <Select value={ptAttendance} onValueChange={(value) => setPtAttendance(value === "ABSENT" ? "ABSENT" : "PRESENT")} disabled={confirm.isPending}>
              <SelectTrigger aria-label={records("ptAttendance")} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PRESENT">{records("PRESENT")}</SelectItem>
                <SelectItem value="ABSENT" disabled={!canMarkAbsent}>{records("ABSENT")}</SelectItem>
              </SelectContent>
            </Select>
            {ptAttendance === "PRESENT" && <FileUpload
              value={evidenceUrl}
              onChange={setEvidenceUrl}
              folder="documents"
              accept="image/jpeg,image/png,image/webp"
              maxSizeMb={5}
              label={t("evidenceUrl")}
              disabled={confirm.isPending}
            />}
            <Button disabled={confirm.isPending || (ptAttendance === "PRESENT" ? !evidenceUrl : !canMarkAbsent)} onClick={submit}>
              {records("savePtAttendance")}
            </Button>
            {!canMarkAbsent && <p className="text-xs text-muted-foreground">{records("ptAbsenceAvailableAfterEnd")}</p>}
            </>}
          </div>
        )}
        {entry.status !== "CANCELLED_BY_GYM" && <GymSessionTools entry={entry} branchId={branchId} onSaved={onClose} />}
        {canCancel && (cancelling ? (
          <form className="space-y-2 border-t pt-3" onSubmit={(event) => {
            event.preventDefault();
            if (cancelReason.trim()) cancel.mutate(entry.sessionId);
          }}>
            <p className="text-muted-foreground">{records("gymCancelHint")}</p>
            <label className="block space-y-1">
              <span>{records("gymCancelReason")}</span>
              <textarea className="w-full rounded-lg border border-border bg-background p-2" rows={3}
                required maxLength={300} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
            </label>
            {cancel.isError && <p role="alert" className="text-destructive">{toErrorMessage(cancel.error)}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={cancel.isPending} onClick={() => setCancelling(false)}>{records("gymCancelBack")}</Button>
              <Button type="submit" variant="destructive" disabled={!cancelReason.trim() || cancel.isPending}>{records("gymCancelConfirm")}</Button>
            </div>
          </form>
        ) : <Button type="button" variant="outline" className="text-destructive" onClick={() => setCancelling(true)}>{records("gymCancel")}</Button>)}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Ngày tháng — dùng giờ địa phương xuyên suốt.
// ---------------------------------------------------------------------------

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfWeek(date: Date) {
  const copy = startOfDay(date);
  // weekStartsOn: 1 (thứ Hai) — giữ nguyên quy ước của lịch cũ.
  const day = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - day);
  return copy;
}

function rangeFor(view: ViewMode, anchor: Date) {
  if (view === "week") {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6) };
  }
  // Lưới tháng phải bắt đầu từ thứ Hai của tuần chứa ngày 1 và kết thúc ở chủ
  // nhật của tuần chứa ngày cuối — nếu không, các cột sẽ lệch thứ.
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const from = startOfWeek(firstOfMonth);
  const to = addDays(startOfWeek(lastOfMonth), 6);
  return { from, to };
}

function addDays(date: Date, amount: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

/**
 * toISOString() đổi sang UTC nên ở múi giờ dương (VN = UTC+7) ngày bị lùi một
 * ngày — lịch sẽ lệch đúng một cột. Ghép tay từ các thành phần giờ địa phương.
 */
function toIso(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIso(value: string) {
  return new Date(`${value}T00:00:00`);
}

function isToday(date: Date) {
  return toIso(date) === todayIso();
}

function formatShort(date: Date) {
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" });
}

function weekdayShort(date: Date) {
  return date.toLocaleDateString(undefined, { weekday: "short" });
}
