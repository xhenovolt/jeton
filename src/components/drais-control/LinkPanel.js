'use client';

/** Top of the DRAIS Connection page: the key between the two systems, and this person's own link. */
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { Panel, Pill, Problem, field, sendJson, useLoad } from './kit';

export default function LinkPanel() {
  const load = useLoad('/api/drais/link'); const { showToast } = useToast(); const { user, hasPermission } = usePermissions();
  const [form, setForm] = useState({ email: '', password: '', totp: '' }); const [ask2fa, setAsk2fa] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [sure, setSure] = useState(false);
  const manage = user?.is_superadmin || hasPermission('drais.control');
  const run = async (body, method, done) => {
    setBusy(true); setError('');
    try { await sendJson('/api/drais/link', body, method); showToast(done, 'success'); setForm({ email: '', password: '', totp: '' }); setAsk2fa(false); setSure(false); load.reload(); } catch (e) { setError(e.message); if (e.needs2fa) setAsk2fa(true); }
    setBusy(false);
  };
  if (!load.data) return load.error ? <Problem error={load.error} retry={load.reload} /> : <SkeletonTable rows={3} cols={2} />;
  const { connection: c, me } = load.data; const ready = me.link !== 'none' || !me.code; // DRAIS accepted the signature
  const input = (name, label, more) => <label className="block text-sm font-medium text-foreground">{label}<input {...more} value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className={`${field} mt-1`} /></label>;
  return (
    <div className="space-y-6">
      <Panel title="1. Connect the two systems" note={c.address ? `DRAIS is at ${c.address}` : 'Jeton does not know the address of DRAIS. Set DRAIS_CONTROL_URL in its settings.'} actions={<Pill value={ready ? 'connected' : 'not connected'} tone={ready ? 'good' : 'warn'} />}>
        {!c.publicKey ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{c.canCreate ? 'Make a key first. Its secret half stays locked inside Jeton.' : 'ENCRYPTION_KEY is missing or wrong in the settings of Jeton. Without it Jeton cannot keep a key safely.'}</p>
            {manage && <Button disabled={busy || !c.canCreate} onClick={() => run({ action: 'create_key' }, 'POST', 'Key made')}>Make a key</Button>}
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            {!ready && <p className="text-foreground">{me.code === 'NOT_CONNECTED' || me.code === 'BAD_SIGNATURE' ? 'In the DRAIS Control Center open Access & security, Jeton, and paste this key:' : me.error}</p>}
            <div className="flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 basis-64 break-all rounded-md bg-muted px-3 py-2 text-xs text-foreground">{c.publicKey}</code>
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(c.publicKey).then(() => showToast('Key copied', 'success'), () => showToast('Select the key and copy it by hand', 'error'))}>Copy</Button></div>
            <p className="text-muted-foreground">Short form, the same in both systems: <span className="font-mono text-foreground">{c.fingerprint}</span></p>
            <div className="flex flex-wrap gap-2">
              {!ready && <Button size="sm" onClick={load.reload} disabled={load.loading}>I have pasted it</Button>}
              {manage && (sure ? <><span className="self-center text-foreground">The connection stops until the new key is pasted into DRAIS.</span><Button size="sm" variant="destructive" disabled={busy} onClick={() => run({ action: 'replace_key' }, 'POST', 'New key made')}>Make a new key</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Cancel</Button></> : <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Make a new key</Button>)}
            </div>
          </div>
        )}
      </Panel>
      {ready && c.publicKey && (
        <Panel title="2. Link your own account" actions={<Pill value={me.link === 'none' ? 'not linked' : me.link} />}>
          {me.link === 'none' ? (
            <form className="max-w-sm space-y-3" onSubmit={(e) => { e.preventDefault(); run({ action: 'link', ...form }, 'POST', 'Linked'); }}>
              <p className="text-sm text-muted-foreground">Use your own DRAIS Control Center sign-in. Jeton passes it to DRAIS once and does not keep it.</p>
              {input('email', 'Email', { type: 'email', required: true, autoComplete: 'off' })}
              {input('password', 'Control Center password', { type: 'password', required: true, autoComplete: 'off' })}
              {ask2fa && input('totp', 'Code from your authenticator app', { inputMode: 'numeric', maxLength: 7, autoComplete: 'one-time-code' })}
              <Button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Link my account'}</Button>
            </form>
          ) : (
            <div className="space-y-3 text-sm text-foreground">
              <p>You work in DRAIS as <b>{me.operator.name}</b> ({me.operator.email}).</p>
              {me.link === 'pending' && <p className="text-muted-foreground">A super admin still has to approve this in the DRAIS Control Center, under Jeton.</p>}
              {me.link === 'blocked' && <p className="text-muted-foreground">That DRAIS account is suspended or its access has ended.</p>}
              <div className="flex gap-2">{me.link === 'active' && <Link href="/app/dashboard/drais/control"><Button>Open DRAIS Control</Button></Link>}<Button variant="outline" disabled={busy} onClick={() => run({}, 'DELETE', 'Unlinked')}>Unlink</Button></div>
            </div>
          )}
        </Panel>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
