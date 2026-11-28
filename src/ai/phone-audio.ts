function tone(context: AudioContext, frequencies: number[], offset: number, duration: number, volume: number) {
  const start = context.currentTime + offset;
  const gain = context.createGain();
  gain.connect(context.destination);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.01);
  gain.gain.setValueAtTime(volume, start + duration - 0.02);
  gain.gain.linearRampToValueAtTime(0, start + duration);

  const oscillators = frequencies.map(frequency => {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + duration);
    return oscillator;
  });
  oscillators.at(-1)?.addEventListener('ended', () => gain.disconnect(), { once: true });
  return () => gain.disconnect();
}

export function ringPhone(context: AudioContext) {
  let silence: (() => void)[] = [];
  function cadence() {
    silence.forEach(stop => stop());
    // A short double ring keeps the call audible without covering the live line.
    silence = [tone(context, [400, 450], 0, 0.34, 0.035), tone(context, [400, 450], 0.52, 0.34, 0.035)];
  }
  cadence();
  const interval = setInterval(cadence, 3000);
  return () => {
    clearInterval(interval);
    silence.forEach(stop => stop());
  };
}

export function liftReceiver(context: AudioContext) {
  tone(context, [640], 0, 0.055, 0.045);
}
