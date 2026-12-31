// The control object's server side: another plugin's server facet (ekajaya.proactive's dispatch) opens an objective
// here — its thing made in a workspace, its six fields' first values, its engine row, and round one sent — reads its
// run state and stops it. Admitted to the server alone.
import {
	type Admission,
	type Admit,
	allow,
	constant,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { readEnabledRoles } from "./catalog.ts";
import { ObjectiveKind, PersistentControl } from "./contract.ts";
import { minuteCap, roundPrompt } from "./engine.ts";
import { persistentPlugin } from "./plugin.ts";
import { Cwd, MaxMinutes, MaxRounds, Objective, Session, Verify } from "./state.ts";
import { type EngineRow, EngineStore, emptyRow } from "./store.ts";

/** Who the control's own makes are by: the plugin (an automated source, cleaned up with it). */
const BY = { kind: "plugin", plugin: persistentPlugin.name } as const;

const SERVER: Admission<Record<string, never>> = allow({});
const NOT_SERVER: Admission<never> = deny("ekajaya.persistent: its control takes the server only");
const serverOnly: Admit<typeof PersistentControl, PiRoamPrincipal> = (_params, principal) =>
	constant(principal.kind === "server" ? SERVER : NOT_SERVER);

/** Serves `PersistentControl` on `host`: server code only. */
export function serveControl(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		PersistentControl,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const store = self.get(EngineStore, {});
			return {
				open: (args, ctx) =>
					runtime.value.host.root(async (root) => {
						const things = await root.get(Things, {});
						const { thing } = await makeThing(
							things,
							ObjectiveKind,
							{
								workspace: args.workspace as unknown as WorkspaceId,
								name: args.name,
								input: {},
								by: BY,
							},
							root,
						);
						await Objective.start(thing, args.objective, root);
						await Session.start(thing, args.session, root);
						await MaxRounds.start(thing, args.maxRounds, root);
						await MaxMinutes.start(thing, args.maxMinutes, root);
						await Verify.start(thing, args.verify, root);
						await Cwd.start(thing, args.cwd, root);
						const now = Date.now();
						const row: EngineRow = {
							...emptyRow(thing),
							objective: args.objective,
							session: args.session,
							maxRounds: args.maxRounds,
							maxMinutes: args.maxMinutes,
							verify: args.verify,
							cwd: args.cwd,
							status: "running",
							round: 1,
							startedAt: now,
							deadlineAt: now + minuteCap(args.maxMinutes) * 60_000,
							lastSeenAt: 0,
							lastSentAt: now,
							failures: 0,
							pauseReason: "",
							lastError: "",
						};
						const control = await root.get(SessionControl, { session: args.session as unknown as SessionId });
						await control.send(
							{
								text: roundPrompt(row, 1, readEnabledRoles()),
								author: { kind: "plugin", plugin: persistentPlugin.name, name: "Persistent" },
								requestId: `${row.id}:1:${now}`,
								whenBusy: "followUp",
							},
							root,
						);
						await store.save({ row }, root);
						return { objective: thing };
					}, ctx),
				status: async ({ objective }, ctx) => {
					const [row] = await store.one({ id: objective }, ctx);
					if (row === undefined) {
						return { status: "", round: 0, pauseReason: "", lastError: "", startedAt: 0, deadlineAt: 0 };
					}
					return {
						status: row.status,
						round: row.round,
						pauseReason: row.pauseReason,
						lastError: row.lastError,
						startedAt: row.startedAt,
						deadlineAt: row.deadlineAt,
					};
				},
				stop: async ({ objective }, ctx) => {
					const [row] = await store.one({ id: objective }, ctx);
					if (row === undefined) return null;
					if (row.status === "running" || row.status === "paused" || row.status === "done") {
						await store.save({ row: { ...row, status: "stopped", pauseReason: "user" } }, ctx);
						if (row.session !== "") {
							await runtime.value.host.root(
								async (root) =>
									(
										await root.get(SessionControl, {
											session: row.session as unknown as SessionId,
										})
									).stop({}, root),
								ctx,
							);
						}
					}
					return null;
				},
			};
		},
		{ admit: serverOnly },
	);
}
