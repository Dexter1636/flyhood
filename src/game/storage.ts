import type { FlightView } from '../flight/camera.ts';
import type { ChallengeMode, ShanghaiAirport } from './config.ts';

type Settings = { view: FlightView; muted: boolean; hints: boolean };
type ScoreKey = `${ShanghaiAirport}:${ChallengeMode}`;
type Save = { settings: Settings; scores: Partial<Record<ScoreKey, number>> };
const key = 'flyhood.game.v1';
const scoreKeys: readonly ScoreKey[] = ['ZSSS:takeoff', 'ZSSS:landing', 'ZSPD:takeoff', 'ZSPD:landing'];

export function gameStore(getStorage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {
  const save: Save = { settings: { view: 'chase', muted: false, hints: true }, scores: {} };
  try {
    const parsed = JSON.parse(getStorage().getItem(key) ?? 'null');
    if (parsed?.settings?.view === 'cockpit') save.settings.view = 'cockpit';
    if (typeof parsed?.settings?.muted === 'boolean') save.settings.muted = parsed.settings.muted;
    if (typeof parsed?.settings?.hints === 'boolean') save.settings.hints = parsed.settings.hints;
    for (const id of scoreKeys) {
      const score = parsed?.scores?.[id];
      if (Number.isInteger(score) && score >= 0 && score <= 100) save.scores[id] = score;
    }
  } catch { /* Storage may be unavailable or contain an older, unreadable save. */ }

  function persist(): void {
    try { getStorage().setItem(key, JSON.stringify(save)); } catch { /* Keep the session playable. */ }
  }

  return {
    settings: save.settings,
    update(settings: Partial<Settings>) {
      Object.assign(save.settings, settings);
      persist();
    },
    best(airport: ShanghaiAirport, mode: ChallengeMode) {
      return save.scores[`${airport}:${mode}`];
    },
    record(airport: ShanghaiAirport, mode: ChallengeMode, score: number) {
      const id = `${airport}:${mode}` as const;
      const previous = save.scores[id];
      if (previous === undefined || score > previous) {
        save.scores[id] = score;
        persist();
        return true;
      }
      return false;
    },
  };
}
