// The smell of violets (Feynman Vol. I, ch. 1, section 1-4, figures 1-9 and 1-10).
//
// The molecule Feynman draws in figure 1-10 is alpha-irone, C14H22O: a ring
// of six carbons with four methyl (CH3) groups on it, and a tail with a
// double bond and a C=O at the end. Here it is in "united atoms" (each carbon
// with its hydrogens counts as one ball, see molecules.ts): 15 balls.
//
// The atoms' places come from a computed shape of the real molecule (built
// with the RDKit chemistry library's force field, then rounded; scratch code,
// not part of the repo). We hold the whole molecule rigid, like water: a real
// one flexes and its tail swings, which barely changes how it drifts.

import { KIND, registerRecipe, type Recipe } from "./molecules";

export const IRONE: Recipe = {
  name: "alpha-irone",
  atoms: [
    { kind: KIND.ch3, at: [-0.3518, -0.1385, 0.1500] }, // 0 CH3: methyl on the ring
    { kind: KIND.ch, at: [-0.2347, -0.0401, 0.1385] }, // 1 CH: ring CH
    { kind: KIND.ch2, at: [-0.2900, 0.1006, 0.1095] }, // 2 CH2: ring CH2
    { kind: KIND.chDouble, at: [-0.1834, 0.2017, 0.0808] }, // 3 =CH: ring =CH
    { kind: KIND.cDouble, at: [-0.0548, 0.1711, 0.0552] }, // 4 =C: ring =C
    { kind: KIND.ch3, at: [0.0469, 0.2811, 0.0380] }, // 5 CH3: methyl
    { kind: KIND.ch, at: [-0.0059, 0.0263, 0.0495] }, // 6 CH: ring CH (holds the tail)
    { kind: KIND.chDouble, at: [0.1017, 0.0083, -0.0560] }, // 7 =CH: tail =CH
    { kind: KIND.chDouble, at: [0.2273, -0.0312, -0.0296] }, // 8 =CH: tail =CH
    { kind: KIND.cKetone, at: [0.3275, -0.0450, -0.1391] }, // 9 C=O: tail C of C=O
    { kind: KIND.ch3, at: [0.4654, -0.0910, -0.1000] }, // 10 CH3: tail end methyl
    { kind: KIND.oKetone, at: [0.2997, -0.0180, -0.2557] }, // 11 O: tail O
    { kind: KIND.cBare, at: [-0.1228, -0.0798, 0.0360] }, // 12 C: ring C with two methyls
    { kind: KIND.ch3, at: [-0.0675, -0.2203, 0.0700] }, // 13 CH3: methyl
    { kind: KIND.ch3, at: [-0.1788, -0.0858, -0.1083] }, // 14 CH3: methyl
  ],
  // Hold it rigid by tying every pair of balls together with a rod: 105
  // rods. A rigid body can still move 3 ways and turn 3 ways, so 15 x 3 - 6
  // = 39 well-chosen rods would be enough. But with only 39, fixing one rod
  // after a step knocks the others out, and the fixing (rattle.ts) takes
  // hundreds of rounds. With all 105, which all agree on the same shape,
  // each round pulls the whole shape back at once: 3 or 4 rounds.
  bonds: allPairs(15),
  rigid: true,
};

/** The chemical bonds (pairs of balls), for drawing the molecule as balls and sticks like figure 1-10. */
export const IRONE_BONDS: readonly [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [4, 6], [6, 7], [7, 8], [8, 9], [9, 10], [9, 11], [6, 12], [12, 13], [12, 14], [12, 1]];

function allPairs(n: number): [number, number][] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  return pairs;
}

registerRecipe(IRONE);
