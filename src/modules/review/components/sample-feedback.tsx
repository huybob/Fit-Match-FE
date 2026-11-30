"use client";

import { useTranslations } from "next-intl";

export function isSampleListing(description?: string | null) {
  return Boolean(description?.startsWith("Nội dung mẫu.")
    || description?.endsWith("Hồ sơ hư cấu và ảnh minh họa.")
    || description?.endsWith("Hồ sơ demo, ảnh không phải của một chi nhánh thật.")
    || description?.startsWith("Gói minh họa cho "));
}

export function SampleFeedback({ scope }: { scope: "gym" | "pt" }) {
  const t = useTranslations("marketplace");
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-5">
      <h2 className="text-xl font-black">{t("sampleReviewsTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("sampleReviewsNote")}</p>
      <blockquote className="mt-4 rounded-xl bg-muted/50 p-4">
        <p className="font-semibold">{scope === "gym" ? "Mai Anh" : "Quang Minh"} <span className="ms-2 text-primary">4/5</span></p>
        <p className="mt-2 text-sm leading-relaxed">{t(scope === "gym" ? "sampleGymReview" : "samplePtReview")}</p>
      </blockquote>
    </section>
  );
}
