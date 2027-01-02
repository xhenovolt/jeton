import { redirect } from 'next/navigation';

/** Replaced by HR Overview, Team and Payroll. Old links still arrive here. */
export default function OldHrPage() {
  redirect('/app/hrm');
}
