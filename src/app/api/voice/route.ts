import { callerContext } from '../../../ai/caller-context';
import { scenarios } from '../../../data/shift-one';

const providerOrigin = 'https://api.elevenlabs.io';
const maxAudioBytes = 2_000_000;

function config() {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  const agentId = process.env.ELEVENLABS_AGENT_ID?.trim();
  return key && agentId ? { key, agentId } : undefined;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export function GET() {
  return json({ available: Boolean(config()) });
}

export async function POST(request: Request) {
  const credentials = config();
  if (!credentials) return json({ error: 'Live voice is not configured on this server.' }, 503);
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return json({ error: 'Use the dispatch console to start voice.' }, 403);
  const type = request.headers.get('content-type') ?? '';
  const size = Number(request.headers.get('content-length'));
  if (size > maxAudioBytes + 4096) return json({ error: 'The recording is too large.' }, 413);
  const headers = { 'xi-api-key': credentials.key };
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);

  try {
    if (type.startsWith('application/json')) {
      if (size > 4096) return json({ error: 'Invalid call request.' }, 413);
      const input = await request.json().catch(() => null);
      const radio = input?.channel === 'radio';
      const scenario = scenarios.find(({ id }) => id === input?.incidentId);
      if (!radio && !scenario) return json({ error: 'Unknown call.' }, 400);
      const url = new URL('/v1/convai/conversation/get-signed-url', providerOrigin);
      url.searchParams.set('agent_id', (radio && process.env.ELEVENLABS_RADIO_AGENT_ID?.trim()) || credentials.agentId);
      const branchId = process.env.ELEVENLABS_CALLER_BRANCH_ID?.trim();
      if (!radio && branchId) url.searchParams.set('branch_id', branchId);
      const response = await fetch(url, { headers, signal, cache: 'no-store' });
      if (!response.ok) return json({ error: 'ElevenLabs could not authorize the call. Check the API key and Agent ID.' }, 502);
      const data = await response.json();
      const signed = new URL(data.signed_url);
      if (signed.origin !== 'wss://api.elevenlabs.io' || signed.pathname !== '/v1/convai/conversation') {
        return json({ error: 'ElevenLabs returned an unexpected connection URL.' }, 502);
      }
      if (!scenario || radio) return json({ signedUrl: signed.href });
      return json({
        signedUrl: signed.href,
        ...callerContext(scenario, input.resuming === true, process.env.ELEVENLABS_EXPRESSIVE_MODE === 'true'),
      });
    }

    if (type.startsWith('multipart/form-data')) {
      const incoming = await request.formData().catch(() => undefined);
      const audio = incoming?.get('audio');
      if (!(audio instanceof File) || !audio.type.startsWith('audio/') || !audio.size || audio.size > maxAudioBytes) {
        return json({ error: 'Record a short microphone command.' }, 400);
      }
      const form = new FormData();
      form.append('file', audio);
      form.append('model_id', 'scribe_v2');
      form.append('tag_audio_events', 'false');
      const response = await fetch(new URL('/v1/speech-to-text', providerOrigin), { method: 'POST', headers, body: form, signal, cache: 'no-store' });
      if (!response.ok) return json({ error: 'ElevenLabs could not transcribe the command. Check speech-to-text access.' }, 502);
      const data = await response.json();
      return json({ text: typeof data.text === 'string' ? data.text.trim() : '' });
    }

    return json({ error: 'Unsupported voice request.' }, 415);
  } catch {
    return json({ error: 'Could not reach the voice provider. Try again.' }, 502);
  }
}
