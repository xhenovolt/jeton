'use client';

/** The login page around its form: background, words, today's greeting. Also used for the preview in Settings. */
import { useEffect, useState } from 'react';
import { JetonIcon } from '@/components/Logo';
import AnimatedAuthBackground from './AnimatedAuthBackground';
import { greetingFor, kampalaToday } from '@/lib/look/greetings';
import { backdrop } from '@/lib/look/login';

const COLOURS = { party: ['#f59e0b', '#2563eb', '#db2777', '#16a34a', '#7c3aed'], snow: ['#93c5fd', '#dc2626', '#16a34a', '#bfdbfe'], flag: ['#111827', '#facc15', '#dc2626'], lights: ['#f59e0b', '#facc15', '#0f766e'] };
/** Small pieces drifting down behind the form. Hidden when the device asks for less motion. */
const Decor = ({ kind }) => kind && (
  <div aria-hidden className="login-decor" data-decor={kind}>
    {Array.from({ length: 18 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + 5) % 100}%`, background: COLOURS[kind][i % COLOURS[kind].length], animationDelay: `${-((i * 53) % 14)}s`, animationDuration: `${11 + (i % 5) * 2}s` }} />)}
  </div>
);

export default function LoginFrame({ design: d, greeting, date, preview = false, children }) {
  // The page may have been made before midnight, so the browser looks at the date again.
  const [hello, setHello] = useState(greeting ?? null);
  useEffect(() => { setHello(greetingFor(date || kampalaToday(), d.greetings)); }, [date, d.greetings]);
  const split = d.layout === 'split'; const colours = d.background === 'colours'; const height = preview ? 'min-h-[34rem]' : 'min-h-screen';
  const Title = preview ? 'p' : 'h1'; const white = colours || split;
  const words = (
    <div className={split ? '' : 'mb-8 text-center'}>
      <div className={`mb-4 inline-flex ${white ? 'rounded-2xl bg-white p-2.5 shadow-lg' : ''}`}><JetonIcon size={white ? 48 : 64} /></div>
      <Title className={`text-balance font-bold ${split ? 'text-3xl lg:text-4xl' : 'mb-2 text-3xl'} ${white ? 'text-white' : 'text-foreground'}`}>{hello?.title ?? d.headline}</Title>
      <p className={`text-pretty ${split ? 'mt-3 lg:text-lg' : ''} ${white ? 'text-white/90' : 'text-muted-foreground'}`}>{hello?.text ?? d.subtext}</p>
    </div>
  );
  const card = <div className={`rounded-2xl border border-border p-8 shadow-2xl shadow-gray-200/50 dark:border-white/[0.12] dark:shadow-black/20 ${colours || split ? 'bg-card' : 'bg-white/90 backdrop-blur-xl dark:bg-white/[0.07]'}`}>{children}</div>;
  const foot = d.footer && <p className={`mt-8 text-center text-sm ${colours && !split ? 'text-white/90' : 'text-muted-foreground'}`}>{d.footer}</p>;
  if (split) {
    return (
      <div className={`flex flex-col bg-background ${height} ${preview ? 'md:flex-row' : 'lg:flex-row'}`}>
        <div className={`relative flex flex-col justify-center overflow-hidden px-6 py-8 ${preview ? 'md:w-1/2' : 'lg:w-1/2 lg:p-14'}`} style={{ background: backdrop(d) }}><Decor kind={hello?.decor} /><div className="relative mx-auto w-full max-w-md">{words}</div></div>
        <div className="relative flex flex-1 items-center justify-center px-4 py-8"><div className="w-full max-w-md">{card}{foot}</div></div>
      </div>
    );
  }
  return (
    <div className={`relative flex items-center justify-center overflow-hidden px-4 py-12 ${height} ${d.background === 'plain' ? 'bg-background' : ''}`} style={colours ? { background: backdrop(d) } : preview && d.background === 'classic' ? { transform: 'translateZ(0)' } : undefined}>
      {d.background === 'classic' && <AnimatedAuthBackground />}
      <Decor kind={hello?.decor} />
      <div className="relative z-10 w-full max-w-md">{words}{card}{foot}</div>
    </div>
  );
}
