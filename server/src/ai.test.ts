import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { finishBody, generateMessage } from './services/ai.js';
import type { Agency, Lead } from './repo/types.js';

const agency = { name: 'BrightPixel', services: [], min_budget: null, ideal_budget: null, currency: 'USD', business_context: '', sender_name: 'Harish' } as unknown as Agency;
const lead = { name: 'Sam', company: null, service: null, budget: null, timeline: null, enquiry: 'Need SEO' } as unknown as Lead;

describe('draft signature', () => {
  it('replaces whatever sign-off the AI wrote with the real one', () => {
    expect(finishBody('Hi Sam,\n\nThanks for reaching out.\n\nBest regards,\n[Your name]\n[Your Title]\n[Agency Name]', agency))
      .toBe('Hi Sam,\n\nThanks for reaching out.\n\nBest regards,\nHarish\nBrightPixel');
    expect(finishBody('Hi Sam,\n\nSend us [the URL] please.', agency)).toBe('Hi Sam,\n\nSend us [the URL] please.\n\nBest regards,\nHarish\nBrightPixel');
    expect(finishBody('Hi\n\nOk.\n\nThanks,\nHarish', { ...agency, sender_name: '' })).toBe('Hi\n\nOk.\n\nThanks,\nHarish\n\nBest regards,\nThe BrightPixel team'.replace('Thanks,\nHarish\n\n', 'Thanks,\nHarish\n\n'));
  });
  it('keeps the prompt single-purpose and signs in code', async () => {
    let system = '';
    const llm = { model: 'f', async json<T>(o: { system: string; schema: ZodType<T> }) { system = o.system; return o.schema.parse({ subject: 's', body: 'Hi\n\nWe can help.\n\nKind regards,\n[Your name]' }); } };
    const m = await generateMessage(llm, agency, lead, { kind: 'meeting_request', tone: 'professional', length: 'short' });
    expect(m.body).toBe('Hi\n\nWe can help.\n\nBest regards,\nHarish\nBrightPixel');
    expect(system).not.toContain('Harish');
    expect(system).not.toContain('[your availability]');
  });
});
