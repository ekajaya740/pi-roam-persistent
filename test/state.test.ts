import assert from "node:assert/strict";
import { test } from "node:test";
import type { ControlAnswer } from "@earendil-works/pi-roam/v1/sessions";
import {
	afterVerify,
	DONE_TOKEN,
	decide,
	NO_ANSWER_MS,
	resetInterrupted,
	roundPrompt,
	STOP_TOKEN,
	startRun,
} from "../engine.ts";
import { type EngineRow, emptyRow } from "../store.ts";

const T0 = 1_000_000;

function row(overrides: Partial<EngineRow> = {}): EngineRow {
	return {
		...emptyRow("obj-1"),
		objective: "Make the tests pass",
		session: "session-1",
		maxRounds: 4,
		maxMinutes: 10,
		lastSentAt: T0,
		...overrides,
	};
}

type Author = { kind: "plugin"; plugin: string; name: string } | { kind: "person"; person: string; name: string };

function pluginAuthor(plugin = "ekajaya.persistent"): Author {
	return { kind: "plugin", plugin, name: "Persistent" };
}

function answer(
	state: "idle" | "working",
	...answers: Array<{ text: string; at: number; author?: Author }>
): ControlAnswer {
	return {
		state,
		answers: answers.map((item) => ({ ...item, author: item.author ?? pluginAuthor() })),
	} as unknown as ControlAnswer;
}

test("start opens round one with a deadline", () => {
	const { row: started, step } = startRun(row(), T0);
	assert.equal(started.status, "running");
	assert.equal(started.round, 1);
	assert.equal(started.deadlineAt, T0 + 10 * 60_000);
	assert.equal(step.kind, "send");
	if (step.kind === "send") {
		assert.equal(step.round, 1);
		assert.match(step.text, /round="1" max="4"/);
		assert.match(step.text, /Make the tests pass/);
	}
});

test("a stale answer from before Start is ignored", () => {
	const { row: started } = startRun(row(), T0);
	const decision = decide(started, T0 + 1_000, answer("idle", { text: "old answer", at: T0 - 1 }));
	assert.equal(decision.step.kind, "none");
});

test("a person's answer is not round completion", () => {
	const running = { ...row(), status: "running", round: 1, deadlineAt: T0 + 600_000 };
	const decision = decide(
		running,
		T0 + 2_000,
		answer("idle", { text: "thanks", at: T0 + 1_500, author: { kind: "person", person: "p1", name: "Ekajaya" } }),
	);
	assert.equal(decision.step.kind, "none");
});

test("a working session is left alone", () => {
	const running = { ...row(), status: "running", round: 1, startedAt: T0, deadlineAt: T0 + 600_000 };
	const decision = decide(running, T0 + 1_000, answer("working", { text: "still going", at: T0 + 500 }));
	assert.equal(decision.step.kind, "none");
});

test("an old answer is not a new round", () => {
	const running = { ...row(), status: "running", round: 1, deadlineAt: T0 + 600_000, lastSeenAt: T0 + 500 };
	const decision = decide(running, T0 + 1_000, answer("idle", { text: "round one done", at: T0 + 500 }));
	assert.equal(decision.step.kind, "none");
});

test("a new answer sends the next round and records it", () => {
	const running = { ...row(), status: "running", round: 1, startedAt: T0, deadlineAt: T0 + 600_000 };
	const decision = decide(running, T0 + 2_000, answer("idle", { text: "round one done", at: T0 + 1_500 }));
	assert.equal(decision.step.kind, "send");
	assert.equal(decision.row.round, 2);
	assert.equal(decision.row.lastSeenAt, T0 + 1_500);
	if (decision.step.kind === "send") assert.equal(decision.step.round, 2);
});

test("the completion marker finishes without a gate", () => {
	const running = { ...row(), status: "running", round: 2, deadlineAt: T0 + 600_000 };
	const decision = decide(running, T0 + 2_000, answer("idle", { text: `evidence ${DONE_TOKEN}`, at: T0 + 1_500 }));
	assert.equal(decision.step.kind, "done");
	assert.equal(decision.row.status, "done");
});

test("the completion marker runs the gate when configured", () => {
	const running = { ...row(), status: "running", round: 2, deadlineAt: T0 + 600_000, verify: "npm test" };
	const decision = decide(running, T0 + 2_000, answer("idle", { text: `evidence ${DONE_TOKEN}`, at: T0 + 1_500 }));
	assert.equal(decision.step.kind, "verify");
	assert.equal(decision.row.status, "running");
});

test("a failed gate pauses the run and keeps the output", () => {
	const running = { ...row(), status: "running", round: 2, deadlineAt: T0 + 600_000, verify: "npm test" };
	const decision = afterVerify(running, 1, "2 tests failed");
	assert.equal(decision.step.kind, "pause");
	assert.equal(decision.row.status, "paused");
	assert.equal(decision.row.pauseReason, "verify-failed");
	assert.match(decision.row.lastError, /2 tests failed/);
});

test("the stop marker hands back to the person", () => {
	const running = { ...row(), status: "running", round: 1, deadlineAt: T0 + 600_000 };
	const decision = decide(running, T0 + 2_000, answer("idle", { text: `blocked ${STOP_TOKEN}`, at: T0 + 1_500 }));
	assert.equal(decision.step.kind, "stopped");
	assert.equal(decision.row.status, "stopped");
});

test("the round cap pauses instead of sending", () => {
	const running = { ...row(), status: "running", round: 4, deadlineAt: T0 + 600_000 };
	const decision = decide(running, T0 + 2_000, answer("idle", { text: "still working", at: T0 + 1_500 }));
	assert.equal(decision.step.kind, "pause");
	assert.equal(decision.row.pauseReason, "round-limit");
});

test("an idle session with no answer pauses after the grace", () => {
	const running = { ...row(), status: "running", round: 1, startedAt: T0, deadlineAt: T0 + 600_000 };
	const early = decide(running, T0 + 60_000, answer("idle"));
	assert.equal(early.step.kind, "none");
	const late = decide(running, T0 + NO_ANSWER_MS, answer("idle"));
	assert.equal(late.step.kind, "pause");
	assert.equal(late.row.status, "paused");
	assert.equal(late.row.pauseReason, "no-answer");
});

test("the wall clock pauses even a working session", () => {
	const running = { ...row(), status: "running", round: 1, deadlineAt: T0 + 1_000 };
	const decision = decide(running, T0 + 2_000, answer("working"));
	assert.equal(decision.step.kind, "pause");
	assert.equal(decision.row.pauseReason, "time-limit");
});

test("a restart pauses what was running", () => {
	const running = { ...row(), status: "running" };
	const reset = resetInterrupted(running);
	assert.equal(reset.status, "paused");
	assert.equal(reset.pauseReason, "restarted");
	assert.equal(resetInterrupted({ ...running, status: "done" }).status, "done");
});

test("the prompt names the round, the cap and the markers", () => {
	const text = roundPrompt(row(), 3);
	assert.match(text, /round="3" max="4"/);
	assert.match(text, /persistent:done/);
	assert.match(text, /persistent:stop/);
});

test("roles are offered as subagent presets in the round prompt", () => {
	const text = roundPrompt(row(), 2, [
		{ name: "reviewer", instructions: "Check the diff for regressions.", tools: ["read", "grep"], model: "" },
	]);
	assert.match(text, /reviewer: Check the diff for regressions\./);
	assert.match(
		text,
		/pi__subagents__tools__spawn\(\{ name: "reviewer", task: "<task>", tools: \["read", "grep"\], model: "inherit" \}\)/,
	);
});

test("no roles means no spawn section", () => {
	assert.doesNotMatch(roundPrompt(row(), 1), /pi__subagents__tools__spawn/);
});
