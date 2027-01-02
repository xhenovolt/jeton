import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { NavigationWrapper } from '@/components/layout/NavigationWrapper';
import LayoutClient from './layout-client';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { PermissionProvider } from '@/components/providers/PermissionProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorBoundary } from '@/components/providers/ErrorBoundary';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  preload: false,
  fallback: ['system-ui', 'arial'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  preload: false,
  fallback: ['monospace'],
});

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || process.env.API_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')),
  title: 'Jeton — Founder Operating System',
  description: 'Institutional intelligence platform by Xhenvolt. Systems, deals, payments, invoices, and organizational intelligence.',
  keywords: ['jeton', 'founder os', 'business intelligence', 'xhenvolt'],
  authors: [{ name: 'Xhenvolt' }],
  creator: 'Xhenvolt',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/icon-32x32.png?v=2', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192x192.png?v=2', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png?v=2',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Jeton',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    title: 'Jeton — Founder Operating System',
    description: 'Institutional intelligence platform by Xhenvolt',
    images: [{ url: '/icons/icon-512x512.png', width: 512, height: 512 }],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#1a1a1a' },
  ],
};

/** Puts on the look of the last visit before the first paint, so a dark or coloured Jeton never flashes white. */
const LOOK_FIRST = `try{var l=JSON.parse(localStorage.getItem('jeton-look-now')),h=document.documentElement;if(l&&(l.mode!=='system'||l.dark===matchMedia('(prefers-color-scheme: dark)').matches)){h.setAttribute('style',l.style);h.dataset.style=l.data[0];h.dataset.shadow=l.data[1];if(l.dark)h.classList.add('dark')}}catch(e){}`;

/** The splash covers the first page of a visit from the first paint on. */
const SPLASH_FIRST = `try{if(/^\\/app(\\/|$)/.test(location.pathname)&&!sessionStorage.getItem('jeton_splash_shown'))document.documentElement.dataset.splash='on'}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <script dangerouslySetInnerHTML={{ __html: LOOK_FIRST }} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_FIRST }} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Jeton" />
        <link rel="apple-touch-startup-image" href="/icons/icon-512x512.png" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground transition-colors duration-300`}
      >
        <ErrorBoundary>
          <ThemeProvider>
            <PermissionProvider>
              <ToastProvider>
                {/* Navigation Wrapper - Only shows on /app routes */}
                <NavigationWrapper />

                {/* Layout wrapper with state management for mobile drawer */}
                <div className="flex min-h-screen flex-col">
                  <LayoutClient>
                    {children}
                  </LayoutClient>
                </div>
              </ToastProvider>
            </PermissionProvider>
          </ThemeProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
