import { useState } from 'react';
import { motion } from 'framer-motion';
import type { PhaseProps } from '../screens/Room';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { play } from '../lib/sound';
import { Button } from '../components/ui';
import { PromptText, noteColor, noteTilt } from '../components/PromptText';
import { Spinner } from '../App';

export function VotingPhase({ data, roomId, run }: PhaseProps) {
  const { d } = useI18n();
  const round = data.round;
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (!round || !round.answers) return <div className="grid place-items-center py-16"><Spinner /></div>;
  const answers = round.answers;
  const myVote = round.my_vote;
  const canVote = round.participating && myVote == null;
  const { players } = data.state!;
  const waiting = players.filter((p) => p.in_round && !p.voted).length;

  async function vote() {
    if (pick == null || busy) return;
    setBusy(true);
    const ok = await run(() => api.vote(roomId, pick));
    setBusy(false);
    if (ok) {
      play('submit');
      await data.reloadRound();
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white/10 px-4 py-3 text-white">
        <PromptText prompt={round.prompt} className="text-base font-medium" />
      </div>
      <p className="text-center text-sm font-bold text-white/70">
        {myVote != null ? `✅ ${d.voteSent}${waiting > 0 ? ` · ${d.waitingVoters}` : ''}` : round.participating ? `🗳️ ${d.voteHint}` : `👀 ${d.spectating}`}
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {answers.map((a, i) => {
          const chosen = myVote === a.id || (myVote == null && pick === a.id);
          const off = a.mine || (myVote != null && myVote !== a.id);
          return (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
            >
              <button
                type="button"
                disabled={!canVote || a.mine}
                onClick={() => { play('click'); setPick(a.id); }}
                className={`note ${noteColor(i)} ${noteTilt(i)} relative w-full rounded-md px-4 py-5 text-start text-ink transition-opacity ${off ? 'opacity-50' : ''} ${chosen ? 'outline-4 outline-offset-2 outline-brand' : ''}`}
              >
                {a.mine && <span className="absolute -top-2 start-3 rounded-full bg-board px-2 py-0.5 text-[11px] font-bold text-white">{d.yourAnswer}</span>}
                {chosen && <span className="absolute -top-3 end-3 text-2xl">⭐</span>}
                <span className="block text-lg font-bold leading-snug" dir="auto">{a.body}</span>
              </button>
            </motion.div>
          );
        })}
      </div>

      {canVote && (
        <div className="fixed inset-x-0 bottom-0 z-20 bg-board-dark/95 px-4 pb-4 pt-3 shadow-lift">
          <div className="mx-auto max-w-xl">
            <Button size="lg" className="w-full" disabled={pick == null} loading={busy} onClick={vote}>⭐ {d.confirmVote}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
