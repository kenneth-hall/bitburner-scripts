/**
 * rootall.js - one-shot: root every server the owned port openers allow, then exit.
 * For nodes run WITHOUT daemon.js (BN8), whose loop normally does this; xpfarm.js only
 * uses hosts that are already rooted. Spends nothing. Re-run after buying an opener.
 * ASCII-only (docs/dev-server.md).
 */
import { getHosts } from "./hosts.js";

/** @param {NS} ns */
export async function main(ns) {
  const hosts = await getHosts(ns);
  ns.tprint("rootall: " + hosts.length + " usable hosts, " + hosts.reduce((a, h) => a + (h.freeRam ?? 0), 0).toFixed(0) + " GB free");
}
