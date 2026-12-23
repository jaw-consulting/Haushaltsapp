/**
 * KI-Sprachsteuerung (spec 27), nur für Haushalte mit «Ultra». Zugang zur KI über das Netlify AI Gateway: Netlify setzt
 * ANTHROPIC_API_KEY und ANTHROPIC_BASE_URL selbst, im Repo steht kein Schlüssel. Abgerechnet wird über das Netlify-Guthaben.
 * Text und Listen werden weder protokolliert noch gespeichert.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';

import { cleanResult } from '../../src/lib/voice/clean';
import { fromLists, parseRequest, SCHEMA, SCHEMA_LISTS, SYSTEM, SYSTEM_LISTS, userMessage } from '../voice-ai';

/** Jamal 2026-12-23: stärkste KI. Nach den ersten Befehlen im Monat (voice_limits in der Datenbank) die günstige, damit das Abo die Kosten deckt. */
const MODELS: Record<string, string> = { best: process.env.VOICE_MODEL || 'claude-opus-5-6', light: 'claude-haiku-5-5' };

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default async (req: Request) => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const auth = req.headers.get('authorization') ?? '';
  if (!/^Bearer .{20,}/.test(auth)) return reply(401, { error: 'login' });
  if (!url || !key || !process.env.ANTHROPIC_BASE_URL) return reply(503, { error: 'not_configured' });

  const input = parseRequest(await req.json().catch(() => null));
  if (!input) return reply(400, { error: 'bad_request' });

  // Login, Mitgliedschaft, Ultra und Monatsgrenze prüft die Datenbank
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth } } });
  const { data: allowed, error } = await supabase.rpc('use_voice', { p_household_id: input.household });
  if (error) return reply(403, { error: 'ultra_required' });
  const model = MODELS[allowed as string];
  if (!model) return reply(allowed === 'limit' ? 429 : 402, { error: allowed });

  const light = allowed === 'light';
  try {
    const message = await new Anthropic({ timeout: 25_000, maxRetries: 1 }).messages.create({
      model,
      max_tokens: 8000,
      system: light ? SYSTEM + SYSTEM_LISTS : SYSTEM,
      messages: [{ role: 'user', content: userMessage(input) }],
      // Live-Test 2026-12-23: Die günstige KI verwechselt mit wenig Nachdenken Notizen, Ämtli und Erledigtes. Opus nicht.
      output_config: { effort: light ? 'high' : 'low', format: { type: 'json_schema', schema: light ? SCHEMA_LISTS : SCHEMA } },
    });
    // Für die Kostenrechnung: nur Zahlen
    console.log('voice:', model, message.usage.input_tokens, message.usage.output_tokens);
    if (message.stop_reason !== 'end_turn') {
      console.error('voice: stop_reason', message.stop_reason);
      return reply(502, { error: 'ai' });
    }
    const text = message.content.filter((b) => b.type === 'text').at(-1)?.text ?? '';
    return reply(200, cleanResult(light ? fromLists(JSON.parse(text)) : JSON.parse(text), input.context));
  } catch (e) {
    // Nur die Art des Fehlers, nie den Inhalt
    console.error('voice:', e instanceof Anthropic.APIError ? `API ${e.status}` : e instanceof Error ? e.name : 'unbekannt');
    return reply(502, { error: 'ai' });
  }
};

export const config: Config = {
  path: '/api/voice',
  method: 'POST',
  rateLimit: { windowSize: 60, windowLimit: 20, aggregateBy: ['ip', 'domain'] },
};
