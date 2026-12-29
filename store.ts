// The engine's own table: one row per objective, mirrored from the kind on make, Configure and delete. Run state lives
// here, not in thing values, so the timer can read every objective without opening the things layer.
import { arr, type FacetHost, int, method, obj, type PiRoamPrincipal, query, str } from "@earendil-works/pi-roam/v1";
import { persistentPlugin } from "./plugin.ts";

/** One objective's whole run state. */
const Row = obj({
	id: str(),
	objective: str(),
	session: str(),
	maxRounds: int(),
	maxMinutes: int(),
	verify: str(),
	cwd: str(),
	status: str(),
	round: int(),
	startedAt: int(),
	deadlineAt: int(),
	lastSeenAt: int(),
	lastSentAt: int(),
	failures: int(),
	pauseReason: str(),
	lastError: str(),
});

/** One objective's run state (see `Row`). */
export type EngineRow = {
	id: string;
	objective: string;
	session: string;
	maxRounds: number;
	maxMinutes: number;
	verify: string;
	cwd: string;
	status: string;
	round: number;
	startedAt: number;
	deadlineAt: number;
	lastSeenAt: number;
	lastSentAt: number;
	failures: number;
	pauseReason: string;
	lastError: string;
};

/** A row before anything ran. */
export function emptyRow(id: string): EngineRow {
	return {
		id,
		objective: "",
		session: "",
		maxRounds: 0,
		maxMinutes: 0,
		verify: "",
		cwd: "",
		status: "idle",
		round: 0,
		startedAt: 0,
		deadlineAt: 0,
		lastSeenAt: 0,
		lastSentAt: 0,
		failures: 0,
		pauseReason: "",
		lastError: "",
	};
}

/** The engine's store: every objective's row, written whole. */
export const EngineStore = persistentPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Every row; the timer asks this once per tick. */
		rows: method(obj({}), arr(Row)),
		/** One row, or none. */
		one: method(obj({ id: str() }), arr(Row)),
		/** Writes a row whole. */
		save: method(obj({ row: Row })),
		/** Forgets a row. Safe to repeat. */
		remove: method(obj({ id: str() })),
	},
});

/** A role: a reusable subagent preset (instructions, tools, model). */
const Role = obj({
	id: str(),
	label: str(),
	instructions: str(),
	tools: str(),
	model: str(),
});

/** One role's fields (see `Role`). */
export type RoleRow = {
	id: string;
	label: string;
	instructions: string;
	tools: string;
	model: string;
};

/** A row before the role was configured. */
export function emptyRole(id: string): RoleRow {
	return { id, label: "", instructions: "", tools: "", model: "" };
}

/** The role catalog: every role, written whole. */
export const RoleStore = persistentPlugin.local("role-store", {
	version: 1,
	params: {},
	members: {
		rows: method(obj({}), arr(Role)),
		one: method(obj({ id: str() }), arr(Role)),
		save: method(obj({ row: Role })),
		remove: method(obj({ id: str() })),
	},
});

/** One row per role, keyed by the thing's id. */
const Roles = persistentPlugin.table("roles", {
	version: 1,
	columns: { id: str(), label: str(), instructions: str(), tools: str(), model: str() },
	key: ["id"],
});

/** Serves `RoleStore` on `host`. */
export function serveRoleStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(RoleStore, (_params, self) => {
		const roles = self.table(Roles);
		return {
			rows: (_args, ctx) => self.tx(async (tx) => (await tx.page(roles, query(Roles), 1000)).items, ctx),
			one: ({ id }, ctx) =>
				self.tx(async (tx) => {
					const found = await tx.get(roles, { id });
					return found === undefined ? [] : [found];
				}, ctx),
			save: ({ row }, ctx) =>
				self.tx(async (tx) => {
					tx.put(roles, row);
					return null;
				}, ctx),
			remove: ({ id }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(roles, { id });
					return null;
				}, ctx),
		};
	});
}

/** The ticker object: no state of its own; it starts the timer when served. */
export const Ticker = persistentPlugin.local("ticker", { version: 1, params: {}, members: {} });

/** One row per objective, keyed by the thing's id. */
const Objectives = persistentPlugin.table("objectives", {
	version: 1,
	columns: {
		id: str(),
		objective: str(),
		session: str(),
		maxRounds: int(),
		maxMinutes: int(),
		verify: str(),
		cwd: str(),
		status: str(),
		round: int(),
		startedAt: int(),
		deadlineAt: int(),
		lastSeenAt: int(),
		lastSentAt: int(),
		failures: int(),
		pauseReason: str(),
		lastError: str(),
	},
	key: ["id"],
});

/** Serves `EngineStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(EngineStore, (_params, self) => {
		const objectives = self.table(Objectives);
		return {
			rows: (_args, ctx) => self.tx(async (tx) => (await tx.page(objectives, query(Objectives), 1000)).items, ctx),
			one: ({ id }, ctx) =>
				self.tx(async (tx) => {
					const found = await tx.get(objectives, { id });
					return found === undefined ? [] : [found];
				}, ctx),
			save: ({ row }, ctx) =>
				self.tx(async (tx) => {
					tx.put(objectives, row);
					return null;
				}, ctx),
			remove: ({ id }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(objectives, { id });
					return null;
				}, ctx),
		};
	});
}
