import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { GET, POST } from '../app/api/voice/route';
import { scenarios } from '../data/shift-one';
import { createShift, reduceShift } from '../game/shift';
import { crewFollowup, dispatchReadback } from '../game/crew-radio';
import { parseRadioOrder, radioContext, validateRadioOrder } from '../game/radio-orders';
import { radioOrder, voiceCommand } from '../game/voice-commands';
import { createCallerCaptions } from './caller-captions';
import { callerContext } from './caller-context';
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
  shift = reduceShift(shift, { type: 'ask', id: 'F-101', question: 'area' });
  deepStrictEqual(voiceCommand(shift, 'Control, F-06, go to Point A.'), { error: 'Confirm the caller’s location before dispatching.' });
  shift = reduceShift(shift, { type: 'ask', id: 'F-101', question: 'landmark' });
  shift = reduceShift(shift, { type: 'ask', id: 'F-101', question: 'location' });
  ok(shift.incidents[0].located);
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06 and M-03.'), { error: 'Say one unit ID or one vehicle type per dispatch.' });
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06 to M-102.'), { error: 'No open incident M-102.' });
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06 to F-101.'), { command: { type: 'dispatch', id: 'F-101', unitId: 'F-06' } });
  deepStrictEqual(voiceCommand(shift, 'Control, F-06, go to Point D.'), { error: 'No open incident at Point D.' });
  deepStrictEqual(voiceCommand(shift, 'Central fire station, send a fire engine to Point Alpha.'), { command: { type: 'dispatch', id: 'F-101', unitId: 'F-06' } });
  const fireEngine = shift.units.find(unit => unit.id === 'F-06');
  ok(fireEngine);
  const fireOrder = { command: { type: 'dispatch', id: 'F-101', unitId: 'F-06' } };
  deepStrictEqual(voiceCommand(shift, radioOrder(fireEngine, 'F-101')), fireOrder);
  deepStrictEqual(voiceCommand(shift, 'F zero six respond to Maple Court east lobby. Bring your fire crew.'), fireOrder);
  deepStrictEqual(voiceCommand(shift, 'Central fire station, send a fire crew to Maple Court east lobby.'), fireOrder);
  for (const order of [
    'F06 responds to point A',
    'Dispatch Control, could F zero six make your way to site Alpha?',
    'We need the fire crew at Maple Court.',
    'F-06 to A.',
    'Eff oh six, head over to Point Alpha, that is Point A.',
    'Can we get a fire engine to Point A?',
  ]) deepStrictEqual(voiceCommand(shift, order), fireOrder, order);
  for (const question of [
    'Is F06 responding to point A?',
    'F-06 already responds to Point A.',
    'Please do not send F-06 to Point A.',
  ]) equal(voiceCommand(shift, question), undefined, question);
  deepStrictEqual(voiceCommand(shift, 'F06, head to Point A or Point B.'), { error: 'Give one destination per dispatch.' });
  deepStrictEqual(voiceCommand(shift, 'F-06, respond to Point A. Bring your medical crew.'), { error: 'Unit F-06 is a fire engine. Give one matching crew per order.' });
  const dispatch = voiceCommand(shift, 'Control, F-06, go to Point A.');
  ok(dispatch && 'command' in dispatch);
  shift = reduceShift(shift, dispatch.command);
  equal(shift.units.find(unit => unit.id === 'F-06')?.status, 'en_route');
  equal(dispatchReadback(fireEngine, 'F-101', 'F06 responds to point A').needsAccess, true);
  equal(dispatchReadback(fireEngine, 'F-101', radioOrder(fireEngine, 'F-101')).needsAccess, false);
  equal(crewFollowup(shift, 'F-06, use the lobby.', undefined, true)?.transmission.needsAccess, true);
  const access = crewFollowup(shift, 'F06, use the east lobby.', undefined, true);
  equal(access?.transmission.needsAccess, false);
  ok(access?.transmission.reply.includes('Maple Court east lobby'));
  ok(crewFollowup(shift, 'How far away are you?', 'F-06')?.transmission.reply.includes('seconds out'));
  equal(crewFollowup(shift, 'P-12, ETA?', 'F-06'), undefined);

  const ambulance = voiceCommand(shift, 'Send an ambulance to the scene.');
  ok(ambulance && 'command' in ambulance && ambulance.command.type === 'dispatch');
  const { unitId } = ambulance.command;
  equal(shift.units.find(unit => unit.id === unitId)?.type, 'ambulance');
  deepStrictEqual(voiceCommand(shift, 'Dispatch F-06.'), { error: 'Unit F-06 is unavailable.' });
  const hangup = voiceCommand(shift, 'Hang up.');
  ok(hangup && 'command' in hangup);
  equal(reduceShift(shift, hangup.command).incidents[0].call, 'ended');
});

test('crew agent orders are checked against the current simulation before dispatch', () => {
  let shift = reduceShift(createShift(), { type: 'start' });
  shift = reduceShift(shift, { type: 'answer', id: 'F-101' });
  const order = parseRadioOrder('{"action":"dispatch","incidentId":"F-101","unitId":"F-06"}');
  ok(order);
  equal(validateRadioOrder(shift, order).ok, false);
  equal('point' in radioContext(shift).incidents[0], false);
  equal(parseRadioOrder('{"action":"dispatch","incidentId":"F-101","unitId":"F-06","service":"fire"}'), undefined);
  equal(parseRadioOrder('{"action":"dispatch","incidentId":"F-101","unitId":["F-06","M-03"]}'), undefined);
  for (const question of ['area', 'landmark', 'location']) {
    shift = reduceShift(shift, { type: 'ask', id: 'F-101', question });
  }
  const accepted = validateRadioOrder(shift, order);
  ok(accepted.ok && accepted.command);
  shift = reduceShift(shift, accepted.command);
  equal(shift.units.find(unit => unit.id === 'F-06')?.status, 'en_route');
  equal(validateRadioOrder(shift, order).ok, false);
  const access = parseRadioOrder('{"action":"access","unitId":"F-06","access":"Maple Court east lobby"}');
  ok(access && validateRadioOrder(shift, access).ok);
});

test('the server signs a scenario-scoped live connection and transcribes a recording through ElevenLabs', async t => {
  const names = ['ELEVENLABS_API_KEY', 'ELEVENLABS_AGENT_ID', 'ELEVENLABS_RADIO_AGENT_ID',
    'ELEVENLABS_CALLER_BRANCH_ID', 'ELEVENLABS_EXPRESSIVE_MODE'] as const;
  const original = names.map(name => process.env[name]);
  t.after(() => names.forEach((name, index) => {
    if (original[index] === undefined) delete process.env[name];
    else process.env[name] = original[index];
  }));
  names.forEach(name => { delete process.env[name]; });
  deepStrictEqual(await GET().json(), { available: false });

  process.env.ELEVENLABS_API_KEY = 'test-api-key';
  process.env.ELEVENLABS_AGENT_ID = 'test-agent';
  process.env.ELEVENLABS_CALLER_BRANCH_ID = 'test-caller-branch';
  process.env.ELEVENLABS_EXPRESSIVE_MODE = 'true';
  const providerCalls: string[] = [];
  const signedBranches: (string | null)[] = [];
  t.mock.method(globalThis, 'fetch', async (input: URL, init: RequestInit) => {
    equal(new Headers(init.headers).get('xi-api-key'), 'test-api-key');
    providerCalls.push(input.pathname);
    if (input.pathname.endsWith('get-signed-url')) {
      equal(input.searchParams.get('agent_id'), 'test-agent');
      signedBranches.push(input.searchParams.get('branch_id'));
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
  deepStrictEqual(info.factIds, ['area', 'landmark', 'location', 'smoke', 'breathing']);
  deepStrictEqual(info.factPrerequisites, { landmark: 'area', location: 'landmark' });
  ok(info.prompt.includes('record_fact'));
  ok(info.firstMessage.startsWith('[out of breath] '));
  equal(JSON.stringify(info).includes('test-api-key'), false);
  equal(JSON.stringify(info).includes('requiredUnits'), false);

  const radio = await POST(new Request('http://localhost/api/voice', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'radio' }),
  }));
  equal(radio.status, 200);
  deepStrictEqual(await radio.json(), { signedUrl: 'wss://api.elevenlabs.io/v1/convai/conversation?token=fake' });
  deepStrictEqual(signedBranches, ['test-caller-branch', null]);

  const form = new FormData();
  form.append('audio', new File(['test'], 'command.webm', { type: 'audio/webm' }));
  const transcribed = await POST(new Request('http://localhost/api/voice', { method: 'POST', body: form }));
  deepStrictEqual(await transcribed.json(), { text: 'Answer call.' });
  deepStrictEqual(providerCalls, ['/v1/convai/conversation/get-signed-url', '/v1/convai/conversation/get-signed-url', '/v1/speech-to-text']);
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

test('caption previews grow word by word and commit only the complete line', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const drafts: string[] = [];
  const final: string[] = [];
  const captions = createCallerCaptions(text => drafts.push(text), text => final.push(text));
  captions.update('At Maple Court.', true);
  deepStrictEqual(drafts, ['At']);
  equal(final.length, 0);
  t.mock.timers.tick(125);
  deepStrictEqual(drafts, ['At', 'At Maple']);
  t.mock.timers.tick(125);
  deepStrictEqual(final, ['At Maple Court.']);
  equal(drafts.at(-1), '');
  const reduced = createCallerCaptions(text => drafts.push(text), text => final.push(text), () => true);
  reduced.update('A second line.', true);
  equal(final.at(-1), 'A second line.');
  equal(drafts.includes('A second line.'), false);
});

test('only expressive agents are prompted to use audio tags', () => {
  equal(callerContext(scenarios[0], false).prompt.includes('[anxious]'), false);
  equal(callerContext(scenarios[0], false, true).prompt.includes('[anxious]'), true);
  const openings = scenarios.map(scenario => callerContext(scenario, false, true).firstMessage);
  ok(openings[0].startsWith('[out of breath]'));
  ok(openings[1].startsWith('[quietly concerned]'));
  ok(openings[2].startsWith('[dry and impatient]'));
  equal(callerContext(scenarios[2], false).firstMessage.includes('['), false);
  equal(callerContext(scenarios[0], true, true).firstMessage, '');
});

test('live socket streams microphone frames and accepts only the current caller’s fact tool', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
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
  let radioActive = false;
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
      prompt: 'Caller only', firstMessage: 'Hello?', factIds: ['area', 'landmark', 'location'], factPrerequisites: { landmark: 'area', location: 'landmark' }, voiceId: 'test-voice',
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
    radioActive: () => radioActive,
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
  socket.receive({ type: 'agent_chat_response_part', text_response_part: { type: 'delta', response_id: 'turn1', text: 'the drop-off.' } });
  equal(drafts.at(-1), 'At');
  for (const text of [' functions', '.rec', 'ord_fact({fact_id:"landmark"', '})']) {
    socket.receive({ type: 'agent_chat_response_part', text_response_part: { type: 'delta', response_id: 'turn1', text } });
  }
  socket.receive({ type: 'agent_response', agent_response_event: {
    response_id: 'turn1', agent_response: '[anxious] Hang on. The sign is partly covered. functions.record_fact({fact_id:"landmark"})',
  } });
  socket.receive({ type: 'agent_response', agent_response_event: {
    response_id: 'duplicate', agent_response: 'Hang on! The sign is partly covered.',
  } });
  for (let word = 0; word < 8; word++) t.mock.timers.tick(125);
  ok(drafts.includes('Hang on. The'));
  equal(drafts.some(text => /anxious|functions/.test(text)), false);
  deepStrictEqual(transcripts, ['operator: Where are you?', 'caller: Hang on. The sign is partly covered.']);
  deepStrictEqual(learned, []);
  const liveSocket = socket;
  const disclose = (factId: string, toolName = 'record_fact') => liveSocket.receive({
    type: 'client_tool_call', client_tool_call: {
      tool_name: toolName, tool_call_id: `${toolName}:${factId}`, parameters: { fact_id: factId },
    },
  });
  disclose('location');
  disclose('area');
  disclose('landmark'); // One location clue per operator turn.
  socket.receive({ type: 'user_transcript', user_transcription_event: { user_transcript: 'Can you read a sign?' } });
  disclose('landmark');
  socket.receive({ type: 'user_transcript', user_transcription_event: { user_transcript: 'Which entrance?' } });
  disclose('location');
  disclose('hidden');
  disclose('location', 'dispatch');
  deepStrictEqual(learned, ['area', 'landmark', 'location']);
  deepStrictEqual(sent.slice(2).map(event => event.is_error), [true, false, true, false, false, true, true]);
  radioActive = true;
  processor.port.onmessage({ data: Float32Array.from([0.5, 0, -0.5]) });
  equal(Buffer.from(String(sent.at(-1)?.user_audio_chunk), 'base64').every(byte => byte === 0), true);
  radioActive = false;
  processor.port.onmessage({ data: Float32Array.from([0.5, 0, -0.5]) });
  equal(Buffer.from(String(sent.at(-1)?.user_audio_chunk), 'base64').some(byte => byte !== 0), true);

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

  await t.test('a station name unlocks dispatch using a meeting point already said aloud', async () => {
    let shift = reduceShift(createShift(), { type: 'start' });
    for (let time = 0; time < 28; time++) shift = reduceShift(shift, { type: 'tick' });
    shift = reduceShift(shift, { type: 'answer', id: 'M-102' });
    const medical = openLiveCall(context, 'M-102', false, {
      connected() {},
      transcript: (speaker, text) => transcripts.push(`${speaker}: ${text}`),
      learn: question => { shift = reduceShift(shift, { type: 'ask', id: 'M-102', question }); },
      failed: message => { throw new Error(message); },
    });
    try {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!socket || socket === liveSocket) throw new Error('Expected a new medical call.');
      socket.receive({ type: 'conversation_initiation_metadata' });
      const say = (text: string) => socket?.receive({ type: 'agent_response', agent_response_event: { agent_response: text } });
      const incident = () => shift.incidents.find(item => item.id === 'M-102');
      say('Tampines. I’m on the concourse beside the fare gates. I’ll ask another attendant to meet the ambulance at the east entrance.');
      deepStrictEqual(incident()?.answers, ['area']);
      equal(incident()?.located, false);
      say('Maybe it’s East Junction, but I can’t see the sign.');
      equal(incident()?.located, false);
      const question = 'Can you read the station name on the sign?';
      ok(medical.ask(question));
      deepStrictEqual(sent.at(-1), { type: 'user_message', text: question });
      socket.receive({ type: 'user_transcript', user_transcription_event: { user_transcript: question } });
      equal(transcripts.filter(line => line === `operator: ${question}`).length, 1);
      say('One second. It says East Junction.');
      deepStrictEqual(incident()?.answers, ['area', 'landmark', 'location']);
      equal(incident()?.located, true);
      deepStrictEqual(voiceCommand(shift, 'M-08, respond to Point B.'), { command: { type: 'dispatch', id: 'M-102', unitId: 'M-08' } });
    } finally {
      medical.close();
    }
  });

  await t.test('a resumed call suppresses unsolicited audio and resumes from prior dialogue', async () => {
    const resumedSpeech: string[] = [];
    const resumedSpeaking: boolean[] = [];
    const resumed = openLiveCall(context, 'F-101', true, {
      connected() {},
      transcript: (speaker, line) => resumedSpeech.push(`${speaker}: ${line}`),
      callerSpeaking: value => resumedSpeaking.push(value),
      learn() {},
      failed: message => { throw new Error(message); },
    }, undefined, ['area'], [{ speaker: 'caller', text: 'Somewhere in Toa Payoh.' }]);
    try {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!socket) throw new Error('Expected a resumed call.');
      socket.dispatchEvent(new Event('open'));
      ok(JSON.stringify(sent.at(-1)).includes('Somewhere in Toa Payoh.'));
      socket.receive({ type: 'conversation_initiation_metadata' });
      const unsolicited = { type: 'audio', audio_event: { audio_base_64: 'AAABAA==' } };
      socket.receive(unsolicited);
      socket.receive({ type: 'agent_response', agent_response_event: { agent_response: 'Are you still there?' } });
      equal(resumedSpeaking.length, 0);
      equal(resumedSpeech.length, 0);
      socket.receive({ type: 'user_transcript', user_transcription_event: { user_transcript: 'What is the building called?' } });
      socket.receive(unsolicited);
      equal(resumedSpeaking.at(-1), true);
      equal(resumedSpeech.at(-1), 'operator: What is the building called?');
    } finally {
      resumed.close();
    }
  });
});
