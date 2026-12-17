export type Startup = 'desk' | 'bookmark' | 'library';
export type Lighting = 'auto' | 'day' | 'night';
export interface WorkspacePreferences {
  start: Startup;
  light: Lighting;
  sunrise: string;
  sunset: string;
  ritual: boolean;
  achievements: boolean;
  flowPrompts: boolean;
  closingPrompt: boolean;
  coachMemory: boolean;
}

export const defaults: WorkspacePreferences = {
  start: 'desk', light: 'auto', sunrise: '07:00', sunset: '19:00', ritual: false, achievements: false,
  flowPrompts: false, closingPrompt: false, coachMemory: false,
};

const validTime = (s: unknown): s is string =>
  typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function parsePreferences(raw: string | null): WorkspacePreferences {
  try {
    const p = JSON.parse(raw ?? '{}');
    const valid = validTime(p.sunrise) && validTime(p.sunset) && p.sunrise !== p.sunset;
    return {
      start: p.start === 'library' || p.start === 'bookmark' ? p.start : 'desk',
      light: p.light === 'day' || p.light === 'night' ? p.light : 'auto',
      sunrise: valid ? p.sunrise : defaults.sunrise,
      sunset: valid ? p.sunset : defaults.sunset,
      ritual: p.ritual === true,
      achievements: p.achievements === true,
      flowPrompts: p.flowPrompts === true,
      closingPrompt: p.closingPrompt === true,
      coachMemory: p.coachMemory === true,
    };
  } catch { return defaults; }
}

export function lightAt({ light, sunrise, sunset }: WorkspacePreferences, now: Date) {
  if (light !== 'auto') return light;
  const time = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
  const day = sunrise < sunset
    ? time >= sunrise && time < sunset
    : time >= sunrise || time < sunset;
  return day ? 'day' : 'night';
}
