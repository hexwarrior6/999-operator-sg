import { scenarios } from '../data/shift-one';
import { heardLocation, isLocationClue } from '../game/intake';
import { createCallerCaptions } from './caller-captions';
import { RECORD_FACT_TOOL } from './caller-context';
import { audioFormat, decodeOutput, encodeInput } from './voice-audio';

export const voiceEndpoint = '/api/voice';
const workletLoads = new WeakMap<AudioContext, Promise<void>>();

export function prepareLiveMicrophone(context: AudioContext) {
  const existing = workletLoads.get(context);
  if (existing) return existing;
  const loading = context.audioWorklet.addModule('/voice-microphone.js').catch(error => {
    workletLoads.delete(context);
    throw error;
  });
  workletLoads.set(context, loading);
  return loading;
}
const getMicrophone = () => {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires localhost or HTTPS.');
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
};
export { getMicrophone };

export async function voiceRequest<T>(body: BodyInit, signal: AbortSignal) {
  const response = await fetch(voiceEndpoint, {
    method: 'POST',
    headers: typeof body === 'string' ? { 'content-type': 'application/json' } : undefined,
    body,
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Voice service unavailable.');
  return data as T;
}

type CallConfig = { signedUrl: string; prompt: string; firstMessage: string; factIds: string[]; factPrerequisites?: Record<string, string>; voiceId: string };
export function authorizeLiveCall(incidentId: string, resuming: boolean, signal: AbortSignal) {
  return voiceRequest<CallConfig>(JSON.stringify({ incidentId, resuming }), signal);
}

export type Speaker = 'operator' | 'caller';
export type CallLine = { speaker: Speaker; text: string };
type CallCallbacks = {
  connected(): void;
  transcript(speaker: Speaker, text: string): void;
  callerDraft?(text: string): void;
  callerSpeaking?(speaking: boolean): void;
  radioActive?(): boolean;
  learn(factId: string): void;
  failed(message: string): void;
};

function callerSpeech(text: unknown, streaming = false) {
  if (typeof text !== 'string') return '';
  const spoken = text.replace(/[`]*\b(?:functions\s*\.\s*)?record_fact\s*\([^)]*(?:\)[`]*|$)/gi, '')
    .replace(/\[[^\]\n]*(?:\]|$)\s*/g, '');
  // A tool name can arrive in pieces across multiple caption events.
  return streaming
    ? spoken.replace(/[`]*\b(?:functions(?:\s*\.\s*\w*)?|record_fact)\s*$/i, '')
    : spoken.replace(/[`]*\b(?:functions\s*\.\s*)?record_fact[`]*\s*$/i, '').trim();
}

export function openLiveCall(
  context: AudioContext, incidentId: string, resuming: boolean, events: CallCallbacks,
  preauthorized?: Promise<CallConfig>,
  knownFacts: readonly string[] = [],
  priorTranscript: readonly CallLine[] = [],
) {
  const abort = new AbortController();
  const playback = new Set<AudioBufferSourceNode>();
  let playbackAt = 0;
  let microphone: MediaStream | undefined;
  let microphoneNode: MediaStreamAudioSourceNode | undefined;
  let worklet: AudioWorkletNode | undefined;
  let socket: WebSocket | undefined;
  let outputFormat = audioFormat('pcm_16000');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let echoUntil = 0;
  let speaking = false;
  let speakingRelease: ReturnType<typeof setTimeout> | undefined;
  let interruptionAllowed = false;
  let draft = '';
  let responseId: string | undefined;
  let sendQuestion = (_text: string) => false;
  const quietFrames = new Float32Array(Math.round(context.sampleRate * 0.02));
  const captions = createCallerCaptions(
    text => events.callerDraft?.(text),
    text => events.transcript('caller', text),
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  function setSpeaking(value: boolean) {
    if (speaking === value) return;
    speaking = value;
    if (!value) interruptionAllowed = false;
    events.callerSpeaking?.(value);
  }

  function micProtected() {
    return !interruptionAllowed && (speaking || context.currentTime < echoUntil);
  }

  function stopAudio() {
    clearTimeout(speakingRelease);
    for (const node of playback) {
      node.stop();
      node.disconnect();
    }
    playback.clear();
    playbackAt = 0;
    echoUntil = 0;
    setSpeaking(false);
  }

  function close() {
    if (abort.signal.aborted) return;
    abort.abort();
    clearTimeout(timeout);
    captions.next();
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    microphone?.getTracks().forEach(track => track.stop());
    microphoneNode?.disconnect();
    if (worklet) {
      worklet.port.close();
      worklet.disconnect();
    }
    stopAudio();
  }

  function fail(error: unknown) {
    if (abort.signal.aborted) return;
    close();
    events.failed(error instanceof Error ? error.message : 'Live caller disconnected.');
  }

  async function connect() {
    try {
      if (!context.audioWorklet) throw new Error('This browser does not support live microphone streaming.');
      const [info] = await Promise.all([
        preauthorized ?? authorizeLiveCall(incidentId, resuming, abort.signal),
        getMicrophone().then(stream => {
          if (abort.signal.aborted) stream.getTracks().forEach(track => track.stop());
          else microphone = stream;
        }),
        prepareLiveMicrophone(context),
      ]);
      if (abort.signal.aborted) return;

      const disclosed = new Set(knownFacts.filter(id => info.factIds.includes(id)));
      const scenario = scenarios.find(item => item.id === incidentId);
      const heard = new Set<string>();
      for (const line of priorTranscript) {
        if (scenario && line.speaker === 'caller') {
          for (const id of heardLocation(scenario, line.text)) heard.add(id);
        }
      }
      const disclosedContext = disclosed.size
        ? `\nThe caller already disclosed these facts earlier in this call: ${[...disclosed].join(', ')}.`
        : '';
      const recent = resuming && priorTranscript.length > 0
        ? '\nRecent conversation before hold, for context only: ' + JSON.stringify(priorTranscript.slice(-8).map(line => ({
          speaker: line.speaker, text: line.text.slice(0, 250),
        })))
        : '';
      let operatorHasSpoken = !resuming;
      let locationClueRecorded = false;
      let clickedQuestion: string | undefined;
      let lastQuestionAt = 0;
      const responsesThisTurn = new Set<string>();
      const responseIdsThisTurn = new Set<string>();
      const startOperatorTurn = (text: string) => {
        operatorHasSpoken = true;
        captions.next();
        draft = '';
        responseId = undefined;
        responsesThisTurn.clear();
        responseIdsThisTurn.clear();
        locationClueRecorded = false;
        events.transcript('operator', text);
      };
      const learn = (id: string) => {
        disclosed.add(id);
        if (isLocationClue(id)) locationClueRecorded = true;
        events.learn(id);
      };
      const recordHeardLocation = () => {
        for (const id of ['area', 'landmark', 'location']) {
          const prerequisite = info.factPrerequisites?.[id] ?? scenario?.questions.find(question => question.id === id)?.requires;
          // The named scenario landmark also identifies its district.
          if (info.factIds.includes(id) && !disclosed.has(id) && (heard.has(id) || (id === 'area' && heard.has('landmark')))
            && (!prerequisite || disclosed.has(prerequisite))) learn(id);
        }
      };
      const connection = new WebSocket(info.signedUrl);
      socket = connection;
      timeout = setTimeout(() => fail(new Error('The live caller took too long to connect.')), 15_000);
      const send = (payload: object) => {
        if (connection.readyState === WebSocket.OPEN) connection.send(JSON.stringify(payload));
      };
      sendQuestion = text => {
        if (!worklet || connection.readyState !== WebSocket.OPEN || speaking || events.radioActive?.()
          || (clickedQuestion && Date.now() - lastQuestionAt < 4000)) return false;
        clickedQuestion = text;
        lastQuestionAt = Date.now();
        startOperatorTurn(text);
        send({ type: 'user_message', text });
        return true;
      };
      connection.addEventListener('open', () => {
        send({
          type: 'conversation_initiation_client_data',
          conversation_config_override: {
            agent: { first_message: info.firstMessage, prompt: { prompt: info.prompt + disclosedContext + recent } },
            ...(info.voiceId ? { tts: { voice_id: info.voiceId } } : {}),
          },
        });
      });

      connection.addEventListener('message', ({ data }) => {
        if (abort.signal.aborted || typeof data !== 'string') return;
        let message;
        try { message = JSON.parse(data); } catch { return; }
        try {
          switch (message?.type) {
            case 'conversation_initiation_metadata': {
              if (worklet || !microphone) break;
              const metadata = message.conversation_initiation_metadata_event;
              const inputFormat = audioFormat(metadata?.user_input_audio_format ?? 'pcm_16000');
              outputFormat = audioFormat(metadata?.agent_output_audio_format ?? 'pcm_16000');
              microphoneNode = context.createMediaStreamSource(microphone);
              worklet = new AudioWorkletNode(context, 'voice-microphone', { channelCount: 1 });
              worklet.port.onmessage = ({ data: samples }: MessageEvent<Float32Array>) => {
                if (connection.readyState === WebSocket.OPEN && connection.bufferedAmount < 256_000) {
                  const input = micProtected() || events.radioActive?.() ? quietFrames : samples;
                  send({ user_audio_chunk: encodeInput(input, context.sampleRate, inputFormat) });
                }
              };
              microphoneNode.connect(worklet).connect(context.destination);
              clearTimeout(timeout);
              events.connected();
              break;
            }
            case 'user_transcript': {
              const text = message.user_transcription_event?.user_transcript;
              if (typeof text !== 'string' || !text.trim() || text.trim() === clickedQuestion) break;
              clickedQuestion = undefined;
              startOperatorTurn(text);
              break;
            }
            case 'agent_response': {
              if (!operatorHasSpoken) break;
              const response = message.agent_response_event;
              clickedQuestion = undefined;
              const text = callerSpeech(response?.agent_response);
              const key = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
              const id = response?.response_id ?? responseId;
              const repeat = responsesThisTurn.has(key) || (id && responseIdsThisTurn.has(id));
              if (repeat) {
                if (responseId) captions.next();
              } else if (key) {
                if (!responseId) captions.next();
                responsesThisTurn.add(key);
                if (id) responseIdsThisTurn.add(id);
                captions.update(text, true);
              } else if (responseId) {
                captions.clear();
              }
              draft = '';
              responseId = undefined;
              if (scenario) for (const id of heardLocation(scenario, text)) heard.add(id);
              recordHeardLocation();
              break;
            }
            case 'agent_chat_response_part': {
              if (!operatorHasSpoken) break;
              const part = message.text_response_part;
              if (typeof part?.response_id !== 'string') break;
              if (part.type === 'start') {
                if (responseIdsThisTurn.has(part.response_id) || part.response_id === responseId) break;
                captions.next();
                responseId = part.response_id;
                draft = typeof part.text === 'string' ? part.text : '';
              } else if (part.type === 'delta' && part.response_id === responseId && typeof part.text === 'string') {
                draft += part.text;
              } else break;
              captions.update(callerSpeech(draft, true));
              break;
            }
            case 'client_tool_call': {
              const call = message.client_tool_call;
              if (typeof call?.tool_call_id !== 'string') break;
              const id = call.parameters?.fact_id;
              const prerequisite = typeof id === 'string' ? info.factPrerequisites?.[id] : undefined;
              const accepted = operatorHasSpoken && call.tool_name === RECORD_FACT_TOOL && typeof id === 'string' && info.factIds.includes(id)
                && (!prerequisite || disclosed.has(prerequisite))
                && (!locationClueRecorded || !isLocationClue(id) || disclosed.has(id));
              if (accepted && !disclosed.has(id)) {
                learn(id);
                recordHeardLocation();
              }
              send({
                type: 'client_tool_result', tool_call_id: call.tool_call_id,
                result: accepted ? 'Recorded silently. Continue without repeating anything already spoken.' : 'Fact unavailable. Answer only the latest question.',
                is_error: !accepted,
              });
              break;
            }
            case 'audio': {
              if (!operatorHasSpoken) break;
              const encoded = message.audio_event?.audio_base_64;
              if (typeof encoded !== 'string' || encoded.length > 1_000_000) break;
              const { samples, rate } = decodeOutput(encoded, outputFormat);
              if (!samples.length) break;
              const buffer = context.createBuffer(1, samples.length, rate);
              buffer.copyToChannel(samples, 0);
              const node = context.createBufferSource();
              node.buffer = buffer;
              node.connect(context.destination);
              const now = Math.max(context.currentTime + 0.025, playbackAt);
              node.start(now);
              playbackAt = now + buffer.duration;
              echoUntil = playbackAt + 0.16;
              playback.add(node);
              clearTimeout(speakingRelease);
              setSpeaking(true);
              node.onended = () => {
                playback.delete(node);
                node.disconnect();
                if (!playback.size) speakingRelease = setTimeout(() => setSpeaking(false), 180);
              };
              break;
            }
            case 'interruption':
              if (!micProtected()) {
                draft = '';
                responseId = undefined;
                captions.next();
                stopAudio();
              }
              break;
            case 'ping':
              send({ type: 'pong', event_id: message.ping_event?.event_id });
              break;
            case 'error':
            case 'client_error':
              fail(new Error('The live agent rejected the call. Check its conversation settings.'));
              break;
          }
        } catch (error) {
          fail(error);
        }
      });
      connection.addEventListener('error', () => fail(new Error('Could not connect to the ElevenLabs live agent.')));
      connection.addEventListener('close', () => fail(new Error('Live caller disconnected. Reconnect to continue.')));
    } catch (error) {
      fail(error);
    }
  }

  void connect();
  return { close, ask: (text: string) => sendQuestion(text), allowInterrupt() { if (speaking) interruptionAllowed = true; } };
}
