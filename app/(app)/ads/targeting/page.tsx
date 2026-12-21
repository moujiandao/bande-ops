import Link from 'next/link';
import { TargetTable } from './target-table';

export default function TargetingPage() {
  return <div className="space-y-5">
    <Link href="/ads" className="text-sm text-muted underline">Back to Ads</Link>
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">Sponsored Products targeting</h1>
      <p className="text-sm text-muted">Review reported performance alongside current bids. Select proposals to preview them together. Nothing is sent to Amazon for approval or applied.</p>
    </header>
    <TargetTable />
  </div>;
}
