import { describe, expect, it } from "@effect/vitest";

import { parseLinuxBatteries, parsePmsetBattery } from "./hostBattery.ts";

const pmset = (source: string, battery: string) =>
  `Now drawing from '${source}'\n -InternalBattery-0 (id=21823587)\t${battery} present: true\n`;

describe("parsePmsetBattery", () => {
  it.each([
    ["on battery", pmset("Battery Power", "72%; discharging; 3:14 remaining"), 72, "on-battery"],
    ["no estimate yet", pmset("Battery Power", "9%; discharging; (no estimate)"), 9, "on-battery"],
    ["charging", pmset("AC Power", "41%; charging; 1:20 remaining"), 41, "charging"],
    [
      "finishing charge",
      pmset("AC Power", "97%; finishing charge; 0:10 remaining"),
      97,
      "charging",
    ],
    ["full", pmset("AC Power", "100%; charged; 0:00 remaining"), 100, "plugged-in"],
    ["held at 80%", pmset("AC Power", "80%; AC attached; not charging"), 80, "plugged-in"],
  ])("reads a Mac %s", (_name, output, percent, state) => {
    expect(parsePmsetBattery(output)).toEqual({ percent, state });
  });

  it.each([
    ["a Mac without a battery", "Now drawing from 'AC Power'\n"],
    [
      "a UPS",
      "Now drawing from 'AC Power'\n -Back-UPS ES 700 (id=1)\t100%; charged present: true\n",
    ],
    ["a failed command", ""],
  ])("finds none for %s", (_name, output) => {
    expect(parsePmsetBattery(output)).toBeNull();
  });
});

const uevent = (fields: Record<string, string | number>) =>
  Object.entries(fields)
    .map(([name, value]) => `POWER_SUPPLY_${name}=${value}\n`)
    .join("");
const mains = uevent({ NAME: "AC", TYPE: "Mains", ONLINE: 1 });
const laptop = (CAPACITY: number, STATUS: string) =>
  uevent({ NAME: "BAT0", TYPE: "Battery", STATUS, PRESENT: 1, CAPACITY, CAPACITY_LEVEL: "Normal" });

describe("parseLinuxBatteries", () => {
  it.each([
    ["Discharging", "on-battery"],
    ["Charging", "charging"],
    ["Full", "plugged-in"],
    ["Not charging", "plugged-in"],
  ])("maps %s to %s", (status, state) => {
    expect(parseLinuxBatteries([mains, laptop(64, status)])).toEqual({ percent: 64, state });
  });

  it("averages two batteries, of which one is in use", () => {
    expect(parseLinuxBatteries([laptop(100, "Not charging"), laptop(41, "Discharging")])).toEqual({
      percent: 71,
      state: "on-battery",
    });
  });

  it("ignores a game controller's battery, an empty bay and an unreadable charge", () => {
    const controller = uevent({
      TYPE: "Battery",
      STATUS: "Charging",
      PRESENT: 1,
      CAPACITY: 85,
      SCOPE: "Device",
    });
    const emptyBay = uevent({ TYPE: "Battery", STATUS: "Unknown", PRESENT: 0, CAPACITY: 0 });
    const unreadable = uevent({ TYPE: "Battery", STATUS: "Unknown", PRESENT: 1 });
    expect(parseLinuxBatteries([controller, emptyBay, unreadable, mains, ""])).toBeNull();
  });
});
