import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PwaRegister } from "./components/pwa-register";
import "./globals.css";
import "./theme-dark.css";
import { THEME_BOOT_SCRIPT } from "./lib/theme";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "LowVolt Studio",
    template: "%s · LowVolt Studio",
  },
  description:
    "Collaborative low-voltage blueprint design for security, access control, video, fire, and network systems.",
  icons: {
    icon: "/brand/lowvolt-studio-app-icon.png",
    shortcut: "/brand/lowvolt-studio-app-icon.png",
    apple: "/app-icons/icon-192.png",
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#061628",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The theme attribute is set by the boot script before React loads, so it differs from the server HTML on purpose.
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} /></head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
