// Predict-then-try questions shown on the page. Each one asks you to guess
// first, then sets the sim up so you can see the answer, then explains.

export interface Lab {
  /** Normal pull and gravity on (each question starts from these). */
  defaults(): void;
  /** Back to the cold crystal, following its middle atom. */
  crystal(): void;
  /** A puddle of liquid at 52 K (made earlier from the crystal), following an atom in its middle. */
  liquid(): void;
  /** A hot gas filling the box. */
  gas(): void;
  /** Heat flowing in steadily (negative = out), in "slow" units: 1 = the default rate. */
  heat(rate: number): void;
  /** Keep the temperature at this many kelvin. */
  hold(kelvin: number): void;
  /** Cool hard and fast to near absolute zero. */
  quench(): void;
  gravity(on: boolean): void;
  pull(x: number): void;
}

export interface Question {
  title: string;
  ask: string;
  choices: string[];
  /** Sets up the sim once you've guessed. */
  setup: (lab: Lab) => void;
  /** What to do and watch after guessing. */
  watch: string;
  /** Extra buttons for this question (run after setup). */
  actions?: { text: string; run: (lab: Lab) => void }[];
  answer: string;
}

export const QUESTIONS: Question[] = [
  {
    title: "1. Heat it steadily",
    ask: "The heater will put the same amount of heat in every second. Will the temperature climb steadily, all the way from crystal to gas?",
    choices: ["Yes, steadily", "No, it stalls somewhere"],
    setup: (lab) => { lab.crystal(); lab.heat(1); },
    watch: "Watch the top graph on the right, and the bar under the box. Wait until the bar is mostly orange, then open the answer.",
    answer:
      "It stalls, twice. The top graph goes flat while the crystal melts, and climbs only slowly while the liquid boils away. " +
      "During those stretches the heat isn't making atoms faster. It's lifting them out of the pull between them: out of their crystal spots when melting, and all the way free when boiling. " +
      "Boiling takes more than twice as much heat as melting (in real argon, five times), because each atom has to break away from all of its neighbours, not just loosen its grip. " +
      "(In this closed box the boiling stretch slopes upward instead of staying flat: the gas has nowhere to go, so the box fills up and it gets harder for more atoms to leave. An open pot stays at 100 °C.)",
  },
  {
    title: "2. Your atom, the moment it melts",
    ask: "Your atom (yellow) sits in the crystal touching 6 others (white rings). As the crystal warms and melts, what does your atom do at the moment it melts?",
    choices: ["Shakes harder, but stays put", "Leaves its spot and swaps neighbours", "Flies off on its own"],
    setup: (lab) => { lab.crystal(); lab.heat(1); },
    watch: "Keep your eye on the yellow atom, its trail, and the cross that marks where it started. The yellow line in the middle graph is how far it gets in 10 ps.",
    answer:
      "First it shakes harder and harder in place: its trail is a small blob around the cross, and the yellow line in the middle graph creeps up but stays far below one spacing. " +
      "Then, once the shaking is big enough (around a tenth of a spacing either way), the spots stop holding. Your atom slips into a gap, its trail starts to wander, and the white rings change as it swaps neighbours. " +
      "It still touches 4 or 5 atoms the whole time. That's a liquid: atoms still holding on to each other, but no longer to their places. Flying off alone is boiling, and that comes later. " +
      "(The edges melt first, because atoms there have fewer neighbours holding them in place. An atom in the middle melts last.)",
  },
  {
    title: "3. Liquid or gas?",
    ask: "A liquid flows and so does a gas. So what really makes them different?",
    choices: ["Gas atoms are faster", "Gas atoms don't touch each other"],
    setup: (lab) => { lab.liquid(); lab.hold(57); },
    watch: "Here is a puddle of liquid with gas above it, held at 57 K. Watch your yellow atom and its white rings, then click an orange atom and follow that instead.",
    answer:
      "Mostly whether they touch. The puddle and the atoms above it are at the same temperature, so on average they move equally fast. " +
      "The difference is neighbours: a liquid atom touches 4 or 5 others all the time; a gas atom touches none, apart from a quick bump now and then. " +
      "An atom leaves the liquid when, by luck, it gets enough energy to climb out of the pull of all its neighbours at once. " +
      "The panel shows the jiggle energy (kT) divided by the depth of the pull. The bigger that number, the more atoms escape.",
  },
  {
    title: "4. A stronger pull",
    ask: "The liquid is held at a steady 57 K. What happens if the pull between atoms gets 1.5 times stronger, at the same temperature?",
    choices: ["It boils away", "Nothing much", "It freezes"],
    setup: (lab) => { lab.liquid(); lab.hold(57); },
    watch: "Here is the liquid, held at 57 K. Press the button below, and watch the colours and the bottom graph.",
    actions: [{ text: "Make the pull 1.5x stronger", run: (lab) => lab.pull(1.5) }],
    answer:
      "It freezes, though the temperature never changed. What decides the state isn't temperature alone: it's how hard atoms jiggle compared with how hard they pull. " +
      "With a deeper pull, the same jiggling can't shake atoms out of their spots any more, so they settle into a crystal. " +
      "That's why things melt at such different temperatures: tungsten's atoms pull hard (it melts at 3,700 K), argon's barely pull (84 K). " +
      "Set the pull back to 1 and it melts again.",
  },
  {
    title: "5. Cool fast or slow",
    ask: "Take a liquid and cool it until it's solid. Which ends up as one neat crystal: cooling it fast, or cooling it slowly?",
    choices: ["Fast", "Slowly", "Same either way"],
    setup: (lab) => lab.liquid(),
    watch: "Try both with the buttons below; each starts from the same liquid. Slow cooling takes a while, so turn up Speed. Then look for seams, holes and atoms out of pattern.",
    actions: [
      { text: "Cool fast", run: (lab) => { lab.liquid(); lab.quench(); } },
      { text: "Cool slowly", run: (lab) => { lab.liquid(); lab.heat(-0.5); } },
    ],
    answer:
      "Slowly. Cooled fast, atoms freeze wherever they happen to be: little patches of crystal start in several places at once, each with its rows pointing a different way, and where the patches meet there are seams and holes. " +
      "Cooled slowly, the crystal starts in one place and grows, and atoms have time to shuffle into the snuggest spots, so the rows line up across the whole piece. " +
      "Some materials, cooled fast enough, never find a pattern at all and freeze as a jumble: that's glass. " +
      "This is why metalworkers cool steel slowly to soften it, and why rock that cooled slowly underground has big crystals while lava that cooled fast is glassy.",
  },
  {
    title: "6. No gravity",
    ask: "Hold the box at a liquid temperature and switch gravity off. What shape will the liquid take?",
    choices: ["A flat puddle", "Spread over the whole box", "A rounded drop"],
    setup: (lab) => { lab.liquid(); lab.hold(52); lab.gravity(false); },
    watch: "Gravity is off now, and the liquid is held at 52 K. Give it a few hundred picoseconds and watch its shape. Tick Gravity again to compare.",
    answer:
      "A rounded drop. Atoms at the edge of a liquid have fewer neighbours pulling on them than atoms inside, so the edge costs energy, and the liquid keeps its edge as short as it can. " +
      "For a given amount, a round shape has the shortest edge. That's surface tension, and it's why raindrops are round. " +
      "With gravity on, the liquid slumps onto the floor and spreads out; a solid keeps its own shape either way.",
  },
];

/** Puts the question cards into `parent`, one at a time. */
export function questionCards(parent: HTMLElement, lab: Lab): void {
  let index = 0;
  const card = document.createElement("div");
  card.className = "question";
  parent.appendChild(card);

  const show = () => {
    const q = QUESTIONS[index];
    card.innerHTML = "";
    const h = document.createElement("h3");
    h.textContent = q.title;
    const ask = document.createElement("p");
    ask.textContent = q.ask;
    const choices = document.createElement("div");
    choices.className = "choices";
    const after = document.createElement("div");
    after.hidden = true;
    q.choices.forEach((text) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.addEventListener("click", () => {
        for (const other of choices.querySelectorAll("button")) other.classList.remove("picked");
        b.classList.add("picked");
        if (after.hidden) {
          after.hidden = false;
          lab.defaults();
          q.setup(lab);
        }
      });
      choices.appendChild(b);
    });

    const watch = document.createElement("p");
    watch.className = "watch";
    watch.textContent = q.watch;
    after.appendChild(watch);
    if (q.actions) {
      const row = document.createElement("div");
      row.className = "choices";
      for (const a of q.actions) {
        const b = document.createElement("button");
        b.textContent = a.text;
        b.addEventListener("click", () => a.run(lab));
        row.appendChild(b);
      }
      after.appendChild(row);
    }
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Show the answer";
    const answer = document.createElement("p");
    answer.textContent = q.answer;
    details.append(summary, answer);
    after.appendChild(details);

    const nav = document.createElement("div");
    nav.className = "choices nav";
    const prev = document.createElement("button");
    prev.textContent = "Previous";
    prev.disabled = index === 0;
    prev.addEventListener("click", () => { index--; show(); });
    const count = document.createElement("span");
    count.textContent = `${index + 1} of ${QUESTIONS.length}`;
    const next = document.createElement("button");
    next.textContent = "Next question";
    next.disabled = index === QUESTIONS.length - 1;
    next.addEventListener("click", () => { index++; show(); });
    nav.append(prev, count, next);

    card.append(h, ask, choices, after, nav);
  };
  show();
}
