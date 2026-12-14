import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import SystemBanners from '@/components/SystemBanners';
import { getPublicSettings } from '@/db/settings';
import { getUsageStats } from '@/scraper/rateLimiter';
import { ADMIN_COOKIE_NAME, isAdminSessionValid } from '@/utils/auth';
import { buildUpdateBannerStatus } from '@/utils/updateChecker';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'OpenFareScraper',
  description:
    'A self-hosted headless Chromium Google Flights & KAYAK scraper microservice with a REST API. Built for FlightSentry, compatible flight trackers, and custom API integrations.',
  icons: {
    icon: [
      { url: '/favicon/favicon.ico' },
      { url: '/favicon/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/favicon/apple-touch-icon.png', sizes: '180x180' }],
  },
  manifest: '/favicon/site.webmanifest',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  const initialAuthenticated = isAdminSessionValid(token);
  const initialSettings = initialAuthenticated ? getPublicSettings() : null;
  const initialEngineUsage = initialAuthenticated
    ? {
        google: getUsageStats('google'),
        kayak: getUsageStats('kayak'),
      }
    : null;
  const initialUpdateStatus = initialAuthenticated ? buildUpdateBannerStatus() : null;

  return (
    <html lang="en" className="dark">
      <body className="bg-gunmetal-canvas text-gunmetal-muted antialiased min-h-screen flex flex-col font-sans">
        <Navbar
          initialAuthenticated={initialAuthenticated}
          initialSettings={initialSettings}
          initialEngineUsage={initialEngineUsage}
        />
        <SystemBanners initialStatus={initialUpdateStatus} />
        <main className="flex-grow w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
        <Footer initialLatestVersion={initialUpdateStatus?.latestVersion ?? null} />
      </body>
    </html>
  );
}