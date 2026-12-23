/** What to offer in the Ask AI panel, from what is on screen. Pure. */

export interface AskSituation {
  hasDoc: boolean;
  hasRoom: boolean;
  chairs: number;
  selected: number;
  /** Clashes and overloads the plan check found. */
  warnings: number;
}

export interface Suggestion {
  /** Short name on the row. */
  title: string;
  /** What goes in the message box. */
  ask: string;
}

export const FIX_PLAN_ASK =
  'Run the plan check. Fix what has a safe fix, then tell me what is left and what you would do about it.';

export function suggestions(now: AskSituation): Suggestion[] {
  if (!now.hasDoc) {
    return [
      { title: 'Set up a general session', ask: 'Make a 100 x 60 ft ballroom with a 24 x 16 ft stage, theater seating for 300 and two screens.' },
      { title: 'Build from a venue PDF', ask: 'Build a plan from this PDF at true size: ' },
      { title: 'Continue my last show', ask: 'Open my most recent plan and tell me what still needs work.' },
    ];
  }
  if (!now.hasRoom) {
    return [
      { title: 'Draw the room', ask: 'Draw a 100 x 60 ft room with two double doors on the back wall, and dimension it.' },
      { title: 'Build from a venue PDF', ask: 'Build the room from this PDF at true size: ' },
    ];
  }
  if (now.selected === 1) {
    return [
      { title: 'Check this', ask: 'Check this for clashes, weight and clearance, and fix what you can.' },
      { title: 'Repeat it in a row', ask: 'Repeat this in a straight row: ' },
      { title: 'Swap for something else', ask: 'Swap this for ' },
    ];
  }
  if (now.selected > 1) {
    return [
      { title: 'Line these up', ask: 'Line these up and space them evenly.' },
      { title: 'Check these', ask: 'Check these for clashes, weight and clearance, and fix what you can.' },
      { title: 'Swap for something else', ask: 'Swap these for ' },
    ];
  }
  const out: Suggestion[] = [];
  if (now.warnings > 0) {
    out.push({ title: 'Fix what Plan check found', ask: FIX_PLAN_ASK });
  }
  out.push(
    now.chairs === 0
      ? { title: 'Add seating', ask: 'Set theater seating for 200 facing the stage, with a center aisle.' }
      : { title: 'Check every seat’s view', ask: 'Rate every seat by its view of the screens and move the worst ones.' },
    { title: 'Compare with a pull sheet', ask: 'Compare this plan with this pull sheet and list what is missing: ' },
    { title: 'Make the crew packet', ask: 'Make the crew packet PDF for this show and save it to my Desktop.' },
  );
  if (!out.some((s) => s.ask === FIX_PLAN_ASK)) out.push({ title: 'Check the plan', ask: FIX_PLAN_ASK });
  return out.slice(0, 4);
}
