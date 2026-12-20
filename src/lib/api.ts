import { supabase, ensureSession } from './supabase';
import type { ChatMessage, Highlight, Phase, Reaction, Results, RoomState, RoundInfo, Settings } from './types';

// error codes raised by the database functions
export const ERROR_CODES = [
  'NOT_AUTHENTICATED', 'INVALID_NAME', 'INVALID_AVATAR', 'ROOM_NOT_FOUND', 'ROOM_FULL', 'KICKED',
  'NOT_IN_ROOM', 'NOT_OWNER', 'GAME_IN_PROGRESS', 'NOT_ENOUGH_PLAYERS', 'WRONG_PHASE', 'NOT_IN_ROUND',
  'INVALID_VOTE', 'ALREADY_VOTED', 'INVALID_ANSWER', 'CANNOT_SKIP', 'INVALID_MESSAGE', 'RATE_LIMIT',
  'CANNOT_KICK_SELF', 'NO_PROMPTS',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number] | 'NETWORK' | 'UNKNOWN';

export class GameError extends Error {
  constructor(public code: ErrorCode, message?: string) {
    super(message ?? code);
  }
}

export function toErrorCode(message: string | undefined): ErrorCode {
  if (!message) return 'UNKNOWN';
  const hit = [...ERROR_CODES].sort((a, b) => b.length - a.length).find((c) => message.includes(c));
  if (hit) return hit;
  if (/fetch|network|Failed to fetch|timeout|Load failed/i.test(message)) return 'NETWORK';
  return 'UNKNOWN';
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await ensureSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new GameError(toErrorCode(error.message), error.message);
  return data as T;
}

export const api = {
  createRoom: (name: string, avatar: string, settings?: Partial<Settings>) =>
    call<{ room_id: string; code: string }>('km_create_room', { p_name: name, p_avatar: avatar, p_settings: settings ?? {} }),
  joinRoom: (code: string, name: string, avatar: string) =>
    call<{ room_id: string; code: string }>('km_join_room', { p_code: code, p_name: name, p_avatar: avatar }),
  leaveRoom: (room: string) => call<void>('km_leave_room', { p_room: room }),
  kick: (room: string, target: string) => call<void>('km_kick_player', { p_room: room, p_target: target }),
  makeHost: (room: string, target: string) => call<void>('km_transfer_host', { p_room: room, p_target: target }),
  updateSettings: (room: string, settings: Settings) => call<Settings>('km_update_settings', { p_room: room, p_settings: settings }),
  startGame: (room: string) => call<void>('km_start_game', { p_room: room }),
  endGame: (room: string) => call<void>('km_end_game', { p_room: room }),
  backToLobby: (room: string) => call<void>('km_back_to_lobby', { p_room: room }),
  submit: (room: string, body: string) => call<void>('km_submit_answer', { p_room: room, p_body: body }),
  vote: (room: string, answer: number) => call<void>('km_cast_vote', { p_room: room, p_answer: answer }),
  advance: (room: string, phase: Phase, round: number) =>
    call<boolean>('km_advance_phase', { p_room: room, p_phase: phase, p_round: round }),
  skip: (room: string, phase: Phase, round: number) =>
    call<boolean>('km_skip_phase', { p_room: room, p_phase: phase, p_round: round }),
  sendChat: (room: string, body: string) => call<void>('km_send_chat', { p_room: room, p_body: body }),
  react: (room: string, emoji: string) => call<void>('km_react', { p_room: room, p_emoji: emoji }),
  heartbeat: (room: string) => call<void>('km_heartbeat', { p_room: room }),
  roomState: (room: string) => call<RoomState>('km_get_room_state', { p_room: room }),
  round: (room: string) => call<RoundInfo | null>('km_get_round', { p_room: room }),
  results: (room: string) => call<Results | null>('km_get_results', { p_room: room }),
  highlights: (room: string) => call<Highlight[]>('km_get_highlights', { p_room: room }),

  // chat and reactions are read straight from the tables (RLS: room members only)
  async chat(room: string, afterId = 0): Promise<ChatMessage[]> {
    await ensureSession();
    let q = supabase.from('km_chat').select('*').eq('room_id', room).order('id', { ascending: false }).limit(60);
    if (afterId) q = q.gt('id', afterId);
    const { data, error } = await q;
    if (error) throw new GameError(toErrorCode(error.message), error.message);
    return (data as ChatMessage[]).reverse();
  },
  async reactions(room: string, afterId: number): Promise<Reaction[]> {
    await ensureSession();
    const { data, error } = await supabase.from('km_reactions').select('*').eq('room_id', room)
      .gt('id', afterId).order('id', { ascending: true }).limit(40);
    if (error) throw new GameError(toErrorCode(error.message), error.message);
    return data as Reaction[];
  },
};
