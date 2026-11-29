import type { StatKey } from "./stats.ts";

/**
 * Ship class registry. Only the Tier-1 Drifter exists in this MVP.
 * `upgradesTo` is the extension point for the future branching evolution graph:
 * adding a class means adding an entry here and linking it from its parent.
 */
export type ShipClassId = "drifter";

export interface ShipClassDef {
  id: ShipClassId;
  name: string;
  tier: number;
  /** Hull points (not upgradeable in this MVP). */
  hull: number;
  /** Collision radius in world units. */
  hitRadius: number;
  /** Mass for ship-to-ship and rock collisions. Heavier ships hit harder and take less damage. */
  mass: number;
  /** Value at level 0 for every upgradeable stat. */
  base: Record<StatKey, number>;
  /** Added per upgrade level. */
  perLevel: Record<StatKey, number>;
  /** Future evolution targets (empty for now). */
  upgradesTo: readonly ShipClassId[];
}

export const SHIP_CLASSES: Record<ShipClassId, ShipClassDef> = {
  drifter: {
    id: "drifter",
    name: "Drifter",
    tier: 1,
    hull: 100,
    hitRadius: 28,
    mass: 10,
    base: {
      shieldCapacity: 60,
      shieldRegen: 5,
      energyCapacity: 100,
      energyRegen: 12,
      weaponDamage: 10,
      weaponSpeed: 800,
      shipSpeed: 380,
      shipRotation: 4.5,
    },
    perLevel: {
      shieldCapacity: 20,
      shieldRegen: 2.5,
      energyCapacity: 25,
      energyRegen: 4,
      weaponDamage: 3,
      weaponSpeed: 80,
      shipSpeed: 32,
      shipRotation: 0.8,
    },
    upgradesTo: [],
  },
};

export const DEFAULT_SHIP_CLASS: ShipClassId = "drifter";
