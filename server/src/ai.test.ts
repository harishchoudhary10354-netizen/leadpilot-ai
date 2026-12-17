import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { generateMessage, stripPlaceholderLines } from './services/ai.js';
import type { Agency, Lead } from './repo/types.js';

const agency = { name: 'BrightPixel', services: [], min_budget: null, ideal_budget: null, currency: 'USD', business_context: '', sender_name: 'Harish' } as unknown as Agency;
const lead = { name: 'Sam', company: null, service: null, budget: null, timeline: null, enquiry: 'Need SEO' } as unknown as Lead;

describe('draft signature', () => {
  it('removes leftover placeholder lines', () => {
    expect(stripPlaceholderLines('Hi Sam,\n\nThanks!\n\nBest regards,\n[Your name]\n[Your Title]\n[Agency Name]'))
      .toBe('Hi Sam,\n\nThanks!\n\nBest regards,');
    expect(stripPlaceholderLines('Send us [the URL] please')).toBe('Send us [the URL] please');
  });
  it('tells the AI to sign with the real name and agency', async () => {
    let system = '';
    const llm = { model: 'f', async json<T>(o: { system: string; schema: ZodType<T> }) { system = o.system; return o.schema.parse({ subject: 's', body: 'Hi\n\nBest regards,\nHarish\nBrightPixel\n[Your Title]' }); } };
    const m = await generateMessage(llm, agency, lead, { kind: 'initial_professional', tone: 'professional', length: 'short' });
    expect(system).toContain('Harish\nBrightPixel');
    expect(m.body).toBe('Hi\n\nBest regards,\nHarish\nBrightPixel');
    await generateMessage(llm, { ...agency, sender_name: '' }, lead, { kind: 'meeting_request', tone: 'professional', length: 'short' });
    expect(system).toContain('The BrightPixel team');
    expect(system).not.toContain('[your availability]');
  });
});
