import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("./authService", () => ({ getToken: vi.fn(() => "mock-token"), handleUnauthorized: vi.fn() }));

import {
    addSet, deleteWorkout, fetchExerciseHistory, fetchWorkouts, fetchReplacements, finishWorkout, replaceExercise, saveNote, saveSet, saveTarget, startWorkout,
    WorkoutApiError, workoutErrorText,
} from "./workoutService";

const BASE = `${import.meta.env.VITE_API_BASE}/workout`;

describe("workoutService", () => {
    let mockFetch: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
        vi.stubGlobal("fetch", mockFetch);
    });

    it("sends each request to its route, with the token", async () => {
        await fetchWorkouts(1);
        await startWorkout(3);
        await startWorkout(3, 7);
        await saveSet(5, { weight_kg: 22.5 });
        await saveNote(6, "Example note");
        await finishWorkout(8, null);
        await saveTarget(9, 10, -20);
        await fetchExerciseHistory(2);
        await addSet(6);
        await fetchReplacements(6);
        await replaceExercise(6, 4);
        const calls = mockFetch.mock.calls.map(([url, init]) => [init.method, url.slice(BASE.length), init.body && JSON.parse(init.body)]);
        expect(calls).toEqual([
            ["GET", "?limit=1&offset=0", undefined],
            ["POST", "", { routine_id: 3, training_id: null }],
            ["POST", "", { routine_id: 3, training_id: 7 }],
            ["PATCH", "/sets/5", { weight_kg: 22.5 }],
            ["PATCH", "/notes/6", { note: "Example note" }],
            ["POST", "/8/finish", { rpe: null }],
            ["PATCH", "/routines/sets/9", { target_amount: 10, target_weight_kg: -20 }],
            ["GET", "/exercises/2/history", undefined],
            ["POST", "/sets", { workout_exercise_id: 6 }],
            ["GET", "/replacements/6", undefined],
            ["POST", "/replacements/6", { exercise_id: 4 }],
        ]);
        expect(mockFetch.mock.calls[0]![1].headers.Authorization).toBe("Bearer mock-token");
    });

    it("accepts 204", async () => {
        mockFetch.mockResolvedValueOnce({ ok: true, status: 204 });
        await expect(deleteWorkout(1)).resolves.toBeUndefined();
    });

    it("explains a refusal, and a missing network", async () => {
        mockFetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ detail: "Another workout is open." }) });
        const refused = await startWorkout(3).catch((error) => error);
        expect(refused).toBeInstanceOf(WorkoutApiError);
        expect(workoutErrorText(refused)).toBe("Another workout is open.");
        expect(workoutErrorText(new TypeError("Failed to fetch"))).toBe("The server cannot be reached.");
    });
});
