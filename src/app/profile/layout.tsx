"use client";

import { usePathname } from "next/navigation";
import { ReactNode } from "react";
import { AuthGuard } from "@/modules/auth/auth-guard";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const shared = pathname === "/profile" || pathname === "/profile/bank-accounts";
  return <AuthGuard roles={shared ? undefined : ["ROLE_CUSTOMER"]}>{children}</AuthGuard>;
}
