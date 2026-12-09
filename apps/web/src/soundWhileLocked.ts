import * as Schema from "effect/Schema";

import { readLocalStorageValue, useLocalStorage } from "./hooks/useLocalStorage";

// Fork-only preference, kept out of ClientSettings on purpose: the Mac app runs
// upstream's Electron main process, which validates ClientSettings against its own
// schema and would drop a key it doesn't know (the toggle reverted on restart).
// The desktop app's own origin keeps this in the renderer's localStorage.
const STORAGE_KEY = "t3code:fork:sound-while-locked:v1";

export function getSoundWhileLocked(): boolean {
  return readLocalStorageValue(STORAGE_KEY, true, Schema.Boolean);
}

export function useSoundWhileLocked(): [boolean, (value: boolean) => void] {
  const [value, setValue] = useLocalStorage(STORAGE_KEY, true, Schema.Boolean);
  return [value, (next) => setValue(next)];
}
