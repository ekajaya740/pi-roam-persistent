// The persistent objective kind (`ekajaya.persistent.objective`): what the run is for, where it runs, its budgets
// and the operator's verification command. Each field left out of Configure stays as it is.
import {
	described,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	opt,
	participant,
	Server,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { persistentPlugin } from "./plugin.ts";

/** An objective's one view (`ekajaya.persistent.objective`). */
export const ObjectiveView = persistentPlugin.view("objective");

/** Where the plugin serves its board feed (`/x/ekajaya.persistent/board`), for `ekajaya.kanban` or any reader. */
export const BOARD_PATH = persistentPlugin.route("board");

/** The objective's fields, as Configure and a make's input take them: each field left out stays as it is. */
export const ObjectiveFields = {
	objective: opt(described(str(), "What the run is for: repeated in each round's prompt.")),
	session: opt(described(str(), "The session the rounds are sent to, by id.")),
	maxRounds: opt(described(int(), "Round cap; 0 uses the default of 10.")),
	maxMinutes: opt(described(int(), "Wall-clock cap in minutes; 0 uses the default of 30.")),
	verify: opt(described(str(), "Shell command that must exit 0 before the run may finish; empty: none.")),
	cwd: opt(described(str(), "Folder the verification command runs in; empty: the session's folder.")),
};

/** What Configure changes: the fields given replace theirs, the others stay. */
export const ObjectiveConfig = obj(ObjectiveFields);

/** What a new objective may be made with: its fields; each left out is empty (the budgets 0, their defaults). */
export const ObjectiveInput = obj(ObjectiveFields);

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
	input: ObjectiveInput,
});

/** An objective's id (see `ObjectiveKind`). */
export type ObjectiveId = IdOf<typeof ObjectiveKind>;
/** An objective's id as a schema (see `ObjectiveKind`). */
export const ObjectiveId = str<ObjectiveId>();

/**
 * The kernel's door into the engine, for other plugins' server code only (e.g. ekajaya.proactive's dispatch): make and
 * start an objective in a workspace, read its run state, and stop it. The server alone is admitted; people and agents
 * keep their own starts and stops on the objective's own page.
 */
export const PersistentControl = persistentPlugin.remote("control", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Makes an objective in `workspace` named `name` on `session`, starts round one; answers its thing id. */
		open: method(
			obj({
				workspace: str(),
				name: str(),
				objective: str(),
				session: str(),
				maxRounds: int(),
				maxMinutes: int(),
				verify: str(),
				cwd: str(),
			}),
			obj({ objective: str() }),
		),
		/** The objective's run state as the engine's row holds it (status "" when it has none). */
		status: method(
			obj({ objective: str() }),
			obj({
				status: str(),
				round: int(),
				pauseReason: str(),
				lastError: str(),
				startedAt: int(),
				deadlineAt: int(),
			}),
		),
		/** Stops the objective (no more rounds, the round in flight stopped). Safe when it isn't running. */
		stop: method(obj({ objective: str() }), nul()),
	},
});
