import type { AuthUser } from "@/services/auth.service";

export type UserRole = NonNullable<AuthUser["role"]>;

// A-15 (audit 2026-07-17): mỗi role về đúng workspace sau login (UC-003).
// MODERATOR/FINANCE_ADMIN về thẳng trang nghiệp vụ vì /admin (tổng quan = báo cáo
// vận hành) yêu cầu quyền ADMIN|FINANCE_ADMIN — moderator vào sẽ bị BE trả 403.
export function getHomeRouteForRole(role?: AuthUser["role"]) {
  switch (role) {
    case "ROLE_ADMIN":
      return "/admin";
    case "ROLE_MODERATOR":
      return "/admin/disputes";
    case "ROLE_FINANCE_ADMIN":
      return "/admin/withdrawals";
    case "ROLE_GYM_OPERATOR":
      return "/gym";
    case "ROLE_PT":
      return "/trainer";
    default:
      return "/";
  }
}

/**
 * F-8: sau khi đăng nhập, quay lại trang người dùng định vào (?returnUrl=...),
 * mặc định là workspace của role. Chỉ nhận path nội bộ — "//evil.com" cũng bị
 * loại vì trình duyệt hiểu đó là URL tuyệt đối (chống open-redirect).
 */
export function getPostLoginRoute(role: AuthUser["role"], search?: string) {
  const query = search ?? (typeof window === "undefined" ? "" : window.location.search);
  const returnUrl = new URLSearchParams(query).get("returnUrl");
  const safeReturn = returnUrl && /^\/(?![\/\\])/.test(returnUrl) && !/[\\\u0000-\u001f\u007f]/.test(returnUrl)
    ? returnUrl
    : null;
  return safeReturn ?? getHomeRouteForRole(role);
}

export function roleSatisfies(userRole: UserRole | undefined, requiredRole: UserRole): boolean {
  return userRole === requiredRole;
}
