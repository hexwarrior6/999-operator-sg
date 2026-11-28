import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getMicrophone, openLiveCall, voiceEndpoint, voiceRequest, type Speaker } from '../ai/live-call';

type Transcript = { speaker: Speaker; text: string };
type LiveLink = { id: string; close(): void };
type Recording = { stop(): void; cancel(): void };
type VoiceOptions = {
  running: boolean;
  activeCallId?: string;
  onOperator(text: string, incidentId?: string): string | undefined;
  onFact(incidentId: string, factId: string): void;
};

export function useVoiceDesk(options: VoiceOptions) {
  const { running, activeCallId } = options;
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; }, [options]);

  const [availability, setAvailability] = useState<'checking' | 'available' | 'offline'>('checking');
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [capture, setCapture] = useState<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
  const [notice, setNotice] = useState('');
  const [transcripts, setTranscripts] = useState<Record<string, Transcript[]>>({});
  const audio = useRef<AudioContext | undefined>(undefined);
  const link = useRef<LiveLink | undefined>(undefined);
  const command = useRef<Recording | undefined>(undefined);

  useEffect(() => {
    const abort = new AbortController();
    fetch(voiceEndpoint, { signal: abort.signal })
      .then(response => response.ok ? response.json() : { available: false })
      .then(result => { if (!abort.signal.aborted) setAvailability(result.available ? 'available' : 'offline'); })
      .catch(() => { if (!abort.signal.aborted) setAvailability('offline'); });
    return () => abort.abort();
  }, []);

  const disconnect = useCallback(() => {
    link.current?.close();
    link.current = undefined;
    setConnection('idle');
  }, []);

  useEffect(() => {
    if (link.current && (!running || link.current.id !== activeCallId)) disconnect();
    if (!running) {
      command.current?.cancel();
      command.current = undefined;
      setCapture('idle');
    }
  }, [running, activeCallId, disconnect]);

  useEffect(() => () => {
    link.current?.close();
    command.current?.cancel();
    if (audio.current) void audio.current.close().catch(() => {});
    audio.current = undefined;
  }, []);

  function reset() {
    disconnect();
    command.current?.cancel();
    command.current = undefined;
    setCapture('idle');
    setNotice('');
    setTranscripts({});
  }

  function prepareAudio() {
    if (!audio.current) audio.current = new AudioContext();
    if (audio.current.state !== 'running') void audio.current.resume().catch(() => {});
    return audio.current;
  }

  function connect(incidentId: string, resuming: boolean) {
    if (availability !== 'available' || link.current?.id === incidentId) return;
    disconnect();
    command.current?.cancel();
    command.current = undefined;
    setCapture('idle');
    setNotice('');

    try {
      const context = prepareAudio();
      const live: LiveLink = { id: incidentId, close() {} };
      link.current = live;
      setConnection('connecting');
      live.close = openLiveCall(context, incidentId, resuming, {
        connected: () => { if (link.current === live) setConnection('live'); },
        failed: message => {
          if (link.current !== live) return;
          link.current = undefined;
          setConnection('idle');
          setNotice(message);
        },
        transcript: (speaker, text) => {
          if (link.current !== live || latest.current.activeCallId !== incidentId || typeof text !== 'string' || !text.trim()) return;
          setTranscripts(previous => ({
            ...previous, [incidentId]: [...(previous[incidentId] ?? []), { speaker, text: text.trim() }],
          }));
          if (speaker === 'operator') {
            const result = latest.current.onOperator(text, incidentId);
            if (result) setNotice(result);
          }
        },
        learn: factId => {
          if (link.current === live && latest.current.activeCallId === incidentId) latest.current.onFact(incidentId, factId);
        },
      });
    } catch {
      disconnect();
      setNotice('This browser could not start live audio.');
    }
  }

  async function toggleCommand() {
    if (capture === 'recording') {
      command.current?.stop();
      return;
    }
    if (!running || command.current || link.current) return;
    const abort = new AbortController();
    let recorder: MediaRecorder | undefined;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
    const recording: Recording = {
      stop() {
        if (recorder?.state === 'recording') {
          recorder.stop();
          cleanup();
          setCapture('transcribing');
        }
      },
      cancel() {
        abort.abort();
        if (recorder?.state === 'recording') recorder.stop();
        cleanup();
      },
    };
    command.current = recording;
    setNotice('');
    setCapture('starting');

    function finish(message: string) {
      cleanup();
      if (command.current !== recording) return;
      command.current = undefined;
      setCapture('idle');
      if (message) setNotice(message);
    }

    try {
      prepareAudio();
      stream = await getMicrophone();
      if (abort.signal.aborted) {
        cleanup();
        return;
      }
      recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
      recorder.addEventListener('error', () => {
        abort.abort();
        finish('Microphone recording failed.');
      });
      recorder.addEventListener('stop', async () => {
        if (abort.signal.aborted) return;
        try {
          const format = recorder?.mimeType || chunks[0]?.type;
          const audioFile = new Blob(chunks, { type: format });
          if (!audioFile.size) return finish('No speech was recorded.');
          const form = new FormData();
          const extension = format?.includes('mp4') ? 'mp4' : format?.includes('ogg') ? 'ogg' : 'webm';
          form.append('audio', audioFile, `command.${extension}`);
          const { text } = await voiceRequest<{ text: string }>(form, abort.signal);
          if (abort.signal.aborted) return;
          // Release the recorder before a voice answer command opens a new live call.
          finish('');
          setNotice(text ? latest.current.onOperator(text) ?? `Heard “${text}”. Try “Answer call” or “Dispatch ambulance”.` : 'No speech was recognized.');
        } catch (error) {
          finish(error instanceof Error ? error.message : 'Could not transcribe the command.');
        }
      });
      recorder.start();
      setCapture('recording');
      timer = setTimeout(recording.stop, 8000);
    } catch (error) {
      finish(error instanceof Error ? error.message : 'Could not access the microphone.');
    }
  }

  return { availability, connection, capture, notice, transcripts, connect, disconnect, reset, toggleCommand };
}
