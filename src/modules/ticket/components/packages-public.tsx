"use client";

import Link from "next/link";
import { FormEvent, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { isSampleListing } from "@/modules/review/components/sample-feedback";
import { useTranslations } from "next-intl";
import { useFormatters } from "@/i18n/use-formatters";
import { Building2, CalendarDays, MapPin, Sparkles } from "lucide-react";
import { SiteLayout } from "@/modules/layout/site-layout";
import { ticketService } from "@/services/ticket.service";
import { groupClassService, type GroupClass } from "@/services/group-class.service";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import {
  ResultCard,
  ResultCardExcerpt,
  ResultCardMeta,
} from "@/shared/components/common/result-card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Pagination } from "@/shared/components/ui/pagination";
import { SearchInput } from "@/shared/components/ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  PRICE_RANGES,
  VN_CITIES,
  findPriceRange,
  maxPriceParam,
  minPriceParam,
  type PriceRangeValue,
} from "@/shared/constants/vn-locations";
import { toErrorMessage } from "@/shared/utils/error.util";
import { formatCurrency } from "@/utils/format.util";
import type { MarketplaceTicketType } from "@/types/Ticket";
import { fromIsoDate } from "../calendar-date.util";
import { GroupSeatBooking } from "./group-classes";

/** Bội của 6 để hàng cuối không lẻ ở cả lưới 2 lẫn 3 cột. */
const PAGE_SIZE_OPTIONS = [12, 24, 48];

/** PRICE_RANGES mang label tiếng Việt cứng — trang này dịch nên map sang khoá. */
const PRICE_LABEL_KEYS = {
  all: "marketplace.allPrices",
  under1m: "marketplace.priceUnder1m",
  m1to3: "marketplace.price1to3m",
  m3to10: "marketplace.price3to10m",
  over10: "marketplace.priceOver10m",
} as const satisfies Record<PriceRangeValue, string>;

const SORT_OPTIONS = [
  { value: "id,desc", labelKey: "marketplace.sortDefault" },
  { value: "price,asc", labelKey: "marketplace.sortPriceAsc" },
  { value: "price,desc", labelKey: "marketplace.sortPriceDesc" },
  { value: "dayCount,desc", labelKey: "packages.sortMostDays" },
] as const;

/**
 * Trang duyệt VÉ đang bán trên toàn sàn.
 *
 * Vé ngày, vé gói và lớp nhóm dùng chung bộ lọc, sắp xếp và phân trang.
 */
export function PackagesPublicPage() {
  const t = useTranslations();

  const [keyword, setKeyword] = useState("");
  // Cùng quy ước trang Phòng gym: dropdown áp dụng ngay, chỉ từ khoá chờ submit.
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [city, setCity] = useState("all");
  const [district, setDistrict] = useState("all");
  const [branch, setBranch] = useState("all");
  const [priceFilter, setPriceFilter] = useState<PriceRangeValue>("all");
  const [kind, setKind] = useState<"all" | "DAY" | "PACKAGE" | "GROUP">("all");
  const [sort, setSort] = useState<string>(SORT_OPTIONS[0].value);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[0]);
  const resultsRef = useRef<HTMLElement>(null);

  const priceRange = useMemo(() => findPriceRange(priceFilter), [priceFilter]);

  /*
   * Bộ lọc mới thì tập kết quả mới — trang 5 cũ không còn nghĩa. Chỉnh ngay
   * trong render và TRƯỚC useQuery; làm ở effect thì React đã kịp bắn request
   * cho cặp "bộ lọc mới + trang cũ" rồi mới bắn tiếp request trang đầu.
   */
  const selectedBranch = kind === "GROUP" && branch !== "all" ? Number(branch) : undefined;
  const filterKey = JSON.stringify([appliedKeyword, city, district, selectedBranch, priceFilter, kind, sort, pageSize]);
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey);
    setPage(0);
  }

  const query = useQuery({
    queryKey: ["marketplace", "package-tickets", filterKey, page],
    queryFn: () =>
      ticketService.searchTicketTypes({
        kind: kind === "all" ? undefined : kind,
        keyword: appliedKeyword || undefined,
        city: city === "all" ? undefined : city,
        district: district === "all" ? undefined : district,
        branchId: selectedBranch,
        minPrice: minPriceParam(priceRange),
        maxPrice: maxPriceParam(priceRange),
        page,
        size: pageSize,
        sort,
      }),
    // Không thay lưới bằng skeleton mỗi lần sang trang.
    placeholderData: keepPreviousData,
  });

  const groupBranches = useQuery({
    queryKey: ["marketplace", "group-catalog-branches", city, district],
    queryFn: () => groupClassService.catalogBranches({
      city: city === "all" ? undefined : city,
      district: district === "all" ? undefined : district,
    }),
    enabled: kind === "GROUP",
  });

  const items = query.data?.content ?? [];
  const total = query.data?.totalElements ?? 0;
  const totalPages = query.data?.totalPages ?? 1;
  const districts = VN_CITIES.find((c) => c.name === city)?.districts ?? [];

  function apply(event?: FormEvent) {
    event?.preventDefault();
    setAppliedKeyword(keyword.trim());
  }

  function clearAll() {
    setKeyword("");
    setAppliedKeyword("");
    setCity("all");
    setDistrict("all");
    setBranch("all");
    setKind("all");
    setPriceFilter("all");
    setSort(SORT_OPTIONS[0].value);
  }

  function goToPage(next: number) {
    setPage(next);
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <SiteLayout>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <div className="flex flex-col gap-6 lg:flex-row">
          <aside className="w-full shrink-0 lg:w-72">
            <form onSubmit={apply} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-foreground">{t("marketplace.filters")}</h2>
                <Button
                  variant="link"
                  size="inline"
                  type="button"
                  onClick={clearAll}
                  className="text-primary"
                >
                  {t("marketplace.resetFilters")}
                </Button>
              </div>

              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {t("marketplace.keyword")}
                </p>
                <SearchInput
                  className="h-10"
                  placeholder={t("packages.searchPlaceholder")}
                  value={keyword}
                  onValueChange={setKeyword}
                />
              </div>

              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {t("common.table.city")}
                </p>
                <Select
                  value={city}
                  onValueChange={(v) => {
                    setCity(v);
                    setDistrict("all");
                    setBranch("all");
                  }}
                >
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("marketplace.allCities")}</SelectItem>
                    {VN_CITIES.map((c) => (
                      <SelectItem key={c.name} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {t("marketplace.district")}
                </p>
                <Select value={district} onValueChange={(value) => {
                  setDistrict(value);
                  setBranch("all");
                }} disabled={city === "all"}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue
                      placeholder={city === "all" ? t("marketplace.pickCityFirst") : undefined}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("marketplace.allDistricts")}</SelectItem>
                    {districts.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {kind === "GROUP" && (
                <div className="mt-4 space-y-1.5">
                  <label htmlFor="catalog-group-branch" className="text-xs font-semibold text-muted-foreground">
                    {t("ticket.checkout.branch")}
                  </label>
                  <Select value={branch} onValueChange={setBranch} disabled={groupBranches.isPending}>
                    <SelectTrigger id="catalog-group-branch" className="h-10 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("marketplace.allBranches")}</SelectItem>
                      {groupBranches.data?.map(({ id, name, gymName }) => (
                        <SelectItem key={id} value={String(id)}>{name} · {gymName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {groupBranches.isError && (
                    <Button type="button" variant="link" size="inline" onClick={() => groupBranches.refetch()}>
                      {t("common.actions.retry")}
                    </Button>
                  )}
                </div>
              )}

              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {t("marketplace.priceRange")}
                </p>
                <Select
                  value={priceFilter}
                  onValueChange={(v) => setPriceFilter(v as PriceRangeValue)}
                >
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRICE_RANGES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {t(PRICE_LABEL_KEYS[r.value])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">
                  {t("packages.priceFilterHint")}
                </p>
              </div>

              <Button type="submit" className="mt-4 h-10 w-full">
                {t("marketplace.applyFilters")}
              </Button>
            </form>
          </aside>

          <section ref={resultsRef} className="min-w-0 flex-1">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-black text-foreground">{t("packages.title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("packages.found", { count: total })}
                </p>
              </div>
              <Select value={kind} onValueChange={(value) => setKind(value as typeof kind)}>
                <SelectTrigger className="h-10 w-44" aria-label={t("gym.packages.kindLabel")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("packages.kindAll")}</SelectItem>
                  <SelectItem value="DAY">{t("packages.kindDay")}</SelectItem>
                  <SelectItem value="PACKAGE">{t("packages.kindPackage")}</SelectItem>
                  <SelectItem value="GROUP">{t("groupClasses.ticketFilter")}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="h-10 w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {t(o.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {query.isLoading ? (
              <LoadingSkeleton />
            ) : query.isError ? (
              <EmptyState
                title={t("packages.loadError")}
                description={toErrorMessage(query.error)}
              />
            ) : !items.length ? (
              <EmptyState title={t("packages.none")} description={t("packages.noneHint")} />
            ) : (
              <>
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {items.map((item) => (
                    item.groupClass
                      ? <GroupPackageCard key={item.id} item={item} group={item.groupClass} />
                      : <PackageCard key={item.id} item={item} />
                  ))}
                </div>
                <Pagination
                  className="mt-6"
                  zeroBased
                  page={page}
                  totalPages={totalPages}
                  totalItems={total}
                  pageSize={pageSize}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  pageSizeLabel={t("common.pagination.itemsPerPage")}
                  onPageChange={goToPage}
                  onPageSizeChange={setPageSize}
                />
              </>
            )}
          </section>
        </div>
      </main>
    </SiteLayout>
  );
}

function GroupPackageCard({ item, group }: { item: MarketplaceTicketType; group: GroupClass }) {
  const t = useTranslations();
  const fmt = useFormatters();
  return (
    <ResultCard
      footer={
        <div className="space-y-3 border-t border-border pt-3">
          <div>
            <p className="text-xl font-black text-foreground">{formatCurrency(group.price)}</p>
            <p className="text-xs text-muted-foreground">
              {t("groupClasses.totalPrice")} · {t("groupClasses.seatsLeft", { count: group.seatsLeft })}
            </p>
          </div>
          <GroupSeatBooking group={group} returnUrl="/packages" className="h-10 w-full" />
        </div>
      }
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="line-clamp-2 min-h-12 text-base font-bold leading-6 text-foreground">{group.name}</h2>
        <Badge variant="outline" className="shrink-0">{t("groupClasses.ticketFilter")}</Badge>
      </div>
      <Link href={`/gyms/${item.gymId}`} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
        <Building2 className="size-3.5 shrink-0" />
        <span className="truncate">{item.gymName}</span>
      </Link>
      <ResultCardMeta icon={<CalendarDays />}>
        {fmt.date(fromIsoDate(group.date))} · {group.startTime.slice(0, 5)}–{group.endTime.slice(0, 5)}
      </ResultCardMeta>
      <ResultCardMeta icon={<MapPin />}>{group.branchName} · {group.ptName}</ResultCardMeta>
      <ResultCardExcerpt>{group.description || t("marketplace.noDescription")}</ResultCardExcerpt>
    </ResultCard>
  );
}

function PackageCard({ item }: { item: MarketplaceTicketType }) {
  const t = useTranslations();
  // Mua vé BẮT BUỘC kèm branchId. Vé không gắn chi nhánh nào thì không mua được
  // — hiện rõ thay vì dẫn tới checkout rồi mới báo lỗi.
  const branch = item.branches[0];
  const perDay = Math.round(item.price / Math.max(item.dayCount, 1));
  const area = [item.gymDistrict, item.gymCity].filter(Boolean).join(", ");

  return (
    <ResultCard
      footer={
        // Giá + nút nằm CÙNG trong footer để cả hai dán đáy card: giá là con số
        // khách so sánh giữa các card nên cũng phải thẳng hàng, không chỉ cái nút.
        <div className="space-y-3">
          <div className="border-t border-border pt-3">
            <p className="text-xl font-black text-foreground">{formatCurrency(item.price)}</p>
            <p className="text-xs text-muted-foreground">
              {t("packages.perDay", { price: formatCurrency(perDay) })}
            </p>
            <div className="mt-1 min-h-8 text-xs">
              {item.ptSurchargePerDay ? (
                <>
                  <p className="flex items-start gap-1 text-primary">
                    <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>{t("packages.ptSurchargePerDay", { price: formatCurrency(item.ptSurchargePerDay) })}</span>
                  </p>
                  <p className="pl-[18px] font-semibold text-foreground">
                    {t("packages.withPt", { price: formatCurrency(item.priceWithPt) })}
                  </p>
                </>
              ) : null}
            </div>
          </div>

          {isSampleListing(item.description) ? (
            <p className="grid h-10 place-items-center text-center text-sm font-semibold text-muted-foreground">
              {t("marketplace.sampleUnavailable")}
            </p>
          ) : branch ? (
            <Button asChild className="h-10 w-full">
              <Link href={`/checkout?branchId=${branch.id}&ticketTypeId=${item.id}`}>
                {t("packages.book")}
              </Link>
            </Button>
          ) : (
            <p className="grid h-10 place-items-center text-center text-xs text-muted-foreground">
              {t("packages.noBranch")}
            </p>
          )}
        </div>
      }
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="line-clamp-2 min-h-12 text-base font-bold leading-6 text-foreground">
          {item.name}
        </h2>
        <Badge variant="outline" className="shrink-0 gap-1">
          <CalendarDays className="size-3" />
          {t("packages.dayCount", { count: item.dayCount })}
        </Badge>
      </div>

      <Link
        href={`/gyms/${item.gymId}`}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
      >
        <Building2 className="size-3.5 shrink-0" />
        <span className="truncate">{item.gymName}</span>
      </Link>

      <ResultCardMeta icon={<MapPin />}>{area || "—"}</ResultCardMeta>

      <ResultCardExcerpt>{item.description || t("marketplace.noDescription")}</ResultCardExcerpt>
    </ResultCard>
  );
}
