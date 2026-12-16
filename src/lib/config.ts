// Must match experiments.baseUrl in app.json (GitHub Pages serves the app under /beyond).
export const BASE_PATH = '/beyond';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

export function appUrl(path = '/'): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${BASE_PATH}${path}`;
}

// Shown on the public privacy policy page. Change at handover to the boss's contact address.
export const CONTACT_EMAIL = 'REPLACE_WITH_CONTACT_EMAIL';
