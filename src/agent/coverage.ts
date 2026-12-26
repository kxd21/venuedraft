/**
 * What the user's own AI assistant can reach, and what it deliberately cannot.
 *
 * Prince's rule (Dec 2026): every fix and feature has to be usable by the AI
 * assistants people connect, and the assistants have to know about it. This
 * file is where that is decided, one line per command and per IPC channel.
 * tools/agent-coverage-test.ts fails when:
 *  - a command in the renderer's command list (src/renderer/src/commands.ts)
 *    is missing from COMMAND_BRIDGE, or points at a tool that does not exist;
 *  - an IPC channel registered with handle() in src/main is neither used by
 *    src/main/agent-tools.ts nor listed in IPC_NOT_BRIDGED with a reason;
 *  - a bridge tool is not mentioned in the AI guide (src/agent/guide.ts).
 *
 * When you add a feature: give it a tool in protocol.ts + agent-tools.ts (or
 * say which existing tool reaches it), mention it in guide.ts and AI_FEATURES,
 * then run `npx tsx tools/build-ai-quick-start.ts`. Only list a channel in
 * IPC_NOT_BRIDGED when an assistant truly has no business calling it, or put
 * it under "not yet" so the gap stays visible.
 *
 * No Electron or renderer imports: the stdio MCP server loads this too.
 */

/**
 * One line per thing an assistant can do, in plain words, returned by
 * get_app_info so an assistant can tell the user what it can help with.
 */
export const AI_FEATURES: readonly string[] = [
  'Rooms: any shape, curved walls, columns, airwalls (search "airwall"), doors including roll-up and sectional load-in doors, dimensions.',
  'Venue PDFs: read a floor plan PDF and build the room at true size over it.',
  'CAD show drawings (Vectorworks, AutoCAD PDFs): read the scale and room in seconds, and place library gear on every repeated chair or gear symbol at its true spot in one call (place_pdf_blocks).',
  'Rows of gear along a straight line or an arc, turned to follow it (place_along).',
  'Trace over a floor plan picture or PDF: put it faded under the drawing, scale it from two points (trace_image).',
  'Seating: theatre, classroom, banquet, crescent, cabaret and more, with counts and table numbers.',
  'Stages from stock decks with stairs and a build list.',
  'Gear from the library and the user\'s own inventory (search_library), with overlap checks; Genie and scissor lifts, truss, drape.',
  'Drape and truss runs that join at their uprights; tech drape (3-5 ft) for FOH masking; drape height comes from its name, 8 ft by default, never over 30 ft; screens cut into a drape run get a valance and skirt in 3D.',
  'Perimeter lighting pipes: a pipe along a wall near the ceiling with a white or black valance and lights hung under it, with valance piece count, weight and a planning rating (add_perimeter_pipe).',
  'Heights: set_elevation hangs projectors, speakers and truss; Front/Side elevations and the 3D view show them.',
  'Real fixtures: named movers, the SB15m, Color Force, QL5, Road Hog 4, URSA, PTZ cameras, power distros, multiview stands, wireless racks, com base stations, video switchers and recorders, printers and forklifts draw as themselves in Front/Side and 3D (get_object model3d).',
  'Anywhere in space: place_items takes x, y, height (elevationFt or onTopOf) and rotation; get_object gives what an item is, its 3D size, weight and rating.',
  'The Ask box in the bottom bar: the user types a request there, sees each thing you do in plain words, and can undo all of it in one click.',
  'Plan check: one list of everything that needs a look, each with where it is and, when there is a safe one, the fix.',
  'Clashes and weight ratings: check_space finds 3D clashes and supports (lifts, decks, stands, tables, drape, truss) carrying more than they are rated for.',
  'Views: Top, Front, Side and 3D (set_view mode), aim the 3D camera, Present mode; get_plan_image view "3d" | "front" | "side" to look.',
  'Speed: set_view graphics "fast" keeps 3D smooth on built-in graphics such as older Intel Macs (lighter models for repeated gear); "auto" picks for the computer.',
  'AV: projection maths and placing projectors at the right throw, LED walls, cable runs.',
  'Templates: General Session, Theater, Classroom and Banquet rooms, saved with their cable packages and applied to any room (layout_kits).',
  'Crew packet PDF: cover, show info, plan, Front/Side, signal flow, patch list and pull sheet; pull sheet PDF alone in the shop\'s layout (export_plan crew-packet / pull-sheet-pdf).',
  'Cable mode: patch lists (H2R Patches CSV in and out), cables matched to placed gear with lengths from the plan, stock cables counted onto the pull sheet (patch_list).',
  'Reports and paperwork: seating, counts, load, cables, AV, show brief, stock allocation; export PDF, SVG, DXF, PNG, CSV, pull sheet, hang plot and plan report.',
  'Finish the job without a click: save the plan, or discard changes back to the last saved file (save_plan, discard_changes).',
  'Plan versions: save, restore, rename and delete snapshots (plan_versions).',
  'Seat view for clients: seat_view sits in any chair in 3D, measures, and rates every seat by its view of the screens; saved views (save_view, go_to_view); export_3d writes a 3D picture, a video through the saved views, or a seat ratings PDF.',
  'Room App export: a show folder with every screen (place, size, pixels) and the 3D room, for playing live video on the screens, opened straight in the Room App on a Mac that has it (export_room_app).',
  'Floors: several levels in one plan, linked by stairs and elevators; walk between them in 3D (floors, walk_3d).',
  'Layout kits: apply a saved room setup or save this one (layout_kits).',
  'Fix old Room Viewer shows: remove items drawn twice and turn backward drawings and steps round (fix_show).',
  'Gear list document: departments, packages, prep ticks, compare with the plan (or a pull sheet PDF in one call), CSV (gear_list).',
  'Stacks and stairs that move together (stacks); schedule row fields (schedule_field).',
  'Rescale a plan from one known dimension (scale_plan); saved seating presets (seating_presets).',
  'Plan folders on the Plans page (plan_folders).',
  'Gear inventory edits: add, rename, resize, set quantity owned, duplicate, remove (edit_gear).',
  'Settings: units, snapping, print title block, default colors (get_settings / set_settings).',
  'Stream Deck and Loupedeck: install the plugin, save deck profiles, or read the Loupedeck layout (control_surfaces).',
  'Every menu command by id (run_command "list"): panels, docking reset, layers, tools, calculators.',
  'Match a site photo to the plan: read real positions off a photo in feet, outline plan items on it and see the 3D view from the same spot (match_photo).',
  'Locate hung gear, spot and height, from two or more photos (measure_photos).',
  'Space lights or anything else evenly around the room walls, clear of doors and gear (place_perimeter).',
  'Stage sets: items that are only there for some sets, shown one set at a time and counted once (stage_sets).',
  'Mark where each item came from (user, photo, pull sheet, drawing or guess); guesses are listed in show health (evidence).',
];

/**
 * Every app command, and the bridge tool that reaches it. "run_command" means
 * the assistant runs it by id exactly as the menu does; a tool name means a
 * dedicated tool does the same job better (with arguments and a reply).
 */
export const COMMAND_BRIDGE: Readonly<Record<string, string>> = {
  'palette.open': 'run_command',
  'plan.new': 'new_plan',
  'plan.open': 'open_plan',
  'plan.import-pdf': 'build_from_pdf',
  'window.open-beside': 'open_plan_beside',
  'window.new-beside': 'open_plan_beside',
  'window.next': 'use_window',
  'window.join': 'run_command',
  'plan.next-tab': 'run_command',
  'plan.previous-tab': 'run_command',
  'plan.move-tab-left': 'run_command',
  'plan.move-tab-right': 'run_command',
  'plan.open-folder': 'list_recent_plans',
  'plan.save': 'save_plan',
  'plan.fix-show': 'fix_show',
  'plan.save-as': 'save_plan',
  'plan.rename': 'rename_plan',
  'plan.versions': 'plan_versions',
  'plan.close': 'run_command',
  'plan.print': 'export_plan',
  'plan.export-dxf': 'export_plan',
  'plan.export-svg': 'export_plan',
  'plan.crew-packet': 'export_plan',
  'plan.pull-sheet-pdf': 'export_plan',
  'plan.room-app': 'export_room_app',
  'plan.room-app-open': 'export_room_app',
  'plan.templates': 'layout_kits',
  'workspace.plan': 'run_command',
  'workspace.gear': 'run_command',
  'workspace.inventory': 'search_library',
  'mode.browse': 'run_command',
  'mode.place': 'run_command',
  'mode.inspect': 'run_command',
  'mode.setup': 'run_command',
  'mode.draw': 'run_command',
  'mode.none': 'run_command',
  'view.fit': 'set_view',
  'view.zoom-selection': 'select_objects',
  'view.zoom-in': 'run_command',
  'view.zoom-out': 'run_command',
  'edit.rotate-15': 'rotate_objects',
  'edit.rotate-ccw-15': 'rotate_objects',
  'wall.push': 'set_room_outline',
  'wall.length': 'set_room_outline',
  'wall.curve': 'draw_arc',
  'wall.nudge-out': 'set_room_outline',
  'wall.nudge-in': 'set_room_outline',
  'wall.next': 'run_command',
  'wall.previous': 'run_command',
  'view.appearance': 'set_settings',
  'view.rotate-left': 'set_view',
  'view.rotate-right': 'set_view',
  'view.rotate-reset': 'set_view',
  'view.labels-level': 'run_command',
  'floors.add': 'floors',
  'floors.manage': 'floors',
  'floors.up': 'floors',
  'floors.down': 'floors',
  'floors.add-stairs': 'floors',
  'floors.add-elevator': 'floors',
  'view.grid': 'run_command',
  'view.stack': 'run_command',
  'view.sight': 'run_command',
  'view.cable-mode': 'patch_list',
  'view.top': 'set_view',
  'view.front': 'set_view',
  'view.side': 'set_view',
  'view.3d': 'set_view',
  'isolation.exit': 'run_command',
  'seating.variant-save': 'plan_versions',
  'tool.select': 'run_command',
  'tool.hand': 'run_command',
  'tool.line': 'draw',
  'tool.rect': 'draw',
  'tool.ellipse': 'draw',
  'tool.text': 'add_label',
  'tool.measure': 'add_dimension',
  'tool.dimension': 'add_dimension',
  'room.edit': 'set_room',
  'room.walls': 'set_room_outline',
  'room.outline': 'set_room_outline',
  'seating.planner': 'fill_seating',
  'stage.build': 'add_stage',
  'led.build': 'add_led_wall',
  'insert.open': 'place_items',
  'shape.wizard': 'run_command',
  'calc.open': 'calculate_projection',
  'calc.pop-out': 'calculate_projection',
  'calc.quick': 'calculate_projection',
  'calc.lens': 'place_projector',
  'inventory.new-item': 'run_command',
  'edit.undo': 'undo',
  'edit.redo': 'redo',
  'edit.select-all': 'select_objects',
  'edit.duplicate': 'duplicate_objects',
  'edit.delete': 'delete_objects',
  'edit.group': 'group_objects',
  'edit.ungroup': 'ungroup_objects',
  'edit.cut': 'delete_objects',
  'edit.copy': 'copy_objects',
  'edit.paste': 'paste_objects',
  'edit.rotate-cw': 'rotate_objects',
  'edit.rotate-ccw': 'rotate_objects',
  'edit.flip-horizontal': 'flip_objects',
  'edit.flip-vertical': 'flip_objects',
  'edit.align-left': 'align_objects',
  'edit.align-center': 'align_objects',
  'edit.align-right': 'align_objects',
  'edit.align-top': 'align_objects',
  'edit.align-middle': 'align_objects',
  'edit.align-bottom': 'align_objects',
  'edit.distribute-horizontal': 'align_objects',
  'edit.distribute-vertical': 'align_objects',
  'edit.bring-to-front': 'set_stacking',
  'edit.send-to-back': 'set_stacking',
  'plan.dimension-room': 'dimension_room',
  'plan.dimension-room-corners': 'dimension_room',
  'view.layers-show-all': 'set_layer',
  'view.layers-hide-all': 'set_layer',
  'view.snap': 'run_command',
  'view.panels': 'run_command',
  'view.present': 'set_view',
  'view.panels-reset': 'run_command',
  'view.focus-layer-exit': 'set_layer',
  'settings.open': 'get_settings',
  'help.shortcuts': 'run_command',
  'help.whats-new': 'get_app_info',
  'guide.open': 'help',
  'plan.reload-gear': 'run_command',
  'ai.ask': 'run_command',
  'ai.draw': 'help',
};

/**
 * IPC channels the bridge does not call, grouped by why. A channel the bridge
 * reaches through a tool by another route (the host's own print or save path,
 * edit:batch, the window's state) is under "reached another way".
 */
export const IPC_NOT_BRIDGED: Readonly<Record<string, readonly string[]>> = {
  'reached another way (a tool does this through another handler or the host)': [
    'command:list', // run_command list
    'gear:export-pdf', // gear_list export-pdf (ctx.gearListPdf, no dialog)
    'gear:export-csv', // gear_list export-csv writes the CSV itself (toCsv), no dialog
    'plan:build-group', // build_from_pdf (the window opens and closes it, so the build is one undo step)
    'plan:space-warnings', // plan_check (the same list), check_space (with detail)
    'plan:elevation-overrides', // get_object elevationFt (same heights)
    'plan:cable-rises', // add_cable_run heightFt sets them; only the 3D view reads them back
    'plan:chairs-of-tables', // move_objects / duplicate_objects / delete_objects withChairs
    'plan:placement-outline', // the picture under the pointer while placing
    'plan:complete-sets', // box select only; an assistant names ids, and tables bring their chairs
    'ui:scale', // set_view interfaceSize (the renderer calls it)
    'plan:pull-sheet-export', // export_plan pull-sheet (host writes the file, no dialog)
    'plan:pull-sheet-pdf', // export_plan pull-sheet-pdf (ctx.pullSheetPdf, no dialog)
    'plan:crew-packet', // export_plan crew-packet (ctx.crewPacket, no dialog)
    'plan:seat-pins', // seat_view measure / clear (the 3D view keeps its measurements with the plan)
    'plan:set-seat-pins', // seat_view measure / clear
    'export:seat-file', // export_3d (host writes the file, no dialog)
    'plan:room-app-status', // export_room_app open: true checks it and says what is missing
    'plan:room-show-info', // export_room_app (the window reads it while building the show)
    'plan:room-show-save', // export_room_app with a path (no dialog)
    'plan:hang-plot-export', // export_plan hang-plot
    'plan:report-export', // export_plan report
    'command:run', // run_command
    'edit:delete', // delete_objects → edit:batch
    'edit:duplicate', // duplicate_objects → edit:batch
    'edit:move', // move_objects → edit:batch
    'edit:move-to', // set_object
    'edit:line-look', // set_object
    'edit:recolor', // set_color → edit:batch
    'edit:selection', // get_selection
    'edit:clipboard-status', // paste_objects reports what was pasted
    'edit:point-move', // set_room_outline
    'edit:point-kind', // set_room_outline
    'edit:dimension-props', // add_dimension
    'export:dxf', // export_plan dxf (host dxf())
    'export:svg', // export_plan svg
    'print:legend', // export_plan pdf (the window asks for it while laying out the sheet)
    'print:pdf', // export_plan pdf (host printPdf())
    'print:scales', // export_plan scale
    'schedule:build', // get_report counts
    'schedule:export', // export_plan csv (host scheduleCsv())
    'file:open', // open_plan (host openPlan(), which checks the path)
    'window:list', // list_windows
    'window:open-beside', // open_plan_beside
    'window:focus', // use_window
    'plan:room-create', // new_plan / set_room
    'plan:room-create-circle', // new_plan / set_room shape circle
    'plan:room-reshape', // set_room_outline
    'plan:room-wall-length', // set_room_outline
    'plan:room-wall-offset', // set_room_outline
    'plan:room-corner-add', // set_room_outline
    'plan:room-corner-move', // set_room_outline
    'plan:room-corner-remove', // set_room_outline
    'plan:room-corner-round', // set_room shape rounded
    'plan:room-corners-round-all', // set_room shape rounded
    'plan:room-curve', // draw_arc
    'plan:room-curve-through', // draw_arc
    'plan:room-presets', // new_plan shapes
    'plan:room-meta', // get_plan
    'plan:wall-dimension', // dimension_room
    'plan:columns', // get_plan
    'plan:column-update', // add_columns / set_object
    'plan:column-delete', // delete_objects
    'plan:add-seating', // fill_seating
    'plan:seating-preview', // fill_seating
    'plan:space-tables', // fill_seating / array_grid
    'plan:place-av-pair', // place_projector / place_items
    'plan:selection-elevation', // get_object elevationFt
    'plan:identity-set', // set_show_info
    'show:get', // set_show_info / get_report brief
    'plan:model', // get_plan
    'plan:linked-set', // get_object linked
    'inventory:place', // place_items
    'inventory:get-photo', // search_library
    'inventory:health', // list_inventory needsALook, search_library
    'versions:compare', // plan_versions list
    'recovery:list', // list_recent_plans unsavedWork
    'recovery:open', // open_plan recover: true
    'pdf:agent-reply', // read_pdf_plan's own reply path
    'app:whats-new-banner', // get_app_info releases
  ],
  'window plumbing (nothing for an assistant to do)': [
    'app:confirm',
    'app:set-document-state',
    'app:rename-notice',
    'app:whats-new-seen',
    'app:recent-preview',
    'app:recent-remove',
    'dialog:open-file',
    'dialog:open-folder',
    'dir:list',
    'file:close-plan',
    'file:discard-empty-plan',
    'file:duplicate-path',
    'window:calculator',
    'window:join', // run_command window.join
    'window:drop-selection',
    'shell:reveal',
    'inventory:thumbnails',
    'inventory:cancel-harvest',
    'recovery:dismiss',
    'plan:preview-gear',
    'plan:reload-shapes',
    'control-surface:reveal-stream-deck',
  ],
  'the user decides (updates, pairing, the AI switch itself)': [
    'agent:status',
    'agent:activity',
    'agent:undo-run',
    'agent:ask',
    'agent:pairing',
    'agent:connect-app',
    'agent:disconnect-app',
    'catalog:check-update', // the Check now button; get_app_info checkForUpdate looks at the catalog too
    'app:restart-to-update',
    'app:revert-info',
    'app:revert-update',
    'app:update-from-usb',
  ],
  'not yet for AI (open gaps: add a tool when one is asked for)': [
    'plan:export-layout-recipe',
    'plan:load-layout-kit',
    'plan:import-layout-kit',
    'plan:save-layout-kit',
    'plan:save-bank-preset',
    'schedule:key',
    'gear:open',
    'gear:import',
    'inventory:add-traced',
    'inventory:import',
    'inventory:import-pack',
    'inventory:export-pack',
    'inventory:harvest',
    'inventory:map-symbols',
    'inventory:merge-starter',
    'inventory:absorb-gear',
    'plan-folders:update',
    'plan-folders:add-files',
    'plan-folders:update-plan',
    'plan-folders:transfer-plans',
  ],
};
