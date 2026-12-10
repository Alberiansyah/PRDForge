import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRDForge",
  description: "Ide → PRD terstruktur siap eksekusi agent coding",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>{children}</body>
    </html>
  );
}
