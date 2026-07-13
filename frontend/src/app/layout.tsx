import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StoreProvider } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ticket Tracker",
  description: "Kanban-style ticket tracker",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>{children}</StoreProvider>
      </body>
    </html>
  );
}
