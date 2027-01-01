'use client';

import { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileDrawer } from '@/components/layout/MobileDrawer';
import { PageTitle } from '@/components/layout/PageTitle';
import { useHeartbeat } from '@/lib/use-heartbeat';
import SplashScreen from '@/components/SplashScreen';
import { initializeErrorLogger } from '@/lib/error-logger';

// Before the browser paints, so the dashboard never flashes ahead of the splash.
const useBeforePaint = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function LayoutClient({ children }) {
  useHeartbeat(); // Send heartbeat pings every tab is active
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  const pathname = usePathname();

  // ── Initialize global error logging on mount ──
  useEffect(() => {
    initializeErrorLogger();
  }, []);

  // Show splash screen once per session on /app routes.
  // This layout stays mounted from /login into the app, so it has to look again
  // on arrival: checking only on mount showed the splash after a reload, never
  // after signing in.
  const inApp = pathname.startsWith('/app');
  useBeforePaint(() => {
    if (inApp && !sessionStorage.getItem('jeton_splash_shown')) setShowSplash(true);
  }, [inApp]);

  const handleSplashFinished = useCallback(() => {
    setShowSplash(false);
    sessionStorage.setItem('jeton_splash_shown', '1');
  }, []);
  
  // Show navigation only on /app and /admin routes
  const showNavigation = pathname.startsWith('/app') || pathname.startsWith('/admin');
  
  // Monitor sidebar collapsed state
  useEffect(() => {
    const checkSidebarState = () => {
      const saved = localStorage.getItem('sidebar-collapsed');
      if (saved) setIsCollapsed(JSON.parse(saved));
    };

    checkSidebarState();

    // Listen for sidebar toggle events
    const handleSidebarToggle = () => {
      checkSidebarState();
    };

    window.addEventListener('sidebar-toggled', handleSidebarToggle);
    return () => window.removeEventListener('sidebar-toggled', handleSidebarToggle);
  }, []);
  
  // Adjust main padding based on navigation visibility and sidebar state
  // Mobile: No top padding (navigation is drawer), bottom padding for bottom nav
  // Desktop: Top padding for navbar, left padding for sidebar
  const sidebarWidth = isCollapsed ? '5rem' : '16rem';
  const mainClasses = showNavigation 
    ? `flex-1 md:pt-16 pb-16 md:pb-0 min-h-screen transition-all duration-300 ${isCollapsed ? 'md:ml-20' : 'md:ml-64'}`
    : 'flex-1 min-h-screen';
  
  const footerClasses = showNavigation
    ? `py-8 text-center text-sm transition-all duration-300 ${isCollapsed ? 'md:ml-20' : 'md:ml-64'}`
    : 'py-8 text-center text-sm';

  return (
    <>
      {/* Splash Screen — shown once per session like WhatsApp */}
      {showSplash && <SplashScreen onFinished={handleSplashFinished} />}

      {/* Page Title Bar - Only on /app routes */}
      {showNavigation && <PageTitle />}

      {/* Main Content Area */}
      <main className={mainClasses}>
        {children}
      </main>

      {/* Footer */}
      <footer className={footerClasses} style={{ background: 'var(--footer-bg)', color: 'var(--footer-text)', borderTop: '1px solid var(--sidebar-border)' }}>
        <p className="mb-1">
          © {new Date().getFullYear()} Jeton. Founder Operating System • v2.0
        </p>
        <p className="text-xs text-muted-foreground">
          Made with <span className="text-red-500">♥</span> by{' '}
          <a
            href="https://xhenvolt.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-300 transition-colors"
          >
            Xhenvolt
          </a>
        </p>
      </footer>

      {/* Mobile Bottom Navigation - Only on /app routes */}
      {showNavigation && (
        <MobileBottomNav 
          onDrawerOpen={() => setDrawerOpen(true)} 
        />
      )}

      {/* Mobile Drawer - Only on /app routes */}
      {showNavigation && (
        <MobileDrawer 
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </>
  );
}
