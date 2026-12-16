// The kitchen timer's tone on a phone or tablet (lane L8a of the Android app plan; TimerWidget in extraWidgets.tsx loads
// it on a device only, the panel rings through the PC's notice). Safari plays sound only after a touch, so the touch that
// starts the timer prepares it; a phone that never touched the timer shows the alarm only. Vibration where the device
// has it (not on iPhone).
type AudioCtor = typeof AudioContext;
let audio: AudioContext | null = null;

/** Called from a touch on the timer (start, more time …): a browser plays a tone later only if a touch prepared it
 * (Safari, Chrome on Android). Without Web Audio nothing happens; the alarm is visual then. */
export function prepareAlarmSound() {
  try {
    const Ctor = (globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }).AudioContext
      ?? (globalThis as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return;
    audio ??= new Ctor();
    // A browser that keeps it silent: the alarm stays visual.
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
  } catch { audio = null; }
}

/** Three short tones and a short vibration where the device has them; false when no tone could play. */
export function soundAlarm(): boolean {
  try { (navigator as Navigator & { vibrate?: (pattern: number[]) => boolean }).vibrate?.([200, 100, 200]); } catch { /* no vibration (iPhone) */ }
  if (!audio || audio.state !== "running") return false;
  try {
    const start = audio.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      const at = start + i * 0.35;
      const tone = audio.createOscillator(), level = audio.createGain();
      tone.frequency.value = 880;
      level.gain.setValueAtTime(0.0001, at);
      level.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      tone.connect(level).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.3);
    }
    return true;
  } catch { return false; }
}
