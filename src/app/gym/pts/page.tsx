"use client";

import { useRef, useState } from "react";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Pencil, Loader2, Award, FileText, Trash2, X, CalendarClock
} from "lucide-react";
import { PtOpsDialog } from "@/modules/gym/components/pt-ops-dialog";
import { PendingPtCertifications, pendingPtCertificationsKey } from "@/modules/gym/components/pending-pt-certifications";
import { PtScheduleCalendar } from "@/modules/trainer/components/pt-schedule-calendar";
import { todayIso } from "@/modules/ticket/calendar-date.util";
import { CertificationReviewBadge } from "@/modules/trainer/components/trainer-certifications";
import { gymService } from "@/services/gym.service";
import type {
  GymPtResponse, GymPtStatus, CreateGymPtInput, UpdateGymPtInput,
  PtCertResponse, PtCertInput, PtDocResponse
} from "@/types/Gym";
import { useToast } from "@/lib/toast-provider";
import { toErrorMessage } from "@/shared/utils/error.util";
import { openSecureFile } from "@/shared/utils/secure-file.util";
import { isVietnamPhone } from "@/shared/utils/phone.util";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Dialog } from "@/shared/components/ui/dialog";
import { MultiSelect } from "@/shared/components/ui/multi-select";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/shared/components/ui/select";
import { FileUpload } from "@/shared/components/common/file-upload";
import { IconButton } from "@/shared/components/ui/icon-button";
import { useTranslations } from "next-intl";
import { DataTable } from "@/shared/components/common/data-table";
import { Pagination } from "@/shared/components/ui/pagination";
import { UserAvatar } from "@/shared/components/common/user-avatar";

/* Chỉ giữ class; nhãn lấy từ gym.ptStatus.* trong component. */
const STATUS_CLS: Record<GymPtStatus, string> = {
  ACTIVE: "bg-success-muted text-success",
  INACTIVE: "bg-muted text-muted-foreground",
  SUSPENDED: "bg-destructive/10 text-destructive",
};

// ─────────────────────────────────────────────
// Certifications & documents dialog
// ─────────────────────────────────────────────
function PtCredentialsDialog({ pt, onClose }: { pt: GymPtResponse; onClose: () => void }) {
  const t = useTranslations();
  const ptId = pt.id!;
  const { toast } = useToast();
  const qc = useQueryClient();

  const [editingCert, setEditingCert] = useState<PtCertResponse | null>(null);
  const [showCertForm, setShowCertForm] = useState(false);
  const [cName, setCName] = useState("");
  const [cOrg, setCOrg] = useState("");
  const [cIssue, setCIssue] = useState("");
  const [cExpiry, setCExpiry] = useState("");
  const [cUrl, setCUrl] = useState("");
  const invalidCertDates = Boolean(cIssue && cExpiry && cExpiry < cIssue);

  const [docType, setDocType] = useState("");
  const [docUrl, setDocUrl] = useState("");

  const { data: certs = [] } = useQuery({
    queryKey: ["gym-pt-certs", ptId],
    queryFn: () => gymService.listPtCerts(ptId)
  });
  const { data: docs = [] } = useQuery({
    queryKey: ["gym-pt-docs", ptId],
    queryFn: () => gymService.listPtDocs(ptId)
  });

  function resetCert() {
    setShowCertForm(false); setEditingCert(null);
    setCName(""); setCOrg(""); setCIssue(""); setCExpiry(""); setCUrl("");
  }
  function editCert(c: PtCertResponse) {
    setEditingCert(c); setShowCertForm(true);
    setCName(c.name ?? ""); setCOrg(c.issuingOrganization ?? "");
    setCIssue(c.issueDate ?? ""); setCExpiry(c.expiryDate ?? ""); setCUrl(c.credentialUrl ?? "");
  }

  const saveCert = useMutation({
    mutationFn: (payload: PtCertInput) =>
      editingCert?.id != null
        ? gymService.updatePtCert(ptId, editingCert.id, payload)
        : gymService.addPtCert(ptId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gym-pt-certs", ptId] });
      resetCert();
      toast({ type: "success", title: t("gym.trainers.certSaved") });
    },
    onError: (e) => toast({ type: "error", title: t("common.states.error"), description: toErrorMessage(e) })
  });
  const delCert = useMutation({
    mutationFn: (certId: number) => gymService.deletePtCert(ptId, certId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gym-pt-certs", ptId] });
      qc.invalidateQueries({ queryKey: pendingPtCertificationsKey });
      toast({ type: "success", title: t("gym.trainers.certDeleted") });
    },
    onError: (e) => toast({ type: "error", title: t("common.states.error"), description: toErrorMessage(e) })
  });
  const reviewCert = useMutation({
    mutationFn: ({ id, approved }: { id: number; approved: boolean }) => gymService.reviewPtCert(ptId, id, approved),
    onSuccess: (_, { approved }) => {
      qc.invalidateQueries({ queryKey: ["gym-pt-certs", ptId] });
      qc.invalidateQueries({ queryKey: pendingPtCertificationsKey });
      toast({ type: "success", title: t(approved ? "certificationReview.APPROVED" : "certificationReview.REJECTED") });
    },
    onError: (e) => toast({ type: "error", title: toErrorMessage(e) }),
  });
  const addDoc = useMutation({
    mutationFn: () => gymService.addPtDoc(ptId, { documentType: docType.trim(), fileUrl: docUrl.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gym-pt-docs", ptId] });
      setDocType(""); setDocUrl("");
      toast({ type: "success", title: t("gym.trainers.docAdded") });
    },
    onError: (e) => toast({ type: "error", title: t("common.states.error"), description: toErrorMessage(e) })
  });
  const delDoc = useMutation({
    mutationFn: (docId: number) => gymService.deletePtDoc(ptId, docId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["gym-pt-docs", ptId] }); toast({ type: "success", title: t("gym.trainers.docDeleted") }); },
    onError: (e) => toast({ type: "error", title: t("common.states.error"), description: toErrorMessage(e) })
  });

  function submitCert() {
    if (!cName.trim()) { toast({ type: "warning", title: t("gym.trainers.certNameRequired") }); return; }
    if (invalidCertDates) return;
    saveCert.mutate({
      name: cName.trim(),
      issuingOrganization: cOrg.trim() || undefined,
      issueDate: cIssue || undefined,
      expiryDate: cExpiry || undefined,
      credentialUrl: cUrl.trim() || undefined
    });
  }
  function submitDoc() {
    if (!docType.trim() || !docUrl.trim()) { toast({ type: "warning", title: t("gym.trainers.docRequired") }); return; }
    addDoc.mutate();
  }

  return (
    <Dialog open title={t("gym.trainers.certsDialogTitle", { name: pt.displayName ?? pt.username ?? "" })} onClose={onClose}>
      <div className="space-y-6">
        {pt.id ? <PtScheduleCalendar ptId={pt.id} source="gym" compact /> : null}
        {/* Certifications */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground"><Award className="size-4 text-primary" /> {t("gym.trainers.certsTitle")}</h3>
            {!showCertForm && (
              <Button variant="link" size="inline" onClick={() => { resetCert(); setShowCertForm(true); }} className="flex gap-1 text-primary">
                <Plus className="size-3" />{t("common.actions.add")}</Button>
            )}
          </div>
          {(certs as PtCertResponse[]).length === 0 && !showCertForm ? (
            <p className="text-xs text-muted-foreground py-1">{t("gym.trainers.noCerts")}</p>
          ) : (
            <div className="space-y-2">
              {(certs as PtCertResponse[]).map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-muted/40 rounded-lg border border-border">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-foreground truncate">{c.name}</p>
                    {(c.issuingOrganization || c.issueDate) && (
                      <p className="text-[10px] text-muted-foreground truncate">{c.issuingOrganization}{c.issueDate ? ` · ${c.issueDate}` : ""}</p>
                    )}
                    <CertificationReviewBadge status={c.reviewStatus} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.credentialUrl && <Button type="button" size="sm" variant="outline" onClick={() => {
                      if (c.credentialUrl) void openSecureFile(c.credentialUrl).catch(error => toast({ type: "error", title: toErrorMessage(error) }));
                    }}>{t("certificationReview.viewFile")}</Button>}
                    {c.reviewStatus === "PENDING" && c.id != null ? (
                      <>
                        <Button type="button" size="sm" disabled={reviewCert.isPending} onClick={() => reviewCert.mutate({ id: c.id!, approved: true })}>{t("certificationReview.approve")}</Button>
                        <Button type="button" size="sm" variant="outline" disabled={reviewCert.isPending} onClick={() => reviewCert.mutate({ id: c.id!, approved: false })}>{t("certificationReview.reject")}</Button>
                      </>
                    ) : !c.reviewStatus || c.reviewStatus === "APPROVED" ? (
                      <IconButton tooltip={t("gym.trainers.editCert")} onClick={() => editCert(c)} className="size-8 text-muted-foreground hover:text-primary"><Pencil className="size-3.5" /></IconButton>
                    ) : null}
                    <IconButton tooltip={t("gym.trainers.deleteCert")} onClick={() => c.id && delCert.mutate(c.id)} className="size-8 text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></IconButton>
                  </div>
                </div>
              ))}
            </div>
          )}
          {showCertForm && (
            <div className="mt-2 p-3 bg-primary/10 rounded-lg border border-primary/20 space-y-2.5">
              <Input value={cName} onChange={e => setCName(e.target.value)} maxLength={200} placeholder={t("gym.trainers.certNameLabel")} className="h-9" />
              <Input value={cOrg} onChange={e => setCOrg(e.target.value)} maxLength={200} placeholder={t("gym.trainers.certOrgLabel")} className="h-9" />
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 space-y-1 text-xs font-semibold">
                  <span>{t("gym.trainers.issueDate")}</span>
                  <Input type="date" value={cIssue} onChange={e => setCIssue(e.target.value)} className="h-9 px-2.5" />
                </label>
                <label className="min-w-0 space-y-1 text-xs font-semibold">
                  <span>{t("gym.trainers.expiryDate")}</span>
                  <Input type="date" value={cExpiry} onChange={e => setCExpiry(e.target.value)} min={cIssue || undefined}
                    aria-invalid={invalidCertDates} aria-describedby={invalidCertDates ? "gym-cert-date-error" : undefined} className="h-9 px-2.5" />
                </label>
              </div>
              {invalidCertDates && <p id="gym-cert-date-error" role="alert" className="text-xs text-destructive">{t("gym.trainers.certDateRange")}</p>}
              <FileUpload value={cUrl} onChange={setCUrl} folder="documents" label={t("gym.trainers.uploadCert")} />
              <div className="flex gap-2">
                <Button onClick={submitCert} disabled={saveCert.isPending || invalidCertDates} className="h-8 px-4 bg-primary hover:bg-primary/90 text-primary-foreground text-xs gap-1.5">
                  {saveCert.isPending && <Loader2 className="size-3.5 animate-spin" />} {t("common.actions.save")}
                </Button>
                <Button onClick={resetCert} className="h-8 px-4 bg-card border border-border text-muted-foreground hover:bg-muted/40 shadow-none text-xs">{t("common.actions.cancel")}</Button>
              </div>
            </div>
          )}
        </div>

        {/* Documents */}
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground mb-2"><FileText className="size-4 text-primary" /> {t("gym.trainers.docsTitle")}</h3>
          {(docs as PtDocResponse[]).length === 0 ? (
            <p className="text-xs text-muted-foreground py-1">{t("gym.trainers.noDocs")}</p>
          ) : (
            <div className="space-y-2 mb-2">
              {(docs as PtDocResponse[]).map((doc) => (
                <div key={doc.id} className="flex items-center justify-between p-2.5 bg-muted/40 rounded-lg border border-border">
                  <p className="text-xs text-foreground truncate">{doc.documentType}</p>
                  <IconButton tooltip={t("gym.trainers.deleteDoc")} onClick={() => doc.id && delDoc.mutate(doc.id)} className="size-8 shrink-0 text-muted-foreground hover:text-destructive"><Trash2 className="size-3.5" /></IconButton>
                </div>
              ))}
            </div>
          )}
          <div className="p-3 bg-muted/40 rounded-lg border border-border space-y-2.5">
            <Input value={docType} onChange={e => setDocType(e.target.value)} placeholder={t("gym.trainers.docTypePlaceholder")} className="h-9" />
            <FileUpload value={docUrl} onChange={setDocUrl} folder="documents" label={t("gym.trainers.uploadDoc")} />
            <Button onClick={submitDoc} disabled={addDoc.isPending} className="h-8 px-4 bg-primary hover:bg-primary/90 text-primary-foreground text-xs gap-1.5">
              {addDoc.isPending && <Loader2 className="size-3.5 animate-spin" />} {t("gym.trainers.addDoc")}
            </Button>
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={onClose} className="h-9 px-5 bg-card border border-border text-muted-foreground hover:bg-muted/40 shadow-none gap-1.5">
            <X className="size-4" />{t("common.actions.close")}</Button>
        </div>
      </div>
    </Dialog>
  );
}

// ─────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────
export default function GymPtsPage() {
  const t = useTranslations();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<GymPtResponse | null>(null);
  const [credentialsPt, setCredentialsPt] = useState<GymPtResponse | null>(null);
  const [opsPt, setOpsPt] = useState<GymPtResponse | null>(null);

  // form fields
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const emailInput = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneSubmitted, setPhoneSubmitted] = useState(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  const phoneError = phone.trim() && !isVietnamPhone(phone)
    ? t("common.validation.phone")
    : editing && phoneSubmitted && !phone.trim() ? t("gym.trainers.phoneRequired") : "";
  const [displayName, setDisplayName] = useState("");
  /** id chi nhánh dạng chuỗi — MultiSelect làm việc với string[]. */
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [bio, setBio] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [experienceYears, setExperienceYears] = useState("");
  const birthDateInput = useRef<HTMLInputElement>(null);
  const experienceInput = useRef<HTMLInputElement>(null);
  const today = todayIso();
  const birthDateChanged = birthDate !== (editing?.birthDate ?? "");
  const enteredYears = experienceYears.trim();
  const experienceChanged = enteredYears !== String(editing?.experienceYears ?? "");
  const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
    ? Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - Number(today.slice(5) < birthDate.slice(5))
    : null;
  const maxExperience = age != null && age >= 18 ? age - 18 : null;
  let birthDateError = "";
  if (birthDateChanged && birthDate && (age == null || age < 18 || birthDate < "1900-01-01")) {
    birthDateError = t("gym.trainers.birthDateAdult");
  } else if (!birthDate && (editing?.birthDate || (experienceChanged && enteredYears))) {
    birthDateError = t("gym.trainers.birthDateRequired");
  }
  let experienceError = "";
  if ((birthDateChanged || experienceChanged) && enteredYears) {
    const years = Number(enteredYears);
    if (!/^\d+$/.test(enteredYears) || !Number.isSafeInteger(years) || years < 1) {
      experienceError = t("gym.trainers.experienceYearsInteger");
    } else if (maxExperience != null && years > maxExperience) {
      experienceError = maxExperience === 0
        ? t("gym.trainers.experienceYearsTooYoung")
        : t("gym.trainers.experienceYearsMaximum", { years: maxExperience });
    }
  }
  // Bug 15: chứng chỉ nhập ngay khi tạo PT (BE yêu cầu PT tồn tại trước nên
  // gom danh sách ở client, tạo PT xong mới lần lượt gọi addPtCert).
  const [newCerts, setNewCerts] = useState<PtCertInput[]>([]);
  const [ncName, setNcName] = useState("");
  const [ncOrg, setNcOrg] = useState("");
  const [ncIssue, setNcIssue] = useState("");
  const [ncExpiry, setNcExpiry] = useState("");
  const [ncUrl, setNcUrl] = useState("");
  const invalidNewCertDates = Boolean(ncIssue && ncExpiry && ncExpiry < ncIssue);

  function resetNewCertDraft() {
    setNcName(""); setNcOrg(""); setNcIssue(""); setNcExpiry(""); setNcUrl("");
  }
  function addNewCert() {
    if (!ncName.trim()) { toast({ type: "warning", title: t("gym.trainers.certNameRequired") }); return; }
    if (invalidNewCertDates) return;
    setNewCerts((prev) => [...prev, {
      name: ncName.trim(),
      issuingOrganization: ncOrg.trim() || undefined,
      issueDate: ncIssue || undefined,
      expiryDate: ncExpiry || undefined,
      credentialUrl: ncUrl.trim() || undefined,
    }]);
    resetNewCertDraft();
  }

  /**
   * Phân trang server-side: `GET /gym/pts` nhận Pageable. Trước đây trang tải cứng
   * `size: 100` và không có điều khiển nào — gym có hơn 100 PT thì phần dư biến mất
   * không dấu vết.
   */
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  /**
   * Lọc theo chi nhánh — 0 = mọi chi nhánh. Lọc ở SERVER chứ không ở client:
   * bảng đã phân trang server-side, lọc sau khi phân trang chỉ lọc được đúng
   * trang đang xem và tổng số dòng sẽ nói dối.
   */
  const [branchFilter, setBranchFilter] = useState(0);
  // Đổi số dòng mỗi trang hoặc đổi chi nhánh thì chỉ số trang cũ không còn tương
  // ứng — về trang đầu ngay trong lúc render để không bắn thừa một request cho
  // cặp (bộ lọc mới, trang cũ).
  const [lastPageArgs, setLastPageArgs] = useState({ pageSize, branchFilter });
  if (pageSize !== lastPageArgs.pageSize || branchFilter !== lastPageArgs.branchFilter) {
    setLastPageArgs({ pageSize, branchFilter });
    setPage(0);
  }

  const ptsQuery = useQuery({
    queryKey: ["gym-pts", page, pageSize, branchFilter],
    queryFn: () =>
      gymService.listPts({
        page,
        size: pageSize,
        ...(branchFilter ? { branchId: branchFilter } : {}),
      }),
    // Giữ bảng cũ trong lúc tải trang mới thay vì nháy skeleton.
    placeholderData: keepPreviousData,
  });
  const pts = ptsQuery.data?.content ?? [];
  const totalPts = ptsQuery.data?.totalElements ?? pts.length;
  const totalPtPages = ptsQuery.data?.totalPages ?? 1;

  // Chỉ chi nhánh đang hoạt động mới gán được PT (BE từ chối chi nhánh đã tắt) —
  // lọc ngay ở nguồn thay vì để người dùng chọn rồi mới báo lỗi.
  const branchesQuery = useQuery({ queryKey: ["gym-branches"], queryFn: gymService.listOwnBranches });
  const activeBranches = (branchesQuery.data ?? []).filter((b) => b.active && b.id != null);

  const saveMut = useMutation({
    mutationFn: async () => {
      if (editing?.id != null) {
        const payload: UpdateGymPtInput = {
          email: email.trim().toLowerCase() !== (editing.email ?? "").toLowerCase() ? email.trim() : undefined,
          displayName: displayName.trim(),
          bio: bio.trim() || undefined,
          specialization: specialization.trim() || undefined,
          serviceArea: serviceArea.trim() || undefined,
          birthDate: birthDateChanged ? birthDate : undefined,
          experienceYears: experienceChanged && enteredYears ? Number(enteredYears) : undefined,
          clearExperienceYears: experienceChanged && !enteredYears ? true : undefined,
          phone: phone.trim(),
        };
        return gymService.updatePt(editing.id, payload);
      }
      const payload: CreateGymPtInput = {
        username: username.trim(),
        email: email.trim(),
        password,
        phone: phone.trim() || undefined,
        displayName: displayName.trim(),
        bio: bio.trim() || undefined,
        specialization: specialization.trim() || undefined,
        serviceArea: serviceArea.trim() || undefined,
        birthDate: birthDate || undefined,
        experienceYears: enteredYears ? Number(enteredYears) : undefined,
        branchIds: branchIds.map(Number),
      };
      const created = await gymService.createPt(payload);
      // Bug 15: BE cần PT tồn tại trước (FK) — tạo xong mới thêm từng chứng chỉ.
      if (created?.id != null) {
        for (const cert of newCerts) {
          try {
            await gymService.addPtCert(created.id, cert);
          } catch (e) {
            toast({
              type: "warning",
              title: t("gym.trainers.certAddFailed", { name: cert.name ?? "" }),
              description: toErrorMessage(e),
            });
          }
        }
      }
      return created;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gym-pts"] });
      closeForm();
      toast({ type: "success", title: editing ? t("gym.trainers.updated") : t("gym.trainers.createdVerifyEmail") });
    },
    onError: (e) => toast({ type: "error", title: t("common.states.failed"), description: toErrorMessage(e) })
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: GymPtStatus }) =>
      gymService.updatePtStatus(id, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gym-pts"] });
      toast({ type: "success", title: t("gym.trainers.statusUpdated") });
    },
    onError: (e) => toast({ type: "error", title: t("common.states.error"), description: toErrorMessage(e) })
  });

  function openCreate() {
    setEditing(null);
    setUsername(""); setEmail(""); setPassword(""); setPhone("");
    setPhoneSubmitted(false);
    setDisplayName(""); setBio(""); setSpecialization(""); setServiceArea(""); setExperienceYears("");
    setBirthDate("");
    // Chỉ có đúng một chi nhánh đang hoạt động thì chọn sẵn — không bắt bấm thừa.
    setBranchIds(activeBranches.length === 1 ? [String(activeBranches[0].id)] : []);
    setNewCerts([]); resetNewCertDraft();
    setFormOpen(true);
  }
  function openEdit(pt: GymPtResponse) {
    setEditing(pt);
    setEmail(pt.email ?? "");
    setDisplayName(pt.displayName ?? ""); setBio(pt.bio ?? "");
    setSpecialization(pt.specialization ?? ""); setServiceArea(pt.serviceArea ?? "");
    setExperienceYears(pt.experienceYears != null ? String(pt.experienceYears) : "");
    setBirthDate(pt.birthDate ?? "");
    setPhone(pt.phone ?? "");
    setPhoneSubmitted(false);
    setFormOpen(true);
  }
  function closeForm() { setFormOpen(false); setEditing(null); }
  function save() {
    if ((email.trim() || !editing || editing.email) && !emailInput.current?.reportValidity()) return;
    if (!editing) {
      if (!username.trim() || !email.trim() || !password) {
        toast({ type: "warning", title: t("gym.trainers.credentialsRequired") }); return;
      }
      if (!/^[A-Za-z0-9._-]{3,50}$/.test(username.trim())) {
        toast({ type: "warning", title: t("gym.trainers.usernameRule") }); return;
      }
      // Khớp rule @StrongPassword phía BE: 8-100 ký tự, có ít nhất 1 chữ và 1 số
      if (password.length < 8 || password.length > 100 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        toast({ type: "warning", title: t("gym.trainers.passwordRule") }); return;
      }
      // Khớp @NotEmpty branchIds phía BE — chặn trước để khỏi mất công gửi.
      if (!branchIds.length) {
        toast({ type: "warning", title: t("gym.trainers.branchRequired") }); return;
      }
    }
    if (!displayName.trim()) { toast({ type: "warning", title: t("gym.trainers.displayNameRequired") }); return; }
    if ((editing && !phone.trim()) || phoneError) {
      setPhoneSubmitted(true);
      phoneInput.current?.focus();
      return;
    }
    if (birthDateError) { birthDateInput.current?.focus(); return; }
    if (experienceError) { experienceInput.current?.focus(); return; }
    saveMut.mutate();
  }

  return (
    <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-6">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("gym.trainers.title")}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t("gym.trainers.subtitle")}</p>
          </div>
          <Button onClick={openCreate} className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground">
            <Plus className="size-4" /> {t("gym.trainers.add")}
          </Button>
        </div>

        <PendingPtCertifications />
        <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
          {/*
            Lọc PT theo chi nhánh. Gym nhiều cơ sở thì "gym có ai" là câu hỏi
            thiếu vế — người xếp ca cần biết AI ĐANG Ở CHI NHÁNH NÀO. Gym một
            chi nhánh thì dải chip chỉ có một lựa chọn nên không hiện.
            Dùng CHI NHÁNH ĐANG HOẠT ĐỘNG làm nguồn lọc, nhưng cột bên dưới vẫn
            in cả chi nhánh đã tắt: PT còn dính ở chi nhánh tắt là việc gym phải
            thấy, không phải thứ nên giấu đi.
          */}
          {activeBranches.length > 1 && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-muted-foreground">
                {t("gym.trainers.branchFilterLabel")}
              </span>
              {[{ id: 0, name: t("marketplace.allBranches") }, ...activeBranches].map((b) => (
                <button
                  key={b.id ?? 0}
                  type="button"
                  onClick={() => setBranchFilter(b.id ?? 0)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    branchFilter === (b.id ?? 0)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>
          )}

          {/* DataTable đã có sẵn loading / lỗi / rỗng. Hai nhánh viết tay trước đây
              nuốt mất nhánh LỖI: API hỏng cũng ra "chưa có huấn luyện viên nào". */}
            <DataTable
              minWidth="46rem"
              rows={pts}
              rowKey={(pt) => String(pt.id)}
              loading={ptsQuery.isLoading}
              error={ptsQuery.isError}
              errorDescription={ptsQuery.error ? toErrorMessage(ptsQuery.error) : undefined}
              onRetry={() => ptsQuery.refetch()}
              /* Lọc ra rỗng khác với "gym chưa có PT nào": câu sau bảo người ta
                 đi tạo PT mới trong khi việc cần làm chỉ là bỏ lọc. */
              emptyTitle={
                branchFilter ? t("gym.trainers.emptyForBranch") : t("gym.trainers.empty")
              }
              columns={[
                {
                  key: "trainer",
                  header: t("gym.trainers.title"),
                  cell: (pt) => (
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        className="size-8"
                        src={pt.avatarUrl}
                        name={pt.displayName ?? pt.username}
                        tintSeed={pt.id}
                        fallbackClassName="text-xs font-bold"
                      />
                      <div>
                        <p className="text-[13px] font-semibold text-foreground">
                          {pt.displayName ?? pt.username}
                        </p>
                        <p className="text-[10px] text-muted-foreground">@{pt.username}</p>
                        {pt.emailVerified === false && (
                          <p className="text-xs font-medium text-warning">{t("gym.trainers.emailPending")}</p>
                        )}
                      </div>
                    </div>
                  ),
                },
                {
                  key: "branches",
                  header: t("gym.trainers.branchesLabel"),
                  cell: (pt) =>
                    pt.branches?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {pt.branches.map((b) => (
                          <span
                            key={b.id}
                            /* Chi nhánh đã tắt vẫn in ra nhưng ở dạng mờ + gạch
                               ngang: PT còn treo ở một cơ sở không còn chạy là
                               việc cần xử lý, giấu đi thì không ai biết. */
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              b.active
                                ? "bg-primary/10 text-primary"
                                : "bg-muted text-muted-foreground line-through"
                            }`}
                            title={b.active ? b.name : t("gym.trainers.branchInactive", { name: b.name })}
                          >
                            {b.name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      /* BE bắt buộc >=1 chi nhánh khi TẠO, nhưng phân công gỡ được
                         về sau — PT không chi nhánh nào thì không nhận được lịch,
                         phải nói ra chứ không để một ô gạch ngang. */
                      <span className="text-[11px] font-semibold text-warning">
                        {t("gym.trainers.noBranchAssigned")}
                      </span>
                    ),
                },
                {
                  key: "specialization",
                  header: t("gym.trainers.specialization"),
                  hideBelow: "md",
                  cellClassName: "text-xs text-muted-foreground",
                  cell: (pt) => pt.specialization ?? "—",
                },
                {
                  key: "experience",
                  header: t("gym.trainers.experience"),
                  hideBelow: "lg",
                  cellClassName: "text-xs text-muted-foreground",
                  cell: (pt) =>
                    pt.experienceYears != null
                      ? t("gym.trainers.years", { years: pt.experienceYears })
                      : "—",
                },
                {
                  key: "status",
                  header: t("common.table.status"),
                  // B-33: SUSPENDED chỉ do Admin đặt (BE luôn 409 nếu gym gửi) —
                  // khi bị đình chỉ hiện badge + lý do, không cho gym đổi.
                  cell: (pt) =>
                    pt.status === "SUSPENDED" ? (
                      <div>
                        <span
                          className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_CLS.SUSPENDED}`}
                        >
                          {t("gym.trainers.suspendedByAdmin")}
                        </span>
                        {pt.suspensionReason && (
                          <p className="mt-1 max-w-[220px] text-[10px] text-destructive">
                            {pt.suspensionReason}
                          </p>
                        )}
                      </div>
                    ) : (
                      <Select
                        value={pt.status ?? "ACTIVE"}
                        onValueChange={(v) =>
                          pt.id && statusMut.mutate({ id: pt.id, status: v as GymPtStatus })
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          className={`h-8 w-[150px] text-[11px] font-semibold ${STATUS_CLS[pt.status ?? "ACTIVE"]}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ACTIVE">{t("gym.ptStatus.ACTIVE")}</SelectItem>
                          <SelectItem value="INACTIVE">{t("gym.ptStatus.INACTIVE")}</SelectItem>
                        </SelectContent>
                      </Select>
                    ),
                },
                {
                  key: "actions",
                  header: t("common.table.actions"),
                  align: "right",
                  cell: (pt) => (
                    <div className="flex items-center justify-end gap-3">
                      <Button variant="link" size="inline"
 onClick={() => openEdit(pt)}
 className="flex gap-1 text-primary"
>
                        <Pencil className="size-3.5" />
                        {t("common.actions.edit")}
                      </Button>
                      <button
                        onClick={() => setCredentialsPt(pt)}
                        className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
                      >
                        <Award className="size-3.5" /> {t("gym.trainers.certsAndDocs")}
                      </button>
                      <button
                        onClick={() => setOpsPt(pt)}
                        className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-primary"
                      >
                        <CalendarClock className="size-3.5" /> {t("gym.trainers.operations")}
                      </button>
                    </div>
                  ),
                },
              ]}
              /* Bảng rỗng hoặc lỗi thì thanh phân trang không điều khiển được gì —
                 hiện cụm «‹ 1 ›» dưới thông báo lỗi chỉ gây hiểu nhầm là "còn trang khác". */
              footer={
                totalPts > 0 ? (
                  <Pagination
                    page={page}
                    zeroBased
                    totalPages={totalPtPages}
                    totalItems={totalPts}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                    disabled={ptsQuery.isFetching}
                  />
                ) : undefined
              }
            />
        </div>
      </div>

      {/* Create / edit dialog */}
      <Dialog open={formOpen} title={editing ? t("gym.trainers.editTitle") : t("gym.trainers.addTitle")} onClose={closeForm}>
        <div className="space-y-4">
          {editing?.id ? <PtScheduleCalendar ptId={editing.id} source="gym" compact /> : null}
          {editing && (
            <div>
              <label htmlFor="gym-pt-email" className="mb-1.5 block text-xs font-semibold text-muted-foreground">{t("auth.email")}</label>
              <Input id="gym-pt-email" ref={emailInput} value={email} onChange={(e) => setEmail(e.target.value)}
                type="email" required={Boolean(editing.email)} maxLength={255} aria-describedby="gym-pt-email-hint" />
              <p id="gym-pt-email-hint" className="mt-1 text-xs text-muted-foreground">{t("gym.trainers.emailChangeHint")}</p>
            </div>
          )}
          {!editing && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="gym-pt-username" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.accountLabel")} <span className="text-destructive">*</span></label>
                <Input id="gym-pt-username" value={username} onChange={e => setUsername(e.target.value)} maxLength={50} placeholder="pt_username" />
              </div>
              <div>
                <label htmlFor="gym-pt-email" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("auth.email")} <span className="text-destructive">*</span></label>
                <Input id="gym-pt-email" ref={emailInput} value={email} onChange={e => setEmail(e.target.value)}
                  type="email" maxLength={255} placeholder="pt@email.com" aria-describedby="gym-pt-email-hint" />
                <p id="gym-pt-email-hint" className="mt-1 text-xs text-muted-foreground">{t("gym.trainers.emailVerificationHint")}</p>
              </div>
              <div>
                <label htmlFor="gym-pt-password" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.passwordLabel")} <span className="text-destructive">*</span></label>
                <Input id="gym-pt-password" value={password} onChange={e => setPassword(e.target.value)} type="password" maxLength={100} placeholder="••••••••" />
              </div>
            </div>
          )}

          {/* UC-019/022: PT phải thuộc ít nhất một chi nhánh ĐANG HOẠT ĐỘNG. Chỉ hỏi
              khi tạo; sau đó đổi phân công ở tab "Phân công" (thêm/gỡ có luật riêng). */}
          {!editing && (
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                {t("gym.trainers.branchesLabel")} <span className="text-destructive">*</span>
              </label>
              <MultiSelect
                options={activeBranches.map((b) => ({ value: String(b.id), label: b.name ?? `#${b.id}` }))}
                value={branchIds}
                onValueChange={setBranchIds}
                placeholder={t("gym.trainers.branchesPlaceholder")}
                emptyMessage={t("gym.trainers.noActiveBranch")}
                aria-label={t("gym.trainers.branchesLabel")}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {activeBranches.length ? t("gym.trainers.branchesHint") : t("gym.trainers.noActiveBranch")}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="gym-pt-display-name" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.displayNameLabel")} <span className="text-destructive">*</span></label>
              <Input id="gym-pt-display-name" value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={120} placeholder={t("gym.trainers.displayNamePlaceholder")} />
            </div>
            {/* Sửa được cả khi tạo lẫn khi cập nhật — PT đổi số thì gym sửa ở đây. */}
            <div>
              <label htmlFor="gym-pt-phone" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("common.table.phone")}{editing ? " *" : ""}</label>
              <Input id="gym-pt-phone" ref={phoneInput} type="tel" inputMode="tel" required={Boolean(editing)}
                aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "gym-pt-phone-error" : undefined}
                value={phone} onChange={e => setPhone(e.target.value)} placeholder="0901 234 567" />
              {phoneError && (
                <p id="gym-pt-phone-error" role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
                  {phoneError}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="gym-pt-birth-date" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.birthDateLabel")}</label>
              <Input id="gym-pt-birth-date" ref={birthDateInput} type="date" min="1900-01-01" max={today}
                value={birthDate} onChange={e => setBirthDate(e.target.value)}
                aria-invalid={Boolean(birthDateError)} aria-describedby={birthDateError ? "gym-pt-birth-date-error" : undefined} />
              {birthDateError && <p id="gym-pt-birth-date-error" role="alert" className="mt-1.5 text-xs font-semibold text-destructive">{birthDateError}</p>}
            </div>
            <div>
              <label htmlFor="gym-pt-experience" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.experienceYearsLabel")}</label>
              <Input id="gym-pt-experience" ref={experienceInput} value={experienceYears}
                onChange={e => setExperienceYears(e.target.value)} inputMode="numeric" placeholder="3"
                aria-invalid={Boolean(experienceError)} aria-describedby="gym-pt-experience-feedback" />
              <p id="gym-pt-experience-feedback" role={experienceError ? "alert" : undefined}
                className={`mt-1.5 text-xs ${experienceError ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
                {experienceError || (maxExperience == null ? t("gym.trainers.experienceYearsHint")
                  : maxExperience === 0 ? t("gym.trainers.experienceYearsTooYoung")
                    : t("gym.trainers.experienceYearsRange", { years: maxExperience }))}
              </p>
            </div>
          </div>
          <div>
            <label htmlFor="gym-pt-specialization" className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.specialization")}</label>
            <Input id="gym-pt-specialization" value={specialization} onChange={e => setSpecialization(e.target.value)} maxLength={255} placeholder="Gym & Fitness" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.serviceAreaLabel")}</label>
            <Input value={serviceArea} onChange={e => setServiceArea(e.target.value)} maxLength={255} placeholder={t("gym.branches.cityPlaceholder")} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("gym.trainers.bioLabel")}</label>
            <Textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={2000} rows={3} placeholder={t("gym.trainers.bioPlaceholder")} />
          </div>

          {/* Bug 15: thêm chứng chỉ ngay khi tạo PT — trước đây phải tạo xong
              mới vào t("gym.trainers.certsAndDocs"), card PT hiển thị t("gym.trainers.certCount", { count: 0 }). */}
          {!editing && (
            <div className="rounded-lg border border-border p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-foreground mb-2">
                <Award className="size-3.5 text-primary" /> {t("gym.trainers.certsOptional")}
              </p>
              {newCerts.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  {newCerts.map((c, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{c.name}</p>
                        {(c.issuingOrganization || c.issueDate) && (
                          <p className="text-[10px] text-muted-foreground truncate">
                            {c.issuingOrganization}{c.issueDate ? ` · ${c.issueDate}` : ""}
                          </p>
                        )}
                      </div>
                      <IconButton
                        tooltip={t("gym.trainers.removeFromList")}
                        onClick={() => setNewCerts((prev) => prev.filter((_, idx) => idx !== i))}
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </IconButton>
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                <Input value={ncName} onChange={e => setNcName(e.target.value)} maxLength={200} placeholder={t("gym.trainers.certNamePlaceholder")} className="h-9" />
                <Input value={ncOrg} onChange={e => setNcOrg(e.target.value)} maxLength={200} placeholder={t("gym.trainers.certOrgLabel")} className="h-9" />
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 space-y-1 text-xs font-semibold">
                    <span>{t("gym.trainers.issueDate")}</span>
                    <Input type="date" value={ncIssue} onChange={e => setNcIssue(e.target.value)} className="h-9 px-2.5" />
                  </label>
                  <label className="min-w-0 space-y-1 text-xs font-semibold">
                    <span>{t("gym.trainers.expiryDate")}</span>
                    <Input type="date" value={ncExpiry} onChange={e => setNcExpiry(e.target.value)} min={ncIssue || undefined}
                      aria-invalid={invalidNewCertDates} aria-describedby={invalidNewCertDates ? "gym-new-cert-date-error" : undefined} className="h-9 px-2.5" />
                  </label>
                </div>
                {invalidNewCertDates && <p id="gym-new-cert-date-error" role="alert" className="text-xs text-destructive">{t("gym.trainers.certDateRange")}</p>}
                <FileUpload value={ncUrl} onChange={setNcUrl} folder="documents" label={t("gym.trainers.uploadCert")} />
                <Button onClick={addNewCert} disabled={invalidNewCertDates} className="h-8 px-4 bg-card border border-border text-primary hover:bg-primary/5 shadow-none text-xs gap-1">
                  <Plus className="size-3.5" /> {t("gym.trainers.addToList")}
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button onClick={closeForm} className="bg-card border border-border text-muted-foreground hover:bg-muted/40 shadow-none">{t("common.actions.cancel")}</Button>
            <Button onClick={save} disabled={saveMut.isPending} className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground">
              {saveMut.isPending && <Loader2 className="size-4 animate-spin" />} {t("common.actions.save")}
            </Button>
          </div>
        </div>
      </Dialog>

      {credentialsPt && (
        <PtCredentialsDialog pt={credentialsPt} onClose={() => setCredentialsPt(null)} />
      )}
      {opsPt && <PtOpsDialog pt={opsPt} onClose={() => setOpsPt(null)} />}
    </main>
  );
}
