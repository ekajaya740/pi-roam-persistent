// The catalog is the role plugin's file, so the rules are what this plugin makes of it: enabled roles in the round
// prompt, and no roles at all when the file is absent, malformed, or a format this version does not know.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { readEnabledRoles } from "../catalog.ts";
import { roundPrompt } from "../engine.ts";
import { emptyRow } from "../store.ts";

const folder = mkdtempSync(join(tmpdir(), "persistent-catalog-"));
const saved = process.env.PI_ROAM_ROLES_CATALOG;

after(() => {
	if (saved === undefined) delete process.env.PI_ROAM_ROLES_CATALOG;
	else process.env.PI_ROAM_ROLES_CATALOG = saved;
	rmSync(folder, { recursive: true, force: true });
});

/** Points the reader at `name` in the test's folder and says where it is. */
function artifact(name: string, text: string): string {
	const path = join(folder, name);
	writeFileSync(path, text);
	process.env.PI_ROAM_ROLES_CATALOG = path;
	return path;
}

function catalog(roles: unknown[], format: unknown = 1): string {
	return `${JSON.stringify({ format, generatedAt: "2026-12-29T00:00:00.000Z", roles, findings: [] })}\n`;
}

test("an enabled catalog role is offered as a subagent preset in the round prompt", () => {
	artifact(
		"enabled.json",
		catalog([
			{
				name: "reviewer",
				description: "Reviews a diff.",
				tools: ["read", "grep"],
				instructions: "Check the diff for regressions.",
				path: "/roles/reviewer.md",
				source: "user",
				enabled: true,
			},
			{
				name: "researcher",
				description: "Reads sources.",
				instructions: "Gather primary sources.",
				path: "/roles/researcher.md",
				source: "bundled",
				enabled: false,
			},
		]),
	);
	const roles = readEnabledRoles();
	assert.deepEqual(roles, [
		{ name: "reviewer", instructions: "Check the diff for regressions.", tools: ["read", "grep"], model: "" },
	]);
	const text = roundPrompt(emptyRow("obj-1"), 2, roles);
	assert.match(text, /reviewer: Check the diff for regressions\./);
	assert.match(
		text,
		/pi__subagents__tools__spawn\(\{ name: "reviewer", task: "<task>", tools: \["read", "grep"\], model: "inherit" \}\)/,
	);
	assert.doesNotMatch(text, /researcher/);
});

test("a missing artifact gives no roles, and the prompt says nothing of them", () => {
	process.env.PI_ROAM_ROLES_CATALOG = join(folder, "absent.json");
	assert.deepEqual(readEnabledRoles(), []);
	assert.doesNotMatch(roundPrompt(emptyRow("obj-1"), 1, readEnabledRoles()), /pi__subagents__tools__spawn/);
});

test("a malformed artifact gives no roles", () => {
	artifact("broken.json", "{ not json");
	assert.deepEqual(readEnabledRoles(), []);
});

test("a newer catalog format gives no roles", () => {
	artifact("newer.json", catalog([{ name: "reviewer", instructions: "x", enabled: true }], 2));
	assert.deepEqual(readEnabledRoles(), []);
});
