"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ticketService } from "@/services/ticket.service";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Pagination } from "@/shared/components/ui/pagination";
import { toErrorMessage } from "@/shared/utils/error.util";
import { useToast } from "@/lib/toast-provider";
import { useFormatters } from "@/i18n/use-formatters";
import type { SessionPtCancellation } from "@/types/Ticket";
import { todayIso, vietnamClock } from "../calendar-date.util";
import { ptCancellationKeys, sessionKeys, ticketKeys, ptAvailabilityKeys } from "../query-keys";

export function RebookPtDialog({ item, onClose }: { item: SessionPtCancellation; onClose: () => void }) {
  const t = useTranslations("ptRebooking");
  const id = useId();
  const client = useQueryClient();
  const { toast } = useToast();
  const proposed = item.proposedDate && item.proposedDate >= todayIso() ? item.proposedDate : todayIso();
  const [date, setDate] = useState(proposed);
  const slots = useQuery({
    queryKey: [...ptAvailabilityKeys.all, "rebook", item.branchId, date, item.minutesPerDay],
    queryFn: () => ticketService.ptSlotGrid(item.branchId, date, date, undefined, item.minutesPerDay ?? undefined),
  });
  const booked = useQuery({
    queryKey: [...sessionKeys.all, "rebook-date", date],
    queryFn: () => ticketService.mySessions(date, date),
  });
  const dateTaken = booked.data?.some((session) => session.ticketId === item.ticketId
    && session.id !== item.sessionId && session.status !== "CANCELLED");
  const clock = vietnamClock();
  const free = (slots.data ?? []).filter((slot) => !slot.taken
    && (date > clock.date || (date === clock.date && slot.startTime > clock.time)));
  const rebook = useMutation({
    mutationFn: (slot: { ptProfileId: number; startTime: string }) =>
      ticketService.rebookPtSession(item.sessionId, { date, ptId: slot.ptProfileId, slotStart: slot.startTime }),
    onSuccess: async () => {
      await Promise.all([ptCancellationKeys.all, sessionKeys.all, ticketKeys.all, ptAvailabilityKeys.all]
        .map((queryKey) => client.invalidateQueries({ queryKey })));
      toast({ type: "success", title: t("rebooked") });
      onClose();
    },
    onError: () => slots.refetch(),
  });
  return (
    <Dialog open title={t("rebook")} onClose={() => !rebook.isPending && onClose()}>
      <div className="space-y-4">
        {item.proposedDate && <p className="text-sm">{t("suggested", {
          date: item.proposedDate, time: item.proposedSlotStart?.slice(0, 5) ?? "",
        })}</p>}
        <label htmlFor={id} className="block space-y-1 text-sm">
          <span>{t("pickDate")}</span>
          <Input id={id} type="date" min={todayIso()} max={item.ticketExpiresAt?.slice(0, 10)}
            value={date} disabled={rebook.isPending} onChange={(e) => setDate(e.target.value || todayIso())} />
        </label>
        {slots.isPending || booked.isPending ? <p role="status">{t("loading")}</p>
          : slots.isError || booked.isError ? <p role="alert">{toErrorMessage(slots.error ?? booked.error)} <Button variant="outline" onClick={() => { slots.refetch(); booked.refetch(); }}>{t("retry")}</Button></p>
          : dateTaken ? <p className="text-sm text-muted-foreground">{t("dateTaken")}</p>
          : !free.length ? <p className="text-sm text-muted-foreground">{t("noSlots")}</p>
          : <ul className="max-h-72 space-y-2 overflow-auto">
            {free.map((slot) => (
              <li key={`${slot.ptProfileId}-${slot.startTime}`}>
                <Button variant="outline" className="min-h-11 h-auto w-full whitespace-normal justify-between gap-3 text-left"
                  disabled={rebook.isPending} onClick={() => rebook.mutate(slot)}>
                  <span>{slot.ptName}</span><span>{slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}</span>
                </Button>
              </li>
            ))}
          </ul>}
        {rebook.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(rebook.error)}</p>}
      </div>
    </Dialog>
  );
}

export function PtExtensionDialog({ item, onClose }: { item: SessionPtCancellation; onClose: () => void }) {
  const t = useTranslations("ptRebooking");
  const id = useId();
  const [reason, setReason] = useState("");
  const client = useQueryClient();
  const request = useMutation({
    mutationFn: () => ticketService.requestPtExtension(item.sessionId, reason.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ptCancellationKeys.all });
      onClose();
    },
  });
  return (
    <Dialog open title={t("extension")} onClose={() => !request.isPending && onClose()}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!request.isPending) request.mutate(); }}>
        <p className="text-sm text-muted-foreground">{t("extensionHelp")}</p>
        <label htmlFor={id} className="block space-y-1 text-sm"><span>{t("reason")}</span>
          <Textarea id={id} required maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        {request.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(request.error)}</p>}
        <Button disabled={!reason.trim() || request.isPending}>{t("send")}</Button>
      </form>
    </Dialog>
  );
}

export function PtCancellationHistory() {
  const t = useTranslations("ptRebooking");
  const fmt = useFormatters();
  const [page, setPage] = useState(0);
  const history = useQuery({
    queryKey: [...ptCancellationKeys.all, "gym", page],
    queryFn: () => ticketService.gymPtCancellations(page),
  });
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h2 className="text-lg font-semibold">{t("history")}</h2>
      {history.isPending ? <p role="status">{t("loading")}</p>
        : history.isError ? <p role="alert">{toErrorMessage(history.error)} <Button variant="outline" onClick={() => history.refetch()}>{t("retry")}</Button></p>
        : !history.data?.content?.length ? <p className="text-sm text-muted-foreground">{t("noCancellations")}</p>
        : <ul className="space-y-2">{history.data.content.map((item) => (
          <li key={item.id} className="space-y-1 rounded-xl border border-border p-3 text-sm">
            <p className="font-medium">{item.formerPtName} · {item.sessionDate} · {item.formerSlotStart?.slice(0, 5)}</p>
            <p>{item.customerName} · {t("responsiblePt")}</p>
            {item.cancelledAt && <p className="text-muted-foreground">{fmt.dateTime(item.cancelledAt)}</p>}
            {item.lateCancellation && <p className="text-warning">{t("late")}</p>}
            <p className="whitespace-pre-wrap break-words">{item.reason}</p>
            <p>{t(item.status === "CREDIT_RESTORED" ? "creditReady" : item.status === "REPLACED" ? "rebooked" : "legacy")}</p>
          </li>
        ))}</ul>}
      {(history.data?.totalPages ?? 0) > 1 && <Pagination zeroBased page={page}
        totalPages={history.data!.totalPages!} onPageChange={setPage} />}
    </section>
  );
}

export function PtExtensionRequests() {
  const t = useTranslations("ptRebooking");
  const [page, setPage] = useState(0);
  const [reviewing, setReviewing] = useState<SessionPtCancellation | null>(null);
  const requests = useQuery({
    queryKey: [...ptCancellationKeys.all, "extensions", page],
    queryFn: () => ticketService.ptExtensions(page),
  });
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h2 className="text-lg font-semibold">{t("extensionQueue")}</h2>
      {requests.isPending ? <p role="status">{t("loading")}</p>
        : requests.isError ? <p role="alert">{toErrorMessage(requests.error)} <Button variant="outline" onClick={() => requests.refetch()}>{t("retry")}</Button></p>
        : !requests.data?.content?.length ? <p className="text-sm text-muted-foreground">{t("noExtensions")}</p>
        : <ul className="space-y-2">{requests.data.content.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
            <div className="min-w-0 space-y-1"><p>{item.customerName} · {t("ticketNumber", { id: item.ticketId })}</p>
              <p className="break-words">{item.extensionReason}</p></div>
            <Button variant="outline" onClick={() => setReviewing(item)}>{t("review")}</Button>
          </li>
        ))}</ul>}
      {(requests.data?.totalPages ?? 0) > 1 && <Pagination zeroBased page={page}
        totalPages={requests.data!.totalPages!} onPageChange={setPage} />}
      {reviewing && <ReviewExtensionDialog item={reviewing} onClose={() => setReviewing(null)} />}
    </section>
  );
}

function ReviewExtensionDialog({ item, onClose }: { item: SessionPtCancellation; onClose: () => void }) {
  const t = useTranslations("ptRebooking");
  const id = useId();
  const [days, setDays] = useState("");
  const [note, setNote] = useState("");
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (approved: boolean) => ticketService.decidePtExtension(item.id, {
      approved, days: approved ? Number(days) : 0, note: note.trim(),
    }),
    onSuccess: async () => {
      await Promise.all([ptCancellationKeys.all, ticketKeys.all].map((queryKey) => client.invalidateQueries({ queryKey })));
      onClose();
    },
  });
  return (
    <Dialog open title={t("review")} onClose={() => !decide.isPending && onClose()}>
      <div className="space-y-4">
        <p className="text-sm">{item.extensionReason}</p>
        <label htmlFor={id} className="block space-y-1 text-sm"><span>{t("days")}</span>
          <Input id={id} type="number" min={1} max={366} step={1} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <label htmlFor={`${id}-note`} className="block space-y-1 text-sm"><span>{t("decisionNote")}</span>
          <Textarea id={`${id}-note`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {decide.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(decide.error)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!note.trim() || !Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 366 || decide.isPending}
            onClick={() => decide.mutate(true)}>{t("approve")}</Button>
          <Button variant="outline" disabled={!note.trim() || decide.isPending} onClick={() => decide.mutate(false)}>{t("reject")}</Button>
        </div>
      </div>
    </Dialog>
  );
}
