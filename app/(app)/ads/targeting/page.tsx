import { requireUser } from '@/lib/auth/guard';
import Link from 'next/link';
import { TargetTable } from './target-table';

export default async function TargetingPage() {
  const user = await requireUser();
  return <div className="space-y-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">Sponsored Products targeting</h1>
      <p className="text-sm text-muted">Review reported performance alongside current bids. Select proposals to preview them together. Only owners can confirm changes when bid writes are enabled.</p>
    </header>
    <TargetTable owner={user.role === 'owner'} />
  </div>;
}
