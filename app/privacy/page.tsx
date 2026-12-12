import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Notice | Bande Ops",
  description: "How B&E Medical LLC handles information in Bande Ops.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
      <article className="space-y-7 rounded-panel border border-border bg-panel p-6 sm:p-10">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Bande Ops Privacy Notice</h1>
          <p className="text-sm text-muted">
            Effective <time dateTime="2026-12-12">December 12, 2026</time>
          </p>
        </header>

        <p className="leading-relaxed">
          Bande Ops is an internal operations app operated by B&amp;E Medical LLC.
          Authorized staff use it to review product listings, inventory, and
          advertising for our Amazon selling account.
        </p>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Information we handle</h2>
          <p className="leading-relaxed">
            Bande Ops uses staff email addresses, account identifiers, roles, and
            sign-in sessions to control access. When connected to Amazon, it
            retrieves business data such as product identifiers, listing and
            inventory information, campaign settings, advertised products, and
            aggregate performance metrics such as clicks, spend, and attributed
            sales. It can also store information staff enter in the app,
            including notes, review settings, and campaign drafts where those
            features are available.
          </p>
          <p className="leading-relaxed">
            We also use shipment and promotion reports to calculate inventory
            and sales trends. The app uses order identifiers to match records
            across reports and shipment identifiers to check for duplicate
            entries. It stores the resulting daily summaries. Shipment reports
            can include city, state, and postal code fields that the app does
            not use for these calculations.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">How we use the information</h2>
          <p className="leading-relaxed">
            We use it to operate and secure the app, reconcile inventory, review
            advertising performance, identify coverage gaps, and prepare
            campaign drafts. Amazon authorization credentials are handled on
            the server. Saving a campaign draft in Bande Ops does not submit it
            to Amazon.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Who can access it</h2>
          <p className="leading-relaxed">
            Access is limited to authorized staff according to their roles. We
            use Supabase for authentication and database services and Vercel for
            application hosting. These providers process information as needed
            to provide those services.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Retention and access</h2>
          <p className="leading-relaxed">
            We keep information as needed for operations, security, recordkeeping,
            and applicable obligations. You can contact us to ask about access
            to, correction of, or deletion of information associated with your
            Bande Ops account.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Contact</h2>
          <p className="leading-relaxed">
            For questions about this notice or how Bande Ops handles information,
            email{" "}
            <a className="text-accent-strong underline underline-offset-4" href="mailto:contact@medicalbasics.com">
              contact@medicalbasics.com
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
