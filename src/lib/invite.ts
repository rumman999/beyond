// Invite links look like …/beyond/?invite=CODE. The code is kept on this device until Google sign-in
// finishes (the sign-in redirect drops the URL), then sent once to the server.
const KEY = 'beyond-invite';

export function captureInvite() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const code = url.searchParams.get('invite');
  if (!code) return;
  localStorage.setItem(KEY, code);
  url.searchParams.delete('invite');
  window.history.replaceState(null, '', url.toString()); // keep the code out of the address bar and history
}

export const pendingInvite = () => (typeof window === 'undefined' ? null : localStorage.getItem(KEY));
export const clearInvite = () => localStorage.removeItem(KEY);
