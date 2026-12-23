/** The AI mark: the app icon's gradient in a four-point star. Used only for the user's AI. */
import { useId } from 'react';

export function Sparkle({ size = 14 }: { size?: number }) {
  const id = useId();
  return (
    <svg className="ai-sparkle" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d98a3e" />
          <stop offset="0.5" stopColor="#d0683a" />
          <stop offset="1" stopColor="#5f7cc4" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M11 2c.8 5.9 3.6 8.8 9.5 9.6-5.9.8-8.7 3.7-9.5 9.6-.8-5.9-3.6-8.8-9.5-9.6C7.4 10.8 10.2 7.9 11 2ZM19.5 1.5c.3 2 1.2 2.9 3.2 3.2-2 .3-2.9 1.2-3.2 3.2-.3-2-1.2-2.9-3.2-3.2 2-.3 2.9-1.2 3.2-3.2Z"
      />
    </svg>
  );
}
