'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { ApiClientError } from '@/services/api-client';

export default function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace('/dashboard');
    }
  }, [authLoading, user, router]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      addToast('success', 'Signed in to FlowProof.');
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to sign in. Please check your connection.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-12">
      <div className="mb-6 flex items-center gap-2">
        <ShieldCheck
          size={24}
          strokeWidth={1.75}
          className="text-brand-600"
          aria-hidden="true"
        />
        <span className="text-[20px] font-semibold tracking-tight text-text">
          FlowProof
        </span>
      </div>

      <Card className="w-full max-w-[400px] p-6">
        <h1 className="text-[20px] font-semibold leading-7 text-text">
          Sign in
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Access your transaction integrity projects.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
          {error ? (
            <div
              role="alert"
              className="rounded-control border border-status-open bg-status-open-bg px-3 py-2 text-[13px] text-status-open"
            >
              {error}
            </div>
          ) : null}

          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="dev@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button type="submit" disabled={submitting} className="mt-1 w-full">
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-4 text-center text-[13px] text-muted">
          New to FlowProof?{' '}
          <Link
            href="/register"
            className="font-medium text-brand-600 hover:underline"
          >
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
