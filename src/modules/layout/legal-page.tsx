import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "./site-layout";

interface LegalPageProps {
  title: string;
  sections: { title: string; text: string }[];
}

export async function LegalPage({ title, sections }: LegalPageProps) {
  const t = await getTranslations("site");

  return (
    <SiteLayout>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-black">{title}</h1>
        <div className="mt-8 space-y-7">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-bold">{section.title}</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{section.text}</p>
            </section>
          ))}
        </div>
        <Link href="/faq" className="mt-8 inline-block font-medium text-primary underline">
          {t("support")}
        </Link>
      </main>
    </SiteLayout>
  );
}
