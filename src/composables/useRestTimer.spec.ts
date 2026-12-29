import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "@/__tests__/utils/memoryStorage";
import { effectScope, type EffectScope } from "vue";

vi.mock("@/services/restAlarm", () => ({
    playTones: vi.fn(),
    scheduleAlarm: vi.fn(async () => false),
    cancelAlarm: vi.fn(async () => undefined),
}));

import * as alarm from "@/services/restAlarm";
import { useRestTimer, type RestTimer } from "./useRestTimer";

const mocked = vi.mocked(alarm);

describe("useRestTimer", () => {
    let scopes: EffectScope[] = [];

    const timer = (): RestTimer => {
        const scope = effectScope();
        scopes.push(scope);
        return scope.run(() => useRestTimer())!;
    };

    beforeEach(() => {
        vi.stubGlobal("localStorage", memoryStorage());
        vi.clearAllMocks();
        vi.useFakeTimers();
    });

    afterEach(() => {
        scopes.forEach((scope) => scope.stop());
        scopes = [];
        vi.useRealTimers();
    });

    it("counts down and plays the tones once at the end", async () => {
        const { secondsLeft, resting, start } = timer();
        start(90, "Next: Example Press, set 2");
        expect(secondsLeft.value).toBe(90);
        await vi.advanceTimersByTimeAsync(30_000);
        expect(secondsLeft.value).toBe(60);
        expect(mocked.playTones).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(61_000);
        expect(resting.value).toBe(false);
        expect(mocked.playTones).toHaveBeenCalledTimes(1);
    });

    it("leaves the sound to the Android notification when it is scheduled", async () => {
        mocked.scheduleAlarm.mockResolvedValueOnce(true);
        const { start } = timer();
        start(10, "Next");
        await vi.advanceTimersByTimeAsync(11_000);
        expect(mocked.scheduleAlarm).toHaveBeenCalledTimes(1);
        expect(mocked.playTones).not.toHaveBeenCalled();
    });

    it("skips without a sound and cancels the notification", async () => {
        const { resting, start, skip } = timer();
        start(10, "Next");
        skip();
        expect(resting.value).toBe(false);
        await vi.advanceTimersByTimeAsync(11_000);
        expect(mocked.playTones).not.toHaveBeenCalled();
        expect(mocked.cancelAlarm).toHaveBeenCalled();
    });

    it("continues after the page is opened again", async () => {
        timer().start(60, "Next");
        await vi.advanceTimersByTimeAsync(20_000);
        scopes[0]!.stop();
        expect(timer().secondsLeft.value).toBe(40);
    });

    it("ends without a sound when the phone had paused the page past the end", () => {
        const { resting, start } = timer();
        start(10, "Next");
        vi.setSystemTime(Date.now() + 60_000);
        vi.advanceTimersByTime(250);
        expect(resting.value).toBe(false);
        expect(mocked.playTones).not.toHaveBeenCalled();
    });
});
