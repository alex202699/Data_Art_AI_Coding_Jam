import type { ReactNode } from "react";

// Centered card layout for the public auth screens (Wireframe 2).
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="auth-shell">{children}</div>;
}
