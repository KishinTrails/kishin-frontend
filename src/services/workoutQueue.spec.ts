import { describe, it, expect, beforeEach, vi } from "vitest";
import { memoryStorage } from "@/__tests__/utils/memoryStorage";

vi.mock("./workoutService", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./workoutService")>()),
    saveSet: vi.fn(),
    saveNote: vi.fn(),
}));

import { applyPending, enqueue, flush, pendingCount } from "./workoutQueue";
import { saveNote, saveSet, WorkoutApiError, type Workout } from "./workoutService";

const mockedSet = vi.mocked(saveSet);
const mockedNote = vi.mocked(saveNote);

describe("workoutQueue", () => {
    beforeEach(() => {
        vi.stubGlobal("localStorage", memoryStorage());
        vi.resetAllMocks();
    });

    it("sends the changes and forgets them", async () => {
        enqueue({ field: "amount", id: 1, value: 9 });
        enqueue({ field: "weight_kg", id: 1, value: 22.5 });
        enqueue({ field: "note", id: 4, value: "Example note" });
        expect(pendingCount()).toBe(3);
        expect(await flush()).toEqual([]);
        expect(mockedSet.mock.calls).toEqual([[1, { amount: 9 }], [1, { weight_kg: 22.5 }]]);
        expect(mockedNote).toHaveBeenCalledWith(4, "Example note");
        expect(pendingCount()).toBe(0);
    });

    it("keeps the changes without network and sends the last value later", async () => {
        mockedSet.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        enqueue({ field: "amount", id: 1, value: 9 });
        await flush();
        expect(pendingCount()).toBe(1);
        enqueue({ field: "amount", id: 1, value: 10 });
        expect(pendingCount()).toBe(1);
        await flush();
        expect(mockedSet).toHaveBeenLastCalledWith(1, { amount: 10 });
        expect(pendingCount()).toBe(0);
    });

    it.each([401, 500, 503])("keeps the changes after a %i", async (status) => {
        mockedSet.mockRejectedValueOnce(new WorkoutApiError(status, "Later."));
        enqueue({ field: "amount", id: 1, value: 9 });
        expect(await flush()).toEqual([]);
        expect(pendingCount()).toBe(1);
    });

    it("drops a refused change, reports it, and sends the others", async () => {
        mockedSet.mockRejectedValueOnce(new WorkoutApiError(409, "The workout is finished."));
        enqueue({ field: "amount", id: 1, value: 9 });
        enqueue({ field: "amount", id: 2, value: 8 });
        expect(await flush()).toEqual(["The workout is finished."]);
        expect(mockedSet).toHaveBeenCalledTimes(2);
        expect(pendingCount()).toBe(0);
    });

    it("sends a value changed while the old one was being sent", async () => {
        mockedSet.mockImplementationOnce(async () => {
            enqueue({ field: "amount", id: 1, value: 12 });
            return {} as never;
        });
        enqueue({ field: "amount", id: 1, value: 1 });
        await flush();
        expect(mockedSet.mock.calls.map((call) => call[1])).toEqual([{ amount: 1 }, { amount: 12 }]);
        expect(pendingCount()).toBe(0);
    });

    it("drops the waiting numbers of a set that is skipped, and shows it skipped", async () => {
        mockedSet.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        enqueue({ field: "amount", id: 1, value: 9 });
        await flush();
        enqueue({ field: "skipped", id: 1, value: true });
        const read = () => ({ exercises: [{ id: 4, note: null, sets: [{ id: 1, amount: 5, weight_kg: 20, skipped: false }] }] }) as unknown as Workout;
        expect(applyPending(read()).exercises[0]!.sets[0]).toEqual({ id: 1, amount: null, weight_kg: null, skipped: true });
        enqueue({ field: "skipped", id: 1, value: false });
        enqueue({ field: "amount", id: 1, value: 8 });
        expect(applyPending(read()).exercises[0]!.sets[0]).toEqual({ id: 1, amount: 8, weight_kg: 20, skipped: false });
        mockedSet.mockClear();
        await flush();
        expect(mockedSet.mock.calls).toEqual([[1, { skipped: false }], [1, { amount: 8 }]]);
    });

    it("puts waiting changes into a workout read from the server", () => {
        enqueue({ field: "weight_kg", id: 1, value: 25 });
        enqueue({ field: "amount", id: 1, value: null });
        enqueue({ field: "note", id: 4, value: "" });
        const workout = {
            exercises: [{ id: 4, note: "old", sets: [{ id: 1, amount: 5, weight_kg: 20 }, { id: 2, amount: 6, weight_kg: 20 }] }],
        } as unknown as Workout;
        applyPending(workout);
        expect(workout.exercises[0]!.note).toBeNull();
        expect(workout.exercises[0]!.sets).toEqual([{ id: 1, amount: null, weight_kg: 25 }, { id: 2, amount: 6, weight_kg: 20 }]);
    });
});
