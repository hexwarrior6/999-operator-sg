import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { GET, POST } from '../app/api/voice/route';
import { createShift, reduceShift } from '../game/shift';
import { voiceCommand } from '../game/voice-commands';
import { openLiveCall, prepareLiveMicrophone } from './live-call';
import { audioFormat, decodeOutput, encodeInput } from './voice-audio';

test('voice answers a queued call, requires learned location, and dispatches through the reducer', () => {
  const started = reduceShift(createShift(), { type: 'start' });
  const spoken = voiceCommand(started, 'Answer F 101.');
  ok(spoken && 'command' in spoken);
  let shift = reduceShift(started, spoken.command);
  equal(shift.incidents[0].call, 'active');
  equal(voiceCommand(shift, 'Could you tell me where you are?'), undefined);
  equal(voiceCommand(shift, 'Send me the street name.'), undefined);
  equal(voiceCommand(shift, 'Do not dispatch the ambulance.'), undefined);
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06.'), { error: 'Confirm the caller’s location before dispatching.' });

  const invalidFact = reduceShift(shift, { type: 'ask', id: 'F-101', question: 'hidden-fact' });
  equal(invalidFact, shift);
  shift = reduceShift(shift, { type: 'ask', id: 'F-101', question: 'location' });
  ok(shift.incidents[0].located);
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06 and M-03.'), { error: 'Say one unit ID or one vehicle type per dispatch.' });
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06 to M-102.'), { error: 'No open incident M-102.' });
  const dispatch = voiceCommand(shift, 'Dispatch F-06 to F-101.');
  ok(dispatch && 'command' in dispatch);
  shift = reduceShift(shift, dispatch.command);
  equal(shift.units.find(unit => unit.id === 'F-06')?.status, 'en_route');

  const ambulance = voiceCommand(shift, 'Send an ambulance to the scene.');
  ok(ambulance && 'command' in ambulance && ambulance.command.type === 'dispatch');
  const { unitId } = ambulance.command;
  equal(shift.units.find(unit => unit.id === unitId)?.type, 'ambulance');
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06.'), { error: 'Unit F-06 is unavailable.' });
  const hangup = voiceCommand(shift, 'Hang up.');
  ok(hangup && 'command' in hangup);
  equal(reduceShift(shift, hangup.command).incidents[0].call, 'ended');
});

test('the server signs a scenario-scoped live connection and transcribes a recording through ElevenLabs', async t => {
  const names = ['ELEVENLABS_API_KEY', 'ELEVENLABS_AGENT_ID'] as const;
  const original = names.map(name => process.env[name]);
  t.after(() => names.forEach((name, index) => {
    if (original[index] === undefined) delete process.env[name];
    else process.env[name] = original[index];
  }));
  names.forEach(name => { delete process.env[name]; });
  deepStrictEqual(await GET().json(), { available: false });

  process.env.ELEVENLABS_API_KEY = 'test-api-key';
  process.env.ELEVENLABS_AGENT_ID = 'test-agent';
  const providerCalls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: URL, init: RequestInit) => {
    equal(new Headers(init.headers).get('xi-api-key'), 'test-api-key');
    providerCalls.push(input.pathname);
    if (input.pathname.endsWith('get-signed-url')) {
      equal(input.searchParams.get('agent_id'), 'test-agent');
      return Response.json({ signed_url: 'wss://api.elevenlabs.io/v1/convai/conversation?token=fake' });
    }
    const form = init.body as FormData;
    equal(form.get('model_id'), 'scribe_v2');
    ok(form.get('file') instanceof File);
    return Response.json({ text: '  Answer call.  ' });
  });

  const signed = await POST(new Request('http://localhost/api/voice', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ incidentId: 'F-101' }),
  }));
  equal(signed.status, 200);
  equal(signed.headers.get('cache-control'), 'no-store');
  const info = await signed.json();
  ok(info.signedUrl.startsWith('wss://api.elevenlabs.io/'));
  deepStrictEqual(info.factIds, ['location', 'smoke', 'breathing']);
  ok(info.prompt.includes('record_fact'));
  equal(JSON.stringify(info).includes('test-api-key'), false);
  equal(JSON.stringify(info).includes('requiredUnits'), false);

  const form = new FormData();
  form.append('audio', new File(['test'], 'command.webm', { type: 'audio/webm' }));
  const transcribed = await POST(new Request('http://localhost/api/voice', { method: 'POST', body: form }));
  deepStrictEqual(await transcribed.json(), { text: 'Answer call.' });
  deepStrictEqual(providerCalls, ['/v1/convai/conversation/get-signed-url', '/v1/speech-to-text']);
});

test('audio encoding supports the live PCM and μ-law formats', () => {
  const samples = Float32Array.from([-0.5, 0, 0.5]);
  for (const name of ['pcm_16000', 'ulaw_8000']) {
    const format = audioFormat(name);
    const decoded = decodeOutput(encodeInput(samples, format.rate, format), format);
    equal(decoded.rate, format.rate);
    equal(decoded.samples.length, samples.length);
    decoded.samples.forEach((sample, index) => ok(Math.abs(sample - samples[index]) < 0.025));
  }
});

test('live socket streams microphone frames and accepts only the current caller’s fact tool', async t => {
  const sent: Record<string, unknown>[] = [];
  const transcripts: string[] = [];
  const learned: string[] = [];
  const drafts: string[] = [];
  const speaking: boolean[] = [];
  const failures: string[] = [];
  let microphoneStopped = false;
  let socket: FakeSocket | undefined;
  let processor: FakeWorklet | undefined;
  let connected = false;
  let moduleLoads = 0;
  let signingStarted = false;
  let audioStops = 0;
  type FakeStream = { getTracks(): { stop(): void }[] };
  let grantMicrophone: (stream: FakeStream) => void = () => {};
  const microphone = new Promise<FakeStream>(resolve => { grantMicrophone = resolve; });

  class FakeSocket extends EventTarget {
    static OPEN = 1;
    static CLOSING = 2;
    readyState = FakeSocket.OPEN;
    bufferedAmount = 0;
    constructor() {
      super();
      socket = this;
    }
    send(data: string) { sent.push(JSON.parse(data)); }
    close() { this.readyState = FakeSocket.CLOSING; }
    receive(data: object) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
  }

  class FakeWorklet {
    port = { onmessage: (_event: { data: Float32Array }) => {}, close() {} };
    constructor() { processor = this; }
    connect() {}
    disconnect() {}
  }

  const globals = {
    WebSocket: FakeSocket,
    AudioWorkletNode: FakeWorklet,
    navigator: { mediaDevices: { getUserMedia: () => microphone } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.mock.method(globalThis, 'fetch', async () => {
    signingStarted = true;
    return Response.json({
      signedUrl: 'wss://api.elevenlabs.io/v1/convai/conversation',
      prompt: 'Caller only', firstMessage: 'Hello?', factIds: ['location'], voiceId: 'test-voice',
    });
  });
  const context = {
    currentTime: 0,
    sampleRate: 16000,
    audioWorklet: { async addModule() { moduleLoads++; } },
    createMediaStreamSource: () => ({ connect: (target: FakeWorklet) => target, disconnect() {} }),
    createBuffer: () => ({ copyToChannel() {}, duration: 0.25 }),
    createBufferSource: () => ({ connect() {}, start() {}, stop() { audioStops++; }, disconnect() {} }),
  } as unknown as AudioContext;
  await prepareLiveMicrophone(context);
  const { close, allowInterrupt } = openLiveCall(context, 'F-101', false, {
    connected() { connected = true; },
    transcript: (speaker, text) => transcripts.push(`${speaker}: ${text}`),
    callerDraft: text => drafts.push(text),
    callerSpeaking: value => speaking.push(value),
    learn: id => learned.push(id),
    failed: message => failures.push(message),
  });
  t.after(close);
  equal(signingStarted, true);
  equal(Boolean(socket), false);
  grantMicrophone({ getTracks: () => [{ stop() { microphoneStopped = true; } }] });
  await new Promise<void>(resolve => setImmediate(resolve));
  equal(moduleLoads, 1);
  if (!socket) throw new Error('Expected a live socket.');
  socket.dispatchEvent(new Event('open'));
  equal(sent[0].type, 'conversation_initiation_client_data');
  deepStrictEqual((sent[0].conversation_config_override as Record<string, unknown>).tts, { voice_id: 'test-voice' });
  socket.receive({ type: 'conversation_initiation_metadata' });
  ok(connected && processor);
  processor.port.onmessage({ data: Float32Array.from([0.5, 0, -0.5]) });
  equal(typeof sent[1].user_audio_chunk, 'string');

  socket.receive({ type: 'user_transcript', user_transcription_event: { user_transcript: 'Where are you?' } });
  socket.receive({ type: 'agent_chat_response_part', text_response_part: { type: 'start', response_id: 'turn1', text: '' } });
  socket.receive({ type: 'agent_chat_response_part', text_response_part: { type: 'delta', response_id: 'turn1', text: 'At ' } });
  socket.receive({ type: 'agent_chat_response_part', text_response_part: { type: 'delta', response_id: 'turn1', text: 'Maple Court.' } });
  deepStrictEqual(drafts, ['', 'At ', 'At Maple Court.']);
  socket.receive({ type: 'agent_response', agent_response_event: { agent_response: 'At Maple Court.' } });
  deepStrictEqual(transcripts, ['operator: Where are you?', 'caller: At Maple Court.']);
  for (const [toolName, factId] of [['record_fact', 'location'], ['record_fact', 'hidden'], ['dispatch', 'location']]) {
    socket.receive({ type: 'client_tool_call', client_tool_call: {
      tool_name: toolName, tool_call_id: `${toolName}:${factId}`, parameters: { fact_id: factId },
    } });
  }
  deepStrictEqual(learned, ['location']);
  deepStrictEqual(sent.slice(2).map(event => event.is_error), [false, true, true]);

  socket.receive({ type: 'audio', audio_event: { audio_base_64: 'AAABAA==' } });
  deepStrictEqual(speaking, [true]);
  processor.port.onmessage({ data: Float32Array.from([0.5, 0, -0.5]) });
  const protectedAudio = sent.at(-1)?.user_audio_chunk;
  equal(Buffer.from(String(protectedAudio), 'base64').every(byte => byte === 0), true);
  socket.receive({ type: 'interruption' });
  equal(audioStops, 0);
  allowInterrupt();
  processor.port.onmessage({ data: Float32Array.from([0.5, 0, -0.5]) });
  const intentionalAudio = sent.at(-1)?.user_audio_chunk;
  equal(Buffer.from(String(intentionalAudio), 'base64').some(byte => byte !== 0), true);
  socket.receive({ type: 'interruption' });
  equal(audioStops, 1);
  deepStrictEqual(speaking, [true, false]);
  close();
  ok(microphoneStopped);
  equal(socket.readyState, FakeSocket.CLOSING);
  deepStrictEqual(failures, []);
});
