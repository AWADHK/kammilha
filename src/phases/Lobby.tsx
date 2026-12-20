import { useRef, useState } from 'react';
import type { PhaseProps } from '../screens/Room';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { inviteLink, MIN_PLAYERS } from '../lib/game';
import { CATEGORIES, ROUND_OPTIONS, VOTE_TIMES, WRITE_TIMES, type Category, type Settings } from '../lib/types';
import { Avatar } from '../components/Avatar';
import { Button, Chip, useToast } from '../components/ui';
import { noteColor, noteTilt } from '../components/PromptText';

export function Lobby({ data, roomId, me, isOwner, run, isOnline }: PhaseProps) {
  const { d, t } = useI18n();
  const toast = useToast();
  const { room, players } = data.state!;
  const [local, setLocal] = useState<Settings | null>(null);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const edits = useRef(0);
  const s = local ?? room.settings;
  const enough = players.length >= MIN_PLAYERS;

  // every change is saved right away; start waits for the last save
  function change(patch: Partial<Settings>) {
    const next = { ...s, ...patch };
    setLocal(next);
    const mine = ++edits.current;
    pending.current = pending.current
      .then(() => run(() => api.updateSettings(roomId, next)))
      .then(() => { if (mine === edits.current) setLocal(null); });
  }
  function toggleCat(c: Category) {
    const all = s.categories.length === CATEGORIES.length;
    let next: Category[];
    if (all) next = [c];
    else if (s.categories.includes(c)) next = s.categories.filter((x) => x !== c);
    else next = [...s.categories, c];
    change({ categories: next.length ? next : [...CATEGORIES] });
  }
  async function start() {
    await pending.current;
    await run(() => api.startGame(roomId));
  }

  const link = inviteLink(room.code);
  async function share() {
    const text = t(d.shareText, { code: room.code });
    if (navigator.share) {
      try { await navigator.share({ title: d.appName, text, url: link }); return; } catch { /* cancelled */ }
    }
    await navigator.clipboard?.writeText(`${text}\n${link}`);
    toast(d.copied);
  }

  return (
    <div className="space-y-6">
      {/* room code */}
      <div className="note note-yellow tape tilt-r mx-3 rounded-md px-5 pb-5 pt-6 text-center text-ink">
        <div className="text-sm font-bold text-ink/60">{d.shareCode}</div>
        <button
          onClick={() => { void navigator.clipboard?.writeText(room.code); toast(d.copied); }}
          className="mt-1 font-mono text-[2.6rem] font-black tracking-[0.25em]" dir="ltr" aria-label={d.copyCode}
        >
          {room.code}
        </button>
        <div className="mt-3 flex justify-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(link); toast(d.copied); }}>🔗 {d.copyLink}</Button>
          <Button size="sm" variant="dark" onClick={share}>📤 {d.share}</Button>
        </div>
      </div>

      {/* players */}
      <section>
        <h2 className="mb-3 flex items-center justify-between font-display text-2xl">
          <span>{d.players}</span>
          <span className="font-sans text-sm font-bold text-white/60" dir="ltr">{players.length}/{s.max_players}</span>
        </h2>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {players.map((p, i) => (
            <div key={p.user_id} className="pop-in"><div className={`note ${noteColor(i)} ${noteTilt(i)} flex flex-col items-center rounded-md px-2 pb-2.5 pt-3 text-ink`}>
              <div className="relative">
                <Avatar avatar={p.avatar} size={48} dim={!isOnline(p)} />
                {p.user_id === room.owner_id && <span className="absolute -top-2 end-0 text-lg">👑</span>}
              </div>
              <span className="mt-1.5 w-full truncate text-center text-sm font-bold" dir="auto">{p.name}</span>
              {p.user_id === me && <span className="text-[10px] font-bold text-ink/50">{d.you}</span>}
            </div></div>
          ))}
          {Array.from({ length: Math.max(0, MIN_PLAYERS - players.length) }, (_, i) => (
            <div key={`empty${i}`} className="grid h-[104px] place-items-center rounded-md border-2 border-dashed border-white/25 text-2xl text-white/30">?</div>
          ))}
        </div>
      </section>

      {/* settings */}
      <section className="rounded-3xl bg-paper p-4 text-ink shadow-soft">
        <h2 className="mb-1 font-display text-2xl">⚙️ {d.settings}</h2>
        {!isOwner && <p className="mb-2 text-xs text-ink/50">{d.onlyHostSettings}</p>}
        <Row label={d.rounds}>
          {ROUND_OPTIONS.map((n) => <Chip key={n} active={s.rounds === n} disabled={!isOwner} onClick={() => change({ rounds: n })}>{n}</Chip>)}
        </Row>
        <Row label={d.writeTime}>
          {WRITE_TIMES.map((n) => <Chip key={n} active={s.write_time === n} disabled={!isOwner} onClick={() => change({ write_time: n })}>{n}{d.sec}</Chip>)}
        </Row>
        <Row label={d.voteTime}>
          {VOTE_TIMES.map((n) => <Chip key={n} active={s.vote_time === n} disabled={!isOwner} onClick={() => change({ vote_time: n })}>{n}{d.sec}</Chip>)}
        </Row>
        <Row label={d.maxPlayers}>
          {[4, 6, 8, 12].map((n) => (
            <Chip key={n} active={s.max_players === n} disabled={!isOwner || n < players.length} onClick={() => change({ max_players: n })}>{n}</Chip>
          ))}
        </Row>
        <div className="mt-4">
          <div className="mb-2 text-sm font-bold text-ink/70">{d.categories}</div>
          <div className="flex flex-wrap gap-2">
            <Chip active={s.categories.length === CATEGORIES.length} disabled={!isOwner} onClick={() => change({ categories: [...CATEGORIES] })}>✨ {d.allCategories}</Chip>
            {CATEGORIES.map((c) => (
              <Chip key={c} active={s.categories.length !== CATEGORIES.length && s.categories.includes(c)} disabled={!isOwner} onClick={() => toggleCat(c)}>
                {d.catIcons[c]} {d.catNames[c]}
              </Chip>
            ))}
          </div>
        </div>
      </section>

      {/* start bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-board-dark/95 px-4 pb-4 pt-3 shadow-lift">
        <div className="mx-auto max-w-xl">
          {isOwner ? (
            <Button size="lg" className="w-full" disabled={!enough} onClick={start}>
              {enough ? `🚀 ${d.startGame}` : t(d.needPlayers, { n: MIN_PLAYERS })}
            </Button>
          ) : (
            <p className="py-3 text-center font-bold text-white/70">⏳ {enough ? d.waitingHost : t(d.needPlayers, { n: MIN_PLAYERS })}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-bold text-ink/70">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
