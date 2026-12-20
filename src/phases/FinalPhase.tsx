import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { PhaseProps } from '../screens/Room';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { rankPlayers } from '../lib/game';
import { play } from '../lib/sound';
import type { Highlight } from '../lib/types';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/ui';
import { Confetti } from '../components/Confetti';
import { PromptText, noteColor, noteTilt } from '../components/PromptText';
import { ReactionBar } from '../components/Reactions';

export function FinalPhase({ data, roomId, me, isOwner, run }: PhaseProps) {
  const { d } = useI18n();
  const { room, players } = data.state!;
  const [highlights, setHighlights] = useState<Highlight[] | null>(null);

  useEffect(() => {
    let alive = true;
    api.highlights(roomId).then((h) => { if (alive) setHighlights(h); }).catch(() => { if (alive) setHighlights([]); });
    return () => { alive = false; };
  }, [roomId, room.game_no]);

  const ranked = rankPlayers(players);
  const top = ranked.filter((p) => p.rank === 1 && p.score > 0);
  const iWon = top.some((p) => p.user_id === me);
  useEffect(() => { play(iWon ? 'win' : 'phase'); }, [iWon]);

  return (
    <div className="space-y-6">
      {top.length > 0 && <Confetti />}
      <h1 className="text-center font-display text-5xl text-brand" style={{ textShadow: '0 4px 0 #0a3134' }}>{d.gameOver}</h1>

      {top.length > 0 && (
        <div className="note note-yellow tape mx-6 rounded-md px-4 pb-5 pt-6 text-center text-ink">
          <div className="text-sm font-bold text-ink/60">{top.length > 1 ? d.winners : d.winner}</div>
          <div className="mt-3 flex flex-wrap justify-center gap-4">
            {top.map((p) => (
              <motion.div key={p.user_id} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 10 }} className="flex flex-col items-center">
                <span className="wiggle text-3xl">👑</span>
                <Avatar avatar={p.avatar} size={72} ring />
                <span className="mt-2 font-display text-2xl" dir="auto">{p.name}</span>
                <span className="text-sm font-bold">{p.score} {d.pts}</span>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      <section className="rounded-3xl bg-paper p-4 text-ink shadow-soft">
        <h3 className="mb-2 font-display text-xl">{d.leaderboard}</h3>
        <ol className="space-y-1.5">
          {ranked.map((p) => (
            <li key={p.user_id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${p.user_id === me ? 'bg-brand-soft' : ''}`}>
              <span className="w-7 text-center text-lg">{p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : p.rank}</span>
              <Avatar avatar={p.avatar} size={30} />
              <span className="min-w-0 flex-1 truncate font-bold" dir="auto">{p.name}</span>
              <span className="font-black tabular-nums">{p.score}</span>
            </li>
          ))}
        </ol>
      </section>

      <ReactionBar roomId={roomId} onLocal={data.addLocalReaction} />

      {highlights && highlights.some((h) => h.best.length > 0) && (
        <section>
          <h2 className="mb-4 text-center font-display text-2xl">😂 {d.highlights}</h2>
          <div className="space-y-4">
            {highlights.filter((h) => h.best.length > 0).map((h, i) => (
              <div key={h.round_no} className={`note ${noteColor(i)} ${noteTilt(i)} rounded-md p-4 text-ink`}>
                {h.best.map((b, k) => (
                  <div key={k} className={k ? 'mt-3 border-t border-ink/10 pt-3' : ''}>
                    <PromptText prompt={h.prompt} answer={b.body} className="text-base" />
                    <div className="mt-2 flex items-center gap-2 text-sm font-bold">
                      <Avatar avatar={b.avatar} size={24} /> <span dir="auto">{b.name}</span>
                      <span className="text-ink/50">· {b.votes} ⭐</span>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 bg-board-dark/95 px-4 pb-4 pt-3 shadow-lift">
        <div className="mx-auto flex max-w-xl gap-2">
          {isOwner ? (
            <>
              <Button size="lg" className="flex-1" onClick={() => void run(() => api.startGame(roomId))}>🔁 {d.playAgain}</Button>
              <Button size="lg" variant="secondary" onClick={() => void run(() => api.backToLobby(roomId))}>{d.backToLobby}</Button>
            </>
          ) : (
            <p className="flex-1 py-3 text-center font-bold text-white/70">⏳ {d.waitingRematch}</p>
          )}
        </div>
      </div>
    </div>
  );
}
