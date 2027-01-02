// The objective kind's agent tools: the session's agents make an objective with its fields, change them, and run it
// (start, pause, resume, stop) as a person does on the objective's page. Each tool opens the objective it acts on for
// its call, as the agents, and checks its tick then (`write` gives configure, start, pause, resume and stop).
//
// The id parameter is `thing`, not `objective`: the kind's short name is also the name of its goal field.
import { agentTool, defineFacet, described, obj, opt, str, Workspace, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	MAKER_NOTE,
	makeAsAgents,
	type SessionObjects,
	thingTools,
	WORKSPACE_FROM,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ObjectiveFields, ObjectiveId, ObjectiveKind } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, ObjectiveKind, {
		description:
			"Persistent objectives: one goal worked across bounded rounds in a session, with an operator verification gate.",
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [make(here), configure(), start(), pause(), resume(), stop()],
	});
});

/** How to use the objective tools, on demand (`api("ekajaya__persistent__objective")`). */
const INSTRUCTIONS = [
	"An objective is one goal worked across bounded rounds: each round sends its session a prompt repeating the " +
		"objective. The run ends when a round answers with the done marker ([persistent:done]) and, if `verify` is set, " +
		"that shell command exits 0; it pauses at its round cap, at its wall-clock deadline, or when the verification " +
		"command fails.",
	`make makes one in your session, or in a place (${WORKSPACE_FROM}), with its name and fields; left out, it starts ` +
		"with an empty objective and no session, and the default budgets (10 rounds, 30 minutes).",
	"configure changes only the fields it is given (objective, session, maxRounds, maxMinutes, verify, cwd). start " +
		"sends round one; pause stops automatic rounds without discarding the objective; resume continues a paused run " +
		"with a fresh clock one round further; stop ends the run and hands the decision back to the person.",
	"Nothing runs at once from here: the server's timer sends each next round when the previous one ends.",
].join("\n");

/** Where an objective's id comes from, as the tools' descriptions say it. */
const OBJECTIVE_FROM = `\`thing\` from ${agentTool(Workspace.name, "things")} or a make's answer`;

/** The objective a tool acts on: its id from the things list or a make's answer. */
const OBJECTIVE_PARAM = described(
	ObjectiveId,
	`The objective's id: a row's \`thing\` from ${agentTool(Workspace.name, "things")} or a make's answer.`,
);

/** A change's answer: nothing. */
const DONE = {};

/** `make`: an objective in the session or at `workspace`, with its name and fields. */
function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Makes an objective in your session, or in a place (${WORKSPACE_FROM}): \`name\` and its fields — \`objective\` ` +
			"(what the run is for, repeated in each round's prompt), `session` (the session the rounds are sent to, its " +
			"id), `maxRounds` and `maxMinutes` (budgets; 0 uses the default of 10 rounds and 30 minutes), `verify` (a " +
			"shell command that must exit 0 before the run may finish; empty: none) and `cwd` (where it runs). Left out: " +
			"an empty objective, no session and the default budgets. Nothing runs until start is called. Answers " +
			`\`{ objective }\`. ${MAKER_NOTE}`,
		parameters: obj({
			workspace: opt(WorkspaceId),
			name: str({ min: 1, max: 200 }),
			...ObjectiveFields,
		}),
		structuredOutputSchema: obj({ objective: ObjectiveId }),
		execute: async ({ workspace, name, ...input }, _api, context) => {
			const objective = await chord(
				(ctx) => makeAsAgents(here, workspace, ObjectiveKind, { name, input }, ctx),
				context,
			);
			return answered({ objective });
		},
	});
}

/** `configure`: an objective's fields changed, the others kept, in the store's commit. */
function configure() {
	return defineTool({
		name: "configure",
		description:
			`Changes an objective you may write (${OBJECTIVE_FROM}): the fields you give replace theirs, the others stay. ` +
			"`objective` is what the run is for; `session` the session the rounds are sent to; `maxRounds` and " +
			"`maxMinutes` the budgets; `verify` the shell command that must exit 0 before the run may finish (empty: " +
			"none); `cwd` where it runs. Answers `{}`.",
		parameters: obj({ thing: OBJECTIVE_PARAM, ...ObjectiveFields }),
		structuredOutputSchema: obj({}),
		execute: async ({ thing, ...patch }, _api, context) => {
			await chord(
				async (ctx) => (await getThingWith(ObjectiveKind, thing, "write", ctx)).configure(patch, ctx),
				context,
			);
			return answered(DONE);
		},
	});
}

/** `start`: opens a run, sending round one to the objective's session. */
function start() {
	return defineTool({
		name: "start",
		description:
			`Opens a run of an objective you may write (${OBJECTIVE_FROM}): resets the round count and sends round one to ` +
			"its session. Needs an `objective` and a `session` set, and no run already active. Answers `{}`.",
		parameters: obj({ thing: OBJECTIVE_PARAM }),
		structuredOutputSchema: obj({}),
		execute: async ({ thing }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(ObjectiveKind, thing, "write", ctx)).start(ctx), context);
			return answered(DONE);
		},
	});
}

/** `pause`: stops an objective's automatic rounds without discarding it. */
function pause() {
	return defineTool({
		name: "pause",
		description:
			`Stops an objective's automatic rounds without discarding it (${OBJECTIVE_FROM}): the round already in flight ` +
			"is stopped too. Safe when it isn't running. Answers `{}`.",
		parameters: obj({ thing: OBJECTIVE_PARAM }),
		structuredOutputSchema: obj({}),
		execute: async ({ thing }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(ObjectiveKind, thing, "write", ctx)).pause(ctx), context);
			return answered(DONE);
		},
	});
}

/** `resume`: continues a paused objective with a fresh clock, one round further. */
function resume() {
	return defineTool({
		name: "resume",
		description:
			`Continues a paused objective with a fresh clock, one round further (${OBJECTIVE_FROM}). Refused before it ` +
			"was ever started; safe while a run is already active. Answers `{}`.",
		parameters: obj({ thing: OBJECTIVE_PARAM }),
		structuredOutputSchema: obj({}),
		execute: async ({ thing }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(ObjectiveKind, thing, "write", ctx)).resume(ctx), context);
			return answered(DONE);
		},
	});
}

/** `stop`: ends a run and hands the decision back to the person. */
function stop() {
	return defineTool({
		name: "stop",
		description:
			`Ends an objective's run and hands the decision back to the person (${OBJECTIVE_FROM}): the round already in ` +
			"flight is stopped too. Safe when it isn't running. Answers `{}`.",
		parameters: obj({ thing: OBJECTIVE_PARAM }),
		structuredOutputSchema: obj({}),
		execute: async ({ thing }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(ObjectiveKind, thing, "write", ctx)).stop(ctx), context);
			return answered(DONE);
		},
	});
}
