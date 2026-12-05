export type Player = { id: string; nickname: string; avatar: string; connected: boolean };
export type Session = {
  id: string; status: string; max_players: number; players: Player[];
};
export type Rank = Player & {
  color: string; rank: number; score: number; bugs_fixed: number;
  correct_answers: number; sabotages_used: number; boosts_used: number;
  code_hits?: number;
};
export type Bug = {
  id: string; type: 'normal' | 'fast' | 'golden' | 'glitch' | 'sabotage';
  x: number; y: number; velocity_x: number; velocity_y: number;
  spawned_at: number; expires_at: number;
  size: number; wobble: number; frequency: number; points: number;
  freeze_from?: number; freeze_until?: number; paused_ms?: number;
};
export type CodeLine = {
  id: string; x: number; y: number; width: number; height: number;
  text: string; spawned_at: number; expires_at: number;
};
export type BoostType = 'breakpoint' | 'quick_fix' | 'inspection' | 'air_agent';
export const boosts = {
  breakpoint: { icon: '⏸', name: 'Breakpoint', message: 'Bugs frozen!' },
  quick_fix: { icon: '💡', name: 'Quick Fix', message: 'Problems resolved!' },
  inspection: { icon: '⌕', name: 'Code Inspection', message: 'Issues detected!' },
  air_agent: { icon: '✦', name: 'Air Agent', message: 'Working for you!' },
} satisfies Record<BoostType, { icon: string; name: string; message: string }>;
export type Office = Player & {
  color: string; score: number; bugs_fixed: number; bugs: Bug[];
  sabotage_until: number; tokens: number;
  pickup: { id: string; type: BoostType; x: number; y: number; expires_at: number } | null;
  effect: { type: BoostType; ends_at: number } | null;
  feedback: { id: string; type: Bug['type']; x: number; y: number; at: number;
    points: number; line_id: string | null; automatic: boolean }[];
};
export type Question = {
  number: number; ends_at: number; answered_count?: number;
  id?: string; fact?: string; prompt?: string; options?: string[]; answered?: boolean;
};
export type Game = {
  session_id: string; phase: 'COUNTDOWN' | 'PLAYING' | 'QUESTION' | 'FINAL_RUSH' | 'FINISHED' | 'INTERRUPTED';
  starts_at: number; ends_at: number; motion_at: number; solo: boolean;
  question: Question | null; question_number?: number; answered_count?: number;
  offices: Office[]; leaderboard: Rank[]; personal_best?: number;
  notice: { attacker: string; target: string; ends_at: number } | null;
  server_now: number;
  question_starts?: number[]; final_rush_at?: number; lines?: CodeLine[];
};
export type Snapshot = {
  server_now: number; session: Session; game: Omit<Game, 'server_now'> | null;
  player_id: string | null;
};
export type Send = (event: string, fields?: Record<string, string | number>) => void;
export type Clock = { now: () => number; sync: (time: number, start: number, end: number) => void; seed: (time: number) => void };

export function makeClock(): Clock {
  let offset: number | undefined;
  let bestRtt = Infinity;
  let lastSync = -Infinity;
  return {
    now: () => performance.now() + (offset ?? Date.now() - performance.now()),
    seed: (time) => { offset ??= time - performance.now(); },
    sync: (time, start, end) => {
      const rtt = end - start;
      if (end - lastSync > 30_000) bestRtt = Infinity;
      if (rtt <= bestRtt + 5) {
        bestRtt = Math.min(bestRtt, rtt);
        lastSync = end;
        offset = time - (start + end) / 2;
      }
    },
  };
}

export function seconds(end: number, now: number) {
  return Math.max(0, Math.ceil((end - now) / 1000));
}
export function formatTime(value: number) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
}
export function motionAt(game: Game, now: number) {
  if (game.phase !== 'PLAYING' && game.phase !== 'FINAL_RUSH') return game.motion_at;
  const nextPause = game.question_starts?.find(start => start > game.server_now) ?? game.ends_at;
  return game.motion_at + Math.max(0, Math.min(now, game.ends_at, nextPause) - game.server_now);
}

// Keep reflection and breakpoint accounting aligned with backend/app/arcade.py.
export function bugPosition(bug: Bug, motion: number) {
  const paused = (bug.paused_ms ?? 0) + Math.max(0,
    Math.min(motion, bug.freeze_until ?? 0) - (bug.freeze_from ?? 0));
  const age = Math.max(0, motion - bug.spawned_at - paused) / 1000;
  const reflect = (value: number) => {
    const width = .76;
    const period = 2 * width;
    return .12 + width - Math.abs(((value - .12) % period + period) % period - width);
  };
  return {
    x: reflect(bug.x + age * bug.velocity_x + bug.wobble * Math.sin(age * bug.frequency)),
    y: reflect(bug.y + age * bug.velocity_y + bug.wobble * Math.sin(age * bug.frequency * .71)),
  };
}

