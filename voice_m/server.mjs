import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, 'public');
const port = Number(process.env.PORT || 4173);
const contentTypes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('Request is too large.');
  }
  return JSON.parse(raw || '{}');
}

async function providerRequest(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(45_000) });
  if (!response.ok) {
    const raw = await response.text();
    let detail = raw;
    try {
      const parsed = JSON.parse(raw);
      detail = parsed.detail || parsed.message || parsed.error?.message || parsed.error || raw;
    } catch { /* keep the provider's plain-text error */ }
    throw new Error(`${response.status}: ${String(detail).slice(0, 360)}`);
  }
  return response;
}

async function handleApi(req, res, url) {
  try {
    const body = await readJson(req);
    const { provider, apiKey, agentId } = body;
    if (!['elevenlabs', 'inworld'].includes(provider)) return sendJson(res, 400, { error: 'Choose ElevenLabs or InWorld.' });
    if (typeof apiKey !== 'string' || !apiKey.trim()) return sendJson(res, 400, { error: 'Add an API key in Provider settings first.' });

    if (url.pathname === '/api/conversation/signed-url') {
      if (provider !== 'elevenlabs') return sendJson(res, 400, { error: 'Live conversations require ElevenLabs.' });
      if (typeof agentId !== 'string' || !/^[A-Za-z0-9_-]{3,120}$/.test(agentId.trim())) {
        return sendJson(res, 400, { error: 'Enter a valid ElevenLabs Agent ID.' });
      }
      const signedUrl = new URL('https://api.elevenlabs.io/v1/convai/conversation/get-signed-url');
      signedUrl.searchParams.set('agent_id', agentId.trim());
      const response = await providerRequest(signedUrl, { headers: { 'xi-api-key': apiKey.trim() } });
      const data = await response.json();
      if (typeof data.signed_url !== 'string' || !data.signed_url.startsWith('wss://api.elevenlabs.io/')) {
        throw new Error('ElevenLabs did not return a valid conversation URL.');
      }
      return sendJson(res, 200, { signedUrl: data.signed_url });
    }

    if (url.pathname === '/api/voices') {
      if (provider === 'elevenlabs') {
        const response = await providerRequest('https://api.elevenlabs.io/v1/voices?page_size=100', {
          headers: { 'xi-api-key': apiKey.trim() }
        });
        const data = await response.json();
        return sendJson(res, 200, { voices: (data.voices || []).map(v => ({ id: v.voice_id, name: v.name, labels: v.labels || {} })) });
      }
      const target = new URL('https://api.inworld.ai/voices/v1/voices?pageSize=100&orderBy=display_name%20asc');
      const response = await providerRequest(target, { headers: { authorization: `Basic ${apiKey.trim()}` } });
      const data = await response.json();
      return sendJson(res, 200, { voices: (data.voices || []).map(v => ({ id: v.voiceId, name: v.displayName || v.voiceId, labels: { language: v.languageCode || v.langCode || '', age: v.ageGroup || '', gender: v.gender || '', description: v.description || '' } })) });
    }

    if (url.pathname === '/api/generate') {
      const { voiceId, text, model, settings = {} } = body;
      if (typeof voiceId !== 'string' || !voiceId.trim()) return sendJson(res, 400, { error: 'Pick a voice or enter a voice ID.' });
      if (typeof text !== 'string' || !text.trim()) return sendJson(res, 400, { error: 'Add a caller line to generate.' });
      const started = performance.now();

      if (provider === 'elevenlabs') {
        const endpoint = new URL(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId.trim())}`);
        endpoint.searchParams.set('output_format', 'mp3_44100_128');
        const voiceSettings = {
          stability: Number(settings.stability ?? 0.55),
          similarity_boost: Number(settings.similarity ?? 0.75),
          style: Number(settings.style ?? 0),
          ...(model === 'eleven_v3' ? {} : { use_speaker_boost: true })
        };
        if (['eleven_v4', 'eleven_v4_turbo', 'eleven_multilingual_v2', 'eleven_flash_v2_5'].includes(model || 'eleven_v4')) {
          voiceSettings.speed = Math.min(1.2, Math.max(0.7, Number(settings.speed ?? 1)));
        }
        const response = await providerRequest(endpoint, {
          method: 'POST',
          headers: { 'xi-api-key': apiKey.trim(), 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({
            text: text.trim(),
            model_id: model || 'eleven_v3',
            voice_settings: voiceSettings
          })
        });
        const audio = Buffer.from(await response.arrayBuffer());
        return sendJson(res, 200, { audio: audio.toString('base64'), mimeType: 'audio/mpeg', elapsedMs: Math.round(performance.now() - started), characters: text.length, model });
      }

      const response = await providerRequest('https://api.inworld.ai/tts/v1/voice', {
        method: 'POST',
        headers: { authorization: `Basic ${apiKey.trim()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          voiceId: voiceId.trim(),
          modelId: model || 'inworld-tts-2',
          ...(settings.language ? { language: settings.language } : {}),
          speakingRate: Number(settings.speed ?? 1),
          deliveryMode: settings.deliveryMode || 'CREATIVE',
          audioConfig: { audioEncoding: 'MP3' }
        })
      });
      const data = await response.json();
      return sendJson(res, 200, { audio: data.audioContent, mimeType: 'audio/mpeg', elapsedMs: Math.round(performance.now() - started), characters: data.usage?.processedCharactersCount ?? text.length, model: data.usage?.modelId || model });
    }

    return sendJson(res, 404, { error: 'Unknown API route.' });
  } catch (error) {
    const message = error?.name === 'TimeoutError' ? 'The provider took too long to respond. Try again.' : (error?.message || 'Request failed.');
    return sendJson(res, 502, { error: message });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'POST' && ['/api/voices', '/api/generate', '/api/conversation/signed-url'].includes(url.pathname)) {
    await handleApi(req, res, url);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD, POST' });
    res.end('Method not allowed');
    return;
  }
  const relative = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const target = path.resolve(publicDir, `.${relative}`);
  if (!target.startsWith(publicDir + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const content = await readFile(target);
    res.writeHead(200, { 'content-type': contentTypes[path.extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Caller Lab is ready at http://127.0.0.1:${port}`);
});
