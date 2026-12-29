import { describe, it, expect } from "vitest";
import type { Exercise, SetResult, WorkoutExercise } from "@/services/workoutService";
import {
    durationSec, exerciseDetails, formatCountdown, formatResults, formatSet, formatTotal, formatUtc, formatWeight, isSetDone,
    parseNumber, totalWeight,
} from "./workoutFormat";

const exercise = (fields: Partial<Exercise> = {}): Exercise => ({
    id: 1, name: "Example Press", measure: "REPS", load: "WEIGHTED", per_dumbbell: false, one_sided: false, ...fields,
});

const result = (fields: Partial<SetResult>): SetResult => ({
    set_number: 1, side: "BOTH", amount: null, weight_kg: null, ...fields,
});

describe("workoutFormat", () => {
    it("writes a set", () => {
        expect(formatSet(exercise(), 10, 22.5)).toBe("10 × 22.5 kg");
        expect(formatSet(exercise({ load: "ASSISTED" }), 8, -20)).toBe("8 × −20 kg");
        expect(formatSet(exercise({ load: "BODYWEIGHT", measure: "SECONDS" }), 45, null)).toBe("45 s");
        expect(formatSet(exercise(), null, 20)).toBe("–");
        expect(formatWeight(20)).toBe("20 kg");
    });

    it("writes the results of both sides together", () => {
        const sets = [
            result({ side: "LEFT", amount: 10, weight_kg: 15 }),
            result({ side: "RIGHT", amount: 9, weight_kg: 15 }),
            result({ set_number: 2, side: "LEFT", amount: 8, weight_kg: 15 }),
            result({ set_number: 2, side: "RIGHT" }),
        ];
        expect(formatResults(exercise({ one_sided: true }), sets)).toBe("10 × 15 kg / 9 × 15 kg, 8 × 15 kg / –");
    });

    it("says how an exercise is done", () => {
        expect(exerciseDetails(exercise())).toBe("");
        expect(exerciseDetails(exercise({ per_dumbbell: true, one_sided: true }))).toBe("per dumbbell · each side");
    });

    it("reads typed numbers, with a comma or a point", () => {
        expect(parseNumber("22,5", 1000, true)).toBe(22.5);
        expect(parseNumber(" 22.", 1000, true)).toBe(22);
        expect(parseNumber("", 1000, true)).toBeNull();
        for (const text of ["abc", "-5", "1001", "1e3"]) expect(parseNumber(text, 1000, true)).toBeUndefined();
        expect(parseNumber("10.5", 3600, false)).toBeUndefined();
    });

    it("needs a weight, except for a bodyweight exercise", () => {
        expect(isSetDone(exercise(), result({ amount: 10 }))).toBe(false);
        expect(isSetDone(exercise(), result({ amount: 0, weight_kg: 0 }))).toBe(true);
        expect(isSetDone(exercise({ load: "BODYWEIGHT" }), result({ amount: 10 }))).toBe(true);
    });

    it("adds up the weight lifted, as the API does", () => {
        const item = (fields: Partial<Exercise>, ...sets: [number | null, number | null][]) => ({
            exercise: exercise(fields), sets: sets.map(([amount, weight_kg]) => result({ amount, weight_kg })),
        }) as WorkoutExercise;
        const exercises = [
            item({ per_dumbbell: true }, [10, 20], [8, null]),
            item({ one_sided: true }, [10, 15], [8, 15]),
            item({ load: "ASSISTED" }, [6, -20]),
            item({ load: "BODYWEIGHT", measure: "SECONDS" }, [60, null]),
            item({ measure: "SECONDS" }, [60, 20]),
        ];
        expect(totalWeight({ exercises, body_weight_kg: 70 })).toBe(970);
        expect(totalWeight({ exercises, body_weight_kg: null })).toBe(670);
        expect([0, 999.6, 12345, 1234567].map(formatTotal)).toEqual(["0 kg", "1,000 kg", "12,345 kg", "1,234,567 kg"]);
    });

    it("measures a workout, until now while it is open", () => {
        const started_at = "2026-01-05T18:00:00";
        expect(durationSec({ started_at, finished_at: "2026-01-05T18:50:30" })).toBe(3030);
        expect(durationSec({ started_at, finished_at: null }, new Date("2026-01-05T18:01:00Z"))).toBe(60);
        expect(durationSec({ started_at, finished_at: null }, new Date("2026-01-05T17:59:00Z"))).toBe(0);
    });

    it("writes times", () => {
        const local = new Date(2026, 2, 3, 19, 5);
        expect(formatUtc(local.toISOString().slice(0, 19))).toBe("Tue 3 Mar 2026, 19:05");
        expect(formatCountdown(90)).toBe("1:30");
        expect(formatCountdown(5)).toBe("0:05");
    });
});
