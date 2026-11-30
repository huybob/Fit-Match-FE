"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { isSampleListing } from "@/modules/review/components/sample-feedback";
import { marketplaceService } from "@/services/marketplace.service";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Button } from "@/shared/components/ui/button";
import {
  DialogRoot, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/shared/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow,
} from "@/shared/components/ui/table";

async function loadRankings(scope: "trainers" | "gyms") {
  const params = { sort: "avgRating,id,desc", size: 100 };
  const profiles = scope === "trainers"
    ? (await marketplaceService.searchPts(params)).content?.map((pt) => ({
      id: pt.id, name: pt.displayName, area: pt.serviceArea, score: pt.averageRating,
      reviews: pt.reviewCount, description: pt.bio,
    }))
    : (await marketplaceService.searchGyms(params)).content?.map((gym) => ({
      id: gym.id, name: gym.gymName, area: gym.city, score: gym.averageRating,
      reviews: gym.reviewCount, description: gym.description,
    }));

  return (profiles ?? []).flatMap(({ id, name, area, score, reviews, description }) => {
    if (!id || !name || !score || !reviews || isSampleListing(description)) return [];
    return [{ id, name, area, score, reviews }];
  }).slice(0, 10);
}

export function RankingsDialog({ scope }: { scope: "trainers" | "gyms" }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("marketplace.rankings");
  const format = useFormatter();
  const query = useQuery({
    queryKey: ["marketplace", "rankings", scope],
    queryFn: () => loadRankings(scope),
    enabled: open,
  });
  const items = query.data ?? [];

  return (
    <DialogRoot open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-10">
          <Trophy aria-hidden="true" className="size-4" /> {t("open")}
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-xl p-4 sm:p-6">
        <DialogHeader className="pe-10">
          <DialogTitle>{t(scope)}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        {query.isPending ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <div className="space-y-3" role="alert">
            <p className="text-sm text-muted-foreground">{t("error")}</p>
            <Button type="button" variant="outline" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          </div>
        ) : items.length ? (
          <TableContainer>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="px-2 sm:px-4">{t("position")}</TableHead>
                  <TableHead scope="col" className="px-2 sm:px-4">{t(scope === "trainers" ? "trainer" : "gym")}</TableHead>
                  <TableHead scope="col" className="px-2 text-end sm:px-4">{t("score")}</TableHead>
                  <TableHead scope="col" className="px-2 text-end sm:px-4">{t("reviews")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="px-2 font-semibold tabular-nums sm:px-4">
                      {items.findIndex((entry) => entry.score === item.score) + 1}
                    </TableCell>
                    <TableCell className="px-2 sm:px-4">
                      <Link href={"/" + scope + "/" + item.id} onClick={() => setOpen(false)}
                        className="font-semibold text-primary hover:underline">
                        {item.name}
                      </Link>
                      {item.area && <span className="block text-xs text-muted-foreground">{item.area}</span>}
                    </TableCell>
                    <TableCell className="px-2 text-end tabular-nums sm:px-4">
                      {format.number(item.score, { maximumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="px-2 text-end tabular-nums sm:px-4">{format.number(item.reviews)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <p className="rounded-xl bg-muted/55 p-4 text-sm text-muted-foreground" role="status">
            {t("empty")}
          </p>
        )}
      </DialogContent>
    </DialogRoot>
  );
}
