// The run's state machine, pure and testable: budgets, rounds, completion markers, and what the next tick should do.
// Nothing here touches the store, a session, or the clock beyond the `now` passed in.
//
// Design: omp-persistent-mode (MiaAI-Lab, MIT) for the bounded-round loop, budgets, verify gate, and restart pause;
// LangChain's "Building Persistent Agents" for goals as outcomes with a measurable check and always-on rounds.
// See CREDITS.md.
import type { ControlAnswer } from "@earendil-works/pi-roam/v1/sessions";
import type { EngineRow } from "./store.ts";

export const PLUGIN_NAME = "ekajaya.persistent";
export const DEFAULT_ROUNDS = 10;
export const DEFAULT_MINUTES = 30;
/** The run's own words for "met" and "blocked"; the round prompt asks for them. */
export const DONE_TOKEN = "[persistent:done]";
export const STOP_TOKEN = "[persistent:stop]";
/** How long a round may sit unanswered in an idle session before the run pauses as failed. */
export const NO_ANSWER_MS = 120_000;

export type Status = "idle" | "running" | "paused" | "done" | "stopped";

/** What the next tick asks the runtime to do. */
export type Step =
	| { kind: "none" }
	| { kind: "send"; round: number; text: string }
	| { kind: "verify"; text: string }
	| { kind: "pause"; reason: string }
	| { kind: "done" }
	| { kind: "stopped"; reason: string };

/** A decision: the row as it now stands (counters, seen answer) and what to do. */
export interface Decision {
	row: EngineRow;
	step: Step;
}

/** Round cap, with the default and a sane ceiling. */
export function roundCap(maxRounds: number): number {
	if (maxRounds <= 0) return DEFAULT_ROUNDS;
	return Math.min(maxRounds, 100);
}

/** Wall-clock cap in minutes, with the default and a sane ceiling. */
export function minuteCap(maxMinutes: number): number {
	if (maxMinutes <= 0) return DEFAULT_MINUTES;
	return Math.min(maxMinutes, 240);
}

/** A role a round may spawn as a read-only subagent, read from the role catalog. */
export interface RoleSpec {
	name: string;
	instructions: string;
	readonly tools: readonly string[];
	model: string;
}

/** The text one round places. `start` opens round one; later rounds continue. */
export function roundPrompt(row: EngineRow, round: number, roles: readonly RoleSpec[] = []): string {
	const cap = roundCap(row.maxRounds);
	const lines = [
		`<persistent_round round="${round}" max="${cap}">`,
		`Objective: ${row.objective}`,
		"Work toward it in this round: use the tools, change what is needed, and verify.",
		`When the objective is met, write ${DONE_TOKEN} in your final message with the evidence.`,
		`If you are blocked, write ${STOP_TOKEN} with the reason.`,
	];
	if (roles.length > 0) {
		lines.push("");
		lines.push("Roles you may spawn as read-only subagents for inspection, review, or a second opinion:");
		for (const role of roles) {
			const tools = role.tools.length === 0 ? ["read", "grep", "glob"] : role.tools;
			const model = role.model.trim() === "" ? "inherit" : role.model.trim();
			lines.push(`- ${role.name}: ${role.instructions}`);
			lines.push(
				`  spawn: pi__subagents__tools__spawn({ name: "${role.name}", task: "<task>", tools: [${tools
					.map((tool) => `"${tool}"`)
					.join(", ")}], model: "${model}" })`,
			);
		}
		lines.push(
			"The lead owns every edit and command; use the reports as evidence, never as a substitute for verification.",
		);
	}
	lines.push("</persistent_round>");
	return lines.join("\n");
}

/** A fresh run: round one, a new deadline, and the counters at zero. */
export function startRun(row: EngineRow, now: number, roles: readonly RoleSpec[] = []): Decision {
	const next: EngineRow = {
		...row,
		status: "running",
		round: 1,
		startedAt: now,
		deadlineAt: now + minuteCap(row.maxMinutes) * 60_000,
		lastSeenAt: now,
		lastSentAt: now,
		failures: 0,
		pauseReason: "",
		lastError: "",
	};
	return { row: next, step: { kind: "send", round: 1, text: roundPrompt(next, 1, roles) } };
}

/** After a restart, a running row is paused: autonomous turns never resume without a person's say-so. */
export function resetInterrupted(row: EngineRow): EngineRow {
	if (row.status !== "running") return row;
	return { ...row, status: "paused", pauseReason: "restarted" };
}

/** What one tick does: budgets first, then the session's newest answer, then the next round. */
export function decide(
	row: EngineRow,
	now: number,
	answer: ControlAnswer | null | undefined,
	roles: readonly RoleSpec[] = [],
): Decision {
	if (row.status !== "running") return { row, step: { kind: "none" } };
	if (now >= row.deadlineAt) {
		return {
			row: { ...row, status: "paused", pauseReason: "time-limit" },
			step: { kind: "pause", reason: "time-limit" },
		};
	}
	if (answer === null || answer === undefined || answer.state === "working") {
		return { row, step: { kind: "none" } };
	}
	const newest = answer.answers.at(-1);
	// Only an answer to this plugin's own round counts: a stale answer, or a person's, is not round completion.
	const answered =
		newest !== undefined &&
		newest.author?.kind === "plugin" &&
		newest.author.plugin === PLUGIN_NAME &&
		newest.at > row.lastSeenAt;
	if (!answered) {
		// The session is idle but has not answered the round sent at lastSentAt: past the grace, the agent run
		// probably ended without words (a model error, a crash). Pause instead of waiting forever.
		if (now - row.lastSentAt >= NO_ANSWER_MS) {
			return {
				row: {
					...row,
					status: "paused",
					pauseReason: "no-answer",
					lastError: "the session ended its round without an answer (the agent run may have failed)",
				},
				step: { kind: "pause", reason: "no-answer" },
			};
		}
		return { row, step: { kind: "none" } };
	}

	const seen: EngineRow = { ...row, lastSeenAt: newest.at };
	if (newest.text.includes(DONE_TOKEN)) {
		if (row.verify !== "") return { row: seen, step: { kind: "verify", text: newest.text } };
		return { row: { ...seen, status: "done", pauseReason: "" }, step: { kind: "done" } };
	}
	if (newest.text.includes(STOP_TOKEN)) {
		return {
			row: { ...seen, status: "stopped", pauseReason: "stopped" },
			step: { kind: "stopped", reason: "stopped" },
		};
	}
	if (row.round >= roundCap(row.maxRounds)) {
		return {
			row: { ...seen, status: "paused", pauseReason: "round-limit" },
			step: { kind: "pause", reason: "round-limit" },
		};
	}
	const nextRound = row.round + 1;
	const next: EngineRow = { ...seen, round: nextRound, lastSentAt: now };
	return { row: next, step: { kind: "send", round: nextRound, text: roundPrompt(next, nextRound, roles) } };
}

/** The outcome of the operator's verification command: zero completes, anything else pauses the run. */
export function afterVerify(row: EngineRow, exitCode: number | null, output: string): Decision {
	if (exitCode === 0) {
		return { row: { ...row, status: "done", pauseReason: "" }, step: { kind: "done" } };
	}
	return {
		row: {
			...row,
			status: "paused",
			pauseReason: "verify-failed",
			lastError: output.slice(-2000),
		},
		step: { kind: "pause", reason: "verify-failed" },
	};
}

/** A failed send counts; the third consecutive failure pauses the run. */
export function afterSendFailure(row: EngineRow, error: string): EngineRow {
	const failures = row.failures + 1;
	return {
		...row,
		failures,
		lastError: error.slice(-2000),
		status: failures >= 3 ? "paused" : row.status,
		pauseReason: failures >= 3 ? "error" : row.pauseReason,
	};
}
