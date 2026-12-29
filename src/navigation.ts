const offline = import.meta.env.MODE === 'offline';

export const creditsHref = offline ? '?credits=1' : '/credits.html';

export function homeHref(measure = false): string {
  if (measure) return offline ? '?measure=1' : './?measure=1';
  return offline ? '?' : './';
}
