import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Avatar } from '../components/Avatar';
import { Button, Modal, useToast } from '../components/ui';
import { TopControls } from '../components/TopControls';
import { PromptText, noteColor, noteTilt } from '../components/PromptText';
import { useI18n } from '../lib/i18n';
import { AVATAR_EMOJIS, AVATAR_GRADIENTS, makeAvatar, parseAvatar, randomAvatar } from '../lib/avatars';
import { isValidCode, normalizeCode } from '../lib/game';
import { api, GameError } from '../lib/api';
import { store } from '../lib/storage';
import { play } from '../lib/sound';

export interface Profile { name: string; avatar: string }

// little demo on the home screen: the blank fills itself with funny endings
const DEMO_PROMPT = 'أول شي تسويه لما يطيح جوالك على وجهه: ____';
const DEMO_ANSWERS = ['تنتظر دقيقة قبل ما تقلبه', 'تقول لأمك إنه كان مكسور من قبل', 'تشيله ببطء كأنه قنبلة'];

function useTypewriter(lines: string[]) {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  useEffect(() => {
    const full = lines[i];
    const done = n >= full.length;
    const tm = setTimeout(() => {
      if (!done) setN(n + 1);
      else { setI((i + 1) % lines.length); setN(0); }
    }, done ? 1800 : 70);
    return () => clearTimeout(tm);
  }, [i, n, lines]);
  return lines[i].slice(0, n);
}

export function Home({ initialCode, onEnter }: { initialCode: string; onEnter: (p: Profile, code: string) => void }) {
  const { d, t } = useI18n();
  const toast = useToast();
  const saved = store.get<Profile | null>('profile', null);
  const [name, setName] = useState(saved?.name ?? '');
  const [avatar, setAvatar] = useState(saved?.avatar ?? randomAvatar());
  const [code, setCode] = useState(normalizeCode(initialCode));
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const typed = useTypewriter(DEMO_ANSWERS);

  const cleanName = name.trim().replace(/\s+/g, ' ');
  const nameOk = cleanName.length >= 1 && cleanName.length <= 20;
  const lastRoom = store.get<string | null>('lastRoom', null);

  async function create() {
    if (!nameOk) return toast(d.errors.INVALID_NAME, 'error');
    setBusy('create');
    try {
      const r = await api.createRoom(cleanName, avatar);
      play('join');
      onEnter({ name: cleanName, avatar }, r.code);
    } catch (e) {
      toast(d.errors[e instanceof GameError ? e.code : 'UNKNOWN'], 'error');
    } finally {
      setBusy(null);
    }
  }

  function join(c = code) {
    if (!nameOk) return toast(d.errors.INVALID_NAME, 'error');
    if (!isValidCode(c)) return toast(d.errors.ROOM_NOT_FOUND, 'error');
    setBusy('join');
    play('join');
    onEnter({ name: cleanName, avatar }, c);
  }

  return (
    <div className="mx-auto flex min-h-app max-w-md flex-col px-4 pb-12">
      <div className="flex items-center justify-end py-3"><TopControls /></div>

      {/* title + demo note */}
      <section className="mt-2 text-center">
        <motion.h1
          initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
          className="font-display text-[4.2rem] leading-none text-brand"
          style={{ textShadow: '0 5px 0 #0a3134' }}
        >
          {d.appName}
        </motion.h1>
        <p className="mx-auto mt-3 max-w-[20rem] text-[15px] leading-relaxed text-white/80">{d.tagline}</p>
      </section>

      <motion.div
        initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
        className="note note-yellow tape tilt-l mx-4 mt-7 rounded-md px-5 pb-5 pt-6 text-ink"
      >
        <PromptText prompt={DEMO_PROMPT} answer={typed || ' '} typing className="text-lg font-medium" />
      </motion.div>

      {/* the form */}
      <div className="mt-8 rounded-3xl bg-paper p-5 text-ink shadow-lift">
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => setPickerOpen(true)} className="relative shrink-0" aria-label={d.chooseAvatar}>
            <Avatar avatar={avatar} size={64} />
            <span className="absolute bottom-0 end-0 grid h-6 w-6 place-items-center rounded-full bg-board text-[11px] text-white ring-2 ring-paper">✎</span>
          </button>
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-xs font-semibold text-ink/55">{d.yourName}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 20))}
              placeholder={d.namePlaceholder}
              dir="auto"
              maxLength={20}
              className="h-12 w-full rounded-2xl border-2 border-line bg-cream px-4 text-lg font-bold outline-none transition focus:border-sea focus:bg-white"
            />
          </label>
        </div>

        <Button size="lg" className="w-full" onClick={create} loading={busy === 'create'} disabled={!nameOk}>
          ✏️ {d.createRoom}
        </Button>

        <div className="my-4 flex items-center gap-3 text-xs font-bold text-ink/40">
          <span className="h-px flex-1 bg-line" />{d.joinRoom}<span className="h-px flex-1 bg-line" />
        </div>

        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); join(); }}>
          <input
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="ABC234"
            aria-label={d.roomCode}
            dir="ltr"
            autoCapitalize="characters"
            autoComplete="off"
            className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-line bg-cream px-3 text-center font-mono text-2xl font-black tracking-[0.3em] outline-none transition placeholder:text-ink/20 focus:border-sea focus:bg-white"
          />
          <Button type="submit" size="lg" variant="dark" disabled={!isValidCode(code) || !nameOk} loading={busy === 'join'}>
            {d.joinRoom}
          </Button>
        </form>

        {lastRoom && !initialCode && (
          <button type="button" onClick={() => join(lastRoom)} className="mt-4 w-full rounded-xl bg-sea-soft py-2.5 text-center text-sm font-bold text-sea">
            ↩ {t(d.rejoin, { code: lastRoom })}
          </button>
        )}
      </div>

      {/* how to play, as notes */}
      <section className="mt-10">
        <h2 className="mb-4 text-center font-display text-2xl text-white">{d.howToPlay}</h2>
        <div className="grid grid-cols-2 gap-4">
          {d.howSteps.map((s, i) => (
            <div key={i} className={`note ${noteColor(i + 1)} ${noteTilt(i)} rounded-md p-3.5 text-ink`}>
              <div className="mb-1 font-display text-2xl text-ink/70">{i + 1}</div>
              <p className="text-[13px] leading-relaxed">{s}</p>
            </div>
          ))}
        </div>
      </section>

      <AvatarPicker open={pickerOpen} value={avatar} onClose={() => setPickerOpen(false)} onChange={setAvatar} />
    </div>
  );
}

function AvatarPicker({ open, value, onClose, onChange }: {
  open: boolean; value: string; onClose: () => void; onChange: (a: string) => void;
}) {
  const { d } = useI18n();
  const [emoji, grad] = value.split('|');
  const g = Number(grad) || 0;
  return (
    <Modal open={open} onClose={onClose} title={d.chooseAvatar}>
      <div className="mb-4 flex items-center justify-center gap-4">
        <Avatar avatar={value} size={84} />
        <Button variant="secondary" size="sm" onClick={() => onChange(randomAvatar())}>🎲 {d.shuffle}</Button>
      </div>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {AVATAR_GRADIENTS.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onChange(makeAvatar(emoji, i))}
            className={`h-8 w-8 rounded-full ${i === g ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper' : ''}`}
            style={{ background: `linear-gradient(135deg, ${c[0]}, ${c[1]})` }}
            aria-label={`color ${i + 1}`}
          />
        ))}
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {AVATAR_EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => onChange(makeAvatar(e, g))}
            className={`grid h-10 place-items-center rounded-xl text-2xl transition hover:bg-cream ${parseAvatar(value).emoji === e ? 'bg-brand-soft ring-2 ring-brand' : ''}`}
          >
            {e}
          </button>
        ))}
      </div>
      <Button className="mt-4 w-full" onClick={onClose}>✓</Button>
    </Modal>
  );
}
