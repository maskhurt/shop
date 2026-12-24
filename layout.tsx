import type { Metadata, Viewport } from "next";
import Shell from "./shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shop agent",
  appleWebApp: { capable: true, title: "Shop agent" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};
export const viewport: Viewport = { themeColor: "#10213a", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>;
}
