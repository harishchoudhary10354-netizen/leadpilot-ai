export default function Privacy() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="mt-8 text-lg font-semibold text-navy-900">{children}</h2>;
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 text-slate-700 leading-relaxed">
      <h1 className="text-3xl font-semibold tracking-tight text-navy-900">Privacy policy</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: 12 December 2026</p>
      <p className="mt-6">LeadPilot AI is an early-stage product that helps marketing agencies organise and reply to enquiries. This page explains what data it handles and why.</p>
      <H>What we collect</H>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Account data: your email address and agency details you enter in Settings.</li>
        <li>Lead data: enquiries you add manually, or that arrive from sources you connect (Google Ads lead forms, Facebook lead ads, WhatsApp messages). This can include a name, email, phone number, company and message text.</li>
        <li>Usage data: counts of AI actions, used to apply plan limits.</li>
      </ul>
      <H>How we use it</H>
      <p className="mt-2">Only to provide the service: storing leads for your agency, scoring them, and drafting replies. Lead text is sent to our AI provider (Groq) to produce scores and drafts. Nothing is sent to a lead without your explicit approval. We do not sell data or use it for advertising.</p>
      <H>Where it is stored</H>
      <p className="mt-2">Data is stored in Supabase (PostgreSQL) with row-level security, so each agency can only access its own records. Access tokens for connected sources are stored encrypted.</p>
      <H>Retention and deletion</H>
      <p className="mt-2">You can delete leads at any time, and disconnect any lead source in Settings. To delete your account and all its data, contact us and we will remove it.</p>
      <H>Third parties</H>
      <p className="mt-2">Supabase (database and login), Groq (AI processing), Render and Vercel (hosting), and Meta and Google when you connect them as lead sources.</p>
      <H>Contact</H>
      <p className="mt-2">For privacy questions or deletion requests, contact the LeadPilot AI team via the account email you signed up with.</p>
    </section>
  );
}
