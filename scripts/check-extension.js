import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
const requiredPaths = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_page,
  ...manifest.content_scripts.flatMap(({ js = [], css = [] }) => [...js, ...css])
];

for (const path of requiredPaths) {
  await readFile(new URL(path, root));
}

if (
  !manifest.host_permissions.includes("https://www.youtube.com/*") ||
  !manifest.content_scripts.some(({ matches }) =>
    matches.some((pattern) => pattern.startsWith("https://www.youtube.com/"))
  )
) {
  throw new Error("YouTube host permission or content-script match is missing.");
}

const contentSource = await readFile(
  new URL("src/content/content.js", root),
  "utf8"
);
if (!contentSource.includes("yt-lockup-view-model")) {
  throw new Error("YouTube current video-card selector is missing.");
}
if (!contentSource.includes("cvc-filter-panel--youtube")) {
  throw new Error("YouTube filter result layer is missing.");
}

async function JavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory()
        ? JavaScriptFiles(path)
        : extname(path) === ".js"
          ? [path]
          : [];
    })
  );
  return nested.flat();
}

for (const file of await JavaScriptFiles(fileURLToPath(new URL("src", root)))) {
  const result = spawnSync(process.execPath, ["--check", file], {
    encoding: "utf8"
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr);
    process.exit(result.status || 1);
  }
}

console.log(`Manifest ${manifest.version} and JavaScript syntax are valid.`);
