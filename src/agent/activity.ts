/**
 * What the user's AI is doing, in plain words.
 *
 * Every tool call that comes over the bridge is turned into one short line
 * ("Placed gear") that the window shows while it happens and lists in the
 * Ask AI panel. Main writes these. The window only takes the types from here,
 * since the tool list below reads files.
 */

import { READ_ONLY_TOOLS } from './protocol.js';

export interface AgentActivity {
  /** Counts up from 1 since the app started. */
  id: number;
  tool: string;
  /** "Placed gear", or "Placing gear" while it runs. */
  label: string;
  /** False when the call only looked at the plan. */
  changes: boolean;
  running: boolean;
  ok: boolean;
  at: number;
  /** "Claude", "ChatGPT"… when the assistant said who it is. */
  client?: string;
  /** Taken back with "Undo all". */
  undone?: boolean;
  /** Why it was refused, for a failed call. */
  reason?: string;
}

export interface AgentActivityState {
  recent: AgentActivity[];
  /** Edits the assistant made to this plan since it was last asked, that one click can take back. */
  undoable: number;
}

/** [while it runs, once it is done] */
const WORDS: Record<string, readonly [string, string]> = {
  get_plan: ['Reading the plan', 'Read the plan'],
  get_plan_image: ['Looking at the plan', 'Looked at the plan'],
  new_plan: ['Starting a plan', 'Started a plan'],
  open_plan: ['Opening a plan', 'Opened a plan'],
  open_plan_beside: ['Opening a second plan', 'Opened a second plan'],
  list_windows: ['Checking the open windows', 'Checked the open windows'],
  use_window: ['Switching windows', 'Switched windows'],
  set_room: ['Drawing the room', 'Drew the room'],
  set_room_outline: ['Drawing the room', 'Drew the room'],
  search_library: ['Searching the gear library', 'Searched the gear library'],
  list_inventory: ['Reading your inventory', 'Read your inventory'],
  get_inventory_item: ['Reading your inventory', 'Read your inventory'],
  update_inventory_item: ['Updating your inventory', 'Updated your inventory'],
  place_items: ['Placing gear', 'Placed gear'],
  place_along: ['Placing a row of gear', 'Placed a row of gear'],
  place_perimeter: ['Placing gear along the walls', 'Placed gear along the walls'],
  fill_seating: ['Setting the seating', 'Set the seating'],
  add_stage: ['Building the stage', 'Built the stage'],
  add_label: ['Adding a label', 'Added a label'],
  draw: ['Drawing', 'Drew on the plan'],
  add_dimension: ['Adding a dimension', 'Added a dimension'],
  set_object: ['Adjusting an item', 'Adjusted an item'],
  edit_text: ['Editing text', 'Edited text'],
  add_cable_run: ['Running cable', 'Ran cable'],
  move_objects: ['Moving items', 'Moved items'],
  rotate_objects: ['Turning items', 'Turned items'],
  set_height: ['Setting heights', 'Set heights'],
  duplicate_objects: ['Copying items', 'Copied items'],
  aim_lights: ['Aiming lights', 'Aimed lights'],
  check_clearance: ['Checking clearances', 'Checked clearances'],
  array_grid: ['Repeating items', 'Repeated items'],
  copy_objects: ['Copying items', 'Copied items'],
  paste_objects: ['Pasting items', 'Pasted items'],
  delete_objects: ['Deleting items', 'Deleted items'],
  undo: ['Undoing', 'Undid a change'],
  redo: ['Redoing', 'Redid a change'],
  read_pdf_plan: ['Reading the PDF', 'Read the PDF'],
  build_from_pdf: ['Building from the PDF', 'Built the plan from the PDF'],
  place_pdf_blocks: ['Placing gear from the PDF', 'Placed gear from the PDF'],
  trace_image: ['Placing the picture to trace', 'Placed the picture to trace'],
  match_photo: ['Matching a photo', 'Matched a photo'],
  measure_photos: ['Measuring from photos', 'Measured from photos'],
  evidence: ['Noting where facts came from', 'Noted where facts came from'],
  get_object: ['Checking an item', 'Checked an item'],
  get_selection: ['Checking your selection', 'Checked your selection'],
  select_objects: ['Selecting items', 'Selected items'],
  get_report: ['Reading a report', 'Read a report'],
  show_health: ['Checking the show', 'Checked the show'],
  plan_check: ['Checking the plan', 'Checked the plan'],
  set_show_info: ['Filling in show details', 'Filled in show details'],
  list_layers: ['Reading the layers', 'Read the layers'],
  set_layer: ['Changing a layer', 'Changed a layer'],
  set_object_state: ['Hiding or locking items', 'Hid or locked items'],
  set_view: ['Changing the view', 'Changed the view'],
  seat_view: ['Checking the view from a seat', 'Checked the view from a seat'],
  floors: ['Working on floors', 'Worked on floors'],
  walk_3d: ['Walking the room', 'Walked the room'],
  export_3d: ['Exporting 3D', 'Exported 3D'],
  export_room_app: ['Exporting to Room App', 'Exported to Room App'],
  list_views: ['Reading saved views', 'Read saved views'],
  save_view: ['Saving a view', 'Saved a view'],
  go_to_view: ['Opening a saved view', 'Opened a saved view'],
  delete_view: ['Deleting a saved view', 'Deleted a saved view'],
  group_objects: ['Grouping items', 'Grouped items'],
  ungroup_objects: ['Ungrouping items', 'Ungrouped items'],
  align_objects: ['Lining items up', 'Lined items up'],
  flip_objects: ['Flipping items', 'Flipped items'],
  set_stacking: ['Reordering items', 'Reordered items'],
  set_color: ['Coloring items', 'Colored items'],
  set_wall_distance: ['Setting distance from a wall', 'Set distance from a wall'],
  add_section: ['Adding a section', 'Added a section'],
  draw_arc: ['Drawing an arc', 'Drew an arc'],
  add_columns: ['Adding columns', 'Added columns'],
  dimension_room: ['Dimensioning the room', 'Dimensioned the room'],
  set_table_seats: ['Setting chairs per table', 'Set chairs per table'],
  number_tables: ['Numbering tables', 'Numbered tables'],
  calculate_projection: ['Working out projection', 'Worked out projection'],
  place_projector: ['Placing a projector', 'Placed a projector'],
  add_led_wall: ['Building an LED wall', 'Built an LED wall'],
  add_perimeter_pipe: ['Hanging a perimeter pipe', 'Hung a perimeter pipe'],
  export_plan: ['Exporting', 'Exported a file'],
  set_elevation: ['Setting heights', 'Set heights'],
  stage_sets: ['Setting the stage', 'Set the stage'],
  check_space: ['Checking clashes and weights', 'Checked clashes and weights'],
  clear_plan: ['Clearing the plan', 'Cleared the plan'],
  patch_list: ['Working on the patch list', 'Worked on the patch list'],
  plan_versions: ['Working on saved versions', 'Worked on saved versions'],
  gear_list: ['Working on the gear list', 'Worked on the gear list'],
  scale_plan: ['Rescaling the plan', 'Rescaled the plan'],
  seating_presets: ['Working on seating presets', 'Worked on seating presets'],
  stacks: ['Stacking items', 'Stacked items'],
  schedule_field: ['Filling in the schedule', 'Filled in the schedule'],
  fix_show: ['Fixing the show', 'Fixed the show'],
  layout_kits: ['Working on layouts', 'Worked on layouts'],
  edit_gear: ['Editing your inventory', 'Edited your inventory'],
  plan_folders: ['Organizing plan folders', 'Organized plan folders'],
  get_settings: ['Reading settings', 'Read settings'],
  set_settings: ['Changing settings', 'Changed settings'],
  get_app_info: ['Getting to know VenueDraft', 'Connected to VenueDraft'],
  control_surfaces: ['Setting up a control surface', 'Set up a control surface'],
  list_recent_plans: ['Reading recent plans', 'Read recent plans'],
  run_command: ['Running a command', 'Ran a command'],
  run_steps: ['Working through a list of steps', 'Finished a list of steps'],
  help: ['Reading the guide', 'Read the guide'],
  save_plan: ['Saving the plan', 'Saved the plan'],
  discard_changes: ['Discarding unsaved changes', 'Discarded unsaved changes'],
  rename_plan: ['Renaming the plan', 'Renamed the plan'],
};

export function activityLabel(tool: string, running: boolean): string {
  const words = WORDS[tool];
  if (words) return words[running ? 0 : 1];
  return tool.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
}

/** Why a call failed, for a person: the first sentence, without the data and
 * advice meant for the assistant. */
export function failureReason(reason: string | undefined): string {
  const text = (reason ?? '').split(/:?\s*[[{]|[;.]\s/)[0]!.trim();
  return text.length > 140 ? `${text.slice(0, 139)}…` : text || 'it was refused';
}

export const hasActivityWords = (tool: string): boolean => tool in WORDS;

export const activityChanges = (tool: string): boolean => !READ_ONLY_TOOLS.has(tool);

/** MCP clients introduce themselves with a package-like name; show the one people know. */
export function clientLabel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const name = raw.replace(/[^\w .\-/()]/g, '').trim().slice(0, 40);
  if (!name) return undefined;
  if (/claude[-_ ]?code/i.test(name)) return 'Claude Code';
  if (/claude|anthropic/i.test(name)) return 'Claude';
  if (/codex|chatgpt|openai/i.test(name)) return 'ChatGPT';
  if (/cursor/i.test(name)) return 'Cursor';
  if (/windsurf|codeium/i.test(name)) return 'Windsurf';
  if (/gemini/i.test(name)) return 'Gemini';
  if (/grok/i.test(name)) return 'Grok';
  if (/copilot/i.test(name)) return 'Copilot';
  if (/lm[-_ ]?studio/i.test(name)) return 'LM Studio';
  return name;
}
