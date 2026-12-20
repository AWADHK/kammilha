import { splitPrompt } from '../lib/game';

// the sentence start with its blank, or with an answer written into the blank
export function PromptText({ prompt, answer, typing, className = '' }: {
  prompt: string; answer?: string | null; typing?: boolean; className?: string;
}) {
  const [before, after] = splitPrompt(prompt);
  return (
    <p className={`leading-relaxed ${className}`} dir="rtl">
      {before}
      {answer ? (
        <span className="filled" dir="auto">{answer}{typing && <span className="caret">|</span>}</span>
      ) : (
        <span className="blank" aria-label="____">&nbsp;</span>
      )}
      {after}
    </p>
  );
}

const NOTE_COLORS = ['note-yellow', 'note-pink', 'note-sky', 'note-mint', 'note-lilac', 'note-peach'];
export function noteColor(i: number): string {
  return NOTE_COLORS[((i % NOTE_COLORS.length) + NOTE_COLORS.length) % NOTE_COLORS.length];
}
export function noteTilt(i: number): string {
  return i % 3 === 0 ? 'tilt-l' : i % 3 === 1 ? 'tilt-r' : 'tilt-0';
}
