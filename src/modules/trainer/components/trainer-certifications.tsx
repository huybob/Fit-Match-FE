"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Award, Plus } from "lucide-react";
import { trainerService } from "@/services/trainer.service";
import type { CertificationReviewStatus } from "@/types/Trainer";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { FileUpload } from "@/shared/components/common/file-upload";
import { cn } from "@/shared/utils/cn.util";
import { toErrorMessage } from "@/shared/utils/error.util";

export function CertificationReviewBadge({ status = "APPROVED" }: { status?: CertificationReviewStatus }) {
  const t = useTranslations("certificationReview");
  return <Badge variant="outline" className={cn(
    status === "PENDING" && "border-warning/40 bg-warning-muted",
    status === "APPROVED" && "border-success/40 bg-success-muted",
    status === "REJECTED" && "border-destructive/40 bg-destructive/10",
  )}>{t(status)}</Badge>;
}

export function TrainerCertifications() {
  const t = useTranslations();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const invalidDates = Boolean(issueDate && expiryDate && expiryDate < issueDate);
  const [file, setFile] = useState("");
  const query = useQuery({ queryKey: ["pt-my-certs"], queryFn: trainerService.listCertifications });
  const submit = useMutation({
    mutationFn: () => trainerService.submitCertification({
      name: name.trim(),
      issuingOrganization: organization.trim() || undefined,
      issueDate: issueDate || undefined,
      expiryDate: expiryDate || undefined,
      credentialUrl: file,
    }),
    onSuccess: () => {
      setOpen(false);
      setName("");
      setOrganization("");
      setIssueDate("");
      setExpiryDate("");
      setFile("");
      return client.invalidateQueries({ queryKey: ["pt-my-certs"] });
    },
  });

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Award aria-hidden="true" className="size-4 text-primary" />{t("trainer.profile.certs")}
        </h2>
        {!open && (
          <Button type="button" variant="outline" size="sm" onClick={() => { submit.reset(); setOpen(true); }}>
            <Plus aria-hidden="true" className="size-4" />{t("certificationReview.add")}
          </Button>
        )}
      </div>
      {query.isPending && <p role="status" className="text-sm text-muted-foreground">{t("sessionRecords.loading")}</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(query.error)}</p>}
      {query.isSuccess && query.data.length === 0 && !open && (
        <p className="text-sm text-muted-foreground">{t("certificationReview.empty")}</p>
      )}
      {query.data?.map((cert) => (
        <div key={cert.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3">
          <div className="min-w-0 break-words">
            <p className="text-sm font-semibold">{cert.name}</p>
            {cert.issuingOrganization && <p className="text-xs text-muted-foreground">{cert.issuingOrganization}</p>}
          </div>
          <CertificationReviewBadge status={cert.reviewStatus} />
        </div>
      ))}
      {open && (
        <form className="space-y-3 border-t border-border pt-3" onSubmit={(event) => { event.preventDefault(); if (name.trim() && file && !invalidDates && !submit.isPending) submit.mutate(); }}>
          <label className="block space-y-1 text-sm font-medium">
            <span>{t("gym.trainers.certNameLabel")}</span>
            <Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>{t("gym.trainers.certOrgLabel")}</span>
            <Input maxLength={200} value={organization} onChange={(event) => setOrganization(event.target.value)} />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block space-y-1 text-sm font-medium">
              <span>{t("gym.trainers.issueDate")}</span>
              <Input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>{t("gym.trainers.expiryDate")}</span>
              <Input type="date" min={issueDate || undefined} value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)}
                aria-invalid={invalidDates} aria-describedby={invalidDates ? "trainer-certificate-dates" : undefined} />
            </label>
          </div>
          {invalidDates && <p id="trainer-certificate-dates" role="alert" className="text-xs text-destructive">{t("gym.trainers.certDateRange")}</p>}
          <FileUpload value={file} onChange={setFile} folder="documents" label={t("gym.trainers.uploadCert")} disabled={submit.isPending} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={!name.trim() || !file || invalidDates || submit.isPending}>{t("certificationReview.submit")}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)} disabled={submit.isPending}>{t("common.actions.cancel")}</Button>
          </div>
          {submit.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(submit.error)}</p>}
        </form>
      )}
      {submit.isSuccess && !open && <p role="status" className="text-sm text-success">{t("certificationReview.submitted")}</p>}
    </section>
  );
}
