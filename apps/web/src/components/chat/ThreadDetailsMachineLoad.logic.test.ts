import { describe, expect, it } from "vite-plus/test";

import { batteryTone } from "./ThreadDetailsMachineLoad.logic";

describe("batteryTone", () => {
  it.each([
    [21, "on-battery", null],
    [20, "on-battery", "warning"],
    [10, "on-battery", "error"],
    [10, "charging", null],
    [10, "plugged-in", null],
  ] as const)("colors %i%% %s as %s", (percent, state, tone) => {
    expect(batteryTone({ percent, state })).toBe(tone);
  });
});
