import React from 'react';
import type { Metadata, Viewport } from 'next';
import Providers from '@/components/Providers';
import '../styles/tailwind.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'SkillMatch AI — Disaster & Volunteer Allocation Platform',
  description:
    'Hybrid AI + deterministic volunteer-to-task allocation engine for disaster relief, medical camps, and community safety.',
  icons: {
    icon: [{ url: '/favicon.ico', type: 'image/x-icon' }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
