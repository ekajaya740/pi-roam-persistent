// The one-time migration's product: role files the role plugin can read, and a second run that changes nothing that
// is already there. Pure, because the store it reads is the old version's and the file it writes is the whole rule.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { exportRoles, type StoredRole } from "../export-roles.ts";

const folder = mkdtempSync(join(tmpdir(), "persistent-export-"));

after(() => rmSync(folder, { recursive: true, force: true }));

const reviewer: StoredRole = {
	id: "01a2c0e0-de5a-731a-86f1-4610d43f1816",
	label: "reviewer",
	instructions: "Inspect the changed files for regressions; cite exact file:line evidence.",
	tools: "read, grep, glob",
	model: "",
};

test("a stored role becomes a role file the role plugin reads", () => {
	const out = join(folder, "write");
	const path = join(out, "reviewer.md");
	const result = exportRoles([reviewer], out);
	assert.deepEqual(result.written, [path]);
	assert.equal(
		readFileSync(path, "utf8"),
		'---\nformat: 1\nname: reviewer\ndescription: "Inspect the changed files for regressions; cite exact file:line evidence."\ntools: [read, grep, glob]\n---\n\nInspect the changed files for regressions; cite exact file:line evidence.\n',
	);
});

test("a second run keeps every file already there", () => {
	const out = join(folder, "keep");
	const path = join(out, "reviewer.md");
	const first = exportRoles([reviewer], out);
	assert.deepEqual(first.written, [path]);
	writeFileSync(path, "edited by hand\n");
	const second = exportRoles([reviewer], out);
	assert.deepEqual(second.written, []);
	assert.deepEqual(second.kept, [path]);
	assert.equal(readFileSync(path, "utf8"), "edited by hand\n");
});
