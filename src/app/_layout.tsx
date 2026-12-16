import '../../global.css';
import { Stack, usePathname } from 'expo-router';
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
