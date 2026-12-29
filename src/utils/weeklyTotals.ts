/**
 * weeklyTotals.ts — Adds up daily values into Monday-to-Sunday weeks, for the weekly charts of the
 * runs and of the workouts. Plain functions, testable without a DOM.
 * Does not own: fetching the days (see `services/athleteService.ts`) or drawing the charts.
 */

import type { DailyActivities } from "@/services/athleteService";
import { addDays, longDate, monday, type DayValue } from "./activityGrid";

/** The totals of one week; `week` is the ISO day of its Monday. */
export interface WeekTotal {
    week: string;
    count: number;
    distance_km: number;
    moving_sec: number;
}

/**
 * One row per week, oldest first, ending with the week of `today`. Weeks without an activity
 * are included with zeros; days outside the weeks are ignored.
 *
 * @param days - Daily totals
 * @param today - ISO day string of today
 * @param weeks - Number of weeks; defaults to 52
 * @returns The weekly totals
 */
export function weeklyTotals(days: DailyActivities[], today: string, weeks = 52): WeekTotal[] {
    const lastMonday = monday(today);
    const totals: WeekTotal[] = [];
    const byWeek = new Map<string, WeekTotal>();
    for (let index = weeks - 1; index >= 0; index--) {
        const week = addDays(lastMonday, -7 * index);
        const total = { week, count: 0, distance_km: 0, moving_sec: 0 };
        totals.push(total);
        byWeek.set(week, total);
    }

    for (const day of days) {
        const total = byWeek.get(monday(day.date));
        if (!total) continue;
        total.count += day.count;
        total.distance_km += day.distance_km;
        total.moving_sec += day.moving_sec;
    }
    return totals;
}

/**
 * One value per week, oldest first, ending with the week of `today`. Weeks without a value are
 * included with zero; days outside the weeks are ignored.
 *
 * @param days - Values, several a day allowed
 * @param today - ISO day string of today
 * @param weeks - Number of weeks; defaults to 52
 * @returns The sums; `date` is the ISO day of the week's Monday
 */
export function weeklySums(days: DayValue[], today: string, weeks = 52): DayValue[] {
    const sums = new Map<string, number>();
    for (const { date, value } of days) sums.set(monday(date), (sums.get(monday(date)) ?? 0) + value);
    return Array.from({ length: weeks }, (_, index) => {
        const date = addDays(monday(today), -7 * (weeks - 1 - index));
        return { date, value: sums.get(date) ?? 0 };
    });
}

/**
 * The highest value of each week, oldest first, ending with the week of `today`.
 *
 * @param days - Values, several a day allowed; negative ones too
 * @param today - ISO day string of today
 * @param weeks - Number of weeks; defaults to 52
 * @returns One entry per week, null for a week without a value; `date` is the ISO day of its Monday
 */
export function weeklyMaxima(days: DayValue[], today: string, weeks = 52): { date: string; value: number | null }[] {
    return weeklySums([], today, weeks).map(({ date }) => {
        const values = days.filter((day) => monday(day.date) === date).map((day) => day.value);
        return { date, value: values.length ? Math.max(...values) : null };
    });
}

/**
 * The label of a week on a chart.
 *
 * @param week - ISO day of its Monday
 * @returns Day and month, for example `2 Mar`
 */
export const weekLabel = (week: string): string => longDate(week).split(" ").slice(1, 3).join(" ");
