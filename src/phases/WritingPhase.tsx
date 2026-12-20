import { useEffect, useRef, useState } from 'react';
import type { PhaseProps } from '../screens/Room';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cleanAnswer } from '../lib/game';
import { play } from '../lib/sound';
import { MAX_ANSWER } from '../lib/types';
import { Button } from '../components/ui';
import { PromptText } from '../components/PromptText';

export function WritingPhase({ data, roomId, run }: PhaseProps) {
  const { d } = useI18n();
  const round = data.round;
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(true);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sent = round?.my_answer ?? null;

  // after a refresh, show what was already sent
  useEffect(() => {
    if (sent) { setText((t) => t || sent); setEditing(false); }
  }, [sent]);

  if (!round) return null;
  const { players } = data.state!;
  const waiting = players.filter((p) => p.in_round && !p.submitted).length;
  const clean = cleanAnswer(text);

  async function submit() {
    if (!clean || busy) return;
    setBusy(true);
    const ok = await run(() => api.submit(roomId, clean));
    setBusy(false);
    if (ok) {
      play('submit');
      setEditing(false);
      await data.reloadRound();
    }
  }

  return (
    <div className="space-y-5">
      <div className="note note-yellow tape tilt-l mx-1 rounded-md px-5 pb-6 pt-7 text-ink">
        <PromptText
          prompt={round.prompt}
          answer={editing ? (clean || null) : (sent ?? clean)}
          typing={editing && !!clean}
          className="text-[1.35rem] font-medium"
        />
      </div>

      {!round.participating ? (
        <p className="rounded-2xl bg-white/10 p-4 text-center font-bold text-white/80">👀 {d.spectating}</p>
      ) : editing ? (
        <form className="rounded-3xl bg-paper p-3 text-ink shadow-soft" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value.replace(/\n/g, ' ').slice(0, MAX_ANSWER))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }}
            placeholder={d.answerPlaceholder}
            rows={2}
            dir="auto"
            autoFocus
            className="w-full resize-none rounded-2xl border-2 border-line bg-cream px-4 py-3 text-lg font-semibold outline-none focus:border-sea focus:bg-white"
          />
          <div className="mt-2 flex items-center gap-3">
            <span className={`text-xs font-bold tabular-nums ${text.length >= MAX_ANSWER ? 'text-rose-500' : 'text-ink/40'}`} dir="ltr">{text.length}/{MAX_ANSWER}</span>
            <span className="flex-1 text-xs text-ink/50">{d.writeHint}</span>
            <Button type="submit" disabled={!clean} loading={busy}>✍️ {d.sendAnswer}</Button>
          </div>
        </form>
      ) : (
        <div className="pop-in rounded-3xl bg-paper p-4 text-center text-ink shadow-soft">
          <div className="text-lg font-black">{d.answerSent}</div>
          <p className="mt-1 text-sm text-ink/55">{d.answerSentHint}</p>
          <div className="mt-3 flex items-center justify-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => { setEditing(true); setTimeout(() => inputRef.current?.focus(), 50); }}>✏️ {d.editAnswer}</Button>
          </div>
          {waiting > 0 && <p className="mt-3 text-sm font-bold text-sea">{d.waitingWriters}</p>}
        </div>
      )}
    </div>
  );
}
