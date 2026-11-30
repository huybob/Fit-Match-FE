import type { TrainingSession } from "@/types/Ticket";

export function canReviewTrainer(session: TrainingSession): boolean {
  return session.ptProfileId != null && (
    session.status === "DONE" || (session.status === "SCHEDULED" && Boolean(session.checkedOutAt))
  );
}
