"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatCurrency, vietnamClock } from "@/utils/format.util";
import { useFormatters } from "@/i18n/use-formatters";
import { useAuthStore } from "@/modules/auth/auth.store";
import { groupClassService, type GroupClass, type GroupClassInput } from "@/services/group-class.service";
import { gymService } from "@/services/gym.service";
import { ticketService } from "@/services/ticket.service";
import { Button } from "@/shared/components/ui/button";
import { Dialog } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import { toErrorMessage } from "@/shared/utils/error.util";
import type { TrainingSession } from "@/types/Ticket";
import { fromIsoDate, todayIso } from "../calendar-date.util";
import { gymCalendarKeys, ptAvailabilityKeys, sessionKeys, ticketKeys } from "../query-keys";
import { SessionAttendance } from "./session-attendance";

const groupClassKey = ["group-classes"] as const;
const MAX_GROUP_SEAT_PRICE = 9_999_999_999;

function ClassDetails({ group }: { group: GroupClass }) {
  const fmt = useFormatters();
  return (
    <div className="min-w-0 space-y-1">
      <p className="break-words font-semibold">{group.name}</p>
      <p className="text-sm text-muted-foreground">
        {fmt.date(fromIsoDate(group.date))} · {group.startTime.slice(0, 5)}–{group.endTime.slice(0, 5)}
      </p>
      <p className="break-words text-sm text-muted-foreground">{group.branchName} · {group.ptName}</p>
      {group.description && <p className="break-words text-sm text-muted-foreground">{group.description}</p>}
    </div>
  );
}

function ClassPricing({ group }: { group: GroupClass }) {
  const t = useTranslations("groupClasses");
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
      <dt>{t("ticketPrice")}</dt><dd>{formatCurrency(group.ticketPrice ?? group.price)}</dd>
      <dt>{t("ptPrice")}</dt><dd>{formatCurrency(group.ptPrice ?? 0)}</dd>
      <dt className="font-semibold">{t("totalPrice")}</dt><dd className="font-semibold">{formatCurrency(group.price)}</dd>
    </dl>
  );
}

export function PublicGroupClasses({ gymId }: { gymId: number }) {
  const t = useTranslations("groupClasses");
  const shared = useTranslations();
  const [branch, setBranch] = useState("all");
  const groups = useQuery({
    queryKey: [...groupClassKey, "public", gymId],
    queryFn: () => groupClassService.publicList(gymId),
  });
  const branchOptions = new Map((groups.data ?? []).map((group) => [String(group.branchId), group.branchName]));
  const selectedBranch = branchOptions.has(branch) ? branch : "all";
  const visible = (groups.data ?? []).filter((group) => selectedBranch === "all" || String(group.branchId) === selectedBranch);
  if (groups.isSuccess && !groups.data.length) return null;

  return (
    <section className="mt-8 space-y-3" aria-label={t("title")}>
      <h2 className="text-xl font-bold">{t("title")}</h2>
      {branchOptions.size > 1 && (
        <Select value={selectedBranch} onValueChange={setBranch}>
          <SelectTrigger aria-label={shared("ticket.checkout.branch")} className="w-full sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{shared("marketplace.allBranches")}</SelectItem>
            {[...branchOptions].map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {groups.isLoading && <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>}
      {groups.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(groups.error)}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {visible.map((group) => (
          <li key={group.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-border p-4">
            <ClassDetails group={group} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{formatCurrency(group.price)} · {t("seatsLeft", { count: group.seatsLeft })}</span>
              <GroupSeatBooking group={group} returnUrl={`/gyms/${gymId}`} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GroupSeatBooking({ group, returnUrl, className }: {
  group: GroupClass;
  returnUrl: string;
  className?: string;
}) {
  const t = useTranslations("groupClasses");
  const router = useRouter();
  const { user, status } = useAuthStore();
  const [selected, setSelected] = useState<GroupClass | null>(null);
  const checkout = useMutation({
    mutationFn: groupClassService.checkout,
    onSuccess: ({ ticket }) => router.push(`/checkout?ticketId=${ticket.id}`),
  });

  if (user?.role !== "ROLE_CUSTOMER") {
    return status === "unauthenticated" && group.seatsLeft > 0 ? (
      <Button size="sm" className={className} asChild>
        <Link href={`/login?returnUrl=${encodeURIComponent(returnUrl)}`}>{t("signIn")}</Link>
      </Button>
    ) : null;
  }

  return (
    <>
      <Button size="sm" className={className} disabled={group.seatsLeft === 0} onClick={() => {
        checkout.reset();
        setSelected(group);
      }}>{t("bookSeat")}</Button>
      {selected && (
        <Dialog open title={t("bookSeat")} onClose={() => { if (!checkout.isPending) setSelected(null); }}>
          <div className="space-y-4">
            <ClassDetails group={selected} />
            <ClassPricing group={selected} />
            <p className="text-sm text-muted-foreground">{t("startCheckPolicy")}</p>
            {checkout.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(checkout.error)}</p>}
            <Button className="w-full" disabled={checkout.isPending} onClick={() => checkout.mutate(selected.id)}>
              {t("pay")}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

type GroupClassCalendarProps =
  | { provider: "gym" | "pt"; branchId?: number; from: string; to: string; catalog?: false }
  | { provider: "gym"; branchId?: number; from?: never; to?: never; catalog: true };

export function GroupClassCalendar({ provider, branchId, from, to, catalog }: GroupClassCalendarProps) {
  const t = useTranslations("groupClasses");
  const client = useQueryClient();
  const [roster, setRoster] = useState<GroupClass | null>(null);
  const [editing, setEditing] = useState<GroupClass | "new" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [deleting, setDeleting] = useState<GroupClass | null>(null);
  const groups = useQuery({
    queryKey: [...groupClassKey, provider, catalog ? "catalog" : from, to],
    queryFn: () => catalog ? groupClassService.catalog() : groupClassService.calendar(provider, from, to),
  });
  const visible = (groups.data ?? []).filter((group) => !branchId || group.branchId === branchId);
  const participants = useQuery({
    queryKey: [...sessionKeys.all, "group-roster", provider, roster?.id],
    queryFn: () => groupClassService.roster(provider, roster!.id),
    enabled: !!roster,
  });
  const close = useMutation({
    mutationFn: groupClassService.close,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: groupClassKey });
      setRoster(null);
    },
  });

  const cancel = useMutation({
    mutationFn: groupClassService.cancel,
    onSuccess: async () => {
      await Promise.all([groupClassKey, sessionKeys.all, ticketKeys.all, gymCalendarKeys.all, ptAvailabilityKeys.all]
        .map(queryKey => client.invalidateQueries({ queryKey })));
      setConfirmCancel(false);
      setRoster(null);
    },
  });
  const remove = useMutation({
    mutationFn: groupClassService.remove,
    onSuccess: async () => {
      await Promise.all([groupClassKey, ptAvailabilityKeys.all].map(queryKey =>
        client.invalidateQueries({ queryKey }),
      ));
      setDeleting(null);
    },
  });
  const clock = vietnamClock();
  const canCancel = roster && provider === "gym" && roster.state !== "CANCELLED"
    && (roster.date > clock.date || roster.date === clock.date && roster.startTime.slice(0, 5) > clock.time.slice(0, 5));

  return (
    <section className="my-4 space-y-3" aria-label={t("title")}>
      {!catalog && <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        {provider === "gym" && !!branchId && (
          <Button size="sm" onClick={() => setEditing("new")}>{t("open")}</Button>
        )}
      </div>}
      {groups.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(groups.error)}</p>}
      {groups.isLoading && <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>}
      {groups.isSuccess && !visible.length && (
        <p className="text-sm text-muted-foreground">{t(catalog ? "emptyCatalog" : "empty")}</p>
      )}
      <ul className={catalog ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2"}>
        {visible.map((group) => (
          <li key={group.id} className={catalog
            ? "flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-5"
            : "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"}>
            <ClassDetails group={group} />
            {catalog && (
              <div className="mt-auto space-y-3">
                <ClassPricing group={group} />
                <p className="text-sm text-muted-foreground">{t("participantRange", {
                  min: group.minParticipants ?? 1, max: group.capacity,
                })}</p>
                {group.confirmedParticipants != null && (
                  <p className="text-sm text-muted-foreground">{t("participantProgress", {
                    count: group.confirmedParticipants, min: group.minParticipants ?? 1,
                  })}</p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {group.state !== "OPEN" && <span className="text-sm text-muted-foreground">{t(group.state === "CLOSED" ? "closed" : "cancelled")}</span>}
              {catalog && group.editable && <Button size="sm" variant="outline" onClick={() => setEditing(group)}>{t("edit")}</Button>}
              {catalog && group.deletable && <Button size="sm" variant="outline" onClick={() => {
                remove.reset();
                setDeleting(group);
              }}>{t("deleteTicket")}</Button>}
              <Button size="sm" variant="outline" onClick={() => { close.reset(); cancel.reset(); setConfirmCancel(false); setRoster(group); }}>{t("roster")}</Button>
            </div>
          </li>
        ))}
      </ul>
      {editing && (
        <GroupClassForm branchId={branchId ?? 0} group={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)} />
      )}
      {deleting && (
        <Dialog open title={t("deleteTicket")} onClose={() => { if (!remove.isPending) setDeleting(null); }}>
          <div className="space-y-4">
            <p>{t("confirmDeleteTicket", { name: deleting.name })}</p>
            {remove.isError && <p role="alert" className="text-destructive">{toErrorMessage(remove.error)}</p>}
            <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(deleting.id)}>
              {t("deleteTicket")}
            </Button>
          </div>
        </Dialog>
      )}
      {roster && (
        <Dialog open title={t("roster")} onClose={() => { if (!close.isPending && !cancel.isPending) setRoster(null); }}>
          <div className="space-y-4">
            <ClassDetails group={roster} />
            {participants.isLoading && <p role="status">{t("loading")}</p>}
            {participants.isError && <p role="alert" className="text-destructive">{toErrorMessage(participants.error)}</p>}
            {participants.isSuccess && !participants.data.length && <p>{t("emptyRoster")}</p>}
            <ul className="space-y-2">
              {(participants.data ?? []).map((participant) => (
                <li key={participant.id} className="space-y-2 rounded-xl border border-border p-3">
                  <p className="text-sm font-semibold">{participant.customerName}</p>
                  <SessionAttendance session={participant} provider={provider} />
                </li>
              ))}
            </ul>
            {provider === "gym" && roster.state === "OPEN" && roster.date >= todayIso() && (
              <div className="flex flex-wrap gap-2">
                {roster.editable && (
                  <Button size="sm" variant="outline" onClick={() => { setEditing(roster); setRoster(null); }}>{t("edit")}</Button>
                )}
                <Button size="sm" variant="outline" disabled={close.isPending} onClick={() => close.mutate(roster.id)}>
                  {t("close")}
                </Button>
              </div>
            )}
            {canCancel && (confirmCancel ? (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm">{t("confirmCancellation")}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => setConfirmCancel(false)}>
                    {t("keepClass")}
                  </Button>
                  <Button size="sm" variant="destructive" disabled={cancel.isPending || close.isPending}
                    onClick={() => cancel.mutate(roster.id)}>
                    {t("cancelClass")}
                  </Button>
                </div>
              </div>
            ) : <Button size="sm" variant="destructive" disabled={close.isPending} onClick={() => setConfirmCancel(true)}>
              {t("cancelClass")}
            </Button>)}
            {(close.isError || cancel.isError) && (
              <p role="alert" className="text-destructive">{toErrorMessage(close.error ?? cancel.error)}</p>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}

export function GroupClassForm({ branchId, group, onClose }: {
  branchId?: number; group?: GroupClass; onClose: () => void;
}) {
  const t = useTranslations("groupClasses");
  const client = useQueryClient();
  const [selectedBranch, setSelectedBranch] = useState(group?.branchId ?? branchId ?? 0);
  const [ptId, setPtId] = useState(group?.ptId ?? 0);
  const [formError, setFormError] = useState("");
  const branches = useQuery({ queryKey: ["gym-branches"], queryFn: gymService.listOwnBranches });
  const pricing = useQuery({ queryKey: ["gym-pricing-limits"], queryFn: ticketService.getPricingLimits });
  const capacityLimit = Math.min(1000, branches.data?.find(branch => branch.id === selectedBranch)?.capacity ?? 1000);
  const trainers = useQuery({
    queryKey: ["gym-pts", selectedBranch, "group-classes"],
    queryFn: () => gymService.listPts({ branchId: selectedBranch, page: 0, size: 100 }),
    enabled: selectedBranch > 0,
  });
  const save = useMutation({
    mutationFn: (payload: GroupClassInput) => groupClassService.save(payload, group?.id),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: groupClassKey }),
        client.invalidateQueries({ queryKey: ptAvailabilityKeys.all }),
      ]);
      onClose();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const minParticipants = Number(fields.get("minParticipants"));
    const capacity = Number(fields.get("capacity"));
    const name = String(fields.get("name")).trim();
    const date = String(fields.get("date"));
    const startTime = String(fields.get("startTime"));
    const price = Number(fields.get("price"));
    const ptPrice = Number(fields.get("ptPrice"));
    const clock = vietnamClock();
    const limits = pricing.data;

    if (!name) return setFormError(t("nameRequired"));
    if (date < clock.date || (date === clock.date && startTime <= clock.time.slice(0, 5))) {
      return setFormError(t("startMustBeFuture"));
    }
    if (capacity > capacityLimit) return setFormError(t("branchCapacityExceeded", { max: capacityLimit }));
    if (minParticipants > capacity) return setFormError(t("invalidParticipantRange"));
    if (!limits) return setFormError(t("priceLimitsUnavailable"));
    if (price > limits.maxTicketPrice || ptPrice > limits.maxPtSurchargePerDay) {
      return setFormError(t("priceLimitExceeded", {
        price: formatCurrency(limits.maxTicketPrice), ptPrice: formatCurrency(limits.maxPtSurchargePerDay),
      }));
    }
    if (price + ptPrice > MAX_GROUP_SEAT_PRICE) {
      return setFormError(t("totalPriceLimitExceeded", { max: formatCurrency(MAX_GROUP_SEAT_PRICE) }));
    }
    setFormError("");
    save.mutate({
      branchId: selectedBranch,
      ptId,
      name,
      description: String(fields.get("description")).trim(),
      date,
      startTime,
      durationMinutes: Number(fields.get("duration")),
      price,
      ptPrice,
      minParticipants,
      capacity,
    });
  }

  const selectClassName = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <Dialog open title={t(group ? "edit" : "open")} onClose={() => { if (!save.isPending) onClose(); }}>
      <form onSubmit={submit} onChange={() => setFormError("")} className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("fixedTerms")}</p>
        <label className="block space-y-1 text-sm">
          <span>{t("name")}</span>
          <Input name="name" required maxLength={150} defaultValue={group?.name} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>{t("description")}</span>
          <Textarea name="description" rows={2} maxLength={1000} defaultValue={group?.description} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("branch")}</span>
            <select className={selectClassName} value={selectedBranch || ""} required onChange={(event) => {
              setSelectedBranch(Number(event.target.value));
              setPtId(0);
            }}>
              <option value="">{t("selectBranch")}</option>
              {(branches.data ?? []).filter((branch) => branch.active !== false)
                .map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("trainer")}</span>
            <select className={selectClassName} value={ptId || ""} required onChange={(event) => setPtId(Number(event.target.value))}>
              <option value="">{t("selectTrainer")}</option>
              {(trainers.data?.content ?? []).filter((trainer) => trainer.status === "ACTIVE")
                .map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.displayName}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("date")}</span>
            <Input name="date" type="date" min={todayIso()} required defaultValue={group?.date ?? todayIso()} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("start")}</span>
            <Input name="startTime" type="time" required defaultValue={group?.startTime.slice(0, 5)} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("duration")}</span>
            <Input type="number" name="duration" min={1} max={720} required defaultValue={group?.durationMinutes ?? 60} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("ticketPrice")}</span>
            <Input type="number" name="price" min={1} required defaultValue={group?.ticketPrice ?? group?.price} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("ptPrice")}</span>
            <Input type="number" name="ptPrice" min={0} required defaultValue={group?.ptPrice ?? 0} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("minimum")}</span>
            <Input type="number" name="minParticipants" min={1} max={1000} required
              defaultValue={group?.minParticipants ?? 2} />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("capacity")}</span>
            <Input type="number" name="capacity" min={2} required
              defaultValue={group?.capacity ?? 6} />
          </label>
        </div>
        {pricing.data && (
          <p className="text-xs text-muted-foreground">{t("priceLimits", {
            price: formatCurrency(pricing.data.maxTicketPrice), ptPrice: formatCurrency(pricing.data.maxPtSurchargePerDay),
          })}</p>
        )}
        {pricing.isError && <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">{t("priceLimitsUnavailable")}</p>
          <Button size="sm" type="button" variant="outline" onClick={() => void pricing.refetch()}>{t("retry")}</Button>
        </div>}
        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
        {(save.isError || trainers.isError || branches.isError) && (
          <p role="alert" className="text-sm text-destructive">{toErrorMessage(save.error ?? trainers.error ?? branches.error)}</p>
        )}
        <Button className="w-full" type="submit" disabled={!ptId || !pricing.data || pricing.isFetching || save.isPending}>{t("save")}</Button>
      </form>
    </Dialog>
  );
}

export function RescheduleGroupClass({ session, onDone }: { session: TrainingSession; onDone: () => void }) {
  const t = useTranslations("groupClasses");
  const date = useTranslations("ticket.schedule");
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number>(0);
  const groups = useQuery({
    queryKey: [...groupClassKey, "alternatives", session.id],
    queryFn: () => groupClassService.alternatives(session.id),
    enabled: open,
  });
  const transfer = useMutation({
    mutationFn: () => groupClassService.transfer(session.id, selected),
    onSuccess: async () => {
      await Promise.all([groupClassKey, ticketKeys.all, sessionKeys.all, gymCalendarKeys.all].map(
        (queryKey) => client.invalidateQueries({ queryKey }),
      ));
      onDone();
    },
    onError: () => client.invalidateQueries({ queryKey: [...groupClassKey, "alternatives", session.id] }),
  });

  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{date("reschedule")}</Button>;
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <fieldset className="space-y-2" disabled={transfer.isPending}>
        <legend className="mb-2 text-sm font-semibold">{t("selectAlternative")}</legend>
        {groups.isLoading && <p role="status">{t("loading")}</p>}
        {groups.isSuccess && !groups.data.length && <p className="text-sm">{t("noAlternatives")}</p>}
        {(groups.data ?? []).map((group) => (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3" key={group.id}>
            <input className="mt-1" type="radio" name={`destination-${session.id}`} checked={selected === group.id}
              onChange={() => setSelected(group.id)} />
            <ClassDetails group={group} />
          </label>
        ))}
      </fieldset>
      {(groups.isError || transfer.isError) && (
        <p role="alert" className="text-sm text-destructive">{toErrorMessage(transfer.error ?? groups.error)}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={transfer.isPending} onClick={() => { setOpen(false); setSelected(0); }}>
          {date("rescheduleCancel")}
        </Button>
        <Button size="sm" disabled={transfer.isPending || !groups.data?.some((group) => group.id === selected)}
          onClick={() => transfer.mutate()}>{date("rescheduleConfirm")}</Button>
      </div>
    </div>
  );
}
