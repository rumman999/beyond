import '../../global.css';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { SignIn } from '@/components/SignIn';
import { AuthProvider, useAuth } from '@/lib/auth';

// Pages anyone can open without signing in (Google checks the privacy policy link).
const PUBLIC_PATHS = ['/privacy'];

function Gate() {
  const pathname = usePathname();
  const { session, loading } = useAuth();
  if (PUBLIC_PATHS.includes(pathname)) return <Stack screenOptions={{ headerShown: false }} />;
  if (loading) return <div className="min-h-screen bg-bg" aria-busy="true" />;
  if (!session) return <SignIn />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}

// Instead of a blank page when a screen crashes: a calm message and a way back.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <h1 className="text-2xl font-bold text-ink">Something went wrong</h1>
      <p className="max-w-sm text-sm text-ink-soft">This screen hit a problem. Nothing was sent or changed. Try again, or reload Beyond.</p>
      <p className="max-w-sm break-words text-xs text-ink-soft">{error.message}</p>
      <div className="flex gap-2">
        <button type="button" onClick={retry} className="h-11 rounded-xl border border-line px-4 text-sm font-medium text-ink">Try again</button>
        <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-xl bg-coral px-4 text-sm font-semibold text-white">Reload</button>
      </div>
    </div>
  );
}
