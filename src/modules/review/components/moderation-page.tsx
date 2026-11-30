"use client";

import { EyeOff, Flag, ShieldCheck, Star, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/lib/toast-provider";
import type { ReportStatus, Review, ReviewReport, ReviewStatus } from "@/services/review.service";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { Pagination } from "@/shared/components/ui/pagination";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import { toErrorMessage } from "@/shared/utils/error.util";
import { PageHeader } from "@/shared/components/common/page-header";
import {
  useModerateReview,
  useResolveReport,
  useReviewsForModeration,
  useReviewReports,
} from "../hooks/use-review";
import { useTranslations } from "next-intl";

/* Nhãn trạng thái báo cáo ở review.mod.* */

/** UC-071: màn kiểm duyệt review theo báo cáo (Moderator/Admin). */
export function ReviewModerationPage() {
  const t = useTranslations();
  return (
    <div>
      <PageHeader
        title={t("review.modTitle")}
        description={t("review.modSubtitle")}
      />
      <Tabs defaultValue="reviews">
        <TabsList>
          <TabsTrigger value="reviews">{t("review.modAllReviews")}</TabsTrigger>
          <TabsTrigger value="reports">{t("review.modReports")}</TabsTrigger>
        </TabsList>
        <TabsContent value="reviews"><ReviewsPanel /></TabsContent>
        <TabsContent value="reports"><ReportsPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

function ReviewsPanel() {
  const t = useTranslations();
  const [status, setStatus] = useState<ReviewStatus | "ALL">("ALL");
  const [page, setPage] = useState(0);
  const query = useReviewsForModeration(page, status === "ALL" ? undefined : status);
  const reviews = query.data?.content ?? [];

  return (
    <>
      <Select value={status} onValueChange={(value) => { setStatus(value as ReviewStatus | "ALL"); setPage(0); }}>
        <SelectTrigger aria-label={t("review.reviewStatusLabel")} className="w-64 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{t("review.modAllStatuses")}</SelectItem>
          {(["VISIBLE", "HIDDEN", "REMOVED"] as const).map((value) => (
            <SelectItem key={value} value={value}>{t(`review.modReviewStatus.${value}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="mt-5 grid gap-4">
        {query.isLoading ? <LoadingSkeleton /> : query.isError ? (
          <EmptyState title={t("review.modReviewLoadError")} description={toErrorMessage(query.error)} />
        ) : reviews.length ? reviews.map((review) => (
          <article key={review.id} className="rounded-2xl border border-border bg-card p-5">
            <ReviewDetails review={review} />
            {review.status !== "REMOVED" && <ReviewActions review={review} />}
          </article>
        )) : (
          <EmptyState title={t("review.modNoReviews")} description={t("review.modNoReviewsHint")} />
        )}
      </div>
      {query.data && <ModerationPagination page={page} total={query.data.totalPages} onChange={setPage} />}
    </>
  );
}

function ReportsPanel() {
  const t = useTranslations();
  const [status, setStatus] = useState<ReportStatus>("OPEN");
  const [page, setPage] = useState(0);
  const query = useReviewReports(status, page);
  const reports = query.data?.content ?? [];
  return (
    <>
      <Select value={status} onValueChange={(v) => { setStatus(v as ReportStatus); setPage(0); }}>
        <SelectTrigger aria-label={t("review.modReports")} className="w-64 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(["OPEN", "RESOLVED", "DISMISSED"] as ReportStatus[]).map((s) => (
            <SelectItem key={s} value={s}>{t(`review.mod.${s}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="mt-5">
        {query.isLoading ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <EmptyState title={t("review.modLoadError")} description={toErrorMessage(query.error)} />
        ) : !reports.length ? (
          <EmptyState title={t("review.modEmpty")} description={t("review.modEmptyHint")} />
        ) : (
          <div className="grid gap-4">
            {reports.map((rep) => (
              <ReportCard key={rep.id} report={rep} />
            ))}
          </div>
        )}
      </div>
      {query.data && <ModerationPagination page={page} total={query.data.totalPages} onChange={setPage} />}
    </>
  );
}

function ModerationPagination({ page, total = 0, onChange }: {
  page: number;
  total?: number;
  onChange: (page: number) => void;
}) {
  const t = useTranslations("common.pagination");
  return (
    <div className="mt-4">
      {page > 0 && page >= total ? (
        <Button variant="outline" onClick={() => onChange(Math.max(0, total - 1))}>{t("previous")}</Button>
      ) : <Pagination zeroBased page={page} totalPages={total} onPageChange={onChange} />}
    </div>
  );
}

function ReviewDetails({ review }: { review: Review }) {
  const t = useTranslations();
  return (
    <div className="rounded-xl bg-muted/40 p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 break-words text-xs font-black text-muted-foreground">
          {t("review.reviewNumber", { id: review.id })} · {review.customerName} · {review.gymName}{review.ptName ? ` · ${review.ptName}` : ""}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-black text-accent">
          <Star className="size-4 fill-current" />{review.rating}/5
        </span>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{review.comment || t("review.noContent")}</p>
      {review.images?.length ? (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {review.images.map((image, index) => (
            <li key={image.id}>
              <a className="text-sm text-primary underline" href={image.url} target="_blank" rel="noreferrer">
                {t("review.modImage", { index: index + 1 })}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <span className="mt-1 inline-block text-xs font-semibold text-muted-foreground">
        {t("review.reviewStatusLabel")} {t(`review.modReviewStatus.${review.status}`)}
      </span>
    </div>
  );
}

function ReportCard({ report }: { report: ReviewReport }) {
  const t = useTranslations();
  return (
    <article className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-black text-destructive">
          <Flag className="size-4" /> {t("review.reportNumber", { id: report.id })}
          {report.reportedBy ? ` · ${report.reportedBy}` : ""}
        </span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-black">
          {t(`review.mod.${report.status}`)}
        </span>
      </div>
      <p className="my-2 break-words text-sm"><b>{t("review.reasonLabel")}</b> {report.reason}</p>
      <ReviewDetails review={report.review} />
      {report.status === "OPEN" && <ReviewActions review={report.review} reportId={report.id} />}
    </article>
  );
}

function ReviewActions({ review, reportId }: { review: Review; reportId?: number }) {
  const t = useTranslations();
  const { toast } = useToast();
  const moderate = useModerateReview();
  const resolve = useResolveReport();
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState<null | { status: ReviewStatus; label: string }>(null);

  async function applyModeration() {
    if (!confirming) return;
    try {
      await moderate.mutateAsync({ id: review.id, payload: { status: confirming.status, note } });
      if (reportId !== undefined) await resolve.mutateAsync({ id: reportId, note });
      toast({ type: "success", title: t(reportId === undefined ? "review.modSaved" : "review.modDone") });
      setConfirming(null);
    } catch (e) {
      toast({ type: "error", title: t("common.states.failed"), description: toErrorMessage(e) });
    }
  }

  return (
    <>
        <div className="mt-4 flex flex-wrap gap-2">
          {review.status === "VISIBLE" && <Button variant="outline" onClick={() => setConfirming({ status: "HIDDEN", label: t("review.hideReview") })}>
            <EyeOff className="size-4" /> {t("review.hide")}
          </Button>}
          {review.status !== "REMOVED" && <Button variant="destructive" onClick={() => setConfirming({ status: "REMOVED", label: t("review.removeReview") })}>
            <Trash2 className="size-4" /> {t("review.remove")}
          </Button>}
          {(review.status === "HIDDEN" || (review.status === "VISIBLE" && reportId !== undefined)) &&
            <Button onClick={() => setConfirming({ status: "VISIBLE", label: t(review.status === "HIDDEN" ? "review.modRestore" : "review.keepVisible") })}>
              <ShieldCheck className="size-4" /> {t(review.status === "HIDDEN" ? "review.modRestore" : "review.keep")}
            </Button>}
          {reportId !== undefined && <Button
            variant="ghost"
            disabled={resolve.isPending}
            onClick={async () => {
              try {
                await resolve.mutateAsync({ id: reportId, dismiss: true, note });
                toast({ type: "success", title: t("review.dismissed") });
              } catch (e) {
                toast({ type: "error", title: t("common.states.failed"), description: toErrorMessage(e) });
              }
            }}
          >
            <X className="size-4" /> {t("review.dismiss")}
          </Button>}
        </div>

      {confirming && (
        <Dialog open title={confirming.label} onClose={() => setConfirming(null)}>
          <p className="text-sm text-muted-foreground">
            {t("review.applyToReview", { id: review.id })}
          </p>
          <Textarea className="mt-3" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="mt-4 flex gap-2">
            <Button disabled={moderate.isPending || resolve.isPending} onClick={applyModeration}>{t("common.actions.confirm")}</Button>
            <Button variant="outline" onClick={() => setConfirming(null)}>{t("common.actions.cancel")}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
