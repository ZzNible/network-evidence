/** Bundle the stdio server into one file with no runtime dependency, plus the licenses of what it embeds. */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const out = join(here, "dist");
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: [join(here, "src/cli.ts")],
  outfile: join(out, "cli.js"),
  bundle: true, platform: "node", format: "esm", target: "node20", treeShaking: true, metafile: true, legalComments: "none",
  // Some embedded CommonJS modules call require() for Node built-ins.
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
});

const used = Object.entries(Object.values(metafile.outputs)[0].inputs).filter(([, i]) => i.bytesInOutput > 0).map(([path]) => path);
const packages = new Set(used.flatMap((p) => p.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/) ?? []));
const notices = [...packages].sort().map((dir) => {
  const pkg = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"));
  const file = readdirSync(join(root, dir)).find((f) => /^licen[cs]e/i.test(f));
  const text = file === undefined ? "(no license file in the package)" : readFileSync(join(root, dir, file), "utf8").trim();
  return `${pkg.name}@${pkg.version} (${pkg.license})\n\n${text}\n`;
});
writeFileSync(join(out, "THIRD_PARTY_LICENSES.txt"), notices.join(`\n${"-".repeat(72)}\n\n`));
console.error(`dist/cli.js: ${Object.values(metafile.outputs)[0].bytes} bytes; embeds ${[...packages].map((d) => d.replace(/^.*node_modules\//, "")).join(", ")}`);
