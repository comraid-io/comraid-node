// Installs the packed tarball into a throwaway project and loads it the way
// customers do: CommonJS, ESM, TypeScript in both formats, and SWC to CommonJS.
// Usage: node scripts/smoke.mjs <tarball>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (!process.argv[2]) throw new Error("Usage: node scripts/smoke.mjs <tarball>");
const tarball = path.resolve(process.argv[2]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comraid-node-smoke-"));

function run(label, command, args) {
	const result = spawnSync(command, args, { cwd: dir, encoding: "utf8" });
	if (result.status !== 0) {
		throw new Error(`${label} failed\n${result.error ?? ""}${result.stdout}${result.stderr}`);
	}
	console.log(`ok - ${label}`);
}

const checks = `
if (typeof ComRaid !== "function") throw new Error("ComRaid is missing");
if (ComRaid.name !== "ComRaid") throw new Error("ComRaid was renamed");
const client = new ComRaid({ apiKey: "cr_sk_smoke" });
if (typeof client.push.send !== "function") throw new Error("push.send is missing");
if (typeof identity.createToken !== "function") throw new Error("identity is missing");
if (!(ComRaidTimeoutError.prototype instanceof ComRaidError)) throw new Error("error classes are broken");
`;
const names = "ComRaid, ComRaidError, ComRaidTimeoutError, identity";
const typed = `import { ${names}, type PushContent } from "@comraid/node";
export const content: PushContent = { title: "Hello", body: "World" };
${checks}`;

const files = {
	"package.json": JSON.stringify({ name: "smoke", private: true }),
	"cjs.cjs": `const { ${names} } = require("@comraid/node");\n${checks}`,
	"esm.mjs": `import { ${names} } from "@comraid/node";\n${checks}`,
	"types-cjs.cts": typed,
	"types-esm.mts": typed,
	"swc.ts": typed,
	"swc.cjs": `const fs = require("node:fs");
const { transformFileSync } = require("@swc/core");
const { code } = transformFileSync("swc.ts", {
	swcrc: false,
	jsc: { parser: { syntax: "typescript" }, target: "es2022" },
	module: { type: "commonjs" },
});
if (!code.includes('require("@comraid/node")')) throw new Error("SWC did not emit require()");
fs.writeFileSync("swc-out.cjs", code);
`,
};

try {
	for (const [name, contents] of Object.entries(files)) {
		fs.writeFileSync(path.join(dir, name), contents);
	}
	run("install tarball", "npm", [
		"install", "--no-audit", "--no-fund", "--engine-strict",
		tarball, "typescript@5.9.2", "@swc/core@1.13.5", "@types/node@20.19.0",
	]);
	const node = process.execPath;
	run("CommonJS require()", node, ["cjs.cjs"]);
	run("ESM import", node, ["esm.mjs"]);
	run("SWC compiles to CommonJS", node, ["swc.cjs"]);
	run("SWC output runs", node, ["swc-out.cjs"]);
	for (const mode of ["node16", "nodenext"]) {
		run(`TypeScript ${mode}, CommonJS and ESM`, node, [
			"node_modules/typescript/bin/tsc", "--noEmit", "--strict",
			"--module", mode, "--moduleResolution", mode, "types-cjs.cts", "types-esm.mts",
		]);
	}
	console.log(`Smoke tests passed on Node ${process.version}`);
} finally {
	fs.rmSync(dir, { recursive: true, force: true });
}
