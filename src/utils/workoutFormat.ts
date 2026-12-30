/**
 * workoutFormat.ts — Texts and small computations of the workout pages: a set as text, reading a
 * typed number, whether a set is fully entered, the weight lifted and the duration of a workout,
 * and UTC times of the game database as local ones.
 * Plain functions, testable without a DOM.
 * Does not own: the progression of the targets, which the API computes.
 */

import type { Exercise, SetResult, Workout, WorkoutExercise, WorkoutSet, WorkoutSummary } from "@/services/workoutService";
import { longDate, todayIso } from "@/utils/activityGrid";

/** The highest numbers the API accepts. */
export const MAX_AMOUNT = 3600;
export const MAX_WEIGHT_KG = 1000;

/**
 * A weight in kg, with a real minus sign and no trailing zeros.
 *
 * @param kg - The weight
 * @returns For example `22.5 kg` or `−20 kg`
 */
export const formatWeight = (kg: number): string => `${kg < 0 ? "−" : ""}${Number(Math.abs(kg).toFixed(2))} kg`;

/**
 * Repetitions or seconds, and the weight, of one set.
 *
 * @param exercise - Tells repetitions from seconds
 * @param amount - Repetitions or seconds; null gives `–`
 * @param weightKg - The weight; null leaves it out
 * @returns For example `10 × 20 kg`, `45 s` or `–`
 */
export function formatSet(exercise: Exercise, amount: number | null, weightKg: number | null): string {
    if (amount === null) return "–";
    const count = exercise.measure === "SECONDS" ? `${amount} s` : String(amount);
    return weightKg === null ? count : `${count} × ${formatWeight(weightKg)}`;
}

/** The short name of a side; empty for a set done with both. */
export const SIDE_LABELS: Record<SetResult["side"], string> = { BOTH: "", LEFT: "Left", RIGHT: "Right" };

/**
 * The results of an exercise in one line, set after set.
 *
 * @param exercise - The exercise
 * @param sets - Its results, in order
 * @returns For example `10 × 20 kg, 8 × 22.5 kg`; the two sides of a set are `left / right`
 */
export function formatResults(exercise: Exercise, sets: SetResult[]): string {
    const bySet = new Map<number, string[]>();
    for (const set of sets) {
        bySet.set(set.set_number, [...(bySet.get(set.set_number) ?? []), formatSet(exercise, set.amount, set.weight_kg)]);
    }
    return [...bySet.values()].map((sides) => sides.join(" / ")).join(", ");
}

/**
 * How an exercise is done, for the line under its name.
 *
 * @param exercise - The exercise
 * @returns For example `per dumbbell · each side`; empty when there is nothing to say
 */
export const exerciseDetails = (exercise: Exercise): string =>
    [
        exercise.load === "BODYWEIGHT" ? "bodyweight" : "",
        exercise.load === "ASSISTED" ? "assisted" : "",
        exercise.per_dumbbell ? "per dumbbell" : "",
        exercise.one_sided ? "each side" : "",
    ].filter(Boolean).join(" · ");

/**
 * Reads a typed number. A comma is a decimal separator.
 *
 * @param text - What was typed
 * @param max - The highest value accepted
 * @param decimals - Whether decimals are accepted
 * @returns The number, null for an empty text, or undefined when it is not an accepted number
 */
export function parseNumber(text: string, max: number, decimals: boolean): number | null | undefined {
    const trimmed = text.trim().replace(",", ".");
    if (trimmed === "") return null;
    if (!(decimals ? /^\d+(\.\d*)?$/ : /^\d+$/).test(trimmed)) return undefined;
    const value = Number(trimmed);
    return value <= max ? value : undefined;
}

/**
 * Whether every number of a set is entered.
 *
 * @param exercise - The exercise; a bodyweight one needs no weight
 * @param set - The set
 * @returns True when nothing is missing
 */
export const isSetDone = (exercise: Exercise, set: SetResult): boolean =>
    set.amount !== null && (exercise.load === "BODYWEIGHT" || set.weight_kg !== null);

/**
 * Whether a set is still to do: neither fully entered nor skipped.
 *
 * @param exercise - The exercise
 * @param set - The set
 * @returns True when it is still to do
 */
export const isSetOpen = (exercise: Exercise, set: WorkoutSet): boolean => !set.skipped && !isSetDone(exercise, set);

/**
 * Whether nothing is left to do in a set, on any side.
 *
 * @param item - The exercise of the workout
 * @param setNumber - The set
 * @returns True when each side has its numbers or is skipped
 */
export const isSetNumberDone = (item: WorkoutExercise, setNumber: number): boolean =>
    item.sets.filter((set) => set.set_number === setNumber).every((set) => !isSetOpen(item.exercise, set));

/**
 * How many sets are done, and skipped when there are some.
 *
 * @param workout - The counts of the workout
 * @returns For example `4/5 sets · 1 skipped`
 */
export const formatSetCount = (workout: Pick<WorkoutSummary, "sets_done" | "set_count" | "sets_skipped">): string =>
    `${workout.sets_done}/${workout.set_count} sets${workout.sets_skipped ? ` · ${workout.sets_skipped} skipped` : ""}`;

/**
 * The kilograms lifted in a workout: repetitions × weight, added over its sets. Same rule as
 * `totalWeight` in the API, computed here so that it follows numbers entered without network.
 * A pair of dumbbells counts twice, and an assisted exercise the body weight minus the assistance.
 * Timed and bodyweight exercises, and sets with a number missing, add nothing.
 *
 * @param workout - The workout
 * @returns The total in kg
 */
export function totalWeight(workout: Pick<Workout, "exercises" | "body_weight_kg">): number {
    let total = 0;
    for (const { exercise, sets } of workout.exercises) {
        if (exercise.measure !== "REPS" || exercise.load === "BODYWEIGHT") continue;
        const added = exercise.load === "ASSISTED" ? workout.body_weight_kg : 0;
        if (added === null) continue;
        for (const set of sets) {
            if (set.amount === null || set.weight_kg === null) continue;
            total += set.amount * (added + set.weight_kg) * (exercise.per_dumbbell ? 2 : 1);
        }
    }
    return total;
}

/**
 * A number of kilograms without decimals, with thousands separated.
 *
 * @param kg - The kilograms
 * @returns For example `4,250 kg`
 */
export const formatTotal = (kg: number): string => `${formatCount(kg)} kg`;

/**
 * A whole number with thousands separated.
 *
 * @param value - The number, rounded here
 * @returns For example `4,250`
 */
export const formatCount = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, ",");

/**
 * How long a workout took, or has been open.
 *
 * @param workout - The workout
 * @param now - The time until which an open workout is counted
 * @returns Seconds, at least 0
 */
export const durationSec = (workout: Pick<WorkoutSummary, "started_at" | "finished_at">, now = new Date()): number => {
    const end = workout.finished_at ? Date.parse(`${workout.finished_at}Z`) : now.getTime();
    return Math.max(0, Math.floor((end - Date.parse(`${workout.started_at}Z`)) / 1000));
};

/**
 * The local day of a UTC time of the game database.
 *
 * @param iso - For example `2026-03-03T23:30:00`
 * @returns For example `2026-03-04` in Paris
 */
export const localDay = (iso: string): string => todayIso(new Date(`${iso}Z`));

/**
 * A UTC time of the game database (ISO without a time zone) as a local day and time.
 *
 * @param iso - For example `2026-03-03T18:05:00`
 * @returns For example `Tue 3 Mar 2026, 19:05` in Paris
 */
export function formatUtc(iso: string): string {
    const date = new Date(`${iso}Z`);
    const time = [date.getHours(), date.getMinutes()].map((value) => String(value).padStart(2, "0")).join(":");
    return `${longDate(localDay(iso))}, ${time}`;
}

/**
 * The local day and month of a UTC time of the game database.
 *
 * @param iso - For example `2026-03-03T18:05:00`
 * @returns For example `3 Mar`
 */
export const formatDayMonth = (iso: string): string => formatUtc(iso).split(" ").slice(1, 3).join(" ");

/**
 * Whether a number of an exercise is entered, which prevents replacing it.
 *
 * @param item - The exercise of the workout
 * @returns True when a set has an amount or a weight
 */
export const hasNumbers = (item: WorkoutExercise): boolean =>
    item.sets.some((set) => set.amount !== null || set.weight_kg !== null);

/**
 * Minutes and seconds of a countdown.
 *
 * @param seconds - Whole seconds
 * @returns For example `1:30`
 */
export const formatCountdown = (seconds: number): string =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
