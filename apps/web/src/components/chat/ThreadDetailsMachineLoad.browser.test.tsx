import { expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { BatteryRow } from "./ThreadDetailsMachineLoad";

it.each([
  [{ percent: 81, state: "charging" }, "Battery: 81%. Charging", true],
  [{ percent: 80, state: "plugged-in" }, "Battery: 80%. Plugged in, not charging", false],
  [{ percent: 9, state: "on-battery" }, "Battery: 9%. On battery", false],
] as const)("shows a battery at %o", async (battery, name, bolt) => {
  await using screen = await render(<BatteryRow battery={battery} />);
  const row = screen.getByLabelText(name, { exact: true });
  await expect.element(row).toBeVisible();
  expect(row.element().querySelector("svg") !== null).toBe(bolt);
});
