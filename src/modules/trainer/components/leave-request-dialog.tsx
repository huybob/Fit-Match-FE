"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/lib/toast-provider";
import { toErrorMessage } from "@/shared/utils/error.util";
import { shiftService } from "@/services/shift.service";
import { Button } from "@/shared/components/ui/button";
import {
  DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { fileService } from "@/services/file.service";
import { addDays, todayIso } from "@/modules/ticket/calendar-date.util";
import { trainerKeys } from "../query-keys";
import type { LeaveScope, LeaveType } from "@/types/Shift";

const MAX_LEAVE_DAYS = 366;

interface LeaveRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Form gửi đơn xin nghỉ. Ba phạm vi khác nhau đổi hẳn phần dưới của form:
 * cả ngày (không nhập gì thêm), theo ca (chọn ca), theo khoảng giờ (nhập giờ).
 *
 * Chồng đơn và hạn mức tháng do backend kiểm tra khi gửi. Lịch trùng được
 * kiểm tra khi gym duyệt. Form chỉ chặn những
 * lỗi nhìn vào form là thấy, để không tạo hai nguồn luật lệch nhau.
 */
export function LeaveRequestDialog({ open, onOpenChange }: LeaveRequestDialogProps) {
  const t = useTranslations("ptLeave");
  const tTypes = useTranslations("ptLeave.types");
  const tScopes = useTranslations("ptLeave.scopes");
  const { toast } = useToast();
  const client = useQueryClient();

  const today = todayIso();

  const [type, setType] = useState<LeaveType>("LEAVE");
  const [scope, setScope] = useState<LeaveScope>("FULL_DAY");
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [shiftIds, setShiftIds] = useState<number[]>([]);
  const [startTime, setStartTime] = useState("18:00");
  const [endTime, setEndTime] = useState("20:00");
  const [reason, setReason] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string }>();
  const [uploading, setUploading] = useState(false);

  const latestEndDate = fromDate ? addDays(fromDate, MAX_LEAVE_DAYS - 1) : undefined;
  const datesInvalid = !fromDate || !toDate || fromDate < today || toDate < fromDate;
  const rangeTooLong = Boolean(latestEndDate && toDate > latestEndDate);
  const shifts = useQuery({
    queryKey: trainerKeys.shifts(fromDate, toDate),
    queryFn: () => shiftService.myShifts(fromDate, toDate),
    enabled: open && scope === "SHIFT" && !datesInvalid && !rangeTooLong,
  });

  const shiftOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const shift of shifts.data ?? []) {
      if (shift.date < fromDate || shift.date > toDate) continue;
      map.set(
        shift.shiftId,
        [shift.branchName, `${shift.shiftName} (${shift.startTime.slice(0, 5)}–${shift.endTime.slice(0, 5)})`]
          .filter(Boolean).join(" · "),
      );
    }
    return [...map].map(([id, label]) => ({ id, label }));
  }, [fromDate, shifts.data, toDate]);

  const submit = useMutation({
    mutationFn: () =>
      shiftService.submitLeave({
        type,
        scope,
        fromDate,
        toDate,
        shiftIds: scope === "SHIFT" ? shiftIds : undefined,
        startTime: scope === "TIME_RANGE" ? startTime : undefined,
        endTime: scope === "TIME_RANGE" ? endTime : undefined,
        reason: reason.trim(),
        attachmentUrl: attachment?.url,
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: trainerKeys.all });
      toast({ type: "success", title: t("submitted") });
      onOpenChange(false);
    },
  });

  async function uploadAttachment(file: File) {
    setUploading(true);
    try {
      const result = await fileService.upload(file, "documents");
      setAttachment({ url: result.url, name: file.name });
    } catch (error) {
      toast({ type: "error", title: toErrorMessage(error) });
    } finally {
      setUploading(false);
    }
  }

  const shiftMissing = scope === "SHIFT" && (!shifts.isSuccess || shiftIds.length === 0
    || shiftIds.some(id => !shiftOptions.some(option => option.id === id)));
  const rangeInvalid = scope === "TIME_RANGE" && (!startTime || !endTime || startTime >= endTime);
  const disabled = submit.isPending || uploading || !reason.trim() || shiftMissing
    || rangeInvalid || datesInvalid || rangeTooLong;

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("needsApproval")}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) submit.mutate();
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("type")}</Label>
              <Select value={type} onValueChange={(value) => setType(value as LeaveType)}>
                <SelectTrigger aria-label={t("type")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LEAVE">{tTypes("LEAVE")}</SelectItem>
                  <SelectItem value="SICK">{tTypes("SICK")}</SelectItem>
                  <SelectItem value="BUSY">{tTypes("BUSY")}</SelectItem>
                  <SelectItem value="OTHER">{tTypes("OTHER")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{t("scope")}</Label>
              <Select value={scope} onValueChange={(value) => setScope(value as LeaveScope)}>
                <SelectTrigger aria-label={t("scope")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FULL_DAY">{tScopes("FULL_DAY")}</SelectItem>
                  <SelectItem value="SHIFT">{tScopes("SHIFT")}</SelectItem>
                  <SelectItem value="TIME_RANGE">{tScopes("TIME_RANGE")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="leave-from">{t("fromDate")}</Label>
              <Input
                id="leave-from"
                type="date"
                min={today}
                value={fromDate}
                onChange={(event) => {
                  const value = event.target.value;
                  setFromDate(value);
                  setShiftIds([]);
                  if (value && (!toDate || toDate < value)) setToDate(value);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="leave-to">{t("toDate")}</Label>
              <Input
                id="leave-to"
                type="date"
                min={fromDate}
                max={latestEndDate}
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  setShiftIds([]);
                }}
              />
            </div>
          </div>
          {datesInvalid && <p role="alert" className="text-sm text-destructive">{t("invalidDates")}</p>}

          {rangeTooLong && <p role="alert" className="text-sm text-destructive">{t("rangeTooLong", { max: MAX_LEAVE_DAYS })}</p>}

          {scope === "SHIFT" && !datesInvalid && !rangeTooLong ? (
            <div className="space-y-1.5">
              <Label>{t("shifts")}</Label>
              {shifts.isPending ? (
                <p role="status" className="text-sm text-muted-foreground">{t("loadingShifts")}</p>
              ) : shifts.isError ? (
                <div className="flex items-center gap-2">
                  <p role="alert" className="text-sm text-destructive">{t("shiftLoadError")}</p>
                  <Button size="sm" type="button" variant="outline" onClick={() => void shifts.refetch()}>
                    {t("retryShifts")}
                  </Button>
                </div>
              ) : shiftOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noShiftToPick")}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {shiftOptions.map((option) => {
                    const selected = shiftIds.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setShiftIds((prev) =>
                            selected
                              ? prev.filter((id) => id !== option.id)
                              : [...prev, option.id],
                          )
                        }
                        className={
                          selected
                            ? "rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm font-medium"
                            : "rounded-md border px-3 py-1.5 text-sm hover:border-primary"
                        }
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {scope === "TIME_RANGE" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="leave-start">{t("startTime")}</Label>
                <Input
                  id="leave-start"
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="leave-end">{t("endTime")}</Label>
                <Input
                  id="leave-end"
                  type="time"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                />
              </div>
              {rangeInvalid && <p role="alert" className="text-sm text-destructive sm:col-span-2">{t("invalidTimes")}</p>}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="leave-reason">{t("reason")}</Label>
            <Textarea
              id="leave-reason"
              rows={3}
              maxLength={1000}
              required
              value={reason}
              placeholder={t("reasonPlaceholder")}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="leave-file">{t("attachment")}</Label>
            <Input
              id="leave-file"
              type="file"
              disabled={uploading || submit.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setAttachment(undefined);
                if (file) void uploadAttachment(file);
              }}
            />
            {attachment ? (
              <p role="status" className="break-all text-xs text-success">{t("attachmentReady", { name: attachment.name })}</p>
            ) : null}
          </div>
          {submit.isError && <p role="alert" className="text-sm text-destructive">{toErrorMessage(submit.error)}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={disabled}>
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
