// The control object: server code reads an objective's run state from the engine's row and stops it; stopping again
// is safe, and an objective with no row answers empty values.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { kindServer } from "@earendil-works/pi-roam/v1/testing";
import { ObjectiveKind, PersistentControl } from "../contract.ts";
import { persistentPlugin } from "../plugin.ts";
import persistentServer from "../server.ts";
import { EngineStore } from "../store.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("answers an objective's run state, stops it, and is safe to repeat", async () => {
	const k = await kindServer(
		{ name: persistentPlugin.name, root: ROOT, server: persistentServer },
		ObjectiveKind,
		context,
	);
	try {
		const objective = await k.thingIn(k.pi, "Fix tests");
		await k.host.root(async (ctx) => {
			const control = await ctx.get(PersistentControl, {});
			const empty = await control.status({ objective: "nope" }, ctx);
			assert.equal(empty.status, "");
			assert.equal(empty.round, 0);

			const idle = await control.status({ objective }, ctx);
			assert.equal(idle.status, "idle");

			const store = await ctx.get(EngineStore, {});
			const [row] = await store.one({ id: objective }, ctx);
			assert.ok(row);
			await store.save({ row: { ...row, status: "running", round: 2, startedAt: 100, deadlineAt: 200 } }, ctx);
			const running = await control.status({ objective }, ctx);
			assert.equal(running.status, "running");
			assert.equal(running.round, 2);
			assert.equal(running.startedAt, 100);
			assert.equal(running.deadlineAt, 200);

			await control.stop({ objective }, ctx);
			const [stopped] = await store.one({ id: objective }, ctx);
			assert.equal(stopped?.status, "stopped");
			assert.equal(stopped?.pauseReason, "user");
			await control.stop({ objective }, ctx);
			await control.stop({ objective: "nope" }, ctx);
		}, context);
	} finally {
		await k.close();
	}
});
