// How Bindex thinks, shown as it goes: the steps it takes (what it understood, where it looks, what it found, what it
// checked), each with a tick when done - like a person who says what they are doing. When it has finished, the steps
// fold up under one line ("Thought it through in 4 steps") and the answer comes first.
import { SN } from "./say.js";

export function thinker(up) {
  const steps = [];
  const show = () => up({ steps: steps.map(s => ({ ...s })) });
  return {
    // a new step, in progress; returns its number
    add(t) { steps.push({ t, state: "doing" }); show(); return steps.length - 1; },
    done(i, t) { if (steps[i]) { if (t) steps[i].t = t; steps[i].state = "done"; show(); } },
    fail(i, t) { if (steps[i]) { if (t) steps[i].t = t; steps[i].state = "fail"; show(); } },
    // a step that is already done when it is said
    note(t) { steps.push({ t, state: "done" }); show(); },
    close() {
      for (const s of steps) if (s.state === "doing") s.state = "done";
      if (steps.length) up({ steps: steps.map(s => ({ ...s })), stepsTitle: SN(steps.length, "Thought it through in {0} step", "Thought it through in {0} steps", steps.length) });
    },
    get count() { return steps.length; },
  };
}
