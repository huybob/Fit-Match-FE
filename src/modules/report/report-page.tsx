"use client";

import { formatCurrency } from "@/utils/format.util";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { reportService, type OperationalReport } from "@/services/report.service";
import { PageHeader } from "@/shared/components/common/page-header";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Button } from "@/shared/components/ui/button";
import { toErrorMessage } from "@/shared/utils/error.util";
import { downloadCsv } from "@/shared/utils/csv.util";
import { CalendarDays, ChartNoAxesCombined, Download, Wallet } from "lucide-react";
import { DatePicker } from "@/shared/components/ui/date-picker";
import { useTranslations } from "next-intl";
import { ReportBarChart } from "./report-charts";
import { todayIso } from "@/modules/ticket/calendar-date.util";

// F-28: dùng formatter chung — hết copy-paste Intl.NumberFormat.
const money = (v?: number) => formatCurrency(v ?? 0);

/* Nhãn trạng thái vé dùng chung ở common.ticketStatus.* */

function firstOfMonth() {
  return `${todayIso().slice(0, 7)}-01`;
}

/** UC-076: màn báo cáo vận hành & tài chính (admin/finance toàn nền tảng, hoặc gym). */
export function ReportPage({ scope }: { scope: "admin" | "gym" }) {
  const t = useTranslations();
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayIso());
  const [applied, setApplied] = useState(() => ({ from: firstOfMonth(), to: todayIso() }));
  const invalidRange = !from || !to || from > to;

  const query = useQuery({
    queryKey: ["report", scope, applied.from, applied.to],
    queryFn: () =>
      scope === "admin"
        ? reportService.platform(applied.from, applied.to)
        : reportService.gym(applied.from, applied.to),
  });
  const r = query.data;

  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader
        title={t(scope === "admin" ? "reportPage.platformTitle" : "reportPage.gymTitle")}
        icon={scope === "admin" ? <ChartNoAxesCombined className="size-5" /> : <Wallet className="size-5" />}
      />

      <div className="mb-6 grid grid-cols-2 items-end gap-3 rounded-2xl border border-border bg-card p-4 sm:flex sm:flex-wrap sm:px-5">
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          {t("reportPage.fromDate")}
          <DatePicker value={from} onChange={(v) => setFrom(v ?? "")} aria-label={t("reportPage.fromDate")}
            className="min-w-0 w-full px-2.5 sm:w-40 sm:px-3.5" />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          {t("reportPage.toDate")}
          <DatePicker value={to} onChange={(v) => setTo(v ?? "")} aria-label={t("reportPage.toDate")}
            className="min-w-0 w-full px-2.5 sm:w-40 sm:px-3.5" />
        </label>
        <Button disabled={invalidRange || query.isFetching} onClick={() => setApplied({ from, to })}>
          <CalendarDays className="size-4" /> {t("reportPage.view")}
        </Button>
        {/* E-12: xuất CSV báo cáo đang xem (client-side, BOM UTF-8 cho Excel) */}
        {r && (
          <Button
            variant="outline"
            className="gap-2 sm:ml-auto"
            onClick={() =>
              downloadCsv(
                `bao-cao-${scope}-${applied.from}_${applied.to}`,
                [t("reportPage.metric"), t("common.table.value")],
                [
                  [t("reportPage.fromDate"), applied.from],
                  [t("reportPage.toDate"), applied.to],
                  [t("reportPage.totalBookings"), r.totalBookings],
                  ...Object.entries(r.bookingsByStatus ?? {}).map(
                    ([k, v]) => [t("reportPage.bookingPrefix", { status: t(`common.ticketStatus.${k}` as never) }), v] as [string, number],
                  ),
                  [t("reportPage.collected"), r.grossHeld],
                  [t("reportPage.released"), r.releasedNet],
                  [t("reportPage.commission"), r.commission],
                  [t("reportPage.refunded"), r.refunded],
                  [t("reportPage.totalDisputes"), r.totalDisputes],
                  ...Object.entries(r.disputesByStatus ?? {}).map(
                    ([k, v]) => [t("reportPage.disputePrefix", { status: t(`dispute.status.${k}` as never) }), v] as [string, number],
                  ),
                ],
              )
            }
          >
            <Download className="size-4" /> {t("reportPage.exportCsv")}
          </Button>
        )}
        {invalidRange && <p role="alert" className="col-span-2 w-full text-sm text-destructive">{t("reportPage.invalidRange")}</p>}
      </div>

      {query.isLoading ? (
        <LoadingSkeleton />
      ) : query.isError || !r ? (
        <EmptyState title={t("reportPage.loadError")} description={toErrorMessage(query.error)} />
      ) : (
        <ReportBody report={r} showWallet={scope === "gym"} />
      )}
    </div>
  );
}

function ReportBody({ report: r, showWallet }: { report: OperationalReport; showWallet: boolean }) {
  const t = useTranslations();
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat label={t("reportPage.collected")} value={money(r.grossHeld)} featured />
        <Stat label={t("reportPage.totalBookings")} value={String(r.totalBookings ?? 0)} />
        <Stat label={t("reportPage.released")} value={money(r.releasedNet)} />
        <Stat label={t("reportPage.commission")} value={money(r.commission)} />
        <Stat label={t("reportPage.refunded")} value={money(r.refunded)} />
        <Stat label={t("reportPage.totalDisputes")} value={String(r.totalDisputes ?? 0)} />
      </div>

      {showWallet && (
        <div>
          <h2 className="mb-3 text-base font-semibold">{t("reportPage.walletNow")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t("wallet.available")} value={money(r.walletAvailable)} featured />
            <Stat label={t("reportPage.held")} value={money(r.walletHeld)} />
            <Stat label={t("wallet.pending")} value={money(r.walletPending)} />
            <Stat label={t("reportPage.frozen")} value={money(r.walletFrozen)} />
          </div>
        </div>
      )}

      {/*
        Chart cho màn báo cáo: bảng số cho biết giá trị, nhưng không cho biết
        TƯƠNG QUAN — nhìn cột mới thấy ngay vé huỷ đang chiếm bao nhiêu so với vé
        dùng hết, hay hoa hồng nhỏ thế nào bên cạnh tiền đã thu. Vẫn in số nguyên
        bên phải mỗi cột nên không mất gì so với bảng cũ.
      */}
      <ReportBarChart
        title={t("reportPage.cashFlow")}
        format={money}
        data={[
          { key: "grossHeld", label: t("reportPage.collected"), value: r.grossHeld ?? 0 },
          { key: "releasedNet", label: t("reportPage.released"), value: r.releasedNet ?? 0 },
          { key: "commission", label: t("reportPage.commission"), value: r.commission ?? 0 },
          { key: "refunded", label: t("reportPage.refunded"), value: r.refunded ?? 0 },
        ]}
      />

      <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
      <ReportBarChart
        title={t("reportPage.bookingsByStatus")}
        data={Object.entries(r.bookingsByStatus ?? {}).map(([key, value]) => ({
          key,
          label: t(`common.ticketStatus.${key}` as never),
          value,
        }))}
      />

      <ReportBarChart
        title={t("reportPage.disputesByStatus")}
        data={Object.entries(r.disputesByStatus ?? {}).map(([key, value]) => ({
          key,
          label: t.has(`dispute.status.${key}` as never) ? t(`dispute.status.${key}` as never) : key,
          value,
        }))}
      />
      </div>
    </div>
  );
}

function Stat({ label, value, featured = false }: { label: string; value: string; featured?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${featured ? "border-primary/30 bg-primary/10" : "border-border bg-card"}`}>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 break-words text-2xl font-bold tracking-tight tabular-nums">{value}</p>
    </div>
  );
}
