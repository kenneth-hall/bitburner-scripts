/**
 * bn8recon.js - read-only: everything that decides the BN8 route to Daedalus.
 * Factions (joined, invites, requirements, enemies, augs), aug price/rep/prereq/stats,
 * graft price/time, player mults, home cores cost. Writes bn8recon-<epoch>.json.
 * ASCII-only: seeded via wget (docs/dev-server.md).
 */
/** @param {NS} ns */
export async function main(ns) {
  const s = ns.singularity;
  const p = ns.getPlayer();
  const out = { ts: Date.now(), player: p, coresCost: s.getUpgradeHomeCoresCost(), owned: s.getOwnedAugmentations(false), queuedToo: s.getOwnedAugmentations(true), invites: s.checkFactionInvitations(), factions: {}, augs: {}, graft: {} };
  for (const f of Object.values(ns.enums.FactionName)) {
    try {
      out.factions[f] = { req: s.getFactionInviteRequirements(f), enemies: s.getFactionEnemies(f), favor: s.getFactionFavor(f), rep: s.getFactionRep(f), work: s.getFactionWorkTypes(f), augs: s.getAugmentationsFromFaction(f) };
    } catch (e) { out.factions[f] = { err: String(e).slice(0, 150) }; }
  }
  const names = new Set(Object.values(out.factions).flatMap((f) => f.augs || []));
  const graftable = ns.grafting.getGraftableAugmentations();
  for (const a of graftable) names.add(a);
  for (const a of names) {
    const mults = Object.fromEntries(Object.entries(s.getAugmentationStats(a)).filter(([, v]) => v !== 1));
    out.augs[a] = { price: s.getAugmentationPrice(a), rep: s.getAugmentationRepReq(a), pre: s.getAugmentationPrereq(a), mults };
  }
  for (const a of graftable) out.graft[a] = { price: ns.grafting.getAugmentationGraftPrice(a), ms: ns.grafting.getAugmentationGraftTime(a) };
  const file = "bn8recon-" + out.ts + ".json";
  ns.write(file, JSON.stringify(out), "w");
  ns.tprint("bn8recon -> " + file);
}
