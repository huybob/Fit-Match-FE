"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { ticketService } from "@/services/ticket.service";
import { Building2, CalendarDays, CalendarClock, CalendarX, Clock, ShieldAlert, Star, Ticket as TicketIcon, UserRound } from "lucide-react";
import { useFormatters } from "@/i18n/use-formatters";
import { useToast } from "@/lib/toast-provider";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { DatePicker } from "@/shared/components/ui/date-picker";
import { Dialog } from "@/shared/components/ui/dialog";
import { Textarea } from "@/shared/components/ui/textarea";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/components/ui/popover";
import { toErrorMessage } from "@/shared/utils/error.util";
import { addDays, daysUntil, fromIsoDate, todayIso } from "../calendar-date.util";
import { ReviewCreateDialog, type ReviewTarget } from "@/modules/review/components/review-create-dialog";
import { useMyReviewedTargets } from "@/modules/review/hooks/use-review";
import { canReviewTrainer } from "@/modules/review/review-eligibility";
import { useMyDisputes } from "@/modules/dispute/hooks/use-dispute";
import {
  useBookingBranches,
  useBranchBookingWindow,
  useCancelSession,
  useCancelSessionQuote,
  useSetSessionPt,
  useUpdateSessionDate,
} from "../hooks/use-ticket";
import { DayComposer } from "./day-composer";
import { SessionPtAddon } from "./session-pt-addon";
import { AttendanceBadge, SessionNoteEditor } from "./session-records";
import { GymRebooking } from "./gym-rebooking";
import { DISPUTABLE_STATUSES, OPEN_DISPUTE_STATUSES, OpenDisputeDialog } from "./my-tickets";
import { RescheduleGroupClass } from "./group-classes";
import { SessionAttendance } from "./session-attendance";
import { sessionKeys } from "../query-keys";
import type { PtGridSelection } from "./pt-availability-grid";
import { formatCurrency } from "@/utils/format.util";
import type { Ticket, TrainingSession } from "@/types/Ticket";

/**
 * Một buổi đã đặt kèm vé của nó. Buổi tập (`/sessions/my`) chỉ mang `ticketId`,
 * còn tên gói / phòng gym / chi nhánh nằm ở vé — nên chỗ nào muốn hiện "gói nào,
 * gym nào" đều phải ghép hai nguồn, và ghép ở FE bằng một Map thay vì gọi thêm
 * API cho từng buổi.
 */
export interface BookedSession {
  session: TrainingSession;
  ticket?: Ticket;
}

/** Số buổi hiện trong thẻ hover trước khi gom phần còn lại thành "+N". */
const HOVER_PREVIEW_LIMIT = 2;

/** Trễ trước khi đóng — đủ để chuột đi từ ô lịch sang thẻ mà thẻ không biến mất. */
const CLOSE_DELAY_MS = 140;

/**
 * Thẻ thông tin nhanh khi đưa chuột vào một ngày CÓ buổi đã đặt.
 *
 * Dùng `PopoverAnchor` chứ không `PopoverTrigger`: ô ngày của lịch vốn đã là một
 * `<button>` có hành vi click riêng (mở chi tiết / chọn ngày). Trigger sẽ gắn
 * thêm onClick toggle vào đúng chỗ đó và một cú bấm vừa mở hộp thoại vừa bật/tắt
 * popover. Anchor chỉ neo vị trí, còn đóng/mở do hover quyết định.
 */
export function SessionHoverCard({
  date,
  entries,
  onDetail,
  onReview,
  reviewed,
  children,
}: {
  date: string;
  entries: BookedSession[];
  onDetail: () => void;
  onReview: (target: ReviewTarget) => void;
  reviewed: ReturnType<typeof useMyReviewedTargets>;
  children: ReactNode;
}) {
  const t = useTranslations("ticket.schedule");
  const tStatus = useTranslations("common.sessionStatus");
  const fmt = useFormatters();
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function openNow() {
    cancelClose();
    setOpen(true);
  }

  function closeSoon() {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }

  useEffect(() => cancelClose, []);

  const preview = entries.slice(0, HOVER_PREVIEW_LIMIT);
  const hidden = entries.length - preview.length;

  function startReview(target: ReviewTarget) {
    cancelClose();
    setOpen(false);
    onReview(target);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          className="flex w-full flex-col gap-0.5 overflow-hidden"
          onMouseEnter={openNow}
          onMouseLeave={closeSoon}
        >
          {children}
        </span>
      </PopoverAnchor>
      <PopoverContent
        side="right"
        align="start"
        className="w-72 space-y-2.5 p-3"
        // Popover mở bằng hover thì KHÔNG được cướp focus: con trỏ vẫn đang ở
        // lịch, kéo focus sang đây làm mất chỗ bấm và cuộn trang nhảy.
        onOpenAutoFocus={(event) => event.preventDefault()}
        onClick={(event) => event.stopPropagation()}
        onMouseEnter={openNow}
        onMouseLeave={closeSoon}
      >
        <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
          <CalendarDays className="size-3.5" />
          {fmt.date(fromIsoDate(date))}
        </p>

        {preview.map(({ session, ticket }) => (
          <div key={session.id} className="space-y-1 rounded-lg bg-muted/40 p-2">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-semibold">
                {ticket?.ticketTypeName ?? t("unknownTicket")}
              </p>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {tStatus(session.status)}
              </Badge>
            </div>

            {ticket && ticket.kind === "PACKAGE" ? (
              <p className="text-xs text-muted-foreground">
                {t("dayOfTotal", { index: session.dayIndex, total: ticket.dayCount })}
              </p>
            ) : null}

            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {session.ptSlotStart ? (
                <>
                  <Clock className="size-3 shrink-0" />
                  {session.ptSlotStart.slice(0, 5)}
                  {session.ptSlotEnd ? `–${session.ptSlotEnd.slice(0, 5)}` : ""}
                  {session.ptName ? (
                    <>
                      <UserRound className="ml-1 size-3 shrink-0" />
                      <span className="truncate">{session.ptName}</span>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <UserRound className="size-3 shrink-0" />
                  {t(ticket?.withPt ? "noPtYet" : "selfTraining")}
                </>
              )}
            </p>

            {ticket ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Building2 className="mt-0.5 size-3 shrink-0" />
                <span className="min-w-0">
                  {ticket.gymName} · {session.gymBranchName ?? ticket.gymBranchName}
                </span>
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 empty:hidden">
              {reviewed.ready && ticket?.status === "USED_UP" && !reviewed.ticketIds.has(ticket.id) && (
                <Button type="button" size="sm" variant="accent" className="min-h-11"
                  onClick={() => startReview({ kind: "gym", ticketId: ticket.id, name: ticket.gymName })}>
                  <Star className="size-4" />{t("reviewGym")}
                </Button>
              )}
              {reviewed.ready && canReviewTrainer(session) && !reviewed.sessionIds.has(session.id) && (
                <Button type="button" size="sm" variant="secondary" className="min-h-11"
                  onClick={() => startReview({
                    kind: "pt", sessionId: session.id, name: session.ptName ?? "", date: fmt.date(fromIsoDate(date)),
                  })}>
                  <Star className="size-4" />{t("reviewPt")}
                </Button>
              )}
            </div>
          </div>
        ))}

        {hidden > 0 ? (
          <p className="text-xs text-muted-foreground">{t("moreSessions", { count: hidden })}</p>
        ) : null}

        <Button
          type="button"
          size="sm"
          className="min-h-11 w-full"
          onClick={() => {
            setOpen(false);
            onDetail();
          }}
        >
          {t("viewDetail")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** Chi tiết đầy đủ các buổi trong một ngày — mở từ thẻ hover hoặc khi bấm vào ô. */
export function SessionDetailDialog({
  date,
  entries,
  onClose,
}: {
  date: string;
  entries: BookedSession[];
  onClose: () => void;
}) {
  const t = useTranslations("ticket.schedule");
  const tStatus = useTranslations("common.sessionStatus");
  const fmt = useFormatters();
  const reviewed = useMyReviewedTargets();
  const { data: disputes, isSuccess: disputesLoaded } = useMyDisputes();

  return (
    <Dialog open title={fmt.date(fromIsoDate(date))} onClose={onClose}>
      <div className="space-y-3">
        {entries.map(({ session, ticket }) => (
          <div key={session.id} className="space-y-2.5 rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-semibold">
                  <TicketIcon className="size-4 shrink-0 text-primary" />
                  <span className="truncate">{ticket?.ticketTypeName ?? t("unknownTicket")}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {ticket
                    ? ticket.kind === "DAY"
                      ? t("dayTicket")
                      : t("dayOfTotal", { index: session.dayIndex, total: ticket.dayCount })
                    : t("ticketRef", { id: session.ticketId })}
                </p>
              </div>
              <Badge variant="outline" className="shrink-0">
                {tStatus(session.status)}
              </Badge>
            </div>

            <dl className="space-y-1.5 text-sm">
              <Row
                icon={<Building2 className="size-3.5" />}
                label={t("gymLabel")}
                value={ticket ? `${ticket.gymName} · ${session.gymBranchName ?? ticket.gymBranchName}` : "—"}
              />
              <Row
                icon={<Clock className="size-3.5" />}
                label={t("slotLabel")}
                value={
                  session.ptSlotStart
                    ? `${session.ptSlotStart.slice(0, 5)}${
                        session.ptSlotEnd ? `–${session.ptSlotEnd.slice(0, 5)}` : ""
                      }`
                    : t(ticket?.withPt ? "noPtSlotYet" : "noSlot")
                }
              />
              <Row
                icon={<UserRound className="size-3.5" />}
                label={t("ptLabel")}
                value={session.ptName ?? t(ticket?.withPt ? "noPtYet" : "selfTraining")}
              />
            </dl>

            {session.status !== "CANCELLED_BY_GYM" && <div className="flex flex-wrap gap-2">
              <AttendanceBadge status={session.attendanceStatus} />
              {session.ptProfileId && <AttendanceBadge status={session.ptAttendanceStatus} trainer />}
            </div>}
            <SessionAttendance session={session} />

            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="default" className="min-h-11">
                <Link href="/profile/tickets">{t("openTicket")}</Link>
              </Button>
              {ticket?.gymProfileId ? (
                <Button asChild size="sm" variant="outline" className="min-h-11">
                  <Link href={`/gyms/${ticket.gymProfileId}`}>{t("openGym")}</Link>
                </Button>
              ) : null}
              <PtReviewAction
                session={session}
                reviewed={reviewed.ready ? reviewed.sessionIds.has(session.id) : undefined}
              />
              {ticket && <TicketDetailActions ticket={ticket} sessionId={session.status === "DONE" ? session.id : undefined}
                reviewed={reviewed.ready ? reviewed.ticketIds.has(ticket.id) : undefined}
                disputesLoaded={disputesLoaded}
                openDispute={Boolean(disputes?.content?.some((item) =>
                  item.ticketId === ticket.id && OPEN_DISPUTE_STATUSES.includes(item.status)))} />}
            </div>

            {session.status === "CANCELLED_BY_GYM" && ticket && (
              <GymRebooking session={session} ticket={ticket} onDone={onClose} />
            )}
            <RescheduleSection session={session} ticket={ticket} onDone={onClose} />
            {ticket && !session.groupClassId ? <SessionPtAddon session={session} ticket={ticket} /> : null}
            {session.groupClassId && ticket?.status === "ACTIVE" && session.status === "SCHEDULED" ? (
              <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <GroupClassPolicy />
              </p>
            ) : null}
            <CancelSection session={session} ticket={ticket} onDone={onClose} />
            <SessionNoteEditor session={session} />
          </div>
        ))}
      </div>
    </Dialog>
  );
}

/**
 * Câu 36: đánh giá HLV mở ngay khi BUỔI đó xong — khác đánh giá phòng gym (mở
 * khi dùng hết vé, một lần cho cả vé). Buổi tự tập không có ai để chấm.
 *
 * <p>Trước đây không có lối vào nào: endpoint và service đều có, nhưng không màn
 * hình nào gọi, nên đánh giá PT tồn tại trên giấy. Nút nằm ngay trong chi tiết
 * buổi vì đó là chỗ khách nhìn thấy đúng buổi mình vừa tập và tên HLV của nó.
 */
function TicketDetailActions({ ticket, sessionId, reviewed, disputesLoaded, openDispute }: {
  ticket: Ticket; sessionId?: number; reviewed?: boolean; disputesLoaded: boolean; openDispute: boolean;
}) {
  const t = useTranslations("ticket.myTickets");
  const tSchedule = useTranslations("ticket.schedule");
  const tDispute = useTranslations("ticket.myTickets.dispute");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const canDispute = disputesLoaded && DISPUTABLE_STATUSES.includes(ticket.status)
    && (!ticket.disputeDeadline || daysUntil(ticket.disputeDeadline) >= 0);

  return <>
    {ticket.status === "USED_UP" && reviewed !== undefined && (reviewed
      ? <Button asChild size="sm" variant="ghost" className="min-h-11"><Link href="/profile/reviews">{t("reviewed")}</Link></Button>
      : <Button size="sm" variant="accent" className="min-h-11" onClick={() => setReviewOpen(true)}><Star className="size-4" />{tSchedule("reviewGym")}</Button>)}
    {openDispute
      ? <Button asChild size="sm" variant="outline" className="min-h-11 border-destructive/40 text-destructive"><Link href="/profile/disputes">{tDispute("view")}</Link></Button>
      : canDispute && <Button size="sm" variant="outline" className="min-h-11 border-destructive/40 text-destructive" onClick={() => setDisputeOpen(true)}>
        <ShieldAlert className="size-4" />{tDispute("open")}
      </Button>}
    {reviewOpen && <ReviewCreateDialog target={{ kind: "gym", ticketId: ticket.id, name: ticket.gymName }}
      onClose={() => setReviewOpen(false)} />}
    {disputeOpen && <OpenDisputeDialog ticket={ticket} sessionId={sessionId} onClose={() => setDisputeOpen(false)} />}
  </>;
}

function PtReviewAction({
  session,
  reviewed,
}: {
  session: TrainingSession;
  reviewed?: boolean;
}) {
  const t = useTranslations("ticket.schedule");
  const fmt = useFormatters();
  const [open, setOpen] = useState(false);

  if (reviewed === undefined || !canReviewTrainer(session)) return null;

  if (reviewed) {
    return (
      <Button asChild size="sm" variant="ghost" className="min-h-11">
        <Link href="/profile/reviews">
          <Star className="mr-1.5 size-3.5 fill-current text-warning" />
          {t("ptReviewed")}
        </Link>
      </Button>
    );
  }

  return (
    <>
      <Button size="sm" variant="secondary" className="min-h-11" onClick={() => setOpen(true)}>
        <Star className="mr-1.5 size-3.5" />
        {t("reviewPt")}
      </Button>
      {open && (
        <ReviewCreateDialog
          target={{
            kind: "pt",
            sessionId: session.id,
            name: session.ptName ?? "",
            // Ngày hiển thị, không phải ISO thô: câu dẫn của form là câu đọc.
            date: fmt.date(fromIsoDate(session.sessionDate)),
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/**
 * Dời lịch — HAI luật khác nhau tuỳ loại vé (sheet 7 mục 2):
 *
 * <ul>
 *   <li><b>Vé ngày</b> — đổi sang NGÀY khác. Vé một ngày thì "ngày nào" chính là
 *       toàn bộ nội dung của nó.</li>
 *   <li><b>Vé nhiều ngày / vé tháng</b> — chỉ đổi KHUNG GIỜ trong chính ngày đó.
 *       Cho đổi ngày tự do thì một gói 10 ngày bị rải khắp hai tháng và không
 *       còn là một gói theo nghĩa nào nữa.</li>
 * </ul>
 *
 * <p>Điều kiện chung (luật ở SessionSchedulingValidator): vé còn dùng được, buổi
 * chưa diễn ra. Buổi chưa có PT được chọn lần đầu trước ngày tập.
 */
function RescheduleSection({
  session,
  ticket,
  onDone,
}: {
  session: TrainingSession;
  ticket?: Ticket;
  onDone: () => void;
}) {
  const t = useTranslations("ticket.schedule");
  if (ticket?.status !== "ACTIVE" || session.status !== "SCHEDULED") return null;
  const originalStart = Date.parse(`${session.sessionDate}T${session.ptSlotStart ?? "00:00:00"}+07:00`);
  const now = Date.now();
  const canReschedule = now <= originalStart - 12 * 60 * 60 * 1000;
  if (ticket.withPt && !session.ptProfileId && !session.groupClassId) {
    if (session.sessionDate <= todayIso()) {
      return <p className="text-xs text-muted-foreground">{t("choosePtDeadline")}</p>;
    }
    return (
      <>
        <ChooseBookedSessionPt session={session} ticket={ticket} onDone={onDone} />
        {canReschedule && <RescheduleDateSection session={session} ticket={ticket} onDone={onDone} />}
      </>
    );
  }
  if (!canReschedule) {
    return now < originalStart ? <p className="text-xs text-muted-foreground">{t("rescheduleNotice")}</p> : null;
  }
  if (session.groupClassId) return <RescheduleGroupClass session={session} onDone={onDone} />;

  return <RescheduleDateSection session={session} ticket={ticket} onDone={onDone} />;
}

/** Chọn và xác nhận PT cho ngày đã đặt trên vé có PT. */
function ChooseBookedSessionPt({
  session,
  ticket,
  onDone,
}: {
  session: TrainingSession;
  ticket: Ticket;
  onDone: () => void;
}) {
  const t = useTranslations("ticket.schedule");
  const { toast } = useToast();
  const setPt = useSetSessionPt();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<PtGridSelection | null>(null);

  async function submit() {
    if (!picked) return;
    try {
      await setPt.mutateAsync({
        sessionId: session.id,
        ptId: picked.ptProfileId,
        slotStart: picked.startTime,
      });
      toast({ type: "success", title: t("bookedPtSaved") });
      onDone();
    } catch (error) {
      toast({ type: "error", title: t("bookedPtFailed"), description: toErrorMessage(error) });
    }
  }

  return (
    <>
      <div className="space-y-2">
        <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
          <CalendarClock className="mr-1.5 size-3.5" />
          {t("chooseBookedPt")}
        </Button>
        {picked ? (
          <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-xs font-semibold">
              {picked.ptName} · {picked.startTime.slice(0, 5)}–{picked.endTime.slice(0, 5)}
            </p>
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPicked(null)}
                disabled={setPt.isPending}
              >
                {t("rescheduleCancel")}
              </Button>
              <Button size="sm" onClick={submit} disabled={setPt.isPending}>
                {t("confirmBookedPt")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {picking ? (
        <DayComposer
          branchId={session.gymBranchId ?? ticket.gymBranchId}
          date={session.sessionDate}
          dayIndex={session.dayIndex}
          preferredPtId={session.ptProfileId ?? 0}
          requiredMinutes={ticket.minutesPerDay}
          selected={picked}
          onSelect={(selection) => {
            setPicked(selection);
            setPicking(false);
          }}
          onClear={() => setPicked(null)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}

function RescheduleDateSection({
  session,
  ticket,
  onDone,
}: {
  session: TrainingSession;
  ticket: Ticket;
  onDone: () => void;
}) {
  const t = useTranslations("ticket.schedule");
  const { toast } = useToast();
  const update = useUpdateSessionDate();
  const sameDayOnly = ticket.kind !== "DAY";
  const currentBranchId = session.gymBranchId ?? ticket.gymBranchId;
  const [branchId, setBranchId] = useState(currentBranchId);
  const branchChanged = branchId !== currentBranchId;
  const { data: branches = [] } = useBookingBranches(ticket.gymProfileId);
  const branchOptions = [
    { id: currentBranchId, name: session.gymBranchName ?? ticket.gymBranchName },
    ...branches.filter((branch) => branch.id !== currentBranchId),
  ];
  const canChangeBranch = branchOptions.length > 1;
  // Cùng luật với lịch đặt: chi nhánh đóng cửa rồi thì hôm nay không còn là
  // đích dời hợp lệ nữa, nên sớm nhất là ngày mai.
  const { bookableToday, closeTime } = useBranchBookingWindow(
    ticket.gymProfileId,
    branchId,
  );
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(session.sessionDate);
  const [start, setStart] = useState("");
  const [ptId, setPtId] = useState(session.ptProfileId ?? 0);
  const hasPt = Boolean(session.ptProfileId);
  const slots = useQuery({
    queryKey: [...sessionKeys.all, "reschedule", session.id, date, branchId],
    queryFn: () => ticketService.rescheduleSlots(session.id, date, branchChanged ? branchId : undefined),
    enabled: open && hasPt && Boolean(date),
    staleTime: 0,
  });
  const available = (slots.data ?? []).filter((slot) =>
    !slot.taken && Date.parse(`${date}T${slot.startTime}+07:00`) > Date.now()
    && (branchChanged || date !== session.sessionDate || slot.ptProfileId !== session.ptProfileId
      || slot.startTime.slice(0, 5) !== session.ptSlotStart?.slice(0, 5)),
  );
  const trainers = new Map(available.map((slot) => [slot.ptProfileId, slot.ptName ?? `#${slot.ptProfileId}`]));
  const trainerSlots = available.filter((slot) => slot.ptProfileId === ptId);
  const canSubmit = Boolean(date) && (hasPt
    ? slots.isSuccess && !slots.isFetching && trainerSlots.some((slot) => slot.startTime === start)
    : branchChanged || date !== session.sessionDate);

  const today = todayIso();
  const expiry = ticket.expiresAt ? ticket.expiresAt.slice(0, 10) : undefined;

  async function submit() {
    if (!canSubmit || update.isPending) return;
    try {
      await update.mutateAsync({
        sessionId: session.id,
        date,
        slotStart: hasPt ? start : undefined,
        ptId: hasPt ? ptId : undefined,
        branchId: branchChanged ? branchId : undefined,
      });
      toast({ type: "success", title: t("rescheduled") });
      onDone();
    } catch (error) {
      toast({ type: "error", title: t("rescheduleFailed"), description: toErrorMessage(error) });
    }
  }

  if (sameDayOnly && !hasPt && !canChangeBranch) return null;
  const actionLabel = t(sameDayOnly ? (canChangeBranch ? "rescheduleBranch" : "changeSlot") : "reschedule");

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <CalendarClock className="mr-1.5 size-3.5" />
        {actionLabel}
      </Button>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <p className="text-sm font-semibold">{sameDayOnly ? actionLabel : t("rescheduleTitle")}</p>
      {canChangeBranch && (
        <Select value={String(branchId)} onValueChange={(value) => {
          setBranchId(Number(value));
          setStart("");
          setPtId(session.ptProfileId ?? 0);
        }} disabled={update.isPending}>
          <SelectTrigger aria-label={t("rescheduleBranch")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{branchOptions.map((branch) => (
            <SelectItem key={branch.id} value={String(branch.id)}>{branch.name}</SelectItem>
          ))}</SelectContent>
        </Select>
      )}
      {sameDayOnly ? (
        <p className="text-xs text-muted-foreground">
          {t(canChangeBranch ? "packageKeepDate" : "packageSameDayOnly")}
        </p>
      ) : <DatePicker
        value={date || null}
        onChange={(value) => { setDate(value ?? ""); setStart(""); }}
        // Hạn dùng của vé là trần cứng: dời quá hạn thì server từ chối, chặn ở
        // đây để khách không chọn xong mới biết.
        minDate={bookableToday ? today : addDays(today, 1)}
        maxDate={expiry}
        placeholder={t("reschedulePlaceholder")}
        aria-label={t("rescheduleTitle")}
        className="h-9 w-full"
      />}
      {!bookableToday && closeTime ? (
        <p className="text-xs text-muted-foreground">{t("closedTodayAt", { time: closeTime })}</p>
      ) : null}
      {hasPt && date && (
        <div className="space-y-1.5">
          <Select
            value={trainers.has(ptId) ? String(ptId) : ""}
            onValueChange={(value) => { setPtId(Number(value)); setStart(""); }}
            disabled={!trainers.size || slots.isFetching || update.isPending}
          >
            <SelectTrigger aria-label={t("rescheduleSelectPt")} className="w-full">
              <SelectValue placeholder={t("rescheduleSelectPt")} />
            </SelectTrigger>
            <SelectContent>{[...trainers].map(([id, name]) => (
              <SelectItem key={id} value={String(id)}>{name}</SelectItem>
            ))}</SelectContent>
          </Select>
          <Select value={start} onValueChange={setStart} disabled={!trainerSlots.length || slots.isFetching || update.isPending}>
            <SelectTrigger aria-label={t("rescheduleSelectSlot")} className="w-full">
              <SelectValue placeholder={t("rescheduleSelectSlot")} />
            </SelectTrigger>
            <SelectContent>{trainerSlots.map((slot) => (
              <SelectItem key={slot.startTime} value={slot.startTime}>
                {slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}
              </SelectItem>
            ))}</SelectContent>
          </Select>
          {slots.isFetching && <p role="status" className="text-xs text-muted-foreground">{t("rescheduleLoadingSlots")}</p>}
          {slots.isError && (
            <p role="alert" className="text-sm text-destructive">{toErrorMessage(slots.error)}</p>
          )}
          {slots.isSuccess && !slots.isFetching && available.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("rescheduleNoSlots")}</p>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            setDate(session.sessionDate);
            setBranchId(currentBranchId);
            setStart("");
            setPtId(session.ptProfileId ?? 0);
          }}
          disabled={update.isPending}
        >
          {t("rescheduleCancel")}
        </Button>
        <Button size="sm" onClick={submit}
          disabled={!canSubmit || update.isPending}>
          {t("rescheduleConfirm")}
        </Button>
      </div>
    </div>
  );
}

function GroupClassPolicy() {
  const t = useTranslations("groupClasses");
  return t("startCheckPolicy");
}

/**
 * V94: khách huỷ MỘT ngày tập, hoàn theo mốc báo trước của phòng gym.
 *
 * <p>Trước đây khách chỉ có hai đường: dời ngày, hoặc xin hoàn CẢ vé qua hàng
 * đợi Admin. Không có đường nào để bỏ đúng một hôm — mà đó là việc đời thường
 * nhất ("chưa có hủy lịch" trong bảng rà soát).
 *
 * <p>Số tiền hỏi SERVER trước khi bấm, không tự tính ở FE: mốc hoàn là chính
 * sách của từng gym và con số phụ thuộc vào đúng thời điểm bấm. Tự tính lại ở
 * đây thì sớm muộn cũng có ngày FE hứa một đằng server trả một nẻo — với tiền
 * thì đó là loại sai không được phép có.
 */
function CancelSection({
  session,
  ticket,
  onDone,
}: {
  session: TrainingSession;
  ticket?: Ticket;
  onDone: () => void;
}) {
  const t = useTranslations("ticket.schedule");
  const { toast } = useToast();
  const cancel = useCancelSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  // Chỉ hỏi báo giá khi khách thật sự mở panel: mỗi ngày trên lịch là một buổi,
  // hỏi sẵn cho tất cả là một loạt request cho những nút chưa ai bấm.
  const quote = useCancelSessionQuote(session.id, open);

  // Buổi đã huỷ rồi: không còn nút, chỉ còn con số. Không nói ra thì khách chỉ
  // thấy một ngày mất đi mà không biết mình được lại bao nhiêu.
  if (session.status === "CANCELLED_BY_CUSTOMER") {
    return (
      <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        {session.cancelRefundAmount != null && session.cancelRefundAmount > 0
          ? t("cancelledWithRefund", {
              amount: formatCurrency(session.cancelRefundAmount),
            })
          : t("cancelledNoRefund")}
      </p>
    );
  }

  const eligible =
    ticket?.status === "ACTIVE"
    && session.status === "SCHEDULED"
    && session.sessionDate >= todayIso();
  if (!eligible) return null;

  async function submit() {
    try {
      const result = await cancel.mutateAsync({
        sessionId: session.id,
        reason: reason.trim() || undefined,
      });
      toast({
        type: "success",
        title: t("cancelled"),
        description:
          result.refundAmount > 0
            ? t("cancelledRefundToast", { amount: formatCurrency(result.refundAmount) })
            : t("cancelledNoRefund"),
      });
      onDone();
    } catch (error) {
      toast({ type: "error", title: t("cancelFailed"), description: toErrorMessage(error) });
    }
  }

  if (!open) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="border-destructive/40 text-destructive hover:bg-destructive/10"
        onClick={() => setOpen(true)}
      >
        <CalendarX className="mr-1.5 size-3.5" />
        {t(session.groupClassId ? "cancelGroupSeat" : "cancelSession")}
      </Button>
    );
  }

  const data = quote.data;
  return (
    <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
      <p className="text-xs font-semibold text-destructive">
        {t(session.groupClassId ? "cancelGroupSeatTitle" : "cancelTitle")}
      </p>

      {quote.isLoading ? (
        <p className="text-xs text-muted-foreground">{t("cancelQuoteLoading")}</p>
      ) : quote.isError ? (
        <p className="text-xs text-destructive">{toErrorMessage(quote.error)}</p>
      ) : data ? (
        <>
          {/* Luật của gym in ra trước con số: khách phải hiểu VÌ SAO được từng
              ấy, nếu không thì mọi mức dưới 100% đều trông như bị tính sai. */}
          <p className="text-xs text-muted-foreground">
            {t("cancelPolicy", {
              fullHours: data.fullRefundHours,
              partialHours: data.partialRefundHours,
              partialPercent: data.partialRefundPercent,
            })}
          </p>
          <div className="rounded-lg bg-card p-2.5">
            <p className="text-xs text-muted-foreground">
              {data.hoursAhead >= 0
                ? t("cancelHoursAhead", { hours: data.hoursAhead })
                : t("cancelAlreadyStarted")}
            </p>
            <p className="mt-1 text-sm font-bold">
              {t("cancelRefundLine", {
                amount: formatCurrency(data.refundAmount),
                percent: data.refundPercent,
              })}
            </p>
            {data.refundAmount === 0 ? (
              <p className="mt-1 text-xs text-warning">{t("cancelNoRefundWarning")}</p>
            ) : null}
          </div>
          {!data.cancellable && data.reason ? (
            <p className="text-xs text-destructive">{data.reason}</p>
          ) : null}
          <Textarea
            rows={2}
            /* Khớp @Size(max = 300) của BE: lý do được ghép vào ghi chú lịch sử
               nên trần thật là 300, không phải 500 như các ô lý do khác. */
            maxLength={300}
            placeholder={t("cancelReasonPlaceholder")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {/* Ngày đã huỷ KHÔNG trả lại cho vé — phải nói trước, vì đây là điều
              khách dễ hiểu ngược nhất và huỷ rồi thì không lùi được. */}
          <p className="text-xs text-muted-foreground">
            {t(session.groupClassId ? "cancelGroupSeatNote" : "cancelDayNotReturned")}
          </p>
        </>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            setReason("");
          }}
          disabled={cancel.isPending}
        >
          {t("rescheduleCancel")}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={submit}
          disabled={cancel.isPending || quote.isLoading || !data?.cancellable}
        >
          {t("cancelConfirm")}
        </Button>
      </div>
    </div>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 text-right font-medium">{value}</dd>
    </div>
  );
}
