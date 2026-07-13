"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/providers";

const TABS = [
  { href: "/", label: "Board" },
  { href: "/teams", label: "Teams" },
  { href: "/epics", label: "Epics" },
];

// Authenticated app header (Wireframe 3): brand, nav tabs, user-email dropdown
// with Log out. All navigation is client-side (next/link) to keep the SPA.
export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the user menu on an outside click or Escape while it's open.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function onLogout() {
    await logout();
    router.push("/login");
  }

  // The Board tab stays active on its ticket sub-routes (/tickets/*).
  function isActive(href: string): boolean {
    if (href === "/")
      return pathname === "/" || pathname.startsWith("/tickets");
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <header className="app-header">
      <span className="brand">TICKET TRACKER</span>
      <nav>
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={isActive(t.href) ? "active" : ""}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <span className="spacer" />
      <div className="user-menu" ref={menuRef}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {user?.email ?? "Account"} ▾
        </button>
        {open && (
          <div className="dropdown">
            <button type="button" onClick={onLogout}>
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
