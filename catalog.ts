// The role catalog the role plugin writes (`~/.config/pi/roles.catalog.json`): read as a file, never imported as code.
// A missing, malformed, or newer-format artifact means no roles: a round runs without them rather than failing.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RoleSpec } from "./engine.ts";

/** The artifact format this plugin reads; anything else is left alone. */
export const CATALOG_FORMAT = 1;

/** The catalog path, `PI_ROAM_ROLES_CATALOG` naming another in tests. */
export function catalogPath(): string {
	return process.env.PI_ROAM_ROLES_CATALOG ?? join(homedir(), ".config", "pi", "roles.catalog.json");
}

/** The enabled roles of the catalog at `path`, or none when it is absent or unreadable. */
export function readEnabledRoles(path: string = catalogPath()): RoleSpec[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return [];
	}
	if (typeof parsed !== "object" || parsed === null) return [];
	if (!("format" in parsed) || parsed.format !== CATALOG_FORMAT) return [];
	if (!("roles" in parsed) || !Array.isArray(parsed.roles)) return [];
	const roles: RoleSpec[] = [];
	for (const entry of parsed.roles) {
		if (typeof entry !== "object" || entry === null) continue;
		if (Reflect.get(entry, "enabled") !== true) continue;
		const name: unknown = Reflect.get(entry, "name");
		if (typeof name !== "string" || name === "") continue;
		const instructions: unknown = Reflect.get(entry, "instructions");
		if (typeof instructions !== "string") continue;
		const listed: unknown = Reflect.get(entry, "tools");
		const tools = Array.isArray(listed)
			? listed.filter((tool): tool is string => typeof tool === "string" && tool !== "")
			: [];
		const model: unknown = Reflect.get(entry, "model");
		roles.push({ name, instructions, tools, model: typeof model === "string" ? model : "" });
	}
	return roles;
}
