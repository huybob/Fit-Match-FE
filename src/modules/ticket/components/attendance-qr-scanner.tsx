"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";

const attendanceCode = /^FMATT:[A-Za-z0-9_-]{32}$/;

export function AttendanceQrScanner({ busy, onConfirm }: { busy: boolean; onConfirm: (code: string) => void }) {
  const t = useTranslations("sessionAttendance");
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState<"cameraError" | "invalidQr" | null>(null);
  const [code, setCode] = useState("");
  const [scanned, setScanned] = useState(false);

  useEffect(() => {
    if (!camera) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const preview = video.current;
    async function open() {
      try {
        const { default: readQr } = await import("jsqr");
        if (disposed) return;
        const result = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (disposed || !preview) {
          result.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = result;
        preview.srcObject = stream;
        await preview.play();
        if (disposed) return;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable");
        timer = window.setInterval(() => {
          if (!preview.videoWidth || !preview.videoHeight) return;
          const scale = Math.min(1, 640 / preview.videoWidth);
          canvas.width = Math.round(preview.videoWidth * scale);
          canvas.height = Math.round(preview.videoHeight * scale);
          context.drawImage(preview, 0, 0, canvas.width, canvas.height);
          const frame = context.getImageData(0, 0, canvas.width, canvas.height);
          const qr = readQr(frame.data, frame.width, frame.height);
          if (!qr) return;
          if (!attendanceCode.test(qr.data)) {
            setError("invalidQr");
            return;
          }
          setCode(qr.data);
          setScanned(true);
          setError(null);
          setCamera(false);
        }, 175);
      } catch {
        if (!disposed) {
          setError("cameraError");
          setCamera(false);
        }
      }
    }
    void open();
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (preview) preview.srcObject = null;
    };
  }, [camera]);

  return (
    <div className="space-y-3">
      {camera ? <video ref={video} muted playsInline aria-label={t("examining")} className="max-h-72 w-full rounded bg-black" />
        : <Button variant="outline" disabled={busy} onClick={() => { setError(null); setScanned(false); setCamera(true); }}>{t("scanQr")}</Button>}
      {error && <p role="alert" className="text-destructive">{t(error)}</p>}
      {scanned && <p role="status">{t("scanned")}</p>}
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && attendanceCode.test(code.trim())) {
          setCamera(false);
          onConfirm(code.trim());
        }
      }}>
        <label className="block text-sm font-medium" htmlFor="attendance-code">{t("passcode")}</label>
        <Input id="attendance-code" value={code} onChange={(event) => { setCode(event.target.value); setScanned(false); }}
          placeholder={t("useCode")} maxLength={50} autoComplete="off" spellCheck={false} disabled={busy} />
        <Button type="submit" disabled={busy || !attendanceCode.test(code.trim())}>{t("confirmScan")}</Button>
      </form>
    </div>
  );
}
