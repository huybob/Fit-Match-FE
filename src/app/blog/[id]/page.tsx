"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { SiteLayout } from "@/modules/layout/site-layout";
import { cmsService } from "@/services/cms.service";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { SmartImage } from "@/shared/components/media/smart-image";
import { toErrorMessage } from "@/shared/utils/error.util";

export default function BlogArticleRoute() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const query = useQuery({ queryKey: ["public", "cms", "BLOG"], queryFn: () => cmsService.publicByType("BLOG") });
  const article = query.data?.find((item) => String(item.id) === id);

  return (
    <SiteLayout>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Link href="/blog" className="inline-flex min-h-10 items-center font-semibold text-primary hover:underline">
          {t("blog.back")}
        </Link>
        {query.isLoading ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <EmptyState title={t("common.states.errorTitle")} description={toErrorMessage(query.error)} />
        ) : !article ? (
          <EmptyState title={t("blog.articleMissing")} description={t("blog.articleMissingHint")} />
        ) : (
          <article className="mt-4">
            <h1 className="text-3xl font-black sm:text-4xl">{article.title}</h1>
            {article.imageUrl && (
              <SmartImage src={article.imageUrl} alt="" className="mt-6 aspect-video w-full rounded-2xl object-cover" />
            )}
            <div className="mt-7 space-y-4 leading-relaxed text-foreground">
              {(article.body ?? "").split(/\r?\n\s*\r?\n/).filter((paragraph) => paragraph.trim()).map((paragraph, index) => (
                <p className="whitespace-pre-line" key={index}>{paragraph}</p>
              ))}
            </div>
          </article>
        )}
      </main>
    </SiteLayout>
  );
}

