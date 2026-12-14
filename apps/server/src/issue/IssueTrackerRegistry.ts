import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { IssueTrackerKind, SourceControlProviderKind } from "@t3tools/contracts";
import {
  type IssueTrackerError,
  isStandaloneIssueTracker,
  type IssueTrackerApi,
  type StandaloneIssueTrackerApi,
} from "@t3tools/source-control-core/server/IssueTracker";

import * as BuiltInDrivers from "../sourceControl/builtInDrivers.ts";
import * as IssueTrackerHostLive from "./IssueTrackerHostLive.ts";

/**
 * Runs each call of a standalone tracker with its target's workspace root in
 * `IssueTrackerCredentialProject`, so the tracker signs it with that project's own key.
 */
export function withProjectCredentials(
  tracker: StandaloneIssueTrackerApi,
): StandaloneIssueTrackerApi {
  const wrapped: Record<string, unknown> = { ...tracker };
  for (const [name, value] of Object.entries(tracker)) {
    if (typeof value !== "function") continue;
    wrapped[name] = (...args: Array<unknown>) => {
      const result = (value as (...a: Array<unknown>) => unknown).apply(tracker, args);
      const first = args[0] as { readonly cwd?: unknown } | null | undefined;
      const cwd = typeof first === "object" && first !== null ? first.cwd : undefined;
      if (typeof cwd !== "string" || !Effect.isEffect(result)) return result;
      return Effect.provideService(
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context, effecttsgo/unsafe-effect-type-assertion -- every tracker method fails with IssueTrackerError; this only adds a service
        result as Effect.Effect<unknown, IssueTrackerError>,
        IssueTrackerHostLive.IssueTrackerCredentialProject,
        cwd,
      );
    };
  }
  return wrapped as unknown as StandaloneIssueTrackerApi;
}

export class IssueTrackerRegistry extends Context.Service<
  IssueTrackerRegistry,
  {
    /** Null for a kind with no implementation, which the service reports as unsupported. */
    readonly get: (kind: IssueTrackerKind) => Effect.Effect<IssueTrackerApi | null>;
    /** The trackers a user connects with a credential of their own, in registration order. */
    readonly standalone: Effect.Effect<ReadonlyArray<StandaloneIssueTrackerApi>>;
    readonly standaloneKinds: ReadonlyArray<IssueTrackerKind>;
  }
>()("t3/issue/IssueTrackerRegistry") {}

/** Exported for tests, which stand a registry up from trackers they supply themselves. */
export function fromTrackers(
  trackers: ReadonlyArray<IssueTrackerApi>,
): IssueTrackerRegistry["Service"] {
  const byKind = new Map(trackers.map((tracker) => [tracker.kind, tracker]));
  return {
    get: (kind) => Effect.succeed(byKind.get(kind) ?? null),
    standalone: Effect.succeed(trackers.filter(isStandaloneIssueTracker)),
    standaloneKinds: trackers.filter(isStandaloneIssueTracker).map((tracker) => tracker.kind),
  };
}

/** Trackers that are not a git host's own. Each signs requests with a credential from Settings. */
const STANDALONE_TRACKERS = new Map([
  [IssueTrackerKind.make("linear"), () => import("@t3tools/issue-tracker-linear/server/driver")],
  [IssueTrackerKind.make("jira"), () => import("@t3tools/issue-tracker-jira/server/driver")],
]);

const make = Effect.gen(function* () {
  const drivers = yield* BuiltInDrivers.SourceControlDrivers;
  const standaloneKinds = [...STANDALONE_TRACKERS.keys()];
  const trackers = yield* Cache.makeWith(
    (kind: IssueTrackerKind) =>
      Effect.promise(STANDALONE_TRACKERS.get(kind)!).pipe(
        Effect.flatMap((module) => module.make),
        // Fork: sign each call with its project's own key (spec.md).
        Effect.map(withProjectCredentials),
      ),
    {
      capacity: Number.POSITIVE_INFINITY,
      // A failed import is retried by the next request instead of lasting until restart.
      timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero),
    },
  );
  return IssueTrackerRegistry.of({
    get: Effect.fn("IssueTrackerRegistry.get")((kind) =>
      STANDALONE_TRACKERS.has(kind)
        ? Cache.get(trackers, kind)
        : drivers
            .get(SourceControlProviderKind.make(kind))
            .pipe(Effect.map((instance) => instance?.issues ?? null)),
    ),
    standalone: Effect.forEach(standaloneKinds, (kind) => Cache.get(trackers, kind)),
    standaloneKinds,
  });
});

export const layer = Layer.effect(IssueTrackerRegistry, make).pipe(
  Layer.provide(Layer.merge(BuiltInDrivers.layer, IssueTrackerHostLive.layer)),
);
