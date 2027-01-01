/**
 * The Jeton icon: the official artwork (public/Jeton.png) trimmed to its edges,
 * so it fills the size it is given. Every icon file comes from that picture;
 * see scripts/make-icons.py.
 */
import Image from 'next/image';

export function JetonIcon({ size = 32 }) {
  const px = typeof size === 'number' ? size : 32;
  return <Image src="/icons/jeton-mark.png" alt="" width={px} height={px} priority className="shrink-0" />;
}

export function JetonLogo({ size = 'sm' }) {
  const pxMap = { sm: 32, md: 40, lg: 48 };
  return <JetonIcon size={pxMap[size] ?? 32} />;
}

export function JetonLogoBrand({ showText = true, size = 'sm' }) {
  const pxMap = { sm: 32, md: 40, lg: 48 };
  return (
    <div className="flex items-center gap-2">
      <JetonIcon size={pxMap[size] ?? 32} />
      {showText && <span className="text-sm font-bold text-foreground">Jeton</span>}
    </div>
  );
}
