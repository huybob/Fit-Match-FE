"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ticketService } from "@/services/ticket.service";
import { Button } from "@/shared/components/ui/button";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { Ticket, TrainingSession } from "@/types/Ticket";
import { formatCurrency } from "@/utils/format.util";
import { useToast } from "@/lib/toast-provider";
import { todayIso } from "../calendar-date.util";
import { ptAvailabilityKeys, sessionKeys, ticketKeys } from "../query-keys";
import { DayComposer } from "./day-composer";
import type { PtGridSelection } from "./pt-availability-grid";

export function GymRebooking({ session, ticket, onDone }: { session: TrainingSession; ticket: Ticket; onDone: () => void }) {
  const t = useTranslations("sessionRecords");
  const client = useQueryClient();
  const { toast } = useToast();
  const [date, setDate] = useState("");
  const [picking, setPicking] = useState(false);
  const [selection, setSelection] = useState<PtGridSelection | null>(null);
  const minDate = todayIso();
  const maxDate = ticket.expiresAt?.slice(0, 10);
  const canSubmit = Boolean(date) && date >= minDate && (!maxDate || date <= maxDate);
  const rebook = useMutation({
    mutationFn: () => ticketService.rebookGymCancellation(session.id, {
      date, ptId: selection?.ptProfileId, slotStart: selection?.startTime,
    }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sessionKeys.all }),
        client.invalidateQueries({ queryKey: ticketKeys.all }),
        client.invalidateQueries({ queryKey: ptAvailabilityKeys.all }),
      ]);
      toast({ type: "success", title: t("gymRebooked") });
      onDone();
    },
  });

  return <section className="space-y-2 rounded-lg border border-border p-3">
    {session.gymCancellationReason && <p className="whitespace-pre-wrap text-sm">{t("gymCancelledReason", { reason: session.gymCancellationReason })}</p>}
    {(session.cancelRefundAmount ?? 0) > 0 && (
      <p className="text-sm">{t("gymRefundedExtra", { amount: formatCurrency(session.cancelRefundAmount ?? 0) })}</p>
    )}
    {ticket.status === "ACTIVE" && <div className="space-y-2">
      <p className="text-sm font-medium">{t("gymRebookHint")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm">
          <span>{t("gymRebookDate")}</span>
          <input type="date" className="block rounded-md border border-border bg-background px-2 py-1.5"
            value={date} min={minDate} max={maxDate} onChange={(event) => {
              setDate(event.target.value);
              setSelection(null);
            }} />
        </label>
        {ticket.withPt && <Button type="button" variant="outline" size="sm" disabled={!canSubmit || rebook.isPending}
          onClick={() => setPicking(true)}>{selection ? `${selection.ptName} · ${selection.startTime.slice(0, 5)}` : t("gymRebookSelectPt")}</Button>}
        <Button type="button" size="sm" disabled={!canSubmit || rebook.isPending}
          onClick={() => rebook.mutate()}>{ticket.withPt && !selection ? t("gymRebookSelf") : t("gymRebook")}</Button>
      </div>
    </div>}
    {rebook.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(rebook.error)}</p>}
    {picking && <DayComposer branchId={session.gymBranchId ?? ticket.gymBranchId} date={date} dayIndex={session.dayIndex}
      requiredMinutes={ticket.minutesPerDay} selected={selection} onSelect={(value) => {
        setSelection(value);
        setPicking(false);
      }} onClear={() => setSelection(null)} onClose={() => setPicking(false)} />}
  </section>;
}
