import { resolveAssetUrl } from './assetUrl';

/**
 * Lightweight Web Audio API notification chime & custom MP3 sound player for Admin Panel.
 * Safely handles autoplay restrictions and admin preferences.
 */
let sharedCtx: AudioContext | null = null;
const ADMIN_SOUND_PREF_KEY = 'gd_admin_notification_sound_enabled';
const ADMIN_CUSTOM_SOUND_URL_KEY = 'gd_admin_custom_sound_url';

export const DEFAULT_NOTIFICATION_MP3 =
  '/assets/aistudio/IPHONE_NOTIFICATION_SOUND_EFFECT__PING_DING__256k__d6f54d43.mp3';

export function getAdminSoundPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const v = window.localStorage.getItem(ADMIN_SOUND_PREF_KEY);
    return v !== 'false';
  } catch {
    return true;
  }
}

export function setAdminSoundPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_SOUND_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage failures
  }
}

export function getCustomNotificationSoundUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_NOTIFICATION_MP3;
  try {
    return window.localStorage.getItem(ADMIN_CUSTOM_SOUND_URL_KEY) || DEFAULT_NOTIFICATION_MP3;
  } catch {
    return DEFAULT_NOTIFICATION_MP3;
  }
}

export function setCustomNotificationSoundUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_CUSTOM_SOUND_URL_KEY, url || DEFAULT_NOTIFICATION_MP3);
  } catch {
    // Ignore storage failures
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playNotificationChime(kind: 'order' | 'payment' | 'status' = 'order'): void {
  if (!getAdminSoundPreference()) return;

  // Try playing the uploaded custom iPhone MP3 notification sound first
  try {
    const soundUrl = resolveAssetUrl(getCustomNotificationSoundUrl());
    const audio = new Audio(soundUrl);
    audio.volume = 1.0;
    audio.preload = 'auto';
    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Browser blocked audio autoplay until user interaction; fall back to Web Audio synth chime
        playSynthChime(kind);
      });
    }
    return;
  } catch {
    playSynthChime(kind);
  }
}

function playSynthChime(kind: 'order' | 'payment' | 'status'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      kind === 'payment'
        ? [587.33, 880] // D5 -> A5
        : kind === 'status'
          ? [523.25, 659.25] // C5 -> E5
          : [659.25, 783.99, 1046.5]; // E5 -> G5 -> C6

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.24);
    });
  } catch {
    // Audio playback is optional enhancement; never break UI flows
  }
}

export function testCustomNotificationAudio(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const soundUrl = resolveAssetUrl(getCustomNotificationSoundUrl());
      const audio = new Audio(soundUrl);
      audio.volume = 1.0;
      audio.preload = 'auto';
      const p = audio.play();
      if (p !== undefined) {
        p.then(() => resolve(true)).catch(() => {
          // If HTMLAudioElement failed due to user gesture policy, try Web Audio synth fallback
          playSynthChime('order');
          resolve(true);
        });
      } else {
        resolve(true);
      }
    } catch {
      resolve(false);
    }
  });
}

export function showBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    new window.Notification(title, {
      body,
      tag: title,
    });
  } catch {
    // Ignore restricted iframe notification context errors
  }
}

