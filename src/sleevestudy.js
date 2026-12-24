/**
 * sleevestudy.js - one-shot: put every sleeve on the free Computer Science class at
 * Rothman University (hacking exp). Written for BN8, where crime pays nothing.
 * Only works while the sleeve is in Sector-12. ASCII-only (docs/dev-server.md).
 */
/** @param {NS} ns */
export async function main(ns) {
  for (let i = 0; i < ns.sleeve.getNumSleeves(); i++) {
    const ok = ns.sleeve.setToUniversityCourse(i, "Rothman University", "Computer Science");
    ns.tprint("sleevestudy: sleeve " + i + " started=" + ok + " task=" + JSON.stringify(ns.sleeve.getTask(i)));
  }
}
