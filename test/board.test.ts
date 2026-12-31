// The board feed: columns by status, one card per objective with its round, deadline, pause reason and error tail.
import assert from "node:assert/strict";
import { it } from "node:test";
import { buildBoard, cardOf } from "../board.ts";
import { type EngineRow, emptyRow } from "../store.ts";

function row(overrides: Partial<EngineRow> = {}): EngineRow {
	return {
		...emptyRow("obj-1"),
		objective: "Make the tests pass",
		session: "session-1",
		maxRounds: 4,
		maxMinutes: 10,
		...overrides,
	};
}

it("puts each row in its status's column and the columns in order", () => {
	const board = buildBoard(
		[
			row({ id: "a", status: "running", round: 2, startedAt: 1_000_000, deadlineAt: 1_000_000 + 5 * 60_000 }),
			row({ id: "b", status: "paused", pauseReason: "verify-failed", lastError: "tests failed" }),
			row({ id: "c", status: "done", round: 3 }),
		],
		new Map([["a", "Fix tests"]]),
		1_000_000,
	);
	assert.equal(board.version, 1);
	assert.deepEqual(
		board.columns.map((column) => column.id),
		["running", "paused", "idle", "done", "stopped"],
	);
	assert.deepEqual(
		board.columns.map((column) => column.cards.length),
		[1, 1, 0, 1, 0],
	);
	const running = board.columns[0]?.cards[0];
	assert.equal(running?.title, "Fix tests");
	assert.equal(running?.subtitle, "Make the tests pass");
	assert.equal(running?.tone, "info");
	assert.deepEqual(running?.details, [
		{ label: "Deadline", value: "5 min left" },
		{ label: "Session", value: "session-" },
	]);
	assert.deepEqual(running?.badges, ["round 2 of 4"]);
	assert.deepEqual(running?.open, { workspace: "session-1", thing: "a" });
});

it("names a card by the goal's first line without a thing name and marks the pause and the error tail", () => {
	const paused = cardOf(
		row({ id: "b", status: "paused", pauseReason: "verify-failed", lastError: "tests failed" }),
		undefined,
		1_000_000,
	);
	assert.equal(paused.title, "Make the tests pass");
	assert.equal(paused.subtitle, undefined);
	assert.equal(paused.tone, "err");
	assert.equal(paused.body, "tests failed");
	assert.deepEqual(paused.details, [
		{ label: "Paused", value: "verification failed" },
		{ label: "Session", value: "session-" },
	]);
});

it("leaves the deadline off a stopped run and opens nothing without a session", () => {
	const stopped = cardOf(row({ status: "stopped", session: "" }), undefined, 1_000_000);
	assert.equal(stopped.tone, "muted");
	assert.equal(stopped.open, undefined);
	assert.equal(stopped.details, undefined);
	assert.deepEqual(stopped.badges, undefined);
});

it("says the round limit, the wall clock and a restart each in words", () => {
	for (const [pauseReason, words] of [
		["round-limit", "round limit reached"],
		["time", "time limit reached"],
		["restarted", "Pi restarted"],
	] as const) {
		const card = cardOf(row({ status: "paused", pauseReason }), undefined, 1_000_000);
		assert.equal(card.tone, "warn");
		assert.deepEqual(card.details?.[0], { label: "Paused", value: words });
	}
});
