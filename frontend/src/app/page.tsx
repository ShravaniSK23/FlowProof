'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? '/dashboard' : '/login');
  }, [user, loading, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg text-text">
      <div className="flex items-center gap-2.5 text-[14px] text-muted">
        <ShieldCheck
          size={20}
          strokeWidth={1.75}
          className="text-brand-600"
          aria-hidden="true"
        />
        <span>Loading FlowProof...</span>
      </div>
    </div>
  );
}
