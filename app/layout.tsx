import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "OKF規程スタジオ", template: "%s | OKF規程スタジオ" },
  description: "Open Knowledge Formatのバンドルを閲覧・編集する",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-rule bg-paper px-4 sm:px-8">
          <Link href="/" className="font-semibold">
            OKF規程スタジオ
          </Link>
          <a
            className="link text-sm"
            href="https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md"
          >
            OKF仕様 v0.3
          </a>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8">
          {children}
        </main>
        <footer className="border-t border-rule px-4 py-4 text-sm text-muted sm:px-8">
          <code>npm run db:import</code> で取り込むと一覧に加わります
        </footer>
      </body>
    </html>
  );
}
