"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ticketService } from "@/services/ticket.service";
import { Button } from "@/shared/components/ui/button";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { AttendanceStatus, GymCalendarEntry, TrainingSession } from "@/types/Ticket";
import { todayIso, vietnamClock } from "../calendar-date.util";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/cn.util";
import { sessionKeys } from "../query-keys";

export function AttendanceBadge({ status = "UNRECORDED", trainer = false }: { status?: AttendanceStatus; trainer?: boolean }) {
  const t = useTranslations("sessionRecords");
  return (
    <Badge asChild variant="outline" className={cn(
      "max-w-full whitespace-normal px-1.5 py-0.5 text-[11px] font-semibold leading-tight tracking-normal normal-case shadow-none",
      status === "PRESENT" && "border-success/40 bg-success-muted text-[color:color-mix(in_srgb,var(--success)_75%,var(--foreground))]",
      status === "ABSENT" && "border-destructive/40 bg-destructive/10 text-[color:color-mix(in_srgb,var(--destructive)_75%,var(--foreground))]",
    )}><span>{t(trainer ? "trainerLabel" : "customerLabel")} · {t(status)}</span></Badge>
  );
}

export function SessionNoteEditor({ session, trainer = false }: { session: TrainingSession; trainer?: boolean }) {
  const t = useTranslations("sessionRecords");
  const [note, setNote] = useState((trainer ? session.ptNote : session.customerNote) ?? "");
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => ticketService.saveSessionNote(session.id, note),
    onSuccess: () => client.invalidateQueries({ queryKey: sessionKeys.all }),
  });
  return <form className="w-full space-y-2 border-t border-border pt-3" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <label className="block text-sm font-medium">
      {t("note")}
      <textarea className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background p-2 text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        value={note} onChange={event => setNote(event.target.value)} maxLength={2000} disabled={save.isPending} />
    </label>
    <Button type="submit" size="sm" variant="outline" disabled={save.isPending}>{t(save.isPending ? "saving" : "saveNote")}</Button>
    {save.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(save.error)}</p>}
    {save.isSuccess && <p role="status" className="text-sm text-success">{t("saved")}</p>}
    {(trainer ? session.customerNote : session.ptNote) && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t("otherNote")} {(trainer ? session.customerNote : session.ptNote)}</p>}
  </form>;
}

export function GymSessionTools({ entry, branchId, onSaved }: { entry: GymCalendarEntry; branchId: number; onSaved: () => void }) {
  const t = useTranslations("sessionRecords");
  const [attendance, setAttendance] = useState<"PRESENT" | "ABSENT">(entry.attendanceStatus === "ABSENT" ? "ABSENT" : "PRESENT");
  const [reason, setReason] = useState("");
  const [selection, setSelection] = useState("");
  const client = useQueryClient();
  const canReassign = entry.status === "SCHEDULED" && entry.sessionDate > todayIso();
  const { date: today, time } = vietnamClock();
  const canRecord = (entry.status === "SCHEDULED" || entry.status === "DONE") && (
    entry.sessionDate < today || (entry.sessionDate === today && (!entry.slotStart || time >= entry.slotStart))
  );
  const slots = useQuery({
    queryKey: ["gym-reassign-slots", branchId, entry.sessionDate, entry.minutesPerDay],
    queryFn: () => ticketService.ptSlotGrid(branchId, entry.sessionDate, entry.sessionDate, undefined, entry.minutesPerDay ?? undefined),
    enabled: canReassign,
  });
  const save = useMutation({
    mutationFn: () => ticketService.recordAttendance(entry.sessionId, attendance, reason),
    onSuccess: () => { client.invalidateQueries({ queryKey: ["gym-calendar"] }); onSaved(); },
  });
  const reassign = useMutation({
    mutationFn: () => {
      const [pt, start] = selection.split("|");
      return ticketService.reassignGymPt(entry.sessionId, Number(pt), start);
    },
    onSuccess: () => { client.invalidateQueries({ queryKey: ["gym-calendar"] }); onSaved(); },
  });
  const inputClass = "mt-1 w-full rounded-lg border border-border bg-background p-2 text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";
  return <section className="space-y-4 border-t border-border pt-3">
    <AttendanceBadge status={entry.attendanceStatus} />
    {canRecord && <form className="space-y-2" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
      <label className="block">{t("attendance")}
        <select className={inputClass} value={attendance} onChange={event => setAttendance(event.target.value as "PRESENT" | "ABSENT")} disabled={save.isPending}>
          <option value="PRESENT">{t("PRESENT")}</option><option value="ABSENT">{t("ABSENT")}</option>
        </select>
      </label>
      <label className="block">{t("reason")}<textarea required maxLength={500} className={inputClass} value={reason} onChange={event => setReason(event.target.value)} disabled={save.isPending} /></label>
      <Button type="submit" size="sm" disabled={!reason.trim() || save.isPending}>{t(save.isPending ? "saving" : "saveAttendance")}</Button>
      {save.isError && <p role="alert" className="text-destructive">{toErrorMessage(save.error)}</p>}
    </form>}
    {entry.attendanceReason && <p className="text-sm text-muted-foreground">{entry.attendanceReason}</p>}
    {canReassign && <form className="space-y-2" onSubmit={event => { event.preventDefault(); reassign.mutate(); }}>
      <label className="block">{t("reassign")}
        <select required className={inputClass} value={selection} onChange={event => setSelection(event.target.value)} disabled={slots.isLoading || reassign.isPending}>
          <option value="">{t(slots.isLoading ? "loading" : "chooseSlot")}</option>
          {(slots.data ?? []).filter(slot => !slot.taken).map(slot => <option key={`${slot.ptProfileId}|${slot.startTime}`} value={`${slot.ptProfileId}|${slot.startTime}`}>{slot.ptName} · {slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}</option>)}
        </select>
      </label>
      {slots.isError && <p role="alert" className="text-destructive">{toErrorMessage(slots.error)}</p>}
      {!slots.isLoading && !slots.isError && !(slots.data ?? []).some(slot => !slot.taken) && <p className="text-muted-foreground">{t("noSlots")}</p>}
      <Button type="submit" size="sm" variant="outline" disabled={!selection || reassign.isPending}>{t(reassign.isPending ? "saving" : "reassign")}</Button>
      {reassign.isError && <p role="alert" className="text-destructive">{toErrorMessage(reassign.error)}</p>}
    </form>}
    {entry.customerNote && <p className="whitespace-pre-wrap">{t("customerNote")} {entry.customerNote}</p>}
    {entry.ptNote && <p className="whitespace-pre-wrap">{t("ptNote")} {entry.ptNote}</p>}
  </section>;
}
