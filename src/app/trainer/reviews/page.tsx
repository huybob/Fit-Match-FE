"use client";

import { TrainerPerformance } from "@/modules/trainer/components/trainer-performance";
import { TrainerReviewsPage } from "@/modules/review/components/review-pages";

export default function TrainerReviewsRoute() {
  return (
    <main className="flex-1 min-w-0 overflow-y-auto p-6">
      <TrainerPerformance />
      <TrainerReviewsPage />
    </main>
  );
}
