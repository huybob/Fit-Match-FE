import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/modules/layout/legal-page";

export default async function TermsPage() {
  const t = await getTranslations("legal.terms");

  return (
    <LegalPage
      title={t("title")}
      sections={[
        { title: t("accountTitle"), text: t("accountText") },
        { title: t("bookingTitle"), text: t("bookingText") },
        { title: t("cancellationTitle"), text: t("cancellationText") },
      ]}
    />
  );
}
