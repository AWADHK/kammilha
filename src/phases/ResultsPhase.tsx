import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { PhaseProps } from '../screens/Room';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { countLabel, rankPlayers, secondsLeft } from '../lib/game';
import { play } from '../lib/sound';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/ui';
import { PromptText, noteColor } from '../components/PromptText';
import { ReactionBar } from '../components/Reactions';
import { Spinner } from '../App';

export function ResultsPhase({ data, roomId, me, isOwner, run }: PhaseProps) {
  const { d, t } = useI18n();
  const res = data.results;
  const { room, players } = data.state!;

  useEffect(() => {
    if (res && res.answers.length > 1) play('reveal');
  }, [res]);

  if (!res) return <div className="grid place-items-center py-16"><Spinner /></div>;

  const answers = res.answers;
  const tops = answers.filter((a) => a.is_top);
  const votes = (n: number) => (n === 0 ? d.noVote : countLabel(n, d.votesOne, d.votesTwo, d.votesFew, d.votesMany));
  const last = room.round_no >= room.settings.rounds;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white/10 px-4 py-3">
        <PromptText prompt={res.prompt} className="text-base font-medium" />
      </div>

      {answers.length < 2 && (
        <p className="rounded-2xl bg-white/10 p-4 text-center font-bold text-white/80">
          {answers.length === 0 ? d.noAnswers : d.notEnough}
        </p>
      )}
      {answers.length >= 2 && res.total_votes === 0 && (
        <p className="text-center font-bold text-white/70">{d.noVotes}</p>
      )}
      {tops.length > 0 && (
        <h2 className="text-center font-display text-3xl text-brand">🏆 {tops.length > 1 ? d.tieFunniest : d.funniest}</h2>
      )}

      <div className="space-y-4">
        {answers.map((a, i) => (
          <motion.div
            key={a.id}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.25 + i * 0.35, type: 'spring', damping: 16 }}
            className={`note ${a.is_top ? 'note-yellow' : noteColor(i + 1)} relative rounded-md p-4 text-ink ${a.is_top ? 'outline-4 outline-brand' : ''}`}
          >
            {a.is_top && <span className="wiggle absolute -top-4 end-3 text-3xl">👑</span>}
            <div className="mb-3">
              <PromptText prompt={res.prompt} answer={a.body} className="text-[1.05rem]" />
            </div>
            <div className="flex items-center gap-2">
              <Avatar avatar={a.avatar} size={34} />
              <span className="min-w-0 flex-1 truncate font-bold" dir="auto">
                {a.name}{a.user_id === me && <span className="text-xs text-ink/50"> ({d.you})</span>}
              </span>
              <span className="text-sm font-bold text-ink/70">{votes(a.votes)}</span>
              {a.points > 0 && <span className="rounded-full bg-board px-2.5 py-1 text-sm font-black text-brand" dir="ltr">{t(d.plusPts, { n: a.points })}</span>}
            </div>
            {a.voters.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-ink/10 pt-2">
                <span className="text-xs font-semibold text-ink/50">{d.votedBy}:</span>
                {a.voters.map((v, k) => (
                  <span key={k} className="flex items-center gap-1 rounded-full bg-white/60 py-0.5 pe-2 ps-0.5 text-xs font-semibold">
                    <Avatar avatar={v.avatar} size={20} /> <span dir="auto">{v.name}</span>
                  </span>
                ))}
              </div>
            )}
            {res.my_vote === a.id && <span className="absolute -top-2 start-3 rounded-full bg-sea px-2 py-0.5 text-[11px] font-bold text-white">⭐ {d.yourVote}</span>}
          </motion.div>
        ))}
      </div>

      <ReactionBar roomId={roomId} onLocal={data.addLocalReaction} />

      <section className="rounded-3xl bg-paper p-4 text-ink shadow-soft">
        <h3 className="mb-2 font-display text-xl">{d.leaderboard}</h3>
        <ol className="space-y-1.5">
          {rankPlayers(players.filter((p) => p.in_round || p.score > 0)).map((p) => (
            <li key={p.user_id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${p.user_id === me ? 'bg-brand-soft' : ''}`}>
              <span className="w-6 text-center font-black text-ink/50">{p.rank}</span>
              <Avatar avatar={p.avatar} size={28} />
              <span className="min-w-0 flex-1 truncate font-bold" dir="auto">{p.name}</span>
              <span className="font-black tabular-nums">{p.score}</span>
            </li>
          ))}
        </ol>
      </section>

      <NextBar
        label={last ? d.lastRoundNext : d.nextIn}
        endsAt={room.phase_ends_at}
        offset={data.offset}
        isOwner={isOwner}
        onNext={() => void run(() => api.skip(roomId, 'results', room.round_no))}
      />
    </div>
  );
}

function NextBar({ label, endsAt, offset, isOwner, onNext }: {
  label: string; endsAt: string | null; offset: number; isOwner: boolean; onNext: () => void;
}) {
  const { d, t } = useI18n();
  const [, tick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(iv);
  }, []);
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-board-dark/95 px-4 pb-4 pt-3 shadow-lift">
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <span className="flex-1 text-sm font-bold text-white/70">⏳ {t(label, { s: secondsLeft(endsAt, offset) })}</span>
        {isOwner && <Button onClick={onNext}>{d.next} ⬅</Button>}
      </div>
    </div>
  );
}
