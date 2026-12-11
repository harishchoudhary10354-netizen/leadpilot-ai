import type { ZodType } from 'zod';

export class AiError extends Error {
  constructor(public code: 'rate_limited' | 'unavailable' | 'invalid_output' | 'timeout', message: string) {
    super(message);
  }
}

export interface LlmClient {
  /** Returns the parsed+validated JSON object, or throws AiError. */
  json<T>(opts: { system: string; user: string; schema: ZodType<T>; maxTokens?: number }): Promise<T>;
  readonly model: string;
}

interface GroqOpts {
  apiKey: string;
  model: string;
  maxTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

const URL = 'https://api.groq.com/openai/v1/chat/completions';

export function createGroqClient(o: GroqOpts): LlmClient {
  const f = o.fetchImpl ?? fetch;

  async function call(system: string, user: string, maxTokens: number): Promise<string> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), o.timeoutMs);
    try {
      const res = await f(URL, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${o.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: o.model,
          temperature: 0.3,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
      if (res.status === 429) throw new AiError('rate_limited', 'AI provider rate limit reached. Try again shortly.');
      if (!res.ok) throw new AiError('unavailable', `AI provider error (${res.status}).`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new AiError('invalid_output', 'AI returned an empty response.');
      return content;
    } catch (e) {
      if (e instanceof AiError) throw e;
      if ((e as Error).name === 'AbortError') throw new AiError('timeout', 'AI request timed out.');
      throw new AiError('unavailable', 'Could not reach AI provider.');
    } finally {
      clearTimeout(t);
    }
  }

  return {
    model: o.model,
    async json({ system, user, schema, maxTokens }) {
      // One retry on invalid output; provider errors are not retried (cost control).
      for (let attempt = 0; attempt < 2; attempt++) {
        const text = await call(system, user, maxTokens ?? o.maxTokens);
        try {
          const parsed = schema.safeParse(JSON.parse(text));
          if (parsed.success) return parsed.data;
        } catch {
          /* fallthrough to retry */
        }
      }
      throw new AiError('invalid_output', 'AI returned data in an unexpected format. Please retry.');
    },
  };
}
