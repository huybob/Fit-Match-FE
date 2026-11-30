"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ModerateReviewRequest,
  reviewService,
  ReportStatus,
  ReviewRequest,
  ReviewStatus,
} from "@/services/review.service";
import { reviewKeys } from "../query-keys";
import { getErrorStatus } from "@/shared/utils/error.util";
import { ticketService } from "@/services/ticket.service";
import { ticketKeys } from "@/modules/ticket/query-keys";
import { useAuthStore } from "@/modules/auth/auth.store";

/** Đầu vào tạo đánh giá — kind quyết định endpoint và id đi kèm. */
export type CreateReviewInput = { rating: number; comment?: string; mediaIds?: number[] } & (
  | { kind: "gym"; ticketId: number }
  | { kind: "pt"; sessionId: number }
);

const refresh = (c: ReturnType<typeof useQueryClient>) => () =>
  c.invalidateQueries({ queryKey: reviewKeys.all });

/**
 * scope customer -> /reviews/me; pt -> public /reviews/pt/{id}; gym -> operator's
 * own (mọi trạng thái). `targetType` tách đánh giá phòng gym khỏi đánh giá huấn
 * luyện viên — có nghĩa với CẢ scope gym lẫn scope customer (khách cũng chấm hai
 * đối tượng khác hẳn nhau và cần đọc riêng từng loại).
 */
export function useReviews(
  scope: "customer" | "pt" | "gym",
  id = 0,
  targetType?: "GYM" | "PT",
) {
  return useQuery({
    // targetType nằm trong key: đổi tab mà dùng lại cache của tab kia thì danh
    // sách hiện sai loại đúng một nhịp.
    queryKey: [...reviewKeys.list(scope, id), targetType ?? "all"],
    queryFn: () =>
      scope === "customer"
        ? reviewService.getMine({ targetType })
        : scope === "pt"
          ? reviewService.getPt(id)
          : reviewService.getGymOwn({ targetType }),
    enabled: scope === "customer" || scope === "gym" || id > 0,
  });
}

export function useSaveReview() {
  const c = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ReviewRequest }) =>
      reviewService.update(id, payload),
    onSuccess: refresh(c),
  });
}

/**
 * Tạo đánh giá. Hai mốc mở khác nhau nên hai đường khác nhau (câu 17 + 36):
 * phòng gym chấm theo VÉ khi đã dùng hết, HLV chấm theo BUỔI khi buổi đó xong.
 * Đối tượng đi trong đường dẫn nên endpoint nằm ở ticketService.
 *
 * Invalidate cả `tickets`: nút "Đánh giá" trên vé và trên buổi tập ẩn đi dựa
 * vào danh sách đánh giá của chính khách, không refresh thì nút vẫn mời lần hai
 * rồi nhận 409 "đã được đánh giá".
 */
export function useCreateReview() {
  const c = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReviewInput) =>
      input.kind === "gym"
        ? ticketService.reviewGym(input.ticketId, input.rating, input.comment, input.mediaIds)
        : ticketService.reviewPt(input.sessionId, input.rating, input.comment, input.mediaIds),
    onSuccess: () => Promise.all([
      c.invalidateQueries({ queryKey: reviewKeys.all }),
      c.invalidateQueries({ queryKey: ticketKeys.all }),
    ]),
  });
}

/**
 * Vé / buổi tập đã đánh giá rồi — nguồn để ẩn nút mời đánh giá.
 *
 * BE chặn bằng existsByTicket_Id / existsBySession_Id nên mọi trạng thái đánh
 * giá đều tính, kể cả cái đã bị kiểm duyệt gỡ; danh sách này lấy từ
 * /reviews/me nên khớp đúng luật đó.
 */
export function useMyReviewedTargets() {
  const user = useAuthStore((state) => state.user);
  const query = useQuery({
    queryKey: reviewKeys.list("customer-reviewed", user?.id),
    queryFn: async () => {
      const size = 200;
      const first = await reviewService.getMine({ page: 0, size });
      const items = [...(first.content ?? [])];
      for (let page = 1; page < (first.totalPages ?? 0); page++) {
        const next = await reviewService.getMine({ page, size });
        items.push(...(next.content ?? []));
      }
      return items;
    },
    enabled: user?.role === "ROLE_CUSTOMER",
  });
  const targets = useMemo(() => {
    const ticketIds = new Set<number>();
    const sessionIds = new Set<number>();
    for (const review of query.data ?? []) {
      if (review.ticketId != null) ticketIds.add(review.ticketId);
      if (review.sessionId != null) sessionIds.add(review.sessionId);
    }
    return { ticketIds, sessionIds };
  }, [query.data]);
  return { ...targets, ready: query.data !== undefined, error: query.error, refetch: query.refetch };
}

export function useDeleteReview() {
  const c = useQueryClient();
  return useMutation({ mutationFn: reviewService.remove, onSuccess: refresh(c) });
}

/**
 * UC-009: review công khai (VISIBLE) của một gym/PT cho trang marketplace.
 * Dùng cho khách vãng lai nên không cần đăng nhập; `size` để trang chi tiết
 * hiển thị thêm khi bấm "Xem thêm".
 */
export function usePublicReviews(scope: "gym" | "pt", id: number, size = 5) {
  return useQuery({
    queryKey: [...reviewKeys.list(`public-${scope}`, id), size],
    queryFn: () =>
      scope === "gym"
        ? reviewService.getGym(id, { page: 0, size })
        : reviewService.getPt(id, { page: 0, size }),
    enabled: id > 0,
  });
}

/** UC-009: điểm trung bình + phổ điểm sao của gym/PT cho trang chi tiết. */
export function useRatingSummary(scope: "gym" | "pt", id: number) {
  return useQuery({
    queryKey: [...reviewKeys.all, "rating", scope, id],
    queryFn: () =>
      scope === "gym" ? reviewService.getGymRating(id) : reviewService.getPtRating(id),
    enabled: id > 0,
  });
}

/** UC-070: báo cáo review công khai có vấn đề. */
export function useReportReview() {
  const c = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      reviewService.report(id, reason),
    // Nạp lại danh sách để cờ reportedByMe đổi nút thành "Đã báo cáo". Cả khi
    // BE trả 409 (đã có báo cáo chờ xử lý): danh sách đang hiển thị là bản cũ.
    onSuccess: refresh(c),
    onError: (e) => {
      if (getErrorStatus(e) === 409) void refresh(c)();
    },
  });
}

// ---- Moderator/Admin (UC-071) ----
export function useReviewsForModeration(page: number, status?: ReviewStatus) {
  return useQuery({
    queryKey: [...reviewKeys.all, "moderation", page, status],
    queryFn: () => reviewService.getForModeration(page, status),
  });
}

export function useReviewReports(status: ReportStatus = "OPEN", page = 0) {
  return useQuery({
    queryKey: [...reviewKeys.all, "reports", status, page],
    queryFn: () => reviewService.getReports(status, { page }),
  });
}

export function useModerateReview() {
  const c = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ModerateReviewRequest }) =>
      reviewService.moderate(id, payload),
    onSuccess: refresh(c),
  });
}

export function useResolveReport() {
  const c = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dismiss, note }: { id: number; dismiss?: boolean; note?: string }) =>
      dismiss ? reviewService.dismissReport(id, note) : reviewService.resolveReport(id, note),
    onSuccess: refresh(c),
  });
}
