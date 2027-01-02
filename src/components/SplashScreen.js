import { JetonIcon } from '@/components/Logo';

/**
 * Part of every page, and hidden unless <html> says data-splash (see globals.css). The script in the head sets that before anything is
 * painted, so the page never shows first. layout-client takes it away when Jeton knows who is signed in.
 */
export default function SplashScreen() {
  return (
    <div className="jeton-splash" aria-hidden="true">
      <div />
      <div className="flex flex-col items-center gap-4">
        <JetonIcon size={120} />
        <p className="text-3xl font-bold tracking-wide text-white">JETON</p>
      </div>
      <div className="flex flex-col items-center gap-1 pb-12">
        <span className="text-xs font-medium uppercase tracking-widest text-slate-400">from</span>
        <span className="text-sm font-semibold tracking-wider text-white">XHENVOLT</span>
      </div>
    </div>
  );
}
