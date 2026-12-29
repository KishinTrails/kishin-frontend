/**
 * restAlarm.ts — The sound at the end of a rest. In the Android app it is a notification scheduled
 * with an exact alarm, which rings with the screen locked too. In a browser, or when notifications
 * are refused, it is three short tones played by the page, which a locked phone may not play.
 * Does not own: the countdown (see `composables/useRestTimer.ts`).
 */

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const CHANNEL_ID = "rest";
const NOTIFICATION_ID = 1;

let audio: AudioContext | null = null;

/**
 * Get the page ready to play a sound later. Browsers allow it only from a tap or a key press.
 */
export function unlockAudio(): void {
    if (typeof AudioContext === "undefined") return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
}

/** Plays three short tones; nothing when the browser has not allowed sound. */
export function playTones(): void {
    if (!audio || audio.state !== "running") return;
    for (const offset of [0, 0.25, 0.5]) {
        const start = audio.currentTime + offset;
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = 880;
        gain.gain.setValueAtTime(0.4, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        tone.connect(gain).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.2);
    }
}

/**
 * Schedule the notification of the end of a rest, replacing the previous one.
 *
 * @param endsAt - When the rest ends, in milliseconds since 1970
 * @param next - What comes next, the text of the notification
 * @returns True when the notification will ring; false when the page has to play the tones
 */
export async function scheduleAlarm(endsAt: number, next: string): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return false;
    try {
        const permission = await LocalNotifications.requestPermissions();
        if (permission.display !== "granted") return false;
        await LocalNotifications.createChannel({
            id: CHANNEL_ID, name: "End of rest", importance: 5, visibility: 1, vibration: true,
        });
        await LocalNotifications.schedule({
            notifications: [{
                id: NOTIFICATION_ID,
                title: "Rest is over",
                body: next,
                channelId: CHANNEL_ID,
                schedule: { at: new Date(endsAt), allowWhileIdle: true },
            }],
        });
        return true;
    } catch {
        return false;
    }
}

/** Cancels the notification of a rest that is skipped. */
export async function cancelAlarm(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await LocalNotifications.cancel({ notifications: [{ id: NOTIFICATION_ID }] }).catch(() => undefined);
}
