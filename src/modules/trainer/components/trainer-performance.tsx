"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { PtPerformanceStats } from "@/modules/gym/components/pt-performance-stats";
import { gymService } from "@/services/gym.service";
import { toErrorMessage } from "@/shared/utils/error.util";

export function TrainerPerformance() {
  const t = useTranslations("gym.ptOps");
  const performance = useQuery({ queryKey: ["pt-performance", "me"], queryFn: gymService.getMyPtPerformance });

  return (
    <section className="mb-6 space-y-3">
      <h1 className="text-xl font-bold">{t("performanceHeading")}</h1>
      {performance.isPending && <p role="status">{t("performanceLoading")}</p>}
      {performance.isError && <p role="alert" className="text-destructive">{toErrorMessage(performance.error)}</p>}
      {performance.data && <PtPerformanceStats performance={performance.data} />}
    </section>
  );
}
