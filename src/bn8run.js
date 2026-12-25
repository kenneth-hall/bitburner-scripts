/**
 * bn8run.js - BN8 resident: port openers -> root everything -> graft 30 augs ->
 * join Daedalus -> donate for rep -> buy The Red Pill -> STOP.
 *
 * It never installs augmentations: that wipes all cash and stock, so it is a separate,
 * deliberate step (stage "ready-to-install").
 *
 * WHY THESE 30. Entropy multiplies every stat by 0.98 per graft (x0.545 at 30), and
 * Daedalus needs hacking 2,500. The 30 fastest grafts end at a hacking multiplier of 0.97,
 * which can never get there; this list costs 3.6h more and ends at about 5.4.
 * Derived from logs/bn8recon-*.json (2026-12-25). Order: prereqs, then hacking value per hour.
 *
 * Grafting owns the player-action slot: anything that takes it forfeits the graft and its
 * price. Do not run backdoorfactions.js / augfarmer.js / studybootstrap.js beside this.
 * Controls: bn8-off.txt on home stops new actions. Safe to restart: owned augs are skipped
 * and a running graft is waited for.
 * Output: bn8run-state.json, bn8run-log.json. ASCII-only (docs/dev-server.md).
 */
import { recordTransaction } from "./translog.js";
import { getHosts } from "./hosts.js";

const POLL_MS = 5000;
const OFF_FILE = "bn8-off.txt";
const FOCUS_AUG = "Neuroreceptor Management Implant"; // removes the unfocused penalty
const DAEDALUS = "Daedalus";
const RED_PILL = "The Red Pill";
const MAX_START_FAILURES = 5;
const OPENERS = [["BruteSSH.exe", 500e3], ["FTPCrack.exe", 1.5e6], ["relaySMTP.exe", 5e6], ["HTTPWorm.exe", 30e6], ["SQLInject.exe", 250e6]];

export const PLAN = [
  "Neuroreceptor Management Implant",
  "Unstable Circadian Modulator",
  "Neuregen Gene Modification",
  "Neural-Retention Enhancement",
  "OmniTek InfoLoad",
  "QLink",
  "CRTX42-AA Gene Modification",
  "Embedded Netburner Module",
  "Neuronal Densification",
  "BitWire",
  "Artificial Bio-neural Network Implant",
  "PC Direct-Neural Interface",
  "PC Direct-Neural Interface Optimization Submodule",
  "Cranial Signal Processors - Gen I",
  "Cranial Signal Processors - Gen II",
  "Cranial Signal Processors - Gen III",
  "CashRoot Starter Kit",
  "violet Congruity Implant",
  "Synaptic Enhancement Implant",
  "Augmented Targeting I",
  "Speech Processor Implant",
  "Embedded Netburner Module Analyze Engine",
  "Augmented Targeting II",
  "DataJack",
  "Hacknet Node Kernel Direct-Neural Interface",
  "Augmented Targeting III",
  "Hacknet Node Core Direct-Neural Interface",
  "Bionic Legs",
  "Cranial Signal Processors - Gen IV",
  "Cranial Signal Processors - Gen V",
];

/** Pure. Next aug to graft: the first in plan order not yet owned, or null when done. */
export function nextGraft(plan, owned) {
  const have = new Set(owned);
  return plan.find((a) => !have.has(a)) ?? null;
}

/** Pure. Dollars to donate for the missing rep, with 10% margin. Rep = $ / 1e6 * faction_rep mult. */
export function donationFor(missingRep, repMult) {
  return missingRep > 0 ? Math.ceil((missingRep * 1e6 * 1.1) / repMult) : 0;
}

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const s = ns.singularity;
  let events = [];
  try { events = JSON.parse(ns.read("bn8run-log.json")) ?? []; } catch { events = []; }
  const note = (type, extra = {}) => {
    events.push({ t: Date.now(), type, ...extra });
    ns.write("bn8run-log.json", JSON.stringify(events.slice(-500)), "w");
  };
  const spend = (source, detail, amount) =>
    recordTransaction(ns, { type: "expense", source, detail, amount, timestamp: Date.now(), time: new Date().toLocaleTimeString() });
  note("start");
  let failures = 0;
  let current = null;

  while (true) {
    const p = ns.getPlayer();
    const owned = s.getOwnedAugmentations(false);
    let stage = "graft";
    let error = null;

    if (ns.fileExists(OFF_FILE, "home")) {
      stage = "off";
    } else {
      if (!ns.hasTorRouter() && s.purchaseTor()) spend("auto-tor", "TOR router", 200e3);
      for (const [file, cost] of OPENERS) {
        if (!ns.fileExists(file, "home") && s.purchaseProgram(file)) {
          spend("auto-program", file, cost);
          note("program", { file });
        }
      }
      const rooted = [];
      getHosts(ns, rooted);
      if (rooted.length) note("rooted", { count: rooted.length });

      const work = s.getCurrentWork();
      const target = nextGraft(PLAN, owned);
      if (current && work?.type !== "GRAFTING") {
        note(owned.includes(current.aug) ? "grafted" : "graft-lost", { aug: current.aug, hours: (Date.now() - current.startMs) / 36e5, owned: owned.length, hackMult: p.mults.hacking });
        current = null;
      }
      if (work?.type === "GRAFTING") {
        current ??= { aug: work.augmentation, startMs: Date.now() - work.cyclesWorked * 200 };
      } else if (work && work.type !== "CLASS") {
        stage = "yield-" + work.type; // someone took the slot on purpose; a class is just an idle filler
      } else if (target && failures >= MAX_START_FAILURES) {
        stage = "stuck";
        error = "could not start graft: " + target;
      } else if (target) {
        const price = ns.grafting.getAugmentationGraftPrice(target);
        if (p.city !== "New Tokyo") s.travelToCity("New Tokyo");
        ns.grafting.graftAugmentation(target, !owned.includes(FOCUS_AUG));
        await ns.sleep(1000);
        if (s.getCurrentWork()?.type === "GRAFTING") {
          failures = 0;
          current = { aug: target, startMs: Date.now() };
          spend("graft", target, price);
          note("graft-start", { aug: target, price, etaHours: ns.grafting.getAugmentationGraftTime(target) / 36e5 });
        } else {
          failures++;
          note("graft-start-failed", { aug: target, price, money: p.money });
        }
      } else {
        stage = "daedalus-wait";
      }

      if (!p.factions.includes(DAEDALUS)) {
        if (s.checkFactionInvitations().includes(DAEDALUS) && s.joinFaction(DAEDALUS)) note("joined", { faction: DAEDALUS });
      } else if (!s.getOwnedAugmentations(true).includes(RED_PILL)) {
        stage = "red-pill";
        const gap = s.getAugmentationRepReq(RED_PILL) - s.getFactionRep(DAEDALUS);
        const amount = donationFor(gap, p.mults.faction_rep);
        if (amount > 0) {
          const ok = p.money >= amount && s.donateToFaction(DAEDALUS, amount);
          if (ok) spend("donation", DAEDALUS, amount);
          note("donate", { amount, ok });
        } else {
          note("buy-red-pill", { ok: s.purchaseAugmentation(DAEDALUS, RED_PILL) });
        }
      } else {
        stage = "ready-to-install";
      }
    }

    ns.write("bn8run-state.json", JSON.stringify({
      ts: Date.now(), stage, error, city: p.city, money: p.money, hacking: p.skills.hacking, exp: p.exp.hacking,
      hackMult: p.mults.hacking, entropy: p.entropy, ownedAugs: owned.length, factions: p.factions,
      grafting: current, remaining: PLAN.filter((a) => !owned.includes(a)).length,
    }), "w");
    await ns.sleep(POLL_MS);
  }
}
