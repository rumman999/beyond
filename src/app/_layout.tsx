import '../../global.css';
import { Stack } from 'expo-router';
import { SignIn } from '@/components/SignIn';
import { AuthProvider, useAuth } from '@/lib/auth';

function Gate() {
  const { session, loading } = useAuth();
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
