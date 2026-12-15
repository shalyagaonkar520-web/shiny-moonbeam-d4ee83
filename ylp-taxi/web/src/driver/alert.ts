// New-ride alert: a repeating two-tone beep (Web Audio, no sound files) and,
// when the tab is in the background, a system notification where the phone allows it.

let ctx: AudioContext | null = null;
let timer: number | null = null;

/** Browsers only allow sound after a tap. Call this from a click (e.g. "Go online"). */
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* no audio on this device */ }
}

function beep(freq: number, at: number, dur = 0.18) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export function startAlarm() {
  if (timer != null) return;
  const ring = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    beep(880, t); beep(660, t + 0.22); beep(880, t + 0.44);
    try { navigator.vibrate?.([300, 120, 300]); } catch {}
  };
  ring();
  timer = window.setInterval(ring, 1600);
}

export function stopAlarm() {
  if (timer != null) { clearInterval(timer); timer = null; }
  try { navigator.vibrate?.(0); } catch {}
}

export async function askNotificationPermission() {
  try {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  } catch {}
}

export function systemNotify(title: string, body: string) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    const n = new Notification(title, { body, tag: 'ylp-ride', renotify: true, requireInteraction: true } as NotificationOptions);
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* some mobile browsers only allow notifications from a service worker */ }
}
