// Must match experiments.baseUrl in app.json (GitHub Pages serves the app under /beyond).
// The dev server (localhost or phone over wifi) serves the app at the root.
export const BASE_PATH = process.env.NODE_ENV === 'production' ? '/beyond' : '';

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
export const CONTACT_EMAIL = 'rumman.rk17@gmail.com';
