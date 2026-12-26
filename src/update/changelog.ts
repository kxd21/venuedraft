/**
 * What changed in each VenueDraft release, newest first.
 *
 * Read by Help → What's New, by the one-time banner after an update, and by
 * tools/app-release.ts, which copies the entry for the version being published
 * into the signed update manifest so the update prompt can say what is coming.
 *
 * Add the next release's entry at the top as work lands. An entry whose version
 * is newer than the running app is not shown in the app, so it is safe to
 * write ahead; rename it if the release ends up with a different number.
 */

export type ChangeKind = 'new' | 'improved' | 'fixed';

export interface ChangeEntry {
  kind: ChangeKind;
  text: string;
}

export interface ReleaseEntry {
  version: string;
  /** yyyy-mm-dd */
  date: string;
  /** One line, shown as the release's heading and in the after-update banner. */
  title: string;
  changes: ChangeEntry[];
}

export const CHANGELOG: ReleaseEntry[] = [
  {
    version: '1.4.18',
    date: '2026-12-26',
    title: 'A big round of fixes from hands-on testing',
    changes: [
      { kind: 'fixed', text: 'Tool bars scroll when they do not fit, with a trackpad or a mouse wheel. A faded end means there is more.' },
      { kind: 'fixed', text: 'A large interface size no longer pushes tools off the window when two plans are side by side.' },
      { kind: 'fixed', text: 'Undo on the Gear list page, Delete in the patch list and Delete while presenting no longer change the plan behind them.' },
      { kind: 'fixed', text: 'Fix this show repairs the plan you have open, in one step you can undo. Unsaved work stays.' },
      { kind: 'fixed', text: 'Heights and floors are saved with the plan, so Discard drops them too.' },
      { kind: 'fixed', text: 'Moving a wall in a Room Viewer plan takes its doors and dimensions along and leaves nothing behind.' },
      { kind: 'fixed', text: 'Tables keep their chairs, and trusses their lights, when you move, turn, copy or flip them. Delete a truss and one click takes its lights too.' },
      { kind: 'fixed', text: 'Snap to grid lands on the grid, and turning snap off turns it off.' },
      { kind: 'fixed', text: 'Front and Side look from the audience, and match 3D.' },
      { kind: 'improved', text: 'You see the item under the pointer, at size and turned, before you place it.' },
      { kind: 'improved', text: 'Plans too big for one sheet print across several, with the joining edges marked.' },
      { kind: 'improved', text: 'Edit an LED wall after you build it.' },
      { kind: 'improved', text: 'Drag plan tabs into the order you want.' },
      { kind: 'fixed', text: 'An LED wall stays an LED wall in a saved layout, a copy or another plan, and opens for editing with its wings.' },
      { kind: 'fixed', text: 'New stairs land on a clear spot, and the elevator looks like one in 3D.' },
      { kind: 'fixed', text: 'The patch list is saved with the plan, so Undo and Discard cover it.' },
      { kind: 'fixed', text: 'Print leaves out sheets that would hold only the white border.' },
      { kind: 'fixed', text: 'Ctrl+K and Ctrl+J, or Command on a Mac, work while you type in a field.' },
      { kind: 'fixed', text: 'The note about what your AI is doing no longer covers the Array controls.' },
    ],
  },
  {
    version: '1.4.17',
    date: '2026-12-25',
    title: 'Plan tabs, and two plans side by side',
    changes: [
      { kind: 'new', text: 'Open a second plan and both show as tabs across the top. Control-Tab moves between them.' },
      { kind: 'new', text: 'Side by side, in the tab row, puts two plans next to each other. The + by the plan name opens another.' },
      { kind: 'improved', text: 'Two plans split the screen on a laptop too. Close the second and the first goes back to its size.' },
      { kind: 'fixed', text: 'Escape cancels the question about unsaved changes.' },
      { kind: 'fixed', text: 'The Ask button no longer runs off the edge of a narrow window.' },
    ],
  },
  {
    version: '1.4.16',
    date: '2026-12-24',
    title: 'Present in the Room App',
    changes: [
      { kind: 'new', text: 'On a Mac with Room App 0.3 or newer, Present opens your show there. Press F to present in VenueDraft.' },
      { kind: 'new', text: 'Open in Room App: a button in Export, Room App, and in the Export menu.' },
      { kind: 'new', text: 'Mark pixel sizes as not final, and the Room App says so.' },
      { kind: 'improved', text: 'The Room App export warns you when an LED wall and its pixels are not the same shape.' },
    ],
  },
  {
    version: '1.4.15',
    date: '2026-12-24',
    title: 'Screens for the Room App, and cleaner drape',
    changes: [
      { kind: 'new', text: 'Export to Room App: every LED wall, screen and monitor with its pixels, plus the 3D room, in one folder.' },
      { kind: 'new', text: 'Export again after renaming the show or a screen, and the Room App updates the same ones.' },
      { kind: 'new', text: 'Your AI app can save your plan when it finishes, or discard changes back to your last save.' },
      { kind: 'improved', text: 'Drape and tech drape hang as one cloth in 3D, Front and Side, with no poles showing in the middle or at corners.' },
      { kind: 'improved', text: 'Low drape around a camera riser shows its cloth on the outside of every side.' },
      { kind: 'fixed', text: 'A height set on a display or screen is now the bottom of its picture, and its stand stays on the floor. Displays with a set height show lower than before in plans you already have.' },
      { kind: 'fixed', text: 'LED wings use the height in their name when sizes are checked.' },
      { kind: 'fixed', text: 'Lights on truss beside an LED wall no longer count as weight on the wall.' },
      { kind: 'fixed', text: 'On a Mac, your AI app can open or start a plan after you close the last window.' },
      { kind: 'fixed', text: 'Save picture and Save video in 3D no longer stop with "payload is too large".' },
      { kind: 'fixed', text: 'Heights set by hand stay with their items if you close a plan without saving your last moves.' },
    ],
  },
  {
    version: '1.4.14',
    date: '2026-12-24',
    title: 'Nothing covers anything else',
    changes: [
      { kind: 'new', text: 'Rename, close or show a plan in its folder from the plan name menu.' },
      { kind: 'new', text: 'After a crash, Home shows your unsaved work with a button to bring it back.' },
      { kind: 'new', text: 'Power distros, com bases, switchers, racks, a forklift and more are drawn as real gear in every view.' },
      { kind: 'new', text: 'Stanchions, laptops, road cases and other small gear have their own look in 3D, Front and Side.' },
      { kind: 'new', text: 'Check looks at truss between chain hoists, one bay at a time. Have a rigger confirm hoist points.' },
      { kind: 'improved', text: 'Type how many people are coming and New plan picks a room and layout that fit.' },
      { kind: 'improved', text: '3D opens on the part of the plan you were working on, and Top brings you back to it.' },
      { kind: 'improved', text: 'Labels in 3D keep off each other. Where they are too close, one moves up on a line, or shows as a dot until you move closer.' },
      { kind: 'improved', text: 'Placing gear shows one message, clear of the other bars.' },
      { kind: 'improved', text: 'Turn, Arrange, Duplicate and Delete show once in 3D. Shift-click Turn for 15°.' },
      { kind: 'improved', text: 'Side-by-side panels stack in a small window, so the plan keeps its room.' },
      { kind: 'improved', text: 'Presenting in 3D is for looking: Edit steps aside, and nothing moves by accident.' },
      { kind: 'improved', text: 'Dialogs, menus and the plan all work from the keyboard, with clearer names for screen readers.' },
      { kind: 'improved', text: 'Recent shows on Home have a picture of the real plan.' },
      { kind: 'improved', text: 'Measurements are easier to read on black.' },
      { kind: 'improved', text: 'Settings show snap and nudge in inches or centimeters, and Restore defaults can be undone.' },
      { kind: 'improved', text: 'Build from a PDF says what to do next, and you can pick the room with the arrow keys.' },
      { kind: 'fixed', text: 'Copies keep the height, layer and aim of the item you copied.' },
      { kind: 'fixed', text: 'Your AI app can no longer open another plan over unsaved work.' },
      { kind: 'fixed', text: 'Bars no longer cover each other in Present, in a seat, while walking, or in small windows.' },
      { kind: 'fixed', text: 'Menus open beside their button and stay whole inside the window.' },
      { kind: 'fixed', text: 'Save as always makes a file that opens again, and shows the new name right away.' },
      { kind: 'fixed', text: 'Check tells you when the seats do not match the people you expect.' },
      { kind: 'fixed', text: 'Four starter doors no longer show "Symbol file missing".' },
      { kind: 'fixed', text: 'Sitting in a seat ends a walk, and Present puts down the item you were placing.' },
      { kind: 'fixed', text: 'Chairs built from a picture PDF face their table.' },
      { kind: 'fixed', text: 'Note lines outside a room no longer stand up as walls in 3D.' },
      { kind: 'fixed', text: 'Messages show above an open dialog, not blurred behind it.' },
    ],
  },
  {
    version: '1.4.13',
    date: '2026-12-24',
    title: 'A new look, your AI up front, and a faster first plan',
    changes: [
      { kind: 'new', text: 'A new layout in black and white: seven steps along the top, each with its own options, and the plan fills the window.' },
      { kind: 'new', text: 'Ask sends a request to your own AI app with the plan attached. See what it did, and undo it all at once.' },
      { kind: 'new', text: 'Build an LED wall by its picture, such as 1920 × 1080.' },
      { kind: 'new', text: 'Type how many seats you want. Rows stay between the stage and front of house.' },
      { kind: 'new', text: 'Search gear in crew words, such as uplight or mover.' },
      { kind: 'improved', text: '3D opens from the audience side, with its controls in one bar above and one below.' },
      { kind: 'improved', text: 'Lights placed on a flown truss hang from it, and consoles placed on a table sit on it.' },
      { kind: 'improved', text: 'Set the height of several items at once.' },
      { kind: 'improved', text: 'Text opens for typing right where you click.' },
      { kind: 'fixed', text: 'Fill the room seats chairs facing the stage.' },
      { kind: 'fixed', text: 'Drape no longer shows a hole behind a screen that stands in front of it.' },
      { kind: 'fixed', text: 'Turning gear while you place it no longer turns the item you placed before.' },
      { kind: 'fixed', text: 'Names with foot and inch marks stay the same after a save.' },
    ],
  },
  {
    version: '1.4.12',
    date: '2026-12-23',
    title: 'A new VenueDraft logo',
    changes: [
      { kind: 'new', text: 'New app icon and logo: a snow crystal in soft cream and gray-green on black.' },
    ],
  },
  {
    version: '1.4.11',
    date: '2026-12-23',
    title: 'Cable mode, room templates, one-PDF crew packet, and gear that faces the right way',
    changes: [
      { kind: 'new', text: 'Cable mode: a patch list linked to the gear on your plan, with tidy cable runs. Import or export it as CSV.' },
      { kind: 'new', text: 'The pull sheet counts cables by type and length.' },
      { kind: 'new', text: 'Templates: start from a General Session, Theater, Classroom or Banquet room, cables included, or save your own.' },
      { kind: 'new', text: 'Crew packet: show info, plan, elevations, signal flow, patch list and pull sheet in one PDF.' },
      { kind: 'new', text: 'Plan check lists everything that needs a look, with Show and Fix on each row.' },
      { kind: 'improved', text: 'A calmer plan window: Snap stays put, the Seating planner docks at the side, and 3D hides the flat drawing tools.' },
      { kind: 'improved', text: 'Inventory has a Needs a look filter, and row buttons show when you point at them.' },
      { kind: 'improved', text: 'Larger small text, and labels and long gear names are no longer cut off.' },
      { kind: 'improved', text: 'Export opens at the largest standard scale that fits the page.' },
      { kind: 'fixed', text: 'Cameras, consoles, projectors and other turned gear face the way you turned them in 3D.' },
      { kind: 'fixed', text: "Consoles, director's chairs, executive chairs and barstools, and the acrylic podium are no longer drawn backwards." },
      { kind: 'fixed', text: 'Uplights and PARs sit on the floor in 3D, not on tall stands.' },
      { kind: 'improved', text: 'Fix this show turns those drawings round in plans that already use them.' },
      { kind: 'fixed', text: 'Drape beside a wall, stage or screen is no longer flagged as standing alone, and gear on a stage no longer counts as a clash.' },
      { kind: 'fixed', text: 'Drape named with its height is that tall in sightline and space checks.' },
      { kind: 'fixed', text: 'Chairs in templates face the stage, and classroom chairs face their tables.' },
      { kind: 'fixed', text: 'A copy of gear that is already turned no longer comes out turned twice.' },
      { kind: 'fixed', text: 'New plans with accents or symbols in the name open again.' },
    ],
  },
  {
    version: '1.4.10',
    date: '2026-12-22',
    title: 'Curved LED walls with wings, truer 3D stages, and VenueDraft opens with the AI connector running',
    changes: [
      { kind: 'fixed', text: 'VenueDraft opens a window when you click its icon while an AI assistant is connected.' },
      { kind: 'new', text: 'LED walls curve as one piece, with wings set in front and a walk-on gap behind. A new Build LED wall dialog sets them up.' },
      { kind: 'improved', text: 'LED walls look lit in 3D and stand on truss towers.' },
      { kind: 'improved', text: 'LED walls named with their size are that tall.' },
      { kind: 'fixed', text: 'Chairs in 3D face the way the plan turns them, toward the stage.' },
      { kind: 'fixed', text: 'Turns made in 2D or 3D stay put in 3D, and steps climb the way they are turned.' },
      { kind: 'new', text: 'Perimeter lighting pipes with valance, and a pull sheet check.' },
      { kind: 'new', text: 'Line array hangs show their box count.' },
      { kind: 'fixed', text: 'Truss motors hang on chains to the ceiling instead of floating.' },
      { kind: 'fixed', text: 'Triangle decks draw as triangles.' },
      { kind: 'fixed', text: 'Foldback wedges point at the stage.' },
      { kind: 'fixed', text: 'Stage carpet lies flat in 3D instead of a 30-inch box.' },
      { kind: 'improved', text: 'Speakers on a sub pole stand on a bare pole.' },
      { kind: 'improved', text: 'AI assistants can match a photo\'s camera, measure from photos, draw gear the library lacks, and place stage sets around the room.' },
    ],
  },
  {
    version: '1.4.9',
    date: '2026-12-16',
    title: 'Real LED walls and show gear in 3D, white truss, turns go clockwise',
    changes: [
      { kind: 'new', text: 'Truss wrapped in white or colored cloth draws that way in 3D, with its skirt.' },
      { kind: 'improved', text: 'Barstools draw as stools, and executive ones get a high back on wood legs.' },
      { kind: 'improved', text: 'Gear named by its model files on its own layer, not Seating.' },
      { kind: 'fixed', text: 'Drape stays hidden in 3D when its layer is hidden.' },
      { kind: 'new', text: 'LED walls stand up at their real size in 3D and Front/Side, and can curve.' },
      { kind: 'new', text: 'Named show gear draws as the real fixture in 3D and Front/Side: Aura PXL, ERA 800, Maverick MK3, SolaFrame, SB15m, QL5, Road Hog 4, URSA and PTZ cameras.' },
      { kind: 'new', text: '28 pieces of show gear the library was missing.' },
      { kind: 'improved', text: 'White stages, risers, surrounds and drape draw white in 3D. Front fills and foldback sit on the deck.' },
      { kind: 'improved', text: 'Drape can stand up to 30 ft.' },
      { kind: 'improved', text: 'AI assistants rebuild shows from CAD PDFs faster.' },
      { kind: 'fixed', text: 'Turn buttons, ] and [, and the Properties angle turned counterclockwise when they said clockwise.' },
      { kind: 'fixed', text: 'Hidden layers no longer show in 3D.' },
      { kind: 'fixed', text: 'Gear under a truss and LED pieces that touch no longer show as false clashes.' },
    ],
  },
  {
    version: '1.4.7',
    date: '2026-12-15',
    title: 'Faster on Intel Macs, no 3D flicker, edit from a seat',
    changes: [
      { kind: 'fixed', text: 'Moving objects in 3D no longer makes the view flicker on Intel Macs.' },
      { kind: 'improved', text: 'Graphics Fast draws chairs and tables repeated across a room with about a fifth of the triangles. A 2,234-chair ballroom went from 3.5 million to 0.8 million.' },
      { kind: 'new', text: 'Seat view: turn on Move to drag items while sitting in a chair, and add text labels from the seat. Plan labels show as tags in 3D.' },
      { kind: 'improved', text: 'VenueDraft starts faster: the 3D engine loads only when you open 3D.' },
    ],
  },
  {
    version: '1.4.6',
    date: '2026-12-15',
    title: 'Floors, smoother on Intel Macs, 3D the right way round',
    changes: [
      { kind: 'new', text: 'Floors: add a balcony, mezzanine or second storey, link floors with stairs and elevators, and walk through them in 3D.' },
      { kind: 'new', text: 'Front and side views show each floor and the height between them.' },
      { kind: 'new', text: 'New plan: trace over a floor plan image or PDF, and set its scale by clicking a wall you know.' },
      { kind: 'new', text: 'Settings → Graphics: Auto, High or Fast. Auto picks Fast on built-in Intel graphics, so 3D stays smooth.' },
      { kind: 'improved', text: 'Moving the mouse over a big plan is about 4x lighter: the drawing is no longer redrawn on every move.' },
      { kind: 'improved', text: '3D drops to a lighter picture while it moves when the graphics chip falls behind, then sharpens when it stops.' },
      { kind: 'improved', text: 'Click an item in Layers to glide to it in the plan, Front, Side and 3D.' },
      { kind: 'fixed', text: 'The 3D view was a mirror image of the plan. Saved 3D views turn the right way round on open.' },
      { kind: 'fixed', text: 'In 3D Edit from the top, pressing an item to move it could lift it instead.' },
      { kind: 'fixed', text: 'Selected items were hard to see in Front, Side and 3D in light mode.' },
      { kind: 'fixed', text: 'Save as layout did nothing. It now asks for a name in the panel.' },
    ],
  },
  {
    version: '1.4.5',
    date: '2026-12-10',
    title: 'Real lighting trees, Loupedeck key icons, seat view always reachable',
    changes: [
      { kind: 'new', text: 'Lighting trees look like real ones: crank-up stand by default, or a truss or Schedule 40 pipe tree when the name says so. Lights hang under the crossbar.' },
      { kind: 'new', text: "Set a tree's height in its name, such as Light Tree 16'." },
      { kind: 'new', text: 'Loupedeck: an icon on every key and knob, and a Loupedeck Live preview in Settings. Knob 6 zooms and fits.' },
      { kind: 'improved', text: 'Hung lekos look like Source Fours, and lights dragged onto a tree spread along the bar.' },
      { kind: 'improved', text: 'Shorter Loupedeck setup steps.' },
      { kind: 'fixed', text: 'In seat view, the Array bar no longer covers Face stage and Done on small windows.' },
    ],
  },
  {
    version: '1.4.4',
    date: '2026-12-10',
    title: 'Seat view, aim lights and run cable in 3D, easier Settings, gear in crew order',
    changes: [
      { kind: 'new', text: 'Aim lights in 3D: drag the aim ring onto the stage and a beam shows where it points. Aims are saved with the plan.' },
      { kind: 'new', text: 'Cable runs in 3D: Power run and Signal run lie on the floor, climb truss and plug into gear, with the length and the stock cable to pull.' },
      { kind: 'new', text: 'Line up and space out the selection in 3D.' },
      { kind: 'new', text: 'Seat view: sit in any chair in 3D, look around, and see distances to the stage and screens. Rate seats and find the worst one.' },
      { kind: 'new', text: 'Each gear item has a details page with Top, Front, Side and 3D views.' },
      { kind: 'improved', text: 'Easier to start: a first-run Home that shows where to begin, one Help button, and plain words and numbers throughout.' },
      { kind: 'improved', text: 'Settings has smaller sections and a search that jumps to the setting.' },
      { kind: 'improved', text: 'Gear categories run in the order a crew builds a room, from Venue and Staging to Catering and Décor. Inventory can sort by department.' },
      { kind: 'improved', text: 'One set of text and button sizes across the window.' },
      { kind: 'improved', text: 'Clearer wording: empty lists say what to do next, and notes are shorter.' },
      { kind: 'fixed', text: 'The title bar logo was cropped.' },
      { kind: 'new', text: 'Moving gear in 3D warns when it blocks seats from seeing the stage or screens.' },
      { kind: 'improved', text: 'The small logo is bigger and clearer.' },
      { kind: 'fixed', text: 'The 3D view no longer goes blank on slow graphics, and it recovers after a graphics reset.' },
      { kind: 'fixed', text: 'VenueDraft 1.4.3 showed a JavaScript error and would not open.' },
    ],
  },
  {
    version: '1.4.3',
    date: '2026-12-10',
    title: 'Edit in 3D, show health, and AI assistants that can do more',
    changes: [
      { kind: 'new', text: 'Edit in 3D: move, turn and lift items, drag lights onto truss to hang them, Option-drag to copy, and type exact distances.' },
      { kind: 'new', text: 'Show health: a score in the status bar with a "Needs a look" list (loose drape, chairs facing away, items drawn twice). Click a row to jump to it.' },
      { kind: 'new', text: 'Plan warnings: overloaded supports and gear that runs into other gear are outlined in red on the plan, in Front/Side and in 3D.' },
      { kind: 'new', text: 'AI assistants can check clashes and weights, export the pull sheet, hang plot and report, use layout kits, import a gear list from a pull sheet PDF and work with plan folders. Gemini, Grok, Copilot and LM Studio can connect.' },
      { kind: 'improved', text: 'A cleaner look everywhere: black main buttons, bordered inputs, underline tabs and US spelling.' },
      { kind: 'improved', text: 'Interface size follows your display, with a setting to make it bigger or smaller.' },
      { kind: 'improved', text: 'Old shows: drape panels with gaps join into one line, drape runs up to the screens, and matching screens get the same size and direction.' },
      { kind: 'improved', text: 'A drape section placed near the end of a run snaps onto it.' },
      { kind: 'fixed', text: 'The inspector tab highlight showed the wrong tab.' },
    ],
  },
  {
    version: '1.4.2',
    date: '2026-12-10',
    title: 'Old shows look right in 3D: lifts, truss, drape, lights and speakers',
    changes: [
      { kind: 'new', text: 'Genie lifts are crank-up towers: truss rides on them, and line arrays hang from a speaker arm at the top. Scissor lifts keep their own model.' },
      { kind: 'new', text: 'Lights drawn over truss hang under it, lights on a light tree sit on its bar, and all of them aim at the stage.' },
      { kind: 'new', text: 'Fix this show… removes items drawn twice and saves the plan as a copy. The original is never overwritten.' },
      { kind: 'improved', text: 'Drape: "P&D" sections, overlapping sections and sections split by a screen join into one line, 12″ over the screen with a valance and skirt, at most 16 ft.' },
      { kind: 'improved', text: 'Tech drape (3–5 ft) is its own item and never joins regular drape. Drape sections are 10 ft wide.' },
      { kind: 'improved', text: 'Speakers drawn on a sub stand on it, subs stack, big boxes like the KF850 sit on the floor, and EAW SB and Meyer 650 draw as subs.' },
      { kind: 'improved', text: '4′ × 4′ and 3′ × 3′ draw as stage decks. Cyberlight, Follow Spot, Borderlight, DLP and Sanyo projectors, mics and tripod screens get proper models.' },
      { kind: 'improved', text: 'Panning in 3D keeps what you grabbed under the pointer at any zoom.' },
      { kind: 'improved', text: 'Stream Deck restarts after an update to load the new plugin, and Loupedeck profiles refresh. Settings → Deck profiles can download every profile.' },
      { kind: 'fixed', text: 'Light trees were drawn as plants, side-view symbols were drawn as gear, and chairs turned toward carts and cocktail rounds.' },
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-10',
    title: 'Dockable panels, airwalls and doors, smarter decks, clearer updates',
    changes: [
      { kind: 'new', text: 'Properties, Layers and Room panels dock to any side of the window; Layers sits under Properties.' },
      { kind: 'new', text: 'Airwalls and overhead roll-up and sectional doors.' },
      {
        kind: 'new',
        text: 'Stream Deck and Loupedeck pages follow what you are doing: the selected item, a wall, the view, or typed numbers.',
      },
      {
        kind: 'new',
        text: 'Gear drawn from set photos: wooden floor monitor stands, column PA, line arrays and a clear podium, with depth in Front and Side views.',
      },
      { kind: 'improved', text: '3D opens old Room Viewer plans, works with trackpad gestures, pans faster and shows more gear.' },
      { kind: 'improved', text: 'Every dropdown, button group and file list has a cleaner, consistent look.' },
      { kind: 'improved', text: 'A new update prompt shows the version, its release date and what changed in it.' },
      {
        kind: 'new',
        text: 'Install now, restart later: the update downloads and checks itself now and goes in the next time you quit.',
      },
      {
        kind: 'improved',
        text: 'Before an update restarts VenueDraft, open plans are saved for you. Anything left unsaved is kept and offered when the app reopens.',
      },
      { kind: 'new', text: "Help → What's New lists every release, with New, Improved and Fixed filters." },
      { kind: 'new', text: 'After an update, a short banner says what is new, once.' },
      { kind: 'fixed', text: 'Updating no longer skips the save question for a plan open in a second window.' },
      { kind: 'fixed', text: 'On Windows, Update Now reopens VenueDraft once the installer finishes.' },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-09',
    title: 'VenueDraft, a 3D view and real gear symbols',
    changes: [
      {
        kind: 'new',
        text: 'Groundplan is now VenueDraft. New plans save as VD.<name>; Room Viewer .rv4 files still open and save as before.',
      },
      { kind: 'new', text: 'A 3D view with real gear models. Joined drape runs stay straight with screens cut in.' },
      { kind: 'improved', text: 'Front and Side views draw as CAD sections, with line-art gear profiles.' },
      { kind: 'improved', text: 'Inventory items that still had no shape now draw one.' },
      { kind: 'improved', text: 'Loupedeck: the profile saves to Downloads with step-by-step import help.' },
    ],
  },
  {
    version: '1.3.9',
    date: '2026-12-09',
    title: 'Walls that move together, and undo that rewinds everything',
    changes: [
      { kind: 'improved', text: 'Moving a wall brings its corners along, and the Line tool moves a wall instead of drawing over it.' },
      { kind: 'fixed', text: 'Undo now rewinds everything an edit changed, including room, links and labels.' },
      { kind: 'improved', text: 'Calmer menus and side panels: a grouped tool rail, one View menu and a tidier menu bar.' },
      { kind: 'improved', text: 'Refined view controls and top bar, with two-finger rotation.' },
      { kind: 'new', text: 'Stream Deck and Loupedeck set up in one click, with a profile on each deck.' },
      { kind: 'new', text: '12″ and 20.5″ box truss, corner blocks and circle truss that snap at their joints.' },
      { kind: 'improved', text: 'Pipe and drape sections lock together at their uprights and stay level.' },
      { kind: 'improved', text: 'Measure lines are red with arrowheads, and default colors live in Settings.' },
      { kind: 'new', text: 'Connect an AI app in one click, and your own AI can do everything a person can.' },
      { kind: 'improved', text: 'Drag to draw, hints on locked items, Export that fits the page, and better search.' },
      { kind: 'improved', text: 'Items turn and face the way Room Viewer does.' },
      { kind: 'improved', text: 'Required updates: very old copies are asked to update before they carry on.' },
    ],
  },
  {
    version: '1.3.8',
    date: '2026-12-08',
    title: 'Smart snapping, PDF import and a new icon',
    changes: [
      { kind: 'new', text: 'Smart snapping: dragged items catch on edges, walls and line ends, with blue guides and live distances.' },
      { kind: 'new', text: 'Build a plan from a PDF of the venue.' },
      { kind: 'new', text: 'Measure across several points with a running total.' },
      { kind: 'new', text: 'Turn the plan view: 90° steps, any angle, trackpad rotate and a north-up reset.' },
      { kind: 'new', text: 'Stream Deck and Loupedeck buttons for common commands.' },
      { kind: 'new', text: 'Right-click menus on the plan and in Layers.' },
      { kind: 'improved', text: 'A new app icon, a calmer Layers panel, and dialogs that follow dark mode.' },
      { kind: 'improved', text: 'Shows on external drives stay listed and refresh when a drive is plugged in.' },
      { kind: 'fixed', text: 'Delete works again, chair and table counts are right, and Edit stage rebuilds in place.' },
    ],
  },
  {
    version: '1.3.7',
    date: '2026-12-08',
    title: 'Two plans side by side, and AV calculators',
    changes: [
      { kind: 'new', text: 'Open a second plan beside the first, and pop the calculator out into its own window.' },
      { kind: 'new', text: 'Projector lens and screen size calculators in Calculate.' },
      { kind: 'improved', text: "Chairs and tables from Room Viewer's shape libraries draw the way Room Viewer drew them." },
      { kind: 'fixed', text: 'The Layers tab lines up, and the tool rail no longer runs off small screens.' },
    ],
  },
  {
    version: '1.3.6',
    date: '2026-12-08',
    title: 'The new plan window',
    changes: [
      { kind: 'improved', text: 'The plan window matches the new design: top bar, tool row, Room panel and New Plan dialog.' },
      { kind: 'new', text: 'Updates show their progress: percent downloaded, then Verify and Restart.' },
      { kind: 'improved', text: 'VenueDraft remembers the files you open, so it does not ask for them again.' },
      { kind: 'fixed', text: 'Open plan works again, and a plan can no longer get stuck on Opening.' },
      { kind: 'fixed', text: 'Quit brings the save prompt to the front, and group moves work after Undo.' },
    ],
  },
  {
    version: '1.3.5',
    date: '2026-12-08',
    title: 'Room Viewer plans open as Room Viewer drew them',
    changes: [
      { kind: 'fixed', text: "Walls, doors and dashed lines use each line's own Room Viewer pen." },
      { kind: 'new', text: "Room Viewer's 828 library shapes come with the app as starter equipment." },
      { kind: 'fixed', text: 'Catalog updates download again, and starter icons no longer drop in tilted.' },
      { kind: 'improved', text: 'Every panel is readable in the light theme, with new single-key tools L, R, E and V.' },
    ],
  },
];

function parts(version: string): number[] {
  return version.split('.').map((part) => Number.parseInt(part, 10) || 0);
}

/** Negative when a is older than b. */
export function compareReleaseVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Releases up to and including `current`, newest first. */
export function releasesUpTo(current: string, log: ReleaseEntry[] = CHANGELOG): ReleaseEntry[] {
  return log
    .filter((entry) => compareReleaseVersions(entry.version, current) <= 0)
    .sort((a, b) => compareReleaseVersions(b.version, a.version));
}

export function releaseFor(version: string, log: ReleaseEntry[] = CHANGELOG): ReleaseEntry | undefined {
  return log.find((entry) => compareReleaseVersions(entry.version, version) === 0);
}

/** Every kind a release carries, in New, Improved, Fixed order. */
export function kindsIn(entry: Pick<ReleaseEntry, 'changes'>): ChangeKind[] {
  const order: ChangeKind[] = ['new', 'improved', 'fixed'];
  return order.filter((kind) => entry.changes.some((change) => change.kind === kind));
}

/** Releases with at least one change of `kind`, each trimmed to those changes. */
export function filterReleases(log: ReleaseEntry[], kind: ChangeKind | 'all'): ReleaseEntry[] {
  if (kind === 'all') return log;
  return log
    .map((entry) => ({ ...entry, changes: entry.changes.filter((change) => change.kind === kind) }))
    .filter((entry) => entry.changes.length > 0);
}

/**
 * Whether the after-update banner should show, and for which version.
 *
 * `seen` is the version the banner was last shown (or silently recorded) for;
 * empty when never set. A copy that has never recorded one only gets the
 * banner when it really did update itself to this version (`updatedTo`).
 */
export function whatsNewBanner(
  current: string,
  seen: string,
  updatedTo: string | null,
): { show: boolean; record: boolean } {
  if (!seen) {
    const show = !!updatedTo && compareReleaseVersions(updatedTo, current) === 0;
    return { show, record: !show };
  }
  if (compareReleaseVersions(seen, current) < 0) return { show: true, record: false };
  return { show: false, record: false };
}
