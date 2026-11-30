import { api } from "@/services/api";
import type {
  GymCalendarDay,
  GymServiceItem,
  GymServiceRequest,
  MarketplaceTicketTypeParams,
  MarketplaceTicketTypePage,
  PaymentOrder,
  PtSlotCell,
  SessionCancellationQuote,
  SessionPtCancellation,
  PtCancellationPage,
  ScheduleTicketRequest,
  Ticket,
  TicketExpiryConfig,
  TicketPage,
  TicketPurchaseResult,
  TicketQuote,
  TicketQuoteRequest,
  TicketRefund,
  TicketRefundPage,
  TicketRefundPreview,
  TicketStatus,
  TicketStatusHistoryEntry,
  TicketType,
  TicketTypeRequest,
  TrainingSession,
} from "@/types/Ticket";
import type { Dispute } from "@/types/Dispute";
import type { PaginationParams } from "@/shared/types/pagination.type";

export type * from "@/types/Ticket";

const defaultPage = { page: 0, size: 20 };

export type TicketListParams = Partial<PaginationParams> & {
  status?: TicketStatus;
};

/**
 * Contract BE (mô hình vé):
 * - Catalog:   /gym/ticket-types, /marketplace/branches/{id}/ticket-types
 * - Mua vé:    /tickets/quote|purchase|my|{id}(/payment|/history|/cancel|/schedule)
 * - Buổi tập:  /sessions/my, /sessions/{id}(/date|/pt|/check-in|/review)
 * - Tìm PT:    /pt-availability/search|grid
 * - Gym:       /gym/calendar, /gym/tickets, /gym/sessions/{id}/confirm-pt
 * - PT:        /pt/shifts, /pt/sessions, /pt/leave-requests
 * - Admin:     /admin/tickets, /admin/ticket-refunds, /admin/config/ticket-expiry
 */
export const ticketService = {
  recordAttendance: (id: number, status: "PRESENT" | "ABSENT", reason: string) =>
    api.put<TrainingSession>(`/gym/sessions/${id}/attendance`, { status, reason }),

  reassignGymPt: (id: number, ptId: number, slotStart: string) =>
    api.put<TrainingSession>(`/gym/sessions/${id}/pt`, { ptId, slotStart }),

  saveSessionNote: (id: number, note: string) =>
    api.put<TrainingSession>(`/sessions/${id}/note`, { note }),
  // ---------------- Catalog (Gym) ----------------
  getPricingLimits: () => api.get<{
    maxTicketPrice: number;
    maxPtSurchargePerDay: number;
  }>("/gym/pricing-limits"),

  listTicketTypes: () => api.get<TicketType[]>("/gym/ticket-types"),

  createTicketType: (body: TicketTypeRequest) =>
    api.post<TicketType, TicketTypeRequest>("/gym/ticket-types", body),

  updateTicketType: (id: number, body: TicketTypeRequest) =>
    api.put<TicketType, TicketTypeRequest>(`/gym/ticket-types/${id}`, body),

  deactivateTicketType: (id: number) => api.deleteVoid(`/gym/ticket-types/${id}`),

  setTicketTypeStatus: (id: number, status: TicketType["status"]) =>
    api.patch<TicketType, { status: TicketType["status"] }>(
      `/gym/ticket-types/${id}/catalog-status`,
      { status },
    ),

  // ---------------- Dịch vụ kèm vé (V82) ----------------
  listServices: () => api.get<GymServiceItem[]>("/gym/services"),

  createService: (body: GymServiceRequest) =>
    api.post<GymServiceItem, GymServiceRequest>("/gym/services", body),

  updateService: (id: number, body: GymServiceRequest) =>
    api.put<GymServiceItem, GymServiceRequest>(`/gym/services/${id}`, body),

  deactivateService: (id: number) => api.deleteVoid(`/gym/services/${id}`),

  setServiceStatus: (id: number, status: GymServiceItem["status"]) =>
    api.patch<GymServiceItem, { status: GymServiceItem["status"] }>(
      `/gym/services/${id}/catalog-status`,
      { status },
    ),

  // ---------------- Catalog (công khai) ----------------
  listBranchTicketTypes: (branchId: number) =>
    api.get<TicketType[]>(`/marketplace/branches/${branchId}/ticket-types`),

  /** Dịch vụ kèm vé bán tại chi nhánh — dùng ở bước chọn dịch vụ khi mua. */
  listBranchServices: (branchId: number) =>
    api.get<GymServiceItem[]>(`/marketplace/branches/${branchId}/services`),

  /**
   * Duyệt vé và lớp nhóm trên toàn sàn, với chung bộ lọc và phân trang.
   */
  searchTicketTypes: (params: MarketplaceTicketTypeParams = {}) =>
    api.get<MarketplaceTicketTypePage>("/marketplace/catalog", {
      params: { page: 0, size: 12, ...params },
    }),

  // ---------------- Mua vé ----------------
  quote: (body: TicketQuoteRequest) =>
    api.post<TicketQuote, TicketQuoteRequest>("/tickets/quote", body),

  purchase: (body: TicketQuoteRequest) =>
    api.post<TicketPurchaseResult, TicketQuoteRequest>("/tickets/purchase", body),

  myTickets: (params: TicketListParams = {}) =>
    api.get<TicketPage>("/tickets/my", { params: { ...defaultPage, ...params } }),

  detail: (id: number) => api.get<Ticket>(`/tickets/${id}`),

  payment: (id: number) => api.get<PaymentOrder>(`/tickets/${id}/payment`),

  history: (id: number) => api.get<TicketStatusHistoryEntry[]>(`/tickets/${id}/history`),

  cancelUnpaid: (id: number) => api.post<Ticket>(`/tickets/${id}/cancel`),

  // ---------------- Đặt lịch ----------------
  schedule: (id: number, body: ScheduleTicketRequest) =>
    api.post<Ticket, ScheduleTicketRequest>(`/tickets/${id}/schedule`, body),

  mySessions: (from: string, to: string) =>
    api.get<TrainingSession[]>("/sessions/my", { params: { from, to } }),

  updateSessionDate: (sessionId: number, date: string, slotStart?: string, ptId?: number, branchId?: number) =>
    api.put<TrainingSession, { date: string; slotStart?: string; ptId?: number; branchId?: number }>(
      `/sessions/${sessionId}/date`, { date, slotStart, ptId, branchId },
    ),

  rescheduleSlots: (sessionId: number, date: string, branchId?: number) =>
    api.get<PtSlotCell[]>(`/sessions/${sessionId}/reschedule-slots`, { params: { date, branchId, includeAlternatives: true } }),

  setSessionPt: (sessionId: number, ptId: number, slotStart: string) =>
    api.put<TrainingSession, { ptId: number; slotStart: string }>(
      `/sessions/${sessionId}/pt`,
      { ptId, slotStart },
    ),

  removeSessionPt: (sessionId: number) =>
    api.delete<TrainingSession>(`/sessions/${sessionId}/pt`),

  checkIn: (sessionId: number) => api.post<TrainingSession>(`/sessions/${sessionId}/check-in`),
  issueAttendanceQr: (sessionId: number) =>
    api.post<{ code: string; expiresAt: string }>(`/sessions/${sessionId}/attendance/qr`),
  confirmAttendanceQr: (sessionId: number, code: string) =>
    api.post<TrainingSession>(`/gym/sessions/${sessionId}/attendance/confirm-qr`, { code }),
  recordProviderCheckIn: (sessionId: number) => api.post<TrainingSession>(`/sessions/${sessionId}/attendance/check-in`),
  checkOut: (sessionId: number) => api.post<TrainingSession>(`/sessions/${sessionId}/attendance/check-out`),

  /** V94: hỏi trước — huỷ buổi này bây giờ thì hoàn bao nhiêu. */
  cancelSessionQuote: (sessionId: number) =>
    api.get<SessionCancellationQuote>(`/sessions/${sessionId}/cancel-quote`),

  cancelSession: (sessionId: number, reason?: string) =>
    api.post<SessionCancellationQuote, { reason?: string }>(
      `/sessions/${sessionId}/cancel`,
      { reason },
    ),

  // ---------------- Tìm PT (hai chiều) ----------------
  /** Chọn giờ trước: PT nào của chi nhánh rảnh đúng khung này. */
  searchPtSlots: (branchId: number, date: string, startTime: string, minutes?: number) =>
    api.get<PtSlotCell[]>("/pt-availability/search", {
      params: { branchId, date, startTime, ...(minutes ? { minutes } : {}) },
    }),

  /**
   * Chọn PT trước (ptId) hoặc lưới gộp toàn chi nhánh (bỏ ptId).
   *
   * `minutes` = thời lượng buổi ghi trên vé. Có nó thì mỗi ô KHÔNG còn là một
   * slot của ca, mà là một khung có thể BẮT ĐẦU buổi dài ngần ấy phút — chuỗi
   * slot phía sau được phép vắt qua nhiều ca liền nhau, và `endTime` là điểm
   * kết thúc của cả chuỗi. Việc ghép do BE làm vì chỉ BE biết lưới ca.
   */
  ptSlotGrid: (branchId: number, from: string, to: string, ptId?: number, minutes?: number) =>
    api.get<PtSlotCell[]>("/pt-availability/grid", {
      params: {
        branchId, from, to,
        ...(ptId ? { ptId } : {}),
        ...(minutes ? { minutes } : {}),
      },
    }),

  // ---------------- Hậu mãi ----------------
  requestRefund: (ticketId: number, reason: string) =>
    api.post<TicketRefund, { reason: string }>(`/tickets/${ticketId}/refund-request`, { reason }),

  myRefunds: (params: Partial<PaginationParams> = {}) =>
    api.get<TicketRefundPage>("/tickets/refunds", { params: { ...defaultPage, ...params } }),

  /**
   * Bỏ sessionId = tranh chấp CẤP VÉ (đóng băng toàn bộ phần đang giữ); truyền
   * sessionId = tranh chấp CẤP BUỔI (chỉ đóng băng giá trị một ngày tập).
   */
  openDispute: (ticketId: number, reason: string, sessionId?: number) =>
    api.post<Dispute, { reason: string }>(
      `/tickets/${ticketId}/disputes`,
      { reason },
      { params: sessionId ? { sessionId } : undefined },
    ),

  reviewGym: (ticketId: number, rating: number, comment?: string, mediaIds?: number[]) =>
    api.post(`/tickets/${ticketId}/review`, { rating, comment, mediaIds }),

  reviewPt: (sessionId: number, rating: number, comment?: string, mediaIds?: number[]) =>
    api.post(`/sessions/${sessionId}/review`, { rating, comment, mediaIds }),

  // ---------------- Gym ----------------
  gymCalendar: (branchId: number, from: string, to: string) =>
    api.get<GymCalendarDay[]>("/gym/calendar", { params: { branchId, from, to } }),

  gymTickets: (
    params: Partial<PaginationParams> & { branchId?: number; from?: string; to?: string } = {},
  ) => api.get<TicketPage>("/gym/tickets", { params: { ...defaultPage, ...params } }),

  confirmPtSession: (sessionId: number, evidenceUrl: string, status: "PRESENT" | "ABSENT") =>
    api.post<TrainingSession, { evidenceUrl?: string; status: "PRESENT" | "ABSENT" }>(
      `/gym/sessions/${sessionId}/confirm-pt`,
      { evidenceUrl: status === "PRESENT" ? evidenceUrl : undefined, status },
    ),

  // ---------------- PT ----------------
  // BE V85: /pt/availability/daily (GET lẫn PUT) đã bị XOÁ HẲN — lịch do Gym xếp.
  // PT đọc ca ở shiftService.myShifts và xin nghỉ ở shiftService.submitLeave.
  ptSessions: (from: string, to: string) =>
    api.get<TrainingSession[]>("/pt/sessions", { params: { from, to } }),

  acknowledgePtSession: (id: number) => api.post<TrainingSession>(`/pt/sessions/${id}/acknowledge`),
  acknowledgeGymSession: (id: number) => api.post<TrainingSession>(`/gym/sessions/${id}/acknowledge`),
  cancelGymSession: (id: number, reason: string) =>
    api.post<TrainingSession>(`/gym/sessions/${id}/cancel`, { reason }),
  rebookGymCancellation: (id: number, request: { date: string; ptId?: number; slotStart?: string }) =>
    api.put<TrainingSession>(`/sessions/${id}/gym-rebooking`, request),
  cancelPtSession: (id: number, request: { reason: string; proposedDate?: string; proposedSlotStart?: string }) =>
    api.post<SessionPtCancellation, typeof request>(`/pt/sessions/${id}/cancel`, request),
  rebookPtSession: (id: number, request: { date: string; ptId: number; slotStart: string }) =>
    api.put<TrainingSession, typeof request>(`/sessions/${id}/pt-rebooking`, request),
  requestPtExtension: (id: number, reason: string) =>
    api.post<SessionPtCancellation, { reason: string }>(`/sessions/${id}/pt-cancellation/extension`, { reason }),
  gymPtCancellations: (page: number) =>
    api.get<PtCancellationPage>("/gym/pt-cancellations", { params: { page, size: 10 } }),
  ptExtensions: (page: number) =>
    api.get<PtCancellationPage>("/admin/ticket-refunds/pt-extensions", { params: { page, size: 10 } }),
  decidePtExtension: (id: number, request: { approved: boolean; days: number; note: string }) =>
    api.post<SessionPtCancellation, typeof request>(`/admin/ticket-refunds/pt-extensions/${id}/decision`, request),

  // ---------------- Buổi tập mất PT (BE §4.1) ----------------
  myPtCancellations: () =>
    api.get<SessionPtCancellation[]>("/sessions/pt-cancellations"),

  refundPtCancellation: (sessionId: number) =>
    api.post<SessionPtCancellation, Record<string, never>>(
      `/sessions/${sessionId}/pt-cancellation/refund`,
      {} as Record<string, never>,
    ),

  // ---------------- Admin ----------------
  adminTickets: (
    params: Partial<PaginationParams> & {
      status?: TicketStatus;
      gymProfileId?: number;
      customerUsername?: string;
    } = {},
  ) => api.get<TicketPage>("/admin/tickets", { params: { ...defaultPage, ...params } }),

  adminTicketDetail: (id: number) => api.get<Ticket>(`/admin/tickets/${id}`),

  adminRefunds: (params: Partial<PaginationParams> & { status?: TicketRefund["status"] } = {}) =>
    api.get<TicketRefundPage>("/admin/ticket-refunds", {
      params: { ...defaultPage, ...params },
    }),

  adminRefundPreview: (id: number) =>
    api.get<TicketRefundPreview>(`/admin/ticket-refunds/${id}/preview`),

  adminApproveRefund: (id: number, mode: "FULL" | "PARTIAL_ELAPSED", note?: string) =>
    api.post<TicketRefund, { mode: string; note?: string }>(
      `/admin/ticket-refunds/${id}/approve`,
      { mode, note },
    ),

  adminRejectRefund: (id: number, note: string) =>
    api.post<TicketRefund, { note: string }>(`/admin/ticket-refunds/${id}/reject`, { note }),

  getTicketExpiryConfig: () => api.get<TicketExpiryConfig>("/admin/config/ticket-expiry"),

  updateTicketExpiryConfig: (body: TicketExpiryConfig) =>
    api.put<TicketExpiryConfig, TicketExpiryConfig>("/admin/config/ticket-expiry", body),
};
