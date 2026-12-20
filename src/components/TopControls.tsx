import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { useMuted } from '../lib/sound';

const btn = 'grid h-10 w-10 place-items-center rounded-full bg-white/10 text-base text-white transition hover:bg-white/20';
const canFullscreen = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

export function TopControls() {
  const { d } = useI18n();
  const [muted, setMuted] = useMuted();
  const [full, setFull] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  return (
    <div className="flex items-center gap-2">
      {canFullscreen && (
        <button
          className={btn}
          aria-label="fullscreen"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
          }}
        >
          {full ? '🗗' : '⛶'}
        </button>
      )}
      <button className={btn} onClick={() => setMuted(!muted)} aria-label={d.sound}>{muted ? '🔇' : '🔊'}</button>
    </div>
  );
}
