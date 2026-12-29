// The persistent objective kind (`ekajaya.persistent.objective`): what the run is for, where it runs, its budgets
// and the operator's verification command. Each field left out of Configure stays as it is.
import { editor, int, method, obj, opt, participant, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { persistentPlugin } from "./plugin.ts";

/** An objective's one view (`ekajaya.persistent.objective`). */
export const ObjectiveView = persistentPlugin.view("objective");

/** What Configure changes. */
export const ObjectiveConfig = obj({
	objective: opt(str()),
	session: opt(str()),
	maxRounds: opt(int()),
	maxMinutes: opt(int()),
	verify: opt(str()),
	cwd: opt(str()),
});

/** A role's one view (`ekajaya.persistent.role`). */
export const RoleView = persistentPlugin.view("role");

/** What a role Configure changes. */
export const RoleConfig = obj({
	label: opt(str()),
	instructions: opt(str()),
	tools: opt(str()),
	model: opt(str()),
});

/** A reusable subagent preset: the lead spawns it read-only, named by the role. */
export const RoleKind = persistentPlugin.thing("role", {
	version: 1,
	make: { atLeast: editor },
	state: {
		label: str(),
		instructions: str(),
		tools: str(),
		model: str(),
	},
	methods: {
		/** Sets the fields given, leaving the others as they are. */
		configure: method(RoleConfig),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["label", "instructions", "tools", "model"],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "configure"],
			atLeast: participant,
		},
	},
});

/** One objective and its controls. Start, Resume and Stop act on the run state in the store. */
export const ObjectiveKind = persistentPlugin.thing("objective", {
	version: 1,
	make: { atLeast: editor },
	state: {
		objective: str(),
		session: str(),
		maxRounds: int(),
		maxMinutes: int(),
		verify: str(),
		cwd: str(),
	},
	methods: {
		/** Sets the fields given, leaving the others as they are. */
		configure: method(ObjectiveConfig),
		/** Opens a run: resets the round count and starts round one in the session. */
		start: method(),
		/** Stops automatic rounds without discarding the objective. */
		pause: method(),
		/** Continues a paused run with a fresh clock, one round further. */
		resume: method(),
		/** Ends the run and hands the decision back to the person. */
		stop: method(),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["objective", "session", "maxRounds", "maxMinutes", "verify", "cwd"],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "configure", "start", "pause", "resume", "stop"],
			atLeast: participant,
		},
	},
});
