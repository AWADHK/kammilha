import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useRoom, type RoomData } from '../hooks/useRoom';
import { useI18n } from '../lib/i18n';
import { api, GameError } from '../lib/api';
import { play } from '../lib/sound';
import { TimerBar, TimerPill } from '../components/Timer';
import { Avatar } from '../components/Avatar';
import { Chat } from '../components/Chat';
import { TopControls } from '../components/TopControls';
import { Button, ConfirmModal, Modal, useToast } from '../components/ui';
import { Spinner } from '../App';
import { Lobby } from '../phases/Lobby';
import { WritingPhase } from '../phases/WritingPhase';
import { VotingPhase } from '../phases/VotingPhase';
import { ResultsPhase } from '../phases/ResultsPhase';
import { FinalPhase } from '../phases/FinalPhase';
import { FloatingReactions } from '../components/Reactions';
import type { Phase, Player } from '../lib/types';

export interface PhaseProps {
  data: RoomData;
  roomId: string;
  me: string;
  isOwner: boolean;
  run: (fn: () => Promise<unknown>) => Promise<boolean>; // runs an action and shows errors as toasts
  isOnline: (p: Player) => boolean;
}

const TIMED: Phase[] = ['writing', 'voting', 'results'];

export function Room({ roomId, me, onExit }: { roomId: string; me: string; onExit: () => void }) {
  const { d, t } = useI18n();
  const toast = useToast();
  const data = useRoom(roomId, me);
  const { state, fatal, online, offset } = data;
  const [playersOpen, setPlayersOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(0);
  const [confirm, setConfirmRaw] = useState<null | { text: string; action: () => void; danger?: boolean }>(null);

  const phase = state?.room.phase;
  const lastPhase = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (phase && lastPhase.current && phase !== lastPhase.current && phase !== 'results') play('phase');
    lastPhase.current = phase;
  }, [phase]);

  useEffect(() => {
    if (chatOpen) setSeenChat(data.chat.length);
  }, [chatOpen, data.chat.length]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      data.refresh();
      return true;
    } catch (e) {
      toast(d.errors[e instanceof GameError ? e.code : 'UNKNOWN'], 'error');
      data.refresh();
      return false;
    }
  }

  if (fatal) {
    return (
      <div className="mx-auto grid min-h-app max-w-md place-items-center p-6 text-center">
        <div>
          <div className="mb-3 text-6xl">🚪</div>
          <h2 className="mb-5 font-display text-3xl">{fatal === 'KICKED' ? d.removedTitle : d.roomGone}</h2>
          <Button onClick={onExit}>{d.goHome}</Button>
        </div>
      </div>
    );
  }
  if (!state) return <div className="grid min-h-app place-items-center"><Spinner label={d.connecting} /></div>;

  const { room, players } = state;
  const isOwner = room.owner_id === me;
  const isOnline = (p: Player) => (p.user_id === me ? true : online ? online.has(p.user_id) : p.connected);
  const props: PhaseProps = { data, roomId, me, isOwner, run, isOnline };
  const unread = Math.max(0, data.chat.length - seenChat);
  const inGame = room.phase !== 'lobby' && room.phase !== 'final';

  const setConfirm = (c: null | { text: string; action: () => void; danger?: boolean }) => {
    if (c) setPlayersOpen(false);
    setConfirmRaw(c);
  };
  const leave = () => setConfirm({
    text: d.leaveConfirm, danger: true,
    action: () => { void run(() => api.leaveRoom(roomId)).then(() => onExit()); },
  });

  // who is done in this phase (wrote / voted), never what
  const doneFlag = room.phase === 'writing' ? 'submitted' : room.phase === 'voting' ? 'voted' : null;

  return (
    <div className="mx-auto flex min-h-app max-w-xl flex-col">
      <header className="sticky top-0 z-30 bg-board-dark/95 shadow-soft">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <button onClick={leave} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20" aria-label={d.leave}>
            ✕
          </button>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-display text-xl text-brand">{d.phaseNames[room.phase]}</div>
            <div className="truncate text-xs text-white/55">
              {inGame ? t(d.round, { n: room.round_no, total: room.settings.rounds }) : (
                <button onClick={() => { void navigator.clipboard?.writeText(room.code); toast(d.copied); }} className="font-mono font-bold tracking-widest" dir="ltr">#{room.code}</button>
              )}
            </div>
          </div>
          {TIMED.includes(room.phase) && <TimerPill endsAt={room.phase_ends_at} offset={offset} />}
          <button onClick={() => setChatOpen(true)} className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label={d.chat}>
            💬
            {unread > 0 && <span className="absolute -top-1 end-0 grid h-5 min-w-5 place-items-center rounded-full bg-pop px-1 text-[10px] font-black text-white">{unread}</span>}
          </button>
          <button onClick={() => setPlayersOpen(true)} className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label={d.players}>
            👥<span className="absolute -top-1 end-0 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[10px] font-black text-ink">{players.length}</span>
          </button>
        </div>
        {TIMED.includes(room.phase) && (
          <TimerBar
            key={`${room.phase}-${room.round_no}`}
            startedAt={room.phase_started_at}
            endsAt={room.phase_ends_at}
            offset={offset}
            tick={room.phase !== 'results'}
          />
        )}
      </header>

      <main className="flex-1 px-4 pb-32 pt-4">
        {doneFlag && (
          <div className="no-scrollbar -mx-4 mb-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
            {players.filter((p) => p.in_round).map((p) => (
              <div key={p.user_id} className="flex w-14 shrink-0 flex-col items-center gap-1">
                <div className="relative">
                  <Avatar avatar={p.avatar} size={42} dim={!isOnline(p)} />
                  <span className={`absolute -bottom-1 end-0 grid h-5 w-5 place-items-center rounded-full text-[11px] font-black ring-2 ring-board ${p[doneFlag] ? 'bg-mint text-white' : 'bg-white/25 text-white/80'}`}>
                    {p[doneFlag] ? '✓' : '…'}
                  </span>
                </div>
                <span className="w-full truncate text-center text-[11px] font-medium text-white/65" dir="auto">{p.name}</span>
              </div>
            ))}
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={`${room.game_no}-${room.phase}-${room.round_no}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.22 }}
          >
            {room.phase === 'lobby' && <Lobby {...props} />}
            {room.phase === 'writing' && <WritingPhase {...props} />}
            {room.phase === 'voting' && <VotingPhase {...props} />}
            {room.phase === 'results' && <ResultsPhase {...props} />}
            {room.phase === 'final' && <FinalPhase {...props} />}
          </motion.div>
        </AnimatePresence>

        <div className="mt-8 flex justify-center"><TopControls /></div>
      </main>

      <FloatingReactions items={data.floating} />

      <Modal open={chatOpen} onClose={() => setChatOpen(false)} title={d.chat}>
        <Chat roomId={roomId} me={me} messages={data.chat} className="h-[60vh]" />
      </Modal>

      <Modal open={playersOpen} onClose={() => setPlayersOpen(false)} title={`${d.players} · ${players.length}/${room.settings.max_players}`}>
        <div className="space-y-2">
          {players.map((p) => (
            <div key={p.user_id} className="flex items-center gap-3 rounded-2xl bg-cream p-2.5">
              <div className="relative">
                <Avatar avatar={p.avatar} size={42} dim={!isOnline(p)} />
                <span className={`absolute bottom-0 end-0 h-3 w-3 rounded-full ring-2 ring-cream ${isOnline(p) ? 'bg-mint' : 'bg-ink/25'}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate font-bold">
                  <span className="truncate" dir="auto">{p.name}</span>
                  {p.user_id === me && <span className="text-xs font-semibold text-ink/40">({d.you})</span>}
                  {p.user_id === room.owner_id && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-black text-ink">👑 {d.host}</span>}
                </div>
                <div className="text-xs text-ink/50">
                  {p.score} {d.pts}{!isOnline(p) && ` · ${d.offline}`}
                </div>
              </div>
              {isOwner && p.user_id !== me && (
                <div className="flex gap-1.5">
                  <button
                    className="grid h-9 w-9 place-items-center rounded-xl bg-paper text-sm shadow-soft" aria-label={d.makeHost}
                    onClick={() => setConfirm({ text: t(d.makeHostConfirm, { name: p.name }), action: () => void run(() => api.makeHost(roomId, p.user_id)) })}
                  >
                    👑
                  </button>
                  <button
                    className="h-9 rounded-xl bg-paper px-3 text-xs font-bold text-rose-600 shadow-soft"
                    onClick={() => setConfirm({ text: t(d.kickConfirm, { name: p.name }), danger: true, action: () => void run(() => api.kick(roomId, p.user_id)) })}
                  >
                    {d.kick}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        {isOwner && inGame && (
          <Button
            variant="danger" className="mt-5 w-full"
            onClick={() => setConfirm({ text: d.endGameConfirm, danger: true, action: () => void run(() => api.endGame(roomId)) })}
          >
            {d.endGame}
          </Button>
        )}
      </Modal>

      <ConfirmModal
        open={!!confirm}
        text={confirm?.text ?? ''}
        danger={confirm?.danger}
        confirmLabel={d.confirm}
        cancelLabel={d.cancel}
        onConfirm={() => confirm?.action()}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
