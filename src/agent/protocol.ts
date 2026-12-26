/**
 * The contract between VenueDraft and an AI assistant the user already has.
 *
 * VenueDraft ships no model and holds no API key. A person who wants help
 * drawing brings their own assistant (Claude Desktop, ChatGPT desktop, Cursor,
 * anything that speaks MCP), switches on Settings → AI assistants, and that
 * assistant draws in the open window through the same handlers a click uses.
 * Every token is on the person's own account.
 *
 * This file has no Electron imports so the stdio MCP server can run from plain
 * Node (`npm run mcp:live`) as well as from inside the packaged app
 * (`VenueDraft --mcp`).
 *
 * Units: every length an assistant sends or reads is in FEET, measured from
 * the top-left corner of the room's bounding box as it appears on screen, x to
 * the right and y down, so a screenshot and the numbers agree. The front of the
 * room (stage end, the way seating faces) is the bottom wall, y = room depth:
 * that is where the Room panel already builds stages and points seating.
 *
 * Every tool that edits answers with `changes`: the counts that went up or
 * down by name and, for a handful of new objects, where each one landed. An
 * assistant can carry on from that without reading the whole plan again.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Logical units per foot: the file format stores tenths of an inch. */
export const UNITS_PER_FOOT = 120;

export const BRIDGE_FILE_NAME = 'agent-bridge.json';

/** What the app writes to its user-data folder while the bridge is listening. */
export interface BridgeInfo {
  format: 'groundplan-agent-bridge';
  version: 1;
  port: number;
  /** Random per launch; required as a bearer token on every request. */
  token: string;
  pid: number;
  appVersion: string;
  startedAt: string;
}

export interface BridgeCallRequest {
  tool: string;
  args?: Record<string, unknown>;
  /** What the assistant's app calls itself, so the window can say who is drawing. */
  client?: string;
}

export interface BridgeCallReply {
  ok: boolean;
  /** Human-readable refusal, written for the assistant to relay or act on. */
  reason?: string;
  result?: unknown;
  /** A PNG, base64, for tools that return a picture of the plan. */
  imagePng?: string;
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** MCP hints: whether the tool only reads, and whether it can remove work. */
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; title?: string };
}

const num = (description: string) => ({ type: 'number', description });
const str = (description: string) => ({ type: 'string', description });
const ids = { type: 'array', items: { type: 'number' }, description: 'Object ids from get_plan' };

const ROOM_SHAPES = ['rectangle', 'rounded', 'circle', 'stadium', 'l-shape', 'u-shape'];
const SEATING_STYLES = [
  'theatre',
  'theatre-curved',
  'chevron',
  'schoolroom',
  'banquet',
  'cabaret',
  'crescent',
  'conference',
  'u-shape',
  'hollow-square',
  'reception',
  'perimeter',
];

const roomFields = {
  shape: { type: 'string', enum: ROOM_SHAPES, description: 'Default rectangle' },
  widthFt: num('Room width (left to right) in feet'),
  depthFt: num('Room depth (front to back) in feet'),
  diameterFt: num('Circle rooms only'),
  cornerRadiusFt: num('Rounded rooms only'),
  notchWidthFt: num('L- and U-shaped rooms: width of the cut-out'),
  notchDepthFt: num('L- and U-shaped rooms: depth of the cut-out'),
};

/**
 * Every tool an assistant can call.
 *
 * Descriptions are written for a model that has never seen the app: they say
 * what the tool does on screen, the unit, and which tool to reach for next.
 */
export const AGENT_TOOLS: AgentToolDefinition[] = [
  {
    name: 'get_plan',
    description:
      'Read the plan open in VenueDraft: file, room size, what is on it, and object ids. ' +
      'All positions are FEET from the top-left corner of the room as seen on screen (x right, y down). ' +
      'The front of the room (stage end, where seating faces) is the BOTTOM wall, y = room depth. ' +
      'Call this first. Every edit already reports what it changed, so call it again only to look around.',
    inputSchema: {
      type: 'object',
      properties: {
        nameContains: str('Only list objects whose name contains this (case-insensitive)'),
        nearXFt: num('With nearYFt: only list objects within radiusFt of this point'),
        nearYFt: num('With nearXFt: only list objects within radiusFt of this point'),
        radiusFt: num('Search radius for nearXFt/nearYFt (default 5)'),
        limit: num('Most objects to list (default 150, at most 1000)'),
        offset: num('Skip this many matching objects first, to page through a big plan (the reply says when there are more)'),
      },
    },
  },
  {
    name: 'get_plan_image',
    description:
      'A PNG picture of the plan, to check your work by eye. By default it is the drawing alone, framed on the room, ' +
      'with every visible layer. Give a region (feet) to zoom into part of the room, labelIds to print object ids on ' +
      'the picture (so you can match what you see to get_plan), or what: "window" for a screenshot of the whole app ' +
      'as the user sees it, panels and all. view: "front" | "side" | "3d" shows heights: hung gear, drape, screens, ' +
      'stages and lifts as they stand in the room (aim the 3D camera first with set_view).',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['plan', 'window'], description: 'Default plan' },
        view: {
          type: 'string',
          enum: ['top', 'front', 'side', '3d'],
          description:
            'Look at the Front or Side elevation or the 3D view instead of the top plan. The window switches to that ' +
            'view, takes a screenshot and switches back (keepView: true leaves it there for the user).',
        },
        keepView: { type: 'boolean' },
        region: {
          type: 'object',
          description: 'Only this part of the room, in feet from its top-left corner',
          properties: { x1Ft: { type: 'number' }, y1Ft: { type: 'number' }, x2Ft: { type: 'number' }, y2Ft: { type: 'number' } },
          required: ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft'],
        },
        labelIds: {
          description: 'true to tag every object with its id, or a list of ids to tag only those',
          anyOf: [{ type: 'boolean' }, { type: 'array', items: { type: 'number' } }],
        },
        widthPx: num('Picture width in pixels, 400 to 2400 (default 1600)'),
      },
    },
  },
  {
    name: 'new_plan',
    description:
      'Start a new plan with a room already drawn, saved under Documents/VenueDraft. ' +
      'Refused while the open plan has unsaved changes: save_plan first, or open_plan_beside. No room size yet? Give ' +
      'people: the room is sized for that headcount, and the reply names the template that seats them (add it with ' +
      'layout_kits apply).',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Plan and room name, e.g. "Grand Ballroom"'),
        people: num('Expected attendance. Kept as the show\'s target; sizes the room when no size is given'),
        ...roomFields,
        ceilingFt: num('Ceiling height in feet (optional)'),
      },
      required: ['name'],
    },
  },
  {
    name: 'open_plan',
    description:
      'Open an existing plan file (.vd, or a Room Viewer .rv4) by its full path. If the reply has unsavedWork, the app ' +
      'closed before the last changes were saved: ask the user before editing, and open again with recover true to bring them back.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Full path to the .vd or .rv4 file'),
        recover: { type: 'boolean', description: 'Open the unsaved work kept for this plan instead of the saved file' },
      },
      required: ['path'],
    },
  },
  {
    name: 'open_plan_beside',
    description:
      'Open a second plan in its own window beside the current one (the screen splits left/right), so two plans ' +
      'can be worked on side by side. Give a full .vd or .rv4 path, or leave it out for an empty window. Your later calls ' +
      'go to the new window until you call use_window.',
    inputSchema: { type: 'object', properties: { path: str('Full path to the .vd or .rv4 file (optional)') } },
  },
  {
    name: 'list_windows',
    description:
      'List the open plan windows: windowId, which plan each shows, unsaved changes, and which one your calls go to.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'use_window',
    description:
      'Send your later calls to another plan window (from list_windows). Copy items in one window with the app, ' +
      'then use_window and paste to move work between plans.',
    inputSchema: { type: 'object', properties: { windowId: num('windowId from list_windows') }, required: ['windowId'] },
  },
  {
    name: 'set_room',
    description:
      'Redraw the room outline on the open plan as a standard shape (rectangle, rounded, circle, stadium, L or U).',
    inputSchema: { type: 'object', properties: roomFields },
  },
  {
    name: 'set_room_outline',
    description:
      'Redraw the room outline as any polygon. Give the corners in order, in feet, as you would walk the walls. ' +
      'The outline is centered on the sheet, so later positions are measured from its new top-left corner.',
    inputSchema: {
      type: 'object',
      properties: {
        points: {
          type: 'array',
          items: {
            type: 'object',
            properties: { xFt: { type: 'number' }, yFt: { type: 'number' } },
            required: ['xFt', 'yFt'],
          },
          description: 'At least three corners',
        },
      },
      required: ['points'],
    },
  },
  {
    name: 'search_library',
    description:
      'Search the gear and shape library (chairs, tables, doors, staging, AV, lighting, decor). Crew words work too ("uplight", "mover"). ' +
      'Returns names and sizes to pass to place_items or fill_seating, the inventory id for edit_gear, and quantityOwned.',
    inputSchema: {
      type: 'object',
      properties: { query: str('Words to look for, e.g. "60in round", "double door", "8x4 riser"'), limit: num('Default 25') },
      required: ['query'],
    },
  },
  {
    name: 'list_inventory',
    description:
      "The company's equipment inventory, grouped the way the app shows it: crew order (Venue, Staging, Drape, Tables, " +
      'Seating & furniture, Audio, Video, Lighting, Rigging & truss, Power & cable, Catering, Decor & games, Other). ' +
      'by "department" (default) lists departments with counts under each group; by "category" lists drawing categories. ' +
      'Give group, department or mounting to list the items (name, size, owned, mounting). A ground-stacked and a flown ' +
      'version of the same speaker are separate items ("L-Acoustics Kiva II" flies, "L-Acoustics Kiva II Ground Stack" stands).',
    inputSchema: {
      type: 'object',
      properties: {
        by: { type: 'string', enum: ['department', 'category'], description: 'How to group. Default department.' },
        group: str('Only this group, e.g. "Audio"'),
        department: str('List the items in this department, e.g. "Speakers"'),
        mounting: {
          type: 'string',
          enum: ['ground', 'flown'],
          description:
            'Only gear that stands on the floor (stacks, stands, tripods, fast-folds, trees, Genie lifts, towers) or only gear that is flown (hung from truss, bumpers, motors, clamps)',
        },
        needsALook: {
          type: 'boolean',
          description:
            'true lists only the items under the app\'s "Needs a look" filter, each with why: No size, No shape, or Symbol file missing',
        },
        limit: num('Most items to list when a group or department is given. Default 100'),
      },
    },
  },
  {
    name: 'get_inventory_item',
    description:
      "One inventory item's details page: name, group, department, category, mounting (ground or flown), footprint in feet, owned, notes, jobs used on, " +
      'whether it has a drawn plan symbol, and which views (plan, front, side) exist for it. Find names with search_library or list_inventory.',
    inputSchema: {
      type: 'object',
      properties: { name: str('Exact item name (or its id)') },
      required: ['name'],
    },
  },
  {
    name: 'update_inventory_item',
    description:
      "Edit an inventory item, as its details page does: rename it, move it to another department, set its footprint, " +
      'owned quantity or notes. Changes the company inventory, not the open plan; there is no plan Undo for it.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Exact current name (or id) of the item'),
        newName: str('New name'),
        department: str('Department, e.g. "Speakers" or "Video"'),
        widthFt: num('Footprint across, feet (give depthFt too)'),
        depthFt: num('Footprint front to back, feet (give widthFt too)'),
        owned: num('Whole number on hand; -1 clears it'),
        notes: str('Notes; "" clears them'),
      },
      required: ['name'],
    },
  },
  {
    name: 'place_items',
    description:
      'Place one or more library items by name anywhere in the room: x and y in feet (the center of each item), ' +
      'elevationFt for its height above the floor, or onTopOf to stand it on another object, and rotationDeg. ' +
      'The reply lists any 3D clashes and any support now carrying more than it is rated for. ' +
      'Doors and windows snap to the nearest wall and turn to face it. Unknown names are drawn as a labelled box at the size given. ' +
      'drawnAs and note in the reply say when another item\'s drawing was borrowed or a plain box was used. ' +
      'A light put on a flown truss hangs from it by itself. ' +
      'An item that would overlap something is refused with what it hit; move it, or set allowOverlap for things that sit on ' +
      'others (a podium on a stage, a laptop on a table). ' +
      'Each item is one Undo step in the app.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          maxItems: 200,
          items: {
            type: 'object',
            properties: {
              name: str('Library name from search_library, or a description like "6ft banquet table"'),
              xFt: { type: 'number' },
              yFt: { type: 'number' },
              rotationDeg: num('Clockwise; optional'),
              elevationFt: num('Height of its underside above the floor, e.g. 14 for a flown projector (optional)'),
              onTopOf: num('Id of what it stands on (a stage, a lift, a table): it is raised to that object\'s top (optional)'),
              widthFt: num('Its own size across, feet, with depthFt (e.g. a 30 ft drape panel); optional'),
              depthFt: num('Its own size front to back, feet, with widthFt; optional'),
              allowOverlap: { type: 'boolean', description: 'Place even where it overlaps something (e.g. a podium on a stage)' },
              boxes: num('Line array: boxes in this hang (1-24); optional'),
              source: { type: 'string', enum: ['user', 'photo', 'pull sheet', 'drawing', 'guess'], description: 'Where this spot came from, when rebuilding a real show; "guess" items are listed for the user' },
              sourceNote: str('Which photo or page (optional)'),
              sets: { type: 'array', items: { type: 'string' }, description: 'Only there for these stage sets (see stage_sets); optional' },
            },
            required: ['name', 'xFt', 'yFt'],
          },
        },
        allowOverlap: { type: 'boolean', description: 'Let every item overlap what is already there' },
      },
      required: ['items'],
    },
  },
  {
    name: 'place_along',
    description:
      'Place copies of one library item along a straight line or an arc in one call, turned to follow it: chairs on a ' +
      'curved row, drape or LED down a wall, uplights along a truss, lights on a pipe. Give count (ends included) or ' +
      'spacingFt. On a line, 0° items lie along it; on an arc, they face away from the center (rotationOffsetDeg 180 ' +
      'faces them in). Arc angles are degrees clockwise from the right (+x), so 90 is straight down on screen. Copies may ' +
      'touch (allowOverlap false refuses overlaps). At most 200 per call.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Library name from search_library'),
        from: { type: 'object', properties: { xFt: { type: 'number' }, yFt: { type: 'number' } }, required: ['xFt', 'yFt'] },
        to: { type: 'object', properties: { xFt: { type: 'number' }, yFt: { type: 'number' } }, required: ['xFt', 'yFt'] },
        arc: {
          type: 'object',
          properties: {
            centerXFt: { type: 'number' },
            centerYFt: { type: 'number' },
            radiusFt: { type: 'number' },
            startDeg: { type: 'number' },
            endDeg: { type: 'number' },
          },
          required: ['centerXFt', 'centerYFt', 'radiusFt', 'startDeg', 'endDeg'],
        },
        count: num('How many, ends included'),
        spacingFt: num('Center to center, instead of count'),
        turnWithPath: { type: 'boolean', description: 'Turn each copy to follow the line or arc (default true)' },
        rotationOffsetDeg: num('Extra clockwise turn for every copy'),
        widthFt: num('Size each copy, with depthFt'),
        depthFt: num('Size each copy, with widthFt'),
        elevationFt: num('Height of each copy\'s underside above the floor (a light on a pipe)'),
        allowOverlap: { type: 'boolean', description: 'Default true' },
      },
      required: ['name'],
    },
  },
  {
    name: 'place_perimeter',
    description:
      'Space copies of one item evenly around the room\'s walls in one call: uplights, stanchions, plants, speakers. Give ' +
      'count or spacingFt. It follows walls at any angle and curves, turns each one, keeps off doors and gear by sliding ' +
      'along the wall, and reports what it moved or had to skip. walls limits it to some sides. preview true returns the ' +
      'spots without placing.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Library name from search_library'),
        count: num('How many in all (up to 200)'),
        spacingFt: num('Center to center, instead of count'),
        walls: { type: 'array', items: { type: 'string', enum: ['top', 'right', 'bottom', 'left'] }, description: 'Default all four sides' },
        offsetFt: num('Center of the item to the wall (default just clear of it, at least 1)'),
        facing: { type: 'string', enum: ['room', 'wall'], description: 'Which way the front points (default room; uplights that wash the wall: wall)' },
        rotationOffsetDeg: num('Extra clockwise turn for every copy'),
        widthFt: num('Size each copy, with depthFt'),
        depthFt: num('Size each copy, with widthFt'),
        elevationFt: num('Height of the underside above the floor (default 0)'),
        source: { type: 'string', enum: ['user', 'photo', 'pull sheet', 'drawing', 'guess'], description: 'Where this came from, as in place_items' },
        sourceNote: str('Which photo or page (optional)'),
        sets: { type: 'array', items: { type: 'string' }, description: 'Only there for these stage sets (optional)' },
        preview: { type: 'boolean', description: 'Only return the spots' },
      },
      required: ['name'],
    },
  },
  {
    name: 'fill_seating',
    description:
      'Lay out a whole seating plan in the room the way the Room panel does: theatre rows, banquet rounds, classroom, ' +
      'cabaret and so on, kept clear of walls and the front. Choose chair (and table, for table styles) from search_library. ' +
      'Use maxSeats or a table count via seatsPerTable to hit a target, e.g. 20 rounds of 10 = maxSeats 200, seatsPerTable 10. ' +
      'The audience faces the bottom wall unless you set front (or a point with faceXFt/faceYFt); leave room for a stage ' +
      'with frontClearanceFt. Rows also keep clear of a stage, screens and front of house already on the plan. For seats in one area only, place them with place_items and array_grid instead.',
    inputSchema: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: SEATING_STYLES },
        chair: str('Chair name from search_library'),
        table: str('Table name, for banquet, cabaret, crescent, schoolroom, conference, u-shape, hollow-square, reception'),
        seatsPerTable: num('Chairs at each table (for crescent and cabaret: the chairs actually set, e.g. 6 for "crescent rounds of 6")'),
        maxSeats: num('Stop once this many seats are placed'),
        frontClearanceFt: num('Gap between the front wall/stage and the first row'),
        sideClearanceFt: num('Gap along the side walls'),
        rearClearanceFt: num('Gap along the back wall'),
        aisleFt: num('Aisle width between blocks'),
        centreAisleFt: num('Center aisle width (0 for none)'),
        add: { type: 'boolean', description: 'Add as another section instead of replacing existing managed seating' },
        front: {
          type: 'string',
          enum: ['bottom', 'top', 'left', 'right'],
          description: 'Which wall the audience faces (default bottom). frontClearanceFt is measured from that wall',
        },
        faceXFt: num('With faceYFt: a point everyone faces instead of a wall, e.g. the center of a stage'),
        faceYFt: num('With faceXFt'),
        stagger: { type: 'boolean', description: 'Offset alternate rows of tables (banquet/crescent)' },
        tablesAcross: num('Tables per row across the room'),
        tableDiameterFt: num('Round table size, feet, when the table name does not give it'),
        crescent: { type: 'boolean', description: 'Leave the front of each round open (same as style "crescent")' },
      },
      required: ['style', 'chair'],
    },
  },
  {
    name: 'add_stage',
    description:
      'Build a stage from stock decks, with stairs, centered on xFt/yFt. facing is the side the audience is on: top ' +
      '(the default, for a stage against the bottom wall) or bottom (a stage near the top wall with seats below it). ' +
      'Stairs "front" go on the audience side. Returns the deck and leg build list.',
    inputSchema: {
      type: 'object',
      properties: {
        xFt: num('Center of the stage, feet from the left wall'),
        yFt: num('Center of the stage, feet down from the top wall'),
        widthFt: num('Across the room'),
        depthFt: num('Front to back'),
        heightIn: num('Deck height in inches (default 24)'),
        facing: { type: 'string', enum: ['top', 'bottom'], description: 'Where the audience is (default top)' },
        stairs: {
          type: 'array',
          items: { type: 'string', enum: ['front', 'back', 'left', 'right'] },
          description: 'Default front (the audience side)',
        },
      },
      required: ['xFt', 'yFt', 'widthFt', 'depthFt'],
    },
  },
  {
    name: 'add_label',
    description: 'Write text on the plan, e.g. a room name, "Air wall", "Registration".',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string' }, xFt: { type: 'number' }, yFt: { type: 'number' } },
      required: ['text', 'xFt', 'yFt'],
    },
  },
  {
    name: 'draw',
    description:
      'Draw a line, rectangle or ellipse between two points in feet. Lines are good for air walls and partitions; ' +
      'rectangles for areas like a dance floor outline.',
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string', enum: ['line', 'rect', 'ellipse'] },
        x1Ft: { type: 'number' },
        y1Ft: { type: 'number' },
        x2Ft: { type: 'number' },
        y2Ft: { type: 'number' },
      },
      required: ['shape', 'x1Ft', 'y1Ft', 'x2Ft', 'y2Ft'],
    },
  },
  {
    name: 'add_dimension',
    description: 'Add a measured dimension line between two points in feet.',
    inputSchema: {
      type: 'object',
      properties: {
        x1Ft: { type: 'number' },
        y1Ft: { type: 'number' },
        x2Ft: { type: 'number' },
        y2Ft: { type: 'number' },
      },
      required: ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft'],
    },
  },
  {
    name: 'set_object',
    description:
      'Set one object exactly, the way the Properties panel does: its center (xFt, yFt), its facing ' +
      '(rotationDeg, absolute, clockwise), its size (widthFt, depthFt), its name, or a line array\'s box count (boxes). ' +
      'Something drawn with draw or draw_arc also takes lineWeightIn and lineStyle, and a straight line takes lengthFt. ' +
      'Give only what should change. Moving, turning or sizing a table keeps the chairs set around it; withChairs: false leaves them.',
    inputSchema: {
      type: 'object',
      properties: {
        withChairs: { type: 'boolean' },
        id: num('Object id from get_plan'),
        xFt: num('Center, feet from the left wall'),
        yFt: num('Center, feet down from the top wall'),
        rotationDeg: num('Absolute facing in degrees, clockwise; for a straight drawn line, the way it runs from its first end (0 right, 90 down)'),
        lengthFt: num('Straight drawn line: its length in feet; the first end stays put'),
        lineWeightIn: num('Drawn line or shape: line thickness in inches (0 is a hairline)'),
        lineStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted', 'dash-dot', 'dash-dot-dot'], description: 'Drawn line or shape: how the line is drawn' },
        widthFt: num('New width in feet (give depthFt too)'),
        depthFt: num('New depth in feet (give widthFt too)'),
        name: str('New name for a shape'),
        boxes: num('Line array: boxes in this hang (1-24); the 3D, Front/Side views and weight follow'),
      },
      required: ['id'],
    },
  },
  {
    name: 'edit_text',
    description:
      'Change a text label (id from get_plan or add_label): its wording, size in points, bold, italic, underline, ' +
      'or rotation (absolute degrees, e.g. 90 to run it up a wall).',
    inputSchema: {
      type: 'object',
      properties: {
        id: num('Label id'),
        text: str('New wording'),
        sizePt: num('Font size in points'),
        bold: { type: 'boolean' },
        italic: { type: 'boolean' },
        underline: { type: 'boolean' },
        rotationDeg: num('Absolute rotation in degrees'),
      },
      required: ['id'],
    },
  },
  {
    name: 'add_cable_run',
    description:
      'Draw a cable run through two or more points in feet, like the Power run and Signal run tools. ' +
      'kind is power (default), signal, audio, video, network, fiber or dmx. ' +
      'Drawn runs count on the cable pull list and the pull sheet by their own length.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['power', 'signal', 'audio', 'video', 'network', 'fiber', 'dmx'] },
        name: str('Label for the run, e.g. "Power run" or "Signal run"'),
        points: {
          type: 'array',
          items: {
            type: 'object',
            properties: { xFt: { type: 'number' }, yFt: { type: 'number' }, heightFt: { type: 'number', description: 'Height above the floor (up a truss or wall); counts in the length' } },
            required: ['xFt', 'yFt'],
          },
        },
      },
      required: ['points'],
    },
  },
  {
    name: 'move_objects',
    description:
      'Move objects by a distance in feet (positive x moves right, positive y moves down the screen). A table brings ' +
      'the chairs set around it and a flown truss the lights hung on it, as when the user drags it; pass withChairs: false to move it alone.',
    inputSchema: {
      type: 'object',
      properties: { ids, dxFt: { type: 'number' }, dyFt: { type: 'number' }, withChairs: { type: 'boolean' } },
      required: ['ids', 'dxFt', 'dyFt'],
    },
  },
  {
    name: 'rotate_objects',
    description:
      'Rotate each object about its own center, clockwise, in degrees. A table takes the chairs set around it round with it ' +
      'and a flown truss its lights; withChairs: false turns only the ids given.',
    inputSchema: {
      type: 'object',
      properties: { ids, degrees: { type: 'number' }, withChairs: { type: 'boolean' } },
      required: ['ids', 'degrees'],
    },
  },
  {
    name: 'set_height',
    description:
      'Set how high objects sit: the underside\'s height above the floor, in feet (a truss trim, a monitor on a ' +
      'shelf, a speaker flown overhead). On a display or screen it is the underside of the picture; the stand still ' +
      'reaches the floor. 0 stands them on the floor; clear: true goes back to the usual height for ' +
      'that kind of gear. A height at or above the ceiling is refused. One undo step for all of them. The 3D view, elevations and reports use it.',
    inputSchema: {
      type: 'object',
      properties: { ids, heightFt: num('Underside above the floor, feet'), clear: { type: 'boolean' } },
      required: ['ids'],
    },
  },
  {
    name: 'duplicate_objects',
    description: 'Copy objects, offset by a distance in feet. Copied tables bring their chairs, a flown truss its lights. Returns the new ids.',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        dxFt: { type: 'number' },
        dyFt: { type: 'number' },
        withChairs: { type: 'boolean', description: 'Copy the chairs round copied tables and the lights on copied truss too (default true)' },
      },
      required: ['ids', 'dxFt', 'dyFt'],
    },
  },
  {
    name: 'aim_lights',
    description:
      'Point lights (or speakers) at a spot: plan position in feet and height above the floor (default 0, the floor; use the deck height to aim at a stage). The 3D view turns them and draws the beams. clear: true puts them back to the default. Leave out xFt and yFt to read where they point now.',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        xFt: { type: 'number' },
        yFt: { type: 'number' },
        heightFt: { type: 'number', description: 'Height of the target above the floor, in feet' },
        clear: { type: 'boolean' },
      },
      required: ['ids'],
    },
  },
  {
    name: 'check_clearance',
    description:
      'List items that overlap other gear or stand within 3 ft of a door (blocking an exit path). Omit ids to check the whole plan. Flown gear (lights, truss) is not counted.',
    inputSchema: { type: 'object', properties: { ids } },
  },
  {
    name: 'array_grid',
    description:
      'Repeat one object in a grid of columns × rows (including the original). Gaps are the clear space between copies in feet; omit for a tight grid. Copies go right and down unless toward says left or up. A table brings its chairs.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'number' },
        columns: { type: 'number' },
        rows: { type: 'number' },
        gapXFt: { type: 'number' },
        gapYFt: { type: 'number' },
        toward: { type: 'string', enum: ['right', 'left', 'down', 'up'] },
      },
      required: ['id', 'columns', 'rows'],
    },
  },
  {
    name: 'copy_objects',
    description:
      'Copy objects (ids from get_plan) to the clipboard that every VenueDraft window shares, ready to paste into ' +
      'this plan or another one (see use_window). Tables bring their chairs and a flown truss its lights (withChairs: false leaves them).',
    inputSchema: { type: 'object', properties: { ids, withChairs: { type: 'boolean' } }, required: ['ids'] },
  },
  {
    name: 'paste_objects',
    description:
      'Paste what copy_objects (or the user) copied into the plan your calls go to. Give xFt/yFt to center the ' +
      'pasted items on that spot, in feet from the room\'s top-left; leave them out to paste just offset from the copy.',
    inputSchema: { type: 'object', properties: { xFt: num('Feet from the left wall'), yFt: num('Feet down from the top wall') } },
  },
  {
    name: 'delete_objects',
    description:
      'Remove objects from the plan (ids from get_plan). A table goes with the chairs set around it; withChairs: false keeps them. A truss leaves its lights on the plan and the answer names them in lightsLeftHanging; withLights: true takes them too. The user can undo this.',
    inputSchema: { type: 'object', properties: { ids, withChairs: { type: 'boolean' }, withLights: { type: 'boolean' } }, required: ['ids'] },
  },
  {
    name: 'undo',
    description:
      'Undo the last change in VenueDraft, exactly like pressing Undo. One of your calls can be many steps (place_items is one ' +
      'per item), so to take back your own work give calls: 1 undoes everything your last changing call did.',
    inputSchema: {
      type: 'object',
      properties: {
        steps: num('Undo presses. Default 1, at most 50'),
        calls: num('Instead of steps: how many of your own last changing calls to take back, whole'),
      },
    },
  },
  {
    name: 'redo',
    description: 'Redo the last change that undo took back, exactly like pressing Redo.',
    inputSchema: { type: 'object', properties: { steps: num('Default 1, at most 50') } },
  },
  {
    name: 'read_pdf_plan',
    description:
      'Read a venue floor plan PDF without changing anything: page count, whether the page is drawn lines or only a picture, ' +
      'and, for drawn plans, the room size, scale (from its dimension labels, a scale note, or guessed from repeated chair ' +
      'symbols), airwalls, round tables with seat counts, stages, risers (an L of decks comes back as its rectangles) and screens, in feet. It also lists repeatedBlocks: symbols ' +
      'a CAD drawing (Vectorworks, AutoCAD) repeats, such as chairs, speakers and lights, with how many copies and their size; ' +
      'place_pdf_blocks puts library items on them. Blocks with up to 40 copies list every spot, labels lists the words on the ' +
      'drawing with their spots, and with a pull sheet open (gear_list import) each block lists the gear it is likely to be. ' +
      'The reply carries a picture of the room with a foot grid and each block\'s id on its copies. A picture page needs roomPoints (where the room is) and roomWidthFt ' +
      '(one real length) to be read.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Absolute path to the .pdf on this computer'),
        page: num('Page number, from 1 (default 1)'),
        roomPoints: {
          type: 'array',
          description:
            'For a picture page, or to pick a different room: points inside the room, as percentages of the page ' +
            'from its top-left corner. Two points either side of an airwall join both halves.',
          items: {
            type: 'object',
            properties: { xPct: num('0 = left edge, 100 = right edge'), yPct: num('0 = top edge, 100 = bottom edge') },
            required: ['xPct', 'yPct'],
          },
        },
        roomWidthFt: num('The room’s real width, left to right on the page; sets the scale when the page has no dimension labels'),
        scale: str('The drawing scale when you know it, e.g. 1/4" = 1\' or 1:48 (title blocks say it); wins over the page'),
        picture: { type: 'boolean', description: 'false leaves the marked-up picture out (default true)' },
        listIndex: num('Which pull sheet list to match blocks against (default 0)'),
      },
      required: ['path'],
    },
  },
  {
    name: 'build_from_pdf',
    description:
      'Build a plan from a venue floor plan PDF, the same as File → Build Plan from PDF: walls from the room outline at true ' +
      'size, the PDF locked underneath, airwall lines, and the tables, chairs and stage drawn on it. Opens a new plan unless ' +
      'intoOpenPlan is true. The whole build is one undo step. Call read_pdf_plan first to check what will be built.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Absolute path to the .pdf on this computer'),
        page: num('Page number, from 1 (default 1)'),
        roomPoints: {
          type: 'array',
          items: {
            type: 'object',
            properties: { xPct: { type: 'number' }, yPct: { type: 'number' } },
            required: ['xPct', 'yPct'],
          },
        },
        roomWidthFt: { type: 'number' },
        scale: str('Drawing scale, e.g. 1/4" = 1\' or 1:48'),
        blocks: {
          type: 'array',
          description: 'Also place library items on repeated blocks, as place_pdf_blocks does: [{id: "B1", name: "Banquet Chair..."}]',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, name: { type: 'string' }, rotationOffsetDeg: { type: 'number' }, elevationFt: { type: 'number' } },
            required: ['id', 'name'],
          },
        },
        name: str('Plan name (default: the room name on the page, or the file name)'),
        intoOpenPlan: { type: 'boolean', description: 'Replace the open plan’s room instead of starting a new plan' },
        underlay: { type: 'boolean', description: 'Place the PDF underneath (default true)' },
        furniture: { type: 'boolean', description: 'Tables, chairs and stages from the drawing (default true)' },
        screens: { type: 'boolean', description: 'Screens named on the page, e.g. "9 x 16 SCREEN" (default false)' },
      },
      required: ['path'],
    },
  },

  {
    name: 'place_pdf_blocks',
    description:
      'Place a library item on every copy of a repeated block on a CAD drawing PDF (read_pdf_plan lists them as ' +
      'repeatedBlocks B1, B2...), at the true spot and turn, in one call: 444 chairs off a Vectorworks seating plan, every ' +
      'speaker or light. Chair blocks are turned to face away from their backs; other blocks keep the drawing\'s turn ' +
      'plus rotationOffsetDeg. Positions are in the room read off the same page, so build the room from that page first ' +
      '(build_from_pdf), or give offsetXFt/offsetYFt to line it up with a room you drew. They may touch; nothing is refused ' +
      'for overlapping. Give flown blocks elevationFt, or they stand on the floor. undo {calls: 1} takes the whole call back.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Absolute path to the .pdf on this computer'),
        page: num('Page number, from 1 (default 1)'),
        scale: str('Drawing scale, e.g. 1/4" = 1\' or 1:48 (default: as read_pdf_plan found it)'),
        roomWidthFt: num('The room’s real width, when the page needed it for read_pdf_plan'),
        blocks: {
          type: 'array',
          description: 'Which blocks get which library item',
          items: {
            type: 'object',
            properties: {
              id: str('Block id from read_pdf_plan, e.g. "B1"'),
              name: str('Library name from search_library'),
              rotationOffsetDeg: num('Extra clockwise turn for every copy, e.g. 180 if they came out backwards'),
              elevationFt: num('Height of every copy\'s underside above the floor, for lights on a truss or flown speakers'),
            },
            required: ['id', 'name'],
          },
        },
        offsetXFt: num('Shift every copy right by this much, feet'),
        offsetYFt: num('Shift every copy down by this much, feet'),
      },
      required: ['path', 'blocks'],
    },
  },
  {
    name: 'trace_image',
    description:
      'Put a floor plan picture or PDF (page 1) under the drawing to trace over, the same as New plan → Trace over a floor ' +
      'plan image. It sits faded (opacity 0.4) and locked. With no position it fits the room. Scale it with widthFt (the ' +
      'image\'s real width) or with scale: two points on the image and the real length between them. Call again without ' +
      'path to move, rescale, fade or hide it; remove: true takes it off. Then trace the walls with set_room_outline.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Absolute path to a .png, .jpg, .webp, .svg or .pdf on this computer (leave out to change the current image)'),
        widthFt: num('Real width of the whole image, in feet'),
        xFt: num('Where the image\'s top-left corner goes, feet from the room\'s top-left (give yFt too)'),
        yFt: num('Feet down from the room\'s top-left'),
        scale: {
          type: 'object',
          description: 'Two points on the image as it sits now (plan feet) and their real distance apart',
          properties: {
            from: { type: 'object', properties: { xFt: { type: 'number' }, yFt: { type: 'number' } }, required: ['xFt', 'yFt'] },
            to: { type: 'object', properties: { xFt: { type: 'number' }, yFt: { type: 'number' } }, required: ['xFt', 'yFt'] },
            lengthFt: num('The real length between the two points'),
          },
          required: ['from', 'to', 'lengthFt'],
        },
        opacity: num('0.05 to 1 (default 0.4)'),
        locked: { type: 'boolean', description: 'Locked so clicks pass through to the drawing (default true)' },
        visible: { type: 'boolean', description: 'Show or hide it' },
        includeInExport: { type: 'boolean', description: 'Print and export it with the plan (default false)' },
        remove: { type: 'boolean', description: 'Take the image off the plan' },
      },
    },
  },
  {
    name: 'match_photo',
    description:
      'Read positions off a site photo instead of judging them by eye. Call it first with only path: the photo comes ' +
      'back with a pixel grid (region zooms in, same pixel numbers). Then give marks: 6 or more things you can find ' +
      'both in the photo and on the plan and trust (stage corners at floor and deck height, screen corners, a column ' +
      'foot), each with its pixel and its plan spot. It works out where the photographer stood, says how far each mark ' +
      'is off and which one disagrees with the rest (misread, or in the wrong place on the plan), and returns the ' +
      'photo beside the 3D view from the same spot. measure turns other photo points into plan feet; ids outlines ' +
      'those plan items on the photo, so a wrong position shows at once. JPEG, PNG or iPhone DNG.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Full path of the photo'),
        marks: {
          type: 'array',
          maxItems: 40,
          description: 'Things seen in the photo whose plan spot you know. 4 at least, 6 or more to catch a wrong one; spread them out, near and far, low and high',
          items: {
            type: 'object',
            properties: {
              name: str('What it is, e.g. "stage left front corner, floor"'),
              px: num('Across the photo, pixels as on the grid'),
              py: num('Down the photo, pixels as on the grid'),
              xFt: { type: 'number' },
              yFt: { type: 'number' },
              heightFt: num('Height above the floor (default 0)'),
            },
            required: ['px', 'py', 'xFt', 'yFt'],
          },
        },
        measure: {
          type: 'array',
          maxItems: 40,
          description: 'Photo points to turn into plan feet. Pick where the thing meets the floor or deck; or give its xFt and yFt to read its height instead',
          items: {
            type: 'object',
            properties: {
              name: str('What it is'),
              px: { type: 'number' },
              py: { type: 'number' },
              heightFt: num('Height of that point above the floor: 0 for the floor (default), 2 on a 2 ft deck'),
              xFt: num('With yFt: its known plan spot, to get its height (offPx says how well the spot fits)'),
              yFt: { type: 'number' },
            },
            required: ['px', 'py'],
          },
        },
        ids: { ...ids, description: 'Plan items to outline on the photo' },
        lensMm: num('35 mm-equivalent lens, only when the photo file does not say (iPhone main 26, wide 13)'),
        region: {
          type: 'object',
          description: 'Zoom in on part of the photo, in grid pixels',
          properties: { x1: { type: 'number' }, y1: { type: 'number' }, x2: { type: 'number' }, y2: { type: 'number' } },
          required: ['x1', 'y1', 'x2', 'y2'],
        },
        compare: { type: 'boolean', description: 'false leaves out the 3D view (faster while you adjust marks)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'measure_photos',
    description:
      'Find where something hangs, with its height, from two or more photos taken from different places: speaker hangs, ' +
      'truss, screen corners, lights. One photo cannot do this. Give each photo the same marks as match_photo (check them ' +
      'there first), then the same point of the thing in each photo. If the show is symmetric and the second photo only ' +
      'shows the one on the other side, use that with twin true. apartFt says how closely the photos agree.',
    inputSchema: {
      type: 'object',
      properties: {
        photos: {
          type: 'array',
          maxItems: 6,
          items: {
            type: 'object',
            properties: {
              path: str('Full path of the photo'),
              marks: { type: 'array', maxItems: 40, items: { type: 'object' }, description: 'As in match_photo: {name, px, py, xFt, yFt, heightFt}' },
              lensMm: num('35 mm-equivalent lens, only when the file does not say'),
            },
            required: ['path', 'marks'],
          },
        },
        points: {
          type: 'array',
          maxItems: 40,
          items: {
            type: 'object',
            properties: {
              name: str('What it is, e.g. "left hang, bottom front corner"'),
              seen: {
                type: 'array',
                description: 'The point in each photo that shows it',
                items: {
                  type: 'object',
                  properties: {
                    photo: num('Which photo: 1 is the first'),
                    px: { type: 'number' },
                    py: { type: 'number' },
                    twin: { type: 'boolean', description: 'This is the matching one on the other side of the show' },
                  },
                  required: ['photo', 'px', 'py'],
                },
              },
            },
            required: ['seen'],
          },
        },
        mirrorXFt: num('Center line of a symmetric show, for twin (default the middle of the room)'),
      },
      required: ['photos', 'points'],
    },
  },
  {
    name: 'evidence',
    description:
      'Say where placed items came from, so a guess is never passed off as fact: source "user", "photo", "pull sheet", ' +
      '"drawing" or "guess", with a short note (which photo, what you saw). With no ids it lists the count by source and ' +
      'every guess. show_health lists the guesses too: tell the user about each one. source "clear" removes the mark.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { ...ids, description: 'Placed items; leave out to list' },
        source: { type: 'string', enum: ['user', 'photo', 'pull sheet', 'drawing', 'guess', 'clear'] },
        note: str('Which photo or page, and what it shows'),
      },
    },
  },
  {
    name: 'get_object',
    description:
      'Everything about one or more objects: name, what it is, layer, center, size including height, height above the ' +
      'floor, weight (estimated when the library has none), what it is rated to carry, what it rests on or carries, ' +
      'what it clashes with in 3D, facing, color, text and font for labels, ' +
      'what it is grouped or linked with, and for drape and truss the joints at its ends and the run it belongs to.',
    inputSchema: { type: 'object', properties: { ids }, required: ['ids'] },
  },
  {
    name: 'get_selection',
    description:
      'What the user has selected in the window right now, described like get_object. Use it when the user says ' +
      '"this", "these" or "the selected ones".',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'select_objects',
    description:
      'Select objects in the window so the user sees which ones you mean (an empty list clears the selection). ' +
      'zoom: true also takes the user to them, the same as clicking an item in the Layers list: the plan, Front/Side ' +
      'or 3D view glides over and frames them, and a ring pulses round them. Use it to point things out.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { ...ids, description: 'Object ids; [] clears' },
        zoom: { type: 'boolean', description: 'Also take the user to them (center and frame in the current view)' },
      },
      required: ['ids'],
    },
  },
  {
    name: 'get_report',
    description:
      'Plan reports, read from the drawing: counts (equipment and furniture by name, the pull sheet), seating ' +
      '(chairs, tables, seats per table), load (weight and power by layer), cables (every run with its length), ' +
      'av (screens, projectors and sight lines), brief (the show brief: client, venue, dates, attendance) or ' +
      'allocation (what the plan needs against the gear the shop owns, with shortfalls).',
    inputSchema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['counts', 'seating', 'load', 'cables', 'av', 'brief', 'allocation'] } },
      required: ['kind'],
    },
  },
  {
    name: 'show_health',
    description:
      'Show health: what an old plan still gets wrong, read the way the 3D view reads it. ' +
      'Checks drape joined into lines, chairs facing their tables, nothing drawn twice, gear with a 3D model, LED walls, and steps that meet ' +
      'the stage. guesses lists items placed on a guess (evidence): tell the user about them. ' +
      'needsALook lists each problem with the ids to select (select_objects) and where it is.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'plan_check',
    description:
      'Plan check, the Check step: everything in the plan that needs a look, as one list. It compares the seats with the people expected, and joins ' +
      'check_space (clashes, overloaded supports) and show_health (lone drape, chairs facing away, items drawn twice, ' +
      'gear with no 3D model). Each row has the ids, where it is, and, when a safe fix exists, the exact tool call ' +
      'that fixes it (fix.tool with fix.args). Gear drawn on a stage and chairs tucked at tables are not problems. ' +
      'open: true opens the list in the window, which also outlines the items in red; open: false closes it.',
    inputSchema: {
      type: 'object',
      properties: {
        open: { type: 'boolean', description: 'Open (true) or close (false) the Plan check list in the window' },
      },
    },
  },
  {
    name: 'set_show_info',
    description:
      'Fill in the show brief that prints in the title block and drives the reports: show name, client, job number, ' +
      'venue, room, dates, contacts and target attendance. Give only the fields to change.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('Show name'),
        client: { type: 'string' },
        jobNumber: { type: 'string' },
        venue: { type: 'string' },
        roomName: { type: 'string' },
        address: { type: 'string' },
        eventStart: str('YYYY-MM-DD'),
        eventEnd: str('YYYY-MM-DD'),
        loadIn: str('YYYY-MM-DD or a full date and time'),
        loadOut: str('YYYY-MM-DD or a full date and time'),
        venueContact: { type: 'string' },
        productionContact: { type: 'string' },
        targetAttendance: num('People expected'),
        sheetNote: str('Line for this issue on the printed title block, e.g. "For approval"'),
        drawnBy: str('Who drew it, on the title block (default: Settings, print, drawnBy)'),
        revision: str('Revision of this plan, e.g. "B"'),
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'list_layers',
    description:
      'The production layers (Architecture, Staging, Seating, Video, Lighting, Rigging, Audio, Power & data, Drape, ' +
      'Catering, Annotation) with how many objects each holds and whether each is shown, locked and printed. ' +
      'Objects land on a layer by what they are: a projector is Video, a chair is Seating.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'set_layer',
    description:
      'Show, hide, lock, unlock, or leave off printed sheets one layer (id from list_layers), like the eye, lock and ' +
      'printer buttons in the Layers panel. only: true shows that layer alone; layer "all" with visible: true shows every layer again. ' +
      'Locked layers stay drawn but cannot be clicked by the user; your tools can still edit them.',
    inputSchema: {
      type: 'object',
      properties: {
        layer: str('Layer id from list_layers, or "all"'),
        visible: { type: 'boolean' },
        locked: { type: 'boolean' },
        printed: { type: 'boolean' },
        only: { type: 'boolean', description: 'Hide every other layer' },
      },
      required: ['layer'],
    },
  },
  {
    name: 'set_object_state',
    description:
      'Hide or lock single objects, like the eye and lock on an item in the Layers panel. Hidden objects are not drawn; ' +
      'locked ones cannot be clicked by the user. This is a view setting for this window, not an edit to the file.',
    inputSchema: {
      type: 'object',
      properties: { ids, hidden: { type: 'boolean' }, locked: { type: 'boolean' } },
      required: ['ids'],
    },
  },
  {
    name: 'set_view',
    description:
      'Change how the plan is shown, without changing the drawing: fit the room, turn the top view (0/90/180/270), ' +
      'switch between the Top plan, the Front and Side elevations and the 3D view (mode), aim the 3D camera ' +
      '(camera: fit, front, top, left, right; turnDeg orbits; zoom 2 = twice as close), choose how 3D walls show ' +
      '(walls3d: auto drops the walls between you and the room, up, low), and turn Present mode on or off (present: ' +
      'plan only, no toolbars, for showing a client). Your coordinates stay the same in every view. Use ' +
      'get_plan_image with view to look at the result. interfaceSize sets how big text and buttons are, like Settings → ' +
      'Interface size: "auto" fits the display, or 90, 100, 110, 125, 140 percent. Change it only when the user asks. ' +
      'graphics is Settings → Graphics: "fast" keeps 3D smooth on built-in graphics (older Intel Macs) with lighter ' +
      'models for gear repeated many times, such as a room of chairs; "high" is ' +
      'sharpest, "auto" picks for this computer. The reply says what it comes to (graphicsNow) and the chip. Use it ' +
      'when the user says the app or 3D is slow or laggy. To match a site photo, place the camera where the ' +
      'photographer stood: xFt/yFt (feet from the top-left of the room), heightFt (eye height: standing 5.5, a lift ' +
      '20-30), what they aimed at (lookAtXFt/lookAtYFt/lookAtHeightFt, or turnDeg clockwise from the top of the plan ' +
      'and tiltDeg up; neither: the stage) and the lens (lensMm, 35 mm-equivalent: iPhone main 26, the default; or ' +
      'fovDeg). The reply\'s photoCamera reads the spot back.',
    inputSchema: {
      type: 'object',
      properties: {
        fit: { type: 'boolean' },
        rotationDeg: num('Top view turn, clockwise: 0, 90, 180 or 270'),
        mode: { type: 'string', enum: ['top', 'front', 'side', '3d'], description: 'Which view the window shows' },
        camera: { type: 'string', enum: ['fit', 'front', 'top', 'left', 'right'], description: '3D only: where the camera looks from' },
        turnDeg: num('3D only: orbit the camera this many degrees (positive turns left). With xFt/yFt: the way the camera faces, clockwise (0 = top of the plan, 90 = right)'),
        zoom: num('3D only: move closer (2 = twice as close) or further away (0.5)'),
        walls3d: { type: 'string', enum: ['auto', 'up', 'low'], description: '3D only: how walls are drawn' },
        xFt: num('Photo camera: where it stands, feet from the left of the room'),
        yFt: num('Photo camera: where it stands, feet from the top of the room'),
        heightFt: num('Photo camera: eye height in feet (default 5.5; lift 20-30)'),
        lookAtXFt: num('Photo camera: point it looks at, feet from the left'),
        lookAtYFt: num('Photo camera: point it looks at, feet from the top'),
        lookAtHeightFt: num('Photo camera: height of that point in feet (default 4)'),
        tiltDeg: num('Photo camera: tilt up from level, degrees (negative looks down), with turnDeg'),
        lensMm: num('Photo camera: lens, 35 mm-equivalent focal length (default 26, iPhone main)'),
        fovDeg: num('Photo camera: vertical field of view in degrees, instead of lensMm'),
        present: { type: 'boolean', description: 'true for Present mode (no toolbars), false to leave it' },
        interfaceSize: {
          description: 'Interface size: "auto" or a percent (90, 100, 110, 125, 140)',
          anyOf: [{ type: 'string', enum: ['auto'] }, { type: 'number', enum: [90, 100, 110, 125, 140] }],
        },
        graphics: { type: 'string', enum: ['auto', 'high', 'fast'], description: 'Graphics quality, like Settings → Graphics' },
      },
    },
  },
  {
    name: 'seat_view',
    description:
      'Seat view, for showing a client what a guest sees: the 3D view opens and the camera sits in a chair at seated ' +
      'eye height, turned to the stage. action "sit" takes a chair id (from get_plan), a seat number (1 = front row, ' +
      'left as the audience sees it) or xFt/yFt (the nearest chair). "next"/"previous" step seat by seat, row by row. ' +
      '"pick" asks the user to click a chair, "exit" goes back to the overview, "status" reports without changing ' +
      'anything. "measure" pins a red measurement on screen between two objects (ids: the clear gap) or two points ' +
      '(points: [{xFt, yFt}, {xFt, yFt}]); "clear" removes them. Good for answering "how far is it from here to ' +
      'there?" in a meeting. distances: true draws and returns the distances from the seat to each screen (eye to ' +
      'the middle of the picture), to the stage edge and to any selected objects; outside seat view, the clear gaps ' +
      'between the selected objects in turn. show picks which of those. turnRightDeg/turnUpDeg turn the eye. "rate" ' +
      'colors every chair good/fair/poor by its view of the screens (distance in picture heights, angle off the screen, ' +
      'gear in the way; with no screens, the stage) and returns the counts, the current seat\'s rating and the worst ' +
      'seats with reasons; "worst" sits in the worst one. ratings: false turns the colors off. edit: true turns on ' +
      'Move so the user can drag selected items from the seat (a click on a chair then selects it; double-click sits); ' +
      'you move items with move_objects as usual and the seat stays (the eye follows if its own chair moves). ' +
      'textTool: true lets the user click a spot and type a label; add_label adds one yourself, and plan labels inside ' +
      'the room show as tags in 3D.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['sit', 'next', 'previous', 'pick', 'exit', 'status', 'measure', 'clear', 'rate', 'worst'] },
        ratings: { type: 'boolean', description: 'Turn seat ratings on or off' },
        edit: { type: 'boolean', description: 'Turn Move on or off: the user drags selected items from the seat' },
        textTool: { type: 'boolean', description: 'Turn the Text tool on or off: the user clicks a spot and types' },
        ids: { type: 'array', items: { type: 'number' }, description: 'measure: two object ids' },
        points: {
          type: 'array',
          items: { type: 'object', properties: { xFt: { type: 'number' }, yFt: { type: 'number' } } },
          description: 'measure: two points, feet from the top-left of the room',
        },
        show: {
          type: 'object',
          description: 'Which distances the distances toggle draws',
          properties: { screens: { type: 'boolean' }, stage: { type: 'boolean' }, selected: { type: 'boolean' } },
        },
        id: num('Chair id to sit in'),
        seat: num('Seat number, from 1, in seat order'),
        xFt: num('Sit in the chair nearest this point (feet from the top-left of the room)'),
        yFt: num('Sit in the chair nearest this point (feet from the top-left of the room)'),
        distances: { type: 'boolean', description: 'Show distances (and return them)' },
        turnRightDeg: num('Turn the eye right (negative: left), degrees'),
        turnUpDeg: num('Tilt the eye up (negative: down), degrees'),
      },
      required: ['action'],
    },
  },
  {
    name: 'floors',
    description:
      'Floors (levels) for multi-level venues: a balcony, a mezzanine, a raised or sunken area, or a whole second ' +
      'storey. A plan starts with one floor. "list" returns the floors (heightFt above the main floor, ceilingFt, ' +
      'area), the active one, and every item on another floor or linking two. "add" makes a floor (name, heightFt; ' +
      'the first add also makes "Floor 1" at 0) and switches to it; new items land on the active floor. "update" ' +
      'renames or moves one (floor, name, heightFt, ceilingFt, area: part of the room only, wholeRoom: true resets ' +
      'it); stairs to it are drawn again for a new height. "remove" deletes a floor and the stairs and elevators to it (its items ' +
      'move to the main floor, or go too with deleteItems: true). "switch" shows and edits a floor; the ' +
      'others fade. "move_items" puts ids on a floor. "add_stairs" / "add_elevator" draw a staircase (7 in risers, ' +
      '11 in treads, length from the height difference) or elevator linking from and to, at xFt/yFt, turned ' +
      'rotationDeg like set_object (0: stairs climb toward +x, the right of the plan). "link" makes an item already drawn (id) a ' +
      'stair or elevator between from and to; unlink: true undoes that. Floors are named or numbered from 1, lowest first.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'update', 'remove', 'switch', 'move_items', 'add_stairs', 'add_elevator', 'link'],
        },
        floor: { type: 'string', description: 'Floor name, id or number ("1" = lowest)' },
        name: { type: 'string', description: 'add/update: floor name' },
        heightFt: num('add/update: floor height above the main floor, feet (negative for a sunken area)'),
        ceilingFt: num('update: clear height from this floor to its ceiling, feet'),
        area: {
          type: 'object',
          description: 'add/update: the floor covers only this part of the room (feet from the top-left)',
          properties: { xFt: { type: 'number' }, yFt: { type: 'number' }, widthFt: { type: 'number' }, depthFt: { type: 'number' } },
        },
        wholeRoom: { type: 'boolean', description: 'update: the floor covers the whole room again' },
        deleteItems: { type: 'boolean', description: 'remove: delete what stands on the floor too' },
        ids: { type: 'array', items: { type: 'number' }, description: 'move_items: object ids' },
        id: num('link: the object to link'),
        kind: { type: 'string', enum: ['stair', 'elevator'], description: 'link: what the object is' },
        from: { type: 'string', description: 'Lower floor for stairs/elevators (default: the main floor)' },
        to: { type: 'string', description: 'Upper floor (default: the next floor up)' },
        unlink: { type: 'boolean', description: 'link: make the object a plain item again' },
        xFt: num('add_stairs/add_elevator: center, feet from the top-left of the room'),
        yFt: num('add_stairs/add_elevator: center, feet from the top-left of the room'),
        widthFt: num('Stair width (default 4) or elevator width (default 7), feet'),
        lengthFt: num('Elevator depth (default 7), feet'),
        rotationDeg: num('Turn, degrees, as set_object turns'),
      },
      required: ['action'],
    },
  },
  {
    name: 'walk_3d',
    description:
      'Walk through the plan in the 3D view at standing eye height, for showing how guests get between floors. ' +
      '"start" stands on floor (default: the active one), at xFt/yFt when given. "walk_to" walks a straight line to ' +
      'xFt/yFt, climbing any stairs on the way; arrived: false means a wall, a drop or a floor edge stopped it. ' +
      '"ride" takes the elevator you stand in to floor. turnRightDeg/turnUpDeg turn the eye. "status" reports the ' +
      'floor, position, headingDeg clockwise from plan top, pitchDeg, elevator stops and stair and elevator waypoints in feet; "stop" goes back to the overview on the floor you reached.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'walk_to', 'ride', 'status', 'stop'] },
        floor: { type: 'string', description: 'start/ride: floor name, id or number' },
        xFt: num('Feet from the top-left of the room'),
        yFt: num('Feet from the top-left of the room'),
        turnRightDeg: num('Turn the eye right (negative: left), degrees'),
        turnUpDeg: num('Tilt the eye up (negative: down), degrees'),
      },
      required: ['action'],
    },
  },
  {
    name: 'export_3d',
    description:
      'Write a client handout from the 3D view, without any dialog. what: "picture" (PNG of the 3D view as it is now, ' +
      'measurements included), "video" (MP4, or WebM where MP4 is not available, gliding through saved views; views ' +
      'names them, default all; holdSeconds per view, default 2.5), or "ratings" (PDF: a top-down seat map in green, ' +
      'amber and red with the seats to check and why). path is the full file path; ask the user where if they did not say.',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['picture', 'video', 'ratings'] },
        path: { type: 'string' },
        views: { type: 'array', items: { type: 'string' }, description: 'video: saved view names or ids, in order' },
        holdSeconds: num('video: seconds to hold on each view'),
      },
      required: ['what', 'path'],
    },
  },
  {
    name: 'export_room_app',
    description:
      "Write the show folder the Room App opens (it plays live video on the plan's screens in a 3D room): show.json with every " +
      'LED wall, projection screen and monitor (its place, size and pixels) and room.glb, the 3D room. No dialog. Give path, the ' +
      'full path of the folder to write, or open: true to send it to the Room App on this Mac and open it there (what Present ' +
      'does; needs Room App 0.3 or newer, and changes the show the user sees there, so do it when they ask). Call it with preview: true first: it lists the screens and writes nothing. pixelsFrom ' +
      '"guess" means the plan does not know the pixels, so ask the user or read their spec sheet and give them in screens ' +
      '(final: false when they are a stand-in). stretchedPercent means the wall is not the shape of its pixels: check both. ' +
      'Desk monitors start left out. The show and its screens keep their ids when they are renamed or moved, so exporting again ' +
      'updates the same show. A copy of the plan (save_plan with a path) is a new show there.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Folder to write, e.g. /Users/name/Desktop/My Show Room App' },
        preview: { type: 'boolean', description: 'true: list the screens only' },
        screens: {
          type: 'array',
          description: 'Changes to screens; the rest go as they are',
          items: {
            type: 'object',
            properties: {
              screen: { type: 'string', description: 'Its id or name from the preview' },
              objectId: { type: 'number', description: 'Or the id of the item on the plan' },
              pixels: { type: 'array', items: { type: 'number' }, description: '[wide, high]; kept with the plan' },
              final: { type: 'boolean', description: 'false: these pixels are not final, and the Room App says so; true: they are' },
              include: { type: 'boolean' },
            },
          },
        },
        open: { type: 'boolean', description: 'true: open it in the Room App instead of writing to path' },
        room3d: { type: 'boolean', description: 'false: leave out room.glb' },
        stageEnd: { type: 'string', enum: ['top', 'bottom', 'left', 'right'], description: 'Side of the plan the stage is at, if the preview has it wrong' },
      },
    },
  },
  {
    name: 'list_views',
    description:
      'Saved 3D views kept with the plan (named camera angles such as "From FOH" or "CEO table"), in order. fromSeat is ' +
      'the chair id when the view was saved sitting in a chair.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'save_view',
    description:
      'Save what the 3D view shows now as a named view (it opens 3D if needed). Sit first with seat_view to save the ' +
      'view from a chair. Undo removes it.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Name, e.g. "From FOH"; default "View N"' } } },
  },
  {
    name: 'go_to_view',
    description: 'Fly the 3D view to a saved view, by name or id (it opens 3D if needed). A view from a chair sits in it.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, id: { type: 'string' } } },
  },
  {
    name: 'delete_view',
    description: 'Delete a saved view, by name or id. Undo brings it back.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, id: { type: 'string' } } },
  },
  {
    name: 'group_objects',
    description: 'Group objects so they move, turn and copy together (like ⌘G). Returns the group in changes.',
    inputSchema: { type: 'object', properties: { ids }, required: ['ids'] },
  },
  {
    name: 'ungroup_objects',
    description: 'Break groups apart into their pieces (like ⇧⌘G). Give the group ids.',
    inputSchema: { type: 'object', properties: { ids }, required: ['ids'] },
  },
  {
    name: 'align_objects',
    description:
      'Line up or evenly space objects, as the Align buttons do. left/center/right align across, top/middle/bottom ' +
      'align up and down the screen; distribute-horizontal/vertical spaces three or more evenly between the outer two. ' +
      'A table lines up by its own edges and brings its chairs.',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        mode: {
          type: 'string',
          enum: [
            'left',
            'center',
            'right',
            'top',
            'middle',
            'bottom',
            'distribute-horizontal',
            'distribute-vertical',
          ],
        },
      },
      required: ['ids', 'mode'],
    },
  },
  {
    name: 'flip_objects',
    description: 'Mirror objects left-to-right (horizontal) or top-to-bottom (vertical), about the middle of the selection, so an arrangement comes out reversed. each: true mirrors every object where it stands. Tables bring their chairs.',
    inputSchema: {
      type: 'object',
      properties: { ids, axis: { type: 'string', enum: ['horizontal', 'vertical'] }, each: { type: 'boolean' } },
      required: ['ids', 'axis'],
    },
  },
  {
    name: 'set_stacking',
    description: 'Draw objects on top of everything else (front) or underneath (back).',
    inputSchema: {
      type: 'object',
      properties: { ids, order: { type: 'string', enum: ['front', 'back'] } },
      required: ['ids', 'order'],
    },
  },
  {
    name: 'set_color',
    description: 'Change the line color of objects, e.g. "#d00000" for red. Use for color-coding zones or departments.',
    inputSchema: {
      type: 'object',
      properties: { ids, color: str('#rrggbb') },
      required: ['ids', 'color'],
    },
  },
  {
    name: 'set_wall_distance',
    description:
      'Move objects so each has a set gap between its near edge and the nearest wall, optionally turning ' +
      'each to face away from that wall. mode "group" moves them together and keeps their arrangement.',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        distanceFt: num('Gap between the object and the wall, in feet'),
        faceWall: { type: 'boolean', description: 'Turn each to face into the room' },
        mode: { type: 'string', enum: ['each', 'group'], description: 'Default each' },
      },
      required: ['ids', 'distanceFt'],
    },
  },
  {
    name: 'add_section',
    description:
      'Add the next section to a run of pipe and drape or truss, locked onto the free joint at the end of the section ' +
      'you name, like right-click → Add next drape section. turnDeg swings the new section about that joint ' +
      '(e.g. 90 for a corner). Repeat on the returned id to build a long run. The first section added to a lone piece goes ' +
      'to the side with more room unless toward says which way; the reply gives where the run ends and warns when it leaves the room.',
    inputSchema: {
      type: 'object',
      properties: {
        id: num('A drape or truss section id (get_object shows its joints)'),
        count: num('How many sections to add in a straight line (default 1, at most 40)'),
        turnDeg: num('Swing the first new section about the joint, clockwise degrees'),
        toward: { type: 'string', enum: ['left', 'right', 'up', 'down'], description: 'Which way on screen the run goes (optional)' },
      },
      required: ['id'],
    },
  },
  {
    name: 'draw_arc',
    description:
      'Draw a curved line from one point to another through a third point (all in feet), e.g. a curved stage front ' +
      'or a rounded wall.',
    inputSchema: {
      type: 'object',
      properties: {
        x1Ft: { type: 'number' },
        y1Ft: { type: 'number' },
        x2Ft: { type: 'number' },
        y2Ft: { type: 'number' },
        throughXFt: { type: 'number' },
        throughYFt: { type: 'number' },
      },
      required: ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft', 'throughXFt', 'throughYFt'],
    },
  },
  {
    name: 'add_columns',
    description:
      'Add building columns: one at xFt/yFt, or a grid of columns × rows starting there with spacing between centers.',
    inputSchema: {
      type: 'object',
      properties: {
        xFt: num('Center of the (first) column'),
        yFt: num('Center of the (first) column'),
        shape: { type: 'string', enum: ['round', 'rectangle', 'polygon'], description: 'Default rectangle' },
        widthFt: num('Width, or diameter for round (default 2)'),
        depthFt: num('Rectangle depth (default = width)'),
        columns: num('Grid: columns across (default 1)'),
        rows: num('Grid: rows down (default 1)'),
        spacingXFt: num('Grid: center to center across'),
        spacingYFt: num('Grid: center to center down'),
      },
      required: ['xFt', 'yFt'],
    },
  },
  {
    name: 'dimension_room',
    description: 'Dimension the room walls automatically, the way New Plan does. corners: true dimensions every wall.',
    inputSchema: { type: 'object', properties: { corners: { type: 'boolean' } } },
  },
  {
    name: 'set_table_seats',
    description:
      'Re-seat tables: put this many chairs around each table id (removes their old chairs), like Seats per table.',
    inputSchema: {
      type: 'object',
      properties: {
        tableIds: ids,
        seats: num('Chairs per table'),
        chair: str('Chair name from search_library (default: the chair already used)'),
      },
      required: ['tableIds', 'seats'],
    },
  },
  {
    name: 'number_tables',
    description: 'Number tables 1, 2, 3… with labels. order says which way the numbers run: left-right (default) goes along each row from the top row down, ' +
      'right-left the same from the right; top-bottom goes down each column from the left column, bottom-top up each column.',
    inputSchema: {
      type: 'object',
      properties: {
        tableIds: ids,
        start: num('First number (default 1)'),
        order: { type: 'string', enum: ['left-right', 'top-bottom', 'right-left', 'bottom-top'] },
      },
      required: ['tableIds'],
    },
  },
  {
    name: 'calculate_projection',
    description:
      'The Lens and Screen calculators, without drawing anything. Give the screen size (or the farthest seat to size ' +
      'it for), optionally a projector from the list; returns the image size, recommended stock screen, throw distance ' +
      'range for each of that projector\'s lenses, brightness, and sight-line warnings. Call with no arguments to list projectors.',
    inputSchema: {
      type: 'object',
      properties: {
        aspect: { type: 'string', enum: ['16:9', '16:10', '4:3', '1.85:1', '2.39:1', '1:1'], description: 'Default 16:9' },
        screenWidthFt: num('Image width'),
        screenHeightFt: num('Image height (instead of width)'),
        farthestSeatFt: num('Distance from screen to the last row; sizes the screen if no width is given'),
        closestSeatFt: num('Distance from screen to the first row'),
        bottomFt: num('Bottom of the image above the floor (default 5)'),
        ceilingFt: num('Clear ceiling height'),
        rule: { type: 'string', enum: ['rule-4', 'rule-6', 'rule-8', 'discas-bdm', 'discas-adm'], description: 'Viewing rule (default rule-6)' },
        projector: str('Projector name or id from the list'),
        throwRatio: num('A custom lens throw ratio instead of a projector'),
      },
    },
  },
  {
    name: 'place_projector',
    description:
      'Place a projector at the right throw distance in front of a screen, with a throw dimension, as the Lens ' +
      'calculator\'s Place button does. Give screenId to use a screen already on the plan, or a screen size to add one ' +
      'at the front. throwFt is lens to screen.',
    inputSchema: {
      type: 'object',
      properties: {
        screenId: num('A screen already on the plan'),
        screenWidthFt: num('Image width when adding a new screen'),
        screenHeightFt: num('Image height when adding a new screen'),
        throwFt: num('Lens to screen distance'),
        projector: str('Projector name (default "Projector")'),
      },
      required: ['throwFt'],
    },
  },
  {
    name: 'add_led_wall',
    description:
      'Build an LED video wall from panels, columns × rows, centered at xFt/yFt (the middle of the line between its ends), ' +
      'with its build list, pixels and power. It stands up: the plan shows a thin band with a tick at each column, and 3D ' +
      'and Front/Side show its real height, a lit face and 12in silver box-truss towers behind it (about every 8 ft). ' +
      'rotationDeg turns it (clockwise; 0 runs left to right, facing the top of the plan). curveDeg bends it end to end as ' +
      'ONE continuous piece (positive wraps the ends toward the audience; the name gets "Curved 40°"). wings adds SL and SR ' +
      'wings that stand IN FRONT of this wall\'s edges, overlapping them (overlapFt, default 1) with a walk-on gap behind ' +
      '(walkGapFt, default 3) so people can walk onto the stage; never butt LED walls side by side. ' +
      'To follow a drawing, give the two ends (x1Ft, y1Ft, x2Ft, y2Ft) and rows instead of xFt, yFt, columns and ' +
      'rotationDeg: columns come from the length, and the picture side is on your left going from end 1 to end 2. ' +
      'A side wall in two pieces (straight, then curved) shares its end point; name both for their side ("SL LED Wall", "SL LED Wing"). ' +
      'elevationFt raises its bottom (2 to stand on a 24in stage). panel is p2.3-500, p2.6-500, p2.6-500x1000, ' +
      'p3.9-500, p3.9-500x1000, p4.8-500x1000, p6-500x1000, p1.9-16x9 or p2.5-16x9 (or just the pitch, e.g. "2.6mm"). ' +
      'A wall asked for by its picture ("a 1920 by 1080 LED wall"): give pixels "1920x1080" instead of columns and rows, ' +
      'and leave panel out for an exact fit (8 × 8 of the 2.5mm 16:9 panel, 15.7 × 8.9 ft).',
    inputSchema: {
      type: 'object',
      properties: {
        xFt: num('Center of the wall (the middle of the line between its two ends)'),
        yFt: num('Center of the wall'),
        x1Ft: num('End 1 of the wall, instead of xFt/yFt'),
        y1Ft: num('End 1 of the wall'),
        x2Ft: num('End 2 of the wall'),
        y2Ft: num('End 2 of the wall'),
        panel: str('Panel type (default p2.5-16x9 with pixels)'),
        columns: num('Panels across'),
        rows: num('Panels down'),
        pixels: str('Picture size instead of columns and rows, e.g. "1920x1080"'),
        name: str('Label for the wall, e.g. "Center LED Wall"'),
        rotationDeg: num('Clockwise turn (optional)'),
        curveDeg: num('Bend end to end in degrees, one continuous piece (optional)'),
        wings: {
          type: 'object',
          description: 'SL and SR wings in front of this wall\'s edges (optional)',
          properties: {
            columns: num('Panels across each wing'),
            rows: num('Panels down (default: same as this wall)'),
            curveDeg: num('Bend of each wing in degrees (default 0; positive wraps toward the audience)'),
            overlapFt: num('How far each wing runs past this wall\'s edge, in front of it (default 1)'),
            walkGapFt: num('Gap behind each wing to walk onto the stage (default 3)'),
            angleDeg: num('Toe each wing in toward the audience by this much (default 0)'),
          },
          required: ['columns'],
        },
        elevationFt: num('Height of the bottom edge above the floor (optional)'),
        replaceId: num('Build in place of this LED wall, where it stands (no xFt/yFt). The id of any part takes the center wall and both wings together, so give wings again to keep them'),
      },
    },
  },
  {
    name: 'add_perimeter_pipe',
    description:
      'Fly a perimeter (side-wall) lighting pipe: schedule 40 pipe along a wall near the ceiling, dressed with a tie-on ' +
      'valance, with lights hung evenly under it. Give wall (it runs along that wall, offsetFt in from it, centered, ' +
      'the wall\'s length less a little clearance unless lengthFt/startFt say) or the ends x1Ft, y1Ft, x2Ft, y2Ft. ' +
      'heightFt is the pipe\'s trim (default 1.5 ft under the ceiling, 16 ft when the ceiling is unknown). The run is one ' +
      'item; the reply gives its id, the 10 ft valance pieces it needs, the cable picks, the weight and a planning rating.',
    inputSchema: {
      type: 'object',
      properties: {
        wall: { type: 'string', enum: ['left', 'right', 'top', 'bottom'], description: 'Run along this wall of the room' },
        x1Ft: num('Instead of wall: one end of the pipe'),
        y1Ft: num('Instead of wall: one end of the pipe'),
        x2Ft: num('Instead of wall: the other end'),
        y2Ft: num('Instead of wall: the other end'),
        offsetFt: num('How far in from the wall (default 1.5)'),
        lengthFt: num('Length of the run (default: the wall\'s length less clearance at each end)'),
        startFt: num('Where the run starts along the wall: from the top for left/right, from the left for top/bottom (default: centered)'),
        heightFt: num('Trim: height of the pipe above the floor'),
        valanceFt: num('Valance drop in feet, usually 3 or 1 (default 3; 0 for none)'),
        valanceColor: { type: 'string', enum: ['white', 'black'], description: 'Default white' },
        fixture: str('Light to hang under it: a library name from search_library (optional)'),
        fixtureCount: num('How many lights, spread evenly'),
        fixtureSpacingFt: num('Or center to center spacing (default 10)'),
        name: str('Name for the pipe (default "Perimeter Pipe 40\' White Valance 3\'")'),
      },
    },
  },
  {
    name: 'export_plan',
    description:
      'Write the plan to a file without any dialog: pdf (the printed sheet with title block), svg, dxf (for CAD), ' +
      'png (a picture), csv (the item schedule with positions), pull-sheet (CSV of gear to pull, against the stock ' +
      'owned), pull-sheet-pdf (the pull sheet in the company layout: job header, QTY / S-QTY to sub-rent, departments, ' +
      'weight +30%), crew-packet (one PDF: cover, show info, plan, Front/Side, signal flow, patch list, pull sheet; ' +
      'sections picks parts; show info comes from set_show_info), hang-plot (CSV of flown items with heights and weights) or report (Markdown: room, seating, gear, ' +
      'load, sight lines). Layers that are hidden or left off printing are left out of pictures. ' +
      'path is the full file path to write; ask the user where if they did not say.',
    inputSchema: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          enum: ['pdf', 'svg', 'dxf', 'png', 'csv', 'pull-sheet', 'pull-sheet-pdf', 'crew-packet', 'hang-plot', 'report'],
        },
        sections: {
          type: 'array',
          items: { type: 'string', enum: ['cover', 'info', 'plan', 'elevations', 'signal-flow', 'patch', 'pull-sheet'] },
          description: 'crew-packet: only these parts (default all that have content)',
        },
        company: str('pull-sheet-pdf / crew-packet: company name for the header (remembered)'),
        path: str('Full path of the file to write; the extension is added if missing'),
        scale: str('pdf/svg: drawing scale, e.g. "1/8" (1/8in = 1ft), "1/4", "1/16", "fit", or "largest" (the biggest standard scale that shows the whole plan; turns the sheet if that helps)'),
        paper: str('pdf/svg: Letter, Legal, Tabloid, ARCH C, ARCH D, A4, A3 … (default: the plan\'s print setting)'),
        landscape: { type: 'boolean' },
      },
      required: ['format', 'path'],
    },
  },
  {
    name: 'set_elevation',
    description:
      'Set how high objects sit above the floor: a flown projector, a hung speaker, truss at trim height, a screen ' +
      'raised on its legs. Front/Side views and 3D draw them at that height and get_object reports it as ' +
      'elevationFt. A height at or above the ceiling is refused. heightFt null puts an object back at its usual height.',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        heightFt: { type: ['number', 'null'], description: 'Height of the bottom of the object above the floor, in feet' },
      },
      required: ['ids', 'heightFt'],
    },
  },
  {
    name: 'stage_sets',
    description:
      'Things that come on and off stage between sets: water tables for the panel, a lectern for the keynote. assign says ' +
      'which sets items are there for (no sets: always there). If a piece waits in the wings when it is off, draw it in ' +
      'both spots and give each spot its own sets: counts and the pull sheet check take it once. show hides what is not ' +
      'in a set on the plan and in 3D, to check or picture it ("all" brings everything back). Items never on together do ' +
      'not count as clashes. rename and remove change a set\'s name or drop it.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'assign', 'show', 'rename', 'remove'] },
        ids: { ...ids, description: 'assign: placed items' },
        sets: { type: 'array', items: { type: 'string' }, description: 'assign: set names, e.g. ["Panel"]; [] for always there' },
        add: { type: 'boolean', description: 'assign: add to the sets they already have' },
        set: str('show, rename, remove: the set; show also takes "all"'),
        to: str('rename: the new name'),
      },
      required: ['action'],
    },
  },
  {
    name: 'check_space',
    description:
      'Check the plan in 3D: objects that clash (their footprints overlap AND their heights overlap: a speaker inside a ' +
      'stage deck, a projector hung through truss), and loads: what each stage deck, lift, truss, stand, table or drape ' +
      'carries against its maker\'s rating: Genie SLA-5/10 1,000 lb, SLA-15/20 800 lb, SLA-25 and ST-25 650 lb (an ' +
      'unnamed Genie lift counts as 650), Sumner by model, scissor lift 500 lb, stage deck 150 lb per square foot, tripod ' +
      'stand 150 lb, truss runs by span from the F34 / F33 / 20.5 in load tables (a lift under a truss carries its share ' +
      'of everything hung on the run; chain hoists placed on the run split it into bays, each checked on its own span), drape carries fabric only. Weights come from the library, or a typical weight ' +
      'marked estimated. Give ids to check ' +
      'just those. Run it after placing gear in the air or on other gear, and tell the user about anything over.',
    inputSchema: {
      type: 'object',
      properties: { ids, set: str('Only what is there for this stage set (stage_sets)'), limit: num('Most clashes to list (default 100)') },
    },
  },
  {
    name: 'clear_plan',
    description:
      'Take a whole kind of thing off the plan in one step: what "seating" (tables and chairs), "gear" (placed ' +
      'equipment), "all" (seating and gear) or "stage" (the deck built with add_stage). The room, walls and labels ' +
      'stay. The user can Undo it.',
    inputSchema: {
      type: 'object',
      properties: { what: { type: 'string', enum: ['seating', 'gear', 'all', 'stage'] } },
      required: ['what'],
    },
  },
  {
    name: 'patch_list',
    description:
      'Cable mode\'s patch list: which cable runs from which output to which input (the H2R Gear "Patches" columns: ' +
      'Cable type, Cable label, Cable length, From item, Output, To item, Input). Each cable is matched to gear placed ' +
      'on the plan by name, gets a length (typed, a linked drawn cable run, or estimated from where the two ends sit) ' +
      'and the stock cable to pull from the shop inventory (e.g. "SDI HD- 50\'"); those cables are counted on the pull ' +
      'sheet. action "list" (filter text optional) shows cables with ids, lengths and pull names; "add" {cables}; ' +
      '"update" {id, and any of type, label, lengthFt (0 clears), fromItem, fromPort, toItem, toPort, fromObjectId / ' +
      'toObjectId to pin an end to a placed object, runId to take the length of a drawn cable run}; "remove" {ids}; ' +
      '"clear" (ask first); "import" {csv text or path, mode add|replace}; "export" {path} writes a CSV (without path it ' +
      'returns the CSV text); "pull" lists stock cables to pull by type and length; "devices" lists every device with ' +
      'its ports (seen in the list plus suggestions for common gear) and plan link; "set_device" {name, planName ' +
      '(the placed item that stands for it), objectId (that one piece, when several share the name), zone (area like FOH), inputs, outputs}; "set_measure" {measure} picks how plan lengths are measured; "show" opens Cable mode in the window.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'update', 'remove', 'clear', 'import', 'export', 'pull', 'devices', 'set_device', 'set_measure', 'show'],
        },
        filter: str('list: only cables whose type, devices or ports contain this text'),
        cables: {
          type: 'array',
          description: 'add: up to 500 cables',
          items: {
            type: 'object',
            properties: {
              type: str('HDMI, SDI, Ethernet, Fiber, XLR, DMX, NL4, DisplayPort, USB, Power or your own'),
              label: str('Cable label, e.g. "V1"'),
              lengthFt: num('Typed length in feet; leave out to take it from the plan'),
              fromItem: str('Source device name, e.g. "ATEM 2 M/E Constellation HD"'),
              fromPort: str('Output, e.g. "AUX 1"'),
              toItem: str('Destination device name'),
              toPort: str('Input, e.g. "SDI"'),
            },
            required: ['type', 'fromItem', 'toItem'],
          },
        },
        id: str('update: cable id from list'),
        ids: { type: 'array', items: { type: 'string' }, description: 'remove: cable ids from list' },
        type: str('update: cable type'),
        label: str('update: cable label'),
        lengthFt: num('update: typed length in feet, 0 clears it'),
        fromItem: str('update: source device'),
        fromPort: str('update: output'),
        toItem: str('update: destination device'),
        toPort: str('update: input'),
        fromObjectId: num('update: pin the source end to this placed object (id from get_plan)'),
        toObjectId: num('update: pin the destination end to this placed object'),
        runId: num('update: a drawn cable run (id from get_plan) whose length this cable takes; 0 unlinks'),
        csv: str('import: the CSV text (comma, tab or semicolon separated)'),
        path: str('import: a .csv file to read; export: where to write the CSV'),
        mode: { type: 'string', enum: ['add', 'replace'], description: 'import: add to the list (default) or replace it' },
        name: str('set_device: the device name as the patch list says it'),
        planName: str('set_device: the placed item name that stands for this device ("" to clear)'),
        objectId: num('set_device: the one placed object this device is (id from get_plan), when several share its name'),
        zone: str('set_device: area the device works in, e.g. "FOH" or "Video World"'),
        measure: {
          type: 'string',
          enum: ['route', 'direct'],
          description: 'set_measure: "route" measures along the runs Cable mode draws (default); "direct" uses the straight-line estimate',
        },
        inputs: { type: 'array', items: { type: 'string' }, description: 'set_device: extra input names' },
        outputs: { type: 'array', items: { type: 'string' }, description: 'set_device: extra output names' },
      },
      required: ['action'],
    },
  },
  {
    name: 'plan_versions',
    description:
      'Named snapshots of the open plan (File → Versions). action "list" shows them, "save" takes one now (do this ' +
      'before a big change so the user can go back), "restore" brings one back as an edit the user can Undo, ' +
      '"rename" renames one, "delete" removes one (ask the user first).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'save', 'restore', 'rename', 'delete'] },
        name: str('A name for the snapshot when saving or renaming, e.g. "Before AI rebuild"'),
        id: str('Version id from list, to restore, rename or delete'),
      },
      required: ['action'],
    },
  },
  {
    name: 'gear_list',
    description:
      'The Gear tab\'s gear list document (a show\'s pull list by department, with packages and prep ticks). ' +
      'action "status" shows departments and rows with ids; "new" starts a list; "open" {path} opens a saved ' +
      'list (.json); "import" {path} reads a pull sheet PDF into a list; "restore" brings back the last removed ' +
      'row; "undo" and "redo" step back and forward through the edits to the list; "link" ties the saved list to the open plan as one Show; "add-department" {name}; "add" ' +
      '{department, description, quantity, parentId for a package piece}; "update" {itemId, quantity, description, ' +
      'checked, remove}; "duplicate" {itemId}; "compare" checks it against the open plan (problems first, each with ' +
      'its reason: extra on plan, count differs, missing on plan; hangs × boxes count, so "Kiva II array x8" is 8 ' +
      'boxes); "compare" {path} checks a pull sheet PDF against the open plan in one call without opening it in the ' +
      'Gear tab; "match" is the short list of what to draw: ' +
      'gear the library has (with the name to place), close guesses, and gear it is missing, with cable, cases and hardware only counted; "save" saves it; ' +
      '"export-csv" {path} writes a CSV and "export-pdf" {path} a PDF to print, both without a dialog.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'new', 'open', 'import', 'add-department', 'add', 'update', 'duplicate', 'restore', 'undo', 'redo', 'compare', 'match', 'link', 'save', 'export-csv', 'export-pdf'],
        },
        listIndex: num('Which list in the document (default 0)'),
        department: str('Department name or id, for add'),
        name: str('Department name, for add-department'),
        description: str('Row text, e.g. "Shure ULXD2 handheld"'),
        quantity: num('How many'),
        parentId: str('add: put the row inside this package row'),
        itemId: str('Row id from status'),
        checked: { type: 'boolean', description: 'update: ticked off in prep' },
        remove: { type: 'boolean', description: 'update: delete the row (ask the user first)' },
        path: str('open: a gear list .json; import or compare: a pull sheet .pdf; export-csv, export-pdf: the file to write'),
      },
      required: ['action'],
    },
  },
  {
    name: 'scale_plan',
    description:
      'Rescale the whole plan so one dimension line reads its real length (for a plan or PDF drawn at the wrong ' +
      'scale). Everything scales together, the background image too. One Undo step.',
    inputSchema: {
      type: 'object',
      properties: { dimensionId: num('A dimension line id from get_plan'), lengthFt: num('Its real length in feet') },
      required: ['dimensionId', 'lengthFt'],
    },
  },
  {
    name: 'seating_presets',
    description: 'Saved seating banks (Seating panel presets): action "list" shows them, "delete" {id} removes one (ask first).',
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string', enum: ['list', 'delete'] }, id: str('Preset id from list') },
      required: ['action'],
    },
  },
  {
    name: 'stacks',
    description:
      'Link objects so they move together: "attach" puts childId on parentId (a monitor on a table, a speaker on ' +
      'a deck), "attach-stairs" joins stairs (childId) to a stage (parentId), "detach" unlinks ids.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['attach', 'attach-stairs', 'detach'] },
        parentId: num('Object id of the stage or the item underneath'),
        childId: num('Object id of the stairs or the item on top'),
        ids,
      },
      required: ['action'],
    },
  },
  {
    name: 'schedule_field',
    description:
      'Fill a field on one placed item\'s schedule row (what the CSV schedule and Vectorworks worksheets read): ' +
      'purpose, channel, circuit, weight, power or notes.',
    inputSchema: {
      type: 'object',
      properties: { id: num('Object id from get_plan'), field: { type: 'string', enum: ['purpose', 'channel', 'circuit', 'weight', 'power', 'notes'] }, value: str('Value; empty clears it') },
      required: ['id', 'field'],
    },
  },
  {
    name: 'fix_show',
    description:
      'Fix this show (Plan menu): finds items drawn twice on the same spot in old Room Viewer plans, which ' +
      'double-count gear and seats; consoles, chairs and lecterns drawn backwards by VenueDraft 1.4.10 or older; ' +
      'and steps that climb away from the stage. apply false (default) lists them; apply true removes the later ' +
      'copies, turns the backward drawings round (their rotationDeg was right and stays) and turns the steps half round ' +
      'where they stand, all in the open plan as one undo step. No file is written until save_plan; a new path there ' +
      'keeps the original as it was. stillNeedsALook counts what show_health lists for a person.',
    inputSchema: { type: 'object', properties: { apply: { type: 'boolean' } } },
  },
  {
    name: 'layout_kits',
    description:
      'Templates (layout kits): a whole room setup of stage, seating, gear, notes and an optional cable package (patch list) that can be dropped into any plan. ' +
      'action "list" shows them with their setup (Theater, Classroom, Banquet, General Session), counts and cables, and, when a plan is open, the suggested one for its brief and room; ' +
      '"apply" builds one into the open plan (fitted to the room; set replaceSeating / replaceGear to clear what is there first; its cables join the patch list unless include leaves out "cables"); ' +
      '"save" saves the open plan, with its patch list, as a template named name; "delete" moves one of the user\'s own templates (id) to the Trash (ask the user first).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'apply', 'save', 'delete'] },
        id: str('Template id from list, to apply or delete'),
        name: str('Name for the kit when saving'),
        replaceSeating: { type: 'boolean', description: 'apply: remove the plan\'s seating first' },
        replaceGear: { type: 'boolean', description: 'apply: remove the plan\'s gear first' },
        include: {
          type: 'array',
          items: { type: 'string', enum: ['stage', 'seating', 'gear', 'notes', 'cables'] },
          description: 'apply: only these parts of the template (default all; cables = its cable package)',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'edit_gear',
    description:
      'Change the user\'s gear inventory (the shop\'s own list, not the plan). action "add" adds a row by name and ' +
      'department, "update" changes name, department, size (widthIn/depthIn), notes or quantityOwned (what the ' +
      'shop owns; pull sheets count against it), "duplicate" copies a row as a variation, "remove" deletes a row ' +
      '(ask the user first), "restore" brings back the last removed row. Ids come from search_library.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'update', 'duplicate', 'remove', 'restore'] },
        id: str('Inventory id, for update, duplicate and remove'),
        name: str('Name, for add or update; for duplicate the copy\'s name'),
        department: str('Department, e.g. "Audio", "Lighting", "Staging"'),
        widthIn: { type: 'number', description: 'update: plan width in inches' },
        depthIn: { type: 'number', description: 'update: plan depth in inches' },
        notes: { type: 'string' },
        quantityOwned: { type: ['number', 'null'], description: 'update: how many the shop owns (null: not tracked)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'plan_folders',
    description:
      'The Plans page folders the user files shows in. action "list" shows folders and the plans in each, "create" ' +
      'makes one (parentId to nest it), "rename", "move" (parentId null for the top level), "remove" deletes a folder ' +
      '(plans stay on disk; ask first), "add-current" files the open plan in a folder, "remove-plan" takes a plan ' +
      'out of a folder (the file stays), "cleanup-missing" drops entries whose files are gone (id limits it to one folder).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'rename', 'move', 'remove', 'add-current', 'remove-plan', 'cleanup-missing'] },
        id: str('Folder id from list'),
        name: str('Folder name, for create or rename'),
        parentId: { type: ['string', 'null'], description: 'Parent folder id, for create or move' },
        path: str('remove-plan: the plan file path, as list shows it'),
      },
      required: ['action'],
    },
  },
  {
    name: 'get_settings',
    description:
      'Read the app\'s Settings: units, snapping, grid, sheet color, print defaults (scale, paper, drawn by), ' +
      'DXF export, default colors for measurements and screens, catalog and update checks, inventory ' +
      'and Stream Deck / Loupedeck options. Give section to read one part.',
    inputSchema: { type: 'object', properties: { section: str('One section, e.g. "drawing", "print", "colors"') } },
  },
  {
    name: 'set_settings',
    description:
      'Change Settings the way the Settings window does, e.g. {"drawing": {"units": "metric"}} or {"print": ' +
      '{"drawnBy": "Prince", "paper": "Tabloid"}}. Only the fields you give change; the window picks them up at ' +
      'once. Read get_settings first for the field names. The AI assistants section can only be changed by the user.',
    inputSchema: {
      type: 'object',
      properties: { patch: { type: 'object', description: 'Sections and the fields to change in each' } },
      required: ['patch'],
    },
  },
  {
    name: 'get_app_info',
    description:
      'Which VenueDraft version is running, what changed in recent releases (Help → What\'s New), and the features ' +
      'an assistant can use. Call it when the user asks about a new feature or whether they are up to date; ' +
      'checkForUpdate: true asks the update server now (the app shows the update prompt itself).',
    inputSchema: {
      type: 'object',
      properties: {
        releases: num('How many recent releases to describe (default 3)'),
        checkForUpdate: { type: 'boolean' },
      },
    },
  },
  {
    name: 'control_surfaces',
    description:
      'Stream Deck and Loupedeck buttons for VenueDraft. action "status" says what is installed, "install-stream-deck" ' +
      'installs the Stream Deck plugin, "save-loupedeck" saves the Loupedeck profile to Downloads, "save-profiles" ' +
      'saves every deck profile to Downloads, "loupedeck-layout" lists what each Loupedeck touch key (by page), knob and ' +
      'round button does. Every key has its own icon. Tell the user the steps the reply gives (they import the file).',
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string', enum: ['status', 'install-stream-deck', 'save-loupedeck', 'save-profiles', 'loupedeck-layout'] } },
      required: ['action'],
    },
  },
  {
    name: 'list_recent_plans',
    description: 'Plans the user opened recently, newest first, with full paths for open_plan.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'run_command',
    description:
      'Run any app command by id, exactly as the menu, ⌘K palette or a Stream Deck key does: switch panels ' +
      '(mode.place, mode.inspect, mode.setup, mode.draw, mode.none), arm a drawing tool (tool.line, tool.text…), toggle ' +
      'grid or snap (view.grid, view.snap), open the seating planner (seating.planner) and so on. Commands that open a ' +
      'dialog wait for the user. Prefer the dedicated tools for editing; use this to set up the window for the user.',
    inputSchema: {
      type: 'object',
      properties: { id: str('Command id; call with id "list" to see every command with its title') },
      required: ['id'],
    },
  },
  {
    name: 'run_steps',
    description:
      'Run several tool calls in one go, in order, e.g. place 12 items, label them and dimension the room. Each step is ' +
      '{tool, args}. Stops at the first failure unless keepGoing is true. Returns each step\'s result. Use it to save round ' +
      'trips; every step is still its own Undo.',
    inputSchema: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          maxItems: 100,
          items: {
            type: 'object',
            properties: { tool: { type: 'string' }, args: { type: 'object' } },
            required: ['tool'],
          },
        },
        keepGoing: { type: 'boolean' },
      },
      required: ['steps'],
    },
  },
  {
    name: 'help',
    description:
      'How to drive VenueDraft well: the coordinate system, which tool to use for which job, and a worked example of ' +
      'building a show. Read this once before a big job.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'save_plan',
    description:
      'Save the open plan to its file on disk. Give path to save a copy somewhere else (Save As), and the window then ' +
      'edits that copy. Save when the work the user asked for is done; you do not need them to press Save. Ask first only if ' +
      'the plan holds changes that may not be theirs to keep.',
    inputSchema: { type: 'object', properties: { path: str('Full path for Save As (optional), ending .vd (or .rv4 to keep it for Room Viewer)') } },
  },
  {
    name: 'discard_changes',
    description:
      'Drop every unsaved change in the open plan and go back to its last saved file. That includes changes the user made, ' +
      'so do it only when they ask. The drawing is kept as a version ("Before discarding changes") first. To take back only ' +
      'your last edits, use undo.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'rename_plan',
    description:
      'Rename a plan file where it is. Its data files, saved versions, plan folders and recent list follow, and an open plan ' +
      'stays open. Never rename plan files any other way: that leaves their data behind.',
    inputSchema: {
      type: 'object',
      properties: {
        name: str('New name, without a folder or file type'),
        path: str('Full path of the plan to rename (default: the open plan)'),
      },
      required: ['name'],
    },
  },
];

/** Tools that only look: an MCP client may run these without asking. */
export const READ_ONLY_TOOLS = new Set([
  'check_clearance',
  'list_inventory',
  'get_inventory_item',
  'get_plan',
  'get_plan_image',
  'match_photo',
  'measure_photos',
  'get_object',
  'get_selection',
  'get_report',
  'list_layers',
  'list_windows',
  'list_recent_plans',
  'search_library',
  'read_pdf_plan',
  'calculate_projection',
  'get_settings',
  'get_app_info',
  'check_space',
  'help',
]);

/** Tools that take work away (the user can still Undo). */
const DESTRUCTIVE_TOOLS = new Set(['delete_objects', 'clear_plan', 'set_room', 'set_room_outline', 'fill_seating', 'undo', 'set_table_seats', 'edit_gear', 'plan_folders', 'layout_kits', 'gear_list', 'scale_plan', 'seating_presets']);

for (const tool of AGENT_TOOLS) {
  tool.annotations = {
    readOnlyHint: READ_ONLY_TOOLS.has(tool.name),
    destructiveHint: DESTRUCTIVE_TOOLS.has(tool.name),
  };
}

/**
 * Arguments a tool does not take. An assistant that sends set_height
 * {elevationFt} instead of {heightFt} used to get a silent no-op; now it is
 * told which names the tool takes. "id" is fine where the tool takes "ids".
 */
export function unknownArguments(name: string, args: Record<string, unknown>): { unknown: string[]; takes: string[] } | null {
  const tool = AGENT_TOOLS.find((t) => t.name === name);
  const schema = tool?.inputSchema as { properties?: Record<string, unknown>; additionalProperties?: unknown } | undefined;
  if (!schema?.properties || schema.additionalProperties === true) return null;
  const takes = Object.keys(schema.properties);
  if (!takes.length && !Object.keys(args).length) return null;
  const unknown = Object.keys(args).filter((key) => !(key in schema.properties!) && !(key === 'id' && 'ids' in schema.properties!));
  return unknown.length ? { unknown, takes } : null;
}

export function isAgentTool(name: string): boolean {
  return AGENT_TOOLS.some((tool) => tool.name === name);
}

/** Where Electron keeps user data for this app, for both builds. */
export function bridgeFileCandidates(): string[] {
  const env = process.env.GROUNDPLAN_BRIDGE_FILE;
  if (env) return [env];
  const home = homedir();
  const appData =
    process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || join(home, 'AppData', 'Roaming')
        : process.env.XDG_CONFIG_HOME || join(home, '.config');
  return [
    join(appData, 'VenueDraft', BRIDGE_FILE_NAME),
    // Copies updated from 1.3.x (when the app was called Groundplan) keep their data folder.
    join(appData, 'Groundplan', BRIDGE_FILE_NAME),
    join(appData, 'groundplan-development', BRIDGE_FILE_NAME),
  ];
}

/** The newest bridge file that parses, or null when VenueDraft is not listening. */
export function readBridgeInfo(candidates = bridgeFileCandidates()): BridgeInfo | null {
  let best: { info: BridgeInfo; mtime: number } | null = null;
  for (const path of candidates) {
    try {
      if (!existsSync(path)) continue;
      const info = JSON.parse(readFileSync(path, 'utf8')) as BridgeInfo;
      if (info?.format !== 'groundplan-agent-bridge' || !Number.isInteger(info.port) || !info.token) continue;
      const mtime = statSync(path).mtimeMs;
      if (!best || mtime > best.mtime) best = { info, mtime };
    } catch {
      // A half-written or stale file is the same as no file.
    }
  }
  return best?.info ?? null;
}

export const NOT_LISTENING =
  'VenueDraft is not accepting AI assistants right now. Ask the user to open VenueDraft and turn on ' +
  'Settings → AI assistants → "Let an AI assistant on this computer draw in VenueDraft", then try again.';

export const feetToUnits = (feet: unknown): number => Math.round(Number(feet) * UNITS_PER_FOOT);
export const unitsToFeet = (units: number): number => Math.round((units / UNITS_PER_FOOT) * 100) / 100;
