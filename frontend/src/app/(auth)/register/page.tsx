'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, Card, Input, useToast } from '@/components/ui';
import { useAuth } from '@/hooks/use-auth';
import { ApiClientError } from '@/services/api-client';

export default function RegisterPage() {
  const { user, loading: authLoading, register } = useAuth();
  const { addToast } = useToast();
  const router = useRouter();

  const [name, setName] = useState('');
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

    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    if (!email.trim()) {
      setError('Email is required.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      addToast('success', 'Account created.');
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiClientError) {
        const firstDetail = err.details?.[0]?.message;
        setError(firstDetail ?? err.message);
      } else {
        setError('Unable to create account. Please check your connection.');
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
          Create account
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Set up your developer account to create or join projects.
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
            label="Name"
            type="text"
            autoComplete="name"
            placeholder="Ada Lovelace"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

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
            autoComplete="new-password"
            placeholder="Minimum 8 characters"
            helperText="Minimum 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button type="submit" disabled={submitting} className="mt-1 w-full">
            {submitting ? 'Creating account...' : 'Create account'}
          </Button>
        </form>

        <p className="mt-4 text-center text-[13px] text-muted">
          Already have an account?{' '}
          <Link
            href="/login"
            className="font-medium text-brand-600 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
