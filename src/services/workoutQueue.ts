/**
 * workoutQueue.ts — Keeps the numbers and notes of the open workout on the device until the server
 * has them, and a copy of the open workout, so that it can be continued without network.
 * Each number is one entry in localStorage; a new value replaces the one waiting. Entries are sent
 * one at a time. An entry the server refuses is dropped and reported; one that fails without an
 * answer, with a 401 or with a 5xx stays for the next try.
 * Does not own: when to try again (see `composables/useWorkoutSession.ts`) or the requests themselves.
 */

import { saveNote, saveSet, WorkoutApiError, workoutErrorText, type Workout } from "./workoutService";

const QUEUE_KEY = "kishin_workout_queue";
const WORKOUT_KEY = "kishin_open_workout";

/** What an entry changes: a number of a set, whether it is skipped, or the note of an exercise. */
export type EntryField = "amount" | "weight_kg" | "skipped" | "note";

/** The value of an entry: true or false for `skipped`, a text for a note, a number otherwise. */
export type EntryValue = number | string | boolean | null;

/** One change waiting to be sent; `id` is a set, or an exercise of the workout for a note. */
export interface Entry {
    field: EntryField;
    id: number;
    value: EntryValue;
}

const keyOf = (field: EntryField, id: number): string => `${field}:${id}`;

const readJson = <T>(key: string, fallback: T): T => {
    try {
        return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
    } catch {
        return fallback;
    }
};

const readQueue = (): Record<string, Entry> => readJson<Record<string, Entry>>(QUEUE_KEY, {});

const writeQueue = (queue: Record<string, Entry>): void => localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));

/**
 * The number of changes the server does not have yet.
 *
 * @returns The count
 */
export const pendingCount = (): number => Object.keys(readQueue()).length;

/**
 * Store a change on the device, to be sent by `flush`.
 *
 * @param entry - The change; it replaces a waiting change of the same number or note. Skipping a
 *                set also removes its waiting numbers.
 */
export function enqueue(entry: Entry): void {
    const queue = readQueue();
    if (entry.field === "skipped" && entry.value) {
        delete queue[keyOf("amount", entry.id)];
        delete queue[keyOf("weight_kg", entry.id)];
    }
    writeQueue({ ...queue, [keyOf(entry.field, entry.id)]: entry });
}

/** Forget every waiting change, for a workout that is deleted or finished. */
export const clearQueue = (): void => localStorage.removeItem(QUEUE_KEY);

/**
 * Send one entry.
 *
 * @param entry - The change
 */
async function send(entry: Entry): Promise<void> {
    if (entry.field === "note") await saveNote(entry.id, String(entry.value ?? ""));
    else await saveSet(entry.id, { [entry.field]: entry.value });
}

let running: Promise<string[]> | null = null;

/**
 * Send the waiting changes, oldest first. A call during another one waits for it, then sends what is left.
 *
 * @returns The explanations of the changes the server refused, which are dropped
 */
export async function flush(): Promise<string[]> {
    if (running) {
        const before = await running;
        return pendingCount() ? [...before, ...(await flush())] : before;
    }
    running = sendAll().finally(() => {
        running = null;
    });
    return running;
}

/**
 * Send entries until none is left or one cannot be sent now.
 *
 * @returns The explanations of the refused entries
 */
async function sendAll(): Promise<string[]> {
    const refused: string[] = [];
    for (;;) {
        const next = Object.entries(readQueue())[0];
        if (!next) return refused;
        const [key, entry] = next;
        try {
            await send(entry);
        } catch (error) {
            const answered = error instanceof WorkoutApiError && error.status < 500 && error.status !== 401;
            if (!answered) return refused;
            refused.push(workoutErrorText(error));
        }
        // The value may have changed while it was being sent: then the new one still has to go.
        const queue = readQueue();
        if (queue[key]?.value === entry.value) {
            delete queue[key];
            writeQueue(queue);
        }
    }
}

/**
 * Put the waiting changes into a workout read from the server, which does not have them.
 *
 * @param workout - The workout; changed in place
 * @returns The same workout
 */
export function applyPending(workout: Workout): Workout {
    const queue = readQueue();
    for (const exercise of workout.exercises) {
        const note = queue[keyOf("note", exercise.id)];
        if (note) exercise.note = (note.value as string) || null;
        for (const set of exercise.sets) {
            const amount = queue[keyOf("amount", set.id)];
            const weight = queue[keyOf("weight_kg", set.id)];
            const skipped = queue[keyOf("skipped", set.id)];
            if (skipped) set.skipped = skipped.value as boolean;
            if (set.skipped) Object.assign(set, { amount: null, weight_kg: null });
            if (amount) set.amount = amount.value as number | null;
            if (weight) set.weight_kg = weight.value as number | null;
        }
    }
    return workout;
}

/**
 * Keep a copy of the open workout on the device, or remove it.
 *
 * @param workout - The workout, or null when none is open
 */
export function storeWorkout(workout: Workout | null): void {
    if (workout) localStorage.setItem(WORKOUT_KEY, JSON.stringify(workout));
    else localStorage.removeItem(WORKOUT_KEY);
}

/**
 * The copy of the open workout kept on the device.
 *
 * @returns The workout, or null
 */
export const storedWorkout = (): Workout | null => readJson<Workout | null>(WORKOUT_KEY, null);
