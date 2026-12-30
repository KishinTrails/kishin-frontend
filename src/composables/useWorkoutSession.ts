/**
 * useWorkoutSession.ts — The open workout: loads it, saves each number on the device and then on
 * the server, and finishes or deletes it. Changes made without network are sent when the browser
 * says the network is back, and every `RETRY_MS` until then.
 * Does not own: the rest countdown (see `useRestTimer.ts`) or the way changes are stored (see
 * `services/workoutQueue.ts`).
 */

import { onScopeDispose, ref, type Ref } from "vue";
import { notify } from "@/services/feedbackService";
import {
    applyPending,
    clearQueue,
    enqueue,
    flush,
    pendingCount,
    storedWorkout,
    storeWorkout,
    type EntryField,
    type EntryValue,
} from "@/services/workoutQueue";
import {
    addSet as requestSet,
    deleteWorkout,
    fetchWorkout,
    fetchWorkouts,
    finishWorkout,
    replaceExercise,
    startWorkout,
    WorkoutApiError,
    type Workout,
} from "@/services/workoutService";

const RETRY_MS = 15_000;

/** What `useWorkoutSession` returns. */
export interface WorkoutSession {
    /** The open workout, or null. */
    workout: Ref<Workout | null>;
    /** How many changes the last try could not send. */
    pending: Ref<number>;
    /** Load the open workout; without network, the copy on the device. Throws when neither can be had. */
    load: () => Promise<void>;
    /** Start a workout, for the current week's training when no training is given. */
    start: (routineId: number, trainingId?: number) => Promise<void>;
    /** Store a number of a set, whether it is skipped, or the note of an exercise, and try to send it. */
    save: (field: EntryField, id: number, value: EntryValue) => Promise<void>;
    /** Add a set to an exercise of the workout. Needs the network: the server gives the set its id. */
    addSet: (workoutExerciseId: number) => Promise<void>;
    /** Send what is left, then put another exercise in the place of one of the workout. Needs the network. */
    replace: (workoutExerciseId: number, exerciseId: number) => Promise<void>;
    /** Send what is left, then finish; returns the finished workout and the number of changed targets. */
    finish: (rpe: number | null) => Promise<{ workout: Workout; targets_changed: number }>;
    /** Delete the open workout with its numbers. */
    remove: () => Promise<void>;
}

/**
 * The open workout of the page that uses it.
 *
 * @returns The workout and the functions that change it
 */
export function useWorkoutSession(): WorkoutSession {
    const workout = ref<Workout | null>(null);
    const pending = ref(pendingCount());

    const show = (value: Workout | null): void => {
        workout.value = value;
        storeWorkout(value);
    };

    const close = (): void => {
        clearQueue();
        pending.value = 0;
        show(null);
    };

    const sync = async (): Promise<void> => {
        const refused = await flush();
        pending.value = pendingCount();
        if (refused.length) void notify(`Not saved: ${refused[0]}`, "error");
    };

    const load = async (): Promise<void> => {
        await sync();
        try {
            const open = (await fetchWorkouts(1)).find((item) => item.finished_at === null);
            if (open) show(applyPending(await fetchWorkout(open.id)));
            else close();
        } catch (error) {
            const stored = storedWorkout();
            const refused = error instanceof WorkoutApiError && error.status < 500;
            if (refused || !stored) throw error;
            workout.value = applyPending(stored);
        }
    };

    const start = async (routineId: number, trainingId?: number): Promise<void> => {
        const started = await startWorkout(routineId, trainingId);
        clearQueue();
        pending.value = 0;
        show(started);
    };

    const save = async (field: EntryField, id: number, value: EntryValue): Promise<void> => {
        enqueue({ field, id, value });
        if (workout.value) show(applyPending(workout.value));
        await sync();
    };

    const addSet = async (workoutExerciseId: number): Promise<void> => {
        const added = await requestSet(workoutExerciseId);
        const open = workout.value;
        const item = open?.exercises.find((exercise) => exercise.id === workoutExerciseId);
        if (!open || !item) return;
        item.sets.push(...added);
        show(open);
    };

    /** Sends the waiting changes, and throws when some cannot be sent now. */
    const sendAll = async (): Promise<void> => {
        await sync();
        if (pending.value) throw new TypeError("Some numbers are not sent yet.");
    };

    const replace = async (workoutExerciseId: number, exerciseId: number): Promise<void> => {
        // A number removed on the device has to be removed on the server first, or it refuses.
        await sendAll();
        show(applyPending(await replaceExercise(workoutExerciseId, exerciseId)));
    };

    const finish = async (rpe: number | null): Promise<{ workout: Workout; targets_changed: number }> => {
        const open = workout.value!;
        await sendAll();
        const finished = await finishWorkout(open.id, rpe);
        close();
        return finished;
    };

    const remove = async (): Promise<void> => {
        await deleteWorkout(workout.value!.id);
        close();
    };

    const retry = (): void => {
        if (pendingCount()) void sync();
    };
    window.addEventListener("online", retry);
    const interval = setInterval(retry, RETRY_MS);
    onScopeDispose(() => {
        window.removeEventListener("online", retry);
        clearInterval(interval);
    });

    return { workout, pending, load, start, save, addSet, replace, finish, remove };
}
