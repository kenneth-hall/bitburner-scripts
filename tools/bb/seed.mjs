// Serves src/ on localhost:18777 (CORS) and wgets the named files into the game: the
// workaround for viteburner never uploading brand-new files (docs/dev-server.md).
// Usage: node tools/bb/seed.mjs a.js [b.js ...]
import http from "node:http";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const files = process.argv.slice(2).filter((f) => /^[\w.-]+$/.test(f));
const srv = http.createServer((q, r) => {
  const f = q.url.slice(1);
  r.setHeader("Access-Control-Allow-Origin", "*");
  if (!files.includes(f)) return void r.writeHead(404).end();
  r.end(readFileSync(new URL("../../src/" + f, import.meta.url)));
}).listen(18777, "127.0.0.1");
const run = promisify(execFile);
for (const f of files) {
  const { stdout } = await run("node", ["tools/bb/cli.mjs", "terminal", `wget http://localhost:18777/${f} ${f}`]);
  console.log(stdout.trim().split("\n").slice(-2).join("\n"));
  await new Promise((r) => setTimeout(r, 1500));
}
srv.close(); srv.closeAllConnections();
