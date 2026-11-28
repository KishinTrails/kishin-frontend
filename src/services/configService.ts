/**
 * configService.ts — Reads the server's settings that the app needs after login, from
 * `/config`: today only the map's default centre. It is read from the server, and not built
 * into the app, so that a build published in a public image holds no private place.
 * Does not own: the build-time centre and its validation (see `utils/mapCenter.ts`).
 */

import { getToken, handleUnauthorized } from "./authService";

const API_BASE = `${import.meta.env.VITE_API_BASE}/config`;

/** What `/config` answers. */
interface ClientConfig {
    default_center?: { lat?: unknown, lon?: unknown };
}

/**
 * Whether a value is a finite number between -limit and limit.
 *
 * @param value - The value from the server
 * @param limit - 90 for a latitude, 180 for a longitude
 * @returns True for a usable coordinate
 */
function isCoordinate(value: unknown, limit: number): value is number {
    return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
}

/**
 * The server's default map centre.
 *
 * @returns The centre, or null when the request fails, the token is refused, or the answer
 *          holds no valid coordinate (the caller keeps the build's centre)
 */
export async function fetchDefaultCenter(): Promise<{ lat: number, lng: number } | null> {
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    try {
        const response = await fetch(API_BASE, { headers });
        if (handleUnauthorized(response) || !response.ok) return null;
        const config: ClientConfig = await response.json();
        const lat = config.default_center?.lat;
        const lon = config.default_center?.lon;
        if (!isCoordinate(lat, 90) || !isCoordinate(lon, 180)) return null;
        return { lat, lng: lon };
    } catch {
        return null;
    }
}
