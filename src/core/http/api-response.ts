import { HttpError } from "@/core/http/http-error";

type ApiEnvelope<TData> = {
  success?: boolean;
  code?: string;
  message?: string;
  data?: TData;
};

export function unwrapApiData(response: ApiEnvelope<void>, allowEmpty: true): void;
export function unwrapApiData<TData>(response: ApiEnvelope<TData>): TData;
export function unwrapApiData<TData>(response: ApiEnvelope<TData>, allowEmpty = false): TData | undefined {
  if (!response.success || (!allowEmpty && response.data === undefined)) {
    throw new HttpError(
      response.message ?? "FitMatch API returned an invalid response",
      500,
      response.success ? "INVALID_API_RESPONSE" : (response.code ?? "INVALID_API_RESPONSE"),
      undefined,
      response,
    );
  }

  return response.data;
}
