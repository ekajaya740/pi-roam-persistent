// The objective kind's agent tools and gates: an objective is made in a workspace with its fields (each left out
// empty, the budgets 0), configured in the store's commit, and run (start, pause, resume, stop) by the session's
// agents as a person does on its page. People and agents at Editor at the place may make one, and the agents' write
// tick (read, configure, start, pause, resume, stop) is at Participant. The worker facet is run directly
// (`workerFacet.setup`): this repository's test runner cannot build a worker facet by Chord, whose builder refuses app
// contracts lying in the plugin's own `node_modules`.
//
// What a start or a resume sends, and what a pause or a stop halts, is not exercised here: `SessionControl` lives on a
// session's worker (`hostAddress: Session({ session })`) and the test host is a server host, so no round is placed in a
// session and no halt reaches one. A live Pi covers that.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	agentTool,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, runTool, toolNames, within } from "@earendil-works/pi-roam/v1/testing";
import { withChordHost } from "@earendil-works/pi-roam/v1/worker";
import {
	type KindTool,
	KindTools,
	type KindToolsEntry,
	type SessionObjects,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type ObjectiveId, ObjectiveKind } from "../contract.ts";
import { persistentPlugin } from "../plugin.ts";
import pluginServer from "../server.ts";
import { type EngineRow, EngineStore, emptyRow } from "../store.ts";
import workerFacet from "../worker.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BY = { kind: "plugin", plugin: persistentPlugin.name } as const;
const SESSION = "session-1" as SessionId;
const PRINCIPAL: PiRoamPrincipal = { kind: "worker", session: SESSION };

/** Runs `fn` with the objective kind's server on a test host. */
async function withObjectiveServer(fn: (k: KindServer<typeof ObjectiveKind>) => Promise<void>): Promise<void> {
	const k = await kindServer(
		{ name: persistentPlugin.name, root: ROOT, server: pluginServer },
		ObjectiveKind,
		context,
	);
	try {
		await fn(k);
	} finally {
		await k.close();
	}
}

/** The engine's row for objective `id`, as the server's store keeps it. */
async function rowOf(k: KindServer<typeof ObjectiveKind>, id: string): Promise<EngineRow | undefined> {
	return k.host.root(async (ctx) => {
		const [row] = await (await ctx.get(EngineStore, {})).one({ id }, ctx);
		return row;
	}, context);
}

/** Writes objective row `row` into the engine's store, as the timer and the page's buttons leave one. */
async function saveRow(k: KindServer<typeof ObjectiveKind>, row: EngineRow): Promise<void> {
	await k.host.root(async (ctx) => {
		await (await ctx.get(EngineStore, {})).save({ row }, ctx);
	}, context);
}

/** The objective kind's tool declaration as the worker facet registers it (see the file's head). */
function objectiveTools(): KindToolsEntry {
	const contributed: { readonly registry: { readonly name: string }; readonly value: unknown }[] = [];
	const self = {
		contribute: (registry: { readonly name: string }, value: unknown) => contributed.push({ registry, value }),
	};
	const host = {
		serve: (_contract: unknown, factory: (params: unknown, object: unknown) => unknown) => {
			factory({}, self);
		},
	};
	workerFacet.setup(host as never, self as never);
	const entry = (
		contributed.find((each) => each.registry.name === KindTools.name)?.value as readonly KindToolsEntry[] | undefined
	)?.find((each) => each.kind === ObjectiveKind.name);
	assert.ok(entry, "the worker facet declares the objective kind's tools");
	return entry;
}

/** Runs the objective kind's tools as the worker facet builds them for `here`, the session's workspace. */
async function withTools<T>(
	k: KindServer<typeof ObjectiveKind>,
	here: WorkspaceId,
	fn: (tools: { readonly names: readonly string[]; run(name: string, args: object): Promise<string> }) => Promise<T>,
): Promise<T> {
	const entry = objectiveTools();
	return k.host.root(
		async (ctx) => {
			const held = await ctx.get(Workspace, { workspace: here });
			const tools: readonly KindTool[] = entry.tools({ here: held } as SessionObjects);
			const part = { tools };
			// The tools' `chord(...)` runs on the worker's host, as it does in a session's worker: here the test host, as
			// the worker principal.
			const workerHost = {
				root: (run: (inner: unknown) => Promise<unknown>, inner: unknown) =>
					k.host.root(run as never, inner as never, { principal: PRINCIPAL }),
			};
			const toolContext = withChordHost(workerHost as never, ctx);
			return fn({
				names: toolNames(part),
				run: (name, args) => runTool(part, name, args, toolContext),
			});
		},
		context,
		{ principal: PRINCIPAL },
	);
}

/** What `principal` may make at `workspace` (the workspace's `makes`, as the server offers it). */
async function makesAt(k: KindServer<typeof ObjectiveKind>, principal: PiRoamPrincipal, workspace: WorkspaceId) {
	return k.host.root(
		async (ctx) => {
			const place = await ctx.get(Workspace, { workspace });
			return place.makes?.value ?? [];
		},
		context,
		{ principal },
	);
}

it("makes an objective with its fields and configures part of it, as the session's agents", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		await withTools(k, here, async ({ names, run }) => {
			assert.deepEqual(names, ["configure", "make", "pause", "resume", "start", "stop"]);
			assert.equal(agentTool(ObjectiveKind.name, "make"), "ekajaya__persistent__objective__make");
			assert.equal(agentTool(ObjectiveKind.name, "configure"), "ekajaya__persistent__objective__configure");
			assert.equal(agentTool(ObjectiveKind.name, "start"), "ekajaya__persistent__objective__start");
			assert.equal(agentTool(ObjectiveKind.name, "pause"), "ekajaya__persistent__objective__pause");
			assert.equal(agentTool(ObjectiveKind.name, "resume"), "ekajaya__persistent__objective__resume");
			assert.equal(agentTool(ObjectiveKind.name, "stop"), "ekajaya__persistent__objective__stop");

			const made = JSON.parse(
				await run("make", {
					name: "Fix tests",
					objective: "Make the tests pass",
					session: SESSION,
					maxRounds: 4,
					maxMinutes: 10,
					verify: "npm test",
					cwd: "/tmp/work",
				}),
			) as { objective: ObjectiveId };
			const objective = made.objective;
			assert.equal(typeof objective, "string");
			// The objective lives in the session's workspace, where its page lists it.
			assert.equal((await k.things.placeOf(objective, context))?.workspace, here);

			let row = await rowOf(k, objective);
			assert.equal(row?.objective, "Make the tests pass");
			assert.equal(row?.session, SESSION);
			assert.equal(row?.maxRounds, 4);
			assert.equal(row?.maxMinutes, 10);
			assert.equal(row?.verify, "npm test");
			assert.equal(row?.cwd, "/tmp/work");
			assert.equal(row?.status, "idle");
			assert.equal(row?.round, 0);

			// The thing's values carry the fields given, as the page reads them.
			await k.holding(PRINCIPAL, here, objective, async (ref, ctx) => {
				await until(ref.objective!, (value) => value === "Make the tests pass", within("the objective", ctx));
				await until(ref.maxRounds!, (value) => value === 4, within("the rounds", ctx));
				await until(ref.maxMinutes!, (value) => value === 10, within("the minutes", ctx));
				await until(ref.verify!, (value) => value === "npm test", within("the verify command", ctx));
				await until(ref.cwd!, (value) => value === "/tmp/work", within("the cwd", ctx));
			});

			assert.deepEqual(JSON.parse(await run("configure", { thing: objective, maxRounds: 8, verify: "" })), {});
			row = await rowOf(k, objective);
			assert.equal(row?.maxRounds, 8);
			assert.equal(row?.verify, "");
			// The fields left out stay as they were.
			assert.equal(row?.objective, "Make the tests pass");
			assert.equal(row?.session, SESSION);
			assert.equal(row?.maxMinutes, 10);
			assert.equal(row?.cwd, "/tmp/work");
			await k.holding(PRINCIPAL, here, objective, async (ref, ctx) => {
				await until(ref.maxRounds!, (value) => value === 8, within("the rounds", ctx));
				await until(ref.verify!, (value) => value === "", within("the verify command", ctx));
				await until(ref.objective!, (value) => value === "Make the tests pass", within("the kept objective", ctx));
			});
		});
	});
});

it("makes an objective with the fields left out empty, and refuses a start or a resume that has none", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		await withTools(k, here, async ({ run }) => {
			const made = JSON.parse(await run("make", { name: "Plain" })) as { objective: ObjectiveId };
			const objective = made.objective;
			const row = await rowOf(k, objective);
			assert.equal(row?.objective, "");
			assert.equal(row?.session, "");
			assert.equal(row?.maxRounds, 0);
			assert.equal(row?.maxMinutes, 0);
			assert.equal(row?.verify, "");
			assert.equal(row?.cwd, "");
			assert.equal(row?.status, "idle");

			// Start needs an objective and a session; Resume needs a run started before.
			await assert.rejects(run("start", { thing: objective }), /set an objective first/);
			await run("configure", { thing: objective, objective: "Make it work" });
			await assert.rejects(run("start", { thing: objective }), /set a session first/);
			await assert.rejects(run("resume", { thing: objective }), /start it before resuming/);
			// Pause and Stop are safe on an objective that isn't running.
			assert.deepEqual(JSON.parse(await run("pause", { thing: objective })), {});
			assert.deepEqual(JSON.parse(await run("stop", { thing: objective })), {});
			assert.equal((await rowOf(k, objective))?.status, "idle");
			assert.equal((await rowOf(k, objective))?.objective, "Make it work");
		});
	});
});

it("moves a run as the session's agents: a second start is refused, pause, resume at the cap, stop", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		// A run's row as the engine keeps it. Pause and Stop below run on a row whose `session` is empty, so there is no
		// round in flight to halt (nothing reaches a session's worker on this host; see the file's head).
		const base: EngineRow = {
			...emptyRow("obj-1"),
			objective: "Make it work",
			maxRounds: 3,
			maxMinutes: 10,
			verify: "",
			cwd: "",
			status: "idle",
		};
		const objective = await k.thingIn(here, "Run me", { objective: "Make it work", maxRounds: 3 });
		await withTools(k, here, async ({ run }) => {
			// A Start while a run is active is refused.
			await saveRow(k, { ...base, id: objective, session: SESSION, status: "running", round: 1 });
			await assert.rejects(run("start", { thing: objective }), /a run is already active/);

			// Resume is safe while a run is active: nothing changes.
			assert.deepEqual(JSON.parse(await run("resume", { thing: objective })), {});
			assert.equal((await rowOf(k, objective))?.status, "running");

			// Pause stops automatic rounds without discarding the objective.
			await saveRow(k, { ...base, id: objective, status: "running", round: 1 });
			assert.deepEqual(JSON.parse(await run("pause", { thing: objective })), {});
			let row = await rowOf(k, objective);
			assert.equal(row?.status, "paused");
			assert.equal(row?.pauseReason, "user");

			// Resume at the round cap makes the run round-limit paused instead of sending another round.
			await saveRow(k, { ...base, id: objective, status: "paused", round: 3 });
			assert.deepEqual(JSON.parse(await run("resume", { thing: objective })), {});
			row = await rowOf(k, objective);
			assert.equal(row?.status, "paused");
			assert.equal(row?.pauseReason, "round-limit");

			// Stop ends the run and hands the decision back to the person.
			await saveRow(k, { ...base, id: objective, status: "running", round: 1 });
			assert.deepEqual(JSON.parse(await run("stop", { thing: objective })), {});
			row = await rowOf(k, objective);
			assert.equal(row?.status, "stopped");
			assert.equal(row?.pauseReason, "user");
		});
	});
});

it("checks a make's input against the objective kind's schema on the server", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		const objective = await k.thingIn(here, "From a person", {
			objective: "Set at the make",
			session: SESSION,
			maxRounds: 6,
			verify: "npm test",
		});
		const row = await rowOf(k, objective);
		assert.equal(row?.objective, "Set at the make");
		assert.equal(row?.session, SESSION);
		assert.equal(row?.maxRounds, 6);
		assert.equal(row?.maxMinutes, 0);
		assert.equal(row?.verify, "npm test");
		assert.equal(row?.cwd, "");
		await assert.rejects(() =>
			k.things.make(
				{ kind: ObjectiveKind.name, name: "Bad", workspace: here, input: { maxRounds: "many" }, by: BY },
				context,
			),
		);
	});
});

it("lets people and session agents make an objective at Editor, and gives agents the write tick at Participant", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		const ann = await k.person("Ann", here);
		assert.ok((await makesAt(k, ann, here)).includes(ObjectiveKind.name), "a person Editor may make an objective");
		assert.ok(
			(await makesAt(k, PRINCIPAL, here)).includes(ObjectiveKind.name),
			"session agents at Editor may make an objective",
		);

		const objective = await k.thingIn(here, "From a post");
		let granted = await k.granted(PRINCIPAL, here, objective);
		assert.ok(granted.includes("read"), "agents at Editor read the objective");
		assert.ok(granted.includes("write"), "agents at Editor have the write tick");
		for (const member of ["configure", "start", "pause", "resume", "stop"]) {
			assert.ok(granted.includes(member), `agents at Editor have ${member}`);
		}

		// The agents' Configure writes the fields in the store's commit; a field left out stays as it is.
		await k.holding(PRINCIPAL, here, objective, async (ref, ctx) => {
			await until(ref.objective!, (value) => value === "", within("the empty objective", ctx));
			await ref.configure!({ objective: "Set by agents", maxRounds: 5 }, ctx);
			await until(ref.objective!, (value) => value === "Set by agents", within("the objective", ctx));
			await until(ref.maxRounds!, (value) => value === 5, within("the rounds", ctx));
			await until(ref.verify!, (value) => value === "", within("the kept verify command", ctx));
		});

		// At Participant the agents keep the write tick and may no longer make one.
		await k.role(here, here, { kind: "agent", session: SESSION }, "participant");
		assert.ok(
			!(await makesAt(k, PRINCIPAL, here)).includes(ObjectiveKind.name),
			"agents at Participant may not make an objective",
		);
		assert.ok((await k.granted(PRINCIPAL, here, objective)).includes("write"));

		// At Viewer they read the objective but have no write tick.
		await k.role(here, here, { kind: "agent", session: SESSION }, "viewer");
		granted = await k.granted(PRINCIPAL, here, objective);
		assert.ok(granted.includes("read"));
		assert.ok(!granted.includes("write"));
		assert.ok(!granted.includes("configure"));
	});
});

it("refuses the tools to agents without the role: Viewer reads, but may not make, configure or run one", async () => {
	await withObjectiveServer(async (k) => {
		const here = await k.workspace(SESSION);
		const objective = await k.thingIn(here, "Locked", { objective: "Keep it", session: SESSION });
		await k.role(here, here, { kind: "agent", session: SESSION }, "viewer");
		await withTools(k, here, async ({ run }) => {
			for (const [name, args] of [
				["configure", { thing: objective, maxRounds: 3 }],
				["start", { thing: objective }],
				["pause", { thing: objective }],
				["resume", { thing: objective }],
				["stop", { thing: objective }],
			] as const) {
				await assert.rejects(
					run(name, args),
					(error: Error) => /not write it.*pi__things__workspace__ask_elevation/.test(error.message),
					`${name} is refused`,
				);
			}
			await assert.rejects(run("make", { name: "No role" }), (error: Error) =>
				/may not make .*making it needs Editor there/.test(error.message),
			);
			// A place the agents have no role in is one refusal, whatever the place.
			await assert.rejects(run("make", { workspace: k.pi, name: "Elsewhere" }), (error: Error) =>
				/is no place you have a role in/.test(error.message),
			);
		});
		const row = await rowOf(k, objective);
		assert.equal(row?.status, "idle");
		assert.equal(row?.maxRounds, 0);
	});
});
