import type { Metadata, Viewport } from 'next';
import { Archivo, Barlow_Condensed } from 'next/font/google';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/forms';
import { ServiceWorker } from '@/components/service-worker';
import { isConfigured } from '@/lib/env';
import './globals.css';

const archivo = Archivo({ subsets: ['latin'], variable: '--font-archivo' });
const barlow = Barlow_Condensed({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-barlow' });

export const metadata: Metadata = {
  title: { default: 'Fantasy Fitness League', template: '%s · FFL' },
  description: 'Private fitness competitions with friends. Weekly fixtures, league tables and trophies, scored on your own goals.',
  applicationName: 'FFL',
  appleWebApp: { capable: true, title: 'FFL', statusBarStyle: 'black-translucent' },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }], apple: '/icons/apple-touch-icon.png' },
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: '#111312', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className={`${archivo.variable} ${barlow.variable}`}>
      <body>
        {isConfigured ? <ToastProvider>{children}</ToastProvider> : (
          <main className="mx-auto max-w-lg px-5 py-20">
            <h1 className="text-4xl">Connect Supabase to start</h1>
            <p className="mt-4 text-soft">Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, then restart or redeploy. The README has the steps.</p>
          </main>
        )}
        <ServiceWorker />
      </body>
    </html>
  );
}
