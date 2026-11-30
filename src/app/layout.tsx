import type { Metadata } from "next";
import { headers } from "next/headers";
import { getLocale, getMessages } from "next-intl/server";
import { NextIntlClientProvider } from "next-intl";
import { AppProviders } from "@/core/providers/app-providers";
import { HTML_LANG, resolveLocale } from "@/i18n/config";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "FitMatch - Gym & PT Booking",
    template: "%s | FitMatch",
  },
  description:
    "Modern ecommerce interface for gym packages, personal trainers, booking, checkout and member profile.",
  // Keyword SEO giữ tiếng Việt: đây là từ khoá tìm kiếm thị trường VN, không phải text UI.
  keywords: [
    "quản lý phòng gym",
    "phần mềm fitness",
    "quản lý PT",
    "booking lịch tập",
    "gym SaaS",
    "QR check-in",
  ],
  openGraph: {
    title: "FitMatch OS - Workspace quản lý phòng gym",
    description:
      "Check lịch, quản lý PT, hội viên, QR check-in và booking lịch tập trong một workspace.",
    type: "website",
    locale: "vi_VN",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Locale đọc từ cookie qua request config của next-intl (URL không có prefix).
  const locale = resolveLocale(await getLocale());
  const messages = await getMessages();
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang={HTML_LANG[locale]} suppressHydrationWarning>
      <head>
        {/* No-flash: áp theme đã lưu / theo hệ điều hành TRƯỚC khi paint. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('fitmatch.theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.classList.toggle('dark',t==='dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full bg-background text-foreground antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppProviders>{children}</AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
