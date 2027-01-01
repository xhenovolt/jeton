'use client';

/** Settings, Appearance: how Jeton looks for this person on this device, and, for an administrator, for everyone. */
import { useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel, Pill, sendJson } from '@/components/drais-control/kit';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { GRADIENT_PRESETS, useTheme } from '@/components/providers/ThemeProvider';
import { cleanLook, COLOURS, lookVars, sideColours, STYLES } from '@/lib/look/looks';

const GROUPS = [...new Set(COLOURS.map((c) => c.group))];
const chosen = 'ring-2 ring-[var(--theme-primary)] ring-offset-2 ring-offset-card';

/** A tiny Jeton page in a style, drawn with that style's own colours. */
function Sample({ look, dark }) {
  const v = lookVars(look, dark); const of = (k, or) => (v[k] ? `rgb(${v[k]})` : or); const side = sideColours(look, dark);
  const line = of('--border', dark ? '#333333' : '#e5e5e5'); const radius = `calc(${v['--radius'] ?? '0.625rem'} * 0.6)`; const main = v['--primary'] ? `rgb(${v['--primary']})` : '#3b82f6'; const ink = of('--foreground', dark ? '#fafafa' : '#0a0a0a');
  const card = { background: of('--card', dark ? '#171717' : '#ffffff'), border: `1px solid ${line}`, borderRadius: radius };
  return (
    <span aria-hidden className="flex h-24 w-full overflow-hidden" style={{ background: of('--background', dark ? '#0a0a0a' : '#ffffff') }}>
      <span className="flex w-1/4 flex-col gap-1.5 p-2" style={{ background: side?.bg ?? (dark ? '#0f172a' : '#ffffff'), borderRight: `1px solid ${side?.border ?? line}` }}>{[0, 1, 2, 3].map((i) => <i key={i} className="h-1.5 rounded-full" style={{ background: side ? side.muted : i ? line : main, opacity: i && side ? 0.5 : 1 }} />)}</span>
      <span className="flex flex-1 flex-col gap-2 p-2">
        <span className="flex gap-2">{[0, 1].map((i) => <span key={i} className="flex h-9 flex-1 flex-col justify-center gap-1 px-2" style={card}><i className="h-1 w-1/2 rounded-full" style={{ background: ink, opacity: 0.4 }} /><i className="h-1.5 w-3/4 rounded-full" style={{ background: ink }} /></span>)}</span>
        <span className="flex flex-1 items-center justify-end px-2" style={card}><i className="h-3.5 w-10" style={{ background: main, borderRadius: radius }} /></span>
      </span>
    </span>
  );
}

export default function AppearancePage() {
  const t = useTheme(); const { hasPermission } = usePermissions(); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const look = { colour: t.accent, custom: t.customAccent?.primary, style: t.style };
  const forAll = async (value, done) => {
    setBusy(true); setNote(null);
    const r = await sendJson('/api/settings/appearance', { look: value }, 'PUT').then((a) => { t.setCompanyLook(a.look); return { text: done }; }).catch((e) => ({ bad: true, text: e.message }));
    setNote(r); setBusy(false);
  };
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto"><h1 className="text-2xl font-bold text-foreground">Appearance</h1><p className="mt-1 text-sm text-muted-foreground">How Jeton looks for you on this device. Changes show at once.</p></div>
        <Pill value={t.own ? 'own' : 'company'} tone="plain" label={t.own ? 'Your own look' : 'Following the company look'} />
        {t.own && <Button variant="outline" onClick={t.resetAll}>Use the company look</Button>}
      </div>

      <Panel title="Light or dark">
        <div className="grid grid-cols-3 gap-3">{[['system', Monitor, 'Like the device'], ['light', Sun, 'Light'], ['dark', Moon, 'Dark']].map(([mode, Icon, label]) => (
          <button key={mode} type="button" aria-pressed={t.colorMode === mode} onClick={() => t.setColorMode(mode)} className={`flex flex-col items-center gap-2 rounded-xl border border-border p-3 text-sm font-medium text-foreground hover:bg-muted ${t.colorMode === mode ? chosen : ''}`}><Icon size={20} />{label}</button>))}</div>
      </Panel>

      <Panel title="Style" note="Corners, shadows, the page behind the cards and the side menu.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{STYLES.map((s) => (
          <button key={s.id} type="button" aria-pressed={t.style === s.id} onClick={() => t.setStyle(s.id)} className={`overflow-hidden rounded-xl border border-border text-left hover:bg-muted ${t.style === s.id ? chosen : ''}`}>
            <Sample look={{ ...look, style: s.id }} dark={t.isDark} />
            <span className="block border-t border-border p-3"><span className="flex items-center justify-between text-sm font-semibold text-foreground">{s.name}{t.style === s.id && <Check size={16} />}</span><span className="text-xs text-muted-foreground">{s.note}</span></span>
          </button>))}</div>
      </Panel>

      <Panel title="Colour" note="Buttons, links and the menu. Text stays readable with every colour: a pale one is made a little deeper where white text sits on it.">
        <div className="space-y-4">{GROUPS.map((g) => (
          <div key={g}><h3 className="mb-2 text-xs font-semibold text-muted-foreground">{g}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{COLOURS.filter((c) => c.group === g).map((c) => {
              const on = !t.customAccent && t.accent === c.id;
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => t.setAccent(c.id)} className={`flex items-center gap-2.5 rounded-lg border border-border p-2 text-left text-sm text-foreground hover:bg-muted ${on ? chosen : ''}`}>
                  <span aria-hidden className="h-7 w-7 shrink-0 rounded-full" style={{ background: `linear-gradient(135deg, ${c.primary} 50%, ${c.accent} 50%)` }} />{c.name}</button>);
            })}</div></div>))}
          <label className="flex flex-wrap items-center gap-3 text-sm text-foreground">Your own colour
            <input type="color" value={t.customAccent?.primary ?? '#23705f'} onChange={(e) => t.setCustomAccent({ primary: e.target.value, accent: e.target.value })} className="h-9 w-16 cursor-pointer rounded-lg border border-border bg-transparent" />
            {t.customAccent && <Button type="button" size="sm" variant="ghost" onClick={() => t.setCustomAccent(null)}>Remove</Button>}</label>
        </div>
      </Panel>

      <Panel title="Background">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{Object.entries(GRADIENT_PRESETS).map(([key, g]) => {
          const bg = t.isDark ? g.dark : g.light;
          return (
            <button key={key} type="button" aria-pressed={t.gradient === key} onClick={() => t.setGradient(key)} className={`overflow-hidden rounded-xl border border-border text-left ${t.gradient === key ? chosen : ''}`}>
              <span aria-hidden className="block h-12 bg-background" style={bg !== 'none' ? { background: bg } : undefined} /><span className="block border-t border-border p-2 text-xs text-foreground">{g.name}</span></button>);
        })}</div>
        <label className="mt-4 flex items-center gap-3 text-sm text-foreground"><input type="checkbox" className="h-4 w-4" checked={t.glassMode} onChange={(e) => t.setGlassMode(e.target.checked)} />Frosted glass on some cards</label>
      </Panel>

      {hasPermission('settings.manage') && (
        <Panel title="For everyone" note="People who never chose their own look get this one. Nobody's own choice is changed.">
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy} onClick={() => forAll(cleanLook(t), 'Saved. Others see it the next time they open Jeton.')}>Make my look the company look</Button>
            <Button disabled={busy} variant="outline" onClick={() => forAll(null, 'Jeton is back to its normal look for everyone without their own.')}>Back to the normal look</Button>
            {note && <p role={note.bad ? 'alert' : 'status'} className={`text-sm ${note.bad ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>{note.text}</p>}
          </div>
        </Panel>)}
    </div>
  );
}
