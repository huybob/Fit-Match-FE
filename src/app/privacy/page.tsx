import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/modules/layout/legal-page";

export default async function PrivacyPage() {
  const t = await getTranslations("legal.privacy");

  return (
    <LegalPage
      title={t("title")}
      sections={[
        { title: t("accountTitle"), text: t("accountText") },
        { title: t("serviceTitle"), text: t("serviceText") },
        { title: t("choicesTitle"), text: t("choicesText") },
      ]}
    />
  );
}
