// An objective's fields live as thing values; its run state (status, round, budgets spent) lives in the store.
import { int, str } from "@earendil-works/pi-roam/v1";
import { ObjectiveKind, RoleKind } from "./contract.ts";
import { persistentPlugin } from "./plugin.ts";

/** What the run is for. */
export const Objective = persistentPlugin.thingValue(ObjectiveKind, "goal", {
	version: 1,
	schema: str(),
	empty: "",
});

/** The session the rounds run in (its id). */
export const Session = persistentPlugin.thingValue(ObjectiveKind, "session", {
	version: 1,
	schema: str(),
	empty: "",
});

/** Round cap; 0 means the default (10). */
export const MaxRounds = persistentPlugin.thingValue(ObjectiveKind, "rounds", {
	version: 1,
	schema: int(),
	empty: 0,
});

/** Wall-clock cap in minutes; 0 means the default (30). */
export const MaxMinutes = persistentPlugin.thingValue(ObjectiveKind, "minutes", {
	version: 1,
	schema: int(),
	empty: 0,
});

/** Operator-only shell check that must exit 0 before the run may finish; empty disables it. */
export const Verify = persistentPlugin.thingValue(ObjectiveKind, "verify", {
	version: 1,
	schema: str(),
	empty: "",
});

/** The directory the verification command runs in. */
export const Cwd = persistentPlugin.thingValue(ObjectiveKind, "cwd", {
	version: 1,
	schema: str(),
	empty: "",
});

/** A role's name, as the lead passes it to the subagent tool. */
export const RoleLabel = persistentPlugin.thingValue(RoleKind, "label", { version: 1, schema: str(), empty: "" });

/** What the role should do, its system prompt. */
export const RoleInstructions = persistentPlugin.thingValue(RoleKind, "instructions", {
	version: 1,
	schema: str(),
	empty: "",
});

/** Comma-separated tools the role may use; empty means read, grep, glob. */
export const RoleTools = persistentPlugin.thingValue(RoleKind, "tools", { version: 1, schema: str(), empty: "" });

/** A provider/model selector, or empty to inherit the lead's. */
export const RoleModel = persistentPlugin.thingValue(RoleKind, "model", { version: 1, schema: str(), empty: "" });
