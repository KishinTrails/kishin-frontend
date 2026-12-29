/**
 * workoutFormat.ts — Texts and small computations of the workout pages: a set as text, reading a
 * typed number, whether a set is fully entered, and UTC times of the game database as local ones.
 * Plain functions, testable without a DOM.
 * Does not own: the progression of the targets, which the API computes.
 */

import type { Exercise, SetResult, WorkoutExercise } from "@/services/workoutService";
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
 * Whether a set is done on every side.
 *
 * @param item - The exercise of the workout
 * @param setNumber - The set
 * @returns True when each side has its numbers
 */
export const isSetNumberDone = (item: WorkoutExercise, setNumber: number): boolean =>
    item.sets.filter((set) => set.set_number === setNumber).every((set) => isSetDone(item.exercise, set));

/**
 * A UTC time of the game database (ISO without a time zone) as a local day and time.
 *
 * @param iso - For example `2026-03-03T18:05:00`
 * @returns For example `Tue 3 Mar 2026, 19:05` in Paris
 */
export function formatUtc(iso: string): string {
    const date = new Date(`${iso}Z`);
    const time = [date.getHours(), date.getMinutes()].map((value) => String(value).padStart(2, "0")).join(":");
    return `${longDate(todayIso(date))}, ${time}`;
}

/**
 * Minutes and seconds of a countdown.
 *
 * @param seconds - Whole seconds
 * @returns For example `1:30`
 */
export const formatCountdown = (seconds: number): string =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
