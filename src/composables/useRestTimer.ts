/**
 * useRestTimer.ts — The countdown between two sets. The end time is kept in localStorage, so the
 * countdown continues when the page is opened again, and is read from the clock at each tick, so a
 * page the phone paused shows the right time when it comes back.
 * Does not own: the sound itself (see `services/restAlarm.ts`) or when a rest starts.
 */

import { computed, onScopeDispose, ref, type ComputedRef, type Ref } from "vue";
import { cancelAlarm, playTones, scheduleAlarm } from "@/services/restAlarm";

const REST_KEY = "kishin_rest_ends_at";
const TICK_MS = 250;
/** A rest that ended longer ago than this, while the page was paused, ends without tones. */
const LATE_MS = 2000;

/** What `useRestTimer` returns. */
export interface RestTimer {
    /** Whole seconds left; 0 when no rest is running. */
    secondsLeft: Ref<number>;
    resting: ComputedRef<boolean>;
    /** Start a rest of that many seconds; `next` is the text of the Android notification. */
    start: (seconds: number, next: string) => void;
    /** End the rest without a sound. */
    skip: () => void;
}

/**
 * The rest countdown of the page that uses it.
 *
 * @returns The seconds left and the functions that start and skip a rest
 */
export function useRestTimer(): RestTimer {
    const secondsLeft = ref(0);
    let endsAt = 0;
    let rings = false;
    let interval: ReturnType<typeof setInterval> | null = null;

    const clear = (): void => {
        if (interval !== null) clearInterval(interval);
        interval = null;
        endsAt = 0;
        secondsLeft.value = 0;
        localStorage.removeItem(REST_KEY);
    };

    const tick = (): void => {
        const left = endsAt - Date.now();
        secondsLeft.value = Math.max(0, Math.ceil(left / 1000));
        if (left > 0) return;
        clear();
        if (!rings && left > -LATE_MS) playTones();
    };

    const run = (end: number): void => {
        endsAt = end;
        if (interval !== null) clearInterval(interval);
        interval = setInterval(tick, TICK_MS);
        tick();
    };

    const start = (seconds: number, next: string): void => {
        const end = Date.now() + seconds * 1000;
        rings = false;
        localStorage.setItem(REST_KEY, String(end));
        run(end);
        void scheduleAlarm(end, next).then((scheduled) => {
            // The rest may have been skipped, or replaced by another, while the permission was asked.
            if (endsAt === end) rings = scheduled;
            else if (scheduled && endsAt === 0) void cancelAlarm();
        });
    };

    const skip = (): void => {
        clear();
        void cancelAlarm();
    };

    const stored = Number(localStorage.getItem(REST_KEY));
    if (stored > Date.now()) run(stored);

    onScopeDispose(() => {
        if (interval !== null) clearInterval(interval);
    });

    return { secondsLeft, resting: computed(() => secondsLeft.value > 0), start, skip };
}
