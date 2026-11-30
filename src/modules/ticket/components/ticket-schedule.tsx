"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Ticket as TicketIcon,
  UserRound,
  X,
} from "lucide-react";
import { useToast } from "@/lib/toast-provider";
import { useFormatters } from "@/i18n/use-formatters";
import { useMyReviewedTargets } from "@/modules/review/hooks/use-review";
import { ReviewCreateDialog, type ReviewTarget } from "@/modules/review/components/review-create-dialog";
import { toErrorMessage } from "@/shared/utils/error.util";
import { EmptyState } from "@/shared/components/common/empty-state";
import { LoadingSkeleton } from "@/shared/components/common/loading-skeleton";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/utils/cn.util";
import {
  useBranchBookingWindow,
  useMySessions,
  useMyTickets,
  usePtSlotGrid,
  useScheduleTicket,
} from "../hooks/use-ticket";
import { fromIsoDate, periodRange, plannedDays, todayIso, toIsoDate } from "../calendar-date.util";
import { CalendarBoard, type CalendarDayContext, type CalendarView } from "./calendar-board";
import { DayComposer } from "./day-composer";
import { PtCancellationBanner } from "./pt-cancellation-banner";
import {
  SessionDetailDialog,
  SessionHoverCard,
  type BookedSession,
} from "./booked-session-info";
import type { PtGridSelection } from "./pt-availability-grid";
import type { ScheduleDayPt, Ticket } from "@/types/Ticket";

/** Số ngày trùng in thẳng trong toast trước khi gom phần còn lại thành "+N". */
const CLASH_TOAST_MAX_DATES = 4;

/** Không có PT nào được lọc — hằng số riêng vì Select không nhận value rỗng. */
const NO_PT = "0";

/** Không lọc vé nào — cùng lý do với {@link NO_PT}. */
const ALL_TICKETS = "0";

/**
 * Hai chế độ trên cùng một bảng lịch:
 *
 * - `view`  — mặc định: XEM những buổi đã đặt. Đưa chuột vào một ngày là thấy
 *   ngay gói nào / phòng gym nào; bấm (hoặc bấm "Xem chi tiết") mở hộp thoại
 *   đầy đủ. Không có gì bị chọn nhầm vì không có gì để chọn.
 * - `book`  — chọn ngày cho một vé cụ thể. Vào bằng nút "Đặt lịch", ra bằng nút
 *   "Hủy". Tách hẳn khỏi `view` vì hai chế độ dùng cùng một ô lịch cho hai việc
 *   khác nhau: trước đây bấm để xem thông tin và bấm để chốt ngày là CÙNG một
 *   cú bấm, khách không biết mình đang làm gì.
 */
type Mode = "view" | "book";

/**
 * Lịch tập của khách + đặt lịch cho vé đã kích hoạt.
 *
 * - Vé DAY: chọn đúng một ngày (+ khung PT nếu vé có PT).
 * - Vé PACKAGE: chọn ngày bắt đầu, server sinh đủ dayCount ngày LIÊN TIẾP.
 *   PT gán cho từng ngày là TUỲ CHỌN — để trống thì bổ sung sau (câu 8).
 *
 * Lịch luôn hiện buổi đã xếp của MỌI vé, không riêng vé đang thao tác: chọn
 * trùng ngày là chuyện phải thấy trước khi bấm, không phải sau khi bấm.
 */
export function TicketSchedulePage() {
  const t = useTranslations("ticket.schedule");
  const params = useSearchParams();
  const { toast, dismiss } = useToast();
  const fmt = useFormatters();
  const reviewed = useMyReviewedTargets();

  const preselected = Number(params.get("ticketId") ?? 0);
  const linkedDate = params.get("date") ?? "";
  const dateFromLink = /^\d{4}-\d{2}-\d{2}$/.test(linkedDate)
    && toIsoDate(fromIsoDate(linkedDate)) === linkedDate ? linkedDate : null;
  const linkedSessionId = Number(params.get("sessionId"));
  // Nút "Đặt lịch" ở /profile/tickets và bước cuối của luồng mua vé gắn thêm
  // `mode=book`: bấm đúng nút đó là muốn xếp ngày ngay, chứ không phải xem lại
  // lịch cũ. Mọi đường vào khác (menu, gõ URL) đều mở ở chế độ xem.
  const [mode, setMode] = useState<Mode>(params.get("mode") === "book" ? "book" : "view");

  // KHÔNG lọc theo status: buổi tập của vé đã dùng hết / hết hạn vẫn phải hiện
  // đủ tên gói và phòng gym khi xem lịch, và `/sessions/my` chỉ trả về ticketId.
  const { data: page, isLoading } = useMyTickets({ size: 100 });

  const [ticketId, setTicketId] = useState(preselected);
  const [view, setView] = useState<CalendarView>("month");
  const [anchor, setAnchor] = useState(dateFromLink ?? todayIso());
  /*
   * `?ptId=` — khách đi từ nút "Đặt lịch với PT này" ở trang PT, qua popup mua vé
   * rồi tới đây. Lọc sẵn đúng PT đó: đi cả một luồng vì một người mà tới bước
   * cuối lại phải tự tìm lại tên người đó trong danh sách là hỏng mất chủ ý.
   * Vẫn là state bình thường — khách đổi sang PT khác hoặc bỏ lọc được ngay.
   */
  const intendedPtId = Number(params.get("ptId") ?? 0);
  const [ptFilter, setPtFilter] = useState<string>(
    intendedPtId > 0 ? String(intendedPtId) : NO_PT,
  );
  /*
   * `?ticketId=` cũng là mặc định của bộ lọc chứ không chỉ của chế độ đặt: nút
   * "Xem lịch" ở màn Vé của tôi trỏ tới đúng một vé, mở ra lịch của MỌI vé là
   * trả lời một câu hỏi khác với câu khách vừa hỏi.
   */
  const [ticketFilter, setTicketFilter] = useState<string>(
    preselected ? String(preselected) : ALL_TICKETS,
  );
  const [startDate, setStartDate] = useState("");
  const [dayPts, setDayPts] = useState<Record<number, PtGridSelection>>({});
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [detailDate, setDetailDate] = useState<string | null>(linkedSessionId > 0 ? dateFromLink : null);
  const [focusSessionId, setFocusSessionId] = useState(linkedSessionId);
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);

  function openDetails(date: string, sessionId = 0) {
    setFocusSessionId(sessionId);
    setDetailDate(date);
  }

  const schedule = useScheduleTicket();

  const tickets = useMemo(() => page?.content ?? [], [page]);
  const ticketById = useMemo(
    () => new Map(tickets.map((item) => [item.id, item])),
    [tickets],
  );
  /** Vé còn ngày chưa xếp — chỉ những vé này mới vào được chế độ đặt lịch. */
  const schedulable = useMemo(
    () =>
      tickets.filter(
        (item) => item.status === "ACTIVE" && (item.scheduledDays ?? 0) < item.dayCount,
      ),
    [tickets],
  );

  const ticket = schedulable.find((item) => item.id === ticketId) ?? schedulable[0];
  /**
   * Vé đang xếp lịch — chỉ có giá trị khi ở chế độ `book` VÀ thật sự còn vé xếp
   * được. Giữ ở dạng "vé hoặc undefined" thay vì một cờ boolean riêng để TypeScript
   * tự thu hẹp kiểu trong nhánh JSX, không phải rải `!` khắp nơi.
   */
  const bookingTicket = mode === "book" ? ticket : undefined;
  const booking = bookingTicket !== undefined;

  const { from, to } = periodRange(view, anchor);
  const { data: sessions } = useMySessions(from, to);

  // Một truy vấn cho cả chi nhánh: vừa dựng được danh sách PT có khung trong kỳ,
  // vừa lọc tại chỗ khi đổi PT mà không phải gọi lại server. Chế độ xem không
  // cần khung rảnh nên cũng không gọi.
  const { data: rawCells, isLoading: cellsLoading } = usePtSlotGrid(
    ticket?.gymBranchId ?? 0,
    from,
    to,
    undefined,
    booking && Boolean(ticket?.withPt),
    // Thời lượng vé quyết định khung nào BẮT ĐẦU được: buổi là một chuỗi slot
    // liền nhau (có thể vắt qua hai ca), nên lưới phải hỏi đúng độ dài đó —
    // không thì chip giờ ở ô lịch mời những khung mà server sẽ từ chối.
    ticket?.minutesPerDay ?? undefined,
  );

  const cells = useMemo(() => rawCells?.filter((cell) =>
    !ticket?.singleSlotRequired || cell.slotCount === 1
  ), [rawCells, ticket?.singleSlotRequired]);

  /*
   * Chi nhánh đã đóng cửa thì hôm nay không còn đặt được nữa (luật ở
   * SessionSchedulingValidator). Mờ ô ngay trên lịch thay vì để khách chọn xong
   * mới nhận lỗi từ server.
   */
  const { bookableToday, closeTime } = useBranchBookingWindow(
    ticket?.gymProfileId,
    ticket?.gymBranchId,
  );
  const today = todayIso();

  const ptOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const cell of cells ?? []) {
      if (cell.ptProfileId) map.set(cell.ptProfileId, cell.ptName ?? `#${cell.ptProfileId}`);
    }
    return [...map].map(([id, name]) => ({ id, name }));
  }, [cells]);

  /*
   * PT đang lọc mà không có mặt trong kỳ đang xem thì coi như không lọc: để
   * nguyên sẽ ra đúng cái bẫy của bộ lọc vé bên dưới — Select "có value nhưng
   * không có option", ô hiện rỗng còn lịch thì trắng trơn, không dấu hiệu nào
   * cho biết vì sao. Xảy ra ngay khi vào bằng `?ptId=` của một PT chưa được xếp
   * ca, hoặc khi khách lật sang tháng mà PT đó không có ca nào.
   */
  const ptFilterListed = ptOptions.some((option) => String(option.id) === ptFilter);
  const activePtFilter = ptFilterListed ? ptFilter : NO_PT;
  /** Đến vì PT này mà cả kỳ không có khung nào — phải nói ra, không im lặng bỏ lọc. */
  const intendedPtMissing =
    booking
    && intendedPtId > 0
    && ptFilter === String(intendedPtId)
    && !ptFilterListed
    && !cellsLoading;

  /** Khung rảnh theo ngày của PT đang lọc — nguồn cho chip trong ô lịch. */
  const slotsByDate = useMemo(() => {
    const map = new Map<string, { count: number; times: string[] }>();
    for (const cell of cells ?? []) {
      if (cell.taken) continue;
      const entry = map.get(cell.date) ?? { count: 0, times: [] };
      entry.count += 1;
      if (activePtFilter !== NO_PT && cell.ptProfileId === Number(activePtFilter)) {
        entry.times.push(cell.startTime.slice(0, 5));
      }
      map.set(cell.date, entry);
    }
    for (const entry of map.values()) entry.times.sort();
    return map;
  }, [cells, activePtFilter]);

  /** Vé đã có buổi để xem — nguồn của bộ lọc vé ở chế độ xem. */
  const filterableTickets = useMemo(
    () => tickets.filter((item) => (item.scheduledDays ?? 0) > 0),
    [tickets],
  );
  /*
   * Vé đang lọc phải nằm trong danh sách chọn được, nếu không Select rơi vào
   * trạng thái "có value nhưng không có option": ô hiện rỗng còn lịch thì trống
   * trơn, không dấu hiệu nào cho biết vì sao. Xảy ra với `?ticketId=` trỏ tới vé
   * chưa xếp buổi nào, và với vé vừa bị huỷ hết buổi.
   */
  const activeTicketFilter = filterableTickets.some((item) => String(item.id) === ticketFilter)
    ? ticketFilter
    : ALL_TICKETS;

  /** Buổi đã đặt trong kỳ, ghép sẵn vé để thẻ hover có tên gói / phòng gym. */
  const entriesByDate = useMemo(() => {
    const map = new Map<string, BookedSession[]>();
    for (const session of sessions ?? []) {
      // Lọc CHỈ ở chế độ xem. Ở chế độ đặt, lịch phải hiện buổi của mọi vé —
      // đó là cách khách thấy trùng ngày TRƯỚC khi bấm; ẩn bớt đi thì bộ lọc
      // lại trở thành nguyên nhân gây ra chính cái va chạm nó che mất.
      if (!booking && activeTicketFilter !== ALL_TICKETS
          && String(session.ticketId) !== activeTicketFilter) {
        continue;
      }
      const list = map.get(session.sessionDate) ?? [];
      list.push({ session, ticket: ticketById.get(session.ticketId) });
      map.set(session.sessionDate, list);
    }
    // Buổi có khung giờ lên trước theo giờ; buổi tự tập (không khung) xuống cuối.
    for (const list of map.values()) {
      list.sort((a, b) =>
        (a.session.ptSlotStart ?? "99:99").localeCompare(b.session.ptSlotStart ?? "99:99"),
      );
    }
    return map;
  }, [sessions, ticketById, booking, activeTicketFilter]);

  const days = useMemo(
    () => (ticket ? plannedDays(startDate, ticket.kind === "DAY" ? 1 : ticket.dayCount) : []),
    [ticket, startDate],
  );
  const dayIndexOf = useMemo(() => {
    const map = new Map<string, number>();
    days.forEach((day, index) => map.set(day, index + 1));
    return map;
  }, [days]);

  /*
   * Câu 29: cảnh báo trùng nhưng VẪN cho đặt.
   *
   * Gom theo NGÀY, không liệt kê từng buổi. Khách đặt gói 10 ngày mà đã có 3 vé
   * khác chạy song song thì bản cũ in ra 24 dòng "2026-09-11 — đã có buổi thuộc
   * vé #71", lặp cùng một ngày ba lần — một khối vàng dài hơn cả cái lịch nó
   * đang cảnh báo. Thứ khách cần biết là NGÀY NÀO bị trùng, còn trùng với vé nào
   * thì mở ngày đó ra xem.
   */
  const clashDates = useMemo(
    () => [...new Set((sessions ?? [])
      .filter((session) => session.status === "SCHEDULED"
        && session.ticketId !== ticket?.id && days.includes(session.sessionDate))
      .map((session) => session.sessionDate))].sort(),
    [sessions, days, ticket?.id],
  );

  /*
   * Báo bằng TOAST thay vì khối cố định trên trang: đây là lời nhắc một lần ngay
   * sau khi khách chốt ngày bắt đầu, không phải trạng thái phải nhìn suốt buổi
   * thao tác. Khối cũ đứng giữa thanh công cụ và lịch nên đẩy chính cái lịch
   * xuống dưới màn hình — cảnh báo che mất thứ nó bảo người ta đi kiểm tra.
   *
   * Khoá theo danh sách ngày: chỉ bắn lại khi TẬP NGÀY trùng đổi, không bắn theo
   * từng lần render.
   */
  const clashKey = clashDates.join(",");
  const lastClashKey = useRef("");
  const clashToast = useRef<string | undefined>(undefined);
  useEffect(() => {
    const activeKey = booking ? clashKey : "";
    if (activeKey === lastClashKey.current) return;
    if (clashToast.current) dismiss(clashToast.current);
    clashToast.current = undefined;
    lastClashKey.current = activeKey;
    if (!activeKey) return;
    const shown = clashDates.slice(0, CLASH_TOAST_MAX_DATES);
    const rest = clashDates.length - shown.length;
    clashToast.current = toast({
      type: "warning",
      title: t("clashTitle", { count: clashDates.length }),
      description: [
        shown.map((date) => fmt.date(fromIsoDate(date))).join(", "),
        rest > 0 ? t("clashMoreDates", { count: rest }) : "",
        t("clashHint"),
      ].filter(Boolean).join(" · "),
      duration: 7000,
    });
  }, [booking, clashKey, clashDates, dismiss, toast, t, fmt]);

  if (isLoading) return <LoadingSkeleton />;
  if (!tickets.length) {
    return <EmptyState title={t("noActiveTicket")} description={t("noActiveTicketHint")} />;
  }

  function resetSelection() {
    setStartDate("");
    setDayPts({});
    setOpenDay(null);
  }

  function enterBooking() {
    if (!schedulable.length) return;
    resetSelection();
    setMode("book");
  }

  function exitBooking() {
    resetSelection();
    setPtFilter(NO_PT);
    setMode("view");
  }

  function handleDayClick(date: string) {
    if (!ticket) return;
    if (ticket.kind === "DAY") {
      setStartDate(date);
      if (ticket.withPt) setOpenDay(date);
      return;
    }
    // Vé gói: lần bấm đầu chốt ngày bắt đầu, các lần sau là gán PT cho ngày đó.
    if (!startDate) {
      setStartDate(date);
      return;
    }
    if (dayIndexOf.has(date)) setOpenDay(date);
  }

  /** Chế độ xem: bấm vào ngày có buổi = mở chi tiết; ngày trống thì không làm gì. */
  function handleViewDayClick(date: string) {
    if (entriesByDate.has(date)) openDetails(date);
  }

  const dayWithoutPt = bookingTicket?.withPt ? days.find((_, index) => !dayPts[index + 1]) : undefined;
  const needsPtToday = dayWithoutPt === today;

  async function submit() {
    if (!ticket || !startDate || needsPtToday) return;
    try {
      const payload =
        ticket.kind === "DAY"
          ? {
              date: startDate,
              ptId: dayPts[1]?.ptProfileId ?? null,
              slotStart: dayPts[1]?.startTime ?? null,
            }
          : {
              startDate,
              days: Object.entries(dayPts).map<ScheduleDayPt>(([dayIndex, sel]) => ({
                dayIndex: Number(dayIndex),
                ptId: sel.ptProfileId,
                slotStart: sel.startTime,
              })),
            };
      await schedule.mutateAsync({ id: ticket.id, payload });
      toast({ type: "success", title: t("scheduled") });
      // Đặt xong là vé hết ngày để xếp -> trả về chế độ xem để khách thấy ngay
      // kết quả vừa đặt thay vì đứng lại trong một form không còn việc gì làm.
      exitBooking();
      if (!ticket.withPt) openDetails(startDate);
      else if (dayWithoutPt) openDetails(dayWithoutPt);
    } catch (error) {
      toast({ type: "error", title: toErrorMessage(error) });
    }
  }

  const assignedCount = Object.keys(dayPts).length;
  // Đếm theo những gì đang HIỆN trên lịch: lọc còn 3 buổi mà huy hiệu vẫn báo
  // 12 thì con số đó chỉ làm người xem nghi ngờ bộ lọc.
  // Đếm buổi CÒN HIỆU LỰC. Buổi đã huỷ vẫn nằm trên lịch để khách thấy ngày đó
  // đi đâu, nhưng gộp nó vào "buổi đã đặt trong kỳ" thì con số hứa nhiều hơn thực.
  const bookedCount = [...entriesByDate.values()].reduce(
    (total, list) =>
      total + list.filter(({ session }) =>
        session.status !== "CANCELLED_BY_CUSTOMER" && session.status !== "CANCELLED_BY_GYM").length,
    0,
  );

  function renderDay({ date, disabled }: CalendarDayContext) {
    const index = booking ? dayIndexOf.get(date) : undefined;
    /*
     * Ngày không bấm được thì KHÔNG đổ khung rảnh của PT vào: ô đã mờ và không
     * ăn click, nhưng vẫn đầy chip giờ xanh nên trông y như một ngày đặt được —
     * đó là cả một dải ngày đã qua ở đầu lưới tháng mời gọi những cú bấm không
     * dẫn tới đâu. Buổi ĐÃ ĐẶT thì vẫn hiện: quá khứ vẫn là lịch sử phải xem.
     */
    const slots = disabled ? undefined : slotsByDate.get(date);
    const entries = entriesByDate.get(date) ?? [];
    const chosen = index ? dayPts[index] : undefined;

    const content = (
      <>
        {index ? (
          <span className="text-[10px] font-bold text-primary">
            {t("dayOfPackage", { index })}
          </span>
        ) : null}

        {entries.map(({ session, ticket: sessionTicket }) => {
          // Buổi khách đã huỷ vẫn nằm trên lịch (ngày đó đã tiêu một ngày của
          // vé), nhưng phải NHÌN RA ngay là đã huỷ — cùng một chip xanh thì ô
          // đó nói dối rằng khách vẫn còn buổi tập hôm ấy.
          const cancelled = session.status === "CANCELLED_BY_CUSTOMER" || session.status === "CANCELLED_BY_GYM";
          return (
            <span
              key={session.id}
              className={cn(
                "truncate rounded px-1 py-0.5 text-[10px] font-semibold",
                cancelled
                  ? "bg-muted text-muted-foreground line-through"
                  : "bg-primary/15 text-primary",
              )}
              title={
                [session.groupClassName ?? sessionTicket?.ticketTypeName, session.gymBranchName ?? sessionTicket?.gymBranchName, session.ptName]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
            >
              {cancelled
                ? t("chipCancelled")
                : session.ptSlotStart
                  ? `${session.ptSlotStart.slice(0, 5)}${session.groupClassName || session.ptName ? ` · ${session.groupClassName ?? session.ptName}` : ""}`
                  : t(sessionTicket?.withPt && session.status === "SCHEDULED" ? "noPtYet" : "chipBooked")}
            </span>
          );
        })}

        {chosen ? (
          <span className="truncate rounded bg-primary px-1 py-0.5 text-[10px] font-semibold text-primary-foreground">
            {chosen.startTime.slice(0, 5)} · {chosen.ptName}
          </span>
        ) : null}

        {activePtFilter !== NO_PT && slots?.times.length ? (
          <>
            {slots.times.slice(0, 3).map((time) => (
              <span
                key={time}
                className="truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] font-medium text-primary"
              >
                {time}
              </span>
            ))}
            {slots.times.length > 3 ? (
              <span className="text-[10px] text-muted-foreground">
                +{slots.times.length - 3}
              </span>
            ) : null}
          </>
        ) : null}

        {/* Chưa lọc PT thì chỉ đếm — đổ hết chip của mọi PT vào ô tháng sẽ
            thành một bãi không đọc được. */}
        {activePtFilter === NO_PT && slots?.count ? (
          <span className="text-[10px] text-muted-foreground">
            {t("slotCount", { count: slots.count })}
          </span>
        ) : null}
      </>
    );

    // Thẻ hover CHỈ ở chế độ xem: đang chọn ngày mà popover bật lên theo chuột sẽ
    // che mất mấy ô bên cạnh và chặn đúng cú bấm khách đang nhắm tới.
    if (!booking && entries.length > 0) {
      return (
        <SessionHoverCard date={date} entries={entries} onDetail={() => openDetails(date)}
          onReview={setReviewTarget} reviewed={reviewed}>
          {content}
        </SessionHoverCard>
      );
    }

    return <div className="flex w-full flex-col gap-0.5 overflow-hidden">{content}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {bookingTicket ? t("title") : t("viewTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {bookingTicket
              ? bookingTicket.kind === "DAY"
                ? t("hintDay")
                : t("hintPackage", { days: bookingTicket.dayCount })
              : t("viewHint")}
          </p>
        </div>
      </div>

      {/*
        BE §4.1: buổi bị PT xin nghỉ vẫn nằm trên lịch (vé dùng được cả ngày),
        nên phải nói rõ ở đầu trang thay vì để khách tự phát hiện ô mất tên HLV.
      */}
      <PtCancellationBanner
        sessionIds={(sessions ?? []).map((session) => session.id)}
        onPickReplacement={(sessionId) => {
          const target = (sessions ?? []).find((session) => session.id === sessionId);
          if (target) openDetails(target.sessionDate, target.id);
        }}
      />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3">
        {bookingTicket ? (
          <>
            <label className="text-sm font-medium">{t("pickTicket")}</label>
            <Select
              value={String(bookingTicket.id)}
              onValueChange={(value) => {
                setTicketId(Number(value));
                resetSelection();
                setPtFilter(NO_PT);
              }}
            >
              <SelectTrigger className="h-9 w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {schedulable.map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {item.ticketTypeName} · {item.gymBranchName} (
                    {t("scheduledOf", { done: item.scheduledDays ?? 0, total: item.dayCount })})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {bookingTicket.withPt ? (
              <>
                <label className="ml-2 flex items-center gap-1.5 text-sm font-medium">
                  <UserRound className="size-4" /> {t("ptFilter")}
                </label>
                <Select value={activePtFilter} onValueChange={setPtFilter}>
                  <SelectTrigger className="h-9 w-56">
                    <SelectValue placeholder={t("ptFilterNone")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_PT}>{t("ptFilterNone")}</SelectItem>
                    {ptOptions.map((pt) => (
                      <SelectItem key={pt.id} value={String(pt.id)}>
                        {pt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            ) : null}

            {startDate ? (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={resetSelection}>
                <X className="mr-1 size-3.5" />
                {t("clearSelection")}
              </Button>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              className={cn(!startDate && "ml-auto")}
              onClick={exitBooking}
              disabled={schedule.isPending}
            >
              {t("cancelBooking")}
            </Button>

            {/* Ô "hôm nay" bị mờ cần một lời giải thích: không có nó, khách chỉ
                thấy một ngày không bấm được mà không hiểu vì sao. */}
            {!bookableToday ? (
              <p className="w-full text-xs text-muted-foreground">
                {closeTime ? t("closedTodayAt", { time: closeTime }) : t("closedToday")}
              </p>
            ) : null}

            {/* Đi từ trang một PT nhưng PT đó không có khung nào trong kỳ đang
                xem: nói thẳng, vì bộ lọc vừa tự nhả về "không lọc" và nếu im
                lặng thì khách tưởng hệ thống bỏ qua lựa chọn của mình. */}
            {intendedPtMissing ? (
              <p className="w-full rounded-lg border border-warning/30 bg-warning-muted px-3 py-2 text-xs font-semibold text-warning">
                {t("intendedPtNoSlot")}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <Badge variant="outline" className="gap-1">
              <CalendarDays className="size-3" />
              {t("bookedInPeriod", { count: bookedCount })}
            </Badge>

            {/* Một vé thì không có gì để lọc — ô chọn chỉ đứng đó gây nhiễu. */}
            {filterableTickets.length > 1 ? (
              <>
                <label className="flex items-center gap-1.5 text-sm font-medium">
                  <TicketIcon className="size-4" /> {t("ticketFilter")}
                </label>
                <Select value={activeTicketFilter} onValueChange={setTicketFilter}>
                  <SelectTrigger className="h-9 w-64">
                    <SelectValue placeholder={t("ticketFilterAll")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_TICKETS}>{t("ticketFilterAll")}</SelectItem>
                    {filterableTickets.map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        {item.ticketTypeName} · {item.gymBranchName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            ) : null}

            <span className="text-sm text-muted-foreground">
              {schedulable.length
                ? t("schedulableTickets", { count: schedulable.length })
                : t("noSchedulable")}
            </span>
            <Button className="ml-auto" onClick={enterBooking} disabled={!schedulable.length}>
              <CalendarPlus className="mr-2 size-4" />
              {t("enterBooking")}
            </Button>
          </>
        )}
      </div>

      <CalendarBoard
        view={view}
        onViewChange={setView}
        anchor={anchor}
        onAnchorChange={setAnchor}
        // Chế độ xem vẫn phải bấm được: ô bị disable thì trình duyệt bỏ luôn cả
        // sự kiện hover, và thẻ thông tin nhanh sẽ không bao giờ hiện ra.
        onDayClick={booking ? handleDayClick : handleViewDayClick}
        isDayDisabled={(date) => {
          if (!booking) return false;
          // Ngày đã qua thì không đặt được, và hôm nay cũng vậy một khi chi
          // nhánh đã đóng cửa — hai luật này BE đều chặn, mờ sẵn ở đây để khách
          // không phải chọn rồi mới biết.
          if (date < today) return true;
          if (date === today && !bookableToday) return true;
          // Sau khi chốt ngày bắt đầu của gói, chỉ các ngày TRONG gói mới thao
          // tác được — bấm ra ngoài không có nghĩa gì và chỉ gây hiểu nhầm.
          return ticket?.kind === "PACKAGE" && Boolean(startDate) && !dayIndexOf.has(date);
        }}
        dayClassName={({ date }) =>
          cn(
            !booking && entriesByDate.has(date) && "bg-primary/5",
            booking && dayIndexOf.has(date) && "bg-primary/5 ring-1 ring-inset ring-primary/40",
            booking && date === startDate && "ring-2 ring-primary",
          )
        }
        renderDay={renderDay}
      />

      {bookingTicket ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3">
          {startDate ? (
            <>
              <Badge variant="outline" className="gap-1">
                <CalendarDays className="size-3" />
                {bookingTicket.kind === "DAY"
                  ? fmt.date(fromIsoDate(startDate))
                  : t("packageRange", {
                      from: fmt.date(fromIsoDate(days[0])),
                      to: fmt.date(fromIsoDate(days[days.length - 1])),
                    })}
              </Badge>
              {bookingTicket.withPt ? (
                <span className="text-sm text-muted-foreground">
                  {t("ptAssigned", { done: assignedCount, total: days.length })}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-sm text-muted-foreground">
              {bookingTicket.kind === "DAY" ? t("pickDate") : t("pickStartDate")}
            </span>
          )}

          {dayWithoutPt && (
            <Button type="button" variant="outline" onClick={() => setOpenDay(dayWithoutPt)}>
              {t("choosePtForDate", { date: fmt.date(fromIsoDate(dayWithoutPt)) })}
            </Button>
          )}
          <Button
            className="ml-auto"
            disabled={!startDate || schedule.isPending || needsPtToday}
            onClick={submit}
          >
            <CalendarCheck className="mr-2 size-4" />
            {t(dayWithoutPt && !needsPtToday ? "bookDatesChoosePtLater" : "confirm")}
          </Button>
          {needsPtToday && <p className="w-full text-sm text-muted-foreground">{t("choosePtToday")}</p>}
        </div>
      ) : null}

      {bookingTicket && openDay && bookingTicket.withPt ? (
        <DayComposer
          branchId={bookingTicket.gymBranchId}
          date={openDay}
          dayIndex={dayIndexOf.get(openDay) ?? 1}
          /* PT đang lọc (thường là PT khách đi từ trang cá nhân) lên đầu hộp
             thoại — đỡ phải tìm lại tên đó cho từng ngày của vé gói. */
          preferredPtId={Number(activePtFilter) || intendedPtId}
          /* Vé quy định thời lượng buổi thì chỉ mời chọn khung đúng độ dài đó. */
          requiredMinutes={bookingTicket.minutesPerDay}
          singleSlotRequired={bookingTicket.singleSlotRequired}
          selected={dayPts[dayIndexOf.get(openDay) ?? 1] ?? null}
          onSelect={(sel) =>
            setDayPts((prev) => ({ ...prev, [dayIndexOf.get(openDay) ?? 1]: sel }))
          }
          onClear={() =>
            setDayPts((prev) => {
              const next = { ...prev };
              delete next[dayIndexOf.get(openDay) ?? 1];
              return next;
            })
          }
          onClose={() => setOpenDay(null)}
          loadingCells={cellsLoading}
        />
      ) : null}

      {detailDate && (entriesByDate.get(detailDate) ?? []).some(({ session }) =>
        !focusSessionId || session.id === focusSessionId) ? (
        <SessionDetailDialog
          date={detailDate}
          entries={(entriesByDate.get(detailDate) ?? []).filter(({ session }) =>
            !focusSessionId || session.id === focusSessionId)}
          onClose={() => setDetailDate(null)}
        />
      ) : null}
      {reviewTarget && <ReviewCreateDialog target={reviewTarget} onClose={() => setReviewTarget(null)} />}
    </div>
  );
}

export type { Ticket };
