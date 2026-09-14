import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Errand — Umunnachi',
  description:
    'Hyper-local errands & deliveries in Umunnachi. Send home from anywhere in the world.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-body min-h-screen bg-white antialiased">{children}</body>
    </html>
  );
}
