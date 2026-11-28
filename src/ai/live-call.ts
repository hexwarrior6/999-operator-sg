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

type CallConfig = { signedUrl: string; prompt: string; firstMessage: string; factIds: string[]; voiceId: string };
export function authorizeLiveCall(incidentId: string, resuming: boolean, signal: AbortSignal) {
  return voiceRequest<CallConfig>(JSON.stringify({ incidentId, resuming }), signal);
}

export type Speaker = 'operator' | 'caller';
type CallCallbacks = {
  connected(): void;
  transcript(speaker: Speaker, text: string): void;
  callerDraft?(text: string): void;
  callerSpeaking?(speaking: boolean): void;
  learn(factId: string): void;
  failed(message: string): void;
};

export function openLiveCall(
  context: AudioContext, incidentId: string, resuming: boolean, events: CallCallbacks,
  preauthorized?: Promise<CallConfig>,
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
  let interruptionAllowed = false;
  let draft = '';
  let responseId: string | undefined;
  const quietFrames = new Float32Array(Math.round(context.sampleRate * 0.02));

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

      const connection = new WebSocket(info.signedUrl);
      socket = connection;
      timeout = setTimeout(() => fail(new Error('The live caller took too long to connect.')), 15_000);
      const send = (payload: object) => {
        if (connection.readyState === WebSocket.OPEN) connection.send(JSON.stringify(payload));
      };
      connection.addEventListener('open', () => {
        send({
          type: 'conversation_initiation_client_data',
          conversation_config_override: {
            agent: { first_message: info.firstMessage, prompt: { prompt: info.prompt } },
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
                  const input = micProtected() ? quietFrames : samples;
                  send({ user_audio_chunk: encodeInput(input, context.sampleRate, inputFormat) });
                }
              };
              microphoneNode.connect(worklet).connect(context.destination);
              clearTimeout(timeout);
              events.connected();
              break;
            }
            case 'user_transcript':
              events.transcript('operator', message.user_transcription_event?.user_transcript);
              break;
            case 'agent_response':
              draft = '';
              responseId = undefined;
              events.transcript('caller', message.agent_response_event?.agent_response);
              break;
            case 'agent_chat_response_part': {
              const part = message.text_response_part;
              if (typeof part?.response_id !== 'string') break;
              if (part.type === 'start') {
                responseId = part.response_id;
                draft = typeof part.text === 'string' ? part.text : '';
              } else if (part.type === 'delta' && part.response_id === responseId && typeof part.text === 'string') {
                draft += part.text;
              } else break;
              events.callerDraft?.(draft);
              break;
            }
            case 'client_tool_call': {
              const call = message.client_tool_call;
              if (typeof call?.tool_call_id !== 'string') break;
              const id = call.parameters?.fact_id;
              const accepted = call.tool_name === RECORD_FACT_TOOL && typeof id === 'string' && info.factIds.includes(id);
              if (accepted) events.learn(id);
              send({
                type: 'client_tool_result', tool_call_id: call.tool_call_id,
                result: accepted ? 'Fact recorded.' : 'The requested fact or action is unavailable.',
                is_error: !accepted,
              });
              break;
            }
            case 'audio': {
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
              setSpeaking(true);
              node.onended = () => {
                playback.delete(node);
                node.disconnect();
                if (!playback.size) setSpeaking(false);
              };
              break;
            }
            case 'interruption':
              if (!micProtected()) {
                draft = '';
                responseId = undefined;
                events.callerDraft?.('');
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
  return { close, allowInterrupt() { if (speaking) interruptionAllowed = true; } };
}
