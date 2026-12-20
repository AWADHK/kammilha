// all the words in the game. arabic only, kept in one place so the
// screens stay clean. useI18n() returns { d, t } like the other games.
import type { ErrorCode } from './api';
import type { Category, Phase } from './types';

const ar = {
  appName: 'كمّلها!',
  tagline: 'تطلع لكم بداية جملة، كل واحد يكمّلها على كيفه، والكل يصوّت على أضحك نهاية بدون أسماء.',
  yourName: 'اسمك',
  namePlaceholder: 'اكتب اسمك',
  chooseAvatar: 'اختر شكلك',
  shuffle: 'عشوائي',
  createRoom: 'غرفة جديدة',
  joinRoom: 'انضم',
  roomCode: 'رمز الغرفة',
  rejoin: 'ارجع لغرفة {code}',
  howToPlay: 'طريقة اللعب',
  howSteps: [
    'واحد يسوي غرفة ويرسل الرمز، ومن 3 إلى 12 يدخلون من جوالاتهم.',
    'تطلع للكل نفس بداية الجملة، وكل واحد يكتب أطرف نهاية لها قبل ما يخلص الوقت.',
    'تطلع كل النهايات بدون أسماء، وتصوّت على أضحك وحدة. ما تقدر تصوّت لنفسك.',
    'بعد التصويت تنكشف الأسماء: كل صوت بنقطة، وأضحك إجابة تاخذ نقطة زيادة.',
  ],
  connecting: 'جاري الاتصال…',
  // lobby
  shareCode: 'أرسل الرمز لأصحابك',
  copyCode: 'نسخ الرمز',
  copyLink: 'نسخ رابط الدعوة',
  share: 'مشاركة',
  shareText: 'تعال العب معنا "كمّلها!" رمز الغرفة: {code}',
  copied: 'تم النسخ',
  players: 'اللاعبين',
  host: 'المضيف',
  you: 'أنت',
  kick: 'طرد',
  kickConfirm: 'تطرد {name} من الغرفة؟',
  makeHost: 'خلّه المضيف',
  makeHostConfirm: 'تخلي {name} المضيف؟ بتروح منك أدوات المضيف.',
  startGame: 'ابدأ اللعب',
  needPlayers: 'تحتاجون {n} لاعبين على الأقل',
  waitingHost: 'ننتظر المضيف يبدأ…',
  settings: 'الإعدادات',
  rounds: 'عدد الجولات',
  writeTime: 'وقت الكتابة',
  voteTime: 'وقت التصويت',
  sec: 'ث',
  maxPlayers: 'أقصى عدد',
  categories: 'المواضيع',
  allCategories: 'الكل',
  onlyHostSettings: 'المضيف بس يقدر يغيّر الإعدادات',
  catNames: {
    daily: 'يوميات', family: 'العائلة', study: 'الدراسة', work: 'الدوام', food: 'الأكل',
    travel: 'السفر والبر', tech: 'الجوال والسوشل', friends: 'الشلة', sports: 'الكورة والجيم', whatif: 'لو وتخيّل',
  } as Record<Category, string>,
  catIcons: {
    daily: '🚦', family: '🏠', study: '📚', work: '💼', food: '🍛',
    travel: '🏕️', tech: '📱', friends: '🛋️', sports: '⚽', whatif: '🛸',
  } as Record<Category, string>,
  // phases
  phaseNames: {
    lobby: 'غرفة الانتظار', writing: 'كمّلها!', voting: 'صوّت', results: 'النتيجة', final: 'نهاية اللعبة',
  } as Record<Phase, string>,
  round: 'الجولة {n} من {total}',
  // writing
  writeHint: 'اكتب أطرف نهاية تجي في بالك',
  answerPlaceholder: 'اكتب نهايتك هنا…',
  sendAnswer: 'أرسل',
  editAnswer: 'عدّل',
  answerSent: 'وصلت نهايتك 👌',
  answerSentHint: 'تقدر تعدّلها قبل ما يخلص الوقت',
  wrote: 'كتب',
  waitingWriters: 'ننتظر الباقين…',
  spectating: 'دخلت في نص الجولة، بتلعب من الجولة الجاية',
  // voting
  voteHint: 'أي نهاية أضحك؟ الأسماء مخفية',
  yourAnswer: 'نهايتك',
  voteSent: 'وصل صوتك',
  waitingVoters: 'ننتظر الباقين يصوّتون…',
  voted: 'صوّت',
  confirmVote: 'صوّت لها',
  // results
  funniest: 'أضحك نهاية',
  tieFunniest: 'تعادل على الأضحك',
  noVotes: 'ما أحد صوّت هالجولة',
  notEnough: 'ما وصلت نهايات كفاية للتصويت',
  noAnswers: 'ما أحد كتب شي هالجولة 😴',
  votedBy: 'صوّت لها',
  pts: 'نقطة',
  plusPts: '+{n}',
  yourVote: 'صوتك',
  leaderboard: 'الترتيب',
  next: 'التالي',
  nextIn: 'الجولة الجاية بعد {s}',
  lastRoundNext: 'النهاية بعد {s}',
  noVote: 'ولا صوت',
  votesOne: 'صوت', votesTwo: 'صوتين', votesFew: 'أصوات', votesMany: 'صوت',
  // final
  gameOver: 'خلصت اللعبة!',
  winner: 'الفايز',
  winners: 'الفايزين',
  highlights: 'أضحك نهايات اللعبة',
  playAgain: 'العب مرة ثانية',
  backToLobby: 'رجوع للانتظار',
  waitingRematch: 'ننتظر المضيف يبدأ لعبة جديدة…',
  // room
  chat: 'الدردشة',
  chatPlaceholder: 'اكتب رسالة…',
  send: 'إرسال',
  noMessages: 'ما فيه رسائل للحين',
  leave: 'خروج',
  leaveConfirm: 'تطلع من الغرفة؟',
  endGame: 'أنهِ اللعبة',
  endGameConfirm: 'تنهي اللعبة للكل الحين؟',
  confirm: 'تأكيد',
  cancel: 'إلغاء',
  offline: 'غير متصل',
  removedTitle: 'انطردت من الغرفة',
  roomGone: 'الغرفة ما عادت موجودة',
  goHome: 'الرئيسية',
  sound: 'الصوت',
  setupTitle: 'اللعبة تحتاج إعداد',
  setupBody: 'ضيف رابط Supabase والمفتاح في ملف .env',
  errors: {
    NOT_AUTHENTICATED: 'ما قدرنا ندخلك، تأكد من النت وجرّب مرة ثانية',
    INVALID_NAME: 'اكتب اسم من حرف إلى 20 حرف',
    INVALID_AVATAR: 'اختر شكل',
    ROOM_NOT_FOUND: 'ما لقينا غرفة بهالرمز',
    ROOM_FULL: 'الغرفة مليانة',
    KICKED: 'انطردت من الغرفة',
    NOT_IN_ROOM: 'أنت مو في الغرفة',
    NOT_OWNER: 'هذي للمضيف بس',
    GAME_IN_PROGRESS: 'اللعبة شغالة',
    NOT_ENOUGH_PLAYERS: 'تحتاجون 3 لاعبين على الأقل',
    WRONG_PHASE: 'فات الوقت',
    NOT_IN_ROUND: 'بتلعب من الجولة الجاية',
    INVALID_VOTE: 'ما تقدر تصوّت لهذي',
    ALREADY_VOTED: 'صوّتت من قبل',
    INVALID_ANSWER: 'النهاية لازم تكون من حرف إلى 80 حرف',
    CANNOT_SKIP: 'ما ينفع تتخطى هذي',
    INVALID_MESSAGE: 'الرسالة ما تنفع',
    RATE_LIMIT: 'شوي شوي 😅',
    CANNOT_KICK_SELF: 'ما تقدر تطرد نفسك',
    NO_PROMPTS: 'ما فيه جمل',
    NETWORK: 'النت فيه مشكلة، نحاول مرة ثانية…',
    UNKNOWN: 'صار خطأ، جرّب مرة ثانية',
  } as Record<ErrorCode, string>,
};

export type Dict = typeof ar;

export function format(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

const value = { d: ar, t: format };
export function useI18n() {
  return value;
}
