import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Community farm loans",
  description: "Play-money demo of a one-year harvest loan funded in $100 units.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
