import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/current-user.js';

export const metadata = { title: 'Set your password - Jeton' };
export const dynamic = 'force-dynamic';

/** Only for somebody who is signed in with a temporary password. */
export default async function SetupPasswordLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.mustSetPassword) redirect('/app/dashboard');
  return children;
}
