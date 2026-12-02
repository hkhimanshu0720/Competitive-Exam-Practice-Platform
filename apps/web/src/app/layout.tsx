import type { Metadata } from "next";
import "./globals.css";
import "./student/student.css";

export const metadata: Metadata = {
  title: "PrepPilot — Competitive Exam Practice",
  description: "A focused workspace for competitive exam preparation, practice tests, and progress tracking.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
