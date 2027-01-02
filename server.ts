// The objective kind on the server: Configure writes values and the store row; Start, Resume, Pause and Stop move the
// run state. The timer (`ticker.ts`) advances rounds and runs the verification gate.
import { defineFacet, invalid, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { serveBoard } from "./board.ts";
import { readEnabledRoles } from "./catalog.ts";
import { ObjectiveKind } from "./contract.ts";
import { serveControl } from "./control.ts";
import { minuteCap, roundCap, roundPrompt } from "./engine.ts";
import { persistentPlugin } from "./plugin.ts";
import { Cwd, MaxMinutes, MaxRounds, Objective, Session, Verify } from "./state.ts";
import { type EngineRow, EngineStore, emptyRow, serveStore } from "./store.ts";
import { serveTicker } from "./ticker.ts";

export default defineFacet((host) => {
	serveStore(host);
	serveTicker(host);
	serveBoard(host);
	serveControl(host);
	thingServer(host, ObjectiveKind, {
		values: [Objective, Session, MaxRounds, MaxMinutes, Verify, Cwd],
		making: async ({ thing, input }, ctx) => {
			// A new objective starts with the fields given as its input; each left out is empty (the budgets 0, their
			// defaults). The values and the engine row both carry them, so the page and the first Start agree.
			const fields = {
				objective: input.objective ?? "",
				session: input.session ?? "",
				maxRounds: input.maxRounds ?? 0,
				maxMinutes: input.maxMinutes ?? 0,
				verify: input.verify ?? "",
				cwd: input.cwd ?? "",
			};
			await Objective.start(thing, fields.objective, ctx);
			await Session.start(thing, fields.session, ctx);
			await MaxRounds.start(thing, fields.maxRounds, ctx);
			await MaxMinutes.start(thing, fields.maxMinutes, ctx);
			await Verify.start(thing, fields.verify, ctx);
			await Cwd.start(thing, fields.cwd, ctx);
			await (await ctx.get(EngineStore, {})).save({ row: { ...emptyRow(thing), ...fields } }, ctx);
		},
		made: async () => {},
		deleted: async (thing, ctx) => {
			await (await ctx.get(EngineStore, {})).remove({ id: thing }, ctx);
		},
		implement: ({ thing, self }) => {
			const runtime = self.registry(ServerRuntime);
			const store = self.get(EngineStore, {});
			const objective = Objective.at(self, thing);
			const session = Session.at(self, thing);
			const maxRounds = MaxRounds.at(self, thing);
			const maxMinutes = MaxMinutes.at(self, thing);
			const verify = Verify.at(self, thing);
			const cwd = Cwd.at(self, thing);

			const send = async (row: EngineRow, round: number, ctx: Parameters<typeof store.save>[1]) =>
				runtime.value.host.root(async (root) => {
					// The catalog is a file the role plugin rewrites; each round reads it as it stands.
					const roles = readEnabledRoles();
					await (await root.get(SessionControl, { session: row.session as unknown as SessionId })).send(
						{
							text: roundPrompt(row, round, roles),
							author: { kind: "plugin", plugin: persistentPlugin.name, name: "Persistent" },
							requestId: `${thing}:${round}:${row.startedAt}`,
							whenBusy: "followUp",
						},
						root,
					);
					await store.save({ row }, root);
				}, ctx);

			/** A person's Stop for the session's run: Pause and Stop halt the round already in flight. */
			const halt = async (row: EngineRow, ctx: Parameters<typeof store.save>[1]) => {
				if (row.session === "") return;
				await runtime.value.host.root(
					async (root) =>
						(await root.get(SessionControl, { session: row.session as unknown as SessionId })).stop({}, root),
					ctx,
				);
			};

			const current = async (ctx: Parameters<typeof store.save>[1]): Promise<EngineRow> => {
				const [row] = await store.one({ id: thing }, ctx);
				return (
					row ?? {
						...emptyRow(thing),
						objective: await until(objective.value, () => true, ctx),
						session: await until(session.value, () => true, ctx),
						maxRounds: await until(maxRounds.value, () => true, ctx),
						maxMinutes: await until(maxMinutes.value, () => true, ctx),
						verify: await until(verify.value, () => true, ctx),
						cwd: await until(cwd.value, () => true, ctx),
					}
				);
			};

			return {
				objective: () => objective.value,
				session: () => session.value,
				maxRounds: () => maxRounds.value,
				maxMinutes: () => maxMinutes.value,
				verify: () => verify.value,
				cwd: () => cwd.value,
				configure: async (
					{
						objective: nextObjective,
						session: nextSession,
						maxRounds: nextRounds,
						maxMinutes: nextMinutes,
						verify: nextVerify,
						cwd: nextCwd,
					},
					ctx,
				) => {
					const row = await current(ctx);
					if (nextObjective !== undefined) await objective.update(() => nextObjective, ctx);
					if (nextSession !== undefined) await session.update(() => nextSession, ctx);
					if (nextRounds !== undefined) await maxRounds.update(() => nextRounds, ctx);
					if (nextMinutes !== undefined) await maxMinutes.update(() => nextMinutes, ctx);
					if (nextVerify !== undefined) await verify.update(() => nextVerify, ctx);
					if (nextCwd !== undefined) await cwd.update(() => nextCwd, ctx);
					await store.save(
						{
							row: {
								...row,
								objective: nextObjective ?? row.objective,
								session: nextSession ?? row.session,
								maxRounds: nextRounds ?? row.maxRounds,
								maxMinutes: nextMinutes ?? row.maxMinutes,
								verify: nextVerify ?? row.verify,
								cwd: nextCwd ?? row.cwd,
							},
						},
						ctx,
					);
					return null;
				},
				start: async (ctx) => {
					const row = await current(ctx);
					if (row.objective === "") throw invalid("args", "set an objective first");
					if (row.session === "") throw invalid("args", "set a session first");
					if (row.status === "running") throw invalid("args", "a run is already active; pause or stop it first");
					const now = Date.now();
					const next: EngineRow = {
						...row,
						status: "running",
						round: 1,
						startedAt: now,
						deadlineAt: now + minuteCap(row.maxMinutes) * 60_000,
						lastSeenAt: 0,
						lastSentAt: now,
						failures: 0,
						pauseReason: "",
						lastError: "",
					};
					await send(next, 1, ctx);
					return null;
				},
				pause: async (ctx) => {
					const row = await current(ctx);
					if (row.status !== "running") return null;
					await store.save({ row: { ...row, status: "paused", pauseReason: "user" } }, ctx);
					await halt(row, ctx);
					return null;
				},
				resume: async (ctx) => {
					const row = await current(ctx);
					if (row.status === "running") return null;
					if (row.status === "idle") throw invalid("args", "start it before resuming");
					const cap = roundCap(row.maxRounds);
					if (row.round >= cap) {
						await store.save({ row: { ...row, status: "paused", pauseReason: "round-limit" } }, ctx);
						return null;
					}
					const now = Date.now();
					const round = row.round + 1;
					const next: EngineRow = {
						...row,
						status: "running",
						round,
						deadlineAt: now + minuteCap(row.maxMinutes) * 60_000,
						lastSeenAt: now,
						lastSentAt: now,
						failures: 0,
						pauseReason: "",
					};
					await send(next, round, ctx);
					return null;
				},
				stop: async (ctx) => {
					const row = await current(ctx);
					if (row.status === "running" || row.status === "paused" || row.status === "done") {
						await store.save({ row: { ...row, status: "stopped", pauseReason: "user" } }, ctx);
						await halt(row, ctx);
					}
					return null;
				},
			};
		},
	});
});
