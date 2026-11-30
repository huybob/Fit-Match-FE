"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useAuthStore } from "@/modules/auth/auth.store";
import { useFormatters } from "@/i18n/use-formatters";
import { useToast } from "@/lib/toast-provider";
import { ticketService } from "@/services/ticket.service";

import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { Pagination } from "@/shared/components/ui/pagination";
import { Textarea } from "@/shared/components/ui/textarea";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { RefundMode, Ticket, TicketRefund } from "@/types/Ticket";
import { formatCurrency } from "@/utils/format.util";
import { ticketKeys } from "../query-keys";
import { PtExtensionRequests } from "./pt-session-actions";

const REFUND_STATES = ["PENDING", "APPROVED", "EXECUTED", "REJECTED"] as const;

export function RequestTicketRefundDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const t = useTranslations("ticketRefunds");
  const fieldId = useId();
  const [reason, setReason] = useState("");
  const client = useQueryClient();
  const { toast } = useToast();
  const requestRefund = useMutation({
    mutationFn: () => ticketService.requestRefund(ticket.id, reason.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ticketKeys.all });
      toast({ type: "success", title: t("submitted") });
      onClose();
    },
  });

  function submitRefundRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim() && !requestRefund.isPending) requestRefund.mutate();
  }

  return (
    <Dialog open title={t("request")} onClose={() => !requestRefund.isPending && onClose()}>
      <form className="space-y-4" onSubmit={submitRefundRequest}>
        <p className="text-sm font-medium">{ticket.ticketTypeName}</p>
        <p className="text-sm text-muted-foreground">{t("requestHelp")}</p>
        <label className="block space-y-1 text-sm font-medium" htmlFor={fieldId}>
          <span>{t("reason")}</span>
          <Textarea id={fieldId} value={reason} maxLength={1000} required rows={3}
            onChange={(event) => setReason(event.target.value)} />
        </label>
        {requestRefund.isError && (
          <p role="alert" className="text-sm text-destructive">{toErrorMessage(requestRefund.error)}</p>
        )}
        <Button className="min-h-11 w-full sm:w-auto" disabled={!reason.trim() || requestRefund.isPending}>
          {requestRefund.isPending ? t("saving") : t("send")}
        </Button>
      </form>
    </Dialog>
  );
}

export function TicketRefundList({ scope }: { scope: "admin" | "customer" }) {
  const t = useTranslations("ticketRefunds");
  const fmt = useFormatters();
  const viewer = useAuthStore((state) => state.user);
  const admin = scope === "admin";
  const canRead = admin
    ? viewer?.role === "ROLE_ADMIN" || viewer?.role === "ROLE_FINANCE_ADMIN"
    : viewer?.role === "ROLE_CUSTOMER";
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<TicketRefund["status"] | "">("PENDING");
  const [reviewing, setReviewing] = useState<TicketRefund | null>(null);
  const query = useQuery({
    queryKey: [...ticketKeys.refunds(), scope, viewer?.id, page, admin ? filter : null],
    queryFn: () => admin
      ? ticketService.adminRefunds({ page, size: 20, status: filter || undefined })
      : ticketService.myRefunds({ page, size: 20 }),
    enabled: canRead,
  });

  return (
    <section className={admin ? "min-w-0 space-y-4 p-4 sm:p-6" : "min-w-0 space-y-4"}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t(admin ? "queue" : "history")}</h1>
        {admin ? (
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {t("filter")}
            <select className="min-h-11 rounded-lg border border-border bg-background px-3"
              value={filter}
              onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(0); }}>
              <option value="">{t("all")}</option>
              {REFUND_STATES.map((status) => <option key={status} value={status}>{t(`status.${status}`)}</option>)}
            </select>
          </label>
        ) : (
          <Button asChild variant="outline"><Link href="/profile/tickets">{t("backToTickets")}</Link></Button>
        )}
      </header>
      {query.isLoading ? (
        <LoadingSkeleton />
      ) : query.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>{toErrorMessage(query.error)}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>{t("retry")}</Button>
        </div>
      ) : !query.data?.content?.length ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {query.data.content.map((refund) => (
            <li key={refund.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div className="min-w-0 flex-1 space-y-1 break-words">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{refund.ticketTypeName || t("ticketNumber", { id: refund.ticketId ?? refund.id })}</h2>
                  <Badge variant="outline">{t(`status.${refund.status}`)}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {fmt.dateTime(refund.createdAt)}{admin && refund.requestedBy ? ` · ${refund.requestedBy}` : ""}
                </p>
                {refund.reason && <p className="whitespace-pre-wrap text-sm">{refund.reason}</p>}
                {refund.decisionNote && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{t("decisionNote")}: {refund.decisionNote}</p>}
                {refund.status === "EXECUTED" && <p className="text-sm font-semibold">{t("credited", { amount: formatCurrency(refund.amount) })}</p>}
              </div>
              {admin && refund.status === "PENDING" && (
                <Button className="min-h-11" size="sm" variant="outline" onClick={() => setReviewing(refund)}>{t("review")}</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {(query.data?.totalPages ?? 0) > 1 && (
        <Pagination zeroBased page={page} totalPages={query.data!.totalPages!} onPageChange={setPage} />
      )}
      {reviewing && <ReviewTicketRefundDialog refund={reviewing} onClose={() => setReviewing(null)} />}
      {admin && canRead && <PtExtensionRequests />}
    </section>
  );
}

function ReviewTicketRefundDialog({ refund, onClose }: { refund: TicketRefund; onClose: () => void }) {
  const t = useTranslations("ticketRefunds");
  const fieldId = useId();
  const [note, setNote] = useState("");
  const { toast } = useToast();
  const client = useQueryClient();
  const preview = useQuery({
    queryKey: [...ticketKeys.refunds(), "preview", refund.id],
    queryFn: () => ticketService.adminRefundPreview(refund.id),
  });
  const decideRefund = useMutation({
    mutationFn: (decision: RefundMode | "REJECT") => decision === "REJECT"
      ? ticketService.adminRejectRefund(refund.id, note.trim())
      : ticketService.adminApproveRefund(refund.id, decision, note.trim() || undefined),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ticketKeys.all });
      toast({ type: "success", title: t("saved") });
      onClose();
    },
  });
  const quote = preview.data;

  return (
    <Dialog open title={t("review")} onClose={() => !decideRefund.isPending && onClose()}>
      <div className="space-y-4">
        {preview.isLoading ? (
          <LoadingSkeleton />
        ) : preview.isError ? (
          <p role="alert" className="text-sm text-destructive">{toErrorMessage(preview.error)}</p>
        ) : quote ? (
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-lg border border-border p-3 text-sm">
            <dt>{t("customer")}</dt><dd className="max-w-44 break-words text-right font-medium">{quote.customerName}</dd>
            <dt>{t("paid")}</dt><dd className="text-right font-medium">{formatCurrency(quote.paidAmount)}</dd>
            <dt>{t("daysUsed")}</dt><dd className="text-right">{quote.elapsedDays} / {quote.dayCount}</dd>
            <dt>{t("toCancel")}</dt><dd className="text-right">{quote.futureSessionsToCancel}</dd>
            {!quote.fullRefundOnly && <><dt>{t("retained")}</dt><dd className="text-right">{formatCurrency(quote.retained)}</dd></>}
          </dl>
        ) : null}
        <label htmlFor={fieldId} className="block space-y-1 text-sm font-medium">
          <span>{t("noteRequiredToReject")}</span>
          <Textarea id={fieldId} value={note} maxLength={500} rows={3}
            onChange={(event) => setNote(event.target.value)} />
        </label>
        {decideRefund.isError && (
          <p role="alert" className="text-sm text-destructive">{toErrorMessage(decideRefund.error)}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {quote && (
            <>
              <Button className="min-h-11" disabled={decideRefund.isPending} onClick={() => decideRefund.mutate("FULL")}>
                {t("approveFull", { amount: formatCurrency(quote.fullRefund) })}
              </Button>
              {!quote.fullRefundOnly && (
                <Button className="min-h-11" variant="outline" disabled={decideRefund.isPending}
                  onClick={() => decideRefund.mutate("PARTIAL_ELAPSED")}>
                  {t("approvePartial", { amount: formatCurrency(quote.partialRefund) })}
                </Button>
              )}
            </>
          )}
          <Button className="min-h-11" variant="outline" disabled={!note.trim() || decideRefund.isPending}
            onClick={() => decideRefund.mutate("REJECT")}>
            {t("reject")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
