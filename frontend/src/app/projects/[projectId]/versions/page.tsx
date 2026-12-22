'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

function VersionsRedirectInner() {
  const { projectId } = useParams<{ projectId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const query = new URLSearchParams();
    const tab = searchParams.get('tab');
    const baseVersionId = searchParams.get('baseVersionId');
    const targetVersionId = searchParams.get('targetVersionId');

    if (tab === 'create' || tab === 'compare' || tab === 'history') {
      query.set('versionTab', tab);
    }
    if (baseVersionId) query.set('baseVersionId', baseVersionId);
    if (targetVersionId) query.set('targetVersionId', targetVersionId);

    const qs = query.toString();
    router.replace(
      `/projects/${projectId}/upload${qs ? `?${qs}` : ''}#dataset-library`,
    );
  }, [projectId, searchParams, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
      Redirecting to Upload &amp; Project Versions...
    </div>
  );
}

export default function ProjectVersionsRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-muted">
          Redirecting to Upload &amp; Project Versions...
        </div>
      }
    >
      <VersionsRedirectInner />
    </Suspense>
  );
}
