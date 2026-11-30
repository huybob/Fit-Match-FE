"use client";

import { useState } from "react";
import { AttendanceQrScanner } from "./attendance-qr-scanner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useFormatters } from "@/i18n/use-formatters";
import { ticketService } from "@/services/ticket.service";
import { Dialog } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { TrainingSession } from "@/types/Ticket";
import { vietnamClock } from "../calendar-date.util";
import { gymCalendarKeys, sessionKeys } from "../query-keys";

type AttendanceSession = Pick<TrainingSession,
  "id" | "sessionDate" | "status" | "ptSlotStart" | "checkedInAt" | "checkedOutAt" | "checkedOutBy" | "attendanceStatus">;

export function SessionAttendance({ session, provider }: { session: AttendanceSession; provider?: "gym" | "pt" }) {
  const t = useTranslations("sessionAttendance");
  const fmt = useFormatters();
  const client = useQueryClient();
  const [scanning, setScanning] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const issue = useMutation({
    mutationFn: async () => {
      const qr = await ticketService.issueAttendanceQr(session.id);
      const { toDataURL } = await import("qrcode");
      return { ...qr, image: await toDataURL(qr.code, { width: 256, margin: 3 }) };
    },
  });
  const save = useMutation({
    mutationFn: (action: "checkIn" | "checkOut" | { code: string }) => {
      if (typeof action === "object") return ticketService.confirmAttendanceQr(session.id, action.code);
      if (action === "checkOut") return ticketService.checkOut(session.id);
      return provider ? ticketService.recordProviderCheckIn(session.id) : ticketService.checkIn(session.id);
    },
    onSuccess: () => {
      setScanning(false);
      return Promise.all([
        client.invalidateQueries({ queryKey: sessionKeys.all }),
        client.invalidateQueries({ queryKey: gymCalendarKeys.all }),
      ]);
    },
  });

  const now = vietnamClock();
  const checkedIn = save.data?.checkedInAt ?? session.checkedInAt;
  const checkedOut = save.data?.checkedOutAt ?? session.checkedOutAt;
  const confirmedBy = save.data?.checkedOutBy ?? session.checkedOutBy;
  const activeToday = session.status === "SCHEDULED" && session.sessionDate === now.date;
  const canCheckOut = provider && activeToday && checkedIn && !checkedOut && session.attendanceStatus !== "ABSENT";
  const awaitingStart = Boolean(session.ptSlotStart && now.time.slice(0, 5) < session.ptSlotStart.slice(0, 5));

  if (!activeToday && !checkedIn && !checkedOut) return null;

  return (
    <section className="w-full space-y-2 rounded-lg border border-border bg-background p-3 text-sm" aria-label={t("title")}>
      <p className="font-semibold">{t("title")}</p>
      <div className="space-y-1 text-muted-foreground" role="status">
        {checkedIn && <p>{t("arrivedAt", { time: fmt.dateTime(checkedIn) })}</p>}
        {checkedOut && <p>{t("leftAt", { time: fmt.dateTime(checkedOut) })}</p>}
        {provider && confirmedBy && <p>{t("confirmedBy", { name: confirmedBy })}</p>}
      </div>
      {activeToday && !checkedIn && provider && session.ptSlotStart && (
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate("checkIn")}>
          {t(provider ? "providerCheckIn" : "checkIn")}
        </Button>
      )}
      {activeToday && !checkedIn && session.attendanceStatus !== "ABSENT" && !provider && (
        <Button type="button" size="sm" disabled={issue.isPending} onClick={() => { setQrOpen(true); issue.mutate(); }}>
          {t("showQr")}
        </Button>
      )}
      {activeToday && !checkedIn && session.attendanceStatus !== "ABSENT" && provider === "gym" && (
        <Button type="button" size="sm" variant="outline" onClick={() => { save.reset(); setScanning(true); }}>
          {t("scanQr")}
        </Button>
      )}
      {qrOpen && <Dialog open title={t("showQr")} onClose={() => { setQrOpen(false); issue.reset(); }}>
        <div className="space-y-3">
          {issue.data && !issue.isPending && <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={issue.data.image} alt={t("qrAlt")} width={256} height={256} className="mx-auto rounded bg-white" />
            <p>{t("qrHint", { time: fmt.dateTime(issue.data.expiresAt) })}</p>
            <p className="break-all font-mono text-xs">{issue.data.code}</p>
          </>}
          {issue.isPending && <p role="status">{t("issuingQr")}</p>}
          {issue.isError && <p role="alert" className="text-destructive">{toErrorMessage(issue.error)}</p>}
          <Button variant="outline" disabled={issue.isPending} onClick={() => issue.mutate()}>{t("refreshQr")}</Button>
        </div>
      </Dialog>}
      {scanning && <Dialog open title={t("scanQr")} onClose={() => { if (!save.isPending) setScanning(false); }}>
        <AttendanceQrScanner busy={save.isPending} onConfirm={(code) => save.mutate({ code })} />
        {save.isError && <p role="alert" className="mt-2 text-destructive">{toErrorMessage(save.error)}</p>}
      </Dialog>}
      {canCheckOut && (
        <Button type="button" size="sm" disabled={save.isPending || awaitingStart} onClick={() => save.mutate("checkOut")}>
          {t("checkOut")}
        </Button>
      )}
      {canCheckOut && awaitingStart && <p className="text-muted-foreground">{t("awaitingStart")}</p>}
      {save.isError && !scanning && <p role="alert" className="text-destructive">{toErrorMessage(save.error)}</p>}
    </section>
  );
}
