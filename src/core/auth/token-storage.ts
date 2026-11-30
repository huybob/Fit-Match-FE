export interface AuthTokens {
  accessToken: string;
  expiresAt: number;
}

export const SESSION_FLAG_COOKIE = "fitmatch.session";
let current: AuthTokens | null = null;

// Retire the old persistent bearer/refresh credentials on first load too.
if (typeof window !== "undefined") {
  try { window.localStorage.removeItem("fitmatch.auth.tokens"); } catch { /* Storage can be disabled. */ }
}
function setSessionFlag(present: boolean) {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${SESSION_FLAG_COOKIE}=${present ? "1" : ""}; path=/; max-age=${present ? 2592000 : 0}; samesite=lax${secure}`;
}
export const tokenStorage = {
  get(): AuthTokens | null { return typeof window === "undefined" ? null : current; },
  hasSession(): boolean { return typeof document !== "undefined" && document.cookie.split("; ").includes(`${SESSION_FLAG_COOKIE}=1`); },
  set(tokens: AuthTokens) { current = tokens; setSessionFlag(true); },
  clear() { current = null; setSessionFlag(false); },
};
