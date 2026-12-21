/**
 * Dashboard landing page. Renders inside the Ops App shell (mounted in the
 * protected `(app)` layout). Server component, no data fetching yet.
 */
export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Dashboard
        </h1>
        <p className="max-w-prose text-sm text-muted">
          Welcome to bande-ops — the single app for running Amazon Seller
          Central operations for the US store. Modules are built one at a time
          on top of the shared spine.
        </p>
      </header>

      <nav aria-label="Module shortcuts" className="grid gap-4 lg:grid-cols-3">
        {[
          { label: "Catalog & Inventory", href: "/catalog" },
          { label: "Supplier Reorder", href: "/reorder" },
          { label: "Ads", href: "/ads" },
        ].map(({ label, href }) => (
          <a
            key={href}
            href={href}
            className="rounded-panel border border-border bg-panel p-5 text-sm font-medium text-foreground transition-colors hover:bg-panel-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}
