import { useMemo } from 'react';

export function Confetti({ count = 70 }: { count?: number }) {
  const pieces = useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 1.2,
      dur: 2.4 + Math.random() * 2.2,
      color: ['#ffe684', '#ffc2d1', '#b5e3ff', '#bff2cb', '#ffc93c', '#ff6b6b'][i % 6],
      rot: Math.random() * 360,
      w: 6 + Math.random() * 6,
    })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti absolute -top-4 rounded-sm"
          style={{ left: `${p.left}%`, width: p.w, height: p.w * 1.6, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }}
        />
      ))}
    </div>
  );
}
