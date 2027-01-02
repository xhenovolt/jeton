'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { Menu } from 'lucide-react';
import { activeHref, quickAccessLinks } from '@/lib/navigation-config';
import { usePermissions } from '@/components/providers/PermissionProvider';

/**
 * Mobile Bottom Navigation Bar
 * 
 * Features:
 * - Visible only on mobile (< md breakpoint)
 * - Quick access to permitted routes only
 * - Menu button to trigger drawer
 * - Active route highlighting
 * - App-like feel
 */
export function MobileBottomNav({ onDrawerOpen }) {
  const pathname = usePathname();
  const { user, hasPermission } = usePermissions();

  // Filter quick access links by permission
  const visibleLinks = useMemo(() => {
    if (!user) return [];
    return quickAccessLinks.filter((link) => user.is_superadmin || !link.permission || hasPermission(link.permission)).slice(0, 4);
  }, [user, hasPermission]);

  const here = activeHref(pathname);
  const isActive = (href) => href === here;

  return (
    <motion.nav
      initial={{ y: 100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
      className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-background border-t border-border z-30 flex items-center"
      role="navigation"
      aria-label="Mobile navigation"
    >
      <div className="flex items-center w-full h-full">
        {/* Quick Links */}
        <div className="flex h-full items-center" style={{ flex: visibleLinks.length }}>
          {visibleLinks.map((link) => {
            const Icon = link.icon;
            const active = isActive(link.href);

            return (
              <Link
                key={link.id}
                href={link.href}
                className={`flex-1 flex flex-col items-center justify-center h-full py-2 px-1 transition-colors relative group ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-muted-foreground hover:text-foreground dark:hover:text-gray-200'
                }`}
                title={link.label}
                aria-current={active ? 'page' : undefined}
              >
                <motion.div
                  animate={{ scale: active ? 1.1 : 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <Icon size={24} />
                </motion.div>
                <span className="text-xs mt-1 font-medium text-center leading-none">
                  {link.label}
                </span>

                {/* Active indicator */}
                {active && (
                  <div
                    className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 to-purple-600"
                  />
                )}
              </Link>
            );
          })}
        </div>

        {/* Drawer Toggle Button */}
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onDrawerOpen}
          className="flex flex-col items-center justify-center flex-1 h-full py-2 px-1 text-muted-foreground hover:text-foreground transition-colors border-l border-border"
          title="More options"
          aria-label="Open navigation menu"
          data-drawer-trigger
        >
          <Menu size={24} />
          <span className="text-xs mt-1 font-medium text-center leading-none">Menu</span>
        </motion.button>
      </div>
    </motion.nav>
  );
}
