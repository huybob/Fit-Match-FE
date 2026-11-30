import { axiosClient } from "@/core/http/axios-client";
import { env } from "@/core/config/env";

export async function openSecureFile(url: string) {
  const apiOrigin = new URL(env.apiBaseUrl, window.location.origin).origin;
  const target = new URL(url, apiOrigin);
  if (!["http:", "https:"].includes(target.protocol)) {
    throw new Error("Invalid file URL");
  }

  if (target.origin !== apiOrigin || !target.pathname.startsWith("/api/files/")) {
    window.open(target.href, "_blank", "noopener,noreferrer");
    return;
  }

  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  try {
    const response = await axiosClient.get<Blob>(target.href, { responseType: "blob" });
    const objectUrl = URL.createObjectURL(response.data);
    if (tab) {
      tab.location.replace(objectUrl);
    } else {
      const download = document.createElement("a");
      download.href = objectUrl;
      download.download = target.pathname.split("/").pop() ?? "document";
      download.click();
    }
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
