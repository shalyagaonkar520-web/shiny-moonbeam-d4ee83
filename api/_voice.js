// Telegram voice notes to text, with Sarvam (SARVAM_API_KEY): made for Indian
// languages, and it writes spoken numbers as digits. Hotel and dish names of
// the day are sent along so they are heard correctly; nothing about customers.

const URL = 'https://api.sarvam.ai/speech-to-text';
export const MAX_SECONDS = 30; // Sarvam's limit for an immediate answer

const fail = (code, message) => Object.assign(new Error(message), { code });

/** Kannada and Hindi digits as 0-9, so amounts can be read. */
export const plainDigits = (s) => String(s || '').replace(/[\u0CE6-\u0CEF]/g, (c) => c.charCodeAt(0) - 0x0ce6).replace(/[\u0966-\u096F]/g, (c) => c.charCodeAt(0) - 0x0966);
export const isKannada = (s) => /[\u0C80-\u0CFF]/.test(String(s || ''));

export async function hear(audio, { names = [], key = process.env.SARVAM_API_KEY, fetchFn = fetch } = {}) {
  if (!key) throw fail('NO_KEY', 'SARVAM_API_KEY is not set');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/ogg' }), 'voice.ogg');
  form.append('model', 'saaras:v4');
  form.append('mode', 'codemix');
  form.append('language_code', 'kn-IN');
  const terms = [...new Set(names.map((n) => String(n).slice(0, 64)).filter(Boolean))].slice(0, 50);
  if (terms.length) form.append('keyterms', JSON.stringify(terms));
  const r = await fetchFn(URL, { method: 'POST', headers: { 'api-subscription-key': key.trim().replace(/^["']|["']$/g, '') }, body: form, signal: AbortSignal.timeout(25000) });
  if (r.status === 401 || r.status === 403) throw fail('BAD_KEY', 'Sarvam refused the key');
  if (r.status === 402) throw fail('NO_CREDIT', 'Sarvam has no credit left');
  if (!r.ok) throw fail('FAILED', `sarvam ${r.status} ${(await r.text()).slice(0, 200)}`);
  return plainDigits((await r.json()).transcript).trim();
}
