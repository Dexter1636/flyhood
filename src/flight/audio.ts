import type { FlightView } from './camera';

function makeSoundGraph(measure: boolean) {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  const engine = context.createOscillator();
  engine.setPeriodicWave(context.createPeriodicWave(
    new Float32Array(7), new Float32Array([0, 0.35, 0.68, 0.29, 0.25, 0.11, 0.08]),
  ));
  engine.frequency.value = 30;
  const engineTone = context.createBiquadFilter();
  engineTone.type = 'lowpass';
  engineTone.Q.value = 0.3;
  const engineVolume = context.createGain();
  engineVolume.gain.value = 0;
  engine.connect(engineTone).connect(engineVolume).connect(master);
  engine.start();

  const air = context.createBufferSource();
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  air.buffer = noise;
  air.loop = true;
  const airTone = context.createBiquadFilter();
  airTone.type = 'bandpass';
  airTone.Q.value = 0.6;
  const airVolume = context.createGain();
  airVolume.gain.value = 0;
  air.connect(airTone).connect(airVolume).connect(master);
  air.start();

  const analyser = measure ? context.createAnalyser() : undefined;
  const waveform = analyser ? new Float32Array(analyser.fftSize) : undefined;
  if (analyser) master.connect(analyser);
  return { context, master, engine, engineTone, engineVolume, airTone, airVolume, analyser, waveform };
}

export function createFlightAudio(measure: boolean) {
  let graph: ReturnType<typeof makeSoundGraph> | undefined;
  let active = false;
  let muted = false;
  let feedbackCount = 0;
  let engineHz = 0;
  let airGain = 0;

  function setAudible(): void {
    if (!graph) return;
    const { context, master } = graph;
    master.gain.setTargetAtTime(active && !muted ? 0.8 : 0, context.currentTime, 0.035);
  }

  return {
    unlock(): boolean {
      if (muted || navigator.userActivation?.hasBeenActive === false) return true;
      try {
        graph ??= makeSoundGraph(measure);
        if (graph.context.state !== 'running') void graph.context.resume().catch(() => {});
        setAudible();
        return true;
      } catch {
        return false;
      }
    },
    setActive(value: boolean) {
      active = value;
      setAudible();
    },
    setMuted(value: boolean) {
      muted = value;
      setAudible();
    },
    update(power: number, speed: number, view: FlightView) {
      if (!graph) return;
      const { context, engine, engineVolume, engineTone, airVolume, airTone } = graph;
      const now = context.currentTime;
      const inside = view === 'cockpit';
      const speedFraction = Math.min(1, Math.max(0, speed / 68));
      engineHz = 28 + 27 * power + 5 * speedFraction;
      airGain = speedFraction ** 1.8 * (inside ? 0.12 : 0.23);

      engine.frequency.setTargetAtTime(engineHz, now, 0.11);
      engineVolume.gain.setTargetAtTime((0.075 + 0.135 * power) * (inside ? 0.78 : 1), now, 0.12);
      engineTone.frequency.setTargetAtTime(inside ? 175 + 115 * power : 310 + 250 * power, now, 0.10);
      airTone.frequency.setTargetAtTime(350 + 650 * speedFraction, now, 0.12);
      airVolume.gain.setTargetAtTime(airGain, now, 0.12);
    },
    touchdown() {
      if (!graph || !active || muted || graph.context.state !== 'running') return;
      const { context, master } = graph;
      const now = context.currentTime;
      const bump = context.createOscillator();
      const envelope = context.createGain();
      bump.frequency.setValueAtTime(75, now);
      bump.frequency.exponentialRampToValueAtTime(36, now + 0.18);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(0.19, now + 0.016);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
      bump.connect(envelope).connect(master);
      bump.start(now);
      bump.stop(now + 0.22);
      bump.onended = () => { bump.disconnect(); envelope.disconnect(); };
      feedbackCount++;
    },
    metrics() {
      const { analyser, waveform } = graph ?? {};
      let rms = 0;
      if (analyser && waveform) {
        analyser.getFloatTimeDomainData(waveform);
        for (const value of waveform) rms += value * value;
        rms = Math.sqrt(rms / waveform.length);
      }
      return { context: graph?.context.state ?? 'uninitialized', muted, rms, engineHz, airGain, feedbackCount };
    },
  };
}
