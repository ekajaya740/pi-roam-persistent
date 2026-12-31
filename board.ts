// The board feed (`GET /x/ekajaya.persistent/board`): this plugin's objectives as a kanban board — one column per run
// status, one card per objective — in the board feed format (version 1) any reader may draw. Plain JSON: no plugin
// imports another.
import {
	type Ctx,
	contribute,
	type FacetHost,
	type JsonValue,
	type PiRoamPrincipal,
	type ThingId,
} from "@earendil-works/pi-roam/v1";
import { Http, type HttpResponse, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { BOARD_PATH } from "./contract.ts";
import { roundCap } from "./engine.ts";
import { persistentPlugin } from "./plugin.ts";
import { type EngineRow, EngineStore } from "./store.ts";

/** How a column or a card reads at a glance (the kanban rendering's tones). */
export type Tone = "neutral" | "info" | "ok" | "warn" | "err" | "muted";

/** The unified work state a card reads as on the kanban board. */
export type CardState = "working" | "scheduled" | "paused" | "idle" | "done" | "stopped";

/** One card of the board feed. */
export type BoardCard = {
	readonly id: string;
	readonly title: string;
	readonly subtitle?: string;
	readonly body?: string;
	readonly badges?: readonly string[];
	readonly details?: readonly { readonly label: string; readonly value: string }[];
	readonly tone?: Tone;
	readonly state: CardState;
	readonly open?: { readonly workspace: string; readonly thing?: string };
};

/** One column of the board feed. */
export type BoardColumn = {
	readonly id: string;
	readonly title: string;
	readonly tone: Tone;
	readonly cards: readonly BoardCard[];
};

/** The board feed, version 1. */
export type BoardFeed = {
	readonly version: 1;
	readonly title: string;
	readonly subtitle: string;
	readonly updatedAt: number;
	readonly columns: readonly BoardColumn[];
};

/** What a pause reason sounds like on a card. */
const PAUSE_REASONS: Readonly<Record<string, string>> = {
	user: "paused by a person",
	"round-limit": "round limit reached",
	time: "time limit reached",
	"verify-failed": "verification failed",
	restarted: "Pi restarted",
};

/** The columns, left to right: every run status in the page's order. */
const COLUMNS: readonly {
	readonly id: string;
	readonly title: string;
	readonly tone: Tone;
	readonly status: string;
}[] = [
	{ id: "running", title: "Running", tone: "info", status: "running" },
	{ id: "paused", title: "Paused", tone: "warn", status: "paused" },
	{ id: "idle", title: "Idle", tone: "neutral", status: "idle" },
	{ id: "done", title: "Done", tone: "ok", status: "done" },
	{ id: "stopped", title: "Stopped", tone: "muted", status: "stopped" },
];

function firstLine(text: string, max: number): string {
	const line = text.trim().split("\n")[0]?.trim() ?? "";
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function tail(text: string, max: number): string {
	const trimmed = text.trim();
	return trimmed.length <= max ? trimmed : `…${trimmed.slice(-max)}`;
}

function remaining(ms: number): string {
	const minutes = Math.ceil(ms / 60_000);
	if (minutes <= 0) return "due now";
	if (minutes < 60) return `${minutes} min left`;
	const hours = Math.floor(minutes / 60);
	return `${hours} h ${minutes % 60} min left`;
}

function toneOf(row: EngineRow): Tone {
	if (row.status === "running") return "info";
	if (row.status === "done") return "ok";
	if (row.status === "stopped") return "muted";
	if (row.status === "paused") return row.pauseReason === "verify-failed" ? "err" : "warn";
	return "neutral";
}

function stateOf(row: EngineRow): CardState {
	switch (row.status) {
		case "running":
			return "working";
		case "paused":
			return "paused";
		case "done":
			return "done";
		case "stopped":
			return "stopped";
		default:
			return "idle";
	}
}

/** One objective's card: its name (the goal's first line without one), round, deadline, pause reason and error tail. */
export function cardOf(row: EngineRow, name: string | undefined, now: number): BoardCard {
	const goal = row.objective.trim();
	const line = firstLine(goal, 80);
	const named = name === undefined ? "" : name.trim();
	const title = named === "" ? line || "(untitled)" : named;
	const subtitle = named === "" || line === "" || line === named ? undefined : line;
	const badges: string[] = [];
	if (row.round > 0) badges.push(`round ${row.round} of ${roundCap(row.maxRounds)}`);
	if (row.verify !== "") badges.push("verify gate");
	if (row.failures > 0) badges.push(`${row.failures} failed send${row.failures === 1 ? "" : "s"}`);
	const details: { label: string; value: string }[] = [];
	if (row.status === "running" && row.deadlineAt > 0)
		details.push({ label: "Deadline", value: remaining(row.deadlineAt - now) });
	if (row.status === "paused")
		details.push({ label: "Paused", value: PAUSE_REASONS[row.pauseReason] ?? (row.pauseReason || "paused") });
	if (row.session !== "") details.push({ label: "Session", value: row.session.slice(0, 8) });
	const error = tail(row.lastError, 600);
	// The thing is opened as seen from the session it targets: it shows there when it was made in that workspace or above.
	const open = row.session === "" ? undefined : { workspace: row.session, thing: row.id };
	return {
		id: row.id,
		title,
		...(subtitle === undefined ? {} : { subtitle }),
		...(error === "" ? {} : { body: error }),
		...(badges.length === 0 ? {} : { badges }),
		...(details.length === 0 ? {} : { details }),
		...(row.status === "idle" ? {} : { tone: toneOf(row) }),
		state: stateOf(row),
		...(open === undefined ? {} : { open }),
	};
}

/** The whole board: the rows by status, the thing names by thing id, and the time the feed was made. */
export function buildBoard(rows: readonly EngineRow[], names: ReadonlyMap<string, string>, now: number): BoardFeed {
	return {
		version: 1,
		title: "Objectives",
		subtitle: persistentPlugin.name,
		updatedAt: now,
		columns: COLUMNS.map((column) => ({
			id: column.id,
			title: column.title,
			tone: column.tone,
			cards: rows.filter((row) => row.status === column.status).map((row) => cardOf(row, names.get(row.id), now)),
		})),
	};
}

/** Serves `GET /x/ekajaya.persistent/board`: any signed-in reader gets the feed. */
export function serveBoard(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, persistentPlugin.id("board"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(Http, {
			routes: {
				[`GET ${BOARD_PATH}`]: { handler: (_request, ctx) => board(runtime.value.host, ctx) },
			},
		});
	});
}

async function board(host: ServerRuntime["host"], ctx: Ctx): Promise<HttpResponse> {
	return host.root(async (root): Promise<HttpResponse> => {
		const rows = await (await root.get(EngineStore, {})).rows({}, root);
		const things = await root.get(Things, {});
		const names = new Map<string, string>();
		await Promise.all(
			rows.map(async (row) => {
				try {
					const name = await things.nameOf({ thing: row.id as unknown as ThingId }, root);
					if (name !== null && name !== "") names.set(row.id, name);
				} catch {
					// A name is a nicety: the card falls back to the goal's first line.
				}
			}),
		);
		const feed = buildBoard(rows, names, Date.now());
		return { kind: "json", value: feed as unknown as JsonValue };
	}, ctx);
}
