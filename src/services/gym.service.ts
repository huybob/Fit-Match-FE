import { api } from "@/services/api";
import type {
  BranchInput,
  BranchResponse,
  CreateGymPtInput,
  FacilityInput,
  FacilityResponse,
  GymDocumentDto,
  GymPolicy,
  GymPtPage,
  GymPtResponse,
  GymVerificationStatusResponse,
  OperatingHour,
  PendingPtCertification,
  PtCertInput,
  PtCertResponse,
  PtDocInput,
  PtDocResponse,
  PtStatusInput,
  SubmitGymRegistrationRequest,
  UpdateGymProfileInput,
  UpdateGymPtInput,
} from "@/types/Gym";
import type {
  PtAssignment,
  PtAssignmentInput,
  PtPerformance,
} from "@/types/Trainer";
import type { PaginatedResult, PaginationParams } from "@/shared/types/pagination.type";
import type { MediaImageType } from "@/types/Media";

/**
 * GymMediaResponse của BE (UC-016). Từ V64 ảnh nằm trong bảng media_assets nên
 * có thêm thumbnail/imageType/primary; các trường cũ giữ nguyên tên.
 */
export interface GymMediaItem {
  id: number;
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  branchId?: number | null;
  imageType?: MediaImageType;
  sortOrder?: number;
  primary?: boolean;
}

// Phase 2 cleanup: đã xóa cụm hàm legacy gọi endpoint không tồn tại trên BE
// (/gyms, /gyms/me, /gyms/{id}/close|reopen|logo|cover, /pt/partnerships/*).
// Cluster UI chết đi kèm (gym-workspace-pages, use-gym, gym/query-keys,
// gym/schemas) từng bị sót lại và làm tsc đỏ 26 lỗi — nay đã xóa nốt.
// Chỉ giữ contract thật.

const page = { page: 0, size: 20 };

export const gymService = {
  getVerificationStatus: () =>
    api.get<GymVerificationStatusResponse>("/gym/verification-status"),

  submitRegistration: (payload: SubmitGymRegistrationRequest) =>
    api.postRaw("/gym/registration", payload),

  resubmitRegistration: (payload: SubmitGymRegistrationRequest) =>
    api.putRaw("/gym/registration/resubmit", payload),

  // ── Gym verification documents (UC-012, B-4) ──
  listDocuments: () => api.get<GymDocumentDto[]>("/gym/documents"),
  addDocument: (payload: GymDocumentDto) =>
    api.post<GymDocumentDto, GymDocumentDto>("/gym/documents", payload),
  deleteDocument: (id: number) => api.deleteRaw(`/gym/documents/${id}`),

  // ── Gym profile (UC-44, UC-018) ──
  updateProfile: (payload: UpdateGymProfileInput) =>
    api.putRaw("/gym/profile", payload),
  setVisibility: (visible: boolean) =>
    api.putRaw("/gym/profile/visibility", { visible }),

  // ── Ảnh Gym/chi nhánh (UC-016, V64) ──
  // BE tự suy ra gym từ token nên FE không cần biết gymProfileId; file đi thẳng
  // lên Google Cloud Storage qua Media system dùng chung.
  listMedia: (branchId?: number) =>
    api.get<GymMediaItem[]>("/gym/media", { params: { branchId } }),
  uploadMedia: (
    files: File[],
    options: { branchId?: number; imageType?: MediaImageType; caption?: string } = {},
    onProgress?: (percent: number) => void,
  ) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return api.post<GymMediaItem[], FormData>("/gym/media", form, {
      params: {
        branchId: options.branchId,
        imageType: options.imageType,
        caption: options.caption,
      },
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        onProgress(Math.round((event.loaded * 100) / event.total));
      },
    });
  },
  deleteMedia: (id: number) => api.deleteRaw(`/gym/media/${id}`),

  // ── Operator workspace: branches (UC-50..52) ──
  listOwnBranches: () => api.get<BranchResponse[]>("/gym/branches"),
  getOwnBranch: (id: number) => api.get<BranchResponse>(`/gym/branches/${id}`),
  addBranch: (payload: BranchInput) =>
    api.post<BranchResponse, BranchInput>("/gym/branches", payload),
  editBranch: (id: number, payload: BranchInput) =>
    api.put<BranchResponse, BranchInput>(`/gym/branches/${id}`, payload),
  deactivateBranch: (id: number) => api.deleteRaw(`/gym/branches/${id}`),
  reactivateBranch: (id: number) => api.put<BranchResponse, undefined>(`/gym/branches/${id}/reactivate`, undefined),

  // ── Operator workspace: facilities (UC-47..49) ──
  listOwnFacilities: () => api.get<FacilityResponse[]>("/gym/facilities"),
  addFacility: (payload: FacilityInput) =>
    api.post<FacilityResponse, FacilityInput>("/gym/facilities", payload),
  editFacility: (id: number, payload: FacilityInput) =>
    api.put<FacilityResponse, FacilityInput>(`/gym/facilities/${id}`, payload),
  deactivateFacility: (id: number) => api.deleteRaw(`/gym/facilities/${id}`),

  // ── Operating hours + policies (UC-017, B-11) ──
  getOperatingHours: (branchId: number) =>
    api.get<OperatingHour[]>(`/gym/branches/${branchId}/operating-hours`),
  updateOperatingHours: (branchId: number, hours: OperatingHour[]) =>
    api.put<OperatingHour[], { hours: OperatingHour[] }>(
      `/gym/branches/${branchId}/operating-hours`, { hours }),
  getPolicies: () => api.get<GymPolicy>("/gym/policies"),
  updatePolicies: (payload: GymPolicy) =>
    api.put<GymPolicy, GymPolicy>("/gym/policies", payload),

  // Catalog dịch vụ/gói tập đã bị thay toàn phần bằng ticket-types (quyết định
  // #1, BE V68) — CRUD tương ứng nằm ở ticketService. Chỉ còn danh mục dịch vụ
  // dùng chung, vẫn do BE phục vụ ở /gym/service-categories.
  /** UC-024 (BE-7): danh mục dịch vụ khả dụng cho gym (chỉ đọc, active-only). */
  listServiceCategories: () =>
    api.get<{ id?: number; name?: string; description?: string }[]>("/gym/service-categories"),

  // ── Operator workspace: PT management (UC-019..021) ──
  /** `branchId` lọc về PT phụ trách đúng chi nhánh đó; bỏ trống = mọi chi nhánh. */
  listPts: (params: PaginationParams & { branchId?: number } = page) =>
    api.get<GymPtPage>("/gym/pts", { params }),
  getPt: (id: number) => api.get<GymPtResponse>(`/gym/pts/${id}`),
  createPt: (payload: CreateGymPtInput) =>
    api.post<GymPtResponse, CreateGymPtInput>("/gym/pts", payload),
  updatePt: (id: number, payload: UpdateGymPtInput) =>
    api.put<GymPtResponse, UpdateGymPtInput>(`/gym/pts/${id}`, payload),
  updatePtStatus: (id: number, payload: PtStatusInput) =>
    api.patch<GymPtResponse, PtStatusInput>(`/gym/pts/${id}/status`, payload),

  listPendingPtCerts: (pageNumber: number) =>
    api.get<PaginatedResult<PendingPtCertification>>("/gym/pts/certifications/pending", {
      params: { page: pageNumber, size: 10 },
    }),
  listPtCerts: (ptId: number) =>
    api.get<PtCertResponse[]>(`/gym/pts/${ptId}/certifications`),
  addPtCert: (ptId: number, payload: PtCertInput) =>
    api.post<PtCertResponse, PtCertInput>(`/gym/pts/${ptId}/certifications`, payload),
  updatePtCert: (ptId: number, certId: number, payload: PtCertInput) =>
    api.put<PtCertResponse, PtCertInput>(`/gym/pts/${ptId}/certifications/${certId}`, payload),
  reviewPtCert: (ptId: number, certId: number, approved: boolean) =>
    api.put<PtCertResponse, { approved: boolean }>(`/gym/pts/${ptId}/certifications/${certId}/review`, { approved }),
  deletePtCert: (ptId: number, certId: number) =>
    api.deleteRaw(`/gym/pts/${ptId}/certifications/${certId}`),

  listPtDocs: (ptId: number) =>
    api.get<PtDocResponse[]>(`/gym/pts/${ptId}/documents`),
  addPtDoc: (ptId: number, payload: PtDocInput) =>
    api.post<PtDocResponse, PtDocInput>(`/gym/pts/${ptId}/documents`, payload),
  deletePtDoc: (ptId: number, docId: number) =>
    api.deleteRaw(`/gym/pts/${ptId}/documents/${docId}`),

  // Lịch của PT không nằm ở service này: BE V85 chuyển quyền xếp lịch sang GYM,
  // và toàn bộ ca / phân ca / đơn nghỉ nằm ở shiftService (services/shift.service.ts).

  /** UC-022 (B-16): phân công PT vào chi nhánh (câu 24 — đích duy nhất). */
  listPtAssignments: (ptId: number) =>
    api.get<PtAssignment[]>(`/gym/pts/${ptId}/assignments`),
  addPtAssignment: (ptId: number, payload: PtAssignmentInput) =>
    api.post<PtAssignment, PtAssignmentInput>(`/gym/pts/${ptId}/assignments`, payload),
  removePtAssignment: (ptId: number, assignmentId: number) =>
    api.deleteRaw(`/gym/pts/${ptId}/assignments/${assignmentId}`),

  /** UC-023 (B-17): hiệu suất PT — rating, buổi hoàn thành/huỷ, tranh chấp. */
  getMyPtPerformance: () => api.get<PtPerformance>("/pt/performance"),
  getPtPerformance: (ptId: number) =>
    api.get<PtPerformance>(`/gym/pts/${ptId}/performance`),
};
