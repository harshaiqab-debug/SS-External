type AC = typeof AudioContext;
let ctx: AudioContext | null = null;

function audioCtor(): AC | undefined {
  const w = globalThis as unknown as { AudioContext?: AC; webkitAudioContext?: AC };
  return w.AudioContext ?? w.webkitAudioContext;
}

/** Call from a user tap (Start). iOS blocks sound until a gesture unlocks it. */
export function unlockAudio(): void {
  try {
    const Ctor = audioCtor();
    if (Ctor && !ctx) ctx = new Ctor();
    void ctx?.resume?.();
  } catch {
    ctx = null;
  }
  try {
    const synth = globalThis.speechSynthesis;
    if (synth && typeof SpeechSynthesisUtterance !== 'undefined') {
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      synth.speak(u);
    }
  } catch {
    /* speech unavailable */
  }
}

export function beep(freq = 880, ms = 120): void {
  try {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
  } catch {
    /* audio unavailable */
  }
}

export function speak(text: string, enabled: boolean): void {
  if (!enabled) return;
  try {
    const synth = globalThis.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    synth.cancel();
    synth.speak(new SpeechSynthesisUtterance(text));
  } catch {
    /* speech unavailable */
  }
}
