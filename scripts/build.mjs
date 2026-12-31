import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import "./write-version.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });

const shared = {
	entryPoints: [path.join(root, "src/index.js")],
	bundle: true,
	platform: "node",
	target: "node20",
};
await Promise.all([
	build({ ...shared, format: "esm", outfile: path.join(dist, "index.js") }),
	build({ ...shared, format: "cjs", outfile: path.join(dist, "index.cjs") }),
]);

// TypeScript reads a declaration file's module format from its extension, so
// each build needs its own copy. index.d.ts has no imports, so a copy is enough.
const types = path.join(root, "src/index.d.ts");
fs.copyFileSync(types, path.join(dist, "index.d.ts"));
fs.copyFileSync(types, path.join(dist, "index.d.cts"));
