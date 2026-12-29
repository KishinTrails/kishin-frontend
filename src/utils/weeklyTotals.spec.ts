import { describe, it, expect } from "vitest";
import { weekLabel, weeklyMaxima, weeklySums, weeklyTotals } from "./weeklyTotals";

const day = (date: string, distance_km: number, moving_sec: number) => ({
    date, count: 1, distance_km, moving_sec, elapsed_sec: moving_sec, ascent_m: 0,
});

describe("weeklyTotals", () => {
    it("adds days into Monday weeks and keeps empty weeks", () => {
        const totals = weeklyTotals(
            [day("2026-03-02", 5, 1800), day("2026-03-04", 10, 3600), day("2026-02-20", 8, 2400)],
            "2026-03-04",
            3,
        );
        expect(totals.map((total) => total.week)).toEqual(["2026-02-16", "2026-02-23", "2026-03-02"]);
        expect(totals.map((total) => total.distance_km)).toEqual([8, 0, 15]);
        expect(totals[2]).toEqual({ week: "2026-03-02", count: 2, distance_km: 15, moving_sec: 5400 });
    });

    it("ignores days before the first week", () => {
        const totals = weeklyTotals([day("2025-01-06", 5, 1800)], "2026-03-04", 2);
        expect(totals.every((total) => total.count === 0)).toBe(true);
    });

    it("has 52 weeks by default", () => {
        expect(weeklyTotals([], "2026-03-04")).toHaveLength(52);
    });
});

describe("weeklySums", () => {
    it("adds values into Monday weeks, keeps empty weeks and ignores older days", () => {
        const days = [["2026-02-01", 9], ["2026-02-20", 100], ["2026-03-02", 50], ["2026-03-04", 25]]
            .map(([date, value]) => ({ date: date as string, value: value as number }));
        expect(weeklySums(days, "2026-03-04", 3)).toEqual([
            { date: "2026-02-16", value: 100 }, { date: "2026-02-23", value: 0 }, { date: "2026-03-02", value: 75 },
        ]);
        expect(weekLabel("2026-03-02")).toBe("2 Mar");
    });
});

describe("weeklyMaxima", () => {
    it("keeps the highest value of a week, negative ones too, and null without one", () => {
        const days = [{ date: "2026-02-20", value: -20 }, { date: "2026-03-02", value: -15 }, { date: "2026-03-04", value: -17.5 }];
        expect(weeklyMaxima(days, "2026-03-04", 3).map((week) => week.value)).toEqual([-20, null, -15]);
    });
});
