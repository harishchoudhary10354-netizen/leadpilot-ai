import { Link } from 'react-router';
import { Button, Card, cx } from '../components/ui';

export const PLANS = [
  { name: 'Free', price: '$0', note: 'forever', features: ['10 lead analyses / month', 'Explained lead scoring', 'Lead management & search'], cta: 'Start free' },
  { name: 'Starter', price: '$9', note: 'per month', features: ['100 lead analyses / month', 'Personalised reply drafts', 'Follow-up sequences', 'Full lead history'], cta: 'Join pilot', featured: true },
  { name: 'Pro', price: '$19', note: 'per month', features: ['300 lead analyses / month', 'Everything in Starter', 'Custom business tone & context', 'Reporting'], cta: 'Join pilot' },
];

export function PricingCards() {
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {PLANS.map((p) => (
        <Card key={p.name} className={cx('flex flex-col p-7', p.featured && 'ring-2 ring-brand-500')}>
          {p.featured && <span className="mb-3 w-fit rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">Recommended</span>}
          <h3 className="text-lg font-semibold text-navy-900">{p.name}</h3>
          <p className="mt-2"><span className="text-4xl font-semibold tracking-tight text-navy-900">{p.price}</span> <span className="text-sm text-slate-500">{p.note}</span></p>
          <ul className="mt-6 flex-1 space-y-2.5 text-sm text-slate-700">
            {p.features.map((f) => <li key={f} className="flex gap-2"><span className="text-brand-600">✓</span>{f}</li>)}
          </ul>
          <Link to="/register" className="mt-8"><Button variant={p.featured ? 'primary' : 'secondary'} className="w-full">{p.cta}</Button></Link>
        </Card>
      ))}
    </div>
  );
}

const PaidNote = () => (
  <p className="mt-6 text-center text-sm text-slate-500">
    Online billing is not live yet. Paid plans are currently offered as a pilot, arranged directly with us. Prices in USD; taxes may apply.
  </p>
);

const steps = [
  { t: 'Paste the enquiry', d: 'Copy an enquiry from your inbox, contact form or DM into LeadPilot.' },
  { t: 'Get an explained score', d: 'AI scores budget fit, service fit, timeline, intent and completeness against your own criteria, and shows what is known versus assumed.' },
  { t: 'Reply with a reviewed draft', d: 'Generate a reply or a three-step follow-up plan, edit it, approve it and copy it into your email. Nothing is sent automatically.' },
];

const features = [
  { t: 'Scoring you can audit', d: 'Every score is a sum of five visible criteria with a one-line reason each. Override it any time; the change is logged.' },
  { t: 'Your criteria, not generic ones', d: 'Set the services you sell and your minimum budget. Leads are judged against your agency, not a template.' },
  { t: 'No invented facts', d: 'The assessment separates stated facts from assumptions and lists the information that is still missing.' },
  { t: 'Drafts in six formats', d: 'Professional or friendly first reply, follow-up, meeting request, clarification questions and re-engagement.' },
  { t: 'Follow-up plan', d: 'Three suggested follow-ups with sending intervals, and a dashboard count of follow-ups that are due.' },
  { t: 'Private by design', d: 'Each agency’s data is isolated with database row-level security. AI keys stay on our server.' },
];

const faqs = [
  { q: 'Does LeadPilot send emails for me?', a: 'No. It drafts replies and follow-ups. You review, approve and copy them into your own email tool.' },
  { q: 'How accurate is the score?', a: 'It is decision support, not a prediction. It is only as good as the enquiry text and your settings, which is why every point is explained and you can override it.' },
  { q: 'Which AI model do you use?', a: 'We currently use models served by Groq. Enquiry text is sent to the model provider to produce the analysis.' },
  { q: 'Do I need a credit card for the free plan?', a: 'No. The free plan needs only an email address.' },
  { q: 'Can I cancel a paid plan?', a: 'Pilot plans are month to month. Online billing is not live yet; we will publish full terms before it is.' },
];

export function Landing() {
  return (
    <>
      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_0%,rgba(79,140,255,0.35),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <p className="mb-4 w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100 ring-1 ring-white/15">For digital marketing agencies with 2–15 people</p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">Know which enquiries are worth your time, and what to reply.</h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-300">LeadPilot AI turns incoming enquiries into scored leads with the reasoning shown, then drafts a personalised reply and a follow-up plan for you to review.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/register"><Button className="px-6 py-3 text-base">Start free</Button></Link>
            <a href="#how"><Button variant="secondary" className="px-6 py-3 text-base">See how it works</Button></a>
          </div>
          <p className="mt-4 text-sm text-slate-400">10 free analyses a month. No credit card.</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight text-navy-900">The enquiry inbox is a sales job nobody has time for</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[['Reading between the lines', 'Working out what the customer wants, what they can spend and how soon.'], ['Deciding who is serious', 'Spending the same effort on a tyre-kicker as on a ready buyer.'], ['Writing and chasing', 'Drafting a thoughtful reply, then remembering to follow up.']].map(([t, d]) => (
            <Card key={t}><h3 className="font-semibold text-navy-900">{t}</h3><p className="mt-2 text-sm text-slate-600">{d}</p></Card>
          ))}
        </div>
      </section>

      <section id="how" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center text-3xl font-semibold tracking-tight text-navy-900">How it works</h2>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.t} className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-sm font-semibold text-white">{i + 1}</span>
                <h3 className="mt-4 font-semibold text-navy-900">{s.t}</h3>
                <p className="mt-2 text-sm text-slate-600">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight text-navy-900">Built for small agency sales</h2>
        <div className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.t}><h3 className="font-semibold text-navy-900">{f.t}</h3><p className="mt-2 text-sm text-slate-600">{f.d}</p></div>
          ))}
        </div>
      </section>

      <section id="pricing" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="mb-12 text-center text-3xl font-semibold tracking-tight text-navy-900">Simple pricing</h2>
          <PricingCards />
          <PaidNote />
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight text-navy-900">Questions</h2>
        <div className="mt-10 divide-y divide-slate-200">
          {faqs.map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="cursor-pointer list-none font-medium text-navy-900">{f.q}<span className="float-right text-slate-400 group-open:rotate-45">+</span></summary>
              <p className="mt-2 text-sm text-slate-600">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="bg-navy-900 py-16 text-center text-white">
        <h2 className="text-3xl font-semibold tracking-tight">Score your next enquiry in under a minute</h2>
        <Link to="/register" className="mt-8 inline-block"><Button className="px-6 py-3 text-base">Start free</Button></Link>
      </section>
    </>
  );
}

export function Pricing() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20">
      <h1 className="text-center text-4xl font-semibold tracking-tight text-navy-900">Pricing</h1>
      <p className="mx-auto mt-4 max-w-xl text-center text-slate-600">Start free. Upgrade when LeadPilot saves you more time than it costs.</p>
      <div className="mt-12"><PricingCards /></div>
      <PaidNote />
    </section>
  );
}
