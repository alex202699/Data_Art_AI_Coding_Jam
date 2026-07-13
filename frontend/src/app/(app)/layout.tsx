"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/app/providers";

// Authenticated shell. Gates access client-side: while auth state is loading
// show nothing; once resolved, redirect unauthenticated users to /login.
export default function AppLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return null;
  }

  return (
    <>
      <AppHeader />
      <main className="app-main">{children}</main>
    </>
  );
}
