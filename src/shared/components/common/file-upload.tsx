"use client";

import { useRef, useState } from "react";
import { UploadCloud, Loader2 } from "lucide-react";
import { fileService, resolveFileUrl, type UploadFolder } from "@/services/file.service";
import { useToast } from "@/lib/toast-provider";
import { toErrorMessage } from "@/shared/utils/error.util";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)(\?|$)/i;

function fileNameOf(url: string) {
  try {
    const clean = url.split("?")[0];
    // Trả null khi không rút được tên; nhãn dự phòng do component đặt để còn dịch được.
    return decodeURIComponent(clean.substring(clean.lastIndexOf("/") + 1)) || null;
  } catch {
    return null;
  }
}

function extOf(nameOrUrl: string) {
  const clean = nameOrUrl.split("?")[0];
  const dot = clean.lastIndexOf(".");
  const ext = dot >= 0 ? clean.slice(dot + 1) : "";
  return ext ? ext.toUpperCase().slice(0, 4) : "FILE";
}

/**
 * BUG-09: thuộc tính `accept` chỉ LỌC hộp thoại chọn tệp, không chặn — người dùng
 * đổi bộ lọc sang "All files" là chọn được .txt, và trước đây tệp sai định dạng
 * bị bỏ qua hoàn toàn im lặng nên không ai hiểu vì sao không đính kèm được.
 *
 * Hỗ trợ 3 dạng mục trong `accept`: đuôi (".pdf"), wildcard ("image/*") và MIME
 * đầy đủ ("application/pdf").
 */
function matchesAccept(file: File, accept: string) {
  const rules = accept.split(",").map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/** Danh sách định dạng cho phép, dạng đọc được để đưa vào thông báo lỗi. */
function acceptLabel(accept: string) {
  return accept
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => (r.endsWith("/*") ? r.replace("/*", "") : r.replace(/^\./, "").replace(/^.*\//, "")))
    .map((r) => r.toUpperCase())
    .join(", ");
}

export function FileUpload({
  value,
  onChange,
  folder = "documents",
  label,
  accept = "image/*,application/pdf",
  maxSizeMb = 10,
  disabled = false,
  className = "",
}: {
  value?: string;
  onChange: (url: string) => void;
  folder?: UploadFolder;
  label?: string;
  accept?: string;
  /** Giới hạn dung lượng (MB). Mặc định 10 — khớp MAX_FILE_SIZE_BYTES của FileController. */
  maxSizeMb?: number;
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  // Local preview + name for the file picked in this session (survives auth-only download endpoints).
  const [preview, setPreview] = useState("");
  const [localName, setLocalName] = useState("");
  const { toast } = useToast();

  async function handleFile(file?: File) {
    if (!file) return;
    // BUG-09: chặn TRƯỚC khi upload và nói rõ định dạng nào được chấp nhận —
    // trước đây tệp sai định dạng chỉ đơn giản là không đính kèm, không báo gì.
    if (!matchesAccept(file, accept)) {
      toast({
        type: "error",
        title: t("upload.unsupportedType"),
        description: t("upload.allowedFormats", { formats: acceptLabel(accept) }),
      });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    // BE (FileController.MAX_FILE_SIZE_BYTES) chặn ở 10MB. Không kiểm ở đây thì
    // người dùng phải chờ upload xong cả tệp mới biết là bị từ chối — với ảnh
    // chụp từ điện thoại (20-40MB) đó là cả phút chờ vô ích.
    const maxBytes = maxSizeMb * 1024 * 1024;
    if (file.size > maxBytes) {
      toast({
        type: "error",
        title: t("upload.tooLarge"),
        description: t("upload.maxSize", {
          max: maxSizeMb,
          size: (file.size / 1024 / 1024).toFixed(1),
        }),
      });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const res = await fileService.upload(file, folder);
      onChange(res.url);
      setLocalName(file.name);
      if (preview) URL.revokeObjectURL(preview);
      setPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : "");
    } catch (e) {
      toast({ type: "error", title: t("upload.failed"), description: toErrorMessage(e) });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function clear() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview("");
    setLocalName("");
    onChange("");
  }

  const displayName = localName || (value ? (fileNameOf(value) ?? t("upload.uploaded")) : null);
  const isImage = !!preview || (folder !== "documents" && !!value && IMAGE_RE.test(value));
  const imgSrc = preview || resolveFileUrl(value);

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        aria-label={label ?? t("upload.label")}
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {value ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imgSrc}
              alt="preview"
              className="size-11 rounded-lg object-cover border border-border shrink-0 bg-muted/40"
            />
          ) : (
            <div className="size-11 rounded-lg bg-primary/10 border border-primary/20 flex flex-col items-center justify-center shrink-0">
              <span className="text-[9px] font-bold text-primary leading-none">{extOf(displayName ?? "")}</span>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-success">{t("upload.done")}</p>
            <p className="text-[11px] text-muted-foreground truncate">{displayName}</p>
          </div>
          {!disabled && (
            <div className="flex items-center gap-2.5 shrink-0">
              <Button variant="link" size="inline"
 type="button"
 onClick={() => inputRef.current?.click()}
 disabled={uploading}
 className="text-[11px] text-primary disabled:opacity-50"
>
                {uploading ? t("upload.loading") : t("upload.replace")}
              </Button>
              <Button variant="link" size="inline"
 type="button"
 onClick={clear}
 className="text-[11px] text-destructive"
>{t("common.actions.delete")}</Button>
            </div>
          )}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full text-muted-foreground hover:border-primary hover:text-primary"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
        >
          {uploading ? (
            <>
              <Loader2 className="size-3.5 animate-spin" /> {t("upload.uploading")}
            </>
          ) : (
            <>
              <UploadCloud className="size-3.5" /> {label ?? t("upload.label")}
            </>
          )}
        </Button>
      )}
    </div>
  );
}
