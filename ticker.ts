// The timer: one pass every 15 s. It reads a running objective's newest final answer from its session and lets the state
// machine decide the next step: send the next round, run the verification gate, or pause. The first pass after a start
// pauses rows a previous process left running, so no autonomous turn resumes behind the person's back.
import type { Context, FacetHost, PiRoamPrincipal, SessionId } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { readEnabledRoles } from "./catalog.ts";
import { afterSendFailure, afterVerify, decide, resetInterrupted } from "./engine.ts";
import { persistentPlugin } from "./plugin.ts";
import { EngineStore, Ticker } from "./store.ts";
import { runVerify } from "./verify.ts";

const TICK_MS = 15_000;
const ANSWER_ENTRIES = 20;
const VERIFY_TIMEOUT_MS = 30_000;

/** Starts the timer; stops with the facet. */
export function serveTicker(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Ticker, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		let running = false;
		let first = true;
		self.open(
			async (context) => {
				const tick = () => {
					if (running) return;
					running = true;
					void pass(runtime.value.host, context, first)
						.then(() => {
							first = false;
						})
						.catch((error: unknown) => console.error("ekajaya.persistent: tick failed", error))
						.finally(() => {
							running = false;
						});
				};
				const timer = setInterval(tick, TICK_MS);
				tick();
				return { stop: () => clearInterval(timer) };
			},
			(handle) => handle.stop(),
		);
		return {};
	});
}

/** One pass: interrupt anything left running, then step every running objective. */
async function pass(host: ServerRuntime["host"], ctx: Context, first: boolean): Promise<void> {
	// The catalog is a file the role plugin rewrites; each pass reads it as it stands, so a round sees the newest roles.
	const roles = readEnabledRoles();
	await host.root(async (root) => {
		const store = await root.get(EngineStore, {});
		for (const row of await store.rows({}, root)) {
			if (first) {
				const reset = resetInterrupted(row);
				if (reset !== row) await store.save({ row: reset }, root);
				continue;
			}
			if (row.status !== "running") continue;
			try {
				const control = await root.get(SessionControl, { session: row.session as unknown as SessionId });
				const answer = await control.answer({ entries: ANSWER_ENTRIES }, root);
				let decision = decide(row, Date.now(), answer, roles);
				if (decision.step.kind === "verify") {
					const remaining = Math.max(1_000, decision.row.deadlineAt - Date.now());
					const result = await runVerify(row.verify, row.cwd, Math.min(VERIFY_TIMEOUT_MS, remaining));
					decision = afterVerify(decision.row, result.exit, result.output);
				}
				if (decision.step.kind === "send") {
					try {
						await control.send(
							{
								text: decision.step.text,
								author: { kind: "plugin", plugin: persistentPlugin.name, name: "Persistent" },
								requestId: `${row.id}:${decision.row.round}:${decision.row.startedAt}`,
								whenBusy: "followUp",
							},
							root,
						);
					} catch (error) {
						await store.save({ row: afterSendFailure(decision.row, String(error)) }, root);
						continue;
					}
				}
				await store.save({ row: decision.row }, root);
				if (decision.step.kind === "pause") {
					// An idle session (no answer, no worker) may refuse the stop; the pause is saved either way.
					await control.stop({}, root).catch((error: unknown) => {
						console.error("ekajaya.persistent: could not stop the session of a paused run", error);
					});
				}
			} catch (error) {
				await store.save({ row: afterSendFailure(row, String(error)) }, root);
			}
		}
	}, ctx);
}
