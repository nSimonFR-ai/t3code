# nic-os fork: spec

What this fork (`nSimonFR-ai/t3code`, branch `nicos/fork-<version>`) changes on top of an upstream T3 Code release, and what each change must do. Releases are tagged `v<version>-issues.N` (the suffix is kept so the release workflow needs no change) and deployed by nic-os (`pkgs/agents/t3code.nix` for the rpi5 server, `pkgs/agents/t3code-desktop.nix` for the Mac app).

Requirements use MUST / SHOULD. Each section ends with where the change lives and how it's checked, so the next merge of a newer release can carry it forward or drop it on purpose.

Current base: `v0.1.17` (stable channel).

The fork used to carry the Issues stack (pingdotgg/t3code#19576). Upstream ships Issues itself since 0.1.11, so the fork dropped it there; `~/.t3/backups/t3-fork-exit.sql` converts a database written by the old fork builds before their first start on this one.

## 1. Sound while the screen is locked

- R1.1 Settings → Notifications MUST offer "Sound while the screen is locked", on by default. Turned off, the desktop app MUST NOT play a thread notification sound while the OS session is locked (on macOS, including a display asleep behind a password). Desktop notifications and the badge are unchanged.
- R1.2 The check AND the preference MUST live in the web client only: the Mac app is upstream's with the fork's server and client swapped in (§4), so a change to Electron's main or preload process would not ship. The preference therefore MUST NOT be a `ClientSettings` key: upstream's main process validates `ClientSettings` against its own schema and drops a key it doesn't know, so the toggle reverted at every restart (found 2026-12-09). It is stored in the renderer's `localStorage`.
- R1.3 Where the lock can't be watched (a browser without the idle-detection permission), sounds MUST still play. The client MUST NOT prompt for that permission. The row shows only in the desktop app, with a sound mode selected.

Where: `getSoundWhileLocked` / `useSoundWhileLocked` in `apps/web/src/soundWhileLocked.ts` (`localStorage` key `t3code:fork:sound-while-locked:v1`), `isScreenLocked` in `apps/web/src/threadNotifications.ts` (Chromium's `IdleDetector`), the row in `components/settings/SettingsPanels.tsx`. Check: the "while the screen is locked" tests in `threadNotifications.test.ts`. Check: `soundWhileLocked.test.ts`. Upstream: proposed in pingdotgg/t3code discussion #40771 (branch `feat/quiet-sound-when-locked`, which keeps it a `ClientSettings` key: fine in a full upstream build); drop this section if upstream ships it.

## 2. Claude artifact watchers

- R2.1 A Claude thread that published an Artifact MUST settle once its turn ends. Claude Code's session-long live-updates watcher (`task_started` with `task_type: "monitor_ws"`, `ambient: true`) MUST NOT be projected as a subagent or as Waiting work. Ambient subagents stay subagents.

Where: `isClaudeAmbientTaskStarted` and `handleSdkMessage` in `apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts` (`ClaudeAdapterV2.ts` before 0.1.17). Check: "does not keep the thread busy for Claude's ambient artifact watch" in `ClaudeAdapter.test.ts`. Upstream: pingdotgg/t3code#29331. Drop this section once upstream merges it.

## 3. One Linear key per project

- R3.1 A project MAY carry its own key for a standalone tracker (Linear), so two projects on one server reach two workspaces. A tracker call for a project MUST use that project's key when one is saved, else the tracker account's key (the first account keeps the shared key's name).
- R3.2 Keys live in the secret store as `issue-tracker-<base64url kind>-project-<base64url workspace root>-token`; the shared key keeps upstream's name. No migration, no settings change: a server without project keys behaves as upstream. There is no UI yet: a project key is written to the secrets folder by hand, the project bound to its team in Settings.

Where: `IssueTrackerCredentialProject` and `issueTrackerProjectSecretName` in `apps/server/src/issue/IssueTrackerHostLive.ts`; `withProjectCredentials` in `IssueTrackerRegistry.ts` runs each call with its target's `cwd` (the project's workspace root). Check: `IssueTrackerProjectCredentials.test.ts`. Upstream: pingdotgg/t3code#39179 (several Linear accounts, open); drop this section once it ships.

## 4. Pop a delegated child out to top level

- R4.1 A finished delegated child (`delegate_task`) MAY be popped out: it becomes an ordinary thread in place (same id, history, session), its later turns no longer report to the old parent, and the parent's Stop no longer reaches it. The server refuses while the child works or while a task result has not reached the parent. Entry points: the thread menu, the parent's Lineage panel, the mobile thread header, and `t3_thread_organize` `pop_out` for the parent agent. A thread can't pop itself out.
- R4.2 While the user types in a delegated child, the composer MUST say that replies there are reported to the parent and offer Pop out (or why it can't yet). "Keep reporting" hides it for that thread, stored in `localStorage` (same reason as R1.2).
- R4.3 A popped-out child MAY be popped back in under the thread it left: it leaves the list again, the parent's Stop reaches it again, and the user's next message there starts a new delegated task on the parent (so the parent is woken again). The server refuses while the child works, or when that parent is archived, deleted, or no longer has the child's original task. Entry points: the thread menu (and so the command palette), the mobile thread header, and `t3_thread_organize` `pop_in` for that parent's agent or the user.

Where: cherry-picked from pingdotgg/t3code#34236 (`thread.detach`, `thread.detached`, `dispatchThreadDetach` in `Orchestrator.ts`, `stopDelegatedTasks` in `ThreadManagementService.ts`), plus the fork-only hint `usePopOutHintBannerItem` in `apps/web/src/components/chat/ComposerPopOutHint.tsx`. Check: the pop-out and pop-in cases in `apps/server/src/mcp/toolkits/core.test.ts`, `packages/client-runtime/src/state/threadRelationships.test.ts`, `threadActionMenu.logic.test.ts` and `useThreadActionMenu.test.ts`. The new `thread.detached` event is skipped by clients without it (e.g. the App Store app) until they reload. Pop-in: `thread.reattach`, `thread.reattached`, `dispatchThreadReattach`; it takes the child's message intake lock, then the parent's, so no message reads the old lineage and records its follow-up after it. Upstream: drop R4.1 once #34236 ships in a stable release; propose R4.2 and R4.3 there.

## 5. Sidebar "Parent thread" item, one-row pop-out hint

- R5.1 Settings → Appearance → Sidebar thread rows MUST offer a "Parent thread" item: the title of the thread this one was forked from (`lineage.parentThreadId`) or popped out of (`lineage.detachedFrom`). It is hidden by default, so no sidebar changes until someone places it. It is a new item id in the stored `sidebarRowLayout` (a list of strings, which upstream's main process accepts); mobile lists it but draws nothing.
- R5.2 The pop-out composer hint (R4.2) MUST keep Pop out and the close button on the title's row, truncating the title in a narrow composer, instead of dropping them to a second row, and MUST show at most one details button: the explanation is part of the title text, not a separate description.

Where: `parent` in the item ids and stock layout of `packages/shared/src/sidebarRowLayout.ts` (since 0.1.17) and its label in `packages/client-runtime/src/threadRowLayout.ts`, rendered by `SidebarThreadRow.tsx` (subscribes to the parent shell only while the item is on a visible line); `layout: "inline"` on `ComposerBannerStackItem` in `ComposerBannerStack.tsx`, set by `ComposerPopOutHint.tsx`. Check: "keeps the parent item hidden" in `threadRowLayout.test.ts`.

## 7. Gateway quota as provider bars

- R7.1 An HTTP usage-limit source account (`HttpQuotaResponse` v1) that names a `providerInstanceId` MUST fill that provider's limit bars on the Usage page, like a native read, when the instance is enabled and can't read its own limits (Codex routed through a gateway reports `unsupported`). It then leaves the source's text-only quota list; a source with no account left shows no list.
- R7.2 When the instance reads its own limits, or no enabled instance has that id, the account stays in the text list as upstream shows it. No server or contract change: a server and its source behave as upstream.

Why: nic-os routes Codex through tiny-llm-gate (Aperture logs every request), so T3 hides Codex's own limits; the gate's `GET /v0/quota` reports them for the `codex` instance.

Where: `quotaAccountProvider` in `packages/shared/src/usageLimits.ts`, used by `collectLimitAccounts` and `collectHttpQuotaSources`. Check: "an HTTP quota account naming a provider instance" in `usageLimits.test.ts`. Upstream: candidate PR (HTTP quota sources are a text list there too); drop this section if upstream draws them as bars.

## 8. Runtime mode of a CLI-issued MCP session

- R8.1 `t3 auth session issue --subject mcp-client` MUST take `--runtime-mode <mode>`: the broadest mode threads started with that token may run in. Without it the cap stays `approval-required`, as upstream.

Why: nic-os gives Aperture one long-lived token for `/mcp` (the OAuth flow's last 30 days). Upstream's CLI can't set its cap, so every thread launched through Aperture started supervised, and a Claude thread refuses a mode change while a turn runs.

Where: `runtimeModeFlag` in `apps/server/src/cli/auth.ts`, `issueSession` in `apps/server/src/auth/EnvironmentAuth.ts`. Check: "caps an issued MCP session at its runtime mode" in `EnvironmentAuth.test.ts`. Upstream: candidate PR; drop this section if `session issue` gains such a flag.

## 9. Battery in the machine load panel

- R9.1 The thread details Machine load panel MUST show a Battery row (charge, a bolt while charging, warning color at 20% and error color at 10% while on battery) for a host with its own battery, and no row otherwise. Peripheral batteries (Linux scope `Device`: controllers, mice) MUST NOT count.
- R9.2 The server MUST read it only with a requested `HostResourcesSnapshot`, never on its own timer. `battery` is an optional key, so older servers and clients keep working. No setting, no migration, no Electron change (R1.2).

Where: `hostBattery.ts` (`pmset -g batt`, `/sys/class/power_supply/*/uevent`) and `readBattery` in `apps/server/src/resourceTelemetry/HostResources.ts`, `HostBatterySnapshot` in `packages/contracts/src/resourceTelemetry.ts`, the row in `ThreadDetailsMachineLoad.tsx`. Windows and the mobile app show nothing. Check: `hostBattery.test.ts`, the two battery cases in `HostResources.test.ts`, `ThreadDetailsMachineLoad.logic.test.ts` and `.browser.test.tsx`. Upstream: proposed in pingdotgg/t3code discussions #61040 and #46149; drop this section if upstream ships it.

## 6. Build and release

- R6.1 Builds MUST bake in T3 Connect's public configuration: `T3CODE_RELAY_URL`, `T3CODE_CLERK_PUBLISHABLE_KEY`, `T3CODE_CLERK_JWT_TEMPLATE`, `T3CODE_CLERK_CLI_OAUTH_CLIENT_ID`. Without them, Connect is silently off.
- R6.2 The branch MUST keep the fork's `.github/workflows`. The bot token can't push workflow changes.
- R6.3 `apps/desktop`, `apps/server`, `apps/web` and `packages/contracts` MUST be stamped with the upstream version.
- R6.4 Mac app: the official app with `app.asar`'s `apps/server/dist` replaced, the same unpacked files, `server-compile-cache` removed, the asar integrity hash updated, `app-update.yml` removed, and an ad-hoc signature. It MUST NOT update itself back to the official build.
- R6.5 linux-arm64: the official archive with `t3` and `client/` replaced.
- R6.6 The fork MUST NOT add database migrations: a database it writes stays readable by upstream's build of the same version.

Built by `.github/workflows/t3code-fork-release.yml` and `scripts/t3code-fork/` in nSimonFR/nic-os.

## Dropped

- Issues stack (#19576), Linear issue trees, the combined "Linked items" panel, legacy Linear account import, saved-tab migration: dropped at 0.1.11, upstream ships Issues. Candidates to re-add on top of upstream's Issues, one at a time.
- Claude Code mod UI (pingdotgg/t3code#15827, #17432). Dropped at 0.1.4.
