import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadPopOutAvailability } from "@t3tools/client-runtime/state/thread-relationships";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";
import { SquareArrowOutUpRightIcon } from "lucide-react";

import { usePopOutThread } from "../../hooks/useThreadActions";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import type { MessageResolver } from "../../i18n/messages";
import { Button } from "../ui/button";
import { stackedThreadToast, toastManager } from "../ui/toast";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

// Fork-only (see spec.md): localStorage, not ClientSettings, which the Mac app's
// upstream main process would drop.
const DISMISSED_KEY = "t3code:fork:pop-out-hint-dismissed:v1";
const MAX_DISMISSED = 200;
const DismissedThreads = Schema.Array(Schema.String);

/**
 * While the user types in a delegated child, says where its replies go: each message the user
 * sends here reports back to the parent agent, which wakes for it. Offers Pop out instead.
 */
export function usePopOutHintBannerItem(input: {
  readonly shell: EnvironmentThreadShell | null;
  readonly parentTitle: string | null;
  readonly composerHasText: boolean;
  readonly resolve: MessageResolver;
}): ComposerBannerStackItem | null {
  const resolve = input.resolve;
  const [dismissed, setDismissed] = useLocalStorage(DISMISSED_KEY, [], DismissedThreads);
  const popOutThread = usePopOutThread();
  const shell = input.shell;
  if (shell === null || !input.composerHasText) return null;
  const availability = threadPopOutAvailability(shell.source);
  if (availability === "unsupported") return null;
  const key = `${shell.environmentId}:${shell.id}`;
  if (dismissed.includes(key)) return null;
  const parent = input.parentTitle ?? resolve(msg("the parent thread"));
  const popOut = async () => {
    const result = await popOutThread(scopeThreadRef(shell.environmentId, shell.id));
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: resolve(msg("Failed to pop out thread")),
          description:
            thrownErrorMessage(squashAtomCommandFailure(result), resolve) ??
            resolve(msg("An error occurred.")),
        }),
      );
    }
  };
  return {
    id: "pop-out-hint",
    variant: "info",
    // In a narrow composer the default layout pushed Pop out and the close button to a second row.
    layout: "inline",
    icon: <SquareArrowOutUpRightIcon />,
    // One text, so a narrow composer shows a single details button instead of one per part.
    title: (
      <>
        {resolve(msg`Replies here are reported to ${{ parent }}`)}
        <span className="font-normal text-muted-foreground">
          {" · "}
          {availability === "available"
            ? resolve(
                msg(
                  "Pop it out to drive it yourself: it stops reporting and stopping with its parent.",
                ),
              )
            : resolve(
                msg("You can pop it out once its current work finishes and reaches its parent."),
              )}
        </span>
      </>
    ),
    ...(availability === "available"
      ? {
          actions: (
            <Button
              size="xs"
              variant="ghost"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => void popOut()}
            >
              {resolve(msg("Pop out"))}
            </Button>
          ),
        }
      : {}),
    dismissLabel: resolve(msg("Keep reporting")),
    onDismiss: () => setDismissed((current) => [...current, key].slice(-MAX_DISMISSED)),
  };
}
