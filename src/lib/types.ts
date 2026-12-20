export type Phase = 'lobby' | 'writing' | 'voting' | 'results' | 'final';
export type Category =
  | 'daily' | 'family' | 'study' | 'work' | 'food'
  | 'travel' | 'tech' | 'friends' | 'sports' | 'whatif';
export const CATEGORIES: Category[] = [
  'daily', 'family', 'study', 'work', 'food', 'travel', 'tech', 'friends', 'sports', 'whatif',
];
export const ROUND_OPTIONS = [5, 8, 10] as const;
export const WRITE_TIMES = [45, 60, 90] as const;
export const VOTE_TIMES = [20, 30, 45] as const;
export const REACTIONS = ['😂', '🤣', '💀', '🔥', '👏', '😭', '🙈', '👀', '😏', '❤️'] as const;
export const MAX_ANSWER = 80;

export interface Settings {
  rounds: number;
  write_time: number;
  vote_time: number;
  max_players: number;
  categories: Category[];
}

export interface Player {
  user_id: string;
  name: string;
  avatar: string;
  score: number;
  in_round: boolean;
  submitted: boolean;
  voted: boolean;
  connected: boolean;
}

export interface RoomState {
  server_now: string;
  me: string;
  room: {
    id: string;
    code: string;
    owner_id: string;
    phase: Phase;
    round_no: number;
    game_no: number;
    phase_started_at: string | null;
    phase_ends_at: string | null;
    settings: Settings;
  };
  players: Player[];
}

export interface VoteOption { id: number; body: string; mine: boolean }

export interface RoundInfo {
  round_no: number;
  prompt: string;
  category: Category | null;
  participating: boolean;
  my_answer: string | null;
  my_vote: number | null;
  answers: VoteOption[] | null; // only while voting, without names
}

export interface Voter { name: string; avatar: string }

export interface ResultAnswer {
  id: number;
  body: string;
  user_id: string;
  name: string;
  avatar: string;
  votes: number;
  is_top: boolean;
  points: number;
  voters: Voter[];
}

export interface Results {
  round_no: number;
  prompt: string;
  total_votes: number;
  my_vote: number | null;
  answers: ResultAnswer[];
}

export interface Highlight {
  round_no: number;
  prompt: string;
  best: { body: string; name: string; avatar: string; votes: number }[];
}

export interface ChatMessage {
  id: number;
  room_id: string;
  user_id: string;
  name: string;
  avatar: string;
  body: string;
  created_at: string;
}

export interface Reaction {
  id: number;
  room_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}
