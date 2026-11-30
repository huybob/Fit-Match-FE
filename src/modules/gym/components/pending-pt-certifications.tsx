"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { gymService } from "@/services/gym.service";
import { Button } from "@/shared/components/ui/button";
import { Pagination } from "@/shared/components/ui/pagination";
import { openSecureFile } from "@/shared/utils/secure-file.util";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { PendingPtCertification } from "@/types/Gym";
import { useToast } from "@/lib/toast-provider";

export const pendingPtCertificationsKey = ["gym-pending-pt-certifications"] as const;

export function PendingPtCertifications() {
  const t = useTranslations("certificationReview");
  const common = useTranslations("common.actions");
  const client = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: [...pendingPtCertificationsKey, page],
    queryFn: () => gymService.listPendingPtCerts(page),
  });
  const review = useMutation({
    mutationFn: ({ entry, approved }: { entry: PendingPtCertification; approved: boolean }) =>
      gymService.reviewPtCert(entry.ptId, entry.certificate.id, approved),
    onSuccess: async (_, { entry, approved }) => {
      if (query.data?.content.length === 1 && page > 0) setPage(page - 1);
      await Promise.all([
        client.invalidateQueries({ queryKey: pendingPtCertificationsKey }),
        client.invalidateQueries({ queryKey: ["gym-pt-certs", entry.ptId] }),
      ]);
      toast({ type: "success", title: t(approved ? "APPROVED" : "REJECTED") });
    },
    onError: async () => {
      await client.invalidateQueries({ queryKey: pendingPtCertificationsKey });
    },
  });

  return (
    <section id="pending-certifications" aria-labelledby="pending-certifications-heading"
      className="mb-5 scroll-mt-6 space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 id="pending-certifications-heading" className="font-semibold">
        {t("queueTitle")}{query.data?.totalElements ? ` (${query.data.totalElements})` : ""}
      </h2>
      {query.isPending && <p role="status" className="text-sm text-muted-foreground">{t("loadingQueue")}</p>}
      {query.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">{toErrorMessage(query.error)}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => query.refetch()}>{common("retry")}</Button>
        </div>
      )}
      {query.isSuccess && query.data.content.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("emptyQueue")}</p>
      )}
      {query.isSuccess && query.data.content.length > 0 && (
        <ul className="divide-y divide-border">
          {query.data.content.map((entry) => {
            const { certificate } = entry;
            return (
              <li key={certificate.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 break-words">
                  <p className="font-semibold">{certificate.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {entry.ptName}{certificate.issuingOrganization ? ` · ${certificate.issuingOrganization}` : ""}
                  </p>
                  {(certificate.issueDate || certificate.expiryDate) && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[certificate.issueDate && t("issuedOn", { date: certificate.issueDate }),
                        certificate.expiryDate && t("expiresOn", { date: certificate.expiryDate })].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {review.isError && review.variables?.entry.certificate.id === certificate.id && (
                    <p role="alert" className="mt-1 text-sm text-destructive">{toErrorMessage(review.error)}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {certificate.credentialUrl && (
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      void openSecureFile(certificate.credentialUrl!).catch((error) =>
                        toast({ type: "error", title: toErrorMessage(error) }));
                    }}>{t("viewFile")}</Button>
                  )}
                  <Button type="button" size="sm" disabled={review.isPending}
                    onClick={() => review.mutate({ entry, approved: true })}>{t("approve")}</Button>
                  <Button type="button" size="sm" variant="outline" disabled={review.isPending}
                    onClick={() => review.mutate({ entry, approved: false })}>{t("reject")}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {query.data && (query.data.totalPages > 1 || page > 0) && (
        <Pagination zeroBased page={page} totalPages={Math.max(1, query.data.totalPages)} onPageChange={setPage} />
      )}
    </section>
  );
}
