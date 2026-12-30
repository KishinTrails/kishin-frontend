/**
 * workoutService.ts — Requests to the `/workout` routes: routines and their targets, workouts and
 * the numbers of their sets, the exercises that can replace another one, and the history of an exercise.
 * Does not own: authentication (see `authService.ts`), numbers waiting for the network (see
 * `workoutQueue.ts`), routine creation (`kishin routine import` on the server), or formatting.
 */

import { getToken, handleUnauthorized } from "./authService";

const API_BASE = `${import.meta.env.VITE_API_BASE}/workout`;

/** One movement: what a set counts, how it is loaded, and whether each side is done alone. */
export interface Exercise {
    id: number;
    name: string;
    measure: "REPS" | "SECONDS";
    load: "WEIGHTED" | "BODYWEIGHT" | "ASSISTED";
    per_dumbbell: boolean;
    one_sided: boolean;
}

/** The current target of one set of a routine. `target_amount` is repetitions or seconds. */
export interface RoutineSet {
    id: number;
    set_number: number;
    target_amount: number;
    target_weight_kg: number | null;
}

/** One routine. `training_type` is the plan training its workouts complete. */
export interface Routine {
    id: number;
    name: string;
    training_type: string | null;
    exercises: { position: number; exercise: Exercise; rest_sec: number; sets: RoutineSet[] }[];
}

/** What was done in one set; a null number was not entered. */
export interface SetResult {
    set_number: number;
    side: "BOTH" | "LEFT" | "RIGHT";
    amount: number | null;
    weight_kg: number | null;
}

/** One set of a workout, with its target. A skipped set has no numbers. */
export interface WorkoutSet extends SetResult {
    id: number;
    target_amount: number;
    target_weight_kg: number | null;
    skipped: boolean;
}

/** One exercise of a workout; `last_*` come from the last finished workout that had it. */
export interface WorkoutExercise {
    id: number;
    position: number;
    exercise: Exercise;
    rest_sec: number;
    note: string | null;
    /** The routine's exercise it was chosen instead of, or null. */
    replaces: string | null;
    /** Whether the open workout has an exercise to put in its place, whatever numbers are entered. */
    can_replace: boolean;
    sets: WorkoutSet[];
    last_date: string | null;
    last_note: string | null;
    last_sets: SetResult[];
}

/** An exercise that can take the place of another one, with the targets it would have. */
export interface Alternative {
    exercise: Exercise;
    rest_sec: number;
    sets: { target_amount: number; target_weight_kg: number | null }[];
    /** The last finished workout with a result for it, or null. */
    last_date: string | null;
    /** True for the routine's own exercise, after a replacement. */
    original: boolean;
}

/** What can replace an exercise, and the muscles its group targets. */
export interface Replacements {
    muscles: string[];
    alternatives: Alternative[];
}

/** One workout in a list. Times are UTC, without a time zone; `finished_at` is null while it is open. */
export interface WorkoutSummary {
    id: number;
    routine_name: string;
    training_id: number | null;
    started_at: string;
    finished_at: string | null;
    sets_done: number;
    /** The sets that are not skipped. */
    set_count: number;
    sets_skipped: number;
    /** Repetitions × weight, added over the sets. */
    total_weight_kg: number;
}

/** The weight lifted in one finished workout. */
export interface WorkoutTotal {
    workout_id: number;
    started_at: string;
    total_weight_kg: number;
}

/** One workout. `asks_rpe` is true when finishing it completes a plan training. */
export interface Workout extends WorkoutSummary {
    body_weight_kg: number | null;
    asks_rpe: boolean;
    exercises: WorkoutExercise[];
}

/**
 * One exercise in one finished workout. `volume` is null when a needed body weight is unknown;
 * `one_rep_max_kg`, an estimate, is null without a set of 1 to 12 repetitions with a weight.
 */
export interface ExerciseSession {
    workout_id: number;
    started_at: string;
    volume: number | null;
    one_rep_max_kg: number | null;
    best_weight_kg: number | null;
    note: string | null;
    sets: SetResult[];
}

/** The finished workouts of one exercise, oldest first. */
export interface ExerciseHistory {
    exercise: Exercise;
    sessions: ExerciseSession[];
}

/** A workout API error, with the HTTP status and the server's explanation when it gave one. */
export class WorkoutApiError extends Error {
    /**
     * @param status - HTTP status of the response
     * @param detail - The `detail` field of the response body, or a generic sentence
     */
    constructor(public readonly status: number, public readonly detail: string) {
        super(detail);
        this.name = "WorkoutApiError";
    }
}

/**
 * The sentence to show for a failed request.
 *
 * @param error - What the request threw
 * @returns The server's explanation, or that the server cannot be reached
 */
export const workoutErrorText = (error: unknown): string =>
    error instanceof WorkoutApiError ? error.detail : "The server cannot be reached.";

/**
 * Send a request to a workout route with the stored token.
 *
 * @param path - Route below `/workout`, empty or starting with `/`
 * @param method - HTTP method
 * @param body - JSON body, none when undefined
 * @returns The decoded JSON body, or null for 204
 * @throws WorkoutApiError when the response is not 2xx; the `fetch` error without a response
 */
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    handleUnauthorized(response);
    if (!response.ok) {
        const content = await response.json().catch(() => ({}));
        const detail = typeof content.detail === "string" ? content.detail : `Request failed: ${response.status}`;
        throw new WorkoutApiError(response.status, detail);
    }
    return response.status === 204 ? (null as T) : response.json();
}

/**
 * Fetch the routines with their current targets.
 *
 * @returns The routines
 */
export const fetchRoutines = (): Promise<Routine[]> => request("/routines");

/**
 * Replace the target of one set of a routine.
 *
 * @param setId - The routine's set
 * @param amount - Repetitions or seconds
 * @param weightKg - The weight; negative for assistance, null for a bodyweight exercise
 * @returns The stored target
 */
export const saveTarget = (setId: number, amount: number, weightKg: number | null): Promise<RoutineSet> =>
    request(`/routines/sets/${setId}`, "PATCH", { target_amount: amount, target_weight_kg: weightKg });

/**
 * Fetch the workouts, latest first; the open one has no `finished_at`.
 *
 * @param limit - How many
 * @param offset - How many to skip
 * @returns The workouts
 */
export const fetchWorkouts = (limit = 50, offset = 0): Promise<WorkoutSummary[]> =>
    request(`?limit=${limit}&offset=${offset}`);

/**
 * Fetch the weight lifted in every finished workout.
 *
 * @returns The totals, oldest first
 */
export const fetchTotals = (): Promise<WorkoutTotal[]> => request("/totals");

/**
 * Fetch one workout.
 *
 * @param id - The workout
 * @returns Its exercises, targets and results
 */
export const fetchWorkout = (id: number): Promise<Workout> => request(`/${id}`);

/**
 * Start a workout.
 *
 * @param routineId - The routine
 * @param trainingId - The plan training it counts for; the current week's when omitted
 * @returns The open workout
 * @throws WorkoutApiError 409 when another workout is open
 */
export const startWorkout = (routineId: number, trainingId?: number): Promise<Workout> =>
    request("", "POST", { routine_id: routineId, training_id: trainingId ?? null });

/**
 * Save one number of a set, or whether it is skipped.
 *
 * @param setId - The workout's set
 * @param change - `amount` or `weight_kg`, null clears it; or `skipped`, true clears both numbers
 * @returns The stored set
 */
export const saveSet = (
    setId: number,
    change: { amount?: number | null; weight_kg?: number | null; skipped?: boolean },
): Promise<WorkoutSet> => request(`/sets/${setId}`, "PATCH", change);

/**
 * Add a set to an exercise of the open workout, with the target of its last set. The routine stays as it is.
 *
 * @param workoutExerciseId - The exercise of the workout
 * @returns The new set, one per side for a one-sided exercise
 */
export const addSet = (workoutExerciseId: number): Promise<WorkoutSet[]> =>
    request("/sets", "POST", { workout_exercise_id: workoutExerciseId });

/**
 * Fetch the exercises that can replace one of the open workout.
 *
 * @param workoutExerciseId - The exercise of the workout
 * @returns The other exercises of its group that are not in the workout
 */
export const fetchReplacements = (workoutExerciseId: number): Promise<Replacements> =>
    request(`/replacements/${workoutExerciseId}`);

/**
 * Put another exercise in the place of one of the open workout. The routine stays as it is.
 *
 * @param workoutExerciseId - The exercise of the workout
 * @param exerciseId - The exercise to do instead
 * @returns The workout, with new sets for that place
 * @throws WorkoutApiError 409 when a number of the exercise is entered
 */
export const replaceExercise = (workoutExerciseId: number, exerciseId: number): Promise<Workout> =>
    request(`/replacements/${workoutExerciseId}`, "POST", { exercise_id: exerciseId });

/**
 * Save the note of one exercise of a workout.
 *
 * @param workoutExerciseId - The exercise of the workout
 * @param note - The note; an empty text removes it
 */
export const saveNote = async (workoutExerciseId: number, note: string): Promise<void> => {
    await request(`/notes/${workoutExerciseId}`, "PATCH", { note });
};

/**
 * Finish a workout: makes its results the next targets and completes the plan training.
 *
 * @param id - The workout
 * @param rpe - The RPE (1–10), when it completes a training
 * @returns The finished workout and how many targets changed
 */
export const finishWorkout = (id: number, rpe: number | null): Promise<{ workout: Workout; targets_changed: number }> =>
    request(`/${id}/finish`, "POST", { rpe });

/**
 * Delete a workout. Targets it changed and the training it completed stay.
 *
 * @param id - The workout
 */
export const deleteWorkout = async (id: number): Promise<void> => {
    await request(`/${id}`, "DELETE");
};

/**
 * Fetch the exercises that have a finished workout.
 *
 * @returns The exercises, by name
 */
export const fetchExercises = (): Promise<Exercise[]> => request("/exercises");

/**
 * Fetch the finished workouts of one exercise.
 *
 * @param id - The exercise
 * @returns Its history, oldest first
 */
export const fetchExerciseHistory = (id: number): Promise<ExerciseHistory> => request(`/exercises/${id}/history`);
