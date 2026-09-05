import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Errand — Admin',
  description: 'Ops dashboard for the Umunnachi Errand Platform',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gray-100 font-body antialiased">{children}</body>
    </html>
  );
}
