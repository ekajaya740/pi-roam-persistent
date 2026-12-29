// The one-time migration off the 0.1.0 Role store: each stored role becomes a role file in `~/.config/pi/roles`, the
// folder the role plugin reads. The old store table stays behind when a kind leaves, so this reads it directly and
// works after the Role kind is gone. Repeating it writes nothing that is already there.
//
//   npm run export:roles [-- --store <store.sqlite> --out <folder>]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/** The 0.1.0 Role store's table, as Chord names it. */
export const ROLE_TABLE = "ekajaya.persistent.role-store:ekajaya.persistent.roles";

/** One row of the old Role store. */
export interface StoredRole {
	readonly id: string;
	readonly label: string;
	readonly instructions: string;
	readonly tools: string;
	readonly model: string;
}

/** The tools a role with none listed used in a round prompt. */
const DEFAULT_TOOLS = ["read", "grep", "glob"];
/** A description is one line, and the role file's list of a role should stay readable. */
const DESCRIPTION_LIMIT = 160;

/** A role file's name: the label as a kebab-case slug, or the id's head when the label has no slug. */
export function slugOf(role: StoredRole): string {
	const slug = role.label
		.trim()
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/gu, "-")
		.replaceAll(/^-+|-+$/gu, "");
	return slug === "" ? `role-${role.id.slice(0, 8)}` : slug;
}

/** The description role files require: the instructions' first line, or one naming the export. */
function descriptionOf(role: StoredRole): string {
	const first = role.instructions
		.split("\n")
		.map((line) => line.trim())
		.find((line) => line !== "");
	if (first === undefined) return `Role ${role.label}, exported from ekajaya.persistent.`;
	const collapsed = first.replaceAll(/\s+/gu, " ");
	return collapsed.length > DESCRIPTION_LIMIT ? `${collapsed.slice(0, DESCRIPTION_LIMIT - 1)}…` : collapsed;
}

/** One role file: `format`, `name`, `description`, `tools`, `model` in frontmatter, the instructions as the body. */
export function roleMarkdown(role: StoredRole): string {
	const tools = role.tools
		.split(",")
		.map((tool) => tool.trim())
		.filter((tool) => tool !== "");
	const lines = [
		"---",
		"format: 1",
		`name: ${slugOf(role)}`,
		`description: "${descriptionOf(role).replaceAll('"', '\\"')}"`,
		`tools: [${(tools.length === 0 ? DEFAULT_TOOLS : tools).join(", ")}]`,
	];
	const model = role.model.trim();
	if (/^[^\s/]+\/\S+$/u.test(model)) lines.push(`model: ${model}`);
	lines.push("---", "", role.instructions.trim(), "");
	return lines.join("\n");
}

/** What one run did: files it wrote, ones it left as they were, and roles it could not turn into a file. */
export interface ExportResult {
	readonly written: string[];
	readonly kept: string[];
	readonly skipped: string[];
}

/** Writes one file per role into `folder`, never overwriting a file that is already there. */
export function exportRoles(roles: readonly StoredRole[], folder: string): ExportResult {
	const written: string[] = [];
	const kept: string[] = [];
	const skipped: string[] = [];
	mkdirSync(folder, { recursive: true });
	for (const role of roles) {
		if (role.label.trim() === "" || role.instructions.trim() === "") {
			skipped.push(`${role.id}: a role needs a name and instructions`);
			continue;
		}
		const path = join(folder, `${slugOf(role)}.md`);
		if (existsSync(path)) {
			kept.push(path);
			continue;
		}
		const temporary = `${path}.${process.pid}.tmp`;
		writeFileSync(temporary, roleMarkdown(role));
		renameSync(temporary, path);
		written.push(path);
	}
	return { written, kept, skipped };
}

/** The store.sqlite of the named Pi, asked of `pi-roam paths`. */
function storeOf(pi: string): string {
	const output = execFileSync("pi-roam", ["--pi", pi, "paths", "--json"], { encoding: "utf8" });
	const parsed: unknown = JSON.parse(output);
	const data = typeof parsed === "object" && parsed !== null && "data" in parsed ? parsed.data : undefined;
	if (typeof data !== "string") throw new Error("pi-roam paths named no data folder");
	return join(data, "server", "store.sqlite");
}

/** Whether a row read from the old table has every field the export uses. */
function isStoredRole(row: unknown): row is StoredRole {
	if (typeof row !== "object" || row === null) return false;
	for (const key of ["id", "label", "instructions", "tools", "model"] as const) {
		const value: unknown = Reflect.get(row, key);
		if (typeof value !== "string") return false;
	}
	return true;
}

/** Reads every stored role, reporting none when the old table is gone. */
export function storedRoles(storePath: string): StoredRole[] {
	const database = new DatabaseSync(storePath, { readOnly: true });
	try {
		const table = database.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(ROLE_TABLE);
		if (table === undefined) return [];
		const rows: unknown[] = database
			.prepare(`select id, label, instructions, tools, model from "${ROLE_TABLE}" order by label`)
			.all();
		return rows.filter(isStoredRole);
	} finally {
		database.close();
	}
}

/** `--store`, `--out` and `--pi` from the arguments, with the default paths. */
function options(argv: readonly string[]): { store: string; out: string } {
	let store = "";
	let out = join(homedir(), ".config", "pi", "roles");
	let pi = "default";
	for (let index = 0; index < argv.length; index += 1) {
		const flag = argv[index];
		const value = argv[index + 1] ?? "";
		if (flag === "--store") store = value;
		else if (flag === "--out") out = value;
		else if (flag === "--pi") pi = value;
		else if (flag === "--help" || flag === "-h") {
			console.log("usage: npm run export:roles [-- --store <store.sqlite>] [--out <folder>] [--pi <name>]");
			process.exit(0);
		} else continue;
		index += 1;
	}
	return { store: store === "" ? storeOf(pi) : store, out };
}

function main(): void {
	const { store, out } = options(process.argv.slice(2));
	const result = exportRoles(storedRoles(store), out);
	for (const path of result.written) console.log(`wrote ${path}`);
	for (const path of result.kept) console.log(`kept ${path} (already there)`);
	for (const message of result.skipped) console.log(`skipped ${message}`);
	if (result.written.length === 0 && result.kept.length === 0) console.log(`no stored roles in ${store}`);
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
