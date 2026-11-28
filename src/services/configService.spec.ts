import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("./authService", () => ({
    getToken: vi.fn(),
    handleUnauthorized: vi.fn(),
}));

import { getToken, handleUnauthorized } from "./authService";
import { fetchDefaultCenter } from "./configService";

const mockGetToken = getToken as ReturnType<typeof vi.fn>;
const mockHandleUnauthorized = handleUnauthorized as ReturnType<typeof vi.fn>;
const URL = `${import.meta.env.VITE_API_BASE}/config`;

function answer(body: unknown, status = 200) {
    return { ok: status < 400, status, json: async () => body };
}

describe("configService", () => {
    let mockFetch: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFetch = vi.fn().mockResolvedValue(answer({ default_center: { lat: 48.8566, lon: 2.3522 } }));
        vi.stubGlobal("fetch", mockFetch);
        mockGetToken.mockReturnValue("mock-token");
        mockHandleUnauthorized.mockReturnValue(false);
    });

    it("returns the server's centre, asked with the token", async () => {
        await expect(fetchDefaultCenter()).resolves.toEqual({ lat: 48.8566, lng: 2.3522 });
        expect(mockFetch).toHaveBeenCalledWith(URL, { headers: { Authorization: "Bearer mock-token" } });
    });

    it("returns null after a 401", async () => {
        mockFetch.mockResolvedValueOnce(answer({ detail: "Not authenticated" }, 401));
        mockHandleUnauthorized.mockReturnValueOnce(true);
        await expect(fetchDefaultCenter()).resolves.toBeNull();
    });

    it("returns null after a server error or a network error", async () => {
        mockFetch.mockResolvedValueOnce(answer({}, 500));
        await expect(fetchDefaultCenter()).resolves.toBeNull();
        mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        await expect(fetchDefaultCenter()).resolves.toBeNull();
    });

    it("returns null for a missing or invalid coordinate", async () => {
        for (const body of [{}, { default_center: { lat: 91, lon: 2 } }, { default_center: { lat: "48", lon: 2 } }]) {
            mockFetch.mockResolvedValueOnce(answer(body));
            await expect(fetchDefaultCenter()).resolves.toBeNull();
        }
    });
});
