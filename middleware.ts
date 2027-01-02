/**
 * Middleware - Edge Runtime Safe
 *
 * PURE EDGE LOGIC ONLY:
 * - Reads cookies
 * - Validates session existence (cookie presence only — no DB access possible)
 * - Redirects unauthenticated users away from protected routes
 * - NO database access, NO crypto, NO Node-only APIs
 *
 * ─── IMPORTANT: loop-prevention rule ────────────────────────────────────────
 * The middleware MUST NOT redirect *away* from /login based on cookie presence
 * alone. The cookie may reference a session that has already expired in the DB.
 * If we redirect from /login → /app/dashboard and the app layout then finds an
 * invalid session and redirects back → /login, we get an infinite 307 loop.
 *
 * Auth-only routes (/login, /register) are therefore always allowed through.
 * "Already logged in" redirect is handled client-side in LoginForm after it
 * confirms the session is genuinely valid via /api/auth/me.
 * ────────────────────────────────────────────────────────────────────────────
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Routes that require a session cookie to access
const PROTECTED_PREFIXES = [
  '/app',
  '/setup-password',
];

/**
 * Extract session ID from cookie — edge-safe, no verification
 */
function getSessionCookie(request: NextRequest): string | null {
  return request.cookies.get('jeton_session')?.value ?? null;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = !!getSessionCookie(request);

  // ── DEBUG HEADER (visible in Vercel function logs) ───────────────────────
  const debugInfo = `path=${pathname} hasCookie=${hasSessionCookie}`;

  // A temporary password is checked against the database in the layouts of /app and
  // /setup-password. A cookie for it used to stay behind and send the next person
  // who signed in on the same browser to /setup-password without end.

  // ── PROTECTED ROUTES ─────────────────────────────────────────────────────
  // Only gate on cookie PRESENCE. Full session validation happens in the
  // server component layout (getCurrentUser) and in API route handlers.
  const isProtected = PROTECTED_PREFIXES.some(p => pathname.startsWith(p));
  if (isProtected && !hasSessionCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    console.info(`[Middleware] no cookie → /login (${debugInfo})`);
    return NextResponse.redirect(loginUrl);
  }

  // ── AUTH ROUTES: ALWAYS ALLOW THROUGH ───────────────────────────────────
  // /login and /register are intentionally NOT redirected away even when a
  // session cookie is present. The cookie may be stale/expired in the DB.
  // LoginForm handles the "already logged in" redirect client-side by calling
  // /api/auth/me first — this is the only safe way without DB access in edge.

  // ── EVERYTHING ELSE ──────────────────────────────────────────────────────
  return NextResponse.next();
}

/**
 * Matcher: run middleware on all page routes except static assets & API routes
 * API routes do their own auth inside the route handlers.
 */
export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|icons/|apple-touch-icon.png|manifest.json|public).*)',
  ],
};
