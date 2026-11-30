import { AuthGuard } from "@/modules/auth/auth-guard";
import { SiteLayout } from "@/modules/layout/site-layout";
import { TicketRefundList } from "@/modules/ticket/components/ticket-refunds";

export default function CustomerTicketRefundsRoute() {
  return (
    <SiteLayout>
      <AuthGuard roles={["ROLE_CUSTOMER"]}>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
          <TicketRefundList scope="customer" />
        </main>
      </AuthGuard>
    </SiteLayout>
  );
}
