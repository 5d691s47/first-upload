import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "그때 그 시절 · 작업실 라디오",
  description: "우리의 말버릇을 채집하는 작은 라디오.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
