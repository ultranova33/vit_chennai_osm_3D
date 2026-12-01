/**
 * VIT Chennai mark — a simplified gopuram rising over water inside a seal ring,
 * redrawn as a clean, legible app icon. Wordmark is set in a serif to echo the crest.
 */
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false" className="logo-mark">
      <defs>
        <linearGradient id="lm-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2d4bd0" />
          <stop offset="1" stopColor="#141f5c" />
        </linearGradient>
        <linearGradient id="lm-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe3a1" />
          <stop offset="1" stopColor="#e0a338" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#lm-bg)" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" fill="none" stroke="#ffffff" strokeOpacity="0.14" />
      <circle cx="20" cy="20" r="15.6" fill="none" stroke="url(#lm-gold)" strokeOpacity="0.55" strokeWidth="0.9" />
      <g fill="url(#lm-gold)">
        <circle cx="18.5" cy="10.2" r="0.75" />
        <circle cx="20" cy="9.6" r="0.85" />
        <circle cx="21.5" cy="10.2" r="0.75" />
        <path d="M17.6 11.4h4.8l.7 2.4h-6.2z" />
        <path d="M16.4 14.6h7.2l1 3.6h-9.2z" />
        <path d="M14.6 19h10.8l1.1 3.9h-13z" />
        <path d="M12.6 23.7h14.8l1.2 4.5H11.4z" />
      </g>
      <path d="M18.7 28.2v-1.9a1.3 1.3 0 0 1 2.6 0v1.9z" fill="#141f5c" />
      <g fill="none" stroke="#9db8ff" strokeWidth="1.1" strokeLinecap="round">
        <path d="M10.5 30.9c1.6-.9 3.2-.9 4.8 0s3.2.9 4.8 0 3.2-.9 4.8 0 3.2.9 4.6 0" />
        <path d="M14 33.4c1.2-.6 2.4-.6 3.6 0s2.4.6 3.6 0 2.4-.6 3.6 0" strokeOpacity="0.6" />
      </g>
    </svg>
  );
}

export default function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">
        <span className="logo-vit">VIT</span>
        <span className="logo-rule" aria-hidden />
        <span className="logo-city">CHENNAI</span>
      </span>
    </span>
  );
}
