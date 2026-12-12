'use client';

import { useFormStatus } from 'react-dom';

export function AdsRefreshButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-panel-muted disabled:opacity-50">
      {pending ? pendingLabel : label}
    </button>
  );
}
