// Turning atom units (see physics.ts) into real units, for argon.
//
// Argon is the classic atom for this: a noble gas, so its atoms don't form
// bonds, and the Lennard-Jones force describes them well. The standard fit:
//   sigma = 0.3405 nm (one atom across), epsilon / k = 119.8 K (well depth),
//   mass = 39.95 u.

export const SIGMA_NM = 0.3405;
export const EPSILON_K = 119.8;
/** epsilon in kJ per mole: 119.8 K x Boltzmann's constant x Avogadro's number. */
export const EPSILON_KJ_MOL = (119.8 * 1.380649e-23 * 6.02214076e23) / 1000;
/** tau = sigma * sqrt(m / epsilon), in picoseconds (about 2.16 ps). */
export const TAU_PS = SIGMA_NM * 1e-9 * Math.sqrt((39.95e-3 / 6.02214076e23) / (119.8 * 1.380649e-23)) * 1e12;

export const kelvin = (t: number) => t * EPSILON_K;
export const fromKelvin = (k: number) => k / EPSILON_K;
export const ps = (t: number) => t * TAU_PS;
export const kJmol = (e: number) => e * EPSILON_KJ_MOL;
