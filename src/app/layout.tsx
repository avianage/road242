import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/overpass/wght.css";
import { ServiceWorker } from "../components/service-worker.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Road242", template: "%s · Road242" },
  description: "Food and training on the road to 42 km.",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Road242", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef0ee" },
    { media: "(prefers-color-scheme: dark)", color: "#14181a" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
