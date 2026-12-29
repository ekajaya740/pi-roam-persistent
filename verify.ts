// The operator's gate: one shell command, a timeout, and the tail of its output. No model tool can change it.
import { spawn } from "node:child_process";

/** Runs `command` in `cwd`; resolves the exit code (null: it never ran) and the capped output. */
export function runVerify(
	command: string,
	cwd: string,
	timeoutMs: number,
): Promise<{ exit: number | null; output: string }> {
	return new Promise((resolve) => {
		const child = spawn("sh", ["-c", command], {
			cwd: cwd === "" ? undefined : cwd,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let output = "";
		const keep = (chunk: Buffer) => {
			output = (output + chunk.toString("utf8")).slice(-4000);
		};
		child.stdout.on("data", keep);
		child.stderr.on("data", keep);
		const timer = setTimeout(
			() => {
				child.kill("SIGKILL");
			},
			Math.max(1_000, timeoutMs),
		);
		child.on("error", (error) => {
			clearTimeout(timer);
			resolve({ exit: null, output: `${String(error)}\n${output}` });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			resolve({ exit: code, output });
		});
	});
}
