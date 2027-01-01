/** Login page. Its look and greeting come from Settings, Login page. */
import LoginForm from '@/components/auth/LoginForm';
import LoginFrame from '@/components/auth/LoginFrame';
import { greetingFor, kampalaToday } from '@/lib/look/greetings';
import { appearance } from '@/lib/look/store';

export const metadata = {
  title: 'Sign In - Jeton',
  description: 'Sign in to your Jeton account',
};
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const { login } = await appearance();
  return <LoginFrame design={login} greeting={greetingFor(kampalaToday(), login.greetings)}><LoginForm /></LoginFrame>;
}
