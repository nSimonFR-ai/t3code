import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { getSoundWhileLocked } from "./soundWhileLocked";

const STORAGE_KEY = "t3code:fork:sound-while-locked:v1";

describe("sound while the screen is locked preference", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to playing", () => {
    expect(getSoundWhileLocked()).toBe(true);
  });

  it("reads back a saved mute", () => {
    store.set(STORAGE_KEY, "false");
    expect(getSoundWhileLocked()).toBe(false);
  });
});
