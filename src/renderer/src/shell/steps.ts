/**
 * The seven steps of a plan, and what each one offers.
 *
 * Pure data built from a few facts and callbacks, so a test can check that
 * every feature the old rail, ribbon and menus had still has a place.
 *
 * A step has two parts: a short row of options under the tiles (the things
 * you switch between) and one block on the right (a headline number, the rows
 * you can open or change, and the one or two buttons people came for).
 */
import type { CommandId } from '../commands.js';

export type StepId = 'room' | 'seating' | 'gear' | 'cables' | 'check' | 'paperwork' | 'plans';

export const STEPS: readonly { id: StepId; label: string }[] = [
  { id: 'room', label: 'Room' },
  { id: 'seating', label: 'Seating' },
  { id: 'gear', label: 'Gear' },
  { id: 'cables', label: 'Cables' },
  { id: 'check', label: 'Check' },
  { id: 'paperwork', label: 'Paperwork' },
  { id: 'plans', label: 'Plans' },
];

export interface StepOption {
  id: string;
  label: string;
  /** Tooltip. */
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}

export interface StepRow {
  id: string;
  label: string;
  /** What it is set to now; "On"/"Off" for a switch. */
  value?: string;
  /** Makes the row a switch. */
  on?: boolean;
  disabled?: boolean;
  shortcut?: string;
  /** A row with nothing to press is a fact. */
  run?: () => void;
}

export interface StepGroup {
  heading?: string;
  rows: StepRow[];
}

export interface StepContent {
  options: StepOption[];
  figure?: { value: string; unit?: string };
  groups: StepGroup[];
  /** One sentence, only when there is something worth saying. */
  note?: string;
  actions: StepOption[];
}

export interface StepFacts {
  editable: boolean;
  hasRoom: boolean;
  /** "122′ 4″ × 79′ 4″", or null before there is an outline. */
  roomSize: string | null;
  ceiling: string | null;
  floors: number;
  floorName: string | null;
  hasBackground: boolean;
  chairs: number;
  tables: number;
  hasStage: boolean;
  /** Gear items on the plan, chairs and tables included. */
  items: number;
  gearPieces: number | null;
  inventory: number;
  missing: number;
  cables: number;
  checks: number;
  checksReady: boolean;
  shapes: number;
  fileSize: string;
  openPlans: { path: string; title: string; active: boolean; dirty: boolean }[];
}

export interface StepState {
  view: 'plan' | 'gear' | 'inventory';
  /** Which left panel is open. */
  panel: 'files' | 'gear' | 'lists' | 'pull' | 'setup' | 'draw' | null;
  walls: boolean;
  outline: boolean;
  seating: boolean;
  sightlines: boolean;
  floorsOpen: boolean;
  calculator: boolean;
  cableMode: boolean;
  tool: 'power' | 'signal' | null;
}

export interface StepActions {
  command: (id: CommandId) => void;
  closeCalculator: () => void;
  hint: (id: CommandId) => string | undefined;
  room: () => void;
  roomPanel: () => void;
  background: () => void;
  gearPanel: (which: 'gear' | 'lists' | 'pull') => void;
  setup: () => void;
  files: () => void;
  cable: (which: 'power' | 'signal') => void;
  askToFix: () => void;
  switchPlan: (path: string) => void;
  view: (which: 'plan' | 'gear' | 'inventory') => void;
  sitInSeat: () => void;
  /** The space calculator on its Seating tab. */
  howManyFit: () => void;
}

const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function stepContent(step: StepId, facts: StepFacts, state: StepState, act: StepActions): StepContent {
  const cmd = (id: CommandId) => () => act.command(id);
  const key = act.hint;
  const locked = !facts.editable;
  const noRoom = !facts.hasRoom;

  if (step === 'room') {
    return {
      options: [
        {
          id: 'walls',
          label: noRoom ? 'Draw walls' : 'Edit walls',
          hint: noRoom ? 'Click each corner, then press Enter' : 'Drag, stretch or curve a wall on the plan',
          active: state.walls || state.outline,
          disabled: locked,
          run: act.room,
        },
        { id: 'room-layout', label: 'Room layout', hint: 'Resize, add or cut out space', disabled: locked || noRoom, run: cmd('room.edit') },
        { id: 'dimension-room', label: 'Dimensions', hint: 'Add a dimension to every wall', disabled: locked || noRoom, run: cmd('plan.dimension-room') },
        { id: 'floors', label: 'Floors', active: state.floorsOpen, disabled: locked, run: cmd('floors.manage') },
        { id: 'trace', label: 'Trace image', hint: 'Site plan, venue map or CAD export under the plan', run: act.background },
      ],
      figure: facts.roomSize ? { value: facts.roomSize } : undefined,
      groups: [
        {
          rows: [
            { id: 'ceiling', label: 'Ceiling', value: facts.ceiling ?? 'Not set', run: noRoom ? undefined : cmd('room.edit') },
            {
              id: 'floors',
              label: 'Floors',
              value: facts.floors > 1 ? (facts.floorName ?? String(facts.floors)) : '1',
              disabled: locked && facts.floors < 2,
              run: cmd('floors.manage'),
            },
            { id: 'background', label: 'Trace image', value: facts.hasBackground ? 'On' : 'None', run: act.background },
            { id: 'corners', label: 'Dimension every corner', disabled: locked || noRoom, run: cmd('plan.dimension-room-corners') },
            { id: 'outline', label: noRoom ? 'Draw the outline' : 'Redraw the outline', disabled: locked, run: cmd('room.outline') },
            { id: 'room-panel', label: 'Room details', run: act.roomPanel },
          ],
        },
      ],
      note: noRoom ? 'Click each corner on the plan, then press Enter.' : undefined,
      actions: [
        { id: 'room-main', label: noRoom ? 'Draw walls' : 'Edit walls', active: state.walls || state.outline, disabled: locked, run: act.room },
        { id: 'room-second', label: 'Room layout', disabled: locked || noRoom, run: cmd('room.edit') },
      ],
    };
  }

  if (step === 'seating') {
    return {
      options: [
        { id: 'planner', label: 'Chairs and tables', hint: 'Rounds, theater, classroom and more', active: state.seating, disabled: locked || noRoom, run: cmd('seating.planner') },
        { id: 'stage', label: 'Stage', hint: 'Decks, skirting and steps', disabled: locked || noRoom, run: cmd('stage.build') },
        { id: 'led', label: 'LED wall', disabled: locked, run: cmd('led.build') },
        { id: 'layouts', label: 'Templates', hint: 'Whole rooms, set up in one click', run: cmd('plan.templates') },
        { id: 'setup', label: 'Show setup', hint: 'Guest count, needs and what is left to do', active: state.panel === 'setup', run: act.setup },
      ],
      figure: { value: facts.chairs.toLocaleString(), unit: facts.chairs === 1 ? 'seat' : 'seats' },
      groups: [
        {
          rows: [
            { id: 'tables', label: 'Tables', value: facts.tables.toLocaleString(), disabled: locked || noRoom, run: cmd('seating.planner') },
            { id: 'stage', label: 'Stage', value: facts.hasStage ? 'On the plan' : 'None', disabled: locked || noRoom, run: cmd('stage.build') },
            { id: 'sight', label: 'Sightlines', on: state.sightlines, run: cmd('view.sight') },
            { id: 'sit', label: 'Sit in a seat', value: '3D', disabled: !facts.chairs, run: act.sitInSeat },
            { id: 'variant', label: 'Save this layout', disabled: locked || !facts.chairs, run: cmd('seating.variant-save') },
            { id: 'space', label: 'How many fit?', run: act.howManyFit },
          ],
        },
      ],
      note: noRoom ? 'Draw the room first, then fill it.' : undefined,
      actions: [
        { id: 'seating-main', label: facts.chairs ? 'Change seats' : 'Add seats', disabled: locked || noRoom, run: cmd('seating.planner') },
        { id: 'seating-second', label: 'Build stage', disabled: locked || noRoom, run: cmd('stage.build') },
      ],
    };
  }

  if (step === 'gear') {
    const onPlan = state.view === 'plan';
    return {
      options: [
        { id: 'add', label: 'Add gear', hint: 'Search, then click the plan to place', active: onPlan && state.panel === 'gear', disabled: locked, run: () => act.gearPanel('gear') },
        { id: 'projector', label: 'Projector', hint: 'Select a screen first to aim at it', disabled: locked, run: cmd('calc.lens') },
        { id: 'pull', label: 'Pull sheet', hint: 'What this plan needs against stock', active: onPlan && state.panel === 'pull', disabled: locked, run: () => act.gearPanel('pull') },
        { id: 'gear-list', label: 'Gear list', hint: 'The gear list for this show', active: state.view === 'gear', run: () => act.view(state.view === 'gear' ? 'plan' : 'gear') },
        { id: 'inventory', label: 'Inventory', hint: 'All the gear you own', active: state.view === 'inventory', run: () => act.view(state.view === 'inventory' ? 'plan' : 'inventory') },
      ],
      figure: { value: facts.items.toLocaleString(), unit: facts.items === 1 ? 'item on the plan' : 'items on the plan' },
      groups: [
        {
          rows: [
            { id: 'job-lists', label: 'Add from a list', disabled: locked, run: () => act.gearPanel('lists') },
            { id: 'gear-list', label: 'Gear list', value: facts.gearPieces == null ? 'None open' : count(facts.gearPieces, 'piece'), run: () => act.view('gear') },
            { id: 'inventory', label: 'Inventory', value: count(facts.inventory, 'item'), run: () => act.view('inventory') },
            { id: 'layouts', label: 'Templates', run: cmd('plan.templates') },
            { id: 'new-item', label: 'New item', run: cmd('inventory.new-item') },
            { id: 'new-shape', label: 'Draw a new shape', run: cmd('shape.wizard') },
            { id: 'reload', label: 'Reload gear', value: facts.missing ? `${facts.missing} not found` : undefined, run: cmd('plan.reload-gear') },
          ],
        },
      ],
      actions: [
        { id: 'gear-main', label: 'Add gear', disabled: locked, run: () => act.gearPanel('gear') },
        { id: 'gear-second', label: 'Pull sheet', disabled: locked, run: () => act.gearPanel('pull') },
      ],
    };
  }

  if (step === 'cables') {
    return {
      options: [
        { id: 'patch', label: 'Patch list', hint: 'Every cable, by name', active: state.cableMode, run: cmd('view.cable-mode') },
        { id: 'power', label: 'Power run', hint: 'Click along the route, then press Enter', active: state.tool === 'power', disabled: locked, run: () => act.cable('power') },
        { id: 'signal', label: 'Signal run', hint: 'Audio, video and data', active: state.tool === 'signal', disabled: locked, run: () => act.cable('signal') },
      ],
      figure: { value: facts.cables.toLocaleString(), unit: facts.cables === 1 ? 'cable' : 'cables' },
      groups: [],
      note: state.cableMode ? undefined : 'Turn on the patch list to name and check every cable.',
      actions: [
        { id: 'cables-main', label: 'Power run', active: state.tool === 'power', disabled: locked, run: () => act.cable('power') },
        { id: 'cables-second', label: 'Signal run', active: state.tool === 'signal', disabled: locked, run: () => act.cable('signal') },
      ],
    };
  }

  if (step === 'check') {
    return {
      options: [
        { id: 'fix-show', label: 'Fix this show', hint: 'Turn backward items and steps around, and remove copies', disabled: locked, run: cmd('plan.fix-show') },
        { id: 'calculator', label: 'Calculators', hint: 'Space, projection, screens and more', active: state.calculator, run: state.calculator ? act.closeCalculator : cmd('calc.open') },
        { id: 'quick', label: 'Quick math', run: cmd('calc.quick') },
        { id: 'measure', label: 'Measure', run: cmd('tool.measure') },
      ],
      figure: facts.checksReady
        ? facts.checks
          ? { value: facts.checks.toLocaleString(), unit: facts.checks === 1 ? 'thing needs a look' : 'things need a look' }
          : { value: 'All good' }
        : { value: '…', unit: 'checking' },
      groups: [],
      note: facts.checks ? 'A planning check, not a rigging sign-off.' : undefined,
      actions: facts.checks
        ? [
            { id: 'check-main', label: 'Fix this show', disabled: locked, run: cmd('plan.fix-show') },
            { id: 'check-second', label: 'Ask AI', run: act.askToFix },
          ]
        : [],
    };
  }

  if (step === 'paperwork') {
    return {
      options: [],
      groups: [
        {
          heading: 'Send it out',
          rows: [
            { id: 'pdf', label: 'Plan PDF or print', shortcut: key('plan.print'), run: cmd('plan.print') },
            { id: 'crew', label: 'Crew packet', run: cmd('plan.crew-packet') },
            { id: 'pull', label: 'Pull sheet PDF', run: cmd('plan.pull-sheet-pdf') },
            { id: 'dxf', label: 'DXF for CAD', shortcut: key('plan.export-dxf'), run: cmd('plan.export-dxf') },
            { id: 'svg', label: 'SVG', shortcut: key('plan.export-svg'), run: cmd('plan.export-svg') },
          ],
        },
        { heading: 'On the sheet', rows: [{ id: 'show-info', label: 'Show info', run: act.setup }] },
      ],
      actions: [
        { id: 'paper-main', label: 'Export PDF', run: cmd('plan.print') },
        { id: 'paper-second', label: 'Crew packet', run: cmd('plan.crew-packet') },
      ],
    };
  }

  return {
    options: [
      { id: 'files', label: 'Your plans', active: state.panel === 'files', run: act.files },
      { id: 'open', label: 'Open', hint: 'Open a plan from this computer', run: cmd('plan.open') },
      { id: 'folder', label: 'Open folder', run: cmd('plan.open-folder') },
      { id: 'pdf', label: 'From a PDF', hint: 'Build a plan from a floor plan PDF', run: cmd('plan.import-pdf') },
      { id: 'templates', label: 'Templates', run: cmd('plan.templates') },
    ],
    groups: [
      ...(facts.openPlans.length > 1
        ? [
            {
              heading: 'Open now',
              rows: facts.openPlans.map((plan) => ({
                id: `open-${plan.path}`,
                label: plan.title,
                value: plan.active ? 'Showing' : plan.dirty ? 'Edited' : undefined,
                run: plan.active ? undefined : () => act.switchPlan(plan.path),
              })),
            },
          ]
        : []),
      {
        heading: 'This plan',
        rows: [
          { id: 'save', label: 'Save', shortcut: key('plan.save'), disabled: locked, run: cmd('plan.save') },
          { id: 'save-as', label: 'Save as', shortcut: key('plan.save-as'), run: cmd('plan.save-as') },
          { id: 'rename', label: 'Rename', run: cmd('plan.rename') },
          { id: 'close', label: 'Close', run: cmd('plan.close') },
          { id: 'beside', label: 'Open a plan beside it', shortcut: key('window.open-beside'), run: cmd('window.open-beside') },
          { id: 'shapes', label: 'Drawn shapes', value: facts.shapes.toLocaleString() },
          { id: 'size', label: 'File', value: facts.fileSize },
        ],
      },
    ],
    actions: [
      { id: 'plans-main', label: 'New plan', run: cmd('plan.new') },
      { id: 'plans-second', label: 'Open', run: cmd('plan.open') },
    ],
  };
}
