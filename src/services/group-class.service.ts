import { api } from "@/services/api";
import type { TicketPurchaseResult, TrainingSession } from "@/types/Ticket";

export interface GroupClassInput {
  name: string;
  branchId: number;
  ptId: number;
  date: string;
  startTime: string;
  durationMinutes: number;
  price: number;
  ptPrice?: number;
  description?: string;
  minParticipants?: number;
  capacity: number;
}

export interface GroupClass extends GroupClassInput {
  id: number;
  branchName: string;
  ptName: string;
  endTime: string;
  seatsLeft: number;
  state: "OPEN" | "CLOSED" | "CANCELLED";
  editable: boolean;
  deletable?: boolean;
  ticketPrice?: number;
  confirmedParticipants?: number;
}

type Provider = "gym" | "pt";

export const groupClassService = {
  catalogBranches: (params: { city?: string; district?: string }) =>
    api.get<Array<{ id: number; name: string; gymName: string }>>("/marketplace/catalog/group-branches", { params }),
  publicList: (gymId: number) => api.get<GroupClass[]>(`/marketplace/gyms/${gymId}/group-classes`),
  calendar: (provider: Provider, from: string, to: string) =>
    api.get<GroupClass[]>(`/${provider}/group-classes`, { params: { from, to } }),
  catalog: () => api.get<GroupClass[]>("/gym/group-classes"),
  roster: (provider: Provider, id: number) =>
    api.get<TrainingSession[]>(`/${provider}/group-classes/${id}/roster`),
  save: (input: GroupClassInput, id?: number) => id
    ? api.put<GroupClass, GroupClassInput>(`/gym/group-classes/${id}`, input)
    : api.post<GroupClass, GroupClassInput>("/gym/group-classes", input),
  close: (id: number) => api.post<GroupClass, Record<string, never>>(`/gym/group-classes/${id}/close`, {}),
  remove: (id: number) => api.deleteVoid(`/gym/group-classes/${id}`),
  cancel: (id: number) => api.post<GroupClass, Record<string, never>>(`/gym/group-classes/${id}/cancel`, {}),
  checkout: (id: number) =>
    api.post<TicketPurchaseResult, Record<string, never>>(`/group-classes/${id}/checkout`, {}),
  alternatives: (id: number) => api.get<GroupClass[]>(`/sessions/${id}/group-class-alternatives`),
  transfer: (id: number, groupClassId: number) =>
    api.put<TrainingSession, { groupClassId: number }>(`/sessions/${id}/group-class`, { groupClassId }),
};
