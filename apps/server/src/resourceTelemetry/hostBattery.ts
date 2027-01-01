import type { HostBatterySnapshot } from "@t3tools/contracts";

const percentFrom = (text: string | undefined): number | null =>
  text !== undefined && /^\d+$/.test(text) ? Math.min(100, Number(text)) : null;

/** The internal battery from macOS `pmset -g batt`; a UPS or a Mac without a battery reads as null. */
export function parsePmsetBattery(output: string): HostBatterySnapshot | null {
  const match = /InternalBattery[^\n]*?\s(\d+)%;\s*([^;\n]+)/.exec(output);
  const percent = percentFrom(match?.[1]);
  if (percent === null) return null;
  // A full or held-back battery on a charger reads "charged" or "AC attached; not charging".
  const state = /^(?:charging|finishing charge)$/.test(match?.[2]?.trim() ?? "")
    ? "charging"
    : output.includes("drawing from 'AC Power'")
      ? "plugged-in"
      : "on-battery";
  return { percent, state };
}

/** The host's own batteries from the `uevent` files of Linux `/sys/class/power_supply`. */
export function parseLinuxBatteries(uevents: ReadonlyArray<string>): HostBatterySnapshot | null {
  const batteries = uevents.flatMap((uevent) => {
    const field = (name: string) =>
      new RegExp(`^POWER_SUPPLY_${name}=(.*)$`, "m").exec(uevent)?.[1]?.trim();
    // Scope "Device" is the battery of a mouse, headset or game controller.
    if (field("TYPE") !== "Battery" || field("SCOPE") === "Device" || field("PRESENT") === "0") {
      return [];
    }
    const percent = percentFrom(field("CAPACITY"));
    return percent === null ? [] : [{ percent, status: field("STATUS") }];
  });
  if (batteries.length === 0) return null;
  const has = (status: string) => batteries.some((battery) => battery.status === status);
  return {
    percent: Math.round(
      batteries.reduce((sum, battery) => sum + battery.percent, 0) / batteries.length,
    ),
    state: has("Charging") ? "charging" : has("Discharging") ? "on-battery" : "plugged-in",
  };
}
