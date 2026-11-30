"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ptAddonService } from "@/services/session-pt-addon.service";
import type { Ticket, TrainingSession } from "@/types/Ticket";
import { Button } from "@/shared/components/ui/button";
import { toErrorMessage } from "@/shared/utils/error.util";
import { formatCurrency } from "@/utils/format.util";
import { DayComposer } from "./day-composer";
import type { PtGridSelection } from "./pt-availability-grid";
import { todayIso } from "../calendar-date.util";
import { ptAvailabilityKeys, sessionKeys, ticketKeys } from "../query-keys";
import { useSetSessionPt } from "../hooks/use-ticket";

export function SessionPtAddon({ session, ticket }: { session: TrainingSession; ticket: Ticket }) {
  const t = useTranslations("ptAddon");
  const extending = Boolean(ticket.withPt && session.ptProfileId && session.ptSlotEnd);
  const baseMinutes = ticket.minutesPerDay ?? 60;
  const eligible = ticket.status === "ACTIVE" && session.status === "SCHEDULED" && session.sessionDate > todayIso();
  const canAdd = eligible && (!ticket.withPt || extending);
  const client = useQueryClient();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<PtGridSelection | null>(null);
  const [extraBlocks, setExtraBlocks] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const key = useRef("");
  const applied = useRef(0);
  const setPt = useSetSessionPt();
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["pt-addons", session.id] });
    client.invalidateQueries({ queryKey: ticketKeys.all });
    client.invalidateQueries({ queryKey: sessionKeys.all });
    client.invalidateQueries({ queryKey: ptAvailabilityKeys.all });
    client.invalidateQueries({ queryKey: ["pt-schedule"] });
  };
  const query = useQuery({
    queryKey: ["pt-addons", session.id], queryFn: () => ptAddonService.list(session.id),
    refetchInterval: q => q.state.data?.some(a => a.status === "PENDING_PAYMENT") ? 5000 : false,
  });
  const current = query.data?.find(a => a.status === "PENDING_PAYMENT");
  const latestApplied = query.data?.find(a => a.status === "APPLIED");
  const needsReview = query.data?.find(a => a.paymentNeedsReview && a.status !== "APPLIED");
  useEffect(() => {
    if (latestApplied && latestApplied.id !== applied.current) {
      applied.current = latestApplied.id;
      client.invalidateQueries({ queryKey: sessionKeys.all });
      client.invalidateQueries({ queryKey: ticketKeys.all });
      client.invalidateQueries({ queryKey: ptAvailabilityKeys.all });
    }
  }, [latestApplied, client]);
  useEffect(() => {
    if (!current) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((new Date(`${current.holdExpiresAt}+07:00`).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [current]);
  const selection = extending && extraBlocks && session.ptProfileId && session.ptSlotEnd
    ? { ptId: session.ptProfileId, slotStart: session.ptSlotEnd, extraBlocks }
    : picked ? { ptId: picked.ptProfileId, slotStart: picked.startTime } : null;
  const quote = useQuery({
    queryKey: ["pt-addon-quote", session.id, selection],
    queryFn: () => ptAddonService.quote(session.id, selection!),
    enabled: canAdd && Boolean(selection) && (extending || !session.ptAddonPaid),
    staleTime: 0,
  });
  const create = useMutation({
    mutationFn: () => ptAddonService.create(session.id, { ...selection!, expectedAmount: quote.data!.amount }, key.current),
    onSuccess: () => { setPicked(null); setExtraBlocks(0); refresh(); },
    onError: () => {
      client.invalidateQueries({ queryKey: ["pt-addon-quote", session.id] });
      client.invalidateQueries({ queryKey: ptAvailabilityKeys.all });
    },
  });
  const cancel = useMutation({ mutationFn: () => ptAddonService.cancel(current!.id), onSuccess: refresh });
  if (!canAdd && !current && !needsReview) return null;
  const error = query.error || quote.error || create.error || cancel.error || setPt.error;
  return <section className="space-y-3 rounded-xl border border-border p-3">
    <p className="font-semibold">{t(!canAdd ? "paymentStatus" : extending ? "extraTitle" : session.ptAddonPaid ? "change" : "title")}</p>
    {query.isLoading ? <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{toErrorMessage(error)}</p> : null}
    {needsReview ? <p role="status" className="rounded-lg bg-warning-muted p-2 text-sm text-warning">
      {t("review", { id: needsReview.id, ref: needsReview.paymentOrder?.refCode ?? "" })}
    </p> : null}
    {current ? <div className="space-y-2">
      <p className="text-sm">{seconds > 0 ? t("holdLeft", { minutes: Math.floor(seconds / 60), seconds: String(seconds % 60).padStart(2, "0") }) : t("holdExpired")}</p>
      <p>{formatCurrency(current.amount)} · {t("reference", { ref: current.paymentOrder?.refCode ?? "" })}</p>
      {canAdd && seconds > 0 && current.paymentOrder?.status === "PENDING" && current.paymentOrder.qrContent ?
        // eslint-disable-next-line @next/next/no-img-element
        <img src={current.paymentOrder.qrContent} alt={t("qrAlt")} className="mx-auto w-48 rounded-xl bg-white p-2" /> : null}
      <p className="text-xs text-muted-foreground">{t(current.extraBlocks || current.extraHours ? "extraPayHint" : "hint")}</p>
      <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t("close")}</Button>
    </div> : canAdd ? <>
      {query.isError ? <Button variant="outline" size="sm" onClick={() => query.refetch()}>{t("retry")}</Button> : null}
      {extending ? <>
        <p className="text-xs text-muted-foreground">{t("extraHint", { time: session.ptSlotEnd?.slice(0, 5) ?? "", minutes: baseMinutes })}</p>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t("extraDuration")}</span>
          <select className="min-h-11 rounded-md border border-border bg-background p-1.5" value={extraBlocks}
            disabled={query.isLoading || query.isError || create.isPending} onChange={(event) => {
              key.current = crypto.randomUUID();
              setExtraBlocks(Number(event.target.value));
            }}>
            <option value={0}>{t("extraChoose")}</option>
            {[1, 2, 3, 4].map((blocks) => (
              <option key={blocks} value={blocks}>{t("extraBlockOption", { blocks, minutes: blocks * baseMinutes })}</option>
            ))}
          </select>
        </label>
        {extraBlocks > 0 && <div className="flex flex-wrap items-center gap-2">
          {quote.isLoading && <p role="status" className="text-sm">{t("quoting")}</p>}
          {quote.data && !quote.isError && <p className="text-sm">{t("quote", { amount: formatCurrency(quote.data.amount) })}</p>}
          <Button type="button" size="sm" disabled={!quote.data || quote.isError || quote.isFetching || create.isPending}
            onClick={() => create.mutate()}>{t("reserve")}</Button>
        </div>}
      </> : <Button variant="outline" size="sm" disabled={query.isLoading || query.isError} onClick={() => setPicking(true)}>{t("pick")}</Button>}
      {picked ? <div className="space-y-2">
        <p className="text-sm">{picked.ptName} · {picked.startTime.slice(0, 5)}–{picked.endTime.slice(0, 5)}</p>
        {!session.ptAddonPaid ? <p className="text-sm">{quote.isLoading ? t("quoting") : quote.data ? t("quote", { amount: formatCurrency(quote.data.amount) }) : ""}</p> : null}
        <Button size="sm" disabled={create.isPending || setPt.isPending || (!session.ptAddonPaid && !quote.data)} onClick={() => {
          if (session.ptAddonPaid) setPt.mutate({ sessionId: session.id, ...selection! }, { onSuccess: () => { setPicked(null); refresh(); } });
          else create.mutate();
        }}>{session.ptAddonPaid ? t("confirm") : t("reserve")}</Button>
      </div> : null}
      {!extending && <p className="text-xs text-muted-foreground">{t("policy")}</p>}
    </> : null}
    {canAdd && picking ? <DayComposer branchId={session.gymBranchId ?? ticket.gymBranchId} date={session.sessionDate} dayIndex={session.dayIndex}
      requiredMinutes={ticket.minutesPerDay} selected={picked} onSelect={value => {
        key.current = crypto.randomUUID(); setPicked(value); setPicking(false);
      }} onClear={() => setPicked(null)} onClose={() => setPicking(false)} /> : null}
  </section>;
}
