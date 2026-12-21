import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin, Anek_Telugu } from "next/font/google";
import "./globals.css";

const anekLatin = Anek_Latin({
  subsets: ["latin"],
  variable: "--font-anek-latin",
  display: "swap",
});

const anekDevanagari = Anek_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-anek-devanagari",
  display: "swap",
});

const anekTelugu = Anek_Telugu({
  subsets: ["telugu"],
  variable: "--font-anek-telugu",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BoloKhata",
  description: "Your voice. Your ledger.",
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#000000',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="hi-IN"
      className={`${anekLatin.variable} ${anekDevanagari.variable} ${anekTelugu.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
