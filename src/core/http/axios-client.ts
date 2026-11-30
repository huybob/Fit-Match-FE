import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { tokenStorage } from "@/core/auth/token-storage";
import { env } from "@/core/config/env";
import { HttpError } from "@/core/http/http-error";
import type { AuthResponse } from "@/types/Auth";
import { ApiErrorResponse, ApiResponse } from "@/shared/types/api-response.type";

type RefreshResponse = ApiResponse<AuthResponse>;
type RetryRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshRequest: Promise<string> | null = null;

export const axiosClient = axios.create({
  baseURL: env.apiBaseUrl,
  withCredentials: true,
  headers: {
    Accept: "application/json",
    "X-FitMatch-Request": "1",
  },
  paramsSerializer: (params) => {
    const searchParams = new URLSearchParams();

    Object.entries(params ?? {}).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;

      if (Array.isArray(value)) {
        value.forEach((item) => searchParams.append(key, String(item)));
        return;
      }

      searchParams.append(key, String(value));
    });

    return searchParams.toString();
  },
});

axiosClient.interceptors.request.use((config) => {
  const accessToken = tokenStorage.get()?.accessToken;
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

async function requestRefresh() {
  const response = await axios.post<RefreshResponse>(`${env.apiBaseUrl}/auth/refresh`, null,
    { withCredentials: true, headers: { "X-FitMatch-Request": "1" } });
  const auth = response.data.data;

  if (!response.data.success || !auth?.accessToken) {
    throw new Error(response.data.message ?? "Unable to refresh session");
  }

  tokenStorage.set({
    accessToken: auth.accessToken,
    expiresAt: Date.now() + (auth.expiresIn ?? 0),
  });
  return auth.accessToken;
}

export function refreshAccessToken(): Promise<string> {
  // A single shared HttpOnly cookie rotates across tabs; serialize requests using
  // the browser's origin-wide lock so simultaneous reloads never reuse a token.
  if (refreshRequest) return refreshRequest;
  const pending = (async () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request("fitmatch-refresh", requestRefresh);
    }
    return await requestRefresh();
  })().finally(() => { refreshRequest = null; });
  refreshRequest = pending;
  return pending;
}

axiosClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    const request = error.config as RetryRequestConfig | undefined;
    // F-1 (audit 2026-07-17): chỉ loại các endpoint cấp/làm mới phiên khỏi refresh-retry.
    // Trước đây loại cả /auth/change-password (endpoint cần Bearer) — token hết hạn
    // đúng lúc đổi mật khẩu sẽ fail thẳng thay vì được refresh.
    const NO_REFRESH_ENDPOINTS = ["/auth/login", "/auth/google", "/auth/refresh", "/auth/register", "/auth/logout"];
    const isAuthEndpoint = NO_REFRESH_ENDPOINTS.some((path) => request?.url?.startsWith(path));

    if (error.response?.status === 401 && request && !request._retry && !isAuthEndpoint && tokenStorage.hasSession()) {
      request._retry = true;

      try {
        const accessToken = await refreshAccessToken();
        request.headers.Authorization = `Bearer ${accessToken}`;
        return axiosClient(request);
      } catch {
        tokenStorage.clear();
        if (typeof window !== "undefined") window.dispatchEvent(new Event("fitmatch:auth-expired"));
      }
    }

    const payload = error.response?.data;

    throw new HttpError(
      payload?.message ?? error.message ?? "Unable to connect to FitMatch API",
      error.response?.status ?? 0,
      payload?.code ?? error.code ?? "NETWORK_ERROR",
      payload?.path,
      payload,
    );
  },
);
