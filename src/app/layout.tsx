import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import ServiceWorker from "@/components/ServiceWorker";
import UpdateNotice from "@/components/UpdateNotice";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Purrductive — chores that care for your cat",
  description: "Turn household chores into coins, treats and toys for your animated virtual cat.",
  applicationName: "Purrductive",
  appleWebApp: { capable: true, title: "Purrductive", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f28c38",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        <UpdateNotice />
        <ServiceWorker />
        <Analytics />
      </body>
    </html>
  );
}
