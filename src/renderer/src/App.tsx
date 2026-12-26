import { startingSeating } from './seating-options.js';
import type { BuiltLedWall } from '../../format/led.js';
import type { PlanSeatRating } from './plan-seat-ratings.js';
import { UpdateProgressCard } from './UpdateProgressCard.js';
import { ControlSurfaceOffer } from './ControlSurfaceOffer.js';
import { pickControlContext } from '../../shell/control-surface.js';
import { RenameNotice } from './RenameNotice.js';
import { UpdateOfferDialog } from './UpdateOfferDialog.js';
import { ChangelogDialog } from './ChangelogDialog.js';
import { WhatsNewBanner } from './WhatsNewBanner.js';
import { PlanCheckList, planCheckRows, readShowHealth, usePlanCheck, type PlanCheckRow } from './PlanCheckList.js';
import { AskBox, OptionRow, StepPanel, StepTiles } from './shell/RoomShell.js';
import { PlanTabs } from './shell/PlanTabs.js';
import { NO_INSETS, SHELL_EDGE, SHELL_DRAW_COMPACT, SHELL_GAP, SHELL_LEFT, shellInsets } from './shell/insets.js';
import { STEPS, stepContent, type StepId } from './shell/steps.js';
import { fieldHasUncommittedTyping, installFieldUndoTracking } from './field-undo.js';
import { changesPlan, commandChangesPlan, controlUsesKey, isTypingTarget, openModal } from './shortcut-target.js';
import { collectJointItems, connectedRun, isDrapeName, nextSectionOffset, snapDrapeJoints } from './item-joints.js';
import type { JoinedEnd } from './wall-joins.js';
import './update-progress.css';
import {
  lazy,
  Suspense,
  useCallback,
  useReducer,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent as ReactFocusEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type DragEvent as ReactDragEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { CursorReadout, createCursorStore } from './CursorReadout.js';
import { graphicsChipName, graphicsQuality, graphicsSnapshot, isGraphicsSetting, setGraphicsSetting, subscribeGraphics } from './graphics-quality.js';
import { createPortal } from 'react-dom';
import {
  activatePane,
  showPane,
  allGroups,
  attachedLayersGroup,
  canDropPane,
  DOCK_SIDES,
  groupAt,
  groupOf,
  COLUMN_WIDTH,
  columnsFit,
  inspectorWidthFor,
  isDefaultPanelLayout,
  isLayersOpen,
  putLayersAway,
  isPaneShowing,
  loadPanelLayout,
  movePane,
  PANE_IDS,
  PANE_LABELS,
  PANEL_LAYOUT_KEY,
  resetPanelLayout,
  setAttachedLayersFolded,
  setLayersUnderProperties,
  sideTarget,
  type DockSide,
  type PanelGroup,
  type PaneDropTarget,
  type PaneId,
  type PanelLayout,
} from './panel-layout.js';

import { formatLength, GRID_STEPS, gridStepIn, inUnits, parseLength, sameGridStep } from '../../format/units.js';
import { UNITS_PER_FOOT } from '../../format/rv.js';
import { PlanCanvas } from './PlanCanvas.js';
import { CablePanel } from './CablePanel.js';
import { patchColor } from '../../format/patch.js';
import type { PatchReport } from '../../main/plan-model.js';
import { GearView, GearSummary } from './GearView.js';
import { GearPalette } from './GearPalette.js';
import { InventoryView, type InventoryState } from './InventoryView.js';
import { departmentGroup, sortByGearGroup } from '../../inventory/groups.js';
import { LINE_ARRAY, MAX_LINE_ARRAY_BOXES, lineArrayBoxes, withLineArrayBoxes } from '../../inventory/mounting.js';
import AddPanel from './AddPanel.js';
import { ElevationCanvas, type ElevationItem } from './ElevationCanvas.js';
import { chairFrontFromOutline } from '../../format/footprint.js';
import CrewPacketDialog from './CrewPacketDialog.js';
import RoomAppDialog from './RoomAppDialog.js';
import { draftRoomApp, finishRoomApp, openPlanInRoomApp, type RoomAppPlan } from './room-app.js';
import { applyChoices, type RoomAppStatus, type ScreenChoice, type StageEnd } from '../../format/room-show.js';
import TemplateLibrary from './TemplateLibrary.js';
import { elevationPictures } from './elevation-snapshot.js';
import { drapeRunHeight, readRoom, type Room3D } from './gear3d/placement.js';
import { deckUnder, hasElevationFront, stageDecks, standsOnDecks } from './elevation-profiles.js';
import { audienceSide } from './show-side.js';
// The 3D view brings three.js with it; load it only when someone opens 3D.
/** Bytes for the main process, which takes only plain values in an answer to an assistant. */
async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const Plan3DView = lazy(() => import('./Plan3DView.js').then((m) => ({ default: m.Plan3DView })));
import { InspectorSection, classifySelectionKind } from './InspectorSections.js';
import { useCollapsibleGroups } from './useCollapsibleGroups.js';
import { formatCollisionPrompt, type OverlapHit } from './collision-ui.js';
import { PLAN_3D_CAMERA_EVENT, planViewLabel, type PlanViewMode } from './plan-view.js';
import { SettingsDialog, type SettingsAppPreferences } from './SettingsDialog.js';
import { drawingSize, toSvg } from './svg.js';
import { PrintSheetPreview } from './PrintSheetPreview.js';
import { buildSheets, type PrintSheetInput, type SheetLegendEntry } from '../../format/print-sheet.js';
import {
  DIMENSION,
  DIRECT_SELECT,
  HAND,
  MEASURE,
  hasMeasurement,
  measureSegments,
  measureTotal,
  SELECT,
  avPairChoice,
  banner as toolBanner,
  drawChoice,
  arcChoice,
  isPressed,
  labelChoice,
  opensProperties,
  pointerSpec,
  powerCableChoice,
  roomOutlineChoice,
  signalCableChoice,
  type PendingEffect,
  type Tool,
} from './tool/machine.js';
import { runEffect } from './tool/effects.js';
import { useTool } from './tool/use-tool.js';
import {
  IconAlignBottom,
  IconAlignCenter,
  IconAlignLeft,
  IconAlignMiddle,
  IconAlignRight,
  IconAlignTop,
  IconCablePower,
  IconCableSignal,
  IconCalculator,
  IconChair,
  IconCopy,
  IconSideBySide,
  IconClose,
  IconChevronDown,
  IconDimension,
  IconDirectSelect,
  IconDistributeHorizontal,
  IconDistributeVertical,
  IconDrawArc,
  IconDrawEllipse,
  IconDrawLine,
  IconDrawPolygon,
  IconDrawRect,
  IconDuplicate,
  IconProjector,
  IconEdit,
  IconExport,
  IconEye,
  IconFile,
  IconFit,
  IconFlipHorizontal,
  IconFlipVertical,
  IconFolder,
  IconGrid,
  IconGroup,
  IconHand,
  IconHelp,
  IconLayers,
  IconLock,
  IconPaste,
  IconPlus,
  IconPointer,
  IconPrint,
  IconRedo,
  IconRoomOutline,
  IconRotateLeft,
  IconRotateRight,
  IconRuler,
  IconSearch,
  IconSidebarRight,
  IconTiles,
  IconStageDeck,
  IconStar,
  IconText,
  IconTrash,
  IconUndo,
  IconUngroup,
  IconWarning,
  BrandTile,
} from './icons.js';
import { EMPTY_FLOORS, FLOOR_STAIR_NAME, findFloor, floorBases, otherFloorIds, type FloorsInfo } from '../../format/floors.js';
import { FloorsControl } from './FloorsControl.js';
import type { Scene } from '../../format/scene.js';
import type { PlanBackground } from '../../format/companion.js';
import RoomPanel from './RoomPanel.js';
import { fittingPrintSetup, largestPrintSetup } from './print-fit.js';
import { printSetupFor, rememberPrintSetup, type PrintSetup } from './print-setup-memory.js';
import { countFurniture } from './furniture-counts.js';
import ObjectPalette from './ObjectPalette.js';
import PlanToolDock, { type PlanToolDockSide } from './PlanToolDock.js';
import { AskAiPanel } from './ai/AskAiPanel.js';
import { AssistantPill } from './ai/AssistantPill.js';
import { Sparkle } from './ai/Sparkle.js';
import { FIX_PLAN_ASK, type AskSituation } from './ai/suggest.js';
import { shortAppName, useAssistant, type AskReply } from './ai/useAssistant.js';
import EditorToolRail from './EditorToolRail.js';
import ShapeEditorWizard from './ShapeEditorWizard.js';
import BuildStageDialog from './BuildStageDialog.js';
import BuildLedWallDialog from './BuildLedWallDialog.js';
import PointEditor, { type EditablePointPath } from './PointEditor.js';
import SpaceCalculator from './SpaceCalculator.js';
import type { ProjectionPlacement } from './calculators/LensCalculator.js';
import { calculatorQuery } from './calculators/kept.js';
import RoomRefineWorkspace from './RoomRefineWorkspace.js';
import ArcEntry from './ArcEntry.js';
import DrawSizeEntry from './DrawSizeEntry.js';
import LineLook from './LineLook.js';
import WallEditHud from './WallEditHud.js';
import WallEditToolbar from './WallEditToolbar.js';
import SheetHeader from './SheetHeader.js';
import CreateDialog from './CreateDialog.js';
import type { ShowBrief } from '../../format/show-brief.js';
import { isPlanFile, plainError, planTitle } from './plan-title.js';
import RecoveryPanel from './RecoveryPanel.js';
import RenamePlanDialog from './RenamePlanDialog.js';
import VersionsDialog from './VersionsDialog.js';
import { isRestoringFocus } from './ui/dialog-focus.js';
import PlanContextMenu, { type PlanMenuEntry, type PlanMenuItem } from './PlanContextMenu.js';
import InventoryItemEditor, { type EditableInventoryItem } from './InventoryItemEditor.js';
import BackgroundLayerPanel from './BackgroundLayerPanel.js';
import BackgroundImageDialog from './BackgroundImageDialog.js';
import { scaleBackgroundToSegment, traceBackground } from './background-calibrate.js';
import { shapeWord } from '../../format/shape-word.js';
import { prepareBackgroundFile } from './background-prepare.js';
import PlanFolderWorkspace from './PlanFolderWorkspace.js';
import type { SettingsPageId } from './settings-index.js';
import WelcomeHome from './WelcomeHome.js';
import GuidePanel, { GUIDE_SEEN_KEY, type GuideTab } from './guide/GuidePanel.js';
import { guideDrawn, type GuideContext } from './guide/guide-content.js';
import { flattenInsertLeaves, matchInsertItem } from '../../inventory/insert-catalog.js';
import { type PlanIdentityFields, type ShowKitInfo } from './ShowSetupPanel.js';
import NewPlanDialog from './NewPlanDialog.js';
import PdfImportDialog from './PdfImportDialog.js';
import { runPdfAgentRequest } from './pdf-import.js';
import OpenPlanChooser from './OpenPlanChooser.js';
import { SnappySlider } from './SnappySlider.js';
import { ScrubLabel } from './ScrubLabel.js';
import { CommandPalette, type RunnableCommand } from './CommandPalette.js';
import {
  COMMAND_CATALOG,
  localizeShortcutHint,
  shortcutCheatSheet,
  type CommandContext,
  type CommandId,
  type ShellMode,
  isCommandId,
  MENU_TO_COMMAND,
} from './commands.js';
import {
  INITIAL_WORKSPACE,
  escapeConsumed,
  isContentLayer,
  panelsFor,
  resolveLanding,
  workspaceReducer,
  workspaceStatus,
  type Overlay,
  type WorkspaceMode,
} from './workspace.js';
import type { CustomRoomPrefs } from './custom-room.js';
import type { GearList, GearTotals } from '../../gear/model.js';
import type { GroundplanApi } from '../../preload/index.js';
import type { ViewSpot } from './view-spot.js';
import { savedSpot, saveSpot } from './view-spot.js';
import { dimensionLabels } from '../../format/dimension-pairs.js';
import { formatViewAngle, normalizeDegrees, nudgeForView, settleTwist } from './view-rotation.js';
import { Select } from './ui/Select.js';
import { FileRow, REVEAL_LABEL } from './ui/FileRow.js';
import { worldZ as walkWorldZ, planY as walkPlanY, M as walkMetres } from './gear3d/frame.js';
import { seatControl } from './seat-control.js';
import { findSavedView, parseSavedView } from '../../format/saved-views.js';

declare global {
  interface Window {
    groundplan: GroundplanApi;
  }
}

const api = window.groundplan;

type LayerGroupId = 'structure' | 'content' | 'markup';
type SelectionScope =
  | { kind: 'layer'; id: string }
  | { kind: 'group'; id: LayerGroupId };

interface LayerListItem {
  selectId: number;
  label: string;
  kind: string;
  x?: number;
  y?: number;
  searchText: string;
}

/** Small type glyph for a row in the Layers tree, from its readable kind. */
function layerItemIcon(kind: string) {
  const k = kind.toLowerCase();
  if (k.includes('text') || k.includes('label')) return <IconText size={12} />;
  if (k.includes('line') || k.includes('wall')) return <IconDrawLine size={12} />;
  if (k.includes('rect') || k.includes('stage') || k.includes('deck')) return <IconDrawRect size={12} />;
  if (k.includes('ellipse') || k.includes('circle') || k.includes('round')) return <IconDrawEllipse size={12} />;
  if (k.includes('arc') || k.includes('curve')) return <IconDrawArc size={12} />;
  if (k.includes('poly')) return <IconDrawPolygon size={12} />;
  if (k.includes('dimension')) return <IconDimension size={12} />;
  if (k.includes('chair') || k.includes('seat')) return <IconChair size={12} />;
  return <IconStar size={12} />;
}

/** What the Properties chip calls each selection kind; the catch-all shows none. */
const SELECTION_KIND_WORDS: Record<string, string | undefined> = {
  table: 'Table',
  chair: 'Chair',
  stage: 'Stage',
  wall: 'Wall',
  label: 'Text',
  mixed: 'Mixed selection',
};

/** A file class (RVSegmentRect) as a person would say it (Rectangle). */
const itemKind = shapeWord;

const LAYER_GROUPS: Array<{
  id: LayerGroupId;
  label: string;
  description: string;
}> = [
  { id: 'structure', label: 'Room', description: 'Walls and zones' },
  { id: 'content', label: 'Gear', description: 'Gear and shapes' },
  { id: 'markup', label: 'Markup', description: 'Measurements and text, each on its own layer' },
];

/**
 * The layers a production actually works in.
 *
 * These replace the five GEOMETRY layers the panel used to show — walls,
 * regions, furniture, annotation, other — which describe how the file stores a
 * shape and tell a user nothing about what the shape is for. Nobody switches
 * off "furniture"; they switch off everything that is not Video.
 *
 * The ids, order and match rules are `DEFAULT_LAYERS` in `format/layers.ts`,
 * which has carried this taxonomy since before the panel could show it. What
 * is added here is what the interface needs and the format does not care
 * about: a tint for the swatch, and a plain description.
 */
const LAYERS: Array<{
  id: string;
  label: string;
  description: string;
  tint: string;
  group: LayerGroupId;
}> = [
  {
    id: 'architecture',
    label: 'Architecture',
    description: 'Walls, doors, columns, and room edges',
    tint: '#949494',
    group: 'structure',
  },
  {
    id: 'staging',
    label: 'Staging',
    description: 'Stages, risers, decks, and stairs',
    tint: '#a9743c',
    group: 'structure',
  },
  {
    id: 'seating',
    // The three headings the printed legend splits this layer into.
    label: 'Seating, tables, crew',
    description: 'Chairs, tables, and the people drawn at them',
    tint: '#438fe8',
    group: 'content',
  },
  {
    id: 'video',
    label: 'Video',
    description: 'Screens, projectors, LED, and cameras',
    tint: '#2f9e8f',
    group: 'content',
  },
  {
    id: 'lighting',
    label: 'Lighting',
    description: 'Fixtures, truss, and washes',
    tint: '#d99a29',
    group: 'content',
  },
  {
    id: 'rigging',
    label: 'Rigging',
    description: 'Truss, motors, hoists, and points',
    tint: '#7a6a5d',
    group: 'content',
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'Speakers, subs, consoles, and mics',
    tint: '#9173cf',
    group: 'content',
  },
  {
    id: 'power',
    label: 'Power & data',
    description: 'Cable runs, feeders, distros, and DMX',
    tint: '#c2504a',
    group: 'content',
  },
  {
    id: 'drape',
    label: 'Drape & scenic',
    description: 'Masking, pipe, backdrops, and scenic',
    tint: '#6b7f52',
    group: 'content',
  },
  {
    id: 'catering',
    label: 'Catering',
    description: 'Bars, buffets, and service points',
    tint: '#b5763f',
    group: 'content',
  },
  {
    id: 'measurements',
    label: 'Measurements',
    description: 'Dimension lines and their lengths',
    tint: '#e5484d',
    group: 'markup',
  },
  {
    id: 'annotation',
    label: 'Text',
    description: 'Labels and plan notes',
    tint: '#51b879',
    group: 'markup',
  },
];

const PRINT_PAPERS: Record<string, { width: number; height: number; label: string }> = {
  Letter: { width: 8.5, height: 11, label: 'Letter · 8.5 × 11 in' },
  Legal: { width: 8.5, height: 14, label: 'Legal · 8.5 × 14 in' },
  Tabloid: { width: 11, height: 17, label: 'Tabloid · 11 × 17 in' },
  A4: { width: 8.27, height: 11.69, label: 'A4 · 210 × 297 mm' },
  A3: { width: 11.69, height: 16.54, label: 'A3 · 297 × 420 mm' },
};

/** What a plan's own title block says, on top of the show details. */
type SheetText = { sheetNote?: string; drawnBy?: string; revision?: string };

const PRINT_SCALES: Array<{ id: string; label: string; inchesPerFoot: number }> = [
  { id: '1/16', label: '1/16″ = 1′-0″', inchesPerFoot: 1 / 16 },
  { id: '3/32', label: '3/32″ = 1′-0″', inchesPerFoot: 3 / 32 },
  { id: '1/8', label: '1/8″ = 1′-0″', inchesPerFoot: 1 / 8 },
  { id: '3/16', label: '3/16″ = 1′-0″', inchesPerFoot: 3 / 16 },
  { id: '1/4', label: '1/4″ = 1′-0″', inchesPerFoot: 1 / 4 },
  { id: 'fit', label: 'Fit to page · not to scale', inchesPerFoot: 0 },
];

export interface Doc {
  path: string;
  name: string;
  container: string;
  repaired: boolean;
  byteLength: number;
  warnings: number;
  warningSamples: string[];
  scene: Scene;
  editable: boolean;
  dirty: boolean;
  canUndo: boolean;
  undoSteps: number;
  canRedo: boolean;
  revision: number;
  /** True until a crash-journal version is deliberately saved. */
  recovered: boolean;
  /** Persistent warning when an association sidecar could not be applied safely. */
  dimensionWarning?: string;
  annotationCapabilities: {
    label: boolean;
    dimension: boolean;
    dimensionLine: boolean;
  };
  identity?: { date: string; venue: string; event: string; contact: string };
  hasRoom?: boolean;
  /** Patch cables plus runs drawn by hand. */
  cableCount?: number;
}

interface Selection {
  nodeId: number;
  cls: string;
  /** What it is, in words: Line, Ellipse, Dimension. */
  kindWord?: string;
  name?: string;
  text?: string;
  color?: number;
  canDelete: boolean;
  canRelabel: boolean;
  widthUnits: number;
  heightUnits: number;
  x: number;
  y: number;
  /** Absolute angle when the file stores one; null = rotate-by only. */
  angleDegrees: number | null;
  /** Actual chairs currently associated with a selected table. */
  squareToPlan?: boolean;
  chairsAround?: number;
  /** What an LED wall built here was built from. */
  ledWall?: BuiltLedWall;
  textStyle?: {
    family: string;
    size: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strikeOut: boolean;
    angleDegrees: number;
  };
  pointPaths: EditablePointPath[];
  /** A line, rectangle or curve drawn on the sheet; see SelectionInfo in main. */
  line?: { length: number | null; angleDegrees: number | null; weight: number; dash: number };
  dimension?: {
    length: number;
    angleDegrees: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
}

interface FileEntry {
  path: string;
  name: string;
  extension: string;
  size: number;
}

type ArrangeMode = Parameters<GroundplanApi['arrange']>[0];
type RecentFile = Awaited<ReturnType<GroundplanApi['recentFiles']>>[number];
type RecoveryEntry = Awaited<ReturnType<GroundplanApi['recoveryList']>>[number];
type PlanFolderState = Awaited<ReturnType<GroundplanApi['planFoldersList']>>;
type Workspace = 'plan' | 'gear' | 'inventory';
type PlanRailSource = 'recent' | 'collections' | 'folder' | 'equipment';
type EquipmentSource = 'inventory' | 'gear' | 'plan';
type InspectorTab = PaneId;
/** Rail tools that draw on the flat plan. The 3D view hides them; Top brings them back. */
const FLAT_ONLY_TOOLS = new Set(['direct-select', 'hand', 'measure', 'line', 'rect', 'ellipse', 'arc', 'dimension']);
/** Front and Side look at the plan from the side: nothing can be drawn or placed there. */
const TOP_ONLY_TOOLS = new Set([...FLAT_ONLY_TOOLS, 'add-text', 'power-cable', 'signal-cable', 'av-pair']);

/** Whether the tool in hand has something to do in this view. */
function toolWorksIn(tool: Tool, view: PlanViewMode): boolean {
  if (view === 'top' || tool.kind === 'select') return true;
  // A half-drawn room waits for Top: its corners are not thrown away.
  if (tool.kind === 'path' && tool.path.what === 'room') return true;
  if (view !== '3d') return false;
  if (tool.kind === 'stamp') return tool.stamp.what !== 'label';
  return tool.kind === 'path' && tool.path.what !== 'arc';
}

function placeMethodStatus(method?: string, name?: string): string {
  const item = name ? ` ${name}` : '';
  return !method || method === 'box' ? `Placed${item} as a sized box` : `Placed${item}`;
}

type ToolbarMenuKind = 'view' | 'plan' | 'app' | 'help' | 'snap' | 'open' | 'beside' | 'tab';

interface PlanTab {
  path: string;
  name: string;
  dirty: boolean;
  editable: boolean;
}

/** One foot in logical units — duplicate offset and coarse layout. */
/**
 * Dock width bounds.
 *
 * The floor is what the Inspect panel's three-up tab strip and its widest
 * layer row need before they start clipping words; the old 252px column was
 * below it, which is why "Plan struct…", "Walls & str…" and the plan's own
 * name were all truncated. The ceiling keeps the drawing the larger half of
 * the window on a 1280px laptop screen.
 */
const DOCK_MIN_WIDTH = 280;
const DOCK_MAX_WIDTH = 560;
const DOCK_WIDTH = 340;

const FOOT = 120;
const UNITS_PER_INCH = 10;

function formatBytes(n: number): string {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
}

function formatRecentTime(timestamp: number): string {
  if (!timestamp) return 'Previously opened';
  const then = new Date(timestamp);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startThen = new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime();
  const days = Math.round((startToday - startThen) / 86_400_000);
  if (days === 0) {
    return `Today, ${then.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return then.toLocaleDateString([], { weekday: 'long' });
  return then.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: then.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** Legacy COLORREF stores bytes as BGR; CSS colours are written as RGB. */
function colorRefToHex(color: number): string {
  const r = color & 0xff;
  const g = (color >> 8) & 0xff;
  const b = (color >> 16) & 0xff;
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

function hexToColorRef(hex: string): number | null {
  const match = hex.match(/^#([0-9a-f]{6})$/i);
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return r | (g << 8) | (b << 16);
}

installFieldUndoTracking();

/** A new dimension is one thing to select: its line. The text follows the line. */
function withoutDimensionTexts(created: number[], doc: Doc): number[] {
  if (created.length < 2) return created;
  const texts = dimensionLabels(doc.scene.primitives);
  const made = new Set(created);
  return created.filter((id) => !made.has(texts.get(id) ?? -1));
}

/** Right-click rows that open editing tools or are only for planning, left out while presenting. */
const PRESENT_HIDES = new Set(['ask-ai', 'copy', 'properties', 'snap', 'layer', 'select-all']);
const PRESENTING = 'Presenting. Press Esc to go back and edit.';

export function App() {
  const [openDoc, setDoc] = useState<Doc | null>(null);
  /**
   * How much chrome surrounds the plan. `hidden` (Tab) drops the side panels
   * and the tool rail; `present` (F) also drops the toolbar and status bar so a
   * client sees only the drawing. Esc or the same key brings everything back.
   */
  const [chrome, setChrome] = useState<'normal' | 'hidden' | 'present'>('normal');
  // Presenting is for looking: for as long as it lasts, everything that asks
  // whether the plan can be changed is told no. Saving asks `openDoc`.
  const doc = useMemo(
    () => (openDoc && chrome === 'present' ? { ...openDoc, editable: false, canUndo: false, canRedo: false } : openDoc),
    [openDoc, chrome],
  );
  const [planTabs, setPlanTabs] = useState<PlanTab[]>([]);
  const planTabPaths = useRef(new Set<string>());
  planTabPaths.current = new Set(planTabs.map((tab) => tab.path));
  const [activePlanPath, setActivePlanPath] = useState<string | null>(null);
  const [planClipboard, setPlanClipboard] = useState<{ count: number; sourceName: string } | null>(null);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [openPlanChooserOpen, setOpenPlanChooserOpen] = useState(false);
  const [startNewRoomOutline, setStartNewRoomOutline] = useState(false);
  const [customRoomPrefs, setCustomRoomPrefs] = useState<CustomRoomPrefs | null>(null);
  /** Sticky custom-draw recovery until the outline exists or the empty plan is discarded. */
  const [awaitingRoomOutline, setAwaitingRoomOutline] = useState(false);
  /**
   * New Plan → Custom writes an empty file first, then the user traces walls.
   * Kept in a ref so cancelling/re-arming the outline tool cannot drop the
   * "save once the room exists" promise before createRoom runs.
   */
  const saveNewRoomOutlineRef = useRef(false);
  /** How lengths are shown and typed. Mirrors the drawing setting. */
  const [unitSystem, setUnitSystem] = useState<'imperial' | 'metric'>('imperial');
  const [folder, setFolder] = useState<string | null>(null);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  /** Set while the browsed folder's drive is unplugged or unreadable. */
  const [folderUnavailable, setFolderUnavailable] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [planFolders, setPlanFolders] = useState<PlanFolderState | null>(null);
  const [selectedPlanFolderId, setSelectedPlanFolderId] = useState<string | null>(null);
  const [planFolderWorkspaceOpen, setPlanFolderWorkspaceOpen] = useState(false);
  const [planFolderEditor, setPlanFolderEditor] = useState<
    { kind: 'create' | 'rename'; folderId?: string } | null
  >(null);
  const [planFolderDraft, setPlanFolderDraft] = useState('');
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [visible, setVisible] = useState<Set<string>>(new Set(LAYERS.map((l) => l.id)));
  /**
   * Layers that are drawn but not touchable.
   *
   * `LayerDefinition.locked` has existed in the format since the layer system
   * was written, and `itemEditable()` has been enforcing it for just as long —
   * against a layer set no user could reach. This is that flag, finally
   * connected to a checkbox.
   */
  const [lockedLayers, setLockedLayers] = useState<Set<string>>(new Set(['architecture']));

  // Clicking into a measurement field selects what is there, so typing
  // replaces it. The fields show their value in place, and a click used to
  // drop the caret at the end: typing 10' into a spacing that read 10' gave
  // 10'10', a size the user never asked for. Free text is left alone.
  useEffect(() => {
    const MEASUREMENT = /^[\s\d.,'"’”°x×+-]*(ft|in|cm|mm|m|pt|%)?[\s\d.,'"’”°]*$/i;
    const onFocusIn = (event: FocusEvent) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.type !== 'text' && input.type !== 'number') return;
      if (input.readOnly || !input.value.trim() || !MEASUREMENT.test(input.value)) return;
      input.select();
      // The mouseup that ends the focusing click would put the caret back.
      const keep = (up: MouseEvent) => up.preventDefault();
      input.addEventListener('mouseup', keep, { once: true });
      window.setTimeout(() => input.removeEventListener('mouseup', keep), 500);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);
  // Figma-style eye and lock on single items in the Layers tree. Kept for the
  // open plan only, like the layer toggles above.
  const [hiddenObjectIds, setHiddenObjectIds] = useState<Set<number>>(() => new Set());
  const [lockedObjectIds, setLockedObjectIds] = useState<Set<number>>(() => new Set());
  /** A click landed on something locked: say which and offer Unlock. */
  const [lockedNotice, setLockedNotice] = useState<{ id: number; layer: string; itemLocked: boolean } | null>(null);
  const lockedNoticeTimer = useRef<number | null>(null);
  /** Layers left off the printed sheet, by id. */
  const [unprintedLayers, setUnprintedLayers] = useState<Set<string>>(new Set());

  /** The layers that reach a sheet: visible, and not held back from print. */
  const printableLayers = useMemo(
    () => new Set([...visible].filter((id) => !unprintedLayers.has(id))),
    [visible, unprintedLayers],
  );
  /**
   * The plan sheet. `null` follows the interface theme (black canvas in dark
   * mode, as the agreed design has it); true or false is the user's choice,
   * from Settings or the Sheet button.
   */
  const [paperChoice, setPaperChoice] = useState<boolean | null>(null);
  const [appearance, setAppearance] = useState<SettingsAppPreferences['appearance']>(() => {
    const saved = localStorage.getItem('groundplan:appearance');
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system';
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const darkMode = appearance === 'dark' || (appearance === 'system' && systemDark);
  const paper = paperChoice ?? !darkMode;
  // Overlays portaled to <body> (command palette) read the theme from here.
  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
  }, [darkMode]);
  const setPaper = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setPaperChoice((choice) => {
      const current = choice ?? !darkMode;
      return typeof next === 'function' ? next(current) : next;
    });
  }, [darkMode]);
  const [density, setDensity] = useState<SettingsAppPreferences['density']>(
    () => localStorage.getItem('groundplan:density') === 'compact' ? 'compact' : 'comfortable',
  );
  const [showTooltips, setShowTooltips] = useState(
    () => localStorage.getItem('groundplan:tooltips') !== 'false',
  );
  /**
   * The whole workspace, as one value.
   *
   * Every panel below is DERIVED from this. Nothing else in the component may
   * open or close one: the reducer in `workspace.ts` owns which mode is live,
   * which overlays survive it, and what Escape unwinds. That is what stops a
   * panel being left behind by a code path that forgot about it.
   */
  const [workspace, dispatchWorkspace] = useReducer(workspaceReducer, INITIAL_WORKSPACE);
  /**
   * The mode each open plan was last left in, by path.
   *
   * Switching between two plans should not reset your working context, but a
   * mode is a fact about a PLAN, not about the app. Persisting one globally —
   * "restore whatever I quit in" — leaks a mode from one show file onto a
   * different one opened tomorrow, which is the same class of bug as landing
   * everything in Place. Memory is per plan, and per session.
   */
  const modeByPlan = useRef(new Map<string, WorkspaceMode>());
  const panels = useMemo(() => panelsFor(workspace), [workspace]);
  const {
    railOpen,
    inspectorOpen,
    toolDockOpen,
    createDialogOpen,
    refineRoomOpen,
    seatingOpen,
    calculatorOpen,
    wallEditLive,
  } = panels;
  const planRailSource = panels.railSource as PlanRailSource;
  const roomWorkspaceFocus = workspace.roomFocus;
  const wallsEditArmed = workspace.overlays.includes('wall-edit');

  const enterMode = useCallback((mode: WorkspaceMode) => dispatchWorkspace({ type: 'enter', mode }), []);
  const openOverlay = useCallback((overlay: Overlay) => dispatchWorkspace({ type: 'open-overlay', overlay }), []);
  const closeOverlay = useCallback((overlay: Overlay) => dispatchWorkspace({ type: 'close-overlay', overlay }), []);
  const setRoomWorkspaceFocus = useCallback(
    (focus: 'walls' | 'room') => dispatchWorkspace({ type: 'room-focus', focus }),
    [],
  );
  /**
   * One width for every Plan dock panel.
   *
   * Browse, Place, Inspect and Setup used to be 216px, 216px, 252px and
   * 320-400px respectively — four widths for four panels that are never on
   * screen together, so switching mode resized the drawing. The user sets this
   * once by dragging the dock edge and every panel honours it.
   */
  const [dockWidth, setDockWidth] = useState(() => {
    const saved = Number(localStorage.getItem('groundplan:dock-width'));
    return Number.isFinite(saved) && saved >= DOCK_MIN_WIDTH && saved <= DOCK_MAX_WIDTH ? saved : DOCK_WIDTH;
  });
  const dockResizeRef = useRef<HTMLButtonElement | null>(null);
  const [toolDockCompact, setToolDockCompact] = useState(
    () => localStorage.getItem('groundplan:tool-dock-compact') === 'true',
  );
  const [toolDockSide, setToolDockSide] = useState<PlanToolDockSide>(() => {
    const saved = localStorage.getItem('groundplan:tool-dock-side');
    return saved === 'right' || saved === 'floating' ? saved : 'left';
  });
  const [toolDockPosition, setToolDockPosition] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('groundplan:tool-dock-position') ?? 'null') as unknown;
      if (
        saved &&
        typeof saved === 'object' &&
        'x' in saved &&
        'y' in saved &&
        typeof saved.x === 'number' &&
        typeof saved.y === 'number'
      ) {
        return { x: Math.max(0, saved.x), y: Math.max(0, saved.y) };
      }
    } catch {
      // A malformed preference should never keep the editor from opening.
    }
    return { x: 12, y: 12 };
  });
  const [toolDockOrder, setToolDockOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('groundplan:tool-dock-order') ?? '[]') as unknown;
      return Array.isArray(saved)
        ? saved
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id === 'text' ? 'add-text' : id)
        : [];
    } catch {
      return [];
    }
  });
  const [toolDockHidden, setToolDockHidden] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('groundplan:tool-dock-hidden') ?? '[]') as unknown;
      // Add Text is a promoted core tool. A legacy hidden `text` preference
      // must not make the newly requested control disappear on first launch.
      return Array.isArray(saved)
        ? saved.filter((id): id is string => typeof id === 'string' && id !== 'text')
        : [];
    } catch {
      return [];
    }
  });
  const [fitToken, setFitToken] = useState(0);
  /** The same for Front and Side. */
  const [elevationFit, setElevationFit] = useState(0);
  /** Counts plans opened into this window. */
  const [planOpened, setPlanOpened] = useState(0);
  /** The recovered-plan note was read and put away. */
  const [recoveredHidden, setRecoveredHidden] = useState(false);
  /** The part of each open plan being worked on, carried between Top and 3D and kept while another tab shows. */
  const viewSpots = useRef(new Map<string, { current: ViewSpot | null }>());
  const viewSpotFor = (path: string) => {
    let spot = viewSpots.current.get(path);
    if (!spot) viewSpots.current.set(path, (spot = { current: null }));
    return spot;
  };
  /** Top, Front, Side or 3D, as each open plan was left. */
  const viewKinds = useRef(new Map<string, PlanViewMode>());
  /** Zoom in / out from a command (deck buttons); n bumps on each press. */
  const [zoomRequest, setZoomRequest] = useState({ factor: 1, n: 0 });
  /**
   * Take the user to items: every view frames `ids` (the plan centres on
   * x, y with `span` across) each time `n` changes. See jumpToItems.
   */
  const [focusRequest, setFocusRequest] = useState<{
    x: number;
    y: number;
    span: number;
    n: number;
    ids: number[];
    ringSpan?: number;
  }>({ x: 0, y: 0, span: 0, n: 0, ids: [] });
  /**
   * How far this window's plan view is turned, in degrees clockwise on screen.
   * The plan itself never turns (view-rotation.ts), so this is not saved with
   * the document and never reaches print or export.
   */
  const [viewRotation, setViewRotation] = useState(0);
  /** Labels keep their north-up angle when the view turns (a preference). */
  const [levelLabels, setLevelLabels] = useState(() => {
    try {
      return window.localStorage.getItem('groundplan.levelLabels') === '1';
    } catch {
      return false;
    }
  });
  const toggleLevelLabels = useCallback(() => {
    setLevelLabels((on) => {
      const next = !on;
      try {
        window.localStorage.setItem('groundplan.levelLabels', next ? '1' : '0');
      } catch {
        // Private storage off: the choice lasts this session.
      }
      return next;
    });
  }, []);
  const viewRotationRef = useRef(0);
  viewRotationRef.current = viewRotation;
  const turnView = useCallback(
    (to: number, how: 'by' | 'to' = 'to') => {
      const next = normalizeDegrees(how === 'by' ? viewRotationRef.current + to : to);
      viewRotationRef.current = next;
      setViewRotation(next);
      return next;
    },
    [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  /** An open right-click menu, and what it was opened on. */
  const [contextMenu, setContextMenu] = useState<
    | {
        kind: 'plan';
        at: { x: number; y: number };
        nodeId: number | null;
        /** Where on the plan, for Paste here. */
        plan: { x: number; y: number };
        /** Everything selectable under the pointer, nearest first. */
        stack: Array<{ id: number; name: string }>;
      }
    | { kind: 'layer'; at: { x: number; y: number }; layerId: string }
    | null
  >(null);
  const [selectionScope, setSelectionScope] = useState<SelectionScope | null>(null);
  /** The details panel describes one object; with a group, that is the first. */
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [textEditingId, setTextEditingId] = useState<number | null>(null);
  const [textEditingOriginal, setTextEditingOriginal] = useState<string | null>(null);
  const commitTextEditingRef = useRef<(close?: boolean) => Promise<boolean>>(async () => true);
  const [textStyleDraft, setTextStyleDraft] = useState({
    family: 'Arial',
    size: 9,
    bold: false,
    italic: false,
    underline: false,
    strikeOut: false,
    angleDegrees: 0,
  });
  const [textSizeDraft, setTextSizeDraft] = useState('9');
  const [textRotationDraft, setTextRotationDraft] = useState('0');
  const [sizeDraft, setSizeDraft] = useState({ width: '', height: '' });
  const [positionDraft, setPositionDraft] = useState({ x: '', y: '' });
  const [angleAbsoluteDraft, setAngleAbsoluteDraft] = useState('');
  /** Illustrator-style constrain width/height proportions. */
  const [sizeAspectLocked, setSizeAspectLocked] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [planBackground, setPlanBackground] = useState<PlanBackground | null>(null);
  const [objectSnap, setObjectSnap] = useState(true);
  // Mirrored here because a plan passed at launch opens before settings arrive.
  const [autoFitOnOpen, setAutoFitOnOpen] = useState(() => localStorage.getItem('groundplan:auto-fit') !== 'false');
  const [wheelPrimary, setWheelPrimary] = useState<'pan' | 'zoom'>('pan');
  const [wheelInvertZoom, setWheelInvertZoom] = useState(false);
  /** Settings → Default colours → Measurements, for the live Measure readout. */
  const [measureColor, setMeasureColor] = useState<string | undefined>(undefined);
  const [openPropertiesOnSelect, setOpenPropertiesOnSelect] = useState(true);
  const [seated3d, setSeated3d] = useState(false);
  const [showStackPeek, setShowStackPeek] = useState(true);
  const [showSightlineMarkers, setShowSightlineMarkers] = useState(false);
  /** Cable mode: the patch list docked under the plan, with cable lines drawn between gear. */
  const [cableMode, setCableMode] = useState(false);
  /** The default sheet last read from the settings. */
  const sheetSettingRef = useRef<string | null>(null);
  const [patchReport, setPatchReport] = useState<PatchReport | null>(null);
  const [activePatchId, setActivePatchId] = useState<string | null>(null);
  const [nudgeStep, setNudgeStep] = useState(UNITS_PER_INCH);
  const [fineNudgeStep, setFineNudgeStep] = useState(1);
  const [bulkDeleteWarning, setBulkDeleteWarning] = useState(25);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const closeChangelog = useCallback(() => setChangelogOpen(false), []);
  const [appVersion, setAppVersion] = useState('');
  useEffect(() => {
    void api.appVersion?.().then(setAppVersion).catch(() => undefined);
  }, []);
  const [guideOpen, setGuideOpen] = useState(false);
  /* Ask AI (ai/): the panel, and the request being typed. The draft lives here
     so Home, search and Plan check can hand one over, and closing keeps it. */
  const [askOpen, setAskOpen] = useState(false);
  const [askDraft, setAskDraft] = useState('');
  const [guideTab, setGuideTab] = useState<GuideTab>('quick');
  const [guideSeen, setGuideSeen] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_SEEN_KEY) === '1';
    } catch {
      return true;
    }
  });
  const [hoverTip, setHoverTip] = useState<{
    text: string;
    left: number;
    top: number;
    placement: 'below' | 'above';
  } | null>(null);
  const tipSourceRef = useRef<HTMLElement | null>(null);

  const clearHoverTip = useCallback(() => {
    const source = tipSourceRef.current;
    if (source) {
      const native = source.getAttribute('data-native-title');
      if (native != null) {
        source.setAttribute('title', native);
        source.removeAttribute('data-native-title');
      }
      tipSourceRef.current = null;
    }
    setHoverTip(null);
  }, []);

  /**
   * Tips only for icon-only / unlabeled controls. Buttons that already show a
   * word caption (New, Open, Setup, Bring to front…) skip the hover card.
   */
  const controlNeedsHoverTip = useCallback((control: HTMLElement): boolean => {
    if (control.dataset.tooltipForce === 'true') return true;
    // Its menu is open: the tip would lie over the first line.
    if (control.hasAttribute('aria-haspopup') && control.getAttribute('aria-expanded') === 'true') return false;
    if (control.hasAttribute('data-no-tooltip') || control.closest('[data-no-tooltip]')) return false;

    // A caption cut short with "..." needs the whole of it on hover.
    const cut = (el: Element) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow === 'ellipsis';
    if (control.dataset.tooltip && (cut(control) || Array.from(control.querySelectorAll('span, strong')).some(cut))) return true;

    const isWordy = (value: string) => {
      const t = value.replace(/\s+/g, ' ').trim();
      if (!t) return false;
      // Single formatting glyphs (B / I / U) still need a tip.
      if (/^[BIU]$/i.test(t)) return false;
      // Real captions: New, Open, Inspector, Show all, Face 0°, …
      return /[A-Za-z]{2,}/.test(t);
    };

    for (const child of Array.from(control.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.matches('svg, img, [aria-hidden="true"], .num, .badge, .dot, .plan-tab-dirty')) continue;
      // A caption hidden in a narrow window (step tiles) doesn't count.
      if (isWordy(child.textContent ?? '') && getComputedStyle(child).fontSize !== '0px') return false;
    }

    const directText = Array.from(control.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join(' ');
    if (isWordy(directText)) return false;

    return true;
  }, []);

  const showHoverTipFor = useCallback((target: EventTarget | null) => {
    if (!showTooltips) {
      clearHoverTip();
      return;
    }
    const el = target instanceof Element ? target : null;
    if (!el) {
      clearHoverTip();
      return;
    }
    const control = el.closest(
      'button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], a.btn, .icon-btn, .text-action, [data-tooltip]',
    ) as HTMLElement | null;
    if (!control || !controlNeedsHoverTip(control)) {
      clearHoverTip();
      return;
    }

    const text =
      control.getAttribute('data-tooltip')?.trim() ||
      control.getAttribute('title')?.trim() ||
      control.getAttribute('aria-label')?.trim() ||
      control.getAttribute('data-native-title')?.trim() ||
      '';
    if (!text) {
      clearHoverTip();
      return;
    }

    if (tipSourceRef.current && tipSourceRef.current !== control) {
      const prev = tipSourceRef.current;
      const native = prev.getAttribute('data-native-title');
      if (native != null) {
        prev.setAttribute('title', native);
        prev.removeAttribute('data-native-title');
      }
    }
    tipSourceRef.current = control;
    // Suppress the slow native title tooltip while ours is visible.
    if (control.hasAttribute('title') && !control.hasAttribute('data-native-title')) {
      control.setAttribute('data-native-title', control.getAttribute('title') ?? '');
      control.removeAttribute('title');
    }

    const bounds = control.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 12, bounds.left + bounds.width / 2));
    const below = bounds.bottom + 10;
    const placement: 'below' | 'above' =
      below + 44 > window.innerHeight - 8 && bounds.top > 56 ? 'above' : 'below';
    const top =
      placement === 'below'
        ? Math.min(window.innerHeight - 12, below)
        : Math.max(12, bounds.top - 10);
    setHoverTip({ text, left, top, placement });
  }, [showTooltips, clearHoverTip, controlNeedsHoverTip]);

  const handleAppPointerOver = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      showHoverTipFor(event.target);
      // Off means off: the browser's own tip would still show the title of a
      // button, so it moves to where only a screen reader finds it.
      if (showTooltips || !(event.target instanceof Element)) return;
      const control = event.target.closest('button[title], [role="button"][title], [role="tab"][title]');
      const title = control?.getAttribute('title');
      if (!control || !title) return;
      if (!control.hasAttribute('aria-label') && !control.textContent?.trim()) control.setAttribute('aria-label', title);
      control.setAttribute('data-native-title', title);
      control.removeAttribute('title');
    },
    [showHoverTipFor, showTooltips],
  );

  const handleAppPointerOut = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const from = event.target instanceof Element
        ? event.target.closest('button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], a.btn, .icon-btn, .text-action, [data-tooltip]')
        : null;
      const to = event.relatedTarget instanceof Element
        ? event.relatedTarget.closest('button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], a.btn, .icon-btn, .text-action, [data-tooltip]')
        : null;
      if (from === to) return;
      if (to) showHoverTipFor(to);
      else clearHoverTip();
    },
    [showHoverTipFor, clearHoverTip],
  );

  const handleAppFocus = useCallback(
    (event: ReactFocusEvent<HTMLElement>) => {
      // Only for people moving by keyboard. A click focuses its button too, and
      // the tip would then sit on top of the menu that click opened.
      if (isRestoringFocus() || !(event.target instanceof Element) || !event.target.matches(':focus-visible')) return;
      showHoverTipFor(event.target);
    },
    [showHoverTipFor],
  );

  const handleAppBlur = useCallback(
    (event: ReactFocusEvent<HTMLElement>) => {
      const next = event.relatedTarget instanceof Element
        ? event.relatedTarget.closest('button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], a.btn, .icon-btn, .text-action, [data-tooltip]')
        : null;
      if (next) showHoverTipFor(next);
      else clearHoverTip();
    },
    [showHoverTipFor, clearHoverTip],
  );
  const [shapeWizardOpen, setShapeWizardOpen] = useState(false);
  const [shapeWizardSeed, setShapeWizardSeed] = useState<import('./ShapeEditorWizard.js').ShapeWizardSeed | null>(
    null,
  );
  const [buildStageOpen, setBuildStageOpen] = useState(false);
  const [buildLedWallOpen, setBuildLedWallOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  /** Last structured action ID — shown in the status bar for agents and power users. */
  const [lastCommandId, setLastCommandId] = useState<CommandId | null>(null);
  // The full kit shape, not a subset: the recommendation reads seatingKinds,
  // hasStage and extentFt, and a locally-narrowed type would silently drop them.
  const [layoutKits, setLayoutKits] = useState<ShowKitInfo[]>([]);

  /**
   * The current brief, readable from callbacks defined before the state is.
   *
   * Room creation happens well above the brief state in this file and needs to
   * know what the show asked for; a ref keeps that one read out of a dependency
   * array that already has fourteen entries.
   */
  const showBriefRef = useRef<ShowBrief | null>(null);
  const [kitsBusy, setKitsBusy] = useState(false);
  const [newItemEditor, setNewItemEditor] = useState<EditableInventoryItem | null>(null);
  const [newItemProvisional, setNewItemProvisional] = useState(false);
  /* The ribbon's overflow. Open a folder, flip the theme, settings, shortcuts:
     four controls that a user touches once a session but that sat in the strip
     permanently, and were the first things pushed off the right edge on a
     narrow window. All four are also on ⌘K and the application menu. */
  /**
   * The View and More menus on the top bar. Both are the same styled menu as
   * the right-click one, so every menu in the app reads and behaves alike.
   */
  const [toolbarMenu, setToolbarMenu] = useState<{
    kind: ToolbarMenuKind;
    at: { x: number; y: number };
    anchor: HTMLElement;
    /** The plan a tab's own menu is about. */
    path?: string;
  } | null>(null);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  /** Two-point site-plan calibrate: collect plan points, then scale underlay. */
  const [bgCalibratePoints, setBgCalibratePoints] = useState<Array<{ x: number; y: number }> | null>(
    null,
  );
  /** The real length typed for the two clicked points. */
  const [bgCalibrateLength, setBgCalibrateLength] = useState('');
  /**
   * Set while a new plan's trace image is being scaled: when scaling ends
   * (applied or skipped) the image locks and the room outline takes over.
   */
  const [traceSetup, setTraceSetup] = useState(false);
  const traceSetupRef = useRef(false);
  traceSetupRef.current = traceSetup;
  /**
   * New plan from a site plan: the image's width when it was added, until it
   * is given a real size. Closing the image panel with this still true starts
   * the two-point scale, or the room would be traced at a made-up size.
   */
  const siteImageRef = useRef<{ width: number | null } | null>(null);
  const [allocationSummary, setAllocationSummary] = useState<{
    short: number;
    ok: number;
    untracked: number;
  } | null>(null);
  /** Per-item need vs stock for the live pull sheet in the Assets panel. */
  const [allocationLines, setAllocationLines] = useState<
    Map<string, { name: string; placed: number; owned: number | null; shortfall: number; state: string }>
  >(new Map());
  const [roomSizeText, setRoomSizeText] = useState<string | null>(null);
  const [roomCeilingHeight, setRoomCeilingHeight] = useState<number>(0);
  const [elevationDraft, setElevationDraft] = useState('');
  const [elevationKey, setElevationKey] = useState<string | null>(null);
  /** The height box when several items are picked: one height for the lot. */
  const [manyHeightDraft, setManyHeightDraft] = useState('');
  /** The seats graded, as Rate seats grades them in 3D; null when Sightlines is off. */
  const [sightlineMarkers, setSightlineMarkers] = useState<PlanSeatRating[] | null>(null);
  const [setupCompleted, setSetupCompleted] = useState({
    stage: false,
    insert: false,
    repeat: false,
    seating: false,
    print: false,
  });
  const [dimLengthDraft, setDimLengthDraft] = useState('');
  const [dimAngleDraft, setDimAngleDraft] = useState('');
  const [dimScaleDraft, setDimScaleDraft] = useState('');
  const [armedInventoryId, setArmedInventoryId] = useState<string | null>(null);
  const [recentInventory, setRecentInventory] = useState<Array<{ id: string; name: string }>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('groundplan:recent-inventory') ?? '[]');
      return Array.isArray(saved)
        ? saved
            .filter(
              (row): row is { id: string; name: string } =>
                !!row && typeof row.id === 'string' && typeof row.name === 'string',
            )
            .slice(0, 8)
        : [];
    } catch {
      return [];
    }
  });
  const [rotationDraft, setRotationDraft] = useState('15');
  const [facingDraft, setFacingDraft] = useState('15');
  const [arrayColsDraft, setArrayColsDraft] = useState('7');
  const [arrayRowsDraft, setArrayRowsDraft] = useState('1');
  const [arrayGapXDraft, setArrayGapXDraft] = useState('');
  const [arrayGapYDraft, setArrayGapYDraft] = useState('');
  const [arrayDirection, setArrayDirection] = useState<'right' | 'left' | 'down' | 'up'>('right');
  const [tableSeatsDraft, setTableSeatsDraft] = useState('10');
  const [tableChairGapDraft, setTableChairGapDraft] = useState("1' 1\"");
  const [tableSpacingDraft, setTableSpacingDraft] = useState("10'");
  const [tableNumberStartDraft, setTableNumberStartDraft] = useState('1');
  const [tableNumberPrefixDraft, setTableNumberPrefixDraft] = useState('');
  const [tableNumberSuffixDraft, setTableNumberSuffixDraft] = useState('');
  const [tableNumberPadDraft, setTableNumberPadDraft] = useState('2');
  const [tableNumberOrder, setTableNumberOrder] = useState<
    'left-right' | 'top-bottom' | 'right-left' | 'bottom-top'
  >('left-right');
  const [wallSetbackDraft, setWallSetbackDraft] = useState("2'");
  // These fields belong to no item, so changing the units has to rewrite them itself.
  const draftUnitsRef = useRef(unitSystem);
  useEffect(() => {
    const from = draftUnitsRef.current;
    if (from === unitSystem) return;
    draftUnitsRef.current = unitSystem;
    const rewrite = (current: string) => {
      const length = current.trim() ? parseLength(current, from) : null;
      return length == null ? current : formatLength(length, unitSystem);
    };
    for (const set of [setTableChairGapDraft, setTableSpacingDraft, setWallSetbackDraft, setArrayGapXDraft, setArrayGapYDraft]) set(rewrite);
  }, [unitSystem]);
  const [wallSetbackMode, setWallSetbackMode] = useState<'each' | 'group'>('each');
  const [wallSetbackFace, setWallSetbackFace] = useState(true);
  const [stackCandidates, setStackCandidates] = useState<
    Array<{ id: number; name: string; elevation?: number }>
  >([]);
  /** Next place/insert stacks onto this parent (elevation + move-together). */
  const [placeOnParentId, setPlaceOnParentId] = useState<number | null>(null);
  const [placeOnParentName, setPlaceOnParentName] = useState<string | null>(null);
  const [stackSet, setStackSet] = useState<
    Array<{ id: number; name: string; elevation: number; kind: string }> | null
  >(null);
  const [colorDraft, setColorDraft] = useState('#242424');
  // The pointer readout changes on every mouse move. It lives in a tiny store
  // that only the status bar's X/Y reads, so moving the mouse does not redraw
  // the whole window (on a big plan that was most of the cost of hovering).
  const cursorStore = useMemo(() => createCursorStore(), []);
  const setCursor = cursorStore.set;
  const [view, setView] = useState<Workspace>('plan');
  /** Bumped by the New asset command (menu, palette, Stream Deck) to open the inventory's new-item form. */
  const [newAssetRequest, setNewAssetRequest] = useState(0);
  const clearNewAssetRequest = useCallback(() => setNewAssetRequest(0), []);
  const [equipmentSource, setEquipmentSource] = useState<EquipmentSource>('inventory');
  const [planView, setPlanView] = useState<PlanViewMode>('top');
  if (doc) viewKinds.current.set(doc.path, planView);
  const planViewRef = useRef(planView);
  planViewRef.current = planView;
  /** The 3D view's own Text has the clicks. */
  const [texting3d, setTexting3d] = useState(false);
  const [addCategory, setAddCategory] = useState('all');
  /** Counts up when the catalog is asked for, so its search takes the cursor. */
  const [addSearchFocus, setAddSearchFocus] = useState(0);
  const [isolationFocusIds, setIsolationFocusIds] = useState<number[] | null>(null);
  const [stageRebuild, setStageRebuild] = useState<import('../../format/stage.js').StageBuild | null>(
    null,
  );
  /**
   * The "turn while placing" angle, in degrees. R / Shift+R and [ / ] change it
   * while a stamp is armed, and every further copy lands already turned, so a
   * row of angled pieces is click, click, click instead of place-then-rotate.
   */
  /** The right-hand Properties + Layers panel, shown beside the library. */
  const [rightPanel, setRightPanelState] = useState(() => localStorage.getItem('groundplan.rightPanel') !== '0');
  const setRightPanel = useCallback((next: boolean) => {
    setRightPanelState(next);
    try {
      localStorage.setItem('groundplan.rightPanel', next ? '1' : '0');
    } catch {
      /* only the remembered state is lost */
    }
  }, []);
  /** The layer that layer focus is working in, for the on-canvas chip. */
  const [focusLayerId, setFocusLayerId] = useState<string | null>(null);
  const [placeTurn, setPlaceTurn] = useState(0);
  const placeTurnRef = useRef(0);
  placeTurnRef.current = placeTurn;
  const [collisionPending, setCollisionPending] = useState<{
    overlaps: OverlapHit[];
    suggested?: { x: number; y: number };
    retry: (opts: { allowOverlap?: boolean; nudge?: boolean }) => Promise<void>;
  } | null>(null);
  /**
   * Which panels sit in which inspector column (panel-layout.ts). Saved
   * between launches; `setInspectorTab` brings a panel to the front of
   * whichever column holds it.
   */
  const [viewportWidth, setViewportWidth] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [panelLayout, setPanelLayout] = useState<PanelLayout>(() => loadPanelLayout(window.localStorage));
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_LAYOUT_KEY, JSON.stringify(panelLayout));
    } catch {
      /* only the remembered layout is lost */
    }
  }, [panelLayout]);
  /** Which step of the plan the tiles and the block on the right are on. */
  const [step, setStep] = useState<StepId>('seating');
  /** The block on the right: the step itself, or the Properties, Layers and Room panels. */
  const [workTab, setWorkTab] = useState<'step' | 'panes'>('step');
  /** True once someone opens a panel by its tab, so clearing the selection leaves it up. */
  const paneByHand = useRef(false);
  /** The Cables step turned the patch list on, so leaving the step turns it off. */
  const cablesByStep = useRef(false);
  /** The next selection came from the step's own list (Show on a check, a cable row), so the list stays up. */
  const keepStep = useRef(false);
  /** Height of the patch list over the bottom bar, so the plan centers above it. */
  const [cableDockHeight, setCableDockHeight] = useState(0);
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  const setInspectorTab = useCallback((pane: InspectorTab) => {
    setWorkTab('panes');
    paneByHand.current = pane !== 'properties';
    setPanelLayout((layout) => showPane(layout, pane));
    if (pane === 'layers') {
      // Under Properties it may be below the fold.
      window.requestAnimationFrame(() =>
        document.querySelector('.dock-attached')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      );
    }
  }, []);
  /** Where Layers was before it was put away, to bring it back to the same place. */
  const layersCameFrom = useRef<PanelLayout | null>(null);
  const [draggingPane, setDraggingPane] = useState<PaneId | null>(null);
  const [paneDrop, setPaneDrop] = useState<PaneDropTarget | null>(null);
  const [paneMenu, setPaneMenu] = useState<{ pane: PaneId; at: { x: number; y: number }; anchor?: HTMLElement } | null>(null);
  /** The element each panel's content is drawn into, inside its column. */
  const [paneSlots, setPaneSlots] = useState<Partial<Record<PaneId, HTMLElement>>>({});
  const paneSlotRefs = useMemo(() => {
    const refs = {} as Record<PaneId, (el: HTMLElement | null) => void>;
    for (const pane of PANE_IDS) {
      refs[pane] = (el) =>
        setPaneSlots((slots) => (slots[pane] === (el ?? undefined) ? slots : { ...slots, [pane]: el ?? undefined }));
    }
    return refs;
  }, []);
  const attachedLayersAt = attachedLayersGroup(panelLayout);
  const paneShown = (pane: PaneId): boolean =>
    isPaneShowing(panelLayout, pane) || (pane === 'layers' && !!attachedLayersAt && !panelLayout.attachedLayersFolded);
  const [wallEdit, setWallEdit] = useState<import('./wall-edit.js').WallEditSession | null>(null);
  const [arcBulge, setArcBulge] = useState<number | null>(null);
  const [wallPickIndex, setWallPickIndex] = useState<number | null>(null);
  const [wallEditGesture, setWallEditGesture] = useState<'push' | 'curve' | 'length'>('push');
  const [layerQuery, setLayerQuery] = useState('');
  const [openLayerGroups, setOpenLayerGroups] = useState<Set<LayerGroupId>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('groundplan:open-layer-groups') ?? '[]');
      const valid = Array.isArray(saved)
        ? saved.filter((id): id is LayerGroupId => LAYER_GROUPS.some((group) => group.id === id))
        : [];
      return new Set(valid.length ? valid : ['structure']);
    } catch {
      return new Set<LayerGroupId>(['structure']);
    }
  });
  const [openItemLayers, setOpenItemLayers] = useState<Set<string>>(new Set());
  const [layerItemLimits, setLayerItemLimits] = useState<Record<string, number>>({});
  const [showEmptyLayers, setShowEmptyLayers] = useState(false);
  const [inventory, setInventory] = useState<InventoryState | null>(null);
  /** Full inventory for Insert/ObjectPalette matching — never filtered by palette search. */
  const [catalogInventory, setCatalogInventory] = useState<InventoryState | null>(null);
  const [libQuery, setLibQuery] = useState('');
  const [invQuery, setInvQuery] = useState('');
  /** The pull sheet's chips: show only the short, covered or uncounted lines. */
  const [pullFilter, setPullFilter] = useState<'short' | 'ok' | 'untracked' | null>(null);
  /**
   * What the pointer will do with its next click. One value, and only one.
   *
   * This is the whole of the tool state: gear, inventory, labels and seating
   * waiting to be stamped; measure, dimension and the draw tools waiting for
   * their two clicks; the held start point; the Hand tool; the temporary
   * readout. Eleven `useState` cells plus two refs used to live here, and
   * `PlanCanvas` kept two more of its own. See `tool/machine.ts` for why that
   * shape kept producing bugs and what replaced it.
   */
  const { state: tool, ref: toolRef, dispatch: dispatchTool } = useTool({
    open: !!doc,
    editable: !!doc?.editable,
  });
  const pointerMode = useMemo(() => pointerSpec(tool), [tool]);
  const toolBannerState = useMemo(() => {
    const banner = toolBanner(tool);
    return banner && { ...banner, message: inUnits(banner.message, unitSystem) };
  }, [tool, unitSystem]);
  // The tool's own next step, shown in the status bar so the tool row's
  // controls (Snap) never shift when the words change.
  const toolHintText =
    tool.tool.kind === 'stamp'
      ? ''
      : tool.tool.kind === 'span'
        ? tool.tool.span.what === 'draw'
          ? tool.tool.span.shape === 'line'
            ? `Shift locks to 45° · ${api.platform === 'darwin' ? '⌘' : 'Ctrl'} ignores snaps · Esc stops`
            : `Shift keeps it square · ${api.platform === 'darwin' ? '⌘' : 'Ctrl'} ignores snaps · Esc stops`
          : tool.tool.span.what === 'measure'
            ? 'Shift locks to 45° · Enter finishes · Backspace removes a point'
            : `${api.platform === 'darwin' ? '⌘' : 'Ctrl'} ignores snaps · Esc stops`
        : tool.tool.kind === 'path'
          ? 'Enter finishes · Backspace removes the last point · Esc stops'
          : tool.tool.kind === 'hand'
          ? 'Drag to pan · H or Esc to finish'
          : tool.tool.kind === 'direct-select'
            ? 'Drag an anchor, or select an item to show its anchors'
            : selectedIds.length
              ? selectedIds.length > 1 ? `${selectedIds.length.toLocaleString()} selected` : ''
              : 'Click to select · drag to move · Alt-click picks what is underneath';
  /**
   * A single text label or dimension. Arrays and wall setbacks mean nothing
   * for these, so the floating Array bar and Keep off the wall stay hidden.
   */
  const selectionIsMarkup =
    selectedIds.length === 1 && !!selection && (selection.cls === 'RVLabel' || selection.cls === 'RVDimensionLine');
  /**
   * The panel's status card speaks for stamps, the hand and edit points. A
   * drawing span or path already has its step over the plan and its keys in
   * the options bar, so here the card keeps showing the selection instead of
   * repeating the prompt a third time.
   */
  const inspectorShowsTool = tool.tool.kind !== 'select' && tool.tool.kind !== 'span' && tool.tool.kind !== 'path' && tool.tool.kind !== 'stamp';
  const armedGearDescription =
    tool.tool.kind === 'stamp' && tool.tool.stamp.what === 'gear' ? tool.tool.stamp.description : null;
  const [annotationDraft, setAnnotationDraft] = useState('');
  const [annotationColor, setAnnotationColor] = useState('#242424');
  /** Text just placed that still needs its words. */
  const typeNextRef = useRef<number | null>(null);
  const annotationInputRef = useRef<HTMLTextAreaElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  useCollapsibleGroups(inspectorRef);
  /** Snap step in logical units; 0 is off. Object alignment always applies. */
  const [snapStep, setSnapStep] = useState(UNITS_PER_INCH);
  /** Last non-zero snap, so the magnet toggle can restore Off ↔ step. */
  const lastSnapStepRef = useRef(UNITS_PER_INCH);
  const [printOpen, setPrintOpen] = useState(false);
  const [crewPacketOpen, setCrewPacketOpen] = useState(false);
  const [roomAppOpen, setRoomAppOpen] = useState(false);
  const [roomAppBusy, setRoomAppBusy] = useState(false);
  /** Whether the Room App is here to present in. Looked up again on return, since it may have just been installed. */
  const [roomApp, setRoomApp] = useState<RoomAppStatus>({ state: 'none' });
  const openingRoomApp = useRef(false);
  useEffect(() => {
    const look = () =>
      void api
        .roomAppStatus()
        .then((next) => setRoomApp((current) => (current.state === next.state && current.version === next.version ? current : next)))
        .catch(() => undefined);
    look();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, []);
  const [crewPacketBusy, setCrewPacketBusy] = useState(false);
  const [crewPacketCables, setCrewPacketCables] = useState(0);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [printScale, setPrintScale] = useState('1/8');
  const [printPaper, setPrintPaper] = useState('Tabloid');
  const [printLandscape, setPrintLandscape] = useState(true);
  /**
   * Who drew the sheet, and which revision it is.
   *
   * Both belong on a drawing that gets issued: without a revision there is no
   * way to say "we are working to Rev C" in a production meeting, and without
   * a name there is nobody to ask about it. They belong to the plan (its show
   * brief): kept with the app, "Rev B" typed for one show was printed on the
   * next. A plan that says nothing starts from the defaults in Settings; those
   * have no revision, since that is never true of another plan.
   *
   * What is being typed is held here, with the plan it is for, until it is saved.
   */
  const [printDefaults, setPrintDefaults] = useState({ subtitle: '', drawnBy: '' });
  const [sheetText, setSheetText] = useState<{ path?: string } & SheetText>({});
  const [dxfIncludeSchedule, setDxfIncludeSchedule] = useState(true);
  const [dxfVisibleOnly, setDxfVisibleOnly] = useState(true);
  const [libDept, setLibDept] = useState<string | null>(null);
  const [libCategory, setLibCategory] = useState<string | null>(null);
  const [libGrouping, setLibGrouping] = useState<'category' | 'department'>('category');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [inventoryUndoNotice, setInventoryUndoNotice] = useState<string | null>(null);
  /** Lights a deleted truss left hanging, and what was deleted, until the plan changes again. */
  const [hangingLights, setHangingLights] = useState<{ doc: Doc; deleted: number[]; lights: number[]; keepChairs: boolean } | null>(null);
  /**
   * Bumped after any inventory change.
   *
   * Mutation handlers answer with the whole inventory, unfiltered, so applying
   * their reply directly threw away whatever search or category the user was
   * working in. Re-running the query instead keeps the view where they left it.
   */
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The Settings section to open on next; cleared when Settings closes. */
  const [settingsSection, setSettingsSection] = useState<SettingsPageId | undefined>(undefined);
  /**
   * Bumped when settings are closed, so the defaults below are re-read.
   *
   * Without this a preference changed mid-session would not apply until the
   * next launch, which reads as the setting having done nothing.
   */
  const [settingsVersion, setSettingsVersion] = useState(0);
  const inventoryChanged = useCallback(() => {
    setInventoryUndoNotice(null);
    setInventoryVersion((v) => v + 1);
  }, []);
  const [gear, setGear] = useState<{
    path?: string;
    dirty: boolean;
    notice?: string;
    lists: GearList[];
    totals: GearTotals[];
  } | null>(null);
  const [gearIndex, setGearIndex] = useState(0);
  const [gearQuery, setGearQuery] = useState('');
  const statusTimer = useRef<number | null>(null);
  const errorTimer = useRef<number | null>(null);
  const textEditDirty =
    textEditingId != null &&
    labelDraft !==
      (doc?.scene.primitives.find(
        (primitive) => primitive.type === 'text' && primitive.nodeId === textEditingId,
      )?.text ?? '');

  useEffect(() => {
    // Remember where this plan was left, but only if it is somewhere worth
    // coming back to. `browse` is how you go and find a DIFFERENT file, so it
    // is the last mode almost every plan is technically in when you leave it —
    // recording it would mean every plan reopened into the file browser. The
    // exclusive room workspace is excluded for the same kind of reason: it is a
    // task you finish, not a place you sit.
    if (!doc?.path) return;
    if (workspace.mode === 'browse' || workspace.mode === 'room-layout') return;
    modeByPlan.current.set(doc.path, workspace.mode);
  }, [doc?.path, workspace.mode]);

  // Item-level hide and lock belong to one plan; a different file starts clean.
  useEffect(() => {
    setHiddenObjectIds((current) => (current.size ? new Set() : current));
    setLockedObjectIds((current) => (current.size ? new Set() : current));
  }, [doc?.path]);

  /**
   * Say what the workspace is now, from one place, in one wording — to screen
   * readers only.
   *
   * A mode change is the most visible event in the app: the strip highlights
   * the button and a whole panel opens or closes. Announcing it AGAIN as a
   * toast over the drawing made the mode the third thing on screen saying the
   * same word, and put it where the user is trying to look. Sighted users get
   * the answer from the chrome; assistive tech still needs it said, so it is
   * said in a live region instead of a toast.
   *
   * Toasts stay for things with no other evidence — "Corner added on wall 1",
   * "Wall edit off".
   */
  const [modeAnnouncement, setModeAnnouncement] = useState('');
  useEffect(() => {
    if (view !== 'plan' || !doc) return;
    setModeAnnouncement(workspaceStatus(workspace));
    // Fires on a real transition, not on every render that touches the doc.
  }, [workspace.mode, workspace.overlays]);

  /**
   * Leave the exclusive room workspace.
   *
   * This used to be three functions: one stashed `railOpen`/`inspectorOpen`
   * into a ref on the way in, one put them back on the way out, and any exit
   * path that forgot the second leaked the stash. The reducer carries the
   * return target as state, so leaving is one dispatch and cannot leak.
   */
  const closeRoomWorkspace = useCallback(() => {
    setWallPickIndex(null);
    dispatchWorkspace({ type: 'escape' });
  }, []);

  useEffect(() => {
    localStorage.setItem('groundplan:appearance', appearance);
  }, [appearance]);

  useEffect(() => {
    localStorage.setItem('groundplan:density', density);
  }, [density]);

  // Interface size: page zoom chosen from the display (Auto) or a fixed size.
  const [uiScale, setUiScale] = useState<SettingsAppPreferences['uiScale']>(() => {
    const stored = localStorage.getItem('groundplan:ui-scale');
    const n = Number(stored);
    return stored && stored !== 'auto' && [90, 100, 110, 125, 140].includes(n) ? (n as SettingsAppPreferences['uiScale']) : 'auto';
  });
  // Settings → Graphics (graphics-quality.ts); the 3D views read it themselves.
  const graphicsChoice = useSyncExternalStore(subscribeGraphics, graphicsSnapshot);
  const [uiZoom, setUiZoom] = useState<{ zoom: number; auto: number }>({ zoom: 1, auto: 1 });
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    localStorage.setItem('groundplan:ui-scale', String(uiScale));
    api
      .setUiScale?.(uiScale)
      .then((reply) => reply && setUiZoom({ zoom: reply.zoom, auto: reply.auto }))
      .catch(() => undefined);
  }, [uiScale]);

  // Main sends the zoom and full screen as they change, for the space beside
  // the Mac window buttons (room.css, --page-zoom and data-fullscreen).
  useEffect(
    () => api.onUiScaleChanged?.((state) => {
      setUiZoom((was) => (was.zoom === state.zoom && was.auto === state.auto ? was : { zoom: state.zoom, auto: state.auto }));
      setFullScreen(state.fullScreen);
    }),
    [],
  );

  useEffect(() => {
    localStorage.setItem('groundplan:tooltips', String(showTooltips));
    if (!showTooltips) clearHoverTip();
  }, [showTooltips, clearHoverTip]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);


  useEffect(() => {
    localStorage.setItem('groundplan:recent-inventory', JSON.stringify(recentInventory));
  }, [recentInventory]);

  useEffect(() => {
    localStorage.setItem('groundplan:dock-width', String(Math.round(dockWidth)));
  }, [dockWidth]);

  useEffect(() => {
    localStorage.setItem('groundplan:tool-dock-compact', String(toolDockCompact));
  }, [toolDockCompact]);

  useEffect(() => {
    localStorage.setItem('groundplan:tool-dock-side', toolDockSide);
  }, [toolDockSide]);

  useEffect(() => {
    localStorage.setItem('groundplan:tool-dock-position', JSON.stringify(toolDockPosition));
  }, [toolDockPosition]);

  useEffect(() => {
    localStorage.setItem('groundplan:tool-dock-order', JSON.stringify(toolDockOrder));
  }, [toolDockOrder]);

  useEffect(() => {
    localStorage.setItem('groundplan:tool-dock-hidden', JSON.stringify(toolDockHidden));
  }, [toolDockHidden]);

  // A column scrolls back to the top when its front panel changes, or when
  // another plan or workspace is shown; the other columns keep their place.
  const paneFrontsRef = useRef<string[]>([]);
  useEffect(() => {
    const fronts = allGroups(panelLayout).map((group) => group.active);
    const columns = inspectorRef.current?.querySelectorAll<HTMLElement>('.dock-group-body');
    columns?.forEach((column, i) => {
      if (paneFrontsRef.current[i] !== fronts[i]) column.scrollTo({ top: 0 });
    });
    paneFrontsRef.current = fronts;
  }, [panelLayout]);
  useEffect(() => {
    inspectorRef.current?.scrollTo({ top: 0 });
    inspectorRef.current
      ?.querySelectorAll<HTMLElement>('.dock-group-body')
      .forEach((column) => column.scrollTo({ top: 0 }));
  }, [doc?.path, view]);

  useEffect(() => {
    localStorage.setItem('groundplan:open-layer-groups', JSON.stringify([...openLayerGroups]));
  }, [openLayerGroups]);

  useEffect(() => {
    const active =
      view === 'gear' && gear
        ? { path: gear.path, name: gear.lists[gearIndex]?.title ?? 'Gear list', dirty: gear.dirty }
        : view === 'plan' && doc
        ? { path: doc.path, name: planTitle(doc.name), dirty: doc.dirty || textEditDirty }
          : view === 'inventory'
            ? { name: 'Gear inventory', dirty: false }
            : { name: 'VenueDraft', dirty: false };
    document.title = active.name === 'VenueDraft' ? active.name : `${active.name} — VenueDraft`;
    void api.setDocumentState({ ...active, tabs: view === 'plan' && !!doc && planTabs.length > 1 });
  }, [doc, gear, gearIndex, planTabs.length, textEditDirty, view]);

  // A tab is a live navigation target, while the active document remains the
  // single byte-safe editing session owned by the main process. Every edit
  // refreshes its tab badge so unsaved state is never hidden by switching.
  // Inactive tabs cannot be dirty: open/new already saved or discarded the
  // previous session before adopt, so clear their badges instead of freezing them.
  useEffect(() => {
    if (!doc) return;
    setActivePlanPath(doc.path);
    setPlanTabs((current) => {
      const next: PlanTab = {
        path: doc.path,
        name: doc.name,
        dirty: doc.dirty || textEditDirty,
        editable: openDoc?.editable ?? doc.editable,
      };
      const found = current.findIndex((tab) => tab.path === doc.path);
      const withActive =
        found === -1
          ? [...current, next]
          : current.map((tab, index) => (index === found ? next : tab));
      return withActive.map((tab) =>
        tab.path === doc.path ? tab : tab.dirty ? { ...tab, dirty: false } : tab,
      );
    });
  }, [doc, openDoc?.editable, textEditDirty]);

  // The internal clipboard belongs to the main process so it can cross plan
  // sessions. Re-read its status whenever a different tab becomes active;
  // renderer reloads and tab adoption must not make a valid paste look empty.
  useEffect(() => {
    let current = true;
    void api.planClipboardStatus()
      .then((reply) => {
        if (!current) return;
        if (reply.ok && reply.count && reply.sourceName) {
          setPlanClipboard({ count: reply.count, sourceName: reply.sourceName });
        } else {
          setPlanClipboard(null);
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [doc?.path]);

  const refreshRecent = useCallback(() => {
    api.recentFiles().then(setRecent).catch(() => undefined);
  }, []);

  useEffect(refreshRecent, [refreshRecent]);

  const refreshPlanFolders = useCallback(() => {
    api
      .planFoldersList()
      .then((state) => {
        setPlanFolders(state);
        setSelectedPlanFolderId((selected) =>
          selected && !state.folders.some((folder) => folder.id === selected) ? null : selected,
        );
      })
      .catch((err) => notify(err instanceof Error ? err.message : String(err)));
  }, []);

  useEffect(refreshPlanFolders, [refreshPlanFolders]);

  // Plugging in or ejecting a drive refreshes everything that lists files, so
  // a show on a USB stick appears (or greys out) without a relaunch. Coming
  // back to the window does the same, for drives mounted while it was hidden.
  const folderRef = useRef(folder);
  folderRef.current = folder;
  useEffect(() => {
    const refreshFileLists = () => {
      refreshRecent();
      refreshPlanFolders();
      const browsed = folderRef.current;
      if (browsed) {
        api
          .listDirectory(browsed)
          .then((list) => {
            setEntries(list);
            setFolderUnavailable(null);
          })
          .catch((err) => {
            setEntries([]);
            setFolderUnavailable(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err));
          });
      }
    };
    const stop = api.onVolumesChanged(refreshFileLists);
    window.addEventListener('focus', refreshFileLists);
    return () => {
      stop();
      window.removeEventListener('focus', refreshFileLists);
    };
  }, [refreshRecent, refreshPlanFolders]);

  const refreshRecoveries = useCallback(() => {
    api.recoveryList().then(setRecoveries).catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshRecoveries();
    return api.onRecoveryChanged(refreshRecoveries);
  }, [refreshRecoveries]);

  /**
   * The unsaved-changes prompt, in the window instead of a native sheet. Main
   * drives it over IPC and waits for one of three answers; see
   * `onConfirmDiscard` in the preload for why it moved.
   */
  const [discardPrompt, setDiscardPrompt] = useState<{ id: string; work: string } | null>(null);

  useEffect(() => api.onConfirmDiscard?.(setDiscardPrompt) ?? undefined, []);

  // Tell main the prompt is really on screen. Until this lands main is holding
  // a short ack timer; after it, main waits on the person indefinitely.
  useEffect(() => {
    if (discardPrompt) api.ackConfirmDiscard?.(discardPrompt.id);
  }, [discardPrompt]);

  const answerDiscard = useCallback((choice: 'cancel' | 'save' | 'discard') => {
    setDiscardPrompt((current) => {
      if (current) api.resolveConfirmDiscard?.(current.id, choice);
      return null;
    });
  }, []);

  /**
   * Make a document active.
   *
   * `landing` is how a caller that already knows says so. Every open path —
   * Recent, the Open dialog, a tab switch, a double-clicked file — leaves it
   * out and gets the derived answer; New Plan passes the mode its own flow
   * needs, because the dialog has just asked the user what they want.
   */
  const adopt = useCallback((result: Doc, landing?: WorkspaceMode) => {
    setDoc(result);
    setPlanOpened((n) => n + 1);
    setRecoveredHidden(false);
    setPlanBackground(null);
    setSaveConflict(null);
    setView('plan');
    setInspectorTab('layers');
    setSelectedIds([]);
    setSelection(null);
    setTextEditingId(null);
    setTextEditingOriginal(null);
    saveNewRoomOutlineRef.current = false;
    setAwaitingRoomOutline(false);
    setCustomRoomPrefs(null);
    setSetupCompleted({
      stage: false,
      insert: false,
      repeat: false,
      seating: false,
      print: false,
    });
    // One dispatch puts everything down. The old block cleared four armed cells
    // and the two measure/dimension pairs but never `drawTool`/`drawFrom`, so
    // opening a different plan left a draw tool in hand holding a half-consumed
    // start point against a document that no longer existed.
    dispatchTool({ type: 'reset' });
    setPrintOpen(false);
    closeOverlay('seating');
    closeOverlay('calculator');
    setBackgroundOpen(false);
    // A newly opened plan starts the right way up.
    turnView(0);
    // A tab still open shows the part you left it at. With "Zoom to fit on
    // open" off, a plan opens where it was last looked at.
    const kept = planTabPaths.current.has(result.path) ? viewSpots.current.get(result.path) : undefined;
    if (!kept?.current) {
      viewSpots.current.set(result.path, { current: autoFitOnOpen ? null : savedSpot(result.path) });
    }
    setFitToken((t) => {
      if (kept?.current) kept.current = { ...kept.current, fit: t + 1 };
      return t + 1;
    });
    // Top, Front, Side or 3D belongs to the tab too; a plan just opened starts on the plan.
    setPlanView((planTabPaths.current.has(result.path) && viewKinds.current.get(result.path)) || 'top');

    // Where the plan lands. A tab you already had open keeps the mode you left
    // it in; anything else follows what the document actually is. This is the
    // single choke point every open path runs through — Recent, the Open
    // dialog, a tab switch, a double-clicked file in Finder, and New plan — so
    // the rule cannot be bypassed by adding another entry point later.
    dispatchWorkspace({
      type: 'enter',
      mode: resolveLanding({
        explicit: landing,
        remembered: modeByPlan.current.get(result.path),
        facts: {
          hasRoom: !!result.hasRoom,
          hasContent: (result.scene?.primitives ?? []).some((p) => isContentLayer(p.layer)),
        },
      }),
    });
  }, [autoFitOnOpen, dispatchTool]);

  const planIdentityFields = useMemo<PlanIdentityFields>(
    () => ({
      date: doc?.identity?.date ?? '',
      venue: doc?.identity?.venue ?? '',
      event: doc?.identity?.event ?? '',
      contact: doc?.identity?.contact ?? '',
    }),
    [doc?.identity?.date, doc?.identity?.venue, doc?.identity?.event, doc?.identity?.contact],
  );

  const loadGeneration = useRef(0);
  const nativeDialogGeneration = useRef(0);
  const NATIVE_DIALOG_BUSY_MS = 8_000;

  /** Set further down, once the recovery actions exist. */
  const offerRecoveryRef = useRef<(path: string) => Promise<void>>(async () => undefined);

  const load = useCallback(
    async (path: string): Promise<boolean> => {
      if (!(await commitTextEditingRef.current(false))) return false;
      const generation = ++loadGeneration.current;
      setBusy(true);
      setBusyMessage('Opening…');
      setError(null);
      // Never leave the window stuck on "Opening…": if the main process has
      // not answered in 30 s, give the UI back and say so. A late answer
      // still opens the plan.
      const releaseBusy = window.setTimeout(() => {
        if (generation !== loadGeneration.current) return;
        setBusy(false);
        setBusyMessage(null);
        setStatus('Still opening that plan. Keep working; it will appear when it is ready.');
        window.setTimeout(() => setStatus(null), 6000);
      }, 30_000);
      try {
        const result = await api.openPath(path);
        // A plan that did open is always shown, even when another was asked for
        // meanwhile: it is the one edits now go to. The later one follows it.
        if (generation !== loadGeneration.current && !(result && 'scene' in result)) return false;
        if (result && 'scene' in result) {
          adopt(result as Doc);
          refreshRecent();
          void offerRecoveryRef.current((result as Doc).path);
          return true;
        } else if (result && 'reason' in (result as object)) {
          setError(String((result as { reason?: string }).reason ?? 'Could not open that plan.'));
        }
      } catch (err) {
        if (generation !== loadGeneration.current) return false;
        notify(err instanceof Error ? err.message : String(err));
      } finally {
        window.clearTimeout(releaseBusy);
        if (generation === loadGeneration.current) {
          setBusy(false);
          setBusyMessage(null);
        }
      }
      return false;
    },
    [refreshRecent, adopt],
  );

  const openFile = useCallback(async () => {
    if (!(await commitTextEditingRef.current(false))) return;
    const generation = ++nativeDialogGeneration.current;
    setBusy(true);
    setBusyMessage('Opening…');
    setError(null);
    const releaseBusy = window.setTimeout(() => {
      if (generation !== nativeDialogGeneration.current) return;
      setBusy(false);
      setBusyMessage(null);
      setStatus('File picker is still open. Choose a plan or cancel in the system dialog.');
      window.setTimeout(() => setStatus(null), 5000);
    }, NATIVE_DIALOG_BUSY_MS);
    try {
      const result = await api.openFileDialog();
      if (generation !== nativeDialogGeneration.current && !(result && 'scene' in result)) return;
      if (result && 'scene' in result) {
        adopt(result as Doc);
        refreshRecent();
        void offerRecoveryRef.current((result as Doc).path);
      } else if (result && 'reason' in (result as object)) {
        setError(String((result as { reason?: string }).reason ?? 'Could not open that plan.'));
      }
    } catch (err) {
      if (generation !== nativeDialogGeneration.current) return;
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      window.clearTimeout(releaseBusy);
      if (generation === nativeDialogGeneration.current) {
        setBusy(false);
        setBusyMessage(null);
      }
    }
  }, [refreshRecent, adopt]);

  const openFolder = useCallback(async () => {
    const generation = ++nativeDialogGeneration.current;
    setBusy(true);
    setBusyMessage('Opening folder…');
    setError(null);
    const releaseBusy = window.setTimeout(() => {
      if (generation !== nativeDialogGeneration.current) return;
      setBusy(false);
      setBusyMessage(null);
      setStatus('Folder picker is still open. Choose a folder or cancel in the system dialog.');
      window.setTimeout(() => setStatus(null), 5000);
    }, NATIVE_DIALOG_BUSY_MS);
    try {
      const dir = await api.openFolderDialog();
      if (generation !== nativeDialogGeneration.current) return;
      if (!dir) return;
      setFolder(dir);
      setEntries(await api.listDirectory(dir));
      setFolderUnavailable(null);
      dispatchWorkspace({ type: 'browse-source', source: 'folder' });
      setView('plan');
      enterMode('browse');
    } catch (err) {
      if (generation !== nativeDialogGeneration.current) return;
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      window.clearTimeout(releaseBusy);
      if (generation === nativeDialogGeneration.current) {
        setBusy(false);
        setBusyMessage(null);
      }
    }
  }, []);

  const openNewPlanDialog = useCallback(async () => {
    if (!(await commitTextEditingRef.current(false))) return;
    setNewPlanOpen(true);
  }, []);

  const switchPlanTab = useCallback(
    async (path: string): Promise<boolean> => {
      setView('plan');
      if (doc?.path === path) return true;
      return load(path);
    },
    [doc?.path, load],
  );

  const closePlanTab = useCallback(
    async (path: string) => {
      const index = planTabs.findIndex((tab) => tab.path === path);
      if (index === -1) return;
      if (doc?.path !== path) {
        setPlanTabs((current) => current.filter((tab) => tab.path !== path));
        return;
      }

      const next = planTabs[index + 1] ?? planTabs[index - 1];
      if (next) {
        // Opening the neighbour runs the existing Save / Discard / Cancel
        // protection for an edited active tab. Only remove this tab after the
        // switch actually succeeds.
        if (await switchPlanTab(next.path)) {
          setPlanTabs((current) => current.filter((tab) => tab.path !== path));
        }
        return;
      }

      if (!(await commitTextEditingRef.current(false))) return;
      if (!(await api.closePlan())) return;
      setDoc(null);
      setActivePlanPath(null);
      setPlanTabs([]);
      setSelectedIds([]);
      setSelection(null);
      dispatchTool({ type: 'reset' });
    },
    [dispatchTool, doc?.path, planTabs, switchPlanTab],
  );

  const exportSvg = useCallback(async () => {
    if (!doc) return;
    const svg = toSvg(doc.scene, printableLayers, printScale, planBackground, { paper: printPaper, landscape: printLandscape });
    const saved = await api.exportSvg(planTitle(doc.name) + '.svg', svg);
    if (saved) {
      setStatus(`Exported ${saved.split(/[\\/]/).pop()}`);
      window.setTimeout(() => setStatus(null), 2600);
    }
  }, [doc, planBackground, printScale, printableLayers, printPaper, printLandscape]);

  // Preferences seed the export and drawing defaults, and are re-read whenever
  // the settings window closes.
  useEffect(() => {
    let live = true;
    void api
      .settingsGet()
      .then((value) => {
        if (!live || !value) return;
        const s = value as {
          print: {
            scale: string;
            paper: string;
            landscape: boolean;
            subtitle: string;
            drawnBy?: string;
          };
          dxf: { includeSchedule: boolean; visibleLayersOnly: boolean };
          drawing: {
            snapStep: number;
            units: 'imperial' | 'metric';
            showGrid: boolean;
            bulkDeleteWarning: number;
            objectSnap?: boolean;
            paperSheet?: boolean;
            sheet?: 'match' | 'paper' | 'dark';
            autoFitOnOpen?: boolean;
            wheelPrimary?: 'pan' | 'zoom';
            wheelInvertZoom?: boolean;
            openPropertiesOnSelect?: boolean;
            showStackPeek?: boolean;
            showSightlineMarkers?: boolean;
            nudgeStep?: number;
            fineNudgeStep?: number;
          };
          colors?: { measurements?: string; text?: string };
        };
        setMeasureColor(
          /^#[0-9a-f]{6}$/i.test(s.colors?.measurements ?? '') ? s.colors!.measurements : undefined,
        );
        setAnnotationColor(/^#[0-9a-f]{6}$/i.test(s.colors?.text ?? '') ? s.colors!.text! : '#242424');
        setPrintScale(s.print.scale);
        setPrintPaper(s.print.paper);
        setPrintLandscape(s.print.landscape);
        setPrintDefaults({ subtitle: s.print.subtitle ?? '', drawnBy: s.print.drawnBy ?? '' });
        setDxfIncludeSchedule(s.dxf.includeSchedule);
        setDxfVisibleOnly(s.dxf.visibleLayersOnly);
        setSnapStep(s.drawing.snapStep);
        if (s.drawing.snapStep > 0) lastSnapStepRef.current = s.drawing.snapStep;
        setUnitSystem(s.drawing.units === 'metric' ? 'metric' : 'imperial');
        setShowGrid(s.drawing.showGrid !== false);
        setObjectSnap(s.drawing.objectSnap !== false);
        // View > Sheet holds until the default itself is changed, not until any setting is.
        if (sheetSettingRef.current !== (s.drawing.sheet ?? 'match')) {
          sheetSettingRef.current = s.drawing.sheet ?? 'match';
          setPaperChoice(s.drawing.sheet === 'paper' ? true : s.drawing.sheet === 'dark' ? false : null);
        }
        setAutoFitOnOpen(s.drawing.autoFitOnOpen !== false);
        localStorage.setItem('groundplan:auto-fit', String(s.drawing.autoFitOnOpen !== false));
        setWheelPrimary(s.drawing.wheelPrimary === 'zoom' ? 'zoom' : 'pan');
        setWheelInvertZoom(s.drawing.wheelInvertZoom === true);
        setOpenPropertiesOnSelect(s.drawing.openPropertiesOnSelect !== false);
        setShowStackPeek(s.drawing.showStackPeek !== false);
        setShowSightlineMarkers(s.drawing.showSightlineMarkers === true);
        setNudgeStep(
          Number.isFinite(s.drawing.nudgeStep) && Number(s.drawing.nudgeStep) > 0
            ? Number(s.drawing.nudgeStep)
            : FOOT,
        );
        setFineNudgeStep(
          Number.isFinite(s.drawing.fineNudgeStep) && Number(s.drawing.fineNudgeStep) > 0
            ? Number(s.drawing.fineNudgeStep)
            : 10,
        );
        setBulkDeleteWarning(
          Number.isFinite(s.drawing.bulkDeleteWarning) ? s.drawing.bulkDeleteWarning : 25,
        );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [settingsVersion]);

  useEffect(() => {
    if (view === 'gear') return;
    let live = true;
    api
      .inventoryList(
        view === 'inventory' ? libQuery : paletteQuery,
        view === 'inventory' ? libDept : null,
        view === 'inventory' ? libCategory : null,
      )
      .then((state) => live && setInventory(state as InventoryState))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [view, libQuery, libDept, libCategory, paletteQuery, inventoryVersion]);

  // Insert and ObjectPalette must see every inventory row, not the palette search filter.
  useEffect(() => {
    let live = true;
    // Drop the previous catalog immediately so Insert cannot arm a deleted id
    // or miss a just-added row while the unfiltered list is in flight.
    setCatalogInventory(null);
    api
      .inventoryList('', null, null)
      .then((state) => live && setCatalogInventory(state as InventoryState))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [inventoryVersion]);

  // --- gear lists ---------------------------------------------------------

  /** Messages share one spot at the bottom of the plan, so only the most pressing is drawn. */
  const lightsLeft = hangingLights && hangingLights.doc === doc ? hangingLights : null;
  const messageAbove = !!(error || saveConflict || lockedNotice || inventoryUndoNotice || lightsLeft);
  const errorAt = useRef(0);
  const notify = useCallback((message: string) => {
    if (!message) return;
    errorAt.current = Date.now();
    if (errorTimer.current != null) window.clearTimeout(errorTimer.current);
    setError(plainError(message));
    errorTimer.current = window.setTimeout(() => {
      setError(null);
      errorTimer.current = null;
    }, 5200);
  }, []);

  const showStatus = useCallback((message: string, duration = 3000) => {
    if (statusTimer.current != null) window.clearTimeout(statusTimer.current);
    setStatus(message);
    // One message at a time: the next thing done replaces an earlier refusal,
    // but not one that belongs to this same step.
    if (Date.now() - errorAt.current > 1200) setError(null);
    statusTimer.current = window.setTimeout(() => {
      setStatus(null);
      statusTimer.current = null;
    }, duration);
  }, []);
  /** What the last message said was just undone or redone. */
  const clearMessage = useCallback(() => {
    setStatus(null);
    setError(null);
  }, []);
  // The hint for editing walls leaves with the walls.
  useEffect(() => {
    if (!wallsEditArmed) setStatus((shown) => (shown?.startsWith('Edit walls on') ? null : shown));
  }, [wallsEditArmed]);
  // So does the hint for the Text tool, once another tool is picked.
  const stampInHand = tool.tool.kind === 'stamp';
  useEffect(() => {
    if (!stampInHand) setStatus((shown) => (shown?.startsWith('Click where ') ? null : shown));
  }, [stampInHand]);

  /** File-row actions shared by every list of plans (… menus). */
  const duplicateRecent = useCallback(
    (path: string) => {
      void (async () => {
        const reply = await api.duplicatePlanPath(path);
        if (reply.cancelled) return;
        if (!reply.ok) {
          notify(reply.reason ?? 'Could not duplicate that plan');
          return;
        }
        if (reply.doc) {
          adopt(reply.doc as Doc);
          showStatus('Opened a copy: edit freely without touching the original', 4500);
          refreshRecent();
        }
      })();
    },
    [adopt, notify, refreshRecent, showStatus],
  );
  const revealPath = useCallback(
    (path: string) => {
      api.revealInFolder(path).catch((error) => notify(error instanceof Error ? error.message : String(error)));
    },
    [notify],
  );
  /** The plan being renamed, while the Rename box is up. */
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [renaming, setRenaming] = useState<{ path: string; name: string } | null>(null);
  const askRename = useCallback((path: string, name: string) => setRenaming({ path, name }), []);
  const renamePlan = useCallback(
    async (path: string, name: string): Promise<string | null> => {
      const reply = await api.renamePlan(path, name);
      if (!reply.ok || !reply.path) return plainError(reply.reason ?? 'That plan could not be renamed');
      const to = reply.path;
      const file = to.split(/[\\/]/).pop() ?? name;
      setPlanTabs((current) => current.map((tab) => (tab.path === path ? { ...tab, path: to, name: file } : tab)));
      setActivePlanPath((current) => (current === path ? to : current));
      if (reply.doc) setDoc(reply.doc as Doc);
      refreshRecent();
      refreshPlanFolders();
      if (folder) void api.listDirectory(folder).then(setEntries).catch(() => undefined);
      showStatus(`Renamed to ${planTitle(file)}`);
      return null;
    },
    [folder, refreshPlanFolders, refreshRecent, showStatus],
  );
  const forgetRecent = useCallback(
    (path: string) => {
      void api.recentRemove(path).then(() => {
        refreshRecent();
        showStatus('Removed from recent plans. The file is untouched.');
      });
    },
    [refreshRecent, showStatus],
  );

  /** Says where a quarter-turn left the view. */
  const announceTurn = useCallback(
    (degrees: number) => showStatus(degrees ? `View turned ${formatViewAngle(degrees)}` : 'North is up', 1500),
    [showStatus],
  );

  /** Exclusive shell modes: Browse | Place | Inspect | Setup | Draw */
  const setShellMode = useCallback(
    (mode: ShellMode | 'none') => {
      if (view !== 'plan' || !doc) return;
      // One dispatch. Five branches each setting six booleans by hand is how a
      // panel got left behind; the reducer decides what closes and what stays.
      const next = mode === 'none' ? 'canvas' : (mode as WorkspaceMode);
      dispatchWorkspace({ type: 'enter', mode: next });
      if (next === 'setup') {
        void api.listLayoutKits().then(setLayoutKits).catch(() => undefined);
      }
    },
    [view, doc],
  );

  // The mode is stored, not inferred. `deriveShellMode` used to reconstruct it
  // from five booleans that `setShellMode` had just written, so the same fact
  // lived in two places and could disagree.
  const shellMode: ShellMode | 'none' = workspace.mode === 'canvas' || workspace.mode === 'room-layout'
    ? 'none'
    : workspace.mode;

  const openCreateDialog = useCallback(() => {
    setWallPickIndex(null);
    dispatchWorkspace({ type: 'enter', mode: 'setup' });
    void api.listLayoutKits().then(setLayoutKits).catch(() => undefined);
  }, []);

  const refreshLayoutKits = useCallback(() => {
    void api.listLayoutKits().then(setLayoutKits).catch(() => undefined);
  }, []);

  const openNewShapeDialog = useCallback(() => {
    enterMode('canvas');
    setShapeWizardSeed(null);
    setShapeWizardOpen(true);
  }, []);

  const openNewItemDialog = useCallback(async () => {
    enterMode('canvas');
    try {
      const taken = new Set((inventory?.items ?? []).map((item) => item.name.trim().toLowerCase()));
      let name = 'New item';
      let suffix = 2;
      while (taken.has(name.toLowerCase())) {
        name = `New item ${suffix++}`;
      }
      const reply = await api.inventoryAdd(name);
      if (!reply.ok || !reply.id) {
        notify(reply.reason ?? 'That item could not be created');
        return;
      }
      inventoryChanged();
      setNewItemProvisional(true);
      setNewItemEditor({
        id: reply.id,
        name,
        sizeSource: 'unknown',
        timesSeen: 0,
        peakQuantity: 0,
        addedAt: new Date().toISOString(),
      });
      showStatus('New item: set the name, size, and icon', 4000);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    }
  }, [inventory, inventoryChanged, notify, showStatus]);

  const closeNewItemEditor = useCallback(
    async (saved: boolean) => {
      const pending = newItemEditor;
      const provisional = newItemProvisional;
      setNewItemEditor(null);
      setNewItemProvisional(false);
      if (!saved && provisional && pending?.id) {
        try {
          await api.inventoryRemove(pending.id);
          inventoryChanged();
          showStatus('New item canceled', 2500);
        } catch {
          inventoryChanged();
        }
      }
    },
    [inventoryChanged, newItemEditor, newItemProvisional, showStatus],
  );

  /**
   * Wall editing on or off.
   *
   * It is one overlay toggle. This used to be four branches that between them
   * closed six other panels by hand, because "wall edit can stay open while
   * Place is open" was wired per call site instead of declared once.
   */
  const toggleEditWalls = useCallback(() => {
    if (!doc?.editable || !doc?.hasRoom) {
      notify(
        doc?.editable
          ? 'Open a plan with a room to edit walls'
          : 'Open an editable plan to edit walls',
      );
      return;
    }
    // Inside the exclusive room workspace the wall handles are already live, so
    // the button means "leave the workspace" rather than "arm the overlay".
    if (refineRoomOpen) {
      closeRoomWorkspace();
      showStatus('Room layout closed');
      return;
    }
    if (wallsEditArmed) {
      closeOverlay('wall-edit');
      setWallPickIndex(null);
      showStatus('Wall edit off');
      return;
    }
    setRoomWorkspaceFocus('walls');
    openOverlay('wall-edit');
    const { refusal } = dispatchTool({ type: 'pick', choice: SELECT });
    if (refusal) notify(refusal);
    showStatus('Edit walls on · click a wall, then Push / Curve / Length', 4500);
  }, [
    doc?.editable,
    doc?.hasRoom,
    refineRoomOpen,
    wallsEditArmed,
    closeRoomWorkspace,
    closeOverlay,
    openOverlay,
    setRoomWorkspaceFocus,
    notify,
    showStatus,
    dispatchTool,
  ]);

  /*
   * The four legacy trailer fields are no longer edited on their own.
   *
   * They are derived from the brief and written with it (see `setShowBrief` in
   * the main process), so there is one author for the show's name, venue, date
   * and contact instead of two editors that could disagree about which is
   * right. `planIdentityFields` below still READS them, for the title block and
   * the exports that have always read the trailer.
   */

  const commitPlanBackground = useCallback(
    async (background: PlanBackground | null, message?: string) => {
      setPlanBackground(background);
      try {
        const reply = await api.backgroundSet(background);
        if (!reply.ok) {
          notify(reply.reason ?? 'The background image could not be saved.');
          return;
        }
        if (reply.doc) setDoc(reply.doc as Doc);
        if (message) showStatus(message);
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
      }
    },
    [notify, showStatus],
  );

  /**
   * End two-point scaling. `knownText` is the typed real length, or null to
   * stop without scaling (Esc, Cancel, Skip). A new plan's trace image locks
   * either way, so the outline clicks that follow cannot nudge it.
   */
  const endBackgroundCalibrate = useCallback(
    (knownText: string | null) => {
      const points = bgCalibratePoints;
      const wasTraceSetup = traceSetup;
      let next: PlanBackground | null = planBackground;
      let message: string | undefined;
      if (knownText != null) {
        if (!planBackground || !points || points.length < 2) return;
        const known = parseLength(knownText, unitSystem);
        if (!(known && known > 0)) {
          notify(unitSystem === 'metric' ? 'Enter a length, like 12 m' : "Enter a length, like 40'");
          return;
        }
        const scaled = scaleBackgroundToSegment(planBackground, points[0]!, points[1]!, known);
        if ('error' in scaled) {
          notify(scaled.error);
          return;
        }
        next = scaled;
        message = 'Image scaled';
      }
      setBgCalibratePoints(null);
      setBgCalibrateLength('');
      setTraceSetup(false);
      if (next && wasTraceSetup) next = { ...next, locked: true };
      if (next && next !== planBackground) void commitPlanBackground(next, wasTraceSetup ? undefined : message);
      // Show the whole image at its new size.
      if (next && knownText != null) {
        const bg = next;
        setFocusRequest((r) => ({
          x: bg.x + bg.width / 2,
          y: bg.y + bg.height / 2,
          // The canvas fits three spans across the shorter side.
          span: Math.max(bg.width, bg.height) / 2.7,
          n: r.n + 1,
          ids: [],
          ringSpan: 0, // just show the image, no jump ring
        }));
      }
      if (wasTraceSetup) {
        showStatus(
          knownText != null
            ? 'Image scaled and locked. Now click the room corners · Enter closes'
            : 'Image locked. Click the room corners · Enter closes',
          6400,
        );
      } else if (knownText == null) {
        showStatus('Two-point scale canceled', 2500);
      }
    },
    [bgCalibratePoints, traceSetup, planBackground, unitSystem, notify, commitPlanBackground, showStatus],
  );
  const endBackgroundCalibrateRef = useRef(endBackgroundCalibrate);
  endBackgroundCalibrateRef.current = endBackgroundCalibrate;

  // Custom New Plan: arm the outline tool without opening Create/inspector —
  // the canvas banner is the guide until the room exists.
  useEffect(() => {
    if (!startNewRoomOutline || !doc?.editable) return;
    setStartNewRoomOutline(false);
    // No mode change here. `adopt` has already landed this plan on the canvas;
    // a second writer on a later tick is what made the landing depend on effect
    // ordering rather than on intent.
    setSelectedIds([]);
    saveNewRoomOutlineRef.current = true;
    setAwaitingRoomOutline(true);
    const { refusal } = dispatchTool({ type: 'pick', choice: roomOutlineChoice });
    if (refusal) {
      notify(refusal);
      return;
    }
    const lock = customRoomPrefs?.angleLock ?? 'free';
    const lockHint =
      lock === 'ortho' ? ' · orthogonal walls' : lock === '45' ? ' · 45° snap' : ' · Shift for 90°';
    // A trace image is scaled first; its banner says what to click.
    if (traceSetupRef.current) return;
    showStatus(
      `Click each room corner in order, then Enter to finish${lockHint}`,
      6200,
    );
  }, [
    customRoomPrefs?.angleLock,
    dispatchTool,
    doc?.editable,
    doc?.path,
    notify,
    showStatus,
    startNewRoomOutline,
  ]);

  useEffect(() => {
    if (doc?.hasRoom) setAwaitingRoomOutline(false);
  }, [doc?.hasRoom]);

  const acceptPlanFolderState = useCallback(
    (state: PlanFolderState | undefined) => {
      if (!state) return;
      setPlanFolders(state);
      if (state.notice) notify(state.notice);
      setSelectedPlanFolderId((selected) =>
        selected && !state.folders.some((folder) => folder.id === selected) ? null : selected,
      );
    },
    [notify],
  );

  const submitPlanFolder = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!planFolderEditor || !planFolderDraft.trim()) return;
      setBusy(true);
      setBusyMessage('Working…');
      try {
        const reply =
          planFolderEditor.kind === 'rename' && planFolderEditor.folderId
            ? await api.planFolderRename(planFolderEditor.folderId, planFolderDraft)
            : await api.planFolderCreate(planFolderDraft, selectedPlanFolderId);
        if (!reply.ok) {
          notify(reply.reason ?? 'Could not save that folder.');
          return;
        }
        acceptPlanFolderState(reply.state);
        if (planFolderEditor.kind === 'create' && reply.id) setSelectedPlanFolderId(reply.id);
        setPlanFolderEditor(null);
        setPlanFolderDraft('');
        showStatus(planFolderEditor.kind === 'rename' ? 'Folder renamed' : 'Plan folder created');
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      setBusyMessage(null);
      }
    },
    [
      acceptPlanFolderState,
      notify,
      planFolderDraft,
      planFolderEditor,
      selectedPlanFolderId,
      showStatus,
    ],
  );

  const deletePlanFolder = useCallback(async () => {
    if (!selectedPlanFolderId || !planFolders) return;
    const target = planFolders.folders.find((folder) => folder.id === selectedPlanFolderId);
    if (!target) return;
    const accepted = await api.confirm({
      title: 'Remove plan folder?',
      message: `Remove “${target.name}” from VenueDraft?`,
      detail:
        'Its subfolders go too. No plan files are deleted or moved.',
      confirmLabel: 'Remove Folder',
      danger: true,
    });
    if (!accepted) return;
    setBusy(true);
    setBusyMessage('Working…');
    try {
      const reply = await api.planFolderRemove(target.id);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not remove that folder.');
        return;
      }
      acceptPlanFolderState(reply.state);
      setSelectedPlanFolderId(target.parentId);
      setPlanFolderEditor(null);
      showStatus('Folder removed: original plans were left untouched');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    setBusyMessage(null);
    }
  }, [acceptPlanFolderState, notify, planFolders, selectedPlanFolderId, showStatus]);

  const addPlansToSelectedFolder = useCallback(async () => {
    if (!selectedPlanFolderId) return;
    setBusy(true);
    setBusyMessage('Working…');
    try {
      const reply = await api.planFolderAddFiles(selectedPlanFolderId);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not add those plans.');
        return;
      }
      acceptPlanFolderState(reply.state);
      if (!reply.cancelled) {
        showStatus(reply.added ? `Added ${reply.added} plan${reply.added === 1 ? '' : 's'}` : 'Those plans are already in this folder');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    setBusyMessage(null);
    }
  }, [acceptPlanFolderState, notify, selectedPlanFolderId, showStatus]);

  const addCurrentPlanToSelectedFolder = useCallback(async () => {
    if (!selectedPlanFolderId) return;
    setBusy(true);
    setBusyMessage('Working…');
    try {
      const reply = await api.planFolderAddCurrent(selectedPlanFolderId);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not add the open plan.');
        return;
      }
      acceptPlanFolderState(reply.state);
      showStatus(reply.added ? 'Added the open plan' : 'The open plan is already in this folder');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    setBusyMessage(null);
    }
  }, [acceptPlanFolderState, notify, selectedPlanFolderId, showStatus]);

  const removePlanFromSelectedFolder = useCallback(
    async (path: string) => {
      if (!selectedPlanFolderId) return;
      try {
        const reply = await api.planFolderRemovePlan(selectedPlanFolderId, path);
        if (!reply.ok) {
          notify(reply.reason ?? 'Could not remove that plan from the folder.');
          return;
        }
        acceptPlanFolderState(reply.state);
        showStatus('Removed from folder: original file was left untouched');
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      }
    },
    [acceptPlanFolderState, notify, selectedPlanFolderId, showStatus],
  );

  const restoreInventoryItem = useCallback(async () => {
    try {
      const reply = await api.inventoryRestoreLast();
      setInventoryUndoNotice(null);
      if (reply.ok) {
        setInventoryVersion((version) => version + 1);
        showStatus('Restored inventory item');
      } else if (reply.reason) {
        notify(reply.reason);
      }
    } catch (err) {
      setInventoryUndoNotice(null);
      notify(err instanceof Error ? err.message : String(err));
    }
  }, [notify, showStatus]);


  const persistNewRoomOutlineIfNeeded = useCallback(async (): Promise<{
    doc?: Doc;
    statusSuffix?: string;
    failed?: string;
  }> => {
    if (!saveNewRoomOutlineRef.current) return {};
    saveNewRoomOutlineRef.current = false;
    const saved = await api.save(false);
    if (saved.ok && saved.doc) {
      if (saved.warning) notify(saved.warning);
      return { doc: saved.doc as Doc, statusSuffix: ' · Saved' };
    }
    if (!saved.cancelled) {
      return { failed: `The room was created but could not be saved: ${saved.reason ?? 'unknown error'}` };
    }
    return {};
  }, [notify]);

  /**
   * A drape section stamped near the free end of a run locks onto it, the
   * same as dragging it there would (Prince, Dec 10). Reach: 3 ft.
   */
  const snapPlacedDrape = useCallback(async (created: number[], placed: Doc) => {
    if (created.length !== 1 || !placed.editable) return;
    const id = created[0]!;
    const prims = placed.scene.primitives;
    if (!prims.some((p) => (p.selectId || p.nodeId) === id && isDrapeName(p.owner))) return;
    const items = collectJointItems(prims.map((p) => ({ type: p.type, pts: p.pts, selectId: p.selectId || p.nodeId, owner: p.owner })));
    const snap = snapDrapeJoints(items, [id], { dx: 0, dy: 0 }, 1, 3 * UNITS_PER_FOOT);
    if (!snap || Math.hypot(snap.dx, snap.dy) < 1) return;
    const reply = (await api.batch('move', [id], snap.dx, snap.dy, { allowOverlap: true })) as { ok: boolean; doc?: Doc };
    if (reply.ok && reply.doc) setDoc(reply.doc);
  }, []);

  const attachPlacedToParent = useCallback(
    async (createdIds: number[] | undefined) => {
      if (placeOnParentId == null || !createdIds?.length) return;
      const childId = createdIds[0]!;
      if (childId === placeOnParentId) return;
      const reply = (await api.attachStack(placeOnParentId, childId)) as {
        ok: boolean;
        reason?: string;
        text?: string;
        doc?: Doc;
      };
      if (reply.ok) {
        if (reply.doc) setDoc(reply.doc as Doc);
        showStatus(reply.text ?? `Stacked on ${placeOnParentName ?? 'parent'}`, 3200);
        void api.linkedSet([placeOnParentId, childId]).then((rows) => {
          setStackSet(rows.length >= 2 ? rows : null);
        });
      } else if (reply.reason) {
        notify(reply.reason);
      }
    },
    [placeOnParentId, placeOnParentName, notify, showStatus],
  );

  const applyToolEffect = useCallback(
    async (effect: PendingEffect | null, refusal?: string) => {
      if (refusal) {
        notify(refusal);
        return;
      }
      if (!effect) return;
      const turn = placeTurnRef.current;
      const placeOptions =
        placeOnParentId != null || turn
          ? {
              ...(placeOnParentId != null ? { allowOverlap: true as const } : {}),
              ...(turn ? { rotate: turn } : {}),
            }
          : undefined;
      const result = await runEffect(effect, {
        ...api,
        placeGear: (description, x, y, options) =>
          api.placeGear(description, x, y, options ?? placeOptions),
        inventoryPlace: (id, x, y, options) =>
          api.inventoryPlace(id, x, y, options ?? placeOptions),
        addSeating: (request) => api.addSeating({ ...(request as object), rotate: turn }),
      });
      if (effect.do === 'placeLabel' && effect.text === 'Text' && result.ok) {
        typeNextRef.current = result.created?.[0] ?? null;
      }
      if (effect.do === 'createRoom' && result.ok) {
        if (customRoomPrefs?.autoDimensions) {
          try {
            const dimmed = await api.roomDimension();
            if (dimmed.ok && dimmed.doc) {
              result.doc = dimmed.doc;
              result.status = `${result.status ?? 'Created custom room'} · walls dimensioned`;
            }
          } catch {
            /* dimension is a convenience — the room itself already exists */
          }
        }
        // New Plan already asked where the file should live. Finishing its
        // promised custom outline should persist it there immediately instead
        // of leaving the brand-new file as the empty sheet first written.
        const persisted = await persistNewRoomOutlineIfNeeded();
        if (persisted.doc) {
          result.doc = persisted.doc;
          result.status = `${result.status ?? 'Created custom room'}${persisted.statusSuffix ?? ''}`;
        } else if (persisted.failed) {
          notify(persisted.failed);
        }
        setCustomRoomPrefs(null);
        setAwaitingRoomOutline(false);
        // The outline is all this adds. A layout is offered in Show Setup for
        // the person to pick; a redrawn room stays where they were working.
        if (awaitingRoomOutline) {
          openCreateDialog();
          result.status = `${result.status ?? 'Room ready'} · pick a layout or build your own`;
        }
      }
        if (result.ok && result.doc) {
        setDoc(result.doc as Doc);
        setError(null);
        if (result.created?.length) {
          setSelectedIds(withoutDimensionTexts(result.created, result.doc as Doc));
          setSelection(null);
          if (effect.do === 'placeInventory' || effect.do === 'placeGear') {
            void attachPlacedToParent(result.created);
            void snapPlacedDrape(result.created, result.doc as Doc);
          }
        }
        if (result.status) {
          if (effect.do === 'placeCable') result.status = inUnits(result.status, unitSystem);
          const keepPlacing =
            effect.do === 'placeInventory' ||
            effect.do === 'placeGear' ||
            // Starter text opens for typing and puts the tool down.
            (effect.do === 'placeLabel' && effect.text !== 'Text') ||
            effect.do === 'placeSeating';
          if (effect.do === 'placeInventory' || effect.do === 'placeGear') {
            setSetupCompleted((current) => ({ ...current, insert: true }));
          }
          if (effect.do === 'placeSeating') {
            setSetupCompleted((current) => ({ ...current, seating: true }));
          }
          showStatus(
            effect.do === 'placeLabel' && effect.text === 'Text'
              ? 'Type the words. Enter finishes, Esc cancels.'
              : keepPlacing ? `${result.status} · drag it to adjust, or click to place another` : result.status,
          );
        }
      } else if (result.reason) {
        if (
          result.overlaps?.length &&
          (effect.do === 'placeInventory' || effect.do === 'placeGear')
        ) {
          const overlaps = result.overlaps;
          const suggested = result.suggested;
          const pending = {
            overlaps,
            suggested,
            retry: async (opts: { allowOverlap?: boolean; nudge?: boolean }) => {
              setCollisionPending(null);
              const turnNow = placeTurnRef.current;
              const placeOptions = {
                ...(placeOnParentId != null ? { allowOverlap: true as const } : {}),
                ...(turnNow ? { rotate: turnNow } : {}),
                ...opts,
              };
              const retryResult = await runEffect(effect, {
                ...api,
                placeGear: (description, x, y, options) =>
                  api.placeGear(description, x, y, options ?? placeOptions),
                inventoryPlace: (id, x, y, options) =>
                  api.inventoryPlace(id, x, y, options ?? placeOptions),
              });
              if (retryResult.ok && retryResult.doc) {
                setDoc(retryResult.doc as Doc);
                if (retryResult.created?.length) {
                  setSelectedIds(retryResult.created);
                  setSelection(null);
                  void attachPlacedToParent(retryResult.created);
                  void snapPlacedDrape(retryResult.created, retryResult.doc as Doc);
                }
                setSetupCompleted((current) => ({ ...current, insert: true }));
                showStatus(retryResult.status ?? 'Placed');
              } else if (retryResult.reason) {
                notify(retryResult.reason);
              }
              dispatchTool({ type: 'settled', epoch: effect.epoch, ok: retryResult.ok });
            },
          };
          // No confirm step while placing: placing the same item again and
          // again was the most-complained-about chore, and a blocking
          // "nudge / allow / cancel" choice on every touch made it worse. Move
          // it clear when there is a free spot beside, otherwise place it where
          // it was clicked; either way one ⌘Z undoes it.
          await pending.retry(suggested ? { nudge: true } : { allowOverlap: true });
          showStatus(
            `${suggested ? 'Moved clear of' : 'Placed over'} ${overlaps[0]?.name ?? 'another item'} · ${
              api.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'
            } to undo`,
            4200,
          );
          return;
        }
        notify(result.reason);
      }
      dispatchTool({ type: 'settled', epoch: effect.epoch, ok: result.ok });
    },
    [dispatchTool, notify, openCreateDialog, persistNewRoomOutlineIfNeeded, showStatus, awaitingRoomOutline, customRoomPrefs, attachPlacedToParent, snapPlacedDrape, placeOnParentId, unitSystem],
  );

  const finishRoomOutline = useCallback(() => {
    const { effect, refusal } = dispatchTool({ type: 'finish' });
    void applyToolEffect(effect, refusal);
  }, [applyToolEffect, dispatchTool]);

  /** Room resize uses exclusive refine dock; walls-only stays overlay so Place can stay open. */
  /**
   * The two ways into room editing.
   *
   * Walls stay on the plan as an overlay so Place can stay open beside them;
   * resizing takes the canvas over, because it needs the whole sheet. The
   * reducer remembers where the exclusive workspace was entered from, so
   * leaving it lands back there instead of dumping the user on a bare canvas.
   */
  const openRoomEditWorkspace = useCallback(
    (focus: 'walls' | 'room' = 'room') => {
      if (!doc?.editable || !doc?.hasRoom) {
        notify(doc?.hasRoom ? 'This plan is read-only' : 'Draw or finish the room first');
        return;
      }
      setSelectedIds([]);
      dispatchTool({ type: 'pick', choice: SELECT });
      if (focus === 'walls') {
        setRoomWorkspaceFocus('walls');
        openOverlay('wall-edit');
        showStatus('Edit walls on · click a wall, then Push / Curve / Length', 4500);
        return;
      }
      enterMode('room-layout');
      setFitToken((t) => t + 1);
      showStatus('Room layout · resize, add/cut, then drag walls on the plan', 4500);
    },
    [doc?.editable, doc?.hasRoom, dispatchTool, enterMode, notify, openOverlay, setRoomWorkspaceFocus, showStatus],
  );

  const openRoomPanel = useCallback(() => {
    openRoomEditWorkspace('room');
  }, [openRoomEditWorkspace]);

  const finishPendingRoomAsRectangle = useCallback(async () => {
    if (!doc?.editable) return;
    const prefs = customRoomPrefs;
    const width = prefs?.guideWidth ?? 60 * 120;
    const depth = prefs?.guideDepth ?? 40 * 120;
    if (toolRef.current.tool.kind === 'path') {
      dispatchTool({ type: 'pick', choice: SELECT });
    }
    try {
      const reply = await api.roomCreate(width, depth);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not finish as a rectangle');
        return;
      }
      if (reply.doc) setDoc(reply.doc as Doc);
      saveNewRoomOutlineRef.current = false;
      setAwaitingRoomOutline(false);
      setCustomRoomPrefs(null);
      if (prefs?.autoDimensions) {
        try {
          const dimmed = await api.roomDimension();
          if (dimmed.ok && dimmed.doc) setDoc(dimmed.doc as Doc);
        } catch {
          /* optional */
        }
      }
      openCreateDialog();
      showStatus('Room ready: finished as a rectangle · next: build stage', 5200);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }, [customRoomPrefs, dispatchTool, doc?.editable, notify, openCreateDialog, showStatus, toolRef]);

  const discardEmptyPlan = useCallback(async () => {
    const reply = await api.discardEmptyPlan();
    if (reply.cancelled) return;
    if (!reply.ok) {
      notify(reply.reason ?? 'Could not discard the empty plan');
      return;
    }
    saveNewRoomOutlineRef.current = false;
    setAwaitingRoomOutline(false);
    setCustomRoomPrefs(null);
    const gone = doc?.path;
    const others = planTabs.filter((tab) => tab.path !== gone);
    setPlanTabs(others);
    // The other open plans stay open; the last of them comes forward.
    const next = others[others.length - 1];
    if (!next || !(await load(next.path))) {
      setDoc(null);
      setActivePlanPath(null);
      enterMode('canvas');
    }
    if (reply.warning) notify(reply.warning);
    else showStatus('Plan discarded', 3200);
    refreshRecent();
  }, [doc?.path, load, notify, planTabs, refreshRecent, showStatus]);

  const cancelPlacement = useCallback(() => {
    const wasPath = toolRef.current.tool.kind === 'path';
    const abandonedNewOutline = saveNewRoomOutlineRef.current && wasPath;
    // Keep saveNewRoomOutlineRef + customRoomPrefs so finishing the outline
    // later still auto-saves / dimensions the New Plan file.
    setArmedInventoryId(null);
    dispatchTool({ type: 'pick', choice: SELECT });
    // The last placing message asks for another click, which now selects.
    setStatus((shown) => (shown?.endsWith('or click to place another') ? null : shown));
    if (abandonedNewOutline) {
      setAwaitingRoomOutline(true);
      openCreateDialog();
      showStatus(
        'Outline canceled: draw corners, finish as rectangle, or discard this empty plan',
        6400,
      );
    }
  }, [dispatchTool, openCreateDialog, showStatus, toolRef]);

  /** Leave stamp mode and open Properties so rotate / repeat are one click away. */
  // A new placement starts square: leaving the stamp (Esc, another tool) clears
  // the turn so it never leaks into the next, unrelated item.
  const stampArmed = tool.tool.kind === 'stamp' ? JSON.stringify(tool.tool) : '';
  const armedStamp = tool.tool.kind === 'stamp' ? tool.tool.stamp : null;
  const placing3d = useMemo(
    () =>
      armedStamp
        ? { name: armedStamp.what === 'gear' ? armedStamp.description : armedStamp.what === 'inventory' ? armedStamp.name : null, turn: placeTurn }
        : null,
    [armedStamp, placeTurn],
  );
  // A tool with nothing to do in the view on screen is put down, so it never
  // looks live while its clicks go nowhere.
  const viewSeenRef = useRef(planView);
  useEffect(() => {
    const opened = viewSeenRef.current !== planView;
    viewSeenRef.current = planView;
    if (toolWorksIn(tool.tool, planView)) return;
    setArmedInventoryId(null);
    dispatchTool({ type: 'pick', choice: SELECT });
    if (opened) return;
    if (tool.tool.kind === 'hand') showStatus(planView === '3d' ? 'Shift-drag or right-drag pans 3D' : 'Drag an empty spot to pan', 4000);
    else showStatus(tool.tool.kind === 'stamp' && planView !== '3d' ? 'Switch to Top or 3D to place items' : 'Switch to Top to use this tool', 4000);
  }, [planView, tool.tool, dispatchTool, showStatus]);
  useEffect(() => {
    if (placeTurnRef.current !== 0) {
      placeTurnRef.current = 0;
      setPlaceTurn(0);
    }
  }, [stampArmed]);

  const finishPlacement = useCallback(() => {
    const hadSelection = selectedIds.length > 0;
    placeTurnRef.current = 0;
    setPlaceTurn(0);
    setArmedInventoryId(null);
    dispatchTool({ type: 'pick', choice: SELECT });
    if (hadSelection) {
      enterMode('inspect');
      setInspectorTab('properties');
      showStatus('Ready to edit, rotate, or Repeat');
    }
  }, [dispatchTool, selectedIds.length, showStatus]);

  const showWorkspace = useCallback(
    (next: Workspace) => {
      if (next !== 'plan') {
        dispatchTool({ type: 'reset' });
        setPrintOpen(false);
      }
      setView(next);
    },
    [dispatchTool],
  );


  const openRecovery = useCallback(
    async (entry: RecoveryEntry) => {
      setBusy(true);
      setBusyMessage('Recovering…');
      setError(null);
      try {
        const recovered = await api.recoveryOpen(entry.id);
        if (!recovered) return;
        if (recovered.kind === 'plan') {
          adopt(recovered.doc as Doc);
          showStatus('Brought back the unsaved changes. Save to keep them.');
        } else {
          setGear(recovered.gear);
          setGearIndex(0);
          showWorkspace('gear');
          showStatus('Brought back the unsaved gear list. Save to keep it.');
        }
        refreshRecoveries();
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
        setBusyMessage(null);
      }
    },
    [adopt, notify, refreshRecoveries, showStatus, showWorkspace],
  );

  /*
   * A plan whose last changes were never saved must say so when it opens:
   * otherwise the older file looks current, and the first new edit replaces
   * the only copy of the lost work.
   */
  offerRecoveryRef.current = async (path: string) => {
    const waiting = (await api.recoveryList().catch(() => [])).find(
      (entry) => entry.kind === 'plan' && entry.sourcePath === path,
    );
    if (!waiting) return;
    const updatedAt = Date.parse(waiting.updatedAt);
    const accepted = await api.confirm({
      title: 'Unsaved work',
      message: `Bring back the unsaved changes to “${planTitle(waiting.displayName)}”?`,
      detail: `VenueDraft closed before they were saved${Number.isFinite(updatedAt) ? ` (${formatRecentTime(updatedAt).toLowerCase()})` : ''}. The saved file stays as it is until you save.`,
      confirmLabel: 'Bring back',
      cancelLabel: 'Use the saved plan',
    });
    if (accepted === true) await openRecovery(waiting);
  };

  const dismissRecovery = useCallback(
    async (entry: RecoveryEntry) => {
      const approved = await api.confirm({
        title: 'Discard unsaved work',
        message: `Discard the unsaved work in “${planTitle(entry.displayName)}”?`,
        detail: 'This cannot be undone. The saved file is not changed.',
        confirmLabel: 'Discard',
        danger: true,
      });
      if (approved !== true) return;
      try {
        const reply = await api.recoveryDismiss(entry.id);
        if (reply.ok) {
          refreshRecoveries();
          showStatus('Discarded the unsaved work');
        } else if (reply.reason) {
          notify(reply.reason);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      }
    },
    [notify, refreshRecoveries, showStatus],
  );

  const armGear = useCallback(
    (description: string) => {
      setArmedInventoryId(null);
      const { refusal } = dispatchTool({
        type: 'pick',
        choice: { kind: 'stamp', stamp: { what: 'gear', description } },
      });
      if (refusal) {
        notify(refusal);
        return;
      }
      setView('plan');
    },
    [dispatchTool, notify, showStatus],
  );

  const rememberRecentInventory = useCallback((id: string, name: string) => {
    setRecentInventory((prev) => [{ id, name }, ...prev.filter((row) => row.id !== id)].slice(0, 8));
  }, []);

  const armInventory = useCallback(
    (id: string, name: string) => {
      setArmedInventoryId(id);
      rememberRecentInventory(id, name);
      const { refusal } = dispatchTool({
        type: 'pick',
        choice: { kind: 'stamp', stamp: { what: 'inventory', id, name } },
      });
      if (refusal) {
        notify(refusal);
        return;
      }
      setView('plan');
    },
    [dispatchTool, notify, rememberRecentInventory, showStatus],
  );

  const inventoryRows = useMemo(
    () =>
      (catalogInventory?.items ?? inventory?.items ?? [])
        // Place / Insert are top-down only — elevations stay in the Inventory tab.
        .filter((item) => (item.view ?? 'plan') === 'plan')
        .map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category ?? null,
          view: item.view ?? null,
        })),
    [catalogInventory?.items, inventory?.items],
  );

  /**
   * The Assets dock is the one place to add objects. Inventory rows come first;
   * Insert's stock fallbacks fill only catalog shapes the company library does
   * not already provide, so the user never has to choose between two browsers.
   */
  const addPanelItems = useMemo(() => {
    const source = catalogInventory?.items ?? inventory?.items ?? [];
    const owned = source.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category ?? null,
      department: item.department ?? null,
      quantityOwned: typeof item.quantityOwned === 'number' ? item.quantityOwned : null,
      view: item.view ?? null,
      width: item.width,
      height: item.height,
      symbolPath: item.symbolPath,
      tracedIcon: item.tracedIcon,
    }));
    const stock = flattenInsertLeaves()
      .filter((leaf) => !matchInsertItem(leaf, inventoryRows))
      .map((leaf) => ({
        leafId: leaf.id,
        name: leaf.label,
        placeName:
          leaf.stockName ?? leaf.keywords.find((keyword) => /\d/.test(keyword)) ?? leaf.keywords[0],
        category: leaf.categories?.[0] ?? null,
        view: 'plan' as const,
      }))
      .filter((item) => Boolean(item.placeName));
    return [...owned, ...stock];
  }, [catalogInventory?.items, inventory?.items, inventoryRows]);

  const [stageRebuildOrigin, setStageRebuildOrigin] = useState<{ x: number; y: number } | null>(
    null,
  );
  /** The wall Edit LED wall was opened on; null builds a new one. */
  const [ledRebuild, setLedRebuild] = useState<(BuiltLedWall & { nodeId: number }) | null>(null);
  /** What stands in a rectangle of the plan: "12 tables, 96 chairs". */
  const standingIn = useCallback(
    (rect: { minX: number; minY: number; maxX: number; maxY: number }) => {
      const boxes = new Map<number, { name: string; minX: number; minY: number; maxX: number; maxY: number }>();
      for (const prim of doc?.scene.primitives ?? []) {
        if (prim.type === 'text' || !prim.owner || prim.discipline === 'measurements' || otherFloorRef.current.has(prim.selectId)) continue;
        const box = boxes.get(prim.selectId) ?? { name: prim.owner, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (let i = 0; i + 1 < prim.pts.length; i += 2) {
          box.minX = Math.min(box.minX, prim.pts[i]!);
          box.maxX = Math.max(box.maxX, prim.pts[i]!);
          box.minY = Math.min(box.minY, prim.pts[i + 1]!);
          box.maxY = Math.max(box.maxY, prim.pts[i + 1]!);
        }
        boxes.set(prim.selectId, box);
      }
      let tables = 0;
      let chairs = 0;
      let stages = 0;
      // An inch of overlap is drawing, not a clash.
      for (const box of boxes.values()) {
        if (box.maxX <= rect.minX + 10 || box.minX >= rect.maxX - 10 || box.maxY <= rect.minY + 10 || box.minY >= rect.maxY - 10) continue;
        if (/chair|stool/i.test(box.name)) chairs++;
        else if (/table|\bround\b|classroom|banquet/i.test(box.name)) tables++;
        else if (/^(tiered )?stage \d/i.test(box.name)) stages++;
      }
      const many = (n: number, word: string) => (n ? [`${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`] : []);
      return [...many(stages, 'stage'), ...many(tables, 'table'), ...many(chairs, 'chair')].join(', ');
    },
    [doc?.scene],
  );
  const stageOrigin = useMemo(() => {
    if (stageRebuildOrigin) return stageRebuildOrigin;
    const extent = doc?.scene.roomExtent;
    if (!extent) return { x: 0, y: 0 };
    return { x: (extent.minX + extent.maxX) / 2, y: extent.minY };
  }, [doc?.scene.roomExtent, stageRebuildOrigin]);

  // LED wall: two feet in from the back of the stage when there is one, else
  // from the back wall, facing the room.
  const ledWallOrigin = useMemo(() => {
    const extent = doc?.scene.roomExtent;
    if (!extent) return { x: 0, y: 0 };
    let stage: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
    for (const prim of doc.scene.primitives) {
      if (prim.type === 'text' || !/^stage \d/i.test(prim.owner ?? '')) continue;
      stage ??= { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      for (let i = 0; i + 1 < prim.pts.length; i += 2) {
        stage.minX = Math.min(stage.minX, prim.pts[i]!);
        stage.maxX = Math.max(stage.maxX, prim.pts[i]!);
        stage.minY = Math.min(stage.minY, prim.pts[i + 1]!);
        stage.maxY = Math.max(stage.maxY, prim.pts[i + 1]!);
      }
    }
    const inset = 2 * UNITS_PER_FOOT;
    if (!stage || !Number.isFinite(stage.minX)) {
      return { x: (extent.minX + extent.maxX) / 2, y: extent.minY + inset };
    }
    const x = (stage.minX + stage.maxX) / 2;
    const atTop = stage.minY + stage.maxY > extent.minY + extent.maxY;
    return atTop ? { x, y: stage.maxY - inset, rotationDeg: 180 } : { x, y: stage.minY + inset };
  }, [doc?.scene]);

  const armInsertLeaf = useCallback(
    (leafId: string) => {
      const leaf = flattenInsertLeaves().find((row) => row.id === leafId);
      if (!leaf) {
        notify('That Insert item is unknown');
        return;
      }
      if (leaf.id === 'proj-combo') {
        const { refusal } = dispatchTool({ type: 'pick', choice: avPairChoice });
        if (refusal) notify(refusal);
        else showStatus('Click where the screen should sit; projector and throw follow', 5000);
        return;
      }
      const match = matchInsertItem(leaf, inventoryRows);
      if (match) {
        armInventory(match.id, match.name);
        return;
      }
      const stock = leaf.stockName ?? leaf.keywords.find((k) => /\d/.test(k)) ?? leaf.keywords[0];
      if (!stock) {
        notify(`Nothing in inventory matches “${leaf.label}”`);
        return;
      }
      armGear(stock);
    },
    [armGear, armInventory, dispatchTool, inventoryRows, notify, showStatus],
  );

  const armLabelText = useCallback(
    (text: string) => {
      const color = hexToColorRef(annotationColor) ?? undefined;
      const { refusal } = dispatchTool({ type: 'pick', choice: labelChoice(text, color) });
      if (refusal) notify(refusal);
    },
    [annotationColor, dispatchTool, notify],
  );

  const armLabel = useCallback(() => {
    const text = annotationDraft.trim();
    if (!text) {
      notify('Enter label text first.');
      annotationInputRef.current?.focus();
      return;
    }
    armLabelText(text);
  }, [annotationDraft, armLabelText, notify]);

  /**
   * One shared command for the top ribbon, side dock, and T shortcut.
   * A useful starter value makes Text a real one-click tool; the focused
   * inspector field can immediately replace it while the stamp stays armed.
   */
  const activateTextTool = useCallback(() => {
    if (!doc?.editable) return;
    // 3D has its own text: click a spot in the room, then type there.
    if (planViewRef.current === '3d' && seatControl.current) {
      seatControl.current.setTexting(!seatControl.current.texting);
      return;
    }
    const text = annotationDraft.trim() || 'Text';
    const choice = labelChoice(text, hexToColorRef(annotationColor) ?? undefined);
    const wasActive = isPressed(toolRef.current, choice);
    const { refusal } = dispatchTool({ type: 'toggle', choice });
    if (refusal) {
      notify(refusal);
      return;
    }
    if (wasActive) {
      showStatus('Text tool off');
      return;
    }
    showStatus(annotationDraft.trim() ? `Click where “${text}” goes` : 'Click where the text goes, then type');
  }, [
    annotationColor,
    annotationDraft,
    dispatchTool,
    doc?.editable,
    notify,
    showStatus,
    toolRef,
  ]);

  const editAnnotationDraft = useCallback(
    (next: string) => {
      setAnnotationDraft(next);
      const { refusal } = dispatchTool({ type: 'retext', text: next });
      if (refusal) notify(refusal);
    },
    [dispatchTool, notify],
  );

  const editAnnotationColor = useCallback(
    (next: string) => {
      if (!/^#[0-9a-f]{6}$/i.test(next)) return;
      setAnnotationColor(next);
      const text = annotationDraft.trim();
      if (!text || !isPressed(toolRef.current, labelChoice(text))) return;
      const { refusal } = dispatchTool({
        type: 'pick',
        choice: labelChoice(text, hexToColorRef(next) ?? undefined),
      });
      if (refusal) notify(refusal);
    },
    [annotationDraft, dispatchTool, notify, toolRef],
  );

  const finishTextTool = useCallback(() => {
    dispatchTool({ type: 'pick', choice: SELECT });
    showStatus('Text placement finished');
  }, [dispatchTool, showStatus]);

  const toggleMeasure = useCallback(() => {
    if (planViewRef.current === '3d' && seatControl.current) {
      seatControl.current.setMeasuring(!seatControl.current.measuring);
      return;
    }
    const { refusal } = dispatchTool({ type: 'toggle', choice: MEASURE });
    if (refusal) notify(refusal);
  }, [dispatchTool, notify]);

  const toggleDimension = useCallback(() => {
    const { refusal } = dispatchTool({ type: 'toggle', choice: DIMENSION });
    if (refusal) notify(refusal);
  }, [dispatchTool, notify]);

  const toggleGrid = useCallback(() => {
    setShowGrid((current) => {
      const next = !current;
      void api.settingsPatch({ drawing: { showGrid: next } }).catch(() => undefined);
      return next;
    });
  }, []);

  const commitSnapStep = useCallback((next: number) => {
    const step = Number.isFinite(next) && next > 0 ? next : 0;
    if (step > 0) lastSnapStepRef.current = step;
    setSnapStep(step);
    void api.settingsPatch({ drawing: { snapStep: step } }).catch(() => undefined);
  }, []);

  const toggleSnap = useCallback(() => {
    const next = snapStep ? 0 : lastSnapStepRef.current || FOOT;
    if (snapStep > 0) lastSnapStepRef.current = snapStep;
    setSnapStep(next);
    void api.settingsPatch({ drawing: { snapStep: next } }).catch(() => undefined);
    showStatus(next ? `Grid snap on, ${formatLength(next, unitSystem)}` : 'Grid snap off');
  }, [showStatus, snapStep, unitSystem]);

  const setDrawingUnits = useCallback((next: 'imperial' | 'metric') => {
    setUnitSystem(next);
    setSnapStep((step) => gridStepIn(step, next));
    lastSnapStepRef.current = gridStepIn(lastSnapStepRef.current, next);
    void api.settingsPatch({ drawing: { units: next } }).catch(() => undefined);
  }, []);

  const importGear = useCallback(async () => {
    setBusy(true);
    setBusyMessage('Importing gear…');
    try {
      const state = await api.gearImport();
      if (state && Array.isArray(state.lists)) {
        setGear(state);
        setGearIndex(0);
        showWorkspace('gear');
        showStatus(
          state.notice ??
            `Imported ${state.lists.length} list${state.lists.length === 1 ? '' : 's'}`,
        );
        inventoryChanged();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyMessage(null);
    }
  }, [notify, showStatus, showWorkspace, inventoryChanged]);

  const openGear = useCallback(async () => {
    try {
      const state = await api.gearOpen();
      if (state && Array.isArray(state.lists)) {
        setGear(state);
        setGearIndex(0);
        showWorkspace('gear');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    }
  }, [notify, showWorkspace]);

  const newGear = useCallback(async () => {
    try {
      const state = await api.gearNew();
      if (state && Array.isArray(state.lists)) {
        setGear(state);
        setGearIndex(0);
        showWorkspace('gear');
        showStatus('Started a blank gear list');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    }
  }, [notify, showStatus, showWorkspace]);

  const saveGear = useCallback(
    async (saveAs: boolean) => {
      const reply = await api.gearSave(saveAs);
      if (reply.cancelled) return;
      if (reply.ok && reply.gear) {
        setGear(reply.gear);
        showStatus(`Saved ${reply.path?.split(/[\\/]/).pop()}`);
      } else if (reply.reason) notify(reply.reason);
    },
    [notify, showStatus],
  );

  const exportGear = useCallback(
    async (kind: 'pdf' | 'csv') => {
      if (!gear) return showStatus('Open a gear list first', 2500);
      try {
        const path = await (kind === 'pdf' ? api.gearExportPdf(gearIndex) : api.gearExportCsv(gearIndex));
        if (path) showStatus(`Saved ${path.split(/[\\/]/).pop()}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      }
    },
    [gear, gearIndex, notify, showStatus],
  );

  const [gearUndone, setGearUndone] = useState(0);
  /** Undo and redo on the gear list page: they step the list, never the plan behind it. */
  const stepGear = useCallback(
    async (step: 'undo' | 'redo') => {
      const reply = await (step === 'undo' ? api.gearUndo() : api.gearRedo());
      if (reply.ok && reply.gear) {
        setGear(reply.gear);
        setGearUndone((n) => n + 1);
      } else showStatus(step === 'undo' ? 'Nothing to undo in this gear list' : 'Nothing to redo in this gear list', 2500);
    },
    [showStatus],
  );

  // --- editing ------------------------------------------------------------

  /** Raised to write the Properties fields again from the plan, after a value was refused or changed nothing. */
  const [draftsAsked, setDraftsAsked] = useState(0);
  const refreshDrafts = useCallback(() => setDraftsAsked((n) => n + 1), []);
  /** Escape in a Properties field puts back the real value and leaves the field, without saving what was typed. */
  const droppingDraftRef = useRef(false);
  const draftEscape = {
    onKeyDownCapture: (event: ReactKeyboardEvent<HTMLElement>) => {
      const field = event.target as HTMLElement;
      if (event.key !== 'Escape' || !field.dataset.draft) return;
      event.preventDefault();
      event.stopPropagation();
      droppingDraftRef.current = true;
      field.blur();
      droppingDraftRef.current = false;
      refreshDrafts();
    },
    onBlurCapture: (event: ReactFocusEvent<HTMLElement>) => {
      if (droppingDraftRef.current) event.stopPropagation();
    },
  };

  const applied = useCallback(
    (reply: { ok: boolean; reason?: string; doc?: Doc; created?: number[] }) => {
      if (reply.ok && reply.doc) {
        setDoc(reply.doc);
        setError(null);
        if (reply.created?.length) {
          setSelectedIds(withoutDimensionTexts(reply.created, reply.doc));
          setSelection(null);
        }
      } else if (reply.reason) {
        notify(reply.reason);
        refreshDrafts();
      }
    },
    [notify, refreshDrafts],
  );

  /** What the open text edit started from: its undo step count, and whether the label is new. */
  const textEditRef = useRef({ from: 0, saves: 0, placed: false });

  const startTextEditing = useCallback((nodeId: number, placed = false) => {
    const primitive = doc?.scene.primitives.find(
      (candidate) => candidate.type === 'text' && candidate.nodeId === nodeId,
    );
    if (!primitive || !doc?.editable) return;
    setSelectionScope(null);
    setSelectedIds([nodeId]);
    setLabelDraft(primitive.text ?? '');
    setTextEditingOriginal(primitive.text ?? '');
    if (primitive.textStyle) {
      setTextStyleDraft(primitive.textStyle);
      setTextSizeDraft(String(Math.round(primitive.textStyle.size * 10) / 10));
      setTextRotationDraft(String(Math.round(primitive.textStyle.angleDegrees * 10) / 10));
    }
    setTextEditingId(nodeId);
    textEditRef.current = { from: doc.undoSteps, saves: 0, placed };
    // Properties opens beside All tools, which stays for the next tool.
    if (workspace.mode === 'draw') {
      setRightPanel(true);
      setWorkTab('panes');
    } else enterMode('inspect');
    setInspectorTab('properties');
    dispatchTool({ type: 'pick', choice: SELECT });
  }, [dispatchTool, doc, enterMode, setRightPanel, workspace.mode]);

  // Text placed with the starter word opens for typing, once the plan holds it.
  useEffect(() => {
    const id = typeNextRef.current;
    if (id == null || !doc?.scene.primitives.some((p) => p.type === 'text' && p.nodeId === id)) return;
    typeNextRef.current = null;
    startTextEditing(id, true);
  }, [doc, startTextEditing]);

  const commitTextEditing = useCallback(async (close = true): Promise<boolean> => {
    const nodeId = textEditingId;
    if (nodeId == null) return true;
    const original =
      selection?.nodeId === nodeId
        ? selection.text ?? ''
        : doc?.scene.primitives.find(
            (candidate) => candidate.type === 'text' && candidate.nodeId === nodeId,
          )?.text ?? '';
    if (labelDraft !== original) {
      const reply = await api.relabel(nodeId, labelDraft);
      applied(reply as { ok: boolean; reason?: string; doc?: Doc });
      if (!reply.ok) return false;
      textEditRef.current.saves++;
    }
    if (close) {
      setTextEditingId(null);
      setTextEditingOriginal(null);
    }
    if (close) showStatus('Text updated');
    return true;
  }, [applied, doc?.scene.primitives, labelDraft, selection, showStatus, textEditingId]);
  commitTextEditingRef.current = commitTextEditing;

  useEffect(() => {
    if (!textEditDirty) return;
    const timer = window.setTimeout(() => {
      void commitTextEditingRef.current(false);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [labelDraft, textEditDirty]);

  const cancelTextEditing = useCallback(async () => {
    const nodeId = textEditingId;
    const original = textEditingOriginal;
    setTextEditingId(null);
    setTextEditingOriginal(null);
    if (nodeId != null && original != null) {
      setLabelDraft(original);
      const { from, saves, placed } = textEditRef.current;
      // Typing saves as it goes. Canceling takes those saves back, and with
      // them a label that was only just put down, as if it never happened.
      if (doc && doc.undoSteps === from + saves) {
        let next: Doc | null = null;
        for (let left = saves + (placed ? 1 : 0); left > 0; left--) next = ((await api.undo()) as Doc | null) ?? next;
        if (next) setDoc(next);
        if (placed) setSelectedIds([]);
        showStatus(placed ? 'Text canceled' : 'Text edit canceled');
        return;
      }
      if (placed) {
        applied((await api.batch('delete', [nodeId])) as { ok: boolean; reason?: string; doc?: Doc });
        setSelectedIds([]);
        showStatus('Text canceled');
        return;
      }
      const saved = doc?.scene.primitives.find(
        (candidate) => candidate.type === 'text' && candidate.nodeId === nodeId,
      )?.text ?? '';
      if (saved !== original) {
        const reply = await api.relabel(nodeId, original);
        applied(reply as { ok: boolean; reason?: string; doc?: Doc });
        if (!reply.ok) return;
      }
    }
    showStatus('Text edit canceled');
  }, [applied, doc, showStatus, textEditingId, textEditingOriginal]);

  const applyTextStyle = useCallback(async (patch: Partial<typeof textStyleDraft>) => {
    const nodeId = textEditingId ?? (selection?.cls === 'RVLabel' ? selection.nodeId : null);
    if (nodeId == null || !doc?.editable) return;
    const reply = await api.setTextStyle(nodeId, patch);
    applied(reply as { ok: boolean; reason?: string; doc?: Doc });
    if (reply.ok) setTextStyleDraft((current) => ({ ...current, ...patch }));
  }, [applied, doc?.editable, selection, textEditingId]);

  /** Turns the temporary readout into real plan annotation: one dimension per leg. */
  const keepMeasurement = useCallback(async () => {
    const readout = toolRef.current.readout;
    if (!hasMeasurement(readout) || !doc?.editable) return;
    const points = readout.points;
    let saved = 0;
    let lastText: string | undefined;
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]!;
      const to = points[i]!;
      const reply = await api.addDimension(from.x, from.y, to.x, to.y, from.nodeId, to.nodeId);
      applied(reply);
      if (!reply.ok) break;
      saved++;
      lastText = reply.text;
    }
    if (!saved) return;
    dispatchTool({ type: 'pick', choice: MEASURE });
    showStatus(
      saved > 1
        ? `Saved ${saved} dimensions · total ${formatLength(measureTotal(points.slice(0, saved + 1)), unitSystem)}`
        : lastText
          ? `Saved ${lastText} as a dimension`
          : 'Saved dimension on the plan',
    );
  }, [doc?.editable, applied, showStatus, dispatchTool, toolRef, unitSystem]);

  /**
   * Hands the drawing to CAD as reusable symbols.
   *
   * The count of blocks is the number worth reporting: it is how many symbols
   * have to be swapped for 3D on the other side, however many are placed.
   */
  const exportDxf = useCallback(async () => {
    if (!doc) return;
    const reply = await api.exportDxf(dxfVisibleOnly ? [...printableLayers] : undefined, dxfIncludeSchedule);
    if (reply.cancelled) return;
    if (reply.ok) {
      showStatus(
        `Exported ${reply.blocks} symbols and ${reply.inserts?.toLocaleString()} placements${reply.schedule && reply.path ? `. The item schedule is beside it: ${reply.path.split(/[\\/]/).pop()?.replace(/\.dxf$/i, '')} schedule.csv` : ''}`,
        9000,
      );
    } else if (reply.reason) notify(reply.reason);
  }, [doc, printableLayers, dxfVisibleOnly, dxfIncludeSchedule, notify, showStatus]);

  /**
   * Select All, which means two different things.
   *
   * In a text field it selects the text; on the drawing it selects every
   * object. The menu owns the shortcut on macOS, so the decision has to be made
   * here rather than left to whichever handler happens to see the key first.
   */
  /**
   * Dimension every wall of the room in one step.
   *
   * The engine has done this since the room builder shipped — it is the same
   * pass the New Plan dialog's "Dimension the room automatically" runs — but
   * once a plan was open there was no way to ask for it again, so a room that
   * grew a wall could not be re-dimensioned without drawing each one by hand.
   */
  /**
   * The show's brief, as the sidecar holds it.
   *
   * Null means this plan has never had one — which is every plan made before
   * the brief existed, and is different from an empty brief somebody started
   * and left blank.
   */
  const [showBrief, setShowBrief] = useState<ShowBrief | null>(null);
  useEffect(() => {
    showBriefRef.current = showBrief;
  }, [showBrief]);

  /** Re-reads the brief from the sidecar. Called on open and after a write. */
  const refreshBrief = useCallback(async () => {
    if (!doc) {
      setShowBrief(null);
      return;
    }
    try {
      setShowBrief((await api.showBrief()) as ShowBrief | null);
    } catch {
      // A brief that cannot be read must not stop the plan being worked on.
      setShowBrief(null);
    }
  }, [doc]);

  /*
   * Re-read on every document revision, not just when the path changes.
   *
   * Keying on the path alone meant the panel kept a stale brief through every
   * reload of the SAME file — reopening it, restoring a version, an edit made
   * anywhere but this panel's own save — and went on measuring the drawing
   * against a headcount the sidecar no longer held.
   */
  useEffect(() => {
    void refreshBrief();
  }, [refreshBrief, doc?.path, doc?.revision]);

  const saveShowBrief = useCallback(
    async (patch: Partial<ShowBrief>, options: { quiet?: boolean } = {}) => {
      /*
       * No `doc` guard. New Plan writes the brief in the same tick it adopts a
       * freshly created plan, when this closure's `doc` is still the previous
       * one (or null) — the main process is the authority on whether a session
       * is open, and it refuses cleanly when there is not.
       */
      const reply = await api.showBriefSet(patch);
      if (!reply.ok) {
        notify(reply.reason ?? 'The show details could not be saved');
        return;
      }
      if (reply.doc) setDoc(reply.doc as Doc);
      if (reply.brief !== undefined) setShowBrief((reply.brief as ShowBrief | null) ?? null);
      // The trailer moved too, so the title-block fields the app caches are
      // stale until the document round-trips.
      if (!options.quiet) showStatus('Show details saved');
    },
    [doc, notify, showStatus],
  );

  const dimensionRoomAutomatically = useCallback(
    async (options: { corners?: boolean } = {}) => {
      const reply = await api.roomDimension(options);
      if (!reply.ok) {
        notify(reply.reason ?? 'The room could not be dimensioned');
        return;
      }
      if (reply.doc) setDoc(reply.doc as Doc);
      showStatus(reply.note ?? 'Room dimensioned');
    },
    [notify, showStatus],
  );

  /** Items of the floors that are not shown in full; set where the floors are read. */
  const otherFloorRef = useRef<ReadonlySet<number>>(new Set());
  /** What can be picked now: items on the active floor, and in Show only this just those. Null is everything. */
  const pickableIds = useRef<number[] | null>(null);
  const selectAll = useCallback(() => {
    const focused = document.activeElement as HTMLElement | null;
    if (isTypingTarget(focused)) {
      (focused as HTMLInputElement).select?.();
      return;
    }
    if (!doc) return;
    // Layers are production layers (p.discipline), not the file's geometry
    // buckets (p.layer): filtering on p.layer matched only 'annotation', so
    // Select All picked up the notes and nothing else. Locked and hidden
    // things stay out, the same as a rubber band, and so do dimmed ones: other
    // floors, and the rest of the plan in Show only this.
    const pickable = pickableIds.current && new Set(pickableIds.current);
    const open = doc.scene.primitives.filter(
      (p) =>
        visible.has(p.discipline) &&
        !lockedLayers.has(p.discipline) &&
        !lockedObjectIds.has(p.selectId) &&
        !hiddenObjectIds.has(p.selectId) &&
        (!pickable || pickable.has(p.selectId)),
    );
    // Everything means the items: "154 selected" for 138 pieces of gear counted
    // the dimensions and notes, and moving or turning them all dragged the
    // room's dimensions off its walls. With only notes to take, it takes those.
    const items = open.filter((p) => p.layer !== 'annotation');
    setSelectedIds([...new Set((items.length ? items : open).map((p) => p.selectId))]);
  }, [doc, visible, lockedLayers, lockedObjectIds, hiddenObjectIds]);

  // What the 3D view leaves out: items on hidden layers and items hidden one
  // by one in Layers, the same as the plan. Without this the 3D view drew every
  // layer, and a hidden layer's labels still floated over the room as tags.
  const hidden3dIds = useMemo(() => {
    if (!doc) return undefined;
    const ids = new Set<number>();
    const only = isolationFocusIds && new Set(isolationFocusIds);
    for (const p of doc.scene.primitives) {
      if (visible.has(p.discipline) && !hiddenObjectIds.has(p.selectId) && (!only || only.has(p.selectId))) continue;
      ids.add(p.selectId);
      ids.add(p.nodeId);
    }
    return ids.size ? ids : undefined;
  }, [doc, visible, hiddenObjectIds, isolationFocusIds]);

  const sheetDraft = sheetText.path && sheetText.path === doc?.path ? sheetText : undefined;
  const printSubtitle = sheetDraft?.sheetNote ?? showBrief?.sheetNote ?? printDefaults.subtitle;
  const printDrawnBy = sheetDraft?.drawnBy ?? showBrief?.drawnBy ?? printDefaults.drawnBy;
  const printRevision = sheetDraft?.revision ?? showBrief?.revision ?? '';
  const typeSheetText = (patch: SheetText) =>
    setSheetText((current) => ({ ...(current.path === doc?.path ? current : {}), ...patch, path: doc?.path }));
  /** Keeps what was typed for the title block with the plan, when it says something new. */
  const saveSheetText = async () => {
    if (!sheetDraft) return;
    const patch: Partial<ShowBrief> = {};
    for (const key of ['sheetNote', 'drawnBy', 'revision'] as const) {
      const typed = sheetDraft[key]?.trim();
      if (typed !== undefined && typed !== (showBrief?.[key] ?? '')) patch[key] = typed;
    }
    if (Object.keys(patch).length) await saveShowBrief(patch, { quiet: true });
    setSheetText({});
  };

  // Once per visit to the print window, so one undo takes it all back.
  const saveSheetTextRef = useRef(saveSheetText);
  saveSheetTextRef.current = saveSheetText;
  useEffect(() => {
    if (!printOpen) void saveSheetTextRef.current();
  }, [printOpen]);

  /** The plan as it prints: without the items hidden one by one. */
  const sheetScene = useMemo(() => {
    if (!doc) return null;
    return hiddenObjectIds.size
      ? { ...doc.scene, primitives: doc.scene.primitives.filter((p) => !hiddenObjectIds.has(p.selectId)) }
      : doc.scene;
  }, [doc, hiddenObjectIds]);

  const loadPrintLegend = useCallback(
    () => api.printLegend({ layers: [...printableLayers], hiddenIds: [...hiddenObjectIds] }).catch(() => []),
    [printableLayers, hiddenObjectIds],
  );

  /** Everything on the sheet but the drawing, the same for the preview, the PDF and the AI's export. */
  const sheetFacts = useCallback((): Omit<PrintSheetInput, 'svg' | 'scale' | 'paper' | 'landscape' | 'legend'> | null => {
    if (!doc) return null;
    const extent = doc.scene.roomExtent ?? doc.scene.extent;
    return {
      title: planTitle(doc.name),
      show: showBrief?.name || planIdentityFields.event || undefined,
      subtitle: printSubtitle.trim() || undefined,
      jobNumber: showBrief?.jobNumber || gear?.lists[gearIndex]?.jobNumber || undefined,
      venue: planIdentityFields.venue || undefined,
      contact: planIdentityFields.contact || undefined,
      drawnBy: printDrawnBy.trim() || undefined,
      revision: printRevision.trim() || undefined,
      roomWidth: extent ? extent.maxX - extent.minX : undefined,
      roomHeight: extent ? extent.maxY - extent.minY : undefined,
      ceilingHeight: roomCeilingHeight > 0 ? roomCeilingHeight : undefined,
      units: unitSystem,
      printedOn: new Date().toLocaleDateString(),
    };
  }, [doc, showBrief, planIdentityFields, printSubtitle, gear, gearIndex, printDrawnBy, printRevision, roomCeilingHeight, unitSystem]);

  const [printLegend, setPrintLegend] = useState<SheetLegendEntry[] | null>(null);
  useEffect(() => {
    if (!printOpen) {
      setPrintLegend(null);
      return;
    }
    let live = true;
    void loadPrintLegend().then((legend) => {
      if (live) setPrintLegend(legend);
    });
    return () => {
      live = false;
    };
  }, [printOpen, loadPrintLegend, doc]);

  /** The sheet being set up: what the preview shows is what the PDF prints. */
  const printSheet = useMemo<PrintSheetInput | null>(() => {
    const facts = printOpen && printLegend ? sheetFacts() : null;
    if (!facts || !sheetScene || !printLegend) return null;
    const sheet = { paper: printPaper, landscape: printLandscape, legend: printLegend };
    return { ...facts, ...sheet, scale: printScale, svg: toSvg(sheetScene, printableLayers, printScale, planBackground, sheet) };
  }, [printOpen, printLegend, sheetFacts, sheetScene, printPaper, printLandscape, printScale, printableLayers, planBackground]);

  const printPdf = async () => {
    if (!doc || !printSheet || printBusy || visible.size === 0) return;
    setPrintBusy(true);
    try {
      const reply = await api.printPdf({ ...printSheet, suggestedName: `${planTitle(doc.name)}.pdf` });
      if (reply.cancelled) return;
      if (reply.ok) {
        setPrintOpen(false);
        setSetupCompleted((current) => ({ ...current, print: true }));
        const drawnBy = printDrawnBy.trim();
        setPrintDefaults((current) => ({ ...current, drawnBy: drawnBy || current.drawnBy }));
        void api.settingsPatch({
          print: {
            scale: printScale,
            paper: printPaper,
            landscape: printLandscape,
            // The same person draws the next plan. The note and the revision are this plan's alone.
            ...(drawnBy ? { drawnBy } : {}),
          },
        });
        const name = reply.path?.split(/[\\/]/).pop();
        showStatus(`Saved ${name}${reply.pages && reply.pages > 1 ? ` · ${reply.pages} sheets` : ''}`);
      } else if (reply.reason) notify(reply.reason);
    } finally {
      setPrintBusy(false);
    }
  };

  /** Places a inventory item where it was dropped on the drawing. */
  const dropItem = useCallback(
    async (id: string, x: number, y: number) => {
      if (!doc?.editable) {
        notify('This plan is read-only, so items cannot be placed on it.');
        return;
      }
      const turn = placeTurnRef.current;
      const reply = (await api.inventoryPlace(
        id,
        x,
        y,
        placeOnParentId != null || turn
          ? { ...(placeOnParentId != null ? { allowOverlap: true } : {}), ...(turn ? { rotate: turn } : {}) }
          : undefined,
      )) as {
        ok: boolean;
        reason?: string;
        doc?: Doc;
        method?: string;
        created?: number[];
        overlaps?: Array<{ id: number; name: string; area: number; fraction: number }>;
        suggested?: { x: number; y: number };
      };
      if (reply.ok && reply.doc) {
        const name =
          inventoryRows.find((row) => row.id === id)?.name ??
          recentInventory.find((row) => row.id === id)?.name ??
          'item';
        rememberRecentInventory(id, name);
        setDoc(reply.doc as Doc);
        if (reply.created?.length) {
          setSelectedIds(reply.created);
          setSelection(null);
          void attachPlacedToParent(reply.created);
        }
        // The gear list stays up for the next drag. A drag places the one item
        // it carried; clicking a row is what keeps placing.
        setInspectorTab('properties');
        setSetupCompleted((current) => ({ ...current, insert: true }));
        showStatus(placeMethodStatus(reply.method));
      } else if (reply.overlaps?.length) {
        const overlaps = reply.overlaps;
        const settle = {
          overlaps,
          suggested: reply.suggested,
          retry: async (opts: { allowOverlap?: boolean; nudge?: boolean }) => {
            setCollisionPending(null);
            const again = (await api.inventoryPlace(id, x, y, {
              ...(placeOnParentId != null ? { allowOverlap: true } : {}),
              ...(turn ? { rotate: turn } : {}),
              ...opts,
            })) as typeof reply;
            if (again.ok && again.doc) {
              setDoc(again.doc as Doc);
              if (again.created?.length) {
                setSelectedIds(again.created);
                setSelection(null);
                void attachPlacedToParent(again.created);
              }
              const name =
                inventoryRows.find((row) => row.id === id)?.name ??
                recentInventory.find((row) => row.id === id)?.name ??
                'item';
              rememberRecentInventory(id, name);
              showStatus(
                `${settle.suggested ? 'Moved clear of' : 'Placed over'} ${overlaps[0]?.name ?? 'another item'} · ${
                  api.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'
                } to undo`,
                4200,
              );
            } else if (again.reason) notify(again.reason);
          },
        };
        // No confirm step: settle the overlap automatically (see applyToolEffect).
        await settle.retry(settle.suggested ? { nudge: true } : { allowOverlap: true });
      } else {
        notify(reply.reason ?? 'Could not place that item');
      }
    },
    [doc, inventoryRows, notify, recentInventory, rememberRecentInventory, showStatus, attachPlacedToParent, placeOnParentId],
  );

  /**
   * Calculate → Lens: puts the projector at the computed throw in front of the
   * selected screen (or a new one at the head of the room), with a dimension.
   */
  const [lensAsk, setLensAsk] = useState(0);
  const [seatingAsk, setSeatingAsk] = useState(0);
  const calculatorScreen = useMemo(() => {
    if (selectedId == null || !doc) return null;
    const owner = doc.scene.primitives.find((p) => p.selectId === selectedId && p.owner)?.owner;
    return owner && /screen|fast\s*fold|e-?z\s*fold|projection/i.test(owner) ? owner : null;
  }, [doc, selectedId]);
  const calculatorScreenHint = calculatorScreen
    ? `Goes in front of the selected ${calculatorScreen}, facing it.`
    : 'Adds a screen at the head of the room, or select a screen first to aim at it.';
  const placeProjectionFromCalculator = useCallback(
    async (placement: ProjectionPlacement) => {
      if (!doc?.editable) {
        notify('This plan is read-only, so gear cannot be placed on it.');
        return;
      }
      const reply = (await api.placeProjection({
        screenNodeId: calculatorScreen ? selectedId : null,
        projectorName: placement.projectorName,
        body: placement.body,
        throwDistance: placement.throwDistance,
        screenWidth: placement.screenWidth,
        screenHeight: placement.screenHeight,
        aspectLabel: placement.aspectLabel,
      })) as { ok: boolean; reason?: string; note?: string; outside?: string; doc?: Doc; created?: number[]; primary?: number[] };
      if (!reply.ok || !reply.doc) {
        notify(reply.reason ?? 'Could not place the projector');
        return;
      }
      setDoc(reply.doc);
      const focus = reply.primary?.length ? reply.primary : reply.created;
      if (focus?.length) {
        setSelectedIds(focus);
        setSelection(null);
      }
      if (reply.outside) {
        notify(reply.outside);
        return;
      }
      showStatus(`${reply.note ?? 'Placed the projector'} · ${api.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'} to undo`, 4200);
    },
    [calculatorScreen, doc, notify, selectedId, showStatus],
  );
  useEffect(
    () => api.onCalculatorPlace((placement) => void placeProjectionFromCalculator(placement as ProjectionPlacement)),
    [placeProjectionFromCalculator],
  );

  /** Places one gear-list line at the drop point without arming repeat placement. */
  const dropGear = useCallback(
    async (description: string, x: number, y: number) => {
      if (!doc?.editable) {
        notify('This plan is read-only, so gear cannot be placed on it.');
        return;
      }
      const turn = placeTurnRef.current;
      const baseOptions = {
        ...(placeOnParentId != null ? { allowOverlap: true } : {}),
        ...(turn ? { rotate: turn } : {}),
      };
      type GearReply = {
        ok: boolean;
        reason?: string;
        doc?: Doc;
        method?: string;
        created?: number[];
        overlaps?: Array<{ id: number; name: string; area: number; fraction: number }>;
        suggested?: { x: number; y: number };
      };
      let reply = (await api.placeGear(
        description,
        x,
        y,
        Object.keys(baseOptions).length ? baseOptions : undefined,
      )) as GearReply;
      let settledNote: string | null = null;
      if (!reply.ok && reply.overlaps?.length) {
        // No confirm step: settle the overlap automatically (see applyToolEffect).
        const nudge = Boolean(reply.suggested);
        settledNote = `${nudge ? 'Moved clear of' : 'Placed over'} ${reply.overlaps[0]?.name ?? 'another item'}`;
        reply = (await api.placeGear(description, x, y, {
          ...baseOptions,
          ...(nudge ? { nudge: true } : { allowOverlap: true }),
        })) as GearReply;
      }
      if (reply.ok && reply.doc) {
        setDoc(reply.doc as Doc);
        if (reply.created?.length) {
          setSelectedIds(reply.created);
          setSelection(null);
          void attachPlacedToParent(reply.created);
        }
        setInspectorTab('properties');
        setSetupCompleted((current) => ({ ...current, insert: true }));
        showStatus(
          settledNote
            ? `${settledNote} · ${api.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'} to undo`
            : placeMethodStatus(reply.method, description),
        );
      } else {
        notify(reply.reason ?? `Could not place ${description}`);
      }
    },
    [doc, notify, showStatus, attachPlacedToParent, placeOnParentId],
  );

  const moveSelection = useCallback(
    async (dx: number, dy: number, joined?: JoinedEnd[]) => {
      if (!selectedIds.length) return;
      // Walls that met the moved one at a corner stretch to stay joined.
      const stretch = joined?.map(({ nodeId, selectId, pointIndex, x, y }) => ({ nodeId, selectId, pointIndex, x, y }));
      applied(
        (await api.batch('move', selectedIds, dx, dy, { allowOverlap: true, stretch, withChairs: true })) as {
          ok: boolean;
          reason?: string;
          doc?: Doc;
        },
      );
    },
    [selectedIds, applied],
  );

  /** A table goes with the chairs set around it, unless they are asked to stay. */
  const deleteSelection = useCallback(async (keepChairs?: unknown, withLights = false) => {
    if (!selectedIds.length) return;
    if (bulkDeleteWarning > 0 && selectedIds.length >= bulkDeleteWarning) {
      const confirmed = await api.confirm({
        title: 'Delete selection?',
        message: `Delete ${selectedIds.length} selected items?`,
        detail: 'This can be undone with Undo, but large deletions are hard to put back by hand.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (confirmed !== true) return;
    }
    const reply = (await api.batch('delete', selectedIds, 0, 0, { withChairs: keepChairs !== true, withLights })) as { ok: boolean; reason?: string; doc?: Doc; hanging?: number[] };
    applied(reply);
    if (reply.ok) {
      setHangingLights(reply.doc && reply.hanging?.length ? { doc: reply.doc, deleted: selectedIds, lights: reply.hanging, keepChairs: keepChairs === true } : null);
      setSelectedIds([]);
      setSelection(null);
    }
  }, [selectedIds, applied, bulkDeleteWarning]);

  /** The lights go with the truss after all: one step, so one Undo brings all of it back. */
  const deleteHangingLights = useCallback(async () => {
    if (!lightsLeft) return;
    setHangingLights(null);
    const before = (await api.undo()) as Doc | null;
    if (!before) return;
    const { deleted, lights, keepChairs } = lightsLeft;
    const reply = (await api.batch('delete', [...deleted, ...lights], 0, 0, { withChairs: !keepChairs, withLights: true })) as { ok: boolean; reason?: string; doc?: Doc };
    if (!reply.ok) setDoc(before);
    applied(reply);
    if (reply.ok) showStatus(`Deleted ${lights.length === 1 ? 'the light' : `the ${lights.length} lights`} too`);
  }, [applied, lightsLeft, showStatus]);

  /** A box select keeps table sets whole; Alt takes just what was in the box. */
  const boxSelect = useCallback(
    async (caught: number[], crossing: boolean, exact: boolean) => {
      const ids = exact ? caught : await api.completeSets(caught, crossing);
      setSelectionScope(null);
      setSelectedIds(ids);
      if (ids.length > 1) {
        showStatus(`${ids.length.toLocaleString()} selected · Align, nudge, or drag together`, 2800);
      }
    },
    [showStatus],
  );

  const duplicateSelection = useCallback(async () => {
    if (!selectedIds.length) return;
    const reply = (await api.batch('duplicate', selectedIds, FOOT, FOOT, { withChairs: true })) as {
      ok: boolean;
      reason?: string;
      doc?: Doc;
      created?: number[];
    };
    applied(reply);
  }, [selectedIds, applied]);

  const copyPlanSelection = useCallback(async () => {
    if (!selectedIds.length) return;
    const reply = await api.copyPlanObjects(selectedIds);
    if (!reply.ok) {
      if (reply.reason) notify(reply.reason);
      return;
    }
    const count = reply.count ?? selectedIds.length;
    const sourceName = reply.sourceName ?? (doc ? planTitle(doc.name) : 'plan');
    setPlanClipboard({ count, sourceName });
    showStatus(`Copied ${count} item${count === 1 ? '' : 's'} from ${sourceName}`);
  }, [doc?.name, notify, selectedIds, showStatus]);

  const cutPlanSelection = useCallback(async () => {
    if (!selectedIds.length || !doc?.editable) return;
    const reply = await api.copyPlanObjects(selectedIds);
    // Never delete what did not reach the clipboard.
    if (!reply.ok) {
      if (reply.reason) notify(reply.reason);
      return;
    }
    setPlanClipboard({ count: reply.count ?? selectedIds.length, sourceName: reply.sourceName ?? planTitle(doc.name) });
    // The lights on a truss were copied with it, so they leave with it.
    await deleteSelection(false, true);
  }, [deleteSelection, doc?.editable, doc?.name, notify, selectedIds]);

  const lastPasteRef = useRef<{ x: number; y: number; count: number } | null>(null);
  const pastePlanSelection = useCallback(async () => {
    if (!doc?.editable) return;
    // Where the pointer is, as in every drawing app. Off the plan (the menu
    // bar, a panel) it lands just off the original. Pasting again without
    // moving steps along, so copies never hide exactly on one another.
    const pointer = cursorStore.get();
    const last = lastPasteRef.current;
    const repeats = pointer && last && last.x === pointer.x && last.y === pointer.y ? last.count : 0;
    lastPasteRef.current = pointer ? { x: pointer.x, y: pointer.y, count: repeats + 1 } : null;
    const reply = await api.pastePlanObjects(
      pointer
        ? { x: pointer.x + repeats * UNITS_PER_FOOT, y: pointer.y - repeats * UNITS_PER_FOOT }
        : undefined,
    );
    applied(reply as { ok: boolean; reason?: string; doc?: Doc; created?: number[] });
    if (reply.ok) {
      if (!planClipboard && reply.text) {
        // Status may still be catching up after a tab switch — refresh badge.
        void api.planClipboardStatus().then((status) => {
          if (status.ok && status.count && status.sourceName) {
            setPlanClipboard({ count: status.count, sourceName: status.sourceName });
          }
        });
      }
      showStatus(`Pasted ${reply.text ?? 'copied items'}`);
    }
  }, [applied, cursorStore, doc?.editable, planClipboard, showStatus]);

  // Another plan window copied items: Paste here will insert them.
  useEffect(
    () =>
      api.onPlanClipboardChanged((status) => {
        setPlanClipboard({ count: status.count, sourceName: status.sourceName });
      }),
    [],
  );

  // A trackpad twist turns the plan view. macOS counts anticlockwise as
  // positive; the view counts clockwise, the way canvas and CSS do.
  const hasDoc = doc != null;
  useEffect(() => {
    if (view !== 'plan' || planView !== 'top' || !hasDoc) return;
    let twisted = false;
    return api.onRotateGesture?.((degrees) => {
      if (degrees) {
        twisted = true;
        turnView(-degrees, 'by');
        return;
      }
      // The fingers lifted: settle on a right angle if the twist ended near one.
      if (twisted) turnView(settleTwist(viewRotationRef.current));
      twisted = false;
    });
  }, [view, planView, hasDoc, turnView]);

  /** Window pixels to plan units, filled in by the plan canvas. */
  const clientToPlanRef = useRef<((clientX: number, clientY: number) => { x: number; y: number } | null) | null>(null);

  // Items dragged here from the plan in another window land where they were let go.
  useEffect(
    () =>
      api.onPlanDropObjects((drop) => {
        if (view !== 'plan' || !doc) {
          notify('Open a plan in this window first, then drag the items in again.');
          return;
        }
        if (!doc.editable) {
          notify('This plan is read-only, so items cannot be dropped into it.');
          return;
        }
        const at = clientToPlanRef.current?.(drop.clientX, drop.clientY) ?? undefined;
        void api.pastePlanObjects(at).then((reply) => {
          applied(reply as { ok: boolean; reason?: string; doc?: Doc; created?: number[] });
          if (reply.ok) {
            showStatus(
              `Copied ${drop.count} item${drop.count === 1 ? '' : 's'} from ${drop.sourceName}`,
            );
          }
        });
      }),
    [applied, doc, notify, showStatus, view],
  );

  /** A selection drag let go outside this window: offer it to the plan window there. */
  const dragSelectionOut = useCallback(
    (screenX: number, screenY: number) => {
      if (!selectedIds.length) return;
      void api.dropSelectionOnWindow(selectedIds, screenX, screenY).then((reply) => {
        if (!reply.ok && reply.reason) notify(reply.reason);
      });
    },
    [notify, selectedIds],
  );

  const openPlanBeside = useCallback(
    async (kind: 'open' | 'new' | 'empty', path?: string) => {
      if (!(await commitTextEditingRef.current(false))) return false;
      // This window is about to give up half its width: fit the plan to what is
      // left once it stops moving (a Mac slides it, and leaves full screen first).
      let settle = 0;
      const onResize = () => {
        window.clearTimeout(settle);
        settle = window.setTimeout(() => {
          stop();
          setFitToken((t) => t + 1);
        }, 300);
      };
      const stop = () => window.removeEventListener('resize', onResize);
      window.addEventListener('resize', onResize);
      window.setTimeout(stop, 4000);
      try {
        const reply = await api.openBeside(kind, path);
        if (!reply.ok && !reply.cancelled && reply.reason) notify(reply.reason);
        return reply.ok;
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [notify],
  );

  /**
   * Moves a plan from this window's tabs into a window on the other half of the
   * screen. The plan showing hands over to its neighbor first, which asks about
   * unsaved work, so the file is never open twice.
   */
  const putTabBeside = useCallback(
    async (path: string) => {
      if (doc?.path === path) {
        const index = planTabs.findIndex((tab) => tab.path === path);
        const next = planTabs[index + 1] ?? planTabs[index - 1];
        if (!next || !(await switchPlanTab(next.path))) return;
      }
      if (await openPlanBeside('open', path)) {
        setPlanTabs((current) => current.filter((tab) => tab.path !== path));
      }
    },
    [doc?.path, openPlanBeside, planTabs, switchPlanTab],
  );

  const stepPlanTab = useCallback(
    (step: 1 | -1) => {
      const index = planTabs.findIndex((tab) => tab.path === doc?.path);
      const next = planTabs[(index + step + planTabs.length) % planTabs.length];
      if (index === -1 || !next || planTabs.length < 2) {
        notify('Only one plan is open. Open another and it gets its own tab.');
        return;
      }
      void switchPlanTab(next.path);
    },
    [doc?.path, notify, planTabs, switchPlanTab],
  );

  /** Puts a tab at a new place in the row. */
  const movePlanTab = useCallback((path: string, to: number) => {
    setPlanTabs((current) => {
      const from = current.findIndex((tab) => tab.path === path);
      const place = Math.max(0, Math.min(current.length - 1, to));
      if (from === -1 || from === place) return current;
      const next = [...current];
      next.splice(place, 0, ...next.splice(from, 1));
      return next;
    });
  }, []);

  const shiftPlanTab = useCallback(
    (step: 1 | -1) => {
      const index = planTabs.findIndex((tab) => tab.path === doc?.path);
      if (index === -1 || planTabs.length < 2) {
        notify('Only one plan is open. Open another and it gets its own tab.');
        return;
      }
      movePlanTab(planTabs[index]!.path, index + step);
    },
    [doc?.path, movePlanTab, notify, planTabs],
  );

  const focusOtherPlanWindow = useCallback(async () => {
    const windows = await api.planWindows();
    if (windows.length < 2) {
      notify('Only one plan window is open. Use Open plan beside to add another.');
      return;
    }
    const here = windows.findIndex((w) => w.current);
    const next = windows[(here + 1) % windows.length];
    if (next) await api.focusPlanWindow(next.windowId);
  }, [notify]);

  /** Moves the calculator into a window of its own, beside this one. */
  const popOutCalculator = useCallback(() => {
    const extent = doc?.scene.roomExtent;
    void api.popOutCalculator(
      calculatorQuery(
        unitSystem,
        extent ? extent.maxX - extent.minX : undefined,
        extent ? extent.maxY - extent.minY : undefined,
        darkMode ? 'dark' : 'light',
        { roomCeiling: roomCeilingHeight, canPlace: doc?.editable, withTyped: calculatorOpen },
      ),
    );
    closeOverlay('calculator');
  }, [calculatorOpen, closeOverlay, darkMode, doc?.editable, doc?.scene.roomExtent, roomCeilingHeight, unitSystem]);

  const groupPlanSelection = useCallback(async () => {
    if (!doc?.editable || selectedIds.length < 2) return;
    const reply = await api.groupPlanObjects(selectedIds);
    if (!reply.ok) {
      if (reply.reason) notify(reply.reason);
      return;
    }
    if (reply.doc) setDoc(reply.doc as Doc);
    showStatus(reply.text ?? 'Grouped');
  }, [doc?.editable, notify, selectedIds, showStatus]);

  const ungroupPlanSelection = useCallback(async () => {
    if (!doc?.editable || !selectedIds.length) return;
    const reply = await api.ungroupPlanObjects(selectedIds);
    if (!reply.ok) {
      if (reply.reason) notify(reply.reason);
      return;
    }
    if (reply.doc) setDoc(reply.doc as Doc);
    showStatus(reply.text ?? 'Ungrouped');
  }, [doc?.editable, notify, selectedIds, showStatus]);

  // Drop selected ids the current plan no longer has (deleted, undone, or a
  // different plan), so a stale id can never block a group move or edit.
  useEffect(() => {
    if (!doc || !selectedIds.length) return;
    const present = new Set<number>();
    for (const p of doc.scene.primitives) {
      if (p.selectId != null) present.add(p.selectId);
      if (p.nodeId != null) present.add(p.nodeId);
    }
    if (selectedIds.every((id) => present.has(id))) return;
    setSelectedIds((current) => current.filter((id) => present.has(id)));
  }, [doc, selectedIds]);

  const selectedTableIds = useMemo(() => {
    if (!doc || !selectedIds.length) return [] as number[];
    return selectedIds.filter((id) => {
      const prim = doc.scene.primitives.find((p) => (p.selectId || p.nodeId) === id);
      const name = prim?.owner || prim?.cls || '';
      return classifySelectionKind([name]) === 'table';
    });
  }, [doc, selectedIds]);

  const applyTableSeats = useCallback(async (requestedSeats?: number) => {
    if (!doc?.editable || !selectedTableIds.length) return;
    const seats = Math.round(Number(requestedSeats ?? tableSeatsDraft));
    if (!(seats >= 0 && seats <= 24)) {
      notify('Chairs per table must be 0–24');
      return;
    }
    const standoff = tableChairGapDraft.trim()
      ? parseLength(tableChairGapDraft, unitSystem)
      : null;
    if (tableChairGapDraft.trim() && !(standoff != null && standoff > 0)) {
      notify('Enter a valid chair gap');
      return;
    }
    const reply = (await api.setTableSeats({
      tableIds: selectedTableIds,
      seats,
      standoff: standoff ?? undefined,
    })) as { ok: boolean; reason?: string; doc?: Doc; text?: string };
    // The tables stay selected, not their new chairs, so + can be pressed again.
    applied({ ...reply, created: selectedTableIds });
    if (reply.ok) showStatus(reply.text ?? `Set ${seats} chairs`, 3500);
    else if (reply.reason) notify(reply.reason);
  }, [
    applied,
    doc?.editable,
    notify,
    selectedTableIds,
    showStatus,
    tableChairGapDraft,
    tableSeatsDraft,
    unitSystem,
  ]);

  const nudgeTableSeats = useCallback(
    (delta: number) => {
      const current = Number(tableSeatsDraft);
      const next = Math.max(0, Math.min(24, Math.round((Number.isFinite(current) ? current : 0) + delta)));
      setTableSeatsDraft(String(next));
      void applyTableSeats(next);
    },
    [applyTableSeats, tableSeatsDraft],
  );

  const applyTableAutoNumber = useCallback(async () => {
    if (!doc?.editable || !selectedTableIds.length) return;
    const start = Math.max(1, Math.round(Number(tableNumberStartDraft) || 1));
    const padWidth = Math.max(0, Math.min(6, Math.round(Number(tableNumberPadDraft) || 0)));
    const reply = (await api.autoNumberTables({
      tableIds: selectedTableIds,
      start,
      order: tableNumberOrder,
      prefix: tableNumberPrefixDraft.trim() || undefined,
      suffix: tableNumberSuffixDraft.trim() || undefined,
      padWidth: padWidth > 0 ? padWidth : undefined,
    })) as { ok: boolean; reason?: string; doc?: Doc; text?: string; created?: number[] };
    // The tables stay selected, not their new numbers, so the numbering options stay in reach.
    applied({ ...reply, created: undefined });
    if (reply.ok) {
      showStatus(reply.text ?? 'Numbered tables', 3500);
    } else if (reply.reason) notify(reply.reason);
  }, [
    applied,
    doc?.editable,
    notify,
    selectedTableIds,
    showStatus,
    tableNumberOrder,
    tableNumberStartDraft,
    tableNumberPrefixDraft,
    tableNumberSuffixDraft,
    tableNumberPadDraft,
  ]);

  const applyTableSpacing = useCallback(async () => {
    if (!doc?.editable || selectedTableIds.length < 2) return;
    const spacing = parseLength(tableSpacingDraft, unitSystem);
    if (!(spacing != null && spacing > 0)) {
      notify('Enter a valid table spacing');
      return;
    }
    const reply = (await api.spaceTables({
      tableIds: selectedTableIds,
      spacingX: spacing,
      spacingY: spacing,
      order: tableNumberOrder,
    })) as { ok: boolean; reason?: string; doc?: Doc; text?: string };
    applied(reply);
    if (reply.ok) showStatus(reply.text ?? 'Spaced tables', 3500);
    else if (reply.reason) notify(reply.reason);
  }, [
    applied,
    doc?.editable,
    notify,
    selectedTableIds,
    showStatus,
    tableNumberOrder,
    tableSpacingDraft,
    unitSystem,
  ]);

  /** Rectangular array — columns × rows with optional centre-to-centre gaps. */
  const arraySelectionGrid = useCallback(async () => {
    if (selectedIds.length !== 1 || !selection) {
      notify('Select one item to array');
      return;
    }
    if (selection.nodeId !== selectedIds[0]) return;
    const columns = Math.floor(Number(arrayColsDraft));
    const rows = Math.floor(Number(arrayRowsDraft));
    if (!(columns >= 1 && rows >= 1) || columns * rows < 2) {
      notify('Enter columns and rows whose product is at least 2');
      return;
    }
    if (columns * rows > 200) {
      notify('Array is capped at 200. Use the seating planner for full-room fills');
      return;
    }
    const gapX = arrayGapXDraft.trim() ? parseLength(arrayGapXDraft, unitSystem) : null;
    const gapY = arrayGapYDraft.trim() ? parseLength(arrayGapYDraft, unitSystem) : null;
    if (arrayGapXDraft.trim() && !(gapX != null && gapX >= 0)) {
      notify('Enter a valid gap X');
      return;
    }
    if (arrayGapYDraft.trim() && !(gapY != null && gapY >= 0)) {
      notify('Enter a valid gap Y');
      return;
    }
    // One row sent up or down is a column.
    const upright = rows === 1 && (arrayDirection === 'up' || arrayDirection === 'down');
    const reply = (await api.arrayGrid(
      selection.nodeId,
      upright ? 1 : columns,
      upright ? columns : rows,
      gapX,
      gapY,
      arrayDirection,
    )) as {
      ok: boolean;
      reason?: string;
      doc?: Doc;
      created?: number[];
    };
    applied(reply);
    if (reply.ok) {
      enterMode('inspect');
      setInspectorTab('properties');
      setSetupCompleted((current) => ({ ...current, repeat: true }));
      const n = reply.created?.length ?? columns * rows;
      setSelectedIds(reply.created ?? selectedIds);
      showStatus(`Arrayed ${columns} × ${rows} · ${n} selected`);
    }
  }, [
    selectedIds,
    selection,
    arrayColsDraft,
    arrayRowsDraft,
    arrayGapXDraft,
    arrayGapYDraft,
    arrayDirection,
    unitSystem,
    applied,
    notify,
    showStatus,
  ]);

  const applyWallSetback = useCallback(async () => {
    if (!selectedIds.length || !doc?.editable) {
      notify('Select items to space from a wall');
      return;
    }
    const distance = parseLength(wallSetbackDraft, unitSystem);
    if (!(distance != null && distance >= 0)) {
      notify(unitSystem === 'metric' ? 'Enter a distance (for example 0.6m)' : "Enter a distance (for example 2')");
      return;
    }
    const reply = (await api.setbackFromWall(selectedIds, distance, {
      mode: wallSetbackMode,
      faceWall: wallSetbackFace && selectedIds.length === 1,
    })) as { ok: boolean; reason?: string; doc?: Doc };
    applied(reply);
    if (reply.ok) {
      showStatus(
        wallSetbackMode === 'group'
          ? `Moved group ${formatLength(distance, unitSystem)} from wall`
          : `Set ${selectedIds.length} item${selectedIds.length === 1 ? '' : 's'} ${formatLength(distance, unitSystem)} from wall`,
        3500,
      );
    }
  }, [
    selectedIds,
    doc?.editable,
    wallSetbackDraft,
    wallSetbackMode,
    wallSetbackFace,
    unitSystem,
    applied,
    notify,
    showStatus,
  ]);

  const reorderSelection = useCallback(
    async (to: 'bring-to-front' | 'send-to-back') => {
      if (!selectedIds.length) return;
      applied((await api.batch(to, selectedIds)) as { ok: boolean; reason?: string; doc?: Doc });
    },
    [selectedIds, applied],
  );

  /** Unturned items 3D shows facing opposite to their drawing; a turn made in 3D goes on from what it shows. */
  const shownBackRef = useRef<number[]>([]);
  const rotateSelection = useCallback(
    async (degrees: number) => {
      if (!selectedIds.length) return;
      const shownBack = planView === '3d' ? shownBackRef.current : [];
      applied((await api.batch('rotate', selectedIds, degrees, 0, { withChairs: true, shownBack })) as { ok: boolean; reason?: string; doc?: Doc });
    },
    [selectedIds, applied, planView],
  );

  /** Chairs that follow the selected tables, so a drag shows them moving too. */
  const [followIds, setFollowIds] = useState<number[]>([]);
  useEffect(() => {
    if (!selectedIds.length || !doc) {
      setFollowIds((current) => (current.length ? [] : current));
      return;
    }
    let live = true;
    void api.chairsOfTables(selectedIds).then((ids) => {
      if (live) setFollowIds((current) => (current.length === ids.length && current.every((id, i) => id === ids[i]) ? current : ids));
    });
    return () => {
      live = false;
    };
  }, [selectedIds, doc]);

  /** Option/Alt-drag in 3D: a copy lands where the drag ends, chairs and all. */
  const copySelectionBy = useCallback(
    async (dx: number, dy: number) => {
      if (!selectedIds.length) return;
      const ids = [...new Set([...selectedIds, ...followIds])];
      const reply = (await api.batch('duplicate', ids, dx, dy)) as { ok: boolean; reason?: string; doc?: Doc; created?: number[] };
      applied(reply);
    },
    [selectedIds, followIds, applied],
  );

  /** Cable mode's patch report, read back after every plan change (gear moves change lengths). */
  useEffect(() => {
    if (!cableMode || !doc) return;
    let live = true;
    void api.patches().then((report) => {
      if (live) setPatchReport(report);
    });
    return () => {
      live = false;
    };
  }, [cableMode, doc]);

  /**
   * The patch row that is picked, while the plan still shows its ends as the
   * selection. Picking anything else on the plan lets the row go.
   */
  const pickedCable = useMemo(() => {
    if (!cableMode || !activePatchId) return null;
    const row = patchReport?.rows.find((r) => r.id === activePatchId);
    if (!row) return null;
    const ends = [...new Set([row.fromId, row.toId].filter((v): v is number => v != null))];
    // Nothing selected leaves the row as the only thing picked (a cable just added).
    if (selectedIds.length && (planView !== 'top' || selectedIds.length !== ends.length || !ends.every((id) => selectedIds.includes(id)))) return null;
    return activePatchId;
  }, [cableMode, activePatchId, patchReport, planView, selectedIds]);
  const deletePatchCable = useCallback(
    async (id: string) => {
      if (!patchReport) return;
      const reply = await api.setPatches({
        cables: patchReport.cables.filter((c) => c.id !== id),
        devices: patchReport.devices,
      });
      if (!reply.ok || !reply.report) {
        notify(reply.reason ?? 'Could not delete the cable');
        return;
      }
      setActivePatchId(null);
      setSelectedIds([]);
      setPatchReport(reply.report);
      if (reply.doc) setDoc(reply.doc as Doc);
      showStatus('Cable deleted', 3000);
    },
    [patchReport, notify, showStatus],
  );

  /** Lines on the plan between the two ends of each cable, one per pair of gear. */
  const patchLines = useMemo(() => {
    if (!cableMode || !patchReport) return [];
    const byPair = new Map<
      string,
      { fromId: number; toId: number; color: string; count: number; active: boolean; route: number[] | null }
    >();
    const typeOf = new Map(patchReport.cables.map((c) => [c.id, c.type] as const));
    for (const row of patchReport.rows) {
      if (row.fromId == null || row.toId == null) continue;
      const type = typeOf.get(row.id) ?? '';
      const k = `${row.fromId}>${row.toId}|${type}`;
      const line = byPair.get(k) ?? {
        fromId: row.fromId,
        toId: row.toId,
        color: patchColor(type),
        count: 0,
        active: false,
        route: row.route ?? null,
      };
      line.count++;
      if (row.id === activePatchId) line.active = true;
      byPair.set(k, line);
    }
    return [...byPair.values()];
  }, [cableMode, patchReport, activePatchId]);

  /** Pull sheet CSV: placed gear plus the patch list's cables at stock lengths. */
  const exportPullSheet = async () => {
    const owned = (catalogInventory?.items ?? [])
      .filter((item) => typeof item.quantityOwned === 'number')
      .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
    const reply = await api.pullSheetExport(owned);
    if (reply.cancelled) return;
    if (reply.ok) showStatus(`Exported pull sheet${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4000);
    else notify(reply.reason ?? 'Could not export pull sheet');
  };

  /** Hand-set heights for the 3D view, read back after every plan change. */
  const [elevations3d, setElevations3d] = useState<ReadonlyMap<number, number>>(() => new Map());
  useEffect(() => {
    if (planView === 'top' || !doc) return;
    let live = true;
    void api.elevationOverrides().then((rows) => {
      if (!live) return;
      setElevations3d((current) => {
        const next = new Map(rows.map((row) => [row.id, row.elevation] as const));
        if (next.size === current.size && [...next].every(([id, e]) => current.get(id) === e)) return current;
        return next;
      });
    });
    return () => {
      live = false;
    };
  }, [planView, doc]);

  /** Where lights are pointed, read back after every plan change (3D beams, and the line on the plan). */
  const [aims3d, setAims3d] = useState<ReadonlyMap<number, { x: number; y: number; z: number }>>(() => new Map());
  useEffect(() => {
    if (!doc) return;
    let live = true;
    void api.aims().then((rows) => {
      if (!live) return;
      setAims3d((current) => {
        const next = new Map(rows.map((r) => [r.id, { x: r.x, y: r.y, z: r.z }] as const));
        const same =
          next.size === current.size &&
          [...next].every(([id, a]) => {
            const b = current.get(id);
            return !!b && b.x === a.x && b.y === a.y && b.z === a.z;
          });
        return same ? current : next;
      });
    });
    return () => {
      live = false;
    };
  }, [doc]);

  /** Heights along cable runs that climb a truss or drop from gear (3D only). */
  const [cableRises3d, setCableRises3d] = useState<ReadonlyMap<number, readonly number[]>>(() => new Map());
  useEffect(() => {
    if (planView !== '3d' || !doc) return;
    let live = true;
    void api.cableRises().then((rows) => {
      if (!live) return;
      setCableRises3d((current) => {
        const same = rows.length === current.size && rows.every((r) => current.get(r.id)?.join() === r.z.join());
        return same ? current : new Map(rows.map((r) => [r.id, r.z] as const));
      });
    });
    return () => {
      live = false;
    };
  }, [planView, doc]);

  /** The Nudge pad: each arrow moves the way it points on screen, like the arrow keys. */
  const nudgeOnScreen = (x: number, y: number) => {
    const d = nudgeForView({ x: x * nudgeStep, y: y * nudgeStep }, viewRotationRef.current);
    return moveSelection(d.x, -d.y || 0);
  };

  /** Point lights from the 3D view: one undo step. */
  const aimInThreeD = useCallback(
    async (ids: number[], target: { x: number; y: number; z?: number } | null) => {
      if (!doc?.editable || !ids.length) return;
      applied(await api.setAim(ids, target));
    },
    [doc?.editable, applied],
  );

  /** The lights in the selection: what "Aim" in Properties works on. */
  const aimableIds = useMemo(() => {
    if (!doc || !selectedIds.length) return [];
    const chosen = new Set(selectedIds);
    const out = new Set<number>();
    for (const p of doc.scene.primitives) {
      if (!chosen.has(p.selectId) || p.discipline !== 'lighting') continue;
      if (/\b(console|dimmer|rack|snake|case|tree|stand)\b/i.test(p.owner ?? '')) continue;
      out.add(p.selectId);
    }
    return [...out];
  }, [doc, selectedIds]);
  /** Lights waiting for the click that says where to point. */
  const [aimPick, setAimPick] = useState<number[] | null>(null);
  useEffect(() => {
    if (aimPick && aimPick.join() !== aimableIds.join()) setAimPick(null);
  }, [aimPick, aimableIds]);
  const aimLines = useMemo(
    () => aimableIds.flatMap((id) => (aims3d.has(id) ? [{ id, x: aims3d.get(id)!.x, y: aims3d.get(id)!.y }] : [])),
    [aimableIds, aims3d],
  );
  const [aimHeightDraft, setAimHeightDraft] = useState('');
  const aimedAt = aimableIds.length ? aims3d.get(aimableIds[0]!) : undefined;
  useEffect(() => {
    setAimHeightDraft(aimedAt ? formatLength(aimedAt.z, unitSystem) : '');
  }, [aimedAt, unitSystem]);
  const commitAimHeight = () => {
    if (!aimedAt) return;
    const z = parseLength(aimHeightDraft, unitSystem);
    if (z == null || !Number.isFinite(z) || z < 0) {
      setAimHeightDraft(formatLength(aimedAt.z, unitSystem));
      return;
    }
    if (Math.abs(z - aimedAt.z) < 1) return;
    void aimInThreeD(aimableIds, { x: aimedAt.x, y: aimedAt.y, z });
  };
  const aimControls = aimableIds.length > 0 && planView === 'top' && (
    <div className="tool-group">
      <span className="tool-label">Aim</span>
      <p className="hint">
        {aimedAt
          ? `Points at ${formatLength(aimedAt.x, unitSystem)}, ${formatLength(aimedAt.y, unitSystem)}. The 3D view shows the beam.`
          : 'Not aimed yet. Pick a spot on the plan to point at.'}
      </p>
      {aimedAt && (
        <div className="field">
          <label htmlFor="aim-height">Height of the spot</label>
          <input
            id="aim-height"
            className="num"
            value={aimHeightDraft}
            disabled={!doc?.editable}
            onChange={(e) => setAimHeightDraft(e.target.value)}
            onBlur={commitAimHeight}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitAimHeight();
            }}
          />
        </div>
      )}
      <div className="text-action-row">
        <button
          type="button"
          className={`text-action${aimPick ? ' is-on' : ''}`}
          aria-pressed={!!aimPick}
          disabled={!doc?.editable}
          onClick={() => {
            dispatchTool({ type: 'pick', choice: SELECT });
            setAimPick((current) => (current ? null : aimableIds));
          }}
        >
          Point at a spot
        </button>
        {aimedAt && (
          <button type="button" className="text-action" disabled={!doc?.editable} onClick={() => void aimInThreeD(aimableIds, null)}>
            Clear aim
          </button>
        )}
      </div>
    </div>
  );

  /** Raise or lower items from the 3D view: one undo step for the lot. */
  const liftInThreeD = useCallback(
    async (ids: number[], elevation: number | null) => {
      if (!doc?.editable || !ids.length) return;
      const reply = await api.setElevations(ids, elevation);
      if (!reply.ok) notify(reply.reason ?? 'Could not set height');
      else {
        if (reply.doc) setDoc(reply.doc as Doc);
        showStatus(reply.note ?? 'Height set', 2400);
      }
    },
    [doc?.editable, notify, showStatus],
  );

  // Several items show the height they share, or an empty box when they differ.
  useEffect(() => {
    setManyHeightDraft('');
    if (selectedIds.length < 2 || !doc) return;
    let live = true;
    void api.selectionElevations(selectedIds).then((rows) => {
      if (!live) return;
      const heights = rows.filter((row) => row.key).map((row) => row.elevation);
      const first = heights[0];
      if (first && heights.every((each) => Math.abs(each - first) < 1)) setManyHeightDraft(formatLength(first, unitSystem));
    });
    return () => {
      live = false;
    };
  }, [selectedIds, doc?.revision, unitSystem]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitManyHeight = () => {
    const height = manyHeightDraft.trim() ? parseLength(manyHeightDraft, unitSystem) : null;
    if (manyHeightDraft.trim() && !(height != null && height >= 0)) {
      notify('Enter a valid height');
      return;
    }
    void liftInThreeD(selectedIds, height);
  };

  /* ── Floors ─────────────────────────────────────────────────────────── */
  const [floorsInfo, setFloorsInfo] = useState<FloorsInfo>(EMPTY_FLOORS);
  const [floorsOpen, setFloorsOpen] = useState(false);
  const refreshFloors = useCallback(async () => {
    const next = await api.floors();
    setFloorsInfo((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    return next;
  }, []);
  useEffect(() => {
    if (!doc) {
      setFloorsInfo(EMPTY_FLOORS);
      return;
    }
    void refreshFloors();
  }, [doc, refreshFloors]);
  const multiFloor = floorsInfo.floors.length > 1;
  /** Items on other floors: faded and not pickable on the 2D plan. */
  const otherFloorSet = useMemo(() => new Set(otherFloorIds(floorsInfo)), [floorsInfo]);
  otherFloorRef.current = otherFloorSet;
  const floorFocusIds = useMemo(() => {
    if (!otherFloorSet.size || !doc) return isolationFocusIds;
    const base = isolationFocusIds ?? [...new Set(doc.scene.primitives.map((p) => p.selectId || p.nodeId))];
    return base.filter((id) => !otherFloorSet.has(id));
  }, [otherFloorSet, isolationFocusIds, doc]);
  pickableIds.current = floorFocusIds;
  const floorBase = useMemo(() => floorBases(floorsInfo), [floorsInfo]);
  const elevationView = planView === 'front' || planView === 'side';
  const elevationScene = elevationView ? doc?.scene : undefined;
  /** Front looks from the audience, whichever side of the page they sit on. */
  const elevationRoom = useMemo(() => (elevationScene ? readRoom(elevationScene) : null), [elevationScene]);
  /** Heights as the Front view draws them: gear nobody lifted stands on the deck under it, not on the floor. */
  const standingRef = useRef(<T extends { id: number; elevation: number }>(rows: T[]): T[] => rows);
  standingRef.current = (rows) => {
    if (!doc || rows.every((row) => row.elevation > 0)) return rows;
    const items = new Map(elevationItemsFor(doc.scene).map((item) => [item.id, item] as const));
    const decks = stageDecks([...items.values()]);
    return rows.map((row) => {
      const item = items.get(row.id);
      return row.elevation > 0 || !item || !standsOnDecks(item.name) ? row : { ...row, elevation: deckUnder(item, decks) };
    });
  };
  const elevationSide = elevationRoom ? audienceSide(elevationRoom) : 'bottom';
  /** The standing things on the plan, one box per object, for the Front and Side views. */
  const elevationItemsFor = (scene: Scene, room: Room3D = readRoom(scene)): ElevationItem[] => {
    const byOwner = new Map<number, ElevationItem>();
    const bounds = new Map<number, [number, number, number, number]>();
    // Outlines of turned items, to read a chair's front from its turn.
    const turns = scene.turns ?? {};
    const outlines = new Map<number, number[]>();
    for (const prim of scene.primitives) {
      if (prim.layer === 'walls' || prim.layer === 'region' || prim.layer === 'annotation') {
        continue;
      }
      const id = prim.selectId || prim.nodeId;
      if (!id) continue;
      // Flat drawing (bare lines, rectangles, arcs) and cable
      // runs lie on the floor; they have nothing to stand up.
      if (!prim.owner || /^(power|signal) run\b/i.test(prim.owner)) continue;
      const pts = prim.pts;
      if (!pts || pts.length < 4) continue;
      if (turns[id] != null) {
        const o = outlines.get(id);
        if (o) o.push(...pts);
        else outlines.set(id, [...pts]);
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const x = pts[i]!;
        const y = pts[i + 1]!;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      if (!Number.isFinite(minX)) continue;
      // One object can be drawn as several pieces (a straight
      // LED wall is a strip of column rectangles): it stands
      // up as the union of all of them, not its biggest piece.
      const existing = byOwner.get(id);
      const seen = bounds.get(id);
      if (seen) {
        minX = Math.min(minX, seen[0]);
        minY = Math.min(minY, seen[1]);
        maxX = Math.max(maxX, seen[2]);
        maxY = Math.max(maxY, seen[3]);
      }
      bounds.set(id, [minX, minY, maxX, maxY]);
      const width = Math.max(120, maxX - minX);
      const height = Math.max(120, maxY - minY);
      byOwner.set(id, {
        id,
        name: existing?.name ?? (scene.looks?.[id] || prim.owner || itemKind(prim.cls, prim)),
        ...(scene.looks?.[id] ? { called: prim.owner } : {}),
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        width,
        height,
        elevation: elevations3d.get(id) ?? 0,
        floorBase: floorBase.get(id) ?? 0,
      });
    }
    for (const [id, item] of byOwner) {
      const front = chairFrontFromOutline(turns[id], outlines.get(id) ?? []);
      if (front != null) item.facing = front;
    }
    // Screens and lecterns face where 3D shows them facing.
    for (const it of room.items) {
      const item = byOwner.get(it.id);
      if (item && hasElevationFront(it.name)) item.facing = it.facing;
    }
    // A joined run of drape stands as one, with the pictures 3D lets into it.
    const pictures: ElevationItem[] = [];
    for (const run of room.drapes) {
      const tall = drapeRunHeight(run, run.openings.map((o) => o.top), roomCeilingHeight);
      for (const id of run.sectionIds) {
        const item = byOwner.get(id);
        if (item) item.tall = tall;
      }
      const a = run.joints[0]!;
      const b = run.joints[run.joints.length - 1]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const id = run.sectionIds[0];
      if (!(length > 0) || id == null) continue;
      const [ux, uy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      for (const o of run.openings) {
        if (!o.implied) continue;
        pictures.push({
          id,
          name: 'Projection screen',
          x: a[0] + ux * o.at,
          y: a[1] + uy * o.at,
          width: Math.max(120, Math.abs(ux) * o.width),
          height: Math.max(120, Math.abs(uy) * o.width),
          floorBase: floorBase.get(id) ?? 0,
          picture: { bottom: o.bottom, top: Math.min(o.top, tall - 20) },
        });
      }
    }
    return [...byOwner.values(), ...pictures];
  };

  // Crew packet and pull sheet PDF. The window draws the plan and the Front and
  // Side pictures; the main process lays out the pages and writes the PDF.
  const openCrewPacket = () => {
    if (!doc) return;
    setCrewPacketCables(patchReport?.cables.length ?? 0);
    void api.patches().then((report) => setCrewPacketCables(report?.cables.length ?? 0)).catch(() => undefined);
    setCrewPacketOpen(true);
  };

  /** What the Room App export draws from: the plan as the 3D view shows it. */
  const roomAppPlan = useMemo<RoomAppPlan | null>(
    () => (doc ? { scene: doc.scene, ceiling: roomCeilingHeight, hiddenIds: hidden3dIds, floors: multiFloor ? floorsInfo : undefined } : null),
    [doc, roomCeilingHeight, hidden3dIds, multiFloor, floorsInfo],
  );

  /** Every seat's grade, from the room the 3D view draws and by its rules. */
  const gradeSeats = useCallback(async (): Promise<PlanSeatRating[]> => {
    if (!roomAppPlan) return [];
    const [{ ratePlanSeats }, heights] = await Promise.all([import('./plan-seat-ratings.js'), api.elevationOverrides()]);
    return ratePlanSeats({ ...roomAppPlan, elevations: new Map(heights.map((row) => [row.id, row.elevation] as const)) });
  }, [roomAppPlan]);
  /** The same, counted for the plan report. */
  const seatViews = useCallback(async () => {
    const seats = await gradeSeats();
    const { countSeatViews } = await import('./seat-ratings.js');
    return countSeatViews(seats);
  }, [gradeSeats]);
  useEffect(() => {
    if (!showSightlineMarkers || planView !== 'top') {
      setSightlineMarkers(null);
      return;
    }
    let live = true;
    // Judging a full house takes a moment: once per edit, not once per step of a drag.
    const timer = window.setTimeout(() => {
      void gradeSeats().then(
        (seats) => live && setSightlineMarkers(seats.filter((seat) => !otherFloorSet.has(seat.id))),
        () => live && setSightlineMarkers(null),
      );
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [showSightlineMarkers, planView, gradeSeats, otherFloorSet]);

  /** Sends the show to the Room App; the first time, the window asks about its pixels. */
  const openInRoomApp = async () => {
    if (!roomAppPlan || openingRoomApp.current) return;
    if (roomApp.state !== 'ready') return setRoomAppOpen(true);
    openingRoomApp.current = true;
    showStatus('Opening in the Room App…', 60_000);
    try {
      const sent = await openPlanInRoomApp(roomAppPlan);
      if (!sent) setRoomAppOpen(true);
      showStatus(sent ? 'Opened in the Room App' : 'Check the pixels, then open it', 4000);
    } catch (err) {
      showStatus('', 1);
      notify((err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''));
    } finally {
      openingRoomApp.current = false;
    }
  };

  // Commands run from callbacks made before the plan last changed.
  const openInRoomAppRef = useRef(openInRoomApp);
  openInRoomAppRef.current = openInRoomApp;

  const loadPaperworkCompany = async () => {
    const value = (await api.settingsGet().catch(() => null)) as { print?: { company?: string } } | null;
    return value?.print?.company ?? '';
  };

  const saveCrewPacket = async (sections: string[], company: string) => {
    if (!doc) return;
    setCrewPacketBusy(true);
    try {
      const shown = sheetScene ?? doc.scene;
      const planSvg = sections.includes('plan')
        ? toSvg(shown, printableLayers, 'fit', planBackground, { paper: printPaper, landscape: true })
        : undefined;
      const elevations = sections.includes('elevations')
        ? await elevationPictures({
            items: elevationItemsFor(doc.scene),
            audience: audienceSide(readRoom(doc.scene)),
            room: doc.scene.roomExtent ? { ...doc.scene.roomExtent, ceiling: roomCeilingHeight } : null,
            units: unitSystem,
            inventory: (inventory?.items ?? []).map((item) => ({ name: item.name, view: item.view })),
          }).catch(() => undefined)
        : undefined;
      const reply = await api.crewPacket({
        sections,
        planSvg,
        elevations,
        company,
        drawnBy: printDrawnBy.trim() || undefined,
        revision: printRevision.trim() || undefined,
      });
      if (reply.ok) {
        setCrewPacketOpen(false);
        const skipped = reply.skipped?.length ? ` · skipped ${reply.skipped.map((s) => s.section).join(', ')}` : '';
        showStatus(`Saved ${reply.path?.split(/[\\/]/).pop() ?? 'crew packet'}${skipped}`, 5000);
      } else if (!reply.cancelled) {
        notify(reply.reason ?? 'Could not save the crew packet');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setCrewPacketBusy(false);
    }
  };

  const savePullSheetPdf = async (company?: string) => {
    if (!doc) return;
    setCrewPacketBusy(true);
    try {
      const reply = await api.pullSheetPdf(company === undefined ? undefined : { company });
      if (reply.ok) {
        setCrewPacketOpen(false);
        showStatus(`Saved ${reply.path?.split(/[\\/]/).pop() ?? 'pull sheet'} · ${reply.lines ?? 0} lines`, 5000);
      } else if (!reply.cancelled) {
        notify(reply.reason ?? 'Could not save the pull sheet');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setCrewPacketBusy(false);
    }
  };

  const openTemplates = () => {
    refreshLayoutKits();
    setTemplatesOpen(true);
  };

  const activeFloorName = floorsInfo.floors.find((f) => f.id === floorsInfo.active)?.name ?? '';
  const floorArea = useMemo(() => {
    const f = floorsInfo.floors.find((x) => x.id === floorsInfo.active);
    return multiFloor && f?.area ? { ...f.area, label: f.name } : null;
  }, [floorsInfo, multiFloor]);
  const switchFloor = useCallback(
    async (key: string | number) => {
      const reply = await api.setActiveFloor(key);
      if (!reply.ok) {
        notify(reply.reason ?? 'No such floor');
        return;
      }
      const next = await refreshFloors();
      const away = new Set(otherFloorIds(next));
      setSelectedIds((ids) => (ids.some((id) => away.has(id)) ? ids.filter((id) => !away.has(id)) : ids));
      showStatus(reply.note ?? 'Floor changed', 2000);
    },
    [notify, refreshFloors, showStatus],
  );
  const stepFloor = useCallback(
    (dir: 1 | -1) => {
      const floors = floorsInfo.floors;
      if (floors.length < 2) {
        showStatus('This plan has one floor. Add one from View → Floors.', 3000);
        return;
      }
      const at = floors.findIndex((f) => f.id === floorsInfo.active);
      const next = floors[Math.max(0, Math.min(floors.length - 1, at + dir))];
      if (next && next.id !== floorsInfo.active) void switchFloor(next.id);
    },
    [floorsInfo, showStatus, switchFloor],
  );
  const editFloor = useCallback(
    async (edit: Parameters<typeof api.editFloors>[0]) => {
      if (!doc?.editable) return;
      const reply = await api.editFloors(edit);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not change floors');
        return;
      }
      if (reply.doc) setDoc(reply.doc as Doc);
      await refreshFloors();
      if (edit.op === 'add') setFloorsOpen(true);
      showStatus(reply.note ?? 'Floors updated', 2600);
    },
    [doc?.editable, notify, refreshFloors, showStatus],
  );
  /** Removing a floor asks what happens to the things on it. */
  const removeFloor = useCallback(
    async (id: string) => {
      const floor = floorsInfo.floors.find((f) => f.id === id);
      if (!floor) return;
      const on = floorsInfo.items.filter((it) => it.floor === id && !it.link).length;
      const links = floorsInfo.items.filter((it) => it.link && (it.floor === id || it.toFloor === id)).length;
      if (on || links) {
        const rest = floorsInfo.floors.filter((f) => f.id !== id);
        const heir = rest.find((f) => f.id === 'floor-1') ?? rest[0]!;
        const n = `${on.toLocaleString()} item${on === 1 ? '' : 's'}`;
        const answer = await api.confirm({
          title: `Remove ${floor.name}?`,
          message: on ? `${floor.name} has ${n} on it.` : `Remove ${floor.name}?`,
          detail: `${on ? `Moved to ${heir.name}, they land among what is already there. ` : ''}${
            links ? 'Its stairs and elevators go too. ' : ''
          }You can undo this.`,
          confirmLabel: on ? 'Delete the items too' : 'Remove floor',
          ...(on ? { otherLabel: `Move them to ${heir.name}` } : {}),
          danger: true,
        });
        if (!answer) return;
        await editFloor({ op: 'remove', floor: id, withItems: on > 0 && answer === true });
        return;
      }
      await editFloor({ op: 'remove', floor: id });
    },
    [floorsInfo, editFloor],
  );
  const addFloorLink = useCallback(
    async (kind: 'stair' | 'elevator') => {
      if (!doc?.editable) return;
      if (floorsInfo.floors.length < 2) {
        showStatus('Add a second floor first.', 2600);
        return;
      }
      const box = doc.scene.roomExtent ?? doc.scene.extent;
      const x = box ? (box.minX + box.maxX) / 2 : 0;
      const y = box ? (box.minY + box.maxY) / 2 : 0;
      const reply = await api.addFloorLink({ kind, x, y, findRoom: true });
      applied(reply as { ok: boolean; reason?: string; doc?: Doc; created?: number[] });
      if (reply.ok) {
        await refreshFloors();
        showStatus(`${reply.note ?? 'Added'}. Drag it into place; turn it with R.`, 4200);
      }
    },
    [doc, floorsInfo.floors.length, applied, refreshFloors, showStatus],
  );
  const moveSelectionToFloor = useCallback(
    async (key: string) => {
      if (!doc?.editable || !selectedIds.length) return;
      const reply = await api.assignFloor(selectedIds, key);
      if (!reply.ok) {
        notify(reply.reason ?? 'Could not move to that floor');
        return;
      }
      if (reply.doc) setDoc(reply.doc as Doc);
      await refreshFloors();
      showStatus(reply.note ?? 'Moved', 2600);
    },
    [doc?.editable, selectedIds, notify, refreshFloors, showStatus],
  );
  const setFloorArea = useCallback(
    (id: string, fromSelection: boolean) => {
      if (!doc) return;
      if (!fromSelection) {
        void editFloor({ op: 'update', floor: id, area: null });
        return;
      }
      const ids = new Set(selectedIds);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of doc.scene.primitives) {
        if (!ids.has(p.selectId || p.nodeId)) continue;
        for (let i = 0; i + 1 < p.pts.length; i += 2) {
          minX = Math.min(minX, p.pts[i]!);
          maxX = Math.max(maxX, p.pts[i]!);
          minY = Math.min(minY, p.pts[i + 1]!);
          maxY = Math.max(maxY, p.pts[i + 1]!);
        }
      }
      if (!Number.isFinite(minX)) return;
      void editFloor({ op: 'update', floor: id, area: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } });
    },
    [doc, selectedIds, editFloor],
  );

  /** Changes the "turn while placing" angle. What is already on the plan stays as it is. */
  const turnWhilePlacing = useCallback(
    (delta: number) => {
      const next = (((placeTurnRef.current + delta) % 360) + 360) % 360;
      placeTurnRef.current = next;
      setPlaceTurn(next);
      showStatus(
        next === 0
          ? 'Placing square · R turns 15°, [ ] turn 90°'
          : `Placing turned ${next}° · R / Shift+R turn 15°, [ ] turn 90°`,
        3200,
      );
    },
    [showStatus],
  );

  /** The drawing of the item in hand, for the picture under the pointer. */
  const armedWhat = armedStamp?.what === 'gear' || armedStamp?.what === 'inventory' || armedStamp?.what === 'seating' ? armedStamp.what : null;
  const armedKey =
    armedStamp?.what === 'gear' ? armedStamp.description
    : armedStamp?.what === 'inventory' ? armedStamp.id
    : armedStamp?.what === 'seating' ? JSON.stringify(armedStamp.request)
    : null;
  const [armedParts, setArmedParts] = useState<Array<{ type: string; pts: number[]; owner?: string }> | null>(null);
  useEffect(() => {
    setArmedParts(null);
    if (!armedWhat || !armedKey) return;
    let live = true;
    void api
      .placementOutline(armedWhat, armedKey)
      .then((parts) => {
        if (live) setArmedParts(parts.length ? parts : null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [armedWhat, armedKey]);
  const stampOutline = useMemo(() => (armedParts ? { parts: armedParts, turn: placeTurn } : null), [armedParts, placeTurn]);

  const rotateEachSelection = useCallback(
    async (degrees: number) => {
      if (!selectedIds.length) return;
      const reply = (await api.batch('rotate-each', selectedIds, degrees, 0, { withChairs: true })) as {
        ok: boolean;
        reason?: string;
        doc?: Doc;
      };
      applied(reply);
      if (reply.ok) {
        showStatus(
          `Rotated ${selectedIds.length.toLocaleString()} piece${selectedIds.length === 1 ? '' : 's'} in place by ${degrees}°`,
          2800,
        );
      }
    },
    [selectedIds, applied, showStatus],
  );

  const orientSelection = useCallback(
    async (degrees: number) => {
      if (!selectedIds.length) return;
      const reply = (await api.batch('orient', selectedIds, degrees, 0, { withChairs: true })) as {
        ok: boolean;
        reason?: string;
        doc?: Doc;
      };
      applied(reply);
      if (reply.ok) {
        showStatus(
          `Set facing of ${selectedIds.length.toLocaleString()} piece${selectedIds.length === 1 ? '' : 's'} to ${degrees}°`,
          2800,
        );
      }
    },
    [selectedIds, applied, showStatus],
  );

  const rotateByDraft = useCallback(
    (raw?: number) => {
      const degrees = Number(raw ?? rotationDraft);
      if (!Number.isFinite(degrees) || Math.abs(degrees) > 3600) {
        notify('Enter a rotation between −3600° and 3600°.');
        return;
      }
      if (degrees === 0) return;
      void rotateSelection(degrees);
    },
    [rotationDraft, rotateSelection, notify],
  );

  const rotateEachByDraft = useCallback(
    (raw?: number) => {
      const degrees = Number(raw ?? facingDraft);
      if (!Number.isFinite(degrees) || Math.abs(degrees) > 3600) {
        notify('Enter a rotation between −3600° and 3600°.');
        return;
      }
      if (degrees === 0) return;
      void rotateEachSelection(degrees);
    },
    [facingDraft, rotateEachSelection, notify],
  );

  const flipSelection = useCallback(
    async (axis: 'horizontal' | 'vertical', each = false) => {
      if (!selectedIds.length) return;
      applied(
        (await api.batch(axis === 'horizontal' ? 'flip-horizontal' : 'flip-vertical', selectedIds, 0, 0, { withChairs: true, each })) as {
          ok: boolean;
          reason?: string;
          doc?: Doc;
        },
      );
    },
    [selectedIds, applied],
  );

  /** Reopens Build a stage with the plan's saved stage build. */
  const editLedWall = () => {
    if (!selection?.ledWall) return;
    setLedRebuild({ ...selection.ledWall, nodeId: selection.nodeId });
    setBuildLedWallOpen(true);
  };

  const editStage = useCallback(async () => {
    if (!doc) return;
    const model = await api.planModel();
    const build = model?.stage?.build ?? null;
    if (!build) {
      notify('No saved stage build to edit — use Build stage');
      return;
    }
    const pieces = model?.stage?.nodeIds ?? [];
    const picked = selectedIds.filter((id) =>
      doc.scene.primitives.some((p) => (p.selectId || p.nodeId) === id && /^(?:tiered\s+)?stage\s+\d|^stairs · /i.test(p.owner || '')),
    );
    if (picked.length && !picked.some((id) => pieces.includes(id))) {
      notify('Only the stage built last can be edited. Delete this one and use Build stage to change it.');
      return;
    }
    // Rebuild in place. The builder takes the stage's centre line and its
    // FRONT edge (decks run from y to y + depth), so hand it those — the
    // average of one outline's points put the front edge at the old centre
    // and the stage jumped half its depth.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    for (const prim of doc.scene.primitives) {
      if ((prim.selectId || prim.nodeId) !== pieces[0] || prim.type === 'text') continue;
      for (let i = 0; i + 1 < prim.pts.length; i += 2) {
        minX = Math.min(minX, prim.pts[i]!);
        maxX = Math.max(maxX, prim.pts[i]!);
        minY = Math.min(minY, prim.pts[i + 1]!);
      }
    }
    if (Number.isFinite(minX)) setStageRebuildOrigin({ x: (minX + maxX) / 2, y: minY });
    setStageRebuild(build);
    setBuildStageOpen(true);
  }, [doc, notify, selectedIds]);

  const arrangeSelection = useCallback(
    async (mode: ArrangeMode) => {
      if (selectedIds.length < 2) return;
      applied((await api.arrange(mode, selectedIds)) as { ok: boolean; reason?: string; doc?: Doc });
    },
    [selectedIds, applied],
  );

  const applyColor = useCallback(
    async (hex = colorDraft) => {
      if (!selectedIds.length) return;
      const color = hexToColorRef(hex);
      if (color == null) {
        notify('Choose a valid six-digit color.');
        return;
      }
      setColorDraft(hex);
      applied(
        (await api.batch('recolor', selectedIds, color, 0, { joinSteps: true })) as {
          ok: boolean;
          reason?: string;
          doc?: Doc;
        },
      );
    },
    [selectedIds, colorDraft, applied, notify],
  );

  const undo = useCallback(async () => {
    const next = (await api.undo()) as Doc | null;
    if (next) {
      // Keep the selection: ids survive undo and redo, so the thing just moved
      // stays selected (as in Figma or Vectorworks) and can be nudged again.
      // Ids the plan no longer has are dropped by the effect below, and the
      // panel stays up while its details reload, so nothing jumps.
      setDoc(next);
      clearMessage();
    }
  }, [clearMessage]);

  /**
   * Reload gear and shapes. Room Viewer plans name most tables, chairs and a
   * lot of gear without drawing them; the outline comes from the shape
   * libraries. This reads those again and redraws, then says what is still
   * missing, so a plan with blank spots can be fixed without reopening it.
   */
  const reloadGear = useCallback(
    async (redrawOnly = false) => {
      const result = await api.reloadShapes({ redrawOnly });
      if (result.doc) setDoc(result.doc as Doc);
      if (redrawOnly || !result.doc) {
        if (!redrawOnly) showStatus(`Reloaded ${result.shapes.toLocaleString()} library shapes.`, 4000);
        return;
      }
      const missing = result.unresolved;
      if (!missing.length) {
        showStatus(`Reloaded ${result.shapes.toLocaleString()} library shapes. Every item on the plan is drawn.`, 4000);
        return;
      }
      const total = missing.reduce((n, item) => n + item.count, 0);
      const names = missing
        .slice(0, 4)
        .map((item) => (item.count > 1 ? `${item.name} ×${item.count}` : item.name))
        .join(', ');
      const more = missing.length > 4 ? ` and ${missing.length - 4} more` : '';
      notify(
        `${total} ${total === 1 ? 'item is' : 'items are'} still not in any shape library: ${names}${more}. ` +
          (total === 1
            ? 'It shows as a dashed box. Add the Room Viewer library that has it (Inventory → Add gear), then reload.'
            : 'They show as dashed boxes. Add the Room Viewer library that has them (Inventory → Add gear), then reload.'),
      );
    },
    [notify, showStatus],
  );

  useEffect(() => api.onShapesReloaded(() => void reloadGear(true)), [reloadGear]);

  const redo = useCallback(async () => {
    const next = (await api.redo()) as Doc | null;
    if (next) {
      // Keep the selection: ids survive undo and redo, so the thing just moved
      // stays selected (as in Figma or Vectorworks) and can be nudged again.
      // Ids the plan no longer has are dropped by the effect below, and the
      // panel stays up while its details reload, so nothing jumps.
      setDoc(next);
      clearMessage();
    }
  }, [clearMessage]);

  /** How many rows the Check list has for this drawing. */
  const checkRowsLeft = useRef<(scene: Doc['scene']) => Promise<number>>(async () => 0);
  const fixShow = useCallback(async (ids?: number[]) => {
    if (!doc?.editable) {
      notify('This file is open read-only, so it cannot be fixed.');
      return;
    }
    if (!(await commitTextEditing(false))) return;
    const reply = await api.fixShow(ids);
    if (!reply.ok) {
      notify(reply.reason ?? 'That could not be fixed.');
      return;
    }
    const changes = reply.changes ?? [];
    if (changes.length && reply.doc) setDoc(reply.doc as Doc);
    // Counted as the Check list counts, clashes and seats too, so the two never differ.
    const left = await checkRowsLeft.current((reply.doc as Doc | undefined)?.scene ?? doc.scene);
    const leftText = left ? ` ${left} ${left === 1 ? 'thing needs' : 'things need'} a look: see the Check list.` : '';
    if (!changes.length) {
      notify(left ? `Nothing here can be fixed for you.${leftText}` : 'Nothing needs fixing in this plan.');
      return;
    }
    const kinds = [...new Set(changes)];
    showStatus(
      `${changes.length === 1 ? '' : `${changes.length} fixes. `}${kinds.slice(0, 3).join('. ')}${kinds.length > 3 ? '…' : '.'}${leftText} Undo puts it back.`,
      8000,
    );
  }, [commitTextEditing, doc, notify, showStatus]);

  const savedPaths = useRef(new Set<string>());
  const save = useCallback(
    async (saveAs: boolean) => {
      if (!doc || !openDoc?.editable) {
        setError('This file is open read-only, so it cannot be saved.');
        window.setTimeout(() => setError(null), 4200);
        return;
      }
      if (!(await commitTextEditing(false))) return;
      const reply = await api.save(saveAs);
      if (reply.cancelled) return;
      if (reply.ok && reply.doc) {
        const nextDoc = reply.doc as Doc;
        if (saveAs && nextDoc.path !== doc.path) {
          setPlanTabs((current) => current.filter((tab) => tab.path !== doc.path));
        }
        setDoc(nextDoc);
        setSaveConflict(null);
        const parts = reply.path?.split(/[\\/]/) ?? [];
        // The first time, say where it went: Save does not ask on a new plan.
        const where = savedPaths.current.has(nextDoc.path) ? '' : parts.at(-2);
        savedPaths.current.add(nextDoc.path);
        showStatus(`Saved ${parts.at(-1)}${where ? ` in the ${where} folder` : ''}`, where ? 5000 : undefined);
        if (reply.warning) notify(reply.warning);
      } else if (reply.conflict) {
        setError(null);
        setSaveConflict(
          reply.reason ?? 'The plan changed outside VenueDraft. Your version was not overwritten.',
        );
      } else if (reply.reason) {
        notify(reply.reason);
      }
    },
    [commitTextEditing, doc, openDoc?.editable, notify, showStatus],
  );

  useEffect(() => {
    if (!doc || !selectedIds.length) {
      setStackSet(null);
      return;
    }
    // Huge multi-selects are almost never a digital stack — skip the IPC.
    if (selectedIds.length > 24) {
      setStackSet(null);
      return;
    }
    let live = true;
    void api.linkedSet(selectedIds).then((rows) => {
      if (!live) return;
      setStackSet(rows.length >= 2 ? standingRef.current(rows) : null);
    });
    return () => {
      live = false;
    };
  }, [doc, doc?.revision, selectedIds]);

  // Several selected: the swatch shows the color they are, not the last one that was picked alone.
  useEffect(() => {
    if (!doc || selectedIds.length < 2) return;
    const wanted = new Set(selectedIds);
    const first = doc.scene.primitives.find((p) => wanted.has(p.selectId));
    if (first) setColorDraft(colorRefToHex(first.color));
  }, [doc, selectedIds]);

  /** True while Transform scrub labels are dragging — don't clobber drafts from selectionInfo. */
  const transformScrubbingRef = useRef(false);
  /** The item the Properties fields hold right now, and the units they are written in. */
  const draftsForRef = useRef<{ id: number | null; units: string }>({ id: null, units: '' });

  useEffect(() => {
    if (selectedId == null) {
      setSelection(null);
      return;
    }
    let live = true;
    const wanted = selectedId;
    api
      .selectionInfo(selectedId)
      .then((info) => {
        if (!live || wanted !== selectedId) return;
        setSelection(info as Selection | null);
        // The fields always follow the selected item. The two exceptions are a
        // label being dragged, and the one field someone is part way through
        // typing in for this same item. Holding every field back whenever
        // anything in the panel had focus left them showing an earlier item for
        // good: a focused button that goes away never reports losing focus.
        if (transformScrubbingRef.current) return;
        const same = draftsForRef.current.id === wanted && draftsForRef.current.units === unitSystem;
        const field = document.activeElement as HTMLElement | null;
        const typingIn = same && fieldHasUncommittedTyping(field) ? (field?.dataset.draft ?? null) : null;
        draftsForRef.current = { id: wanted, units: unitSystem };
        const keep = <T,>(name: string, next: T) => (current: T): T => (typingIn === name ? current : next);
        // Typography changes refresh the document while the inline editor may
        // still hold uncommitted wording. Never replace that live draft with
        // the last saved text just because Bold/Size/Color was clicked.
        if (textEditingId !== wanted) setLabelDraft(keep('label', info?.text ?? info?.name ?? ''));
        setSizeDraft((current) => ({
          width: typingIn === 'width' ? current.width : info ? formatLength(info.widthUnits, unitSystem) : '',
          height: typingIn === 'height' ? current.height : info ? formatLength(info.heightUnits, unitSystem) : '',
        }));
        setPositionDraft((current) => ({
          x: typingIn === 'x' ? current.x : info ? formatLength(info.x, unitSystem) : '',
          y: typingIn === 'y' ? current.y : info ? formatLength(info.y, unitSystem) : '',
        }));
        setAngleAbsoluteDraft(
          keep(
            'angle',
            info?.angleDegrees != null && Number.isFinite(info.angleDegrees) ? String(info.angleDegrees) : '',
          ),
        );
        if (info && /shape/i.test(info.cls) && info.name) {
          void api.selectionElevation(info.nodeId).then((elev) => {
            if (!live || wanted !== selectedId || transformScrubbingRef.current) return;
            if (!elev) {
              setElevationKey(null);
              setElevationDraft('');
              return;
            }
            setElevationKey(elev.key);
            const shown =
              elev.elevation != null && Number.isFinite(elev.elevation) && elev.elevation > 0
                ? formatLength(elev.elevation, unitSystem)
                : '';
            elevationShownRef.current = shown;
            setElevationDraft(keep('elevation', shown));
          });
        } else {
          setElevationKey(null);
          setElevationDraft('');
        }
        if (info?.color != null) setColorDraft(colorRefToHex(info.color));
        if (info?.textStyle) {
          setTextStyleDraft(info.textStyle);
          setTextSizeDraft(String(Math.round(info.textStyle.size * 10) / 10));
          setTextRotationDraft(String(Math.round(info.textStyle.angleDegrees * 10) / 10));
        }
        const dim = (info as Selection | null)?.dimension;
        if (dim) {
          setDimLengthDraft(keep('dim-length', formatLength(dim.length, unitSystem)));
          setDimAngleDraft(keep('dim-angle', String(Math.round(dim.angleDegrees * 10) / 10)));
          setDimScaleDraft('');
        } else {
          setDimLengthDraft('');
          setDimAngleDraft('');
          setDimScaleDraft('');
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [selectedId, doc, unitSystem, textEditingId, draftsAsked]);

  // Banquet stamps deliberately select the linked table-and-chairs set. That
  // is a multi-selection, so `selectedId` is null even though there is exactly
  // one actionable table. Read that table directly instead of falling back to
  // the global chair default shown by the old Properties workflow.
  //
  // Several tables (a stamped bank) read the same way: the count most of them
  // carry. Leaving the global default there showed "Chairs per table 10" over
  // a row of six-tops, one Redistribute away from re-seating all of them.
  useEffect(() => {
    if (!selectedTableIds.length) return;
    const tableIds = selectedTableIds.slice(0, 60);
    let live = true;
    void Promise.all(tableIds.map((id) => api.selectionInfo(id).catch(() => null)))
      .then((infos) => {
        if (!live) return;
        const tally = new Map<number, number>();
        for (const info of infos) {
          const n = (info as { chairsAround?: unknown } | null)?.chairsAround;
          if (typeof n === 'number') tally.set(n, (tally.get(n) ?? 0) + 1);
        }
        let best: number | undefined;
        for (const [n, hits] of tally) if (best == null || hits > tally.get(best)!) best = n;
        const typingSeats = fieldHasUncommittedTyping(document.activeElement) &&
          (document.activeElement as HTMLElement | null)?.dataset.draft === 'table-seats';
        if (best != null && !typingSeats) setTableSeatsDraft(String(best));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [doc?.revision, selectedTableIds]);

  /** Set by a Layers list click: keep that list in front so the next row is one click away. */
  const keepPaneOnSelectRef = useRef(false);
  useEffect(() => {
    // Clicking an object asks to see its properties. A placement selecting
    // what it just created does not: the panel being placed from is the one
    // in use, and pulling it away mid-run took the label field out from under
    // whatever was being typed into it. Nor does a row in the Layers list.
    if (keepPaneOnSelectRef.current) {
      keepPaneOnSelectRef.current = false;
      return;
    }
    // Nor does the step's own list (Show on a check, a cable row); its effect
    // below clears the mark.
    if (keepStep.current) return;
    if (openPropertiesOnSelect && opensProperties(selectedIds.length, tool)) {
      setInspectorTab('properties');
    }
  }, [openPropertiesOnSelect, selectedIds, tool]);

  useEffect(() => {
    if (
      textEditingId != null &&
      (selectedIds.length !== 1 || selectedIds[0] !== textEditingId)
    ) {
      setTextEditingId(null);
      setTextEditingOriginal(null);
    }
  }, [selectedIds, textEditingId]);

  /** Keep draft refs current so scrub commits see the latest typed/scrubbed values. */
  const positionDraftRef = useRef(positionDraft);
  positionDraftRef.current = positionDraft;
  const sizeDraftRef = useRef(sizeDraft);
  sizeDraftRef.current = sizeDraft;
  /** The size field typed in last. With W and D locked it decides the other one. */
  const sizeEditedRef = useRef<'width' | 'height' | null>(null);
  const angleAbsoluteDraftRef = useRef(angleAbsoluteDraft);
  angleAbsoluteDraftRef.current = angleAbsoluteDraft;
  const elevationDraftRef = useRef(elevationDraft);
  /** The height the plan has, as the field first showed it. */
  const elevationShownRef = useRef('');
  elevationDraftRef.current = elevationDraft;

  const scrubCommitRaf = useRef(0);
  const scrubMovePending = useRef({ dx: 0, dy: 0 });
  const scrubRotatePending = useRef(0);
  const queueScrubCommit = useCallback((commit: () => void) => {
    if (scrubCommitRaf.current) cancelAnimationFrame(scrubCommitRaf.current);
    scrubCommitRaf.current = requestAnimationFrame(() => {
      scrubCommitRaf.current = 0;
      commit();
    });
  }, []);

  const beginTransformScrub = useCallback(() => {
    transformScrubbingRef.current = true;
  }, []);

  const endTransformScrub = useCallback((commit?: () => void) => {
    transformScrubbingRef.current = false;
    commit?.();
  }, []);

  const flushScrubMove = useCallback(() => {
    const { dx, dy } = scrubMovePending.current;
    if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return;
    scrubMovePending.current = { dx: 0, dy: 0 };
    void moveSelection(dx, dy);
  }, [moveSelection]);

  const flushScrubRotate = useCallback(() => {
    const degrees = scrubRotatePending.current;
    if (Math.abs(degrees) < 0.05) return;
    scrubRotatePending.current = 0;
    void rotateSelection(degrees);
  }, [rotateSelection]);

  const commitElevation = useCallback(async () => {
    if (!elevationKey || !doc?.editable) return;
    const draft = elevationDraftRef.current;
    // Enter sets the height and leaving the field comes after it; only a new
    // height is a change to undo.
    if (draft.trim() === elevationShownRef.current.trim()) return;
    const parsed = draft.trim() ? parseLength(draft, unitSystem) : null;
    if (draft.trim() && !(parsed != null && parsed >= 0)) {
      notify('Enter a valid height');
      refreshDrafts();
      return;
    }
    const before = elevationShownRef.current;
    elevationShownRef.current = draft;
    const reply = await api.setElevation(elevationKey, parsed);
    if (!reply.ok) {
      elevationShownRef.current = before;
      notify(reply.reason ?? 'Could not set height');
      refreshDrafts();
    } else {
      if (reply.doc) setDoc(reply.doc as Doc);
      showStatus(reply.note ?? 'Height set', 3000);
    }
  }, [elevationKey, doc?.editable, unitSystem, notify, refreshDrafts, showStatus]);

  /**
   * Commit a size from a drag on the canvas transform handles.
   *
   * Same IPC as the Properties width/height fields, so a handle drag and a typed
   * value are one operation with one undo step. The aspect lock is deliberately
   * NOT applied here — on the canvas, Shift is the lock, and re-applying the
   * panel's toggle would silently override what the drag asked for.
   */
  const resizeSelectionTo = useCallback(
    async (nodeId: number, width: number, height: number, hold?: { x: number; y: number }, angle?: number, pin?: { x: number; y: number }) => {
      if (!doc?.editable || !(width > 0) || !(height > 0)) return;
      applied((await api.resize(nodeId, width, height, { hold, angle, pin })) as { ok: boolean; reason?: string; doc?: Doc });
    },
    [doc?.editable, applied],
  );

  /** Commit a rotation from the canvas rotate grip. */
  const rotateSelectionBy = useCallback(
    async (nodeId: number, degrees: number, pivot?: { x: number; y: number }) => {
      if (!doc?.editable || !Number.isFinite(degrees)) return;
      applied(
        (await api.batch('rotate', [nodeId], degrees, 0, { ...(pivot ? { pivot } : { withChairs: true }), shownBack: planView === '3d' ? shownBackRef.current : [] })) as {
          ok: boolean;
          reason?: string;
          doc?: Doc;
        },
      );
    },
    [doc?.editable, applied, planView],
  );

  const commitSelectionSize = useCallback(async () => {
    if (!selection || selectedId == null || selection.nodeId !== selectedId || !doc?.editable) return;
    // Leaving a field that was not changed is not an edit. Its partner may
    // still show the size from before the last one, which put the item back,
    // so only the field that was typed in is read.
    const edited = sizeEditedRef.current;
    sizeEditedRef.current = null;
    if (!edited) return;
    const typed = parseLength(sizeDraftRef.current[edited], unitSystem);
    if (typed == null || typed <= 0) {
      notify(unitSystem === 'metric' ? 'Enter a positive width and height (for example 1.2m).' : 'Enter a positive width and height (for example 4\' or 4\' 6").');
      refreshDrafts();
      return;
    }
    let width = selection.widthUnits;
    let height = selection.heightUnits;
    const ratio = sizeAspectLocked && width > 0 && height > 0 ? width / height : null;
    if (edited === 'width') {
      width = typed;
      if (ratio) height = typed / ratio;
    } else {
      height = typed;
      if (ratio) width = typed * ratio;
    }
    if (Math.abs(width - selection.widthUnits) < 1 && Math.abs(height - selection.heightUnits) < 1) {
      refreshDrafts();
      return;
    }
    applied((await api.resize(selection.nodeId, width, height)) as { ok: boolean; reason?: string; doc?: Doc });
  }, [selection, selectedId, doc?.editable, sizeAspectLocked, unitSystem, notify, applied, refreshDrafts]);

  const commitSelectionPosition = useCallback(async () => {
    if (!selection || selectedId == null || selection.nodeId !== selectedId || !doc?.editable) return;
    const draft = positionDraftRef.current;
    const x = parseLength(draft.x, unitSystem);
    const y = parseLength(draft.y, unitSystem);
    if (x == null || y == null) {
      notify(unitSystem === 'metric' ? 'Enter X and Y as lengths (for example 3.6m).' : 'Enter X and Y as lengths (for example 12\' 6").');
      refreshDrafts();
      return;
    }
    if (Math.abs(x - selection.x) < 0.5 && Math.abs(y - selection.y) < 0.5) {
      refreshDrafts();
      return;
    }
    // Absolute placement rather than a delta computed here. `selection` is a
    // cached snapshot, so subtracting from it puts the object in the wrong
    // place whenever it moved between the read and the commit — a scrub, a
    // nudge, or a partner in a linked stack. The main process owns the live
    // bounds and does the arithmetic there, in one undoable step.
    applied((await api.moveTo(selection.nodeId, x, y, { withChairs: true, allowOverlap: true })) as { ok: boolean; reason?: string; doc?: Doc });
  }, [selection, selectedId, doc?.editable, unitSystem, notify, applied, refreshDrafts]);

  const commitSelectionAngle = useCallback(async () => {
    if (!selection || selectedId == null || selection.nodeId !== selectedId || !doc?.editable) return;
    if (selection.angleDegrees == null) {
      notify('This item only supports rotate-by. Use the angle slider below');
      return;
    }
    const target = Number(angleAbsoluteDraftRef.current);
    if (!Number.isFinite(target) || Math.abs(target) > 3600) {
      notify('Enter a rotation between −3600° and 3600°');
      refreshDrafts();
      return;
    }
    let delta = target - selection.angleDegrees;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    if (Math.abs(delta) < 0.05) {
      refreshDrafts();
      return;
    }
    applied((await api.batch('rotate', [selection.nodeId], delta, 0, { withChairs: true })) as { ok: boolean; reason?: string; doc?: Doc });
  }, [selection, selectedId, doc?.editable, notify, applied, refreshDrafts]);

  const moveSelectionPoint = useCallback(
    async (pathNodeId: number, pointIndex: number, x: number, y: number): Promise<boolean> => {
      if (!doc?.editable || selectedId == null) return false;
      const reply = (await api.movePoint(selectedId, pathNodeId, pointIndex, x, y)) as {
        ok: boolean;
        reason?: string;
        doc?: Doc;
      };
      if (!reply.ok) {
        if (reply.reason) notify(reply.reason);
        return false;
      }
      applied(reply);
      showStatus(`Moved point ${pointIndex + 1}`);
      return true;
    },
    [doc?.editable, selectedId, applied, notify, showStatus],
  );

  const setSelectionPathKind = useCallback(
    async (pathNodeId: number, kind: 'line' | 'curve'): Promise<boolean> => {
      if (!doc?.editable || selectedId == null) return false;
      const reply = (await api.setPointPathKind(selectedId, pathNodeId, kind)) as {
        ok: boolean;
        reason?: string;
        doc?: Doc;
      };
      if (!reply.ok) {
        if (reply.reason) notify(reply.reason);
        return false;
      }
      applied(reply);
      showStatus(kind === 'curve' ? 'Converted segment to a curve. Drag either round handle' : 'Straightened segment');
      return true;
    },
    [doc?.editable, selectedId, applied, notify, showStatus],
  );

  /** Routes a path to the plan reader or the gear importer by extension. */
  const openAnyPath = useCallback(
    async (path: string) => {
      const lower = path.toLowerCase();
      try {
        if (lower.endsWith('.pdf')) {
          const state = await api.gearImportPath(path);
          if (state && Array.isArray(state.lists)) {
            setGear(state);
            setGearIndex(0);
            showWorkspace('gear');
          }
          return;
        }
        if (lower.endsWith('.json')) {
          const state = await api.gearOpenPath(path);
          if (state && Array.isArray(state.lists)) {
            setGear(state);
            setGearIndex(0);
            showWorkspace('gear');
          }
          return;
        }
        await load(path);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      }
    },
    [load, notify, showWorkspace],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A list, menu or panel that used this key keeps it.
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (printOpen) {
          e.preventDefault();
          setPrintOpen(false);
          return;
        }
        if (crewPacketOpen) {
          e.preventDefault();
          if (!crewPacketBusy) setCrewPacketOpen(false);
          return;
        }
        if (roomAppOpen) {
          e.preventDefault();
          if (!roomAppBusy) setRoomAppOpen(false);
          return;
        }
        if (templatesOpen) {
          e.preventDefault();
          if (!kitsBusy) setTemplatesOpen(false);
          return;
        }
        if (newPlanOpen) {
          e.preventDefault();
          setNewPlanOpen(false);
          return;
        }
        if (newItemEditor) {
          e.preventDefault();
          void closeNewItemEditor(false);
          return;
        }
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
        if (shapeWizardOpen) {
          e.preventDefault();
          setShapeWizardOpen(false);
          return;
        }
        if (buildStageOpen) {
          e.preventDefault();
          setBuildStageOpen(false);
          return;
        }
        if (buildLedWallOpen) {
          e.preventDefault();
          setBuildLedWallOpen(false);
          return;
        }
        // Modals handled above. Tool / gesture / workspace / selection unwind
        // continues below after the INPUT check — one layer per press.
      }
      const target = e.target as HTMLElement | null;
      const undoKey = (e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key);
      const wantsRedo = e.shiftKey || e.key.toLowerCase() === 'y';
      const modal = openModal();
      if (target && isTypingTarget(target)) {
        // A dropdown has no words of its own to select, so the browser would take the whole window.
        if (target.tagName === 'SELECT' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') e.preventDefault();
        // Cmd+Z in a field whose value is already committed undoes the plan
        // (see field-undo.ts). Mid-typing, the field keeps its own text undo.
        if (
          undoKey &&
          (view === 'plan' || view === 'gear') &&
          textEditingId == null &&
          !fieldHasUncommittedTyping(target) &&
          !modal
        ) {
          e.preventDefault();
          target.blur();
          runCommandRef.current(wantsRedo ? 'edit.redo' : 'edit.undo');
        }
        // Escape leaves a search, or a field that only holds what a button
        // beside it will use. A field that writes to the plan has its own.
        if (e.key === 'Escape' && !e.defaultPrevented && target.closest('.search, [data-escape-leaves]')) {
          e.preventDefault();
          target.blur();
        }
        // The keys that open search, Ask and the side panels mean nothing to a
        // field, so they work from one too: Add gear opens with its search in hand.
        const opensPanel = (e.metaKey || e.ctrlKey) && !e.altKey && /^[kjb]$/i.test(e.key);
        if (!opensPanel || textEditingId != null) return;
      }
      if (controlUsesKey(target, e.key)) return;
      if (modal) {
        // An open dialog has the keyboard: nothing here may reach the plan
        // behind it. Select all would also paint the whole window blue.
        if ((e.metaKey || e.ctrlKey) && /^[agdxyz]$/i.test(e.key)) e.preventDefault();
        return;
      }
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAskOpen(false);
        setCommandPaletteOpen((open) => !open);
        return;
      }

      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        runCommandRef.current('ai.ask');
        return;
      }

      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (e.shiftKey) setShellMode(shellMode === 'inspect' ? 'none' : 'inspect');
        else setShellMode(shellMode === 'browse' || shellMode === 'place' ? 'none' : 'browse');
        return;
      }
      // Editing shortcuts apply only to the visible Plan workspace. This avoids
      // changing a document hidden behind Gear or Inventory. A gear list has
      // its own undo.
      if (undoKey && view === 'gear') {
        e.preventDefault();
        runCommandRef.current(wantsRedo ? 'edit.redo' : 'edit.undo');
        return;
      }
      if (view !== 'plan') return;
      // Ask AI open beside the plan: what is typed there is meant for it, even
      // before an AI app is connected and there is a box to type in.
      if (target?.closest('.ask-ai') && !mod) return;
      // Presenting shows the plan to someone: no key may change it.
      if (chrome === 'present' && changesPlan(e)) {
        e.preventDefault();
        if (e.key === 'Delete' || e.key === 'Backspace') showStatus(PRESENTING, 2500);
        return;
      }
      if (undoKey) {
        e.preventDefault();
        void (wantsRedo ? redo() : undo());
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'x' && doc?.editable && selectedIds.length) {
        e.preventDefault();
        void cutPlanSelection();
        return;
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'd' && doc?.editable && selectedIds.length) {
        e.preventDefault();
        void duplicateSelection();
        return;
      }
      if (mod && e.key.toLowerCase() === 'g' && doc?.editable) {
        e.preventDefault();
        void (e.shiftKey ? ungroupPlanSelection() : groupPlanSelection());
        return;
      }
      if (e.key === 'Enter' && toolRef.current.tool.kind === 'path') {
        e.preventDefault();
        finishRoomOutline();
        return;
      }
      if (
        e.key === 'Enter' &&
        toolRef.current.tool.kind === 'span' &&
        toolRef.current.tool.span.what === 'measure' &&
        toolRef.current.tool.from
      ) {
        e.preventDefault();
        dispatchTool({ type: 'finish' });
        return;
      }
      if (e.key === 'Enter' && hasMeasurement(toolRef.current.readout)) {
        e.preventDefault();
        void keepMeasurement();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const held = toolRef.current.tool;
        if (
          (held.kind === 'path' && held.points.length) ||
          (held.kind === 'span' && held.span.what === 'measure' && held.from)
        ) {
          e.preventDefault();
          dispatchTool({ type: 'undo-point' });
          return;
        }
        // A cable row picked in the patch list is what Delete takes, not the gear at its ends.
        if (doc?.editable && pickedCable) {
          e.preventDefault();
          void deletePatchCable(pickedCable);
          return;
        }
        if (doc?.editable && selectedIds.length) {
          e.preventDefault();
          void deleteSelection();
        }
        return;
      }
      if (e.key.toLowerCase() === 's' && !mod && doc) {
        e.preventDefault();
        toggleSnap();
        return;
      }
      if (e.key.toLowerCase() === 'g' && !mod && doc) {
        e.preventDefault();
        if (selectedIds.length >= 2 && doc.editable) {
          const groupChord = api.platform === 'darwin' ? '⌘G' : 'Ctrl+G';
          showStatus(`${groupChord} groups · G toggles the grid`, 3500);
        }
        void toggleGrid();
        return;
      }
      if (e.key.toLowerCase() === 'a' && !mod && doc) {
        e.preventDefault();
        dispatchTool({ type: 'pick', choice: DIRECT_SELECT });
        enterMode('inspect');
        setInspectorTab('properties');
        return;
      }
      if (e.key.toLowerCase() === 'm' && !mod && doc) {
        e.preventDefault();
        toggleMeasure();
        return;
      }
      if (e.key.toLowerCase() === 'd' && !mod && doc?.editable) {
        e.preventDefault();
        toggleDimension();
        return;
      }
      if (e.key.toLowerCase() === 't' && !mod && doc?.editable) {
        e.preventDefault();
        activateTextTool();
        return;
      }
      // V is the Select shortcut the cheat sheet has always listed; it was
      // never wired. L / R / E give the three draw tools the single-key access
      // every other canvas tool already had.
      if (e.key.toLowerCase() === 'v' && !mod && !e.altKey && doc) {
        e.preventDefault();
        enterMode('canvas');
        dispatchTool({ type: 'pick', choice: SELECT });
        return;
      }
      // Turn while placing. With a stamp armed, R turns the next copy 15°
      // (Shift+R back 15°) and also turns the piece just put down, so what you
      // see is what the next click drops. Outside placing, R stays Rectangle.
      if (
        !mod &&
        !e.altKey &&
        doc?.editable &&
        e.key.toLowerCase() === 'r' &&
        toolRef.current.tool.kind === 'stamp'
      ) {
        e.preventDefault();
        turnWhilePlacing(e.shiftKey ? -15 : 15);
        return;
      }
      if (!mod && !e.altKey && doc?.editable && /^[lre]$/i.test(e.key)) {
        e.preventDefault();
        const shape = ({ l: 'line', r: 'rect', e: 'ellipse' } as const)[e.key.toLowerCase() as 'l' | 'r' | 'e'];
        enterMode('canvas');
        const { refusal } = dispatchTool({ type: 'toggle', choice: drawChoice(shape) });
        if (refusal) notify(refusal);
        return;
      }
      if (e.key.toLowerCase() === 'w' && !mod && doc) {
        e.preventDefault();
        toggleEditWalls();
        return;
      }
      if (e.key === 'Escape') {
        if (aimPick) {
          e.preventDefault();
          setAimPick(null);
          return;
        }
        if (bgCalibratePoints) {
          e.preventDefault();
          endBackgroundCalibrateRef.current(null);
          return;
        }
        if (placeOnParentId != null && toolRef.current.tool.kind !== 'stamp') {
          e.preventDefault();
          setPlaceOnParentId(null);
          setPlaceOnParentName(null);
          showStatus('Place on cleared', 2000);
          return;
        }
        if (toolRef.current.tool.kind === 'stamp') {
          e.preventDefault();
          cancelPlacement();
          return;
        }
        if (textEditingId != null) {
          e.preventDefault();
          void commitTextEditingRef.current(true);
          return;
        }
        // (1) Cancel in-progress gesture or put the tool down to Select.
        const currentTool = toolRef.current.tool;
        const partialGesture =
          (currentTool.kind === 'span' && currentTool.from != null) ||
          (currentTool.kind === 'path' && currentTool.points.length > 0 && !currentTool.closing);
        if (currentTool.kind !== 'select' || partialGesture) {
          e.preventDefault();
          dispatchTool({ type: 'escape' });
          setArmedInventoryId(null);
          setStatus((shown) => (shown?.endsWith('or click to place another') ? null : shown));
          return;
        }
        // "Showing only this section" was asked for from the seating panel, and
        // says Esc shows everything: that comes before closing the panel.
        if (isolationFocusIds != null && workspace.overlays[workspace.overlays.length - 1] === 'seating') {
          e.preventDefault();
          setIsolationFocusIds(null);
          showStatus('Showing everything');
          return;
        }
        // (2) Workspace escape: overlay → leave room → leave mode.
        if (escapeConsumed(workspace)) {
          e.preventDefault();
          if (workspace.overlays.includes('wall-edit') && workspace.overlays.length === 1) {
            setWallPickIndex(null);
            showStatus('Wall edit off', 1500);
          }
          if (workspace.mode === 'room-layout') setWallPickIndex(null);
          dispatchWorkspace({ type: 'escape' });
          return;
        }
        if (isolationFocusIds != null) {
          e.preventDefault();
          setIsolationFocusIds(null);
          showStatus('Showing everything');
          return;
        }
        // (3) Clear selection — only when already on Select with nothing else open.
        if (selectedIds.length) {
          e.preventDefault();
          setSelectedIds([]);
          return;
        }
        return;
      }

      if (e.key.toLowerCase() === 'v' && !mod && doc) {
        e.preventDefault();
        setLastCommandId('tool.select');
        dispatchTool({ type: 'pick', choice: SELECT });
        if (workspace.mode === 'draw') enterMode('canvas');
        return;
      }

      // Control+Shift+Page Up / Page Down moves this plan's tab along the row.
      if ((e.key === 'PageUp' || e.key === 'PageDown') && e.ctrlKey && e.shiftKey && !e.altKey && doc) {
        e.preventDefault();
        if (planTabs.length > 1) shiftPlanTab(e.key === 'PageUp' ? -1 : 1);
        return;
      }

      // Page Up / Page Down step between floors on a multi-floor plan.
      if ((e.key === 'PageUp' || e.key === 'PageDown') && !mod && doc && planView === 'top' && multiFloor) {
        e.preventDefault();
        stepFloor(e.key === 'PageUp' ? 1 : -1);
        return;
      }

      // Option/Alt + [ or ] turns the VIEW a quarter turn; Option/Alt + 0 puts
      // north back up. Matched by key position, because Option changes the
      // character a Mac keyboard types.
      if (
        e.altKey &&
        !mod &&
        doc &&
        planView === 'top' &&
        (e.code === 'BracketLeft' || e.code === 'BracketRight' || e.code === 'Digit0')
      ) {
        e.preventDefault();
        if (e.code === 'Digit0') {
          announceTurn(turnView(0));
        } else {
          announceTurn(turnView(e.code === 'BracketLeft' ? -90 : 90, 'by'));
        }
        return;
      }

      if ((e.key === '[' || e.key === ']') && doc?.editable && toolRef.current.tool.kind === 'stamp') {
        e.preventDefault();
        turnWhilePlacing(e.key === '[' ? -90 : 90);
        return;
      }
      if ((e.key === '[' || e.key === ']') && doc?.editable && selectedIds.length) {
        e.preventDefault();
        void rotateSelection(e.key === '[' ? -90 : 90);
        return;
      }

      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }

      const wallStep = e.shiftKey ? 1 : UNITS_PER_INCH;
      const step = e.altKey
        ? UNITS_PER_INCH * 12
        : e.shiftKey
          ? fineNudgeStep
          : nudgeStep;
      // Each arrow moves the selection that way ON SCREEN. The key gives a
      // screen direction (y down); it is turned back by the view angle and
      // flipped into plan space (y up). Before views could turn, the up arrow
      // sent plan y down, which moved items down the screen.
      const screenDelta: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const arrow = screenDelta[e.key];
      const turned = arrow ? nudgeForView({ x: arrow[0], y: arrow[1] }, viewRotation) : null;
      const d: [number, number] | undefined = turned ? [turned.x, -turned.y || 0] : undefined;
      if (
        d &&
        doc?.editable &&
        (wallEditLive) &&
        wallEdit?.editable &&
        wallEdit.walls.length &&
        !selectedIds.length
      ) {
        e.preventDefault();
        const wall =
          wallEdit.walls.find((entry) => entry.index === wallEdit.selected) ?? wallEdit.walls[0]!;
        const dx = wall.endX - wall.startX;
        const dy = wall.endY - wall.startY;
        const chord = Math.hypot(dx, dy) || 1;
        const nx = dy / chord;
        const ny = -dx / chord;
        const tx = dx / chord;
        const ty = dy / chord;
        const wallDelta: Record<string, [number, number]> = {
          ArrowLeft: [-wallStep, 0],
          ArrowRight: [wallStep, 0],
          ArrowUp: [0, -wallStep],
          ArrowDown: [0, wallStep],
        };
        const wallArrow = wallDelta[e.key]!;
        const wallTurned = nudgeForView({ x: wallArrow[0], y: wallArrow[1] }, viewRotation);
        const wd: [number, number] = [wallTurned.x, -wallTurned.y || 0];
        void (async () => {
          let reply;
          if (wallEditGesture === 'length' && !wall.curved) {
            const along = wd[0] * tx + wd[1] * ty;
            if (Math.abs(along) < wallStep * 0.2) {
              showStatus('Point along the wall to change length', 2000);
              return;
            }
            reply = await api.roomWallLength(
              wall.index,
              Math.max(UNITS_PER_INCH, wall.length + Math.sign(along) * wallStep),
            );
          } else if (wallEditGesture === 'push' && !wall.curved) {
            const along = wd[0] * nx + wd[1] * ny;
            if (Math.abs(along) < wallStep * 0.2) {
              showStatus('Point outward or inward to push the wall', 2000);
              return;
            }
            reply = await api.roomWallOffset(wall.index, Math.sign(along) * wallStep);
          } else if (wallEditGesture === 'curve') {
            const along = wd[0] * nx + wd[1] * ny;
            if (Math.abs(along) < wallStep * 0.2) {
              showStatus('Point outward or inward to curve the wall', 2000);
              return;
            }
            const bulge = wall.bulge ?? 0;
            const existing = bulge ? (bulge * chord) / 2 : 0;
            const next = existing + Math.sign(along) * wallStep;
            if (Math.abs(next) < 1) {
              reply = await api.roomCurve(wall.index, 0);
            } else {
              reply = await api.roomCurveThrough(wall.index, {
                x: (wall.startX + wall.endX) / 2 + nx * next,
                y: (wall.startY + wall.endY) / 2 + ny * next,
              });
            }
          } else {
            showStatus(
              wall.curved
                ? 'Straighten the wall before pushing or stretching'
                : 'Select Push, Curve, or Length',
              2500,
            );
            return;
          }
          if (!reply.ok) {
            notify(reply.reason ?? 'That wall could not be changed');
            return;
          }
          if (reply.doc) setDoc(reply.doc as Doc);
          showStatus(
            `Wall ${wall.index + 1} · ${formatLength(wallStep, unitSystem)} ${wallEditGesture}`,
            2000,
          );
        })();
        return;
      }
      if (d && doc?.editable && selectedIds.length) {
        e.preventDefault();
        void moveSelection(d[0], d[1]);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    multiFloor,
    stepFloor,
    shiftPlanTab,
    planTabs.length,
    selectedIds,
    undo,
    redo,
    duplicateSelection,
    deleteSelection,
    moveSelection,
    rotateSelection,
    turnWhilePlacing,
    groupPlanSelection,
    ungroupPlanSelection,
    printOpen,
    crewPacketOpen,
    crewPacketBusy,
    roomAppOpen,
    roomAppBusy,
    templatesOpen,
    kitsBusy,
    newPlanOpen,
    createDialogOpen,
    shellMode,
    setShellMode,
    newItemEditor,
    closeNewItemEditor,
    settingsOpen,
    shortcutsOpen,
    shapeWizardOpen,
    buildStageOpen,
    buildLedWallOpen,
    seatingOpen,
    calculatorOpen,
    refineRoomOpen,
    wallsEditArmed,
    workspace,
    cancelPlacement,
    toggleMeasure,
    toggleDimension,
    activateTextTool,
    toggleEditWalls,
    toggleGrid,
    toggleSnap,
    finishRoomOutline,
    keepMeasurement,
    selectAll,
    view,
    doc,
    notify,
    dispatchTool,
    toolRef,
    nudgeStep,
    fineNudgeStep,
    refineRoomOpen,
    wallsEditArmed,
    wallEditLive,
    wallEdit,
    wallEditGesture,
    showStatus,
    unitSystem,
    selectedIds.length,
    bgCalibratePoints,
    aimPick,
    placeOnParentId,
    isolationFocusIds,
    enterMode,
    planView,
    turnView,
    viewRotation,
    announceTurn,
    textEditingId,
    chrome,
    cutPlanSelection,
  ]);

  useEffect(() => {
    // Text picked out in a dialog or a field, and anything typed into, copies as text.
    const elsewhere = (target: EventTarget | null): boolean =>
      isTypingTarget(target as HTMLElement | null) || isTypingTarget(document.activeElement as HTMLElement | null) || !!openModal() ||
      !!(target as HTMLElement | null)?.closest?.('.ask-ai');
    const onCopy = (event: ClipboardEvent) => {
      if (view !== 'plan' || !selectedIds.length || elsewhere(event.target)) return;
      event.preventDefault();
      void copyPlanSelection();
    };
    const onPaste = (event: ClipboardEvent) => {
      if (view !== 'plan' || chrome === 'present' || !doc?.editable || elsewhere(event.target)) return;
      // Do not gate on renderer planClipboard — after a tab switch the main
      // clipboard is already valid while status IPC may still be in flight.
      event.preventDefault();
      void pastePlanSelection();
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
    };
  }, [chrome, copyPlanSelection, doc?.editable, pastePlanSelection, selectedIds.length, view]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries;
  }, [entries, filter]);

  const selectedPlanFolder = useMemo(
    () => planFolders?.folders.find((folder) => folder.id === selectedPlanFolderId) ?? null,
    [planFolders, selectedPlanFolderId],
  );
  const planFolderBreadcrumbs = useMemo(() => {
    if (!planFolders || !selectedPlanFolder) return [];
    const trail = [selectedPlanFolder];
    let parentId = selectedPlanFolder.parentId;
    while (parentId) {
      const parent = planFolders.folders.find((folder) => folder.id === parentId);
      if (!parent) break;
      trail.unshift(parent);
      parentId = parent.parentId;
    }
    return trail;
  }, [planFolders, selectedPlanFolder]);
  const visiblePlanFolders = useMemo(
    () =>
      (planFolders?.folders ?? [])
        .filter((candidate) => candidate.parentId === (selectedPlanFolder?.id ?? null))
        .sort(
          (a, b) =>
            Number(!!b.favorite) - Number(!!a.favorite) ||
            a.name.localeCompare(b.name, undefined, { numeric: true }),
        ),
    [planFolders, selectedPlanFolder],
  );
  const visibleFolderPlans = useMemo(
    () =>
      selectedPlanFolder
        ? (planFolders?.plans ?? []).filter((plan) => plan.folderId === selectedPlanFolder.id)
        : [],
    [planFolders, selectedPlanFolder],
  );

  const toggleLayer = (id: string) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setAllLayersVisible = useCallback((show: boolean) => {
    setVisible(show ? new Set(LAYERS.map((layer) => layer.id)) : new Set());
  }, []);

  const setLayerGroupVisible = useCallback((group: LayerGroupId, show: boolean) => {
    setVisible((current) => {
      const next = new Set(current);
      for (const layer of LAYERS) {
        if (layer.group !== group) continue;
        if (show) next.add(layer.id);
        else next.delete(layer.id);
      }
      return next;
    });
  }, []);

  const toggleLayerGroupOpen = useCallback((group: LayerGroupId) => {
    setOpenLayerGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }, []);

  const toggleLayerItemsOpen = useCallback((layer: string) => {
    setOpenItemLayers((current) => {
      const next = new Set(current);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
    setLayerItemLimits((current) => (current[layer] ? current : { ...current, [layer]: 50 }));
  }, []);

  const toggleObjectHidden = useCallback((id: number) => {
    setHiddenObjectIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // A hidden item cannot stay selected: you would move something you cannot see.
    setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : current));
  }, []);

  const toggleObjectLocked = useCallback((id: number) => {
    setLockedObjectIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const showLockedNotice = useCallback((hit: { id: number; layer: string; itemLocked: boolean }) => {
    if (lockedNoticeTimer.current != null) window.clearTimeout(lockedNoticeTimer.current);
    setLockedNotice(hit);
    lockedNoticeTimer.current = window.setTimeout(() => {
      setLockedNotice(null);
      lockedNoticeTimer.current = null;
    }, 6000);
  }, []);

  /** Unlocks what the notice named and selects the item that was clicked. */
  const unlockFromNotice = useCallback(() => {
    if (!lockedNotice) return;
    if (lockedNotice.itemLocked) {
      setLockedObjectIds((current) => {
        const next = new Set(current);
        next.delete(lockedNotice.id);
        return next;
      });
    }
    if (lockedNotice.layer) {
      setLockedLayers((current) => {
        if (!current.has(lockedNotice.layer)) return current;
        const next = new Set(current);
        next.delete(lockedNotice.layer);
        return next;
      });
    }
    setSelectedIds([lockedNotice.id]);
    setLockedNotice(null);
  }, [lockedNotice]);

  const toggleLayerLock = useCallback((id: string) => {
    setLockedLayers((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /**
   * Whether a layer reaches paper.
   *
   * Separate from visibility on purpose: a cable run you need on screen while
   * routing is not something a client wants on the seating plan, and hiding it
   * to print would mean turning it back on afterwards and remembering to.
   */
  const toggleLayerPrinted = useCallback((id: string) => {
    setUnprintedLayers((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const showOnlyLayer = useCallback(
    (id: string) => {
      const layer = LAYERS.find((candidate) => candidate.id === id);
      setVisible(new Set([id]));
      showStatus(`Showing only ${layer?.label ?? id}`);
    },
    [showStatus],
  );

  /**
   * Layer focus: keep one layer bright and selectable, dim the rest. Unlike
   * Only, the other layers stay on screen, so you still see what you are
   * placing against. Esc or the chip on the canvas leaves.
   */
  const focusLayer = useCallback(
    (id: string) => {
      if (!doc) return;
      if (focusLayerId === id) {
        setIsolationFocusIds(null);
        setFocusLayerId(null);
        showStatus('Left layer focus');
        return;
      }
      const ids = new Set<number>();
      for (const primitive of doc.scene.primitives) {
        if (primitive.discipline === id) ids.add(primitive.selectId);
      }
      const layer = LAYERS.find((candidate) => candidate.id === id);
      setVisible((current) => (current.has(id) ? current : new Set([...current, id])));
      setIsolationFocusIds([...ids]);
      setFocusLayerId(id);
      showStatus(`Focused on ${layer?.label ?? id} · other layers dimmed · Esc leaves`, 3500);
    },
    [doc, focusLayerId, showStatus],
  );

  useEffect(() => {
    if (isolationFocusIds == null && focusLayerId != null) setFocusLayerId(null);
  }, [isolationFocusIds, focusLayerId]);

  // Tab hides every panel, F presents, Esc comes back. Tab only does this when
  // nothing in the interface has keyboard focus (the canvas or the page), so
  // keyboard users can still Tab through controls inside panels and dialogs.
  // Tab hides the panels for someone working with the mouse. Someone who gets
  // around with Tab must be able to leave the plan with it.
  const pointerLed = useRef(false);
  useEffect(() => {
    const onPointer = () => {
      pointerLed.current = true;
    };
    window.addEventListener('pointerdown', onPointer, true);
    return () => window.removeEventListener('pointerdown', onPointer, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!doc || view !== 'plan') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const onCanvasOrPage =
        !target ||
        target === document.body ||
        target.tagName === 'CANVAS' ||
        !!target.closest('.plan-canvas-host');
      // An open menu takes the first Esc.
      if (e.key === 'Escape' && chrome !== 'normal' && !document.querySelector('.plan-context-menu')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setChrome('normal');
        return;
      }
      if (e.key === 'Tab' && (e.shiftKey || !onCanvasOrPage || (chrome === 'normal' && !pointerLed.current))) {
        // Moving by keyboard: Tab goes to the next control, as everywhere.
        pointerLed.current = false;
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        // One Tab hides, the next brings them back, and after that Tab moves on.
        if (chrome !== 'normal') pointerLed.current = false;
        setChrome((current) => (current === 'normal' ? 'hidden' : 'normal'));
        return;
      }
      if (e.key.toLowerCase() === 'f' && !e.shiftKey && (onCanvasOrPage || target.closest('.rs-modes'))) {
        e.preventDefault();
        setChrome((current) => (current === 'present' ? 'normal' : 'present'));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [doc, view, chrome]);

  // The boxes round selected items are for editing, not for a client.
  useEffect(() => {
    if (chrome === 'present') setSelectedIds([]);
  }, [chrome]);

  useEffect(() => {
    if (!doc || view !== 'plan') setChrome('normal');
  }, [doc, view]);

  const layerCounts = useMemo(() => {
    const idsByLayer = new Map<string, Set<number>>(LAYERS.map((layer) => [layer.id, new Set()]));
    for (const primitive of doc?.scene.primitives ?? []) {
      idsByLayer.get(primitive.discipline)?.add(primitive.selectId);
    }
    return new Map(LAYERS.map((layer) => [layer.id, idsByLayer.get(layer.id)?.size ?? 0]));
  }, [doc?.scene.primitives]);

  const layerItems = useMemo(() => {
    const itemsByLayer = new Map<string, Map<number, LayerListItem>>(
      LAYERS.map((layer) => [layer.id, new Map()]),
    );
    for (const primitive of doc?.scene.primitives ?? []) {
      const items = itemsByLayer.get(primitive.discipline);
      if (!items || items.has(primitive.selectId)) continue;
      const kind = itemKind(primitive.cls, primitive);
      const owner = primitive.owner?.trim();
      const text = primitive.text?.trim();
      const label = owner || text || kind;
      const x = primitive.pts.length >= 2 ? primitive.pts[0] : undefined;
      const y = primitive.pts.length >= 2 ? primitive.pts[1] : undefined;
      items.set(primitive.selectId, {
        selectId: primitive.selectId,
        label,
        kind,
        x,
        y,
        searchText: `${label} ${kind}`.toLowerCase(),
      });
    }
    return new Map(
      LAYERS.map((layer) => [
        layer.id,
        [...(itemsByLayer.get(layer.id)?.values() ?? [])].sort(
          (left, right) => left.label.localeCompare(right.label) || left.selectId - right.selectId,
        ),
      ]),
    );
  }, [doc?.scene.primitives]);


  const organizedLayers = useMemo(() => {
    const query = layerQuery.trim().toLowerCase();
    return LAYER_GROUPS.map((group) => ({
      ...group,
      layers: LAYERS.filter(
        (layer) =>
          layer.group === group.id &&
          (!query ||
            layer.label.toLowerCase().includes(query) ||
            layer.description.toLowerCase().includes(query) ||
            group.label.toLowerCase().includes(query) ||
            (layerItems.get(layer.id) ?? []).some((item) => item.searchText.includes(query))),
      ),
    })).filter((group) => group.layers.length > 0);
  }, [layerItems, layerQuery]);

  const selectLayerSet = useCallback(
    (layerIds: string[], scope: SelectionScope, label: string) => {
      if (!doc) return;
      const ids = [
        ...new Set(
          doc.scene.primitives
            .filter((primitive) => layerIds.includes(primitive.discipline))
            .map((primitive) => primitive.selectId),
        ),
      ];
      if (!ids.length) {
        notify(`There are no objects in ${label.toLowerCase()} to select.`);
        return;
      }
      setVisible((current) => {
        const next = new Set(current);
        for (const layerId of layerIds) next.add(layerId);
        return next;
      });
      dispatchTool({ type: 'pick', choice: SELECT });
      setSelectionScope(scope);
      setSelectedIds(ids);
      setSelection(null);
      enterMode('inspect');
      setInspectorTab('properties');
      showStatus(`Selected ${ids.length.toLocaleString()} object${ids.length === 1 ? '' : 's'} in ${label}`);
    },
    [dispatchTool, doc, notify, showStatus],
  );

  const selectLayer = useCallback(
    (id: string) => {
      const layer = LAYERS.find((candidate) => candidate.id === id);
      selectLayerSet([id], { kind: 'layer', id }, layer?.label ?? id);
    },
    [selectLayerSet],
  );

  const selectLayerGroup = useCallback(
    (id: LayerGroupId) => {
      const group = LAYER_GROUPS.find((candidate) => candidate.id === id);
      selectLayerSet(
        LAYERS.filter((layer) => layer.group === id).map((layer) => layer.id),
        { kind: 'group', id },
        group?.label ?? id,
      );
    },
    [selectLayerSet],
  );

  /**
   * Frame items in whichever view is showing (plan, Front/Side, 3D) and pulse
   * a ring round them. Returns false when none of them draws anything.
   * Multi-floor plans: switch to the items' floor here, before framing.
   */
  const scenePrimitivesRef = useRef(doc?.scene.primitives);
  scenePrimitivesRef.current = doc?.scene.primitives;
  const jumpToItems = useCallback((ids: number[]): boolean => {
    const want = new Set(ids);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const prim of scenePrimitivesRef.current ?? []) {
      if (!want.has(prim.selectId)) continue;
      for (let i = 0; i + 1 < prim.pts.length; i += 2) {
        const x = prim.pts[i]!;
        const y = prim.pts[i + 1]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    if (!Number.isFinite(minX)) return false;
    const extent = Math.max(maxX - minX, maxY - minY);
    setFocusRequest((r) => ({
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      // Small items keep some room round them, so you can see where they are.
      span: Math.max(extent, 8 * UNITS_PER_FOOT),
      ringSpan: Math.hypot(maxX - minX, maxY - minY),
      n: r.n + 1,
      ids: [...want],
    }));
    return true;
  }, []);

  const selectLayerItem = useCallback(
    (layer: string, item: LayerListItem) => {
      setVisible((current) => new Set(current).add(layer));
      dispatchTool({ type: 'pick', choice: SELECT });
      setSelectionScope(null);
      setSelection(null);
      keepPaneOnSelectRef.current = true;
      setSelectedIds([item.selectId]);
      jumpToItems([item.selectId]);
      showStatus(`Selected ${item.label}`);
    },
    [dispatchTool, showStatus, jumpToItems],
  );

  const selectionScopeMeta = useMemo(() => {
    if (!selectionScope) return null;
    const layers = selectionScope.kind === 'layer'
      ? LAYERS.filter((layer) => layer.id === selectionScope.id)
      : LAYERS.filter((layer) => layer.group === selectionScope.id);
    const group = selectionScope.kind === 'group'
      ? LAYER_GROUPS.find((candidate) => candidate.id === selectionScope.id)
      : null;
    const layer = selectionScope.kind === 'layer' ? layers[0] : null;
    return {
      label: layer?.label ?? group?.label ?? 'Layer selection',
      description: layer?.description ?? group?.description ?? 'Selected drawing scope',
      tint: layer?.tint ?? '#4d94ff',
      layers,
      allVisible: layers.every((candidate) => visible.has(candidate.id)),
      someVisible: layers.some((candidate) => visible.has(candidate.id)),
    };
  }, [selectionScope, visible]);

  useEffect(() => {
    if (!selectionScope || !doc) return;
    const layerIds = new Set(
      selectionScope.kind === 'layer'
        ? [selectionScope.id]
        : LAYERS.filter((layer) => layer.group === selectionScope.id).map((layer) => layer.id),
    );
    const expected = new Set(
      doc.scene.primitives
        .filter((primitive) => layerIds.has(primitive.discipline))
        .map((primitive) => primitive.selectId),
    );
    if (expected.size !== selectedIds.length || selectedIds.some((id) => !expected.has(id))) {
      setSelectionScope(null);
    }
  }, [doc, selectedIds, selectionScope]);

  const setSelectedScopeVisible = useCallback(
    (show: boolean) => {
      if (!selectionScopeMeta) return;
      setVisible((current) => {
        const next = new Set(current);
        for (const layer of selectionScopeMeta.layers) {
          if (show) next.add(layer.id);
          else next.delete(layer.id);
        }
        return next;
      });
    },
    [selectionScopeMeta],
  );

  const showOnlySelectedScope = useCallback(() => {
    if (!selectionScopeMeta) return;
    setVisible(new Set(selectionScopeMeta.layers.map((layer) => layer.id)));
    showStatus(`Showing only ${selectionScopeMeta.label}`);
  }, [selectionScopeMeta, showStatus]);

  const extent = doc?.scene.roomExtent ?? doc?.scene.extent ?? null;
  // The pull sheet lists what the printed one does: the gear and the cables,
  // with stages and LED walls counted the way they are pulled. Doors,
  // technicians and marked-out areas are on the plan but not on the truck, so
  // they come last, under their own heading, and stay out of the total.
  const onPlan = new Map((doc?.scene.inventory ?? []).map((item) => [item.name.trim().toLowerCase(), item]));
  const pullLines = [...allocationLines].filter(([, line]) => line.state !== 'conceptual');
  const inventoryTotal = allocationLines.size
    ? pullLines.reduce((sum, [, line]) => sum + line.placed, 0)
    : (doc?.scene.inventory.reduce((sum, i) => sum + i.count, 0) ?? 0);
  // A filter with nothing left in it is no filter: counting the last short item
  // must not leave an empty list behind a chip that is gone.
  const activePullFilter = pullFilter && pullLines.some(([, line]) => line.state === pullFilter) ? pullFilter : null;
  const pullRows = (() => {
    const wanted = invQuery.trim().toLowerCase();
    const matches = (name: string, category?: string) =>
      !wanted || name.toLowerCase().includes(wanted) || (category ?? '').toLowerCase().includes(wanted);
    const pulled = pullLines
      .filter(([, line]) => !activePullFilter || line.state === activePullFilter)
      .map(([key, line]) => ({
        name: line.name,
        count: line.placed,
        category: onPlan.get(key)?.category,
        // A patch cable is pulled, but it is not something to set on the floor.
        placeable: onPlan.has(key),
        line,
        heading: false,
      }));
    const notPulled = activePullFilter
      ? []
      : [...onPlan]
          // A run drawn by hand is already above, as the cable to pull for it.
          .filter(([key]) => (allocationLines.get(key)?.state ?? 'conceptual') === 'conceptual' && !/\((pwr|sig)\)$/.test(key))
          .map(([, item]) => ({
            name: item.name,
            count: item.count,
            category: item.category,
            placeable: true,
            line: undefined,
            heading: false,
          }));
    const rows = [...pulled.filter((row) => matches(row.name, row.category))];
    const rest = notPulled.filter((row) => matches(row.name, row.category));
    return [...rows, ...rest.map((row, index) => ({ ...row, heading: index === 0 && allocationLines.size > 0 }))];
  })();
  const printPreview = useMemo(() => {
    if (!printSheet || !sheetScene) return null;
    const objects = new Set<number>();
    for (const primitive of sheetScene.primitives) {
      // Production layers, as printed (toSvg takes printableLayers).
      if (printableLayers.has(primitive.discipline)) objects.add(primitive.selectId);
    }
    return {
      sheets: buildSheets(printSheet),
      visibleObjects: objects.size,
      paperLabel: (PRINT_PAPERS[printPaper] ?? PRINT_PAPERS.Tabloid).label,
    };
  }, [printSheet, sheetScene, printableLayers, printPaper]);

  /** The largest scale that puts the whole plan and its legend on one sheet, or null. */
  const largestSetup = useCallback(
    (paper: string, landscape: boolean, legend: SheetLegendEntry[]) =>
      sheetScene
        ? largestPrintSetup({
            drawing: (scaleId, turned) =>
              drawingSize(sheetScene, printableLayers, scaleId, planBackground, { paper, landscape: turned, legend }) ?? {
                width: 1,
                height: 1,
              },
            paper,
            legend,
            scales: PRINT_SCALES,
            landscape,
          })
        : null,
    [sheetScene, printableLayers, planBackground],
  );
  // Opening Export: the setup picked for this plan, or the largest measurable
  // scale that shows all of it. Runs once per opening; what the user picks
  // after that is theirs.
  const printFittedRef = useRef(false);
  /** What the person picks in the print window, kept with the plan (print-setup-memory.ts). */
  const pickPrintSetup = (pick: Partial<Omit<PrintSetup, 'picked'>>, picked = true) => {
    const next = { paper: printPaper, landscape: printLandscape, scale: printScale, ...pick };
    setPrintPaper(next.paper);
    setPrintLandscape(next.landscape);
    setPrintScale(next.scale);
    rememberPrintSetup(localStorage, doc?.path, { ...next, picked });
  };
  useEffect(() => {
    if (!printOpen) {
      printFittedRef.current = false;
      return;
    }
    if (printFittedRef.current || !printLegend || !sheetScene) return;
    printFittedRef.current = true;
    // A setup picked by hand for this plan is theirs, even one that takes
    // several sheets. Otherwise open at the largest scale that shows it all.
    const kept = printSetupFor(localStorage, doc?.path);
    const paper = kept?.paper && PRINT_PAPERS[kept.paper] ? kept.paper : printPaper;
    if (paper !== printPaper) setPrintPaper(paper);
    if (kept?.picked && PRINT_SCALES.some((scale) => scale.id === kept.scale)) {
      setPrintScale(kept.scale);
      setPrintLandscape(kept.landscape);
      return;
    }
    const next =
      largestSetup(paper, printLandscape, printLegend) ??
      fittingPrintSetup({
        drawing: (scaleId, landscape) =>
          drawingSize(sheetScene, printableLayers, scaleId, planBackground, { paper, landscape, legend: printLegend }) ?? {
            width: 1,
            height: 1,
          },
        paper,
        legend: printLegend,
        scales: PRINT_SCALES,
        scaleId: printScale,
        landscape: printLandscape,
      });
    if (next.scaleId !== printScale) setPrintScale(next.scaleId);
    if (next.landscape !== printLandscape) setPrintLandscape(next.landscape);
  }, [printOpen, printLegend, sheetScene, printableLayers, planBackground, largestSetup, printPaper, printScale, printLandscape, doc?.path]);
  const printLargest = useMemo(
    () => (printLegend ? largestSetup(printPaper, printLandscape, printLegend) : null),
    [printLegend, largestSetup, printPaper, printLandscape],
  );

  /** Placed items no loaded shape library draws (dashed stand-ins on the plan). */
  const missingLibraryItems = useMemo(
    () => (doc?.scene.unresolved ?? []).reduce((n, item) => n + item.count, 0),
    [doc?.scene.unresolved],
  );

  /** Overloads and 3D clashes, rechecked shortly after each edit. */
  const [spaceWarnings, setSpaceWarnings] = useState<Awaited<ReturnType<GroundplanApi['spaceWarnings']>>>([]);
  const spaceWarningsOpen = step === 'check' && workTab === 'step' && rightPanel;
  const furnitureCounts = useMemo(
    () => countFurniture(doc?.scene.inventory ?? []),
    [doc?.scene.inventory],
  );
  /** How high each item stands, so a chair above another floor's chair is not "drawn twice". */
  const readLevels = useCallback(async () => {
    const levels = new Map(floorBase);
    for (const row of await api.elevationOverrides()) levels.set(row.id, (levels.get(row.id) ?? 0) + row.elevation);
    return levels;
  }, [floorBase]);
  const planCheck = usePlanCheck(doc?.scene, spaceWarnings, furnitureCounts.chairs, showBrief?.targetAttendance, readLevels);
  checkRowsLeft.current = async (scene) =>
    planCheckRows(
      await readShowHealth(scene, await readLevels()),
      (await api.spaceWarnings()) ?? [],
      countFurniture(scene.inventory ?? []).chairs,
      showBrief?.targetAttendance,
    ).length;
  useEffect(() => {
    if (!doc) {
      setSpaceWarnings([]);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      api
        .spaceWarnings()
        .then((list) => live && setSpaceWarnings(list ?? []))
        .catch(() => undefined);
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [doc]);
  // Red outlines show only while the Plan check list is open (and never in seat view).
  const spaceWarningIds = useMemo(
    () => (spaceWarningsOpen ? [...new Set(spaceWarnings.flatMap((w) => w.ids))] : []),
    [spaceWarnings, spaceWarningsOpen],
  );
  const runCommandRef = useRef<(id: CommandId) => void>(() => undefined);
  const fixShowRef = useRef(fixShow);
  fixShowRef.current = fixShow;
  const showPlanCheckRow = useCallback((row: PlanCheckRow) => {
    keepStep.current = true;
    setSelectionScope(null);
    setSelectedIds([...row.ids]);
    if (row.x != null && row.y != null) {
      const { x, y } = row;
      setFocusRequest((r) => ({ x, y, span: 10 * UNITS_PER_FOOT, n: r.n + 1, ids: row.ids }));
    }
  }, []);
  const fixPlanCheckRow = useCallback(
    async (row: PlanCheckRow) => {
      if (!row.fix) return;
      if (row.fix.run === 'fix-show') {
        // Only this row: the button on top fixes everything it can.
        void fixShowRef.current(row.ids);
        return;
      }
      const reply = await api.setElevations(row.fix.ids, row.fix.heightUnits);
      if (!reply.ok) notify(reply.reason ?? 'Could not set height');
      else {
        if (reply.doc) setDoc(reply.doc as Doc);
        showStatus('Set on top. Undo puts it back.', 2400);
      }
    },
    [notify, showStatus],
  );


  /**
   * What the Setup checklist reports, READ OFF THE DRAWING.
   *
   * `setupCompleted` below is a set of latches written from a dozen call sites
   * and never rolled back, so one Undo after applying a kit emptied the room
   * while the panel still read "Layout ready · Build a stage done · Place
   * objects done · Seating planner done". The plan is the only thing that knows
   * whether a stage exists, so it is asked directly.
   *
   * `print` stays a session fact — nothing in the file records that a PDF was
   * produced — but it is gated on the drawing still having content, so it
   * cannot outlive the work it described.
   */
  const setupState = useMemo(() => {
    const inventory = doc?.scene.inventory ?? [];
    const hasContent = inventory.length > 0;
    return {
      stage: inventory.some((item) => /\bstage\b|\briser\b|\bdeck\b/i.test(item.name)),
      // Sum the COUNTS, not the number of matching rows. `scene.inventory` is
      // grouped by name, so eighteen wheelchair spaces are ONE row with a count
      // of eighteen — `.length` reported 1, and the readiness check said the
      // room was seventeen spaces short of a requirement it already met.
      accessible: inventory
        .filter((item) => /\bada\b|accessible|wheelchair/i.test(item.name))
        .reduce((sum, item) => sum + item.count, 0),
      insert: hasContent,
      seating: furnitureCounts.chairs > 0,
      repeat: setupCompleted.repeat && hasContent,
      print: setupCompleted.print && hasContent,
    };
  }, [doc?.scene.inventory, furnitureCounts.chairs, setupCompleted.repeat, setupCompleted.print]);

  /*
   * Screens on the drawing, from the A/V engine rather than from an object's
   * name.
   *
   * Matching inventory names against /screen|projector|led/ is the same
   * guess-from-a-name trick the kit picker was rewritten to stop doing, and it
   * failed the same way: a plan carrying eight "Barco 8100 (RV)" projectors
   * reported no A/V at all, so a brief that asked for screens warned about
   * screens that were right there. `avSummary` resolves real A/V items.
   */
  const [screenCount, setScreenCount] = useState(0);
  /** The stage as drawn, so a brief that named a size can be checked against it. */
  const [drawnStage, setDrawnStage] = useState<{
    widthFt: number;
    depthFt: number;
    heightIn?: number;
  } | null>(null);

  useEffect(() => {
    if (!doc) {
      setScreenCount(0);
      return;
    }
    let live = true;
    void api
      .avSummary()
      .then((summary) => {
        if (live) setScreenCount(summary?.screens ?? 0);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [doc?.revision, doc?.path]);

  /*
   * One kit apply at a time.
   *
   * `kitsBusy` is state, so two clicks landing in the same React tick both read
   * `false` and both start. Double-clicking Create plan did exactly that: the
   * kit applied, then applied again onto its own output, and the second attempt
   * failed the "this plan already has chairs" guard — so a brand-new show
   * greeted its owner with an error about seating it had just placed.
   */
  const applyingKitRef = useRef(false);

  /** The kit last applied to each open plan, by path, for Show Setup. */
  const [appliedKits, setAppliedKits] = useState<Record<string, string>>({});
  const applyShowKit = useCallback(
    async (
      kitId: string,
      options?: {
        quiet?: boolean;
        assumeOpen?: boolean;
        includeStage?: boolean;
        includeSeating?: boolean;
        includeGear?: boolean;
        includeCables?: boolean;
      },
    ) => {
      if (applyingKitRef.current) return false;
      if (!options?.assumeOpen && !doc?.editable) {
        notify('Open an editable plan to add a layout');
        return false;
      }
      applyingKitRef.current = true;
      const includeSeating = options?.includeSeating !== false;
      const includeGear = options?.includeGear !== false;
      const includeStage = options?.includeStage !== false;
      const fresh = options?.assumeOpen && options?.quiet;
      const model = includeSeating && !fresh ? await api.planModel().catch(() => null) : null;
      // A layout of several floors takes the seating of all of them.
      const everyFloor = !fresh && (layoutKits.find((k) => k.id === kitId)?.floors ?? 1) > 1;
      const { chairs, tables } = everyFloor ? furnitureCounts : model?.floorSeating ?? { chairs: fresh ? 0 : furnitureCounts.chairs, tables: 0 };
      let replaceExistingSeating = false;
      if (chairs + tables > 0 && includeSeating && !options?.quiet) {
        const old = model?.kit;
        const n = (count: number, one: string, many = `${one}s`) => (count ? [`${count} ${count === 1 ? one : many}`] : []);
        const goes = old
          ? [
              ...(includeStage ? n(old.stages ? 1 : 0, 'stage') : []),
              ...(includeGear ? n(old.gear, 'piece of gear', 'pieces of gear') : []),
              ...n(old.notes, 'label'),
              ...(includeGear ? n(old.cables, 'cable') : []),
            ]
          : [];
        const ok = await api.confirm({
          title: 'Replace the layout?',
          message: chairs
            ? `This plan already has ${chairs.toLocaleString()} chair${chairs === 1 ? '' : 's'}. They are cleared, with the tables they sit at.`
            : `This plan already has a layout of ${tables.toLocaleString()} table${tables === 1 ? '' : 's'}. They are cleared.`,
          detail:
            (goes.length ? `What the “${old!.name}” template added goes too: ${goes.join(', ')}. ` : '') +
            'Your own stage, LED walls and other gear stay. You can undo this.',
          confirmLabel: 'Replace seating',
          danger: true,
        });
        if (ok !== true) {
          applyingKitRef.current = false;
          return false;
        }
        replaceExistingSeating = true;
      } else if (chairs + tables > 0 && includeSeating) {
        replaceExistingSeating = true;
      }
      setKitsBusy(true);
      try {
        const reply = await api.applyLayoutRecipe(kitId, {
          replaceExistingSeating,
          fitToExistingRoom: true,
          includeStage,
          includeSeating,
          includeGear,
          includeAnnotations: includeSeating || includeGear,
          includeCables: options?.includeCables,
        });
        if (reply.ok && reply.doc) {
          setDoc(reply.doc as Doc);
          // Show Setup then offers the kit that is on the plan, not a fresh guess.
          const appliedPath = (reply.doc as Doc).path;
          if (appliedPath) setAppliedKits((current) => ({ ...current, [appliedPath]: kitId }));
          setSetupCompleted((current) => ({
            ...current,
            stage: includeStage ? true : current.stage,
            seating: includeSeating ? true : current.seating,
            insert: includeGear || includeSeating ? true : current.insert,
          }));
          showStatus(reply.text ?? 'Layout added', 5000);
          setFitToken((t) => t + 1);
          return true;
        }
        notify(reply.reason ?? 'Could not add the layout');
        return false;
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setKitsBusy(false);
        applyingKitRef.current = false;
      }
    },
    [doc, furnitureCounts, layoutKits, notify, showStatus],
  );

  const seatingLayoutVariants = useMemo(
    () =>
      layoutKits
        .filter((kit) => kit.source === 'user' && kit.chairs > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [layoutKits],
  );

  /** The name offered while Save this layout asks for one. */
  const [namingLayout, setNamingLayout] = useState<string | null>(null);
  const saveSeatingLayoutVariant = useCallback(() => {
    if (doc) setNamingLayout(`${planTitle(doc.name)} seating`);
  }, [doc]);
  const saveLayoutAs = useCallback(async (name: string): Promise<string | null> => {
    const reply = await api.saveOpenPlanAsKit(name);
    if (!reply.ok) return reply.reason ?? 'Could not save the layout';
    refreshLayoutKits();
    showStatus(`Saved ${name}. Find it in Templates and Show setup.`, 4000);
    return null;
  }, [refreshLayoutKits, showStatus]);

  const applySeatingLayoutVariant = useCallback(
    async (kitId: string) => {
      const kit = layoutKits.find((k) => k.id === kitId);
      if (!kit) {
        notify('That layout variant is no longer available');
        return false;
      }
      const version = await api.versionSave(`Before · ${kit.name}`);
      if (!version.ok) {
        notify(version.reason ?? 'Could not snapshot before variant apply');
        return false;
      }
      const ok = await applyShowKit(kitId, {
        includeStage: false,
        includeSeating: true,
        includeGear: false,
      });
      if (ok) {
        setSetupCompleted((current) => ({ ...current, seating: true }));
        setIsolationFocusIds(null);
      }
      return ok;
    },
    [applyShowKit, layoutKits, notify],
  );

  useEffect(() => {
    if (!doc) {
      setAllocationSummary(null);
      setAllocationLines(new Map());
      return;
    }
    let cancelled = false;
    const owned = (catalogInventory?.items ?? [])
      .filter((item) => typeof item.quantityOwned === 'number')
      .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
    void api.allocation(owned).then((result) => {
      if (cancelled || !result) return;
      const ok = Math.max(
        0,
        result.summary.lines -
          result.summary.shortLines -
          result.summary.untrackedLines -
          result.summary.conceptualLines,
      );
      setAllocationLines(
        new Map(
          result.lines.map((line) => [
            line.name.trim().toLowerCase(),
            { name: line.name, placed: line.placed, owned: line.owned, shortfall: line.shortfall, state: line.state },
          ]),
        ),
      );
      setAllocationSummary({
        short: result.summary.shortLines,
        ok,
        untracked: result.summary.untrackedLines,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [doc, catalogInventory?.items, furnitureCounts.chairs, furnitureCounts.tables]);

  const [seatingClearances, setSeatingClearances] = useState<{
    front: number;
    side: number;
    wing: number;
    rear: number;
    centreAisle: number;
  } | null>(null);
  useEffect(() => {
    if (!doc) {
      setSeatingClearances(null);
      setPlanBackground(null);
      setRoomSizeText(null);
      setRoomCeilingHeight(0);
      setDrawnStage(null);
      return;
    }
    if (view !== 'plan') {
      setSeatingClearances(null);
      return;
    }
    let cancelled = false;
    void api.planModel().then((model) => {
      if (cancelled) return;
      const c = model?.seatingStatus?.clearances;
      setPlanBackground(model?.background ?? null);
      setRoomSizeText(model?.room?.sizeText ?? null);
      // The stage the brief is measured against — its drawn SIZE, not merely
      // that one exists. See `assessReadiness`.
      setDrawnStage(
        model?.stage?.widthFt != null && model?.stage?.depthFt != null
          ? {
              widthFt: model.stage.widthFt,
              depthFt: model.stage.depthFt,
              heightIn: model.stage.heightIn,
            }
          : null,
      );
      setRoomCeilingHeight(model?.room?.ceilingHeight ?? 0);
      setSeatingClearances(
        c
          ? {
              front: c.front,
              side: c.side,
              wing: c.wing,
              rear: c.rear,
              centreAisle: c.centreAisle,
            }
          : null,
      );
    });
    return () => {
      cancelled = true;
    };
    // The sizes come back written out, so a change of units asks again.
    // `planOpened`: opening the same plan again put the underlay away above.
  }, [doc?.revision, doc?.path, planOpened, view, unitSystem]);
  const singleIsAnnotation = !!selection && /dimension|text|label/i.test(selection.cls);
  const canTransformSelection = selectedIds.length > 1 || (!!selection && !singleIsAnnotation);
  const canResizeSelection =
    !!selection && !singleIsAnnotation && selection.widthUnits > 0 && selection.heightUnits > 0;
  /** Absolute X/Y is single-selection only — multi-select keeps stale drafts otherwise. */
  const canPositionSelection = !!selection && selectedIds.length === 1 && !singleIsAnnotation;
  /**
   * What the canvas needs to draw live transform handles.
   *
   * Same gates as the Properties fields, so a grip never offers an edit the
   * panel would refuse. `width`/`height`/`angleDegrees` are the object's OWN
   * rectangle, recovered from its outline by `orientedExtent` — which is what
   * makes handles on a rotated riser land on its real corners. The axis-aligned
   * box would put a chair drawn at -120 degrees in an upright 30.4x29.4in frame.
   */
  const transformTarget = useMemo(
    () =>
      selection && selectedIds.length === 1 && (canResizeSelection || canTransformSelection)
        ? {
            nodeId: selection.nodeId,
            width: selection.widthUnits,
            height: selection.heightUnits,
            // Properties shows degrees clockwise on screen; the canvas frame
            // works in plan degrees (counterclockwise, plan y up).
            angleDegrees: selection.angleDegrees == null ? null : -selection.angleDegrees,
            squareToPlan: selection.squareToPlan === true,
            keepProportions: sizeAspectLocked,
            // A straight line is resized by its two ends, not by a box round it.
            canResize: canResizeSelection && selection.line?.length == null,
            canRotate: canTransformSelection,
          }
        : null,
    [selection, selectedIds.length, canResizeSelection, canTransformSelection, sizeAspectLocked],
  );
  /**
   * Annotation is available in every editable plan.
   *
   * `annotationCapabilities` used to gate these buttons, back when a label or a
   * dimension could only be made by cloning one the file already contained. It
   * no longer means that: anything without a template is synthesized, so the
   * flags report whether new annotation will *match the sheet's styling*. Left
   * as a gate they made the tools permanently unusable in any plan drawn from
   * scratch — a blank plan has neither template, so the first label and every
   * dimension were refused, and the dimension tool could never unlock itself.
   */
  const canCreateLabel = !!doc?.editable;
  const canCreateDimension = !!doc?.editable;
  const annotationStyleHint =
    doc && (!doc.annotationCapabilities?.label || !doc.annotationCapabilities?.dimension)
      ? 'This plan has no annotation to copy styling from, so new labels and dimensions use the default font and pen.'
      : null;
  const shortcut = (key: string, shift = false) =>
    api.platform === 'darwin' ? `⌘${shift ? '⇧' : ''}${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;
  const welcomeMode = view === 'plan' && !doc;

  /*
   * Right-click menus. Grouped the way Figma groups its menu (clipboard, pick
   * and order, structure, transform, layer, destructive last), and built only
   * from commands that already exist: the hints are the catalogue's own
   * shortcuts, localised, so the menu teaches the keys rather than inventing
   * new ones.
   */
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const hint = (id: CommandId): string | undefined => {
    const raw = COMMAND_CATALOG.find((def) => def.id === id)?.shortcut;
    return raw ? localizeShortcutHint(raw, api.platform) : undefined;
  };

  const layerSubmenu = (layerId: string, opts: { forSelection: boolean }): PlanMenuEntry[] => {
    const layer = LAYERS.find((candidate) => candidate.id === layerId);
    const label = layer?.label ?? layerId;
    const isVisible = visible.has(layerId);
    const isLocked = lockedLayers.has(layerId);
    const isFocused = focusLayerId === layerId;
    const count = doc ? new Set(doc.scene.primitives.filter((p) => p.discipline === layerId).map((p) => p.selectId)).size : 0;
    const onlyThis = visible.size === 1 && isVisible;
    return [
      {
        id: 'layer-visible',
        label: isVisible ? `Hide ${label}` : `Show ${label}`,
        onSelect: () => {
          toggleLayer(layerId);
          // Hiding the layer the selection is on would leave invisible items
          // selected, where the next Delete would quietly take them.
          if (isVisible && opts.forSelection) setSelectedIds([]);
          showStatus(`${label} ${isVisible ? 'hidden' : 'shown'}`, 2000);
        },
      },
      {
        id: 'layer-lock',
        label: isLocked ? `Unlock ${label}` : `Lock ${label}`,
        onSelect: () => {
          toggleLayerLock(layerId);
          if (!isLocked && opts.forSelection) setSelectedIds([]);
          showStatus(`${label} ${isLocked ? 'unlocked' : 'locked'}`, 2000);
        },
      },
      {
        id: 'layer-print',
        label: 'Include when printing',
        checked: !unprintedLayers.has(layerId),
        onSelect: () => toggleLayerPrinted(layerId),
      },
      { id: 'layer-sep-1', separator: true },
      {
        id: 'layer-focus',
        label: isFocused ? 'Leave focus' : `Focus on ${label}`,
        disabled: count === 0,
        onSelect: () => focusLayer(layerId),
      },
      {
        id: 'layer-only',
        label: onlyThis ? 'Show all layers' : `Show only ${label}`,
        onSelect: () => (onlyThis ? setAllLayersVisible(true) : showOnlyLayer(layerId)),
      },
      {
        id: 'layer-select',
        label: `Select everything on ${label}`,
        disabled: count === 0 || !isVisible || isLocked,
        onSelect: () => selectLayer(layerId),
      },
    ];
  };

  const layerMenuItems = (layerId: string): PlanMenuEntry[] => {
    const entries = layerSubmenu(layerId, { forSelection: false });
    const hidden = LAYERS.length - LAYERS.filter((layer) => visible.has(layer.id)).length;
    if (hidden > 0 && !entries.some((entry) => entry.id === 'layer-only' && 'label' in entry && entry.label === 'Show all layers')) {
      entries.push({
        id: 'layer-show-all',
        label: `Show all layers (${hidden} hidden)`,
        onSelect: () => setAllLayersVisible(true),
      });
    }
    return entries;
  };

  /** Opens (or, on a second click, closes) a top-bar menu under its button. */
  const toggleToolbarMenu = (kind: ToolbarMenuKind, button: HTMLElement | null, path?: string) => {
    if (!button) return;
    setToolbarMenu((open) => {
      if (open?.kind === kind && open.path === path) return null;
      const rect = button.getBoundingClientRect();
      // The menu stands beside its button, above or below (menu-place.ts).
      return { kind, at: { x: rect.left, y: rect.bottom }, anchor: button, path };
    });
  };

  /**
   * The View menu: what the plan shows. It replaces five unlabelled icon
   * toggles (sheet, site plan, grid, stack markers, sightlines) that sat in a
   * row on the top bar; each is here by name, with its tick and its key.
   */
  /* ── Docking the right-hand panels ─────────────────────────────────────
   * Properties, Layers and Room are tabs in groups; groups stack top to
   * bottom inside columns (panel-layout.ts). Drag a tab onto another group's
   * tabs to join it, onto a group's body to add it as a tab there, or onto
   * one of the Left / Right / Top / Bottom strips round a group's edges to
   * dock it on that side. Right-click a tab (or View › Panel layout) for the
   * same moves without dragging. */
  const PANE_DRAG_TYPE = 'application/x-venuedraft-pane';
  const paneIcon = (pane: PaneId): ReactNode =>
    pane === 'properties' ? <IconEdit size={14} /> : pane === 'layers' ? <IconLayers size={14} /> : <IconDrawRect size={14} />;
  const dropPane = (target: PaneDropTarget): void => {
    const pane = draggingPane;
    setDraggingPane(null);
    setPaneDrop(null);
    if (!pane || !canDropPane(panelLayout, pane, target)) return;
    setPanelLayout((layout) => movePane(layout, pane, target));
  };
  const sameDrop = (a: PaneDropTarget | null, b: PaneDropTarget): boolean => !!a && JSON.stringify(a) === JSON.stringify(b);
  const offerDrop = (event: ReactDragEvent, target: PaneDropTarget): void => {
    if (!draggingPane || !canDropPane(panelLayout, draggingPane, target)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (!sameDrop(paneDrop, target)) setPaneDrop(target);
  };
  const tabDropIndex = (event: ReactDragEvent<HTMLElement>): number => {
    const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-pane-tab]')];
    const at = tabs.findIndex((tab) => {
      const box = tab.getBoundingClientRect();
      return event.clientX < box.left + box.width / 2;
    });
    return at < 0 ? tabs.length : at;
  };
  const DOCK_SIDE_LABELS: Record<DockSide, string> = {
    left: 'Beside, on the left',
    right: 'Beside, on the right',
    top: 'Above',
    bottom: 'Below',
  };
  const groupName = (group: PanelGroup): string => group.panes.map((p) => PANE_LABELS[p]).join(' and ');
  const paneMenuItems = (pane: PaneId): PlanMenuEntry[] => {
    const from = groupOf(panelLayout, pane);
    const entries: PlanMenuEntry[] = [{ id: 'pane-heading', heading: `${PANE_LABELS[pane]} panel` }];
    if (!from) return entries;
    for (const side of DOCK_SIDES) {
      const target = sideTarget(from, side);
      entries.push({
        id: `pane-${side}`,
        label: `${DOCK_SIDE_LABELS[side]}`,
        disabled: !canDropPane(panelLayout, pane, target),
        onSelect: () => setPanelLayout((layout) => movePane(layout, pane, target)),
      });
    }
    panelLayout.columns.forEach((column, col) =>
      column.forEach((group, row) => {
        if (col === from.col && row === from.row) return;
        entries.push({
          id: `pane-join-${col}-${row}`,
          label: `Add as a tab with ${groupName(group)}`,
          onSelect: () => setPanelLayout((layout) => movePane(layout, pane, { kind: 'tab', col, row })),
        });
      }),
    );
    entries.push({ id: 'pane-sep', separator: true }, ...panelLayoutMenuItems());
    return entries;
  };
  /** Move Layers out next to Properties on one side, keeping Properties in front. */
  const dockLayersBy = (side: DockSide) =>
    setPanelLayout((layout) => {
      const at = groupOf(layout, 'properties');
      if (!at) return layout;
      return activatePane(movePane(layout, 'layers', sideTarget(at, side)), 'properties');
    });
  /** Layers off its own panel, and back to the same place the next time it is opened. */
  const closeLayers = () => {
    layersCameFrom.current = panelLayout;
    setPanelLayout(putLayersAway(panelLayout));
  };
  const toggleLayers = () => {
    if (workTab === 'panes' && inspectorShown && isLayersOpen(panelLayout)) {
      closeLayers();
      return;
    }
    setRightPanel(true);
    paneByHand.current = true;
    const before = layersCameFrom.current;
    layersCameFrom.current = null;
    // Still where closing put it: nobody has moved it since.
    if (before && groupName(groupAt(panelLayout, groupOf(panelLayout, 'layers')!)!).includes(PANE_LABELS.properties)) {
      setWorkTab('panes');
      setPanelLayout(before);
    } else {
      setInspectorTab('layers');
    }
  };
  /** Shared by the tab menu and View › Panel layout. */
  const panelLayoutMenuItems = (): PlanMenuEntry[] => {
    const props = groupOf(panelLayout, 'properties');
    const layers = groupOf(panelLayout, 'layers');
    const layersAlone = !!layers && groupAt(panelLayout, layers)!.panes.length === 1;
    const beside = !!props && !!layers && layersAlone && layers.col === props.col + 1 && panelLayout.columns[layers.col].length === 1;
    const below = !!props && !!layers && layersAlone && layers.col === props.col && layers.row === props.row + 1;
    return [
      {
        id: 'layers-under-properties',
        label: 'Show Layers under Properties',
        checked: panelLayout.layersUnderProperties,
        onSelect: () => setPanelLayout((layout) => setLayersUnderProperties(layout, !layout.layersUnderProperties)),
      },
      {
        id: 'layers-beside-properties',
        label: 'Put Layers beside Properties',
        checked: beside,
        disabled: beside || !props || !canDropPane(panelLayout, 'layers', sideTarget(props, 'right')),
        onSelect: () => dockLayersBy('right'),
      },
      {
        id: 'layers-below-properties',
        label: 'Put Layers below Properties',
        checked: below,
        disabled: below || !props || !canDropPane(panelLayout, 'layers', sideTarget(props, 'bottom')),
        onSelect: () => dockLayersBy('bottom'),
      },
      {
        id: 'reset-panel-layout',
        label: 'Reset panel layout',
        disabled: isDefaultPanelLayout(panelLayout) && dockWidth === DOCK_WIDTH,
        onSelect: () => runCommand('view.panels-reset'),
      },
    ];
  };
  const renderPaneGroup = (group: PanelGroup, col: number, row: number, number: number, many: boolean, stepBlock: ReactNode): ReactNode => {
    const at = { col, row };
    const joinHere: PaneDropTarget = { kind: 'tab', col, row };
    const attachedHere = attachedLayersAt?.col === col && attachedLayersAt.row === row;
    const ownSlots = group.panes.filter((pane) => !(pane === 'layers' && attachedLayersAt));
    const isJoinTarget = sameDrop(paneDrop, joinHere);
    // The step has the whole block to itself; the other panels wait behind their tabs.
    const onStep = workTab === 'step';
    const first = col === 0 && row === 0;
    const dropIndex = paneDrop?.kind === 'tab' && paneDrop.col === col && paneDrop.row === row ? paneDrop.index : undefined;
    return (
      <section
        key={group.panes.join('+')}
        hidden={onStep && !first}
        className={`dock-group${isJoinTarget ? ' is-drop-target' : ''}`}
        aria-label={`${groupName(group)} panel`}
        onDragOver={(event) => offerDrop(event, joinHere)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaneDrop(null);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dropPane(joinHere);
        }}
      >
        <nav
          className="inspector-tabs"
          aria-label={many ? `Plan inspector, panel group ${number}` : 'Plan inspector'}
          onDragOver={(event) => offerDrop(event, { kind: 'tab', col, row, index: tabDropIndex(event) })}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            dropPane({ kind: 'tab', col, row, index: tabDropIndex(event) });
          }}
        >
          {first && (
            <button
              type="button"
              data-step-tab={activeStep}
              className={onStep ? 'active' : ''}
              aria-current={onStep ? 'page' : undefined}
              onClick={() => goToStep(activeStep)}
            >
              <span>{stepTitle}</span>
            </button>
          )}
          {/* While Layers sits under Properties it is not a tab as well. */}
          {(onStep && first ? allGroups(panelLayout).flatMap((g) => g.panes) : group.panes).filter((pane) => !(pane === 'layers' && (onStep ? attachedLayersAt : attachedHere))).map((pane, ti, shownPanes) => (
            <button
              key={pane}
              type="button"
              data-pane-tab={pane}
              className={`${!onStep && group.active === pane ? 'active' : ''}${dropIndex === ti ? ' is-drop-before' : ''}${
                dropIndex === shownPanes.length && ti === shownPanes.length - 1 ? ' is-drop-after' : ''
              }${draggingPane === pane ? ' is-dragging' : ''}`}
              draggable
              title="Drag to put it beside, above or below · right-click for layout"
              onDragStart={(event) => {
                event.dataTransfer.setData(PANE_DRAG_TYPE, pane);
                event.dataTransfer.effectAllowed = 'move';
                // Changing the DOM inside dragstart cancels the drag in
                // Chromium, so the drop zones appear a tick later.
                window.setTimeout(() => setDraggingPane(pane), 0);
              }}
              onDragEnd={() => {
                setDraggingPane(null);
                setPaneDrop(null);
              }}
              onClick={() => {
                paneByHand.current = true;
                setInspectorTab(pane);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setPaneMenu({ pane, at: { x: event.clientX, y: event.clientY }, anchor: event.currentTarget });
              }}
              aria-current={!onStep && group.active === pane ? 'page' : undefined}
            >
              <span className="inspector-tab-icon" aria-hidden>
                {paneIcon(pane)}
              </span>
              <span>{PANE_LABELS[pane]}</span>
            </button>
          ))}
          {!onStep && group.panes.length === 1 && group.panes[0] === 'layers' && (
            <button
              type="button"
              className="dock-attached-action is-close"
              aria-label="Close Layers"
              data-tooltip="Close Layers (the Layers button brings it back)"
              onClick={closeLayers}
            >
              <IconClose size={12} />
            </button>
          )}
        </nav>
        <div className="dock-group-body">
          {onStep && first && stepBlock}
          {ownSlots.map((pane) => (
            <div key={pane} ref={paneSlotRefs[pane]} className="dock-pane" data-pane={pane} hidden={onStep || group.active !== pane} />
          ))}
          {attachedHere && (
            <div hidden={onStep} className={`dock-attached${panelLayout.attachedLayersFolded ? ' is-folded' : ''}`}>
              <div className="dock-attached-head">
                <button
                  type="button"
                  className="dock-attached-fold"
                  aria-expanded={!panelLayout.attachedLayersFolded}
                  onClick={() => setPanelLayout((layout) => setAttachedLayersFolded(layout, !layout.attachedLayersFolded))}
                >
                  <IconChevronDown size={11} />
                  <span>Layers</span>
                </button>
                <button
                  type="button"
                  className="dock-attached-action"
                  aria-label="Put Layers beside Properties"
                  data-tooltip="Put Layers beside Properties"
                  disabled={!canDropPane(panelLayout, 'layers', sideTarget(at, 'right'))}
                  onClick={() => dockLayersBy('right')}
                >
                  <IconSideBySide size={14} />
                </button>
                <button
                  type="button"
                  className="dock-attached-action"
                  aria-label="Stop showing Layers under Properties"
                  data-tooltip="Stop showing Layers here (View › Panel layout brings it back)"
                  onClick={() => setPanelLayout((layout) => setLayersUnderProperties(layout, false))}
                >
                  <IconClose size={12} />
                </button>
              </div>
              <div
                ref={paneSlotRefs.layers}
                className="dock-pane"
                data-pane="layers"
                hidden={panelLayout.attachedLayersFolded}
              />
            </div>
          )}
        </div>
        {draggingPane &&
          DOCK_SIDES.map((side) => {
            const target = sideTarget(at, side);
            if (!canDropPane(panelLayout, draggingPane, target)) return null;
            return (
              <div
                key={side}
                className={`dock-split-zone is-${side}${sameDrop(paneDrop, target) ? ' is-active' : ''}`}
                aria-hidden
                onDragOver={(event) => offerDrop(event, target)}
                onDrop={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  dropPane(target);
                }}
              >
                <span>{DOCK_SIDE_LABELS[side]}</span>
              </div>
            );
          })}
      </section>
    );
  };
  const renderPaneColumns = (stepBlock: ReactNode): ReactNode => {
    const many = allGroups(panelLayout).length > 1;
    let number = 0;
    return (
      <div
        className={`dock-columns${draggingPane ? ' is-dragging-pane' : ''}`}
        data-columns={panelLayout.columns.length}
      >
        {panelLayout.columns.map((column, col) => (
          <div key={column.map((g) => g.panes.join('+')).join('/')} className="dock-column" hidden={workTab === 'step' && col > 0}>
            {column.map((group, row) => renderPaneGroup(group, col, row, ++number, many, stepBlock))}
          </div>
        ))}
      </div>
    );
  };

  const viewMenuItems = (): PlanMenuEntry[] => [
    { id: 'show-heading', heading: 'Show on plan' },
    { id: 'grid', label: 'Grid', shortcut: hint('view.grid'), checked: showGrid, onSelect: () => runCommand('view.grid') },
    { id: 'stack', label: 'Stack markers', checked: showStackPeek, onSelect: () => runCommand('view.stack') },
    { id: 'sight', label: 'Sightline grades on seats', checked: showSightlineMarkers, onSelect: () => runCommand('view.sight') },
    { id: 'cable-mode', label: 'Cable mode', checked: cableMode, onSelect: () => runCommand('view.cable-mode') },
    { id: 'labels-level', label: 'Keep labels level when turned', checked: levelLabels, onSelect: () => runCommand('view.labels-level') },
    { id: 'sep-floors', separator: true },
    { id: 'floors-heading', heading: multiFloor ? `Floors · ${activeFloorName}` : 'Floors' },
    { id: 'floors-manage', label: 'Floors, stairs and elevators…', onSelect: () => runCommand('floors.manage') },
    ...(multiFloor ? [] : [{ id: 'floors-add', label: 'Add a floor', disabled: !doc?.editable, onSelect: () => runCommand('floors.add') }]),
    { id: 'sep-sheet', separator: true },
    { id: 'sheet-heading', heading: 'Sheet' },
    { id: 'sheet-paper', label: 'Paper', checked: paper, onSelect: () => setPaper(true) },
    { id: 'sheet-dark', label: 'Dark', checked: !paper, onSelect: () => setPaper(false) },
    {
      id: 'site-plan',
      label: planBackground ? 'Site plan underlay…' : 'Add a site plan or CAD drawing…',
      checked: !!planBackground?.visible,
      onSelect: () => setBackgroundOpen(true),
    },
    { id: 'sep-zoom', separator: true },
    { id: 'fit', label: 'Zoom to fit', shortcut: hint('view.fit'), onSelect: () => runCommand('view.fit') },
    {
      id: 'turn-view',
      label: 'Turn view',
      disabled: planView !== 'top',
      submenu: [
        { id: 'turn-left', label: 'Turn left 90°', shortcut: hint('view.rotate-left'), onSelect: () => runCommand('view.rotate-left') },
        { id: 'turn-right', label: 'Turn right 90°', shortcut: hint('view.rotate-right'), onSelect: () => runCommand('view.rotate-right') },
        {
          id: 'turn-reset',
          label: 'North up',
          shortcut: hint('view.rotate-reset'),
          disabled: viewRotation === 0,
          onSelect: () => runCommand('view.rotate-reset'),
        },
      ],
    },
    { id: 'sep-chrome', separator: true },
    { id: 'panel-layout', label: 'Panel layout', submenu: panelLayoutMenuItems() },
    { id: 'panels', label: 'Hide panels', shortcut: hint('view.panels'), onSelect: () => runCommand('view.panels') },
    ...(roomApp.state === 'ready'
      ? [{ id: 'present-room-app', label: 'Present in Room App', onSelect: () => runCommand('plan.room-app-open') }]
      : []),
    { id: 'present', label: roomApp.state === 'ready' ? 'Present here' : 'Present', shortcut: hint('view.present'), onSelect: () => runCommand('view.present') },
  ];

  /**
   * The More menu: the file, export and app actions that have no button of
   * their own. Grouped under headings so it reads at a glance; the two
   * entries that both opened Settings are one entry now.
   */
  /**
   * Help: every way to learn VenueDraft behind one button, so the title bar
   * and Home no longer carry Guide, Ask AI, tour and shortcut links side by side.
   */
  const helpMenuItems = (): PlanMenuEntry[] => [
    { id: 'help-learn', heading: 'Learn' },
    { id: 'help-tour', label: 'Take the tour', onSelect: () => void runCommand('guide.open') },
    {
      id: 'help-tools',
      label: 'Tour every tool',
      onSelect: () => {
        setAskOpen(false);
        setGuideTab('tools');
        setGuideOpen(true);
        setGuideSeen(true);
      },
    },
    { id: 'help-shortcuts', label: 'Keyboard shortcuts', shortcut: '?', onSelect: () => void runCommand('help.shortcuts') },
    { id: 'help-whats-new', label: "What's new", onSelect: () => void runCommand('help.whats-new') },
    { id: 'help-sep', separator: true },
    { id: 'help-do', heading: 'Get it done' },
    { id: 'help-search', label: 'Search commands…', shortcut: shortcut('K'), onSelect: () => setCommandPaletteOpen(true) },
    { id: 'help-quick', label: 'Quick actions', onSelect: () => void runCommand('ai.draw') },
    { id: 'help-ai', label: 'Ask AI…', shortcut: hint('ai.ask'), onSelect: () => openAskAi() },
  ];

  const snapMenuItems = (): PlanMenuEntry[] => [
    { id: 'snap-grid', label: 'Grid', shortcut: 'S', checked: snapStep > 0, onSelect: toggleSnap },
    { id: 'snap-objects', label: 'Other items', checked: objectSnap, onSelect: () => setObjectSnap((on) => !on) },
    { id: 'sep-step', separator: true },
    { id: 'step-heading', heading: 'Grid spacing' },
    ...GRID_STEPS[unitSystem].map(([value, label]) => ({
      id: `step-${value}`,
      label,
      checked: sameGridStep(value, snapStep),
      onSelect: () => commitSnapStep(value),
    })),
    ...(snapStep > 0 && !GRID_STEPS[unitSystem].some(([value]) => sameGridStep(value, snapStep))
      ? [{ id: 'step-custom', label: formatLength(snapStep, unitSystem), checked: true }]
      : []),
  ];

  /** The plan's name: everything about the file, and the other plans that are open. */
  const fileMenuItems = (): PlanMenuEntry[] => {
    const onPlan = view === 'plan' && !!doc;
    return [
      ...(onPlan && doc
        ? ([
            { id: 'save', label: 'Save', shortcut: hint('plan.save'), disabled: !doc.editable, onSelect: () => runCommand('plan.save') },
            { id: 'save-as', label: 'Save as…', shortcut: hint('plan.save-as'), onSelect: () => runCommand('plan.save-as') },
            { id: 'rename', label: 'Rename…', onSelect: () => runCommand('plan.rename') },
            { id: 'versions', label: 'Earlier versions…', onSelect: () => runCommand('plan.versions') },
            { id: 'reveal', label: REVEAL_LABEL, onSelect: () => revealPath(doc.path) },
            {
              id: 'export',
              label: 'Export',
              submenu: [
                { id: 'print', label: 'Plan PDF or print…', shortcut: hint('plan.print'), onSelect: () => runCommand('plan.print') },
                { id: 'crew-packet', label: 'Crew packet…', onSelect: () => runCommand('plan.crew-packet') },
                { id: 'pull-sheet-pdf', label: 'Pull sheet PDF…', onSelect: () => runCommand('plan.pull-sheet-pdf') },
                { id: 'dxf', label: 'DXF for CAD…', shortcut: hint('plan.export-dxf'), onSelect: () => runCommand('plan.export-dxf') },
                ...(roomApp.state === 'ready'
                  ? [{ id: 'room-app-open', label: 'Open in Room App', onSelect: () => runCommand('plan.room-app-open') }]
                  : []),
                { id: 'room-app', label: 'Room App…', onSelect: () => runCommand('plan.room-app') },
                { id: 'svg', label: 'SVG…', shortcut: hint('plan.export-svg'), onSelect: () => runCommand('plan.export-svg') },
              ],
            },
            { id: 'paste', label: 'Paste', shortcut: hint('edit.paste'), disabled: !doc.editable, onSelect: () => void pastePlanSelection() },
            { id: 'sep-open', separator: true },
            { id: 'open-heading', heading: planTabs.length > 1 ? 'Open plans' : 'This plan' },
            ...planTabs.map((tab) => {
              const active = tab.path === activePlanPath;
              return {
                id: `tab-${tab.path}`,
                label: `${planTitle(tab.name)}${tab.dirty ? ' · edited' : ''}`,
                checked: active,
                submenu: [
                  ...(active
                    ? []
                    : [
                        { id: 'show', label: 'Show', onSelect: () => void switchPlanTab(tab.path) },
                        {
                          id: 'beside',
                          label: 'Open in its own window',
                          onSelect: () => void putTabBeside(tab.path),
                        },
                      ]),
                  { id: 'close', label: 'Close', onSelect: () => void closePlanTab(tab.path) },
                ],
              };
            }),
            { id: 'close', label: 'Close plan', onSelect: () => runCommand('plan.close') },
            { id: 'sep-file', separator: true },
          ] as PlanMenuEntry[])
        : []),
      ...(view === 'gear'
        ? ([
            { id: 'gear-save-as', label: 'Save list as…', shortcut: hint('plan.save-as'), disabled: !gear, onSelect: () => void saveGear(true) },
            { id: 'gear-pdf', label: 'List as PDF…', shortcut: hint('plan.print'), disabled: !gear, onSelect: () => void exportGear('pdf') },
            { id: 'gear-csv', label: 'List as CSV…', disabled: !gear, onSelect: () => void exportGear('csv') },
            { id: 'sep-gear', separator: true },
            { id: 'gear-new', label: 'New gear list', onSelect: () => void newGear() },
            { id: 'gear-open', label: 'Open gear list…', onSelect: () => void openGear() },
            { id: 'gear-import', label: 'Import gear list PDF…', disabled: busy, onSelect: () => void importGear() },
            { id: 'sep-gear-plan', separator: true },
          ] as PlanMenuEntry[])
        : []),
      { id: 'new', label: 'New plan…', shortcut: hint('plan.new'), disabled: busy, onSelect: () => runCommand('plan.new') },
      { id: 'open', label: 'Open…', shortcut: hint('plan.open'), disabled: busy, onSelect: () => runCommand('plan.open') },
      { id: 'recent', label: 'Recent plans…', disabled: busy, onSelect: () => setOpenPlanChooserOpen(true) },
      { id: 'open-folder', label: 'Open folder…', shortcut: hint('plan.open-folder'), disabled: busy, onSelect: () => openFolder() },
      { id: 'import-pdf', label: 'Build from a PDF…', disabled: busy, onSelect: () => runCommand('plan.import-pdf') },
      { id: 'open-beside', label: 'Open beside this one…', shortcut: hint('window.open-beside'), disabled: busy, onSelect: () => runCommand('window.open-beside') },
      ...(onPlan
        ? ([
            { id: 'sep-tidy', separator: true },
            { id: 'templates', label: 'Templates…', onSelect: () => runCommand('plan.templates') },
            { id: 'fix-show', label: 'Fix this show', disabled: !doc?.editable, onSelect: () => runCommand('plan.fix-show') },
            { id: 'reload-gear', label: 'Reload gear', onSelect: () => runCommand('plan.reload-gear') },
          ] as PlanMenuEntry[])
        : []),
    ];
  };

  /** The + beside the plans: another plan, here or next to this one. */
  const openMenuItems = (): PlanMenuEntry[] => [
    { id: 'new', label: 'New plan…', shortcut: hint('plan.new'), disabled: busy, onSelect: () => runCommand('plan.new') },
    { id: 'open', label: 'Open…', shortcut: hint('plan.open'), disabled: busy, onSelect: () => runCommand('plan.open') },
    { id: 'recent', label: 'Recent plans…', disabled: busy, onSelect: () => setOpenPlanChooserOpen(true) },
    { id: 'sep-beside', separator: true },
    { id: 'beside-heading', heading: 'Side by side' },
    { id: 'open-beside', label: 'Open next to this one…', shortcut: hint('window.open-beside'), disabled: busy, onSelect: () => runCommand('window.open-beside') },
    { id: 'new-beside', label: 'New plan next to this one', shortcut: hint('window.new-beside'), disabled: busy, onSelect: () => runCommand('window.new-beside') },
  ];

  /** Three or more tabs: which one goes next to the plan showing. */
  const besideMenuItems = (): PlanMenuEntry[] => [
    { id: 'beside-heading', heading: 'Show next to this plan' },
    ...planTabs
      .filter((tab) => tab.path !== activePlanPath)
      .map((tab) => ({ id: `beside-${tab.path}`, label: planTitle(tab.name), onSelect: () => void putTabBeside(tab.path) })),
  ];

  const tabMenuItems = (path?: string): PlanMenuEntry[] => {
    const tab = planTabs.find((entry) => entry.path === path);
    if (!tab) return [];
    return [
      ...(tab.path === activePlanPath ? [] : [{ id: 'show', label: 'Show', onSelect: () => void switchPlanTab(tab.path) }]),
      { id: 'beside', label: 'Move to its own window', disabled: planTabs.length < 2, onSelect: () => void putTabBeside(tab.path) },
      { id: 'rename', label: 'Rename…', onSelect: () => askRename(tab.path, tab.name) },
      { id: 'reveal', label: REVEAL_LABEL, onSelect: () => revealPath(tab.path) },
      ...(planTabs.length > 1
        ? [
            { id: 'move-left', label: 'Move left', shortcut: tab.path === activePlanPath ? hint('plan.move-tab-left') : undefined, disabled: planTabs[0]!.path === tab.path, onSelect: () => movePlanTab(tab.path, planTabs.indexOf(tab) - 1) },
            { id: 'move-right', label: 'Move right', shortcut: tab.path === activePlanPath ? hint('plan.move-tab-right') : undefined, disabled: planTabs[planTabs.length - 1]!.path === tab.path, onSelect: () => movePlanTab(tab.path, planTabs.indexOf(tab) + 1) },
          ]
        : []),
      { id: 'sep-close', separator: true },
      { id: 'close', label: 'Close', onSelect: () => void closePlanTab(tab.path) },
    ];
  };

  /** The four squares: the app itself, your AI, and every way to learn it. */
  const appMenuItems = (): PlanMenuEntry[] => [
    { id: 'settings', label: 'Settings…', shortcut: hint('settings.open'), onSelect: () => runCommand('settings.open') },
    { id: 'appearance', label: 'Dark interface', checked: darkMode, shortcut: hint('view.appearance'), onSelect: () => setAppearance(darkMode ? 'light' : 'dark') },
    {
      id: 'connect-ai',
      label: 'Connect your AI…',
      onSelect: () => {
        setSettingsSection('ai');
        setSettingsOpen(true);
      },
    },
    { id: 'sep-learn', separator: true },
    ...helpMenuItems(),
  ];

  const planMenuItems = (menu: {
    plan: { x: number; y: number };
    stack: Array<{ id: number; name: string }>;
  }): PlanMenuEntry[] => {
    if (!doc) return [];
    const editable = !!doc.editable;
    const count = selectedIds.length;
    const many = count > 1;
    const clip = planClipboard;
    const pasteLabel = clip ? `${clip.count} item${clip.count === 1 ? '' : 's'}` : '';
    const entries: PlanMenuEntry[] = [];

    const pasteHere: PlanMenuItem = {
      id: 'paste-here',
      label: 'Paste here',
      disabled: !editable || !clip,
      onSelect: () => {
        void api.pastePlanObjects(menu.plan).then((reply) => {
          applied(reply as { ok: boolean; reason?: string; doc?: Doc; created?: number[] });
          if (reply.ok) showStatus(`Pasted ${reply.text ?? pasteLabel} here`);
        });
      },
    };

    // What the stack picker lists: every item under the pointer, so a chair
    // hidden under a table is one click away (Alt-click cycles the same list).
    const seen = new Map<string, number>();
    const stackItems: PlanMenuEntry[] = menu.stack.map((item) => {
      const prim = doc.scene.primitives.find((p) => (p.selectId || p.nodeId) === item.id);
      const base = (!/^Object \d+$/.test(item.name) && item.name) || prim?.owner || prim?.cls || 'Object';
      // Two pieces of the same kind stacked read as "Chair", "Chair 2".
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return { item, label: n > 1 ? `${base} ${n}` : base };
    }).map(({ item, label }) => ({
      id: `pick-${item.id}`,
      label,
      checked: selectedIds.length === 1 && selectedIds[0] === item.id,
      onSelect: () => {
        setSelectionScope(null);
        setSelectedIds([item.id]);
      },
    }));

    // First on both menus: the request is about what was clicked.
    entries.push(
      {
        id: 'ask-ai',
        label: count === 0 ? 'Ask AI…' : count === 1 ? 'Ask AI about this…' : `Ask AI about these ${count}…`,
        icon: <Sparkle size={13} />,
        shortcut: hint('ai.ask'),
        onSelect: () => openAskAi(),
      },
      { id: 'sep-ask', separator: true },
    );

    if (count === 0) {
      // Empty sheet: paste, selection, view.
      entries.push(
        pasteHere,
        {
          id: 'paste',
          label: 'Paste',
          shortcut: hint('edit.paste'),
          disabled: !editable || !clip,
          onSelect: () => runCommand('edit.paste'),
        },
        { id: 'sep-sel', separator: true },
        { id: 'select-all', label: 'Select all', shortcut: hint('edit.select-all'), onSelect: () => runCommand('edit.select-all') },
        { id: 'undo', label: 'Undo', shortcut: hint('edit.undo'), disabled: !doc.canUndo, onSelect: () => runCommand('edit.undo') },
        { id: 'redo', label: 'Redo', shortcut: hint('edit.redo'), disabled: !doc.canRedo, onSelect: () => runCommand('edit.redo') },
        { id: 'sep-view', separator: true },
        { id: 'fit', label: 'Zoom to fit', shortcut: hint('view.fit'), onSelect: () => runCommand('view.fit') },
        {
          id: 'turn-view',
          label: 'Turn view',
          disabled: planView !== 'top',
          submenu: [
            { id: 'turn-left', label: 'Turn left 90°', shortcut: hint('view.rotate-left'), onSelect: () => runCommand('view.rotate-left') },
            { id: 'turn-right', label: 'Turn right 90°', shortcut: hint('view.rotate-right'), onSelect: () => runCommand('view.rotate-right') },
            {
              id: 'turn-reset',
              label: 'North up',
              shortcut: hint('view.rotate-reset'),
              disabled: viewRotation === 0,
              onSelect: () => runCommand('view.rotate-reset'),
            },
          ],
        },
        { id: 'grid', label: 'Grid', shortcut: hint('view.grid'), checked: showGrid, onSelect: () => runCommand('view.grid') },
        { id: 'snap', label: 'Snap to grid', shortcut: hint('view.snap'), checked: snapStep > 0, onSelect: () => runCommand('view.snap') },
        { id: 'sep-tools', separator: true },
        { id: 'measure', label: 'Measure', shortcut: hint('tool.measure'), onSelect: () => runCommand('tool.measure') },
        {
          id: 'dimension-room',
          label: 'Dimension the room',
          disabled: !editable,
          onSelect: () => void dimensionRoomAutomatically(),
        },
      );
      if (isolationFocusIds != null) {
        entries.push(
          { id: 'sep-solo', separator: true },
          { id: 'exit-solo', label: focusLayerId ? 'Leave layer focus' : 'Show everything', onSelect: () => runCommand(focusLayerId ? 'view.focus-layer-exit' : 'isolation.exit') },
        );
      }
      const hidden = LAYERS.filter((layer) => !visible.has(layer.id)).length;
      if (hidden) {
        entries.push({ id: 'show-all-layers', label: `Show all layers (${hidden} hidden)`, onSelect: () => setAllLayersVisible(true) });
      }
      return entries;
    }

    // Something is selected.
    const selectedPrims = doc.scene.primitives.filter((p) => selectedIds.includes(p.selectId || p.nodeId));
    const disciplines = [...new Set(selectedPrims.map((p) => p.discipline))];
    // Stairs between floors belong to no stage.
    const isStage = selectedPrims.some((p) => /stage|stairs|stair/i.test(p.owner || p.cls || '') && !FLOOR_STAIR_NAME.test(p.owner || ''));
    // Pipe and drape: carry the run on past its free end, or pick up the
    // whole run the section belongs to.
    const drapeRunEntries = (): PlanMenuEntry[] => {
      const ids = new Set(selectedIds);
      if (![...ids].some((id) => selectedPrims.some((p) => (p.selectId || p.nodeId) === id && isDrapeName(p.owner)))) return [];
      const items = collectJointItems(
        doc.scene.primitives.map((p) => ({ type: p.type, pts: p.pts, selectId: p.selectId || p.nodeId, owner: p.owner })),
      );
      const out: PlanMenuEntry[] = [];
      const only = selectedIds.length === 1 ? selectedIds[0]! : null;
      const offset = only != null ? nextSectionOffset(items, only) : null;
      if (offset && only != null) {
        out.push({
          id: 'drape-next',
          label: 'Add next drape section',
          disabled: !editable,
          onSelect: () => {
            void (async () => {
              const reply = (await api.batch('duplicate', [only], offset.dx, offset.dy, offset.mirrorAt ? { mirrorAt: offset.mirrorAt } : undefined)) as {
                ok: boolean;
                reason?: string;
                doc?: Doc;
                created?: number[];
              };
              applied(reply);
              if (reply.ok && reply.created?.[0] != null) {
                setSelectionScope(null);
                setSelectedIds([reply.created[0]]);
              }
            })();
          },
        });
      }
      const run = new Set<number>();
      for (const id of selectedIds) for (const member of connectedRun(items, id)) run.add(member);
      if (run.size > ids.size) {
        out.push({
          id: 'drape-run',
          label: `Select whole run (${run.size} pieces)`,
          onSelect: () => {
            setSelectionScope(null);
            setSelectedIds([...run]);
          },
        });
      }
      return out;
    };
    const centre = (() => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of selectedPrims) {
        for (let i = 0; i + 1 < p.pts.length; i += 2) {
          minX = Math.min(minX, p.pts[i]!);
          maxX = Math.max(maxX, p.pts[i]!);
          minY = Math.min(minY, p.pts[i + 1]!);
          maxY = Math.max(maxY, p.pts[i + 1]!);
        }
      }
      return Number.isFinite(minX) ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } : menu.plan;
    })();

    entries.push(
      { id: 'copy', label: 'Copy', shortcut: hint('edit.copy'), onSelect: () => runCommand('edit.copy') },
      pasteHere,
      {
        id: 'paste-replace',
        label: 'Paste to replace',
        disabled: !editable || !clip,
        onSelect: () => {
          // Delete first, while the selected ids are still the right ones,
          // then drop the clipboard centred where the selection was.
          const ids = [...selectedIds];
          void (async () => {
            const removed = (await api.batch('delete', ids, 0, 0, { withChairs: (clip?.count ?? 0) > 1, withLights: true })) as { ok: boolean; reason?: string; doc?: Doc };
            if (!removed.ok) {
              applied(removed);
              return;
            }
            const reply = await api.pastePlanObjects(centre);
            applied(reply as { ok: boolean; reason?: string; doc?: Doc; created?: number[] });
            if (reply.ok) showStatus(`Replaced ${ids.length} with ${reply.text ?? pasteLabel}`);
          })();
        },
      },
      { id: 'duplicate', label: 'Duplicate', shortcut: hint('edit.duplicate'), disabled: !editable, onSelect: () => runCommand('edit.duplicate') },
      ...drapeRunEntries(),
      { id: 'sep-pick', separator: true },
      ...(stackItems.length > 1
        ? [{ id: 'items-here', label: 'Select item here', submenu: stackItems } satisfies PlanMenuItem]
        : []),
      { id: 'front', label: 'Bring to front', disabled: !editable, onSelect: () => runCommand('edit.bring-to-front') },
      { id: 'back', label: 'Send to back', disabled: !editable, onSelect: () => runCommand('edit.send-to-back') },
      { id: 'sep-structure', separator: true },
      { id: 'group', label: 'Group selection', shortcut: hint('edit.group'), disabled: !editable || !many, onSelect: () => runCommand('edit.group') },
      { id: 'ungroup', label: 'Ungroup', shortcut: hint('edit.ungroup'), disabled: !editable, onSelect: () => runCommand('edit.ungroup') },
    );
    if (many) {
      entries.push({
        id: 'align',
        label: 'Align',
        disabled: !editable,
        submenu: [
          { id: 'align-left', label: 'Align left', onSelect: () => runCommand('edit.align-left') },
          { id: 'align-center', label: 'Align centers', onSelect: () => runCommand('edit.align-center') },
          { id: 'align-right', label: 'Align right', onSelect: () => runCommand('edit.align-right') },
          { id: 'sep-a', separator: true },
          { id: 'align-top', label: 'Align top', onSelect: () => runCommand('edit.align-top') },
          { id: 'align-middle', label: 'Align middles', onSelect: () => runCommand('edit.align-middle') },
          { id: 'align-bottom', label: 'Align bottom', onSelect: () => runCommand('edit.align-bottom') },
          { id: 'sep-d', separator: true },
          { id: 'dist-h', label: 'Space evenly across', disabled: count < 3, onSelect: () => runCommand('edit.distribute-horizontal') },
          { id: 'dist-v', label: 'Space evenly down', disabled: count < 3, onSelect: () => runCommand('edit.distribute-vertical') },
        ],
      });
    } else {
      entries.push({
        id: 'array',
        label: 'Array…',
        disabled: !editable,
        onSelect: () => {
          // The Array bar is already on screen for one selected item; take the
          // user straight to its first field.
          window.requestAnimationFrame(() => {
            // With Properties open the same fields are its "Repeat in rows".
            const bar = document.querySelector<HTMLInputElement>('input[aria-label="Array columns"]');
            const field = bar?.offsetParent ? bar : document.querySelector<HTMLInputElement>('#array-cols');
            const folded = field?.closest<HTMLElement>('.tool-group[data-collapsed="true"]');
            folded?.querySelector<HTMLElement>(':scope > .tool-label')?.click();
            field?.scrollIntoView({ block: 'center' });
            field?.focus();
            field?.select();
          });
        },
      });
    }
    if (isStage) {
      entries.push({ id: 'edit-stage', label: 'Edit stage…', disabled: !editable, onSelect: () => void editStage() });
    }
    if (selectedIds.length === 1 && selection?.nodeId === selectedIds[0] && selection.ledWall) {
      entries.push({ id: 'edit-led', label: 'Edit LED wall…', disabled: !editable, onSelect: editLedWall });
    }
    entries.push(
      { id: 'sep-transform', separator: true },
      { id: 'rotate-left', label: 'Rotate left 90°', shortcut: hint('edit.rotate-ccw'), disabled: !editable, onSelect: () => runCommand('edit.rotate-ccw') },
      { id: 'rotate-right', label: 'Rotate right 90°', shortcut: hint('edit.rotate-cw'), disabled: !editable, onSelect: () => runCommand('edit.rotate-cw') },
      { id: 'flip-h', label: 'Flip horizontal', disabled: !editable, onSelect: () => runCommand('edit.flip-horizontal') },
      { id: 'flip-v', label: 'Flip vertical', disabled: !editable, onSelect: () => runCommand('edit.flip-vertical') },
      { id: 'sep-layer', separator: true },
    );
    if (multiFloor) {
      const here = new Set(floorsInfo.items.filter((it) => selectedIds.includes(it.id)).map((it) => it.floor));
      const only = here.size === 1 ? floorsInfo.floors.find((f) => here.has(f.id)) : undefined;
      entries.push({
        id: 'floor',
        label: only ? `Floor: ${only.name}` : 'Floor',
        disabled: !editable || !here.size,
        submenu: [...floorsInfo.floors].reverse().map((f) => ({
          id: `floor-${f.id}`,
          label: `Move to ${f.name}`,
          checked: here.size === 1 && here.has(f.id),
          onSelect: () => void moveSelectionToFloor(f.id),
        })),
      });
    }
    if (disciplines.length === 1) {
      const layer = LAYERS.find((candidate) => candidate.id === disciplines[0]);
      entries.push({
        id: 'layer',
        label: `Layer: ${layer?.label ?? disciplines[0]}`,
        swatch: layer?.tint,
        submenu: layerSubmenu(disciplines[0]!, { forSelection: true }),
      });
    }
    if (calculatorScreen) {
      entries.push({ id: 'projector', label: 'Add a projector', disabled: !editable, onSelect: () => runCommand('calc.lens') });
    }
    entries.push(
      isolationFocusIds != null
        ? { id: 'exit-solo', label: focusLayerId ? 'Leave layer focus' : 'Show everything', onSelect: () => runCommand(focusLayerId ? 'view.focus-layer-exit' : 'isolation.exit') }
        : {
            id: 'solo',
            label: 'Show only this',
            onSelect: () => {
              setIsolationFocusIds([...selectedIds]);
              showStatus('Showing only this. Press Esc to show everything.', 3500);
            },
          },
      {
        id: 'properties',
        label: 'Properties',
        onSelect: () => {
          enterMode('inspect');
          setInspectorTab('properties');
        },
      },
      { id: 'sep-delete', separator: true },
      {
        id: 'delete',
        label: many ? `Delete ${count} items` : 'Delete',
        shortcut: hint('edit.delete'),
        disabled: !editable,
        danger: true,
        onSelect: () => runCommand('edit.delete'),
      },
      ...(followIds.length
        ? [
            {
              id: 'delete-keep-chairs',
              label: 'Delete table, keep chairs',
              disabled: !editable,
              onSelect: () => void deleteSelection(true),
            } satisfies PlanMenuItem,
          ]
        : []),
    );
    return entries;
  };


  /**
   * The Plan workspace's single dock.
   *
   * Only Plan collapses to one column. Gear and Inventory are real
   * master-detail screens — a list on the left, the selected record on the
   * right — and folding those into one panel would cost the relationship the
   * layout is there to show.
   *
   * `dockOpen` is deliberately an OR over the four panel booleans rather than
   * a fifth piece of state: they are already derived from one mode, so any
   * separate flag could only ever disagree with them.
   */
  const planDock = view === 'plan' && !welcomeMode && !refineRoomOpen;
  /**
   * The agreed layout keeps the library on the left and Properties + Layers on
   * the right at the same time. The mode still decides the left panel; the
   * right panel is its own toggle (the sidebar button and the Properties tool),
   * remembered between launches.
   */
  // Sitting in a seat is a look at the room, so both side panels step aside
  // and come back as they were on standing up.
  const seatFullBleed = seated3d && view === 'plan' && planView === '3d';
  const inspectorShown = !seatFullBleed && (planDock ? inspectorOpen || rightPanel : inspectorOpen);
  const leftShown = planDock && !seatFullBleed && (railOpen || createDialogOpen || toolDockOpen);
  // One home per control: the floating Array and Table seating bars repeat
  // what Properties shows, so they appear only while Properties is closed.
  const quickHudsShown = !inspectorShown || workTab === 'step';
  const dockOpen = planDock && (leftShown || inspectorShown);
  /**
   * Whether the contextual second row has anything to say.
   *
   * The ribbon reserves the row's 42px with bottom padding, so the answer has
   * to be known by the container as well as by the row itself — otherwise the
   * row goes away and leaves its empty band behind.
   */
  const quickbarVisible = textEditingId != null || wallEditLive || selectedIds.length > 0;

  /** The plan runs edge to edge; this is how much the bars and panels cover. */
  // Side-by-side columns stack where they would leave the plan a sliver, and a
  // step has one column, so it takes the width of one.
  const stackColumns = !columnsFit(panelLayout, viewportWidth - (leftShown && chrome === 'normal' ? SHELL_EDGE + SHELL_LEFT : 0));
  const columnsWidth = stackColumns || workTab === 'step' ? COLUMN_WIDTH : inspectorWidthFor(panelLayout);
  // The plan keeps clear of the panels at their full width even while a step
  // shows one column. Selecting an item brings the other columns back, and
  // giving their room up in between slid the plan from under the pointer.
  const reservedWidth = Math.min(
    Math.max(stackColumns ? Math.min(dockWidth, 340) : dockWidth, stackColumns ? COLUMN_WIDTH : inspectorWidthFor(panelLayout)),
    Math.round(viewportWidth * 0.62),
  );
  const rightWidth = Math.min(Math.max(stackColumns ? Math.min(dockWidth, 340) : dockWidth, columnsWidth), Math.round(viewportWidth * 0.62));
  /** One plan needs no tab row: its name is in the bar already. */
  const tabsShown = view === 'plan' && !!doc && planTabs.length > 1 && chrome !== 'present';
  const cableDockShown = cableMode && planDock && chrome === 'normal' && !seatFullBleed;
  /** The Draw panel sits where Settings puts it: left like the others, right, or floating over the plan. */
  const drawSide = toolDockOpen && !railOpen && !createDialogOpen ? toolDockSide : 'left';
  const drawWidth = toolDockCompact ? SHELL_DRAW_COMPACT : SHELL_LEFT;
  const insets = useMemo(
    () =>
      shellInsets({
        dock: cableDockShown ? cableDockHeight : 0,
        tabs: tabsShown,
        clear: chrome === 'present' || (!planDock && !refineRoomOpen),
        leftOpen: leftShown && drawSide === 'left' && chrome === 'normal',
        leftWidth: toolDockOpen && !railOpen && !createDialogOpen ? drawWidth : SHELL_LEFT,
        besideRight: leftShown && drawSide === 'right' && chrome === 'normal' ? drawWidth : 0,
        // Whatever sits on the right now: the block, or a wider panel over it.
        rightWidth:
          chrome !== 'normal'
            ? 0
            : refineRoomOpen
              ? 360
              : Math.max(inspectorShown ? reservedWidth : 0, seatingOpen ? 460 : 0, calculatorOpen ? 420 : 0),
      }),
    [chrome, seatFullBleed, planDock, refineRoomOpen, leftShown, drawSide, drawWidth, toolDockOpen, railOpen, createDialogOpen, inspectorShown, reservedWidth, seatingOpen, calculatorOpen, tabsShown, cableDockShown, cableDockHeight],
  );
  // The card at the top of the plan lies over the top wall. While the pointer
  // works beside or under it the card goes faint, so the wall and the piece in
  // hand can be seen; over one of its own buttons it stays solid.
  useEffect(() => {
    const cards = '.arming, .room-outline-banner[role="status"]';
    const move = (event: PointerEvent) => {
      const onButton = event.target instanceof Element && !!event.target.closest('button, input, a');
      for (const card of document.querySelectorAll(cards)) {
        const box = card.getBoundingClientRect();
        const near =
          !onButton &&
          !card.querySelector('input') &&
          event.clientX > box.left - 24 && event.clientX < box.right + 24 &&
          event.clientY > box.top && event.clientY < box.bottom + 24;
        card.toggleAttribute('data-aside', near);
      }
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  const canvasInsets = view === 'plan' && doc ? insets : NO_INSETS;
  /** The same numbers for CSS, so messages and floating bars sit in the clear part too. */
  const shellVars = {
    '--in-t': `${canvasInsets.top}px`,
    '--in-r': `${canvasInsets.right}px`,
    '--in-b': `${view === 'plan' ? canvasInsets.bottom : 78}px`,
    '--in-l': `${canvasInsets.left}px`,
    '--page-zoom': uiZoom.zoom,
  } as CSSProperties;

  const activeStep: StepId = welcomeMode ? 'plans' : view !== 'plan' ? 'gear' : step;
  const planEdited = !!doc && (doc.dirty || textEditDirty);
  const titleText =
    view === 'gear'
      ? (gear?.lists[gearIndex]?.title ?? 'Gear list')
      : view === 'inventory'
        ? 'Inventory'
        : doc
          ? planTitle(doc.name)
          : 'VenueDraft';

  /** Opens a step: its options under the tiles and its block on the right. */
  const goToStep = (next: StepId) => {
    if (view !== 'plan') showWorkspace('plan');
    if (chrome !== 'normal') setChrome('normal');
    // Let go of what was picked, so the step's own options are the ones showing.
    setSelectedIds([]);
    // A step starts clean: the last step's left panel does not follow along.
    if (next !== step && leftShown) enterMode('canvas');
    if (next === 'cables') {
      setCableMode(true);
      cablesByStep.current = true;
    } else if (cablesByStep.current) {
      cablesByStep.current = false;
      setCableMode(false);
      setActivePatchId(null);
    }
    paneByHand.current = false;
    // The calculators sit over the step's block, so they go with the old step.
    closeOverlay('calculator');
    setStep(next);
    setWorkTab('step');
    setRightPanel(true);
  };
  const pickStep = (next: StepId) => {
    if (!doc) {
      if (next === 'gear') showWorkspace(view === 'plan' ? 'inventory' : 'plan');
      else if (next === 'plans') showWorkspace('plan');
      return;
    }
    // The tile you are on folds its block away, and brings it back.
    if (view === 'plan' && next === step && workTab === 'step' && inspectorShown && (next !== 'cables' || cableMode)) {
      if (calculatorOpen) {
        closeOverlay('calculator');
        return;
      }
      setRightPanel(false);
      if (workspace.mode === 'inspect') runCommand('mode.none');
      return;
    }
    goToStep(next);
  };

  // A plan with no room starts at Room; any other starts at Seating. Save As
  // and Rename give the same plan a new path and leave you where you are.
  useEffect(() => {
    if (!planOpened) return;
    setStep(doc?.hasRoom ? 'seating' : 'room');
    setWorkTab('step');
    paneByHand.current = false;
    // The patch list belongs to the Cables step, and a plan never opens there.
    cablesByStep.current = false;
    setCableMode(false);
    setActivePatchId(null);
    // Table numbers are one plan's own: the next plan starts from 1 again.
    setTableNumberStartDraft('1');
    setTableNumberPrefixDraft('');
    setTableNumberSuffixDraft('');
    setTableNumberPadDraft('2');
    setTableNumberOrder('left-right');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planOpened]);

  // Pick something and its Properties come up; let go and the step returns.
  const picked = selectedIds.length > 0;
  useEffect(() => {
    if (keepStep.current) {
      keepStep.current = false;
      return;
    }
    if (picked) {
      if (openPropertiesOnSelect) setWorkTab((tab) => (tab === 'step' ? 'panes' : tab));
    } else if (!paneByHand.current) setWorkTab('step');
    // selectedIds, not its count: the mark must clear on this very selection.
    // Turning the setting on is not picking something.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, selectedIds]);
  // The Properties tool asks for the panels by name.
  useEffect(() => {
    if (workspace.mode === 'inspect') setWorkTab('panes');
  }, [workspace.mode]);

  /** Room tool: draw the outline when there is none, otherwise edit the walls. */
  const startRoom = () => {
    if (!doc) return;
    if (!doc.hasRoom) {
      enterMode('canvas');
      setAwaitingRoomOutline(true);
      const { refusal } = dispatchTool({ type: 'pick', choice: roomOutlineChoice });
      if (refusal) notify(refusal);
      else showStatus('Click each room corner, then press Enter', 4500);
      return;
    }
    toggleEditWalls();
  };

  /** 3D, ready to pick a chair. The view loads on first use, so wait for it. */
  const sitInSeat = () => {
    setPlanView('3d');
    showStatus('Click a chair to sit in it', 4000);
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (seatControl.current?.ready()) seatControl.current.enter([]);
      else if (Date.now() - started < 15000) return;
      window.clearInterval(timer);
    }, 150);
  };

  const planExtent = doc?.scene.roomExtent;
  const openLeft: 'files' | 'gear' | 'lists' | 'pull' | 'setup' | 'draw' | null = !leftShown
    ? null
    : createDialogOpen
      ? 'setup'
      : toolDockOpen
        ? 'draw'
        : workspace.mode !== 'place'
          ? 'files'
          : equipmentSource === 'inventory'
            ? 'gear'
            : equipmentSource === 'gear'
              ? 'lists'
              : 'pull';
  const stepView = stepContent(
    activeStep,
    {
      editable: !!doc?.editable,
      hasRoom: !!doc?.hasRoom,
      roomSize:
        doc?.hasRoom && planExtent
          ? `${formatLength(planExtent.maxX - planExtent.minX, unitSystem)} × ${formatLength(planExtent.maxY - planExtent.minY, unitSystem)}`
          : null,
      ceiling: roomCeilingHeight > 0 ? formatLength(roomCeilingHeight, unitSystem) : null,
      floors: floorsInfo.floors.length,
      floorName: activeFloorName || null,
      hasBackground: !!planBackground,
      chairs: furnitureCounts.chairs,
      tables: furnitureCounts.tables,
      hasStage: setupState.stage,
      items: (doc?.scene.inventory ?? []).reduce((n, item) => n + item.count, 0),
      gearPieces: gear ? (gear.totals[gearIndex]?.pieces ?? 0) : null,
      inventory: inventory?.total ?? 0,
      missing: missingLibraryItems,
      cables: doc?.cableCount ?? 0,
      checks: planCheck.rows.length,
      checksReady: planCheck.ready,
      shapes: doc?.scene.primitives.length ?? 0,
      fileSize: doc ? formatBytes(doc.byteLength) : '',
      openPlans: planTabs.map((tab) => ({
        path: tab.path,
        title: planTitle(tab.name),
        active: tab.path === activePlanPath,
        dirty: tab.dirty,
      })),
    },
    {
      view,
      panel: openLeft,
      walls: wallsEditArmed,
      outline: isPressed(tool, roomOutlineChoice),
      seating: seatingOpen,
      sightlines: showSightlineMarkers,
      floorsOpen,
      calculator: calculatorOpen,
      cableMode,
      tool: isPressed(tool, powerCableChoice) ? 'power' : isPressed(tool, signalCableChoice) ? 'signal' : null,
    },
    {
      command: (id) => runCommand(id),
      closeCalculator: () => closeOverlay('calculator'),
      hint,
      room: startRoom,
      roomPanel: () => setInspectorTab('room'),
      background: () => setBackgroundOpen(true),
      gearPanel: (which) => {
        if (openLeft === which && view === 'plan') {
          enterMode('canvas');
          return;
        }
        if (view !== 'plan') showWorkspace('plan');
        setEquipmentSource(which === 'gear' ? 'inventory' : which === 'lists' ? 'gear' : 'plan');
        enterMode('place');
        // Typing right away searches; it used to press tool shortcuts.
        if (which === 'gear') setAddSearchFocus((n) => n + 1);
      },
      setup: () => runCommand(workspace.mode === 'setup' ? 'mode.none' : 'mode.setup'),
      files: () => runCommand(openLeft === 'files' ? 'mode.none' : 'mode.browse'),
      cable: (which) => {
        enterMode('canvas');
        const { refusal } = dispatchTool({ type: 'toggle', choice: which === 'power' ? powerCableChoice : signalCableChoice });
        if (refusal) notify(refusal);
      },
      askToFix: () => openAskAi(FIX_PLAN_ASK),
      switchPlan: (path) => void switchPlanTab(path),
      view: (which) => showWorkspace(which),
      sitInSeat,
      howManyFit: () => {
        setSeatingAsk((n) => n + 1);
        runCommand('calc.open');
      },
    },
  );
  const stepTitle = STEPS.find((entry) => entry.id === activeStep)?.label ?? '';

  /**
   * The plan has something drawn on it besides the room itself.
   *
   * Same rule as `landingModeFor`: four walls and nothing else is an empty
   * room, not a drawing. Used to decide whether a first-run offer still has a
   * first run to be part of.
   */
  const planHasDrawnContent = useMemo(
    () => (doc?.scene.primitives ?? []).some((primitive) => isContentLayer(primitive.layer)),
    [doc?.scene.primitives],
  );
  const [dockResizing, setDockResizing] = useState(false);

  /**
   * Drag the dock edge.
   *
   * Pointer capture rather than window listeners: the drag must keep tracking
   * when the cursor crosses onto the canvas, which swallows pointer events of
   * its own while a tool is armed.
   */
  const beginDockResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setDockResizing(true);

    const onMove = (move: PointerEvent) => {
      const next = window.innerWidth - move.clientX;
      setDockWidth(Math.min(DOCK_MAX_WIDTH, Math.max(DOCK_MIN_WIDTH, next)));
    };
    const onUp = () => {
      setDockResizing(false);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  }, []);

  const commandContext = useMemo<CommandContext>(
    () => ({
      hasDoc: !!doc,
      editable: !!doc?.editable,
      workspace: view,
      welcome: welcomeMode,
      shellMode,
      roomApp: roomApp.state === 'ready',
    }),
    [doc, view, welcomeMode, shellMode, roomApp],
  );

  // Tell a Stream Deck which page fits what is on screen: the item page while
  // something is selected, walls while editing the room, view while panning,
  // the number pad while the calculator is open.
  const handOn = isPressed(tool, HAND);
  useEffect(() => {
    api.reportControlContext(
      pickControlContext({
        calculator: calculatorOpen,
        wallEditing: Boolean(wallEditLive),
        selection: selectedIds.length,
        panning: handOn,
      }),
    );
  }, [calculatorOpen, wallEditLive, selectedIds.length, handOn]);

  /**
   * The picked wall's +1″ / −1″ (Push, Length or Curve, as chosen), and
   * stepping the pick between walls. Kept in a ref so the toolbar and the
   * command handler (Stream Deck and Loupedeck buttons) share one copy.
   */
  const wallActionsRef = useRef({ nudge: (_sign: 1 | -1) => {}, step: (_by: 1 | -1) => {} });
  wallActionsRef.current = {
    nudge: (sign) => {
      const index = wallPickIndex ?? wallEdit?.selected;
      const wall = index != null ? wallEdit?.walls.find((entry) => entry.index === index) : null;
      if (index == null || !wall) {
        showStatus('Pick a wall first', 2000);
        return;
      }
      void (async () => {
        let reply;
        if (wallEditGesture === 'length') {
          reply = await api.roomWallLength(index, Math.max(UNITS_PER_INCH, wall.length + sign * UNITS_PER_INCH));
        } else if (wallEditGesture === 'push') {
          reply = await api.roomWallOffset(index, sign * UNITS_PER_INCH);
        } else {
          const dx = wall.endX - wall.startX;
          const dy = wall.endY - wall.startY;
          const chord = Math.hypot(dx, dy) || 1;
          const nx = dy / chord;
          const ny = -dx / chord;
          const bulge = wall.bulge ?? 0;
          const existing = bulge ? (bulge * chord) / 2 : 0;
          const next = existing + sign * UNITS_PER_INCH;
          if (Math.abs(next) < 1) reply = await api.roomCurve(index, 0);
          else {
            reply = await api.roomCurveThrough(index, {
              x: (wall.startX + wall.endX) / 2 + nx * next,
              y: (wall.startY + wall.endY) / 2 + ny * next,
            });
          }
        }
        if (!reply.ok) {
          notify(reply.reason ?? 'That wall could not be changed');
          return;
        }
        if (reply.doc) setDoc(reply.doc as Doc);
        showStatus(`Wall ${index + 1} · ${sign > 0 ? '+' : '−'}1″`);
      })();
    },
    step: (by) => {
      const walls = wallEdit?.walls ?? [];
      if (!walls.length) {
        showStatus('Open Edit room to pick walls', 2000);
        return;
      }
      const current = wallPickIndex ?? wallEdit?.selected ?? walls[0]!.index;
      const at = Math.max(0, walls.findIndex((entry) => entry.index === current));
      const next = walls[(at + by + walls.length) % walls.length]!;
      setWallPickIndex(next.index);
      showStatus(`Wall ${next.index + 1} selected · ${wallEditGesture}`, 2000);
    },
  };

  const runCommand = useCallback(
    (id: CommandId) => {
      if (chrome === 'present' && view === 'plan' && commandChangesPlan(id)) {
        showStatus(PRESENTING, 2500);
        return;
      }
      if (id !== 'palette.open') setLastCommandId(id);
      switch (id) {
        case 'palette.open':
          setCommandPaletteOpen(true);
          return;
        case 'plan.new':
          void openNewPlanDialog();
          return;
        case 'plan.open':
          void openFile();
          return;
        case 'plan.import-pdf':
          setPdfImportOpen(true);
          return;
        case 'plan.open-folder':
          void openFolder();
          return;
        case 'plan.save':
          if (view === 'gear') void saveGear(false);
          else void save(false);
          return;
        case 'plan.save-as':
          if (view === 'gear') void saveGear(true);
          else void save(true);
          return;
        case 'plan.versions':
          if (doc) setVersionsOpen(true);
          return;
        case 'plan.rename':
          if (doc) askRename(doc.path, doc.name);
          return;
        case 'plan.close':
          if (doc) void closePlanTab(doc.path);
          return;
        case 'plan.fix-show':
          if (view === 'plan') void fixShow();
          return;
        case 'plan.print':
          // On the gear list page it is the list that prints, not the plan behind it.
          if (view === 'gear') void exportGear('pdf');
          else setPrintOpen(true);
          return;
        case 'plan.export-dxf':
          if (view === 'plan') void exportDxf();
          return;
        case 'plan.export-svg':
          if (view === 'plan') void exportSvg();
          return;
        case 'plan.crew-packet':
          if (view === 'plan' && doc) openCrewPacket();
          return;
        case 'plan.room-app':
          if (view === 'plan' && doc) setRoomAppOpen(true);
          return;
        case 'plan.room-app-open':
          if (view === 'plan' && doc) void openInRoomAppRef.current();
          return;
        case 'plan.pull-sheet-pdf':
          if (view === 'plan' && doc) void savePullSheetPdf();
          return;
        case 'plan.templates':
          openTemplates();
          return;
        case 'workspace.plan':
          setPlanFolderWorkspaceOpen(false);
          setView('plan');
          return;
        case 'workspace.gear':
          setPlanFolderWorkspaceOpen(false);
          setView('gear');
          return;
        case 'workspace.inventory':
          setPlanFolderWorkspaceOpen(false);
          setView('inventory');
          return;
        case 'mode.browse':
          setShellMode('browse');
          return;
        case 'mode.place':
          setShellMode('place');
          setAddSearchFocus((n) => n + 1);
          return;
        case 'mode.inspect':
          setShellMode('inspect');
          return;
        case 'mode.setup':
          setShellMode('setup');
          return;
        case 'mode.draw':
          setShellMode('draw');
          return;
        case 'mode.none':
          setShellMode('none');
          return;
        case 'view.fit':
          // Front and Side have a zoom of their own; the plan behind keeps its place.
          if (planView === 'front' || planView === 'side') setElevationFit((t) => t + 1);
          else setFitToken((t) => t + 1);
          return;
        case 'view.zoom-selection':
          if (!selectedIds.length || !jumpToItems(selectedIds)) {
            showStatus('Select something first, then Go to selection', 2600);
          }
          return;
        case 'view.zoom-in':
          setZoomRequest((r) => ({ factor: 1.3, n: r.n + 1 }));
          return;
        case 'view.zoom-out':
          setZoomRequest((r) => ({ factor: 1 / 1.3, n: r.n + 1 }));
          return;
        case 'wall.push':
        case 'wall.length':
        case 'wall.curve': {
          const gesture = id === 'wall.push' ? 'push' : id === 'wall.length' ? 'length' : 'curve';
          setWallEditGesture(gesture);
          showStatus(`Wall editing: ${gesture}`, 1600);
          return;
        }
        case 'wall.nudge-out':
          wallActionsRef.current.nudge(1);
          return;
        case 'wall.nudge-in':
          wallActionsRef.current.nudge(-1);
          return;
        case 'wall.next':
          wallActionsRef.current.step(1);
          return;
        case 'wall.previous':
          wallActionsRef.current.step(-1);
          return;
        case 'view.rotate-left':
          announceTurn(turnView(-90, 'by'));
          return;
        case 'view.rotate-right':
          announceTurn(turnView(90, 'by'));
          return;
        case 'view.rotate-reset':
          announceTurn(turnView(0));
          return;
        case 'view.appearance':
          setAppearance(darkMode ? 'light' : 'dark');
          return;
        case 'view.labels-level':
          showStatus(
            levelLabels
              ? 'Labels turn with the plan when the view turns'
              : 'Labels stay level when the view turns',
            2500,
          );
          toggleLevelLabels();
          return;
        case 'view.grid':
          void toggleGrid();
          return;
        case 'view.stack': {
          const next = !showStackPeek;
          setShowStackPeek(next);
          void api.settingsPatch({ drawing: { showStackPeek: next } }).catch(() => undefined);
          return;
        }
        case 'view.cable-mode': {
          const next = !cableMode;
          setCableMode(next);
          if (!next) setActivePatchId(null);
          showStatus(next ? 'Cable mode' : 'Cable mode off', 2200);
          return;
        }
        case 'view.sight': {
          const next = !showSightlineMarkers;
          setShowSightlineMarkers(next);
          void api.settingsPatch({ drawing: { showSightlineMarkers: next } }).catch(() => undefined);
          return;
        }
        case 'view.top':
          setPlanView('top');
          showStatus('Top view', 2200);
          return;
        case 'view.front':
          setPlanView('front');
          showStatus('Front elevation', 2200);
          return;
        case 'view.side':
          setPlanView('side');
          showStatus('Side elevation', 2200);
          return;
        case 'view.3d':
          setPlanView('3d');
          showStatus('3D view · drag to orbit, double-click to fit', 2600);
          return;
        case 'view.panels':
          setChrome((current) => (current === 'normal' ? 'hidden' : 'normal'));
          return;
        case 'view.present':
          // Presenting is for looking, so an item on the pointer is put down first.
          if (chrome !== 'present' && tool.tool.kind === 'stamp') finishPlacement();
          setChrome((current) => (current === 'present' ? 'normal' : 'present'));
          return;
        case 'view.panels-reset':
          setPanelLayout((layout) => resetPanelLayout(layout));
          setDockWidth(DOCK_WIDTH);
          setRightPanel(true);
          showStatus('Panel layout reset', 2200);
          return;
        case 'view.focus-layer-exit':
          setIsolationFocusIds(null);
          setFocusLayerId(null);
          return;
        case 'isolation.exit':
          if (isolationFocusIds != null) {
            setIsolationFocusIds(null);
            showStatus('Showing everything');
          }
          return;
        case 'seating.variant-save':
          saveSeatingLayoutVariant();
          return;
        case 'tool.select':
          dispatchTool({ type: 'pick', choice: SELECT });
          return;
        case 'tool.hand':
          dispatchTool({ type: 'toggle', choice: HAND });
          return;
        case 'tool.line':
        case 'tool.rect':
        case 'tool.ellipse': {
          const { refusal } = dispatchTool({ type: 'toggle', choice: drawChoice(id.slice('tool.'.length) as 'line' | 'rect' | 'ellipse') });
          if (refusal) notify(refusal);
          return;
        }
        case 'tool.text':
          activateTextTool();
          return;
        case 'tool.measure':
          toggleMeasure();
          return;
        case 'tool.dimension':
          toggleDimension();
          return;
        case 'room.edit':
          openRoomEditWorkspace('room');
          return;
        case 'room.walls':
          toggleEditWalls();
          return;
        case 'room.outline':
          dispatchTool({ type: 'pick', choice: roomOutlineChoice });
          return;
        case 'seating.planner':
          openOverlay('seating');
          return;
        case 'stage.build':
          setBuildStageOpen(true);
          return;
        case 'led.build':
          setBuildLedWallOpen(true);
          return;
        case 'insert.open':
          setShellMode('place');
          setEquipmentSource('inventory');
          setAddCategory('all');
          setAddSearchFocus((n) => n + 1);
          return;
        case 'shape.wizard':
          setShapeWizardSeed(null);
          setShapeWizardOpen(true);
          return;
        case 'calc.open':
          openOverlay('calculator');
          closeOverlay('seating');
          return;
        case 'calc.lens':
          setLensAsk((n) => n + 1);
          openOverlay('calculator');
          closeOverlay('seating');
          return;
        case 'calc.pop-out':
          popOutCalculator();
          return;
        case 'calc.quick':
          // A button on a Stream Deck or Loupedeck: the calculator over the
          // plan when one is showing, otherwise its own small window.
          if (doc && view === 'plan') {
            openOverlay('calculator');
            closeOverlay('seating');
          } else {
            popOutCalculator();
          }
          return;
        case 'inventory.new-item':
          setPlanFolderWorkspaceOpen(false);
          setView('inventory');
          setNewAssetRequest((n) => n + 1);
          return;
        case 'window.open-beside':
          void openPlanBeside('open');
          return;
        case 'window.new-beside':
          void openPlanBeside('new');
          return;
        case 'plan.next-tab':
          stepPlanTab(1);
          return;
        case 'plan.previous-tab':
          stepPlanTab(-1);
          return;
        case 'plan.move-tab-left':
          shiftPlanTab(-1);
          return;
        case 'plan.move-tab-right':
          shiftPlanTab(1);
          return;
        case 'window.join':
          void api.joinWindows().then((reply) => {
            if (!reply.ok) notify('Only one plan window is open.');
          });
          return;
        case 'window.next':
          void focusOtherPlanWindow();
          return;
        case 'plan.reload-gear':
          void reloadGear();
          return;
        case 'settings.open':
          setSettingsOpen(true);
          return;
        case 'help.shortcuts':
          setShortcutsOpen(true);
          return;
        case 'help.whats-new':
          setChangelogOpen(true);
          return;
        case 'guide.open':
          setAskOpen(false);
          setGuideTab('quick');
          setGuideOpen(true);
          setGuideSeen(true);
          return;
        case 'ai.ask':
          setGuideOpen(false);
          setAskOpen((open) => !open);
          return;
        case 'ai.draw':
          setAskOpen(false);
          setGuideTab('ai');
          setGuideOpen(true);
          setGuideSeen(true);
          return;
        case 'edit.undo':
          // The plan is out of sight on the other pages, so it is left alone there.
          if (view === 'gear') void stepGear('undo');
          else if (view === 'plan') void undo();
          return;
        case 'edit.redo':
          if (view === 'gear') void stepGear('redo');
          else if (view === 'plan') void redo();
          return;
        case 'edit.cut':
          void cutPlanSelection();
          return;
        case 'edit.select-all':
          selectAll();
          return;
        case 'edit.duplicate':
          void duplicateSelection();
          return;
        case 'edit.delete':
          void deleteSelection();
          return;
        case 'edit.group':
          void groupPlanSelection();
          return;
        case 'edit.ungroup':
          void ungroupPlanSelection();
          return;
        case 'edit.copy':
          void copyPlanSelection();
          return;
        case 'edit.paste':
          void pastePlanSelection();
          return;
        case 'edit.rotate-cw':
          void rotateSelection(90);
          return;
        case 'edit.rotate-15':
          void rotateSelection(15);
          return;
        case 'edit.rotate-ccw-15':
          void rotateSelection(-15);
          return;
        case 'edit.rotate-ccw':
          void rotateSelection(-90);
          return;
        case 'edit.flip-horizontal':
          void flipSelection('horizontal');
          return;
        case 'edit.flip-vertical':
          void flipSelection('vertical');
          return;
        case 'edit.align-left':
        case 'edit.align-center':
        case 'edit.align-right':
        case 'edit.align-top':
        case 'edit.align-middle':
        case 'edit.align-bottom':
        case 'edit.distribute-horizontal':
        case 'edit.distribute-vertical':
          // The command id and the arrange mode are the same word after the
          // prefix, so there is nothing to keep in step by hand.
          void arrangeSelection(id.slice('edit.'.length) as Parameters<typeof arrangeSelection>[0]);
          return;
        case 'edit.bring-to-front':
          void reorderSelection('bring-to-front');
          return;
        case 'edit.send-to-back':
          void reorderSelection('send-to-back');
          return;
        case 'plan.dimension-room':
          void dimensionRoomAutomatically();
          return;
        case 'plan.dimension-room-corners':
          void dimensionRoomAutomatically({ corners: true });
          return;
        case 'view.layers-show-all':
          setAllLayersVisible(true);
          return;
        case 'view.layers-hide-all':
          setAllLayersVisible(false);
          return;
        case 'view.snap':
          toggleSnap();
          return;
        case 'floors.add':
          void editFloor({ op: 'add' });
          return;
        case 'floors.manage':
          if (planView !== 'top' && planView !== '3d') setPlanView('top');
          setFloorsOpen(true);
          return;
        case 'floors.up':
          stepFloor(1);
          return;
        case 'floors.down':
          stepFloor(-1);
          return;
        case 'floors.add-stairs':
          void addFloorLink('stair');
          return;
        case 'floors.add-elevator':
          void addFloorLink('elevator');
          return;
        default:
          return;
      }
    },
    [
      turnView,
      announceTurn,
      levelLabels,
      toggleLevelLabels,
      openFile,
      openFolder,
      openNewPlanDialog,
      save,
      saveGear,
      exportGear,
      exportDxf,
      exportSvg,
      view,
      setShellMode,
      toggleGrid,
      showStackPeek,
      showSightlineMarkers,
      dispatchTool,
      activateTextTool,
      toggleMeasure,
      toggleDimension,
      openRoomEditWorkspace,
      toggleEditWalls,
      selectAll,
      undo,
      redo,
      duplicateSelection,
      deleteSelection,
      groupPlanSelection,
      ungroupPlanSelection,
      copyPlanSelection,
      pastePlanSelection,
      rotateSelection,
      flipSelection,
      arrangeSelection,
      reorderSelection,
      dimensionRoomAutomatically,
      setAllLayersVisible,
      toggleSnap,
      saveSeatingLayoutVariant,
      isolationFocusIds,
      showStatus,
      doc,
      openOverlay,
      closeOverlay,
      popOutCalculator,
      reloadGear,
      darkMode,
      editFloor,
      multiFloor,
      planView,
      stepFloor,
      shiftPlanTab,
      addFloorLink,
      selectedIds,
      jumpToItems,
      chrome,
      tool.tool.kind,
      finishPlacement,
    ],
  );
  runCommandRef.current = runCommand;

  const guideContext = useMemo<GuideContext>(
    () => ({
      hasDoc: !!doc,
      editable: !!doc?.editable,
      hasRoom: !!doc?.hasRoom,
      revision: doc?.revision ?? 0,
      lastCommandId,
      planPath: doc?.path,
      drawn: guideOpen && doc ? guideDrawn(doc.scene.primitives) : undefined,
    }),
    [doc, guideOpen, lastCommandId],
  );

  const assistant = useAssistant(doc?.revision ?? 0);
  const askSituation: AskSituation = {
    hasDoc: !!doc,
    hasRoom: !!doc?.hasRoom,
    chairs: furnitureCounts.chairs,
    selected: view === 'plan' ? selectedIds.length : 0,
    warnings: spaceWarnings.length,
  };
  /** Opens the panel with a request ready to edit; nothing is sent. */
  const openAskAi = (text?: string) => {
    if (text) setAskDraft(text);
    setGuideOpen(false);
    setAskOpen(true);
  };
  const sendAsk = async (text: string): Promise<AskReply> => {
    const reply = (await api.agentAsk(assistant.app?.id ?? null, text, askSituation.selected)) as AskReply;
    if (reply.ok) setAskDraft('');
    return reply;
  };
  /**
   * A request typed somewhere else (Home, search). Goes straight to the AI app
   * when one is connected; otherwise the panel opens to connect one, holding
   * the request.
   */
  const askFrom = (text: string) => {
    if (!assistant.app) {
      openAskAi(text);
      return;
    }
    const target = shortAppName(assistant.app);
    void sendAsk(text).then((reply) => {
      if (!reply.ok) notify(reply.reason ?? 'That did not work. Try again.');
      else showStatus(reply.how === 'opened' ? `Ready in ${target}. Press send there.` : `Copied. Paste it into ${target}.`, 6000);
    });
  };
  const askBox = (
    <AskBox
      askName={assistant.app ? shortAppName(assistant.app) : 'your AI'}
      working={assistant.working}
      askOpen={askOpen}
      shortcutSearch={shortcut('K')}
      shortcutAsk={shortcut('J')}
      onSearch={() => {
        setAskOpen(false);
        setCommandPaletteOpen(true);
      }}
      onAsk={() => (askOpen ? setAskOpen(false) : openAskAi())}
    />
  );
  const undoAssistantRun = () => {
    void api.agentUndoRun().then((raw) => {
      const reply = raw as { undone: number; doc: Doc } | null;
      if (!reply) {
        notify('Nothing to undo: the plan changed since.');
        return;
      }
      setDoc(reply.doc);
      setSelectedIds([]);
      setSelection(null);
      showStatus(`Undid ${reply.undone} ${reply.undone === 1 ? 'change' : 'changes'}`, 3000);
    });
  };

  const commandCatalog = useMemo<RunnableCommand[]>(
    () =>
      COMMAND_CATALOG.map((def) => ({
        ...def,
        run: () => runCommand(def.id),
      })),
    [runCommand],
  );

  useEffect(() => {
    return api.onCommandRun(({ id, requestId }) => {
      if (!isCommandId(id)) {
        api.replyCommandRun({ requestId, ok: false, reason: `Unknown command: ${id}` });
        return;
      }
      try {
        runCommand(id);
        if (chrome === 'present' && view === 'plan' && commandChangesPlan(id)) {
          api.replyCommandRun({ requestId, ok: false, id, reason: 'The plan is being presented, so commands do not change it. Leave Present first (set_view present false).' });
          return;
        }
        api.replyCommandRun({ requestId, ok: true, id });
      } catch (error) {
        api.replyCommandRun({
          requestId,
          ok: false,
          id,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    });
  }, [runCommand, chrome, view]);

  // The user's own AI assistant asked to read or build from a PDF floor plan.
  // The page has to be drawn to be read, so the window does it and answers.
  useEffect(() => {
    return api.onPdfAgentRequest((request) => {
      void (async () => {
        try {
          const reply = await runPdfAgentRequest(request, api as never);
          if (reply.ok && reply.doc) {
            if (reply.newPlan) adopt(reply.doc as Doc, 'canvas');
            else setDoc(reply.doc as Doc);
          }
          await api.pdfAgentReply(request.id, { ok: reply.ok, reason: reply.reason, result: reply.result, imagePng: reply.imagePng });
        } catch (error) {
          await api.pdfAgentReply(request.id, {
            ok: false,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      })();
    });
  }, [adopt]);

  // The user's own AI assistant asked about, or changed, something that lives in
  // the window rather than the file: layers shown/locked/printed, single items
  // hidden or locked, the selection, the view, and the drawing as the sheet
  // shows it. Read through a ref so the answer is always about the window as
  // it is now, not as it was when this listener was installed.
  const agentUiRef = useRef<(op: string, args: Record<string, unknown>) => Promise<unknown>>(async () => null);
  agentUiRef.current = async (op, args) => {
    const scene = doc?.scene;
    const countOn = (layerId: string) =>
      scene ? new Set(scene.primitives.filter((p) => p.discipline === layerId).map((p) => p.selectId)).size : 0;
    const bool = (value: unknown): boolean | undefined => (typeof value === 'boolean' ? value : undefined);
    const idsOf = (value: unknown): number[] =>
      Array.isArray(value) ? value.map(Number).filter((id) => Number.isSafeInteger(id)) : [];
    const turnTo = (set: Set<string>, id: string, on: boolean | undefined) => {
      if (on === undefined) return set;
      const next = new Set(set);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    };
    switch (op) {
      case 'layers.get':
        return {
          layers: LAYERS.map((layer) => ({
            id: layer.id,
            name: layer.label,
            about: layer.description,
            objects: countOn(layer.id),
            visible: visible.has(layer.id),
            locked: lockedLayers.has(layer.id),
            printed: !unprintedLayers.has(layer.id),
          })),
          hiddenObjects: [...hiddenObjectIds],
          lockedObjects: [...lockedObjectIds],
        };
      case 'layers.set': {
        const id = String(args.layer ?? '');
        if (id === 'all') {
          if (bool(args.visible) !== undefined) setAllLayersVisible(Boolean(args.visible));
          if (bool(args.locked) !== undefined) setLockedLayers(args.locked ? new Set(LAYERS.map((l) => l.id)) : new Set());
          if (bool(args.printed) !== undefined) setUnprintedLayers(args.printed ? new Set() : new Set(LAYERS.map((l) => l.id)));
          return { layer: 'all' };
        }
        const layer = LAYERS.find((candidate) => candidate.id === id || candidate.label.toLowerCase() === id.toLowerCase());
        if (!layer) throw new Error(`no layer "${id}"; layers are ${LAYERS.map((l) => l.id).join(', ')}`);
        if (args.only === true) setVisible(new Set([layer.id]));
        else setVisible((current) => turnTo(current, layer.id, bool(args.visible)));
        setLockedLayers((current) => turnTo(current, layer.id, bool(args.locked)));
        const printed = bool(args.printed);
        setUnprintedLayers((current) => turnTo(current, layer.id, printed === undefined ? undefined : !printed));
        if (args.visible === false || args.locked === true || args.only === true) setSelectedIds([]);
        return { layer: layer.id };
      }
      case 'objects.state': {
        const ids = idsOf(args.ids);
        const apply = (current: Set<number>, on: boolean | undefined) => {
          if (on === undefined) return current;
          const next = new Set(current);
          for (const id of ids) {
            if (on) next.add(id);
            else next.delete(id);
          }
          return next;
        };
        setHiddenObjectIds((current) => apply(current, bool(args.hidden)));
        setLockedObjectIds((current) => apply(current, bool(args.locked)));
        if (args.hidden === true) setSelectedIds((current) => current.filter((id) => !ids.includes(id)));
        return { ids };
      }
      case 'selection.get':
        return { ids: selectedIds };
      case 'inventory.refresh':
        // An assistant edited the company inventory; show it.
        setInventoryVersion((v) => v + 1);
        return { ok: true };
      case 'cable.show': {
        setCableMode(true);
        if (planView !== 'top') setPlanView('top');
        return { ok: true };
      }
      case 'selection.set': {
        const ids = idsOf(args.ids);
        setSelectionScope(null);
        setSelectedIds(ids);
        const framed = args.zoom === true && ids.length > 0 ? jumpToItems(ids) : false;
        return { ids, framed };
      }
      case 'view.set': {
        const mode = args.mode;
        const nextMode =
          mode === 'top' || mode === 'front' || mode === 'side' || mode === '3d' ? (mode as PlanViewMode) : planView;
        if (nextMode !== planView) setPlanView(nextMode);
        const nextChrome = typeof args.present === 'boolean' ? (args.present ? 'present' : 'normal') : chrome;
        if (nextChrome !== chrome) setChrome(nextChrome);
        if (args.fit === true) {
          if (nextMode === 'front' || nextMode === 'side') setElevationFit((t) => t + 1);
          else setFitToken((t) => t + 1);
        }
        if (typeof args.rotationDeg === 'number' && Number.isFinite(args.rotationDeg)) {
          announceTurn(turnView(args.rotationDeg));
        }
        let graphics = graphicsSnapshot();
        if (args.graphics != null) {
          if (!isGraphicsSetting(args.graphics)) throw new Error('graphics must be "auto", "high" or "fast"');
          setGraphicsSetting(args.graphics);
          graphics = args.graphics;
        }
        const graphicsInfo = { graphics, graphicsNow: graphicsQuality(graphics), graphicsChip: graphicsChipName() || undefined };
        if (args.interfaceSize != null) {
          const want = args.interfaceSize === 'auto' ? 'auto' : Number(args.interfaceSize);
          if (want !== 'auto' && ![90, 100, 110, 125, 140].includes(want)) {
            throw new Error('interfaceSize must be "auto", 90, 100, 110, 125 or 140');
          }
          const mode = want as SettingsAppPreferences['uiScale'];
          setUiScale(mode);
          const reply = await api.setUiScale?.(mode);
          return {
            rotationDeg: viewRotationRef.current,
            interfaceSize: mode,
            interfaceZoomPercent: reply ? Math.round(reply.zoom * 100) : undefined,
            mode: nextMode,
            present: nextChrome === 'present',
            ...graphicsInfo,
          };
        }
        return { rotationDeg: viewRotationRef.current, mode: nextMode, present: nextChrome === 'present', interfaceSize: uiScale, ...graphicsInfo };
      }
      case 'view.camera': {
        // Plan3DView listens for this; it is only mounted in the 3D view.
        if (planView !== '3d') throw new Error('the 3D view is not showing; call set_view with mode "3d" first');
        await new Promise<void>((resolve) => {
          // 3D loads the first time it opens, so ask until it answers. A
          // picture then waits for the room to be drawn; aiming alone does not.
          const detail: Record<string, unknown> = { ...args, onDrawn: args.peek === true ? resolve : undefined };
          const started = Date.now();
          const ask = () => {
            window.dispatchEvent(new CustomEvent(PLAN_3D_CAMERA_EVENT, { detail }));
            if (detail.heard && args.peek !== true) resolve();
            else if (!detail.heard && Date.now() - started < 12000) window.setTimeout(ask, 120);
          };
          ask();
          window.setTimeout(resolve, 15000);
        });
        return { mode: planView, present: chrome === 'present' };
      }
      case 'settings.reload':
        setSettingsVersion((v) => v + 1);
        return { reloaded: true };
      case 'inventory.reload':
        inventoryChanged();
        return { reloaded: true };
      case 'gear.set':
        if (args.gear && typeof args.gear === 'object') setGear(args.gear as typeof gear);
        return { set: true };
      case 'folders.reload':
        refreshPlanFolders();
        return { reloaded: true };
      case 'plancheck.open':
        if (args.open !== false) goToStep('check');
        else if (spaceWarningsOpen) goToStep('seating');
        return { open: args.open !== false };
      case 'drawing.svg': {
        if (!scene) throw new Error('no plan is open');
        const forSheet = args.sheet === true;
        const layers = forSheet ? printableLayers : visible;
        const paper = typeof args.paper === 'string' && args.paper ? args.paper : printPaper;
        let scale = typeof args.scale === 'string' && args.scale ? args.scale : printScale;
        let landscape = typeof args.landscape === 'boolean' ? args.landscape : printLandscape;
        const legend = forSheet ? await loadPrintLegend() : [];
        // "largest": the biggest standard scale that shows the whole plan, turning the sheet if needed.
        if (scale === 'largest') {
          const best = largestSetup(paper, landscape, legend);
          scale = best?.scaleId ?? 'fit';
          if (best && typeof args.landscape !== 'boolean') landscape = best.landscape;
        }
        const shown = sheetScene ?? scene;
        // The assistant's own look (not a sheet) shows a trace image even when
        // it is left off prints, so it can trace what the user sees.
        const shownBackground =
          !forSheet && planBackground?.visible ? { ...planBackground, includeInExport: true } : planBackground;
        const svg = toSvg(shown, layers, scale, shownBackground, { paper, landscape, legend });
        return {
          svg,
          layers: [...layers],
          sheet: {
            ...sheetFacts(),
            legend,
            scale,
            paper,
            landscape,
          },
        };
      }
      case 'elevations.png': {
        if (!doc) throw new Error('no plan is open');
        const views = await elevationPictures({
          items: elevationItemsFor(doc.scene),
          audience: audienceSide(readRoom(doc.scene)),
          room: doc.scene.roomExtent ? { ...doc.scene.roomExtent, ceiling: roomCeilingHeight } : null,
          units: unitSystem,
          inventory: (inventory?.items ?? []).map((item) => ({ name: item.name, view: item.view })),
        });
        return { views };
      }
      case 'seat.export': {
        // The 3D view's picture, a video through the saved views, or the seat
        // ratings page; the main process writes the file.
        if (!scene) throw new Error('no plan is open');
        setPlanView('3d');
        const started = Date.now();
        while (!(seatControl.current?.ready() && seatControl.views) && Date.now() - started < 20000)
          await new Promise((r) => setTimeout(r, 100));
        const seat = seatControl.current;
        if (!seat) throw new Error('the 3D view did not open (this computer may not have WebGL)');
        if (args.what === 'picture') return { ext: 'png', base64: await blobToBase64(await seat.snapshot()) };
        if (args.what === 'video') {
          const all = seatControl.views?.list() ?? [];
          const names = Array.isArray(args.views) ? args.views.map(String) : null;
          const chosen = names ? names.map((k) => findSavedView(all, k)).filter((v): v is NonNullable<typeof v> => !!v) : all;
          if (!chosen.length) throw new Error(names ? 'none of those views are saved (list_views shows them)' : 'save a view first');
          const hold = typeof args.holdSeconds === 'number' && args.holdSeconds > 0 ? Math.min(30, args.holdSeconds) * 1000 : undefined;
          const { blob, ext } = await seat.recordTour(chosen, hold);
          return { ext, base64: await blobToBase64(blob), views: chosen.map((v) => v.name) };
        }
        if (args.what === 'ratings') {
          const name = planTitle(doc?.name ?? 'Plan');
          return { ext: 'pdf', html: seat.reportHtml(name) };
        }
        throw new Error('what must be picture, video or ratings');
      }
      case 'room.export': {
        // The Room App folder's contents; the main process writes them.
        if (!roomAppPlan) throw new Error('no plan is open');
        const draft = await draftRoomApp(roomAppPlan, args.stageEnd as StageEnd | undefined);
        try {
          const screens = applyChoices(draft.screens, (args.screens ?? []) as ScreenChoice[]);
          const { glb, ...rest } = await finishRoomApp(draft, screens, args.room3d !== false && args.preview !== true);
          return { ...rest, stageEnd: draft.model.stageEnd, screens, ...(glb ? { base64: await blobToBase64(new Blob([glb as BlobPart])) } : {}) };
        } finally {
          draft.model.dispose();
        }
      }
      case 'views.save':
      case 'views.go':
      case 'views.reload': {
        // Saved 3D views (seat-view.ts, Plan3DView): save the current camera,
        // or fly to a saved one. reload re-reads the list after the AI deleted one.
        if (!scene) throw new Error('no plan is open');
        if (op === 'views.reload') {
          seatControl.views?.reload();
          return { ok: true };
        }
        setPlanView('3d');
        const started = Date.now();
        while (!(seatControl.current?.ready() && seatControl.views) && Date.now() - started < 20000)
          await new Promise((r) => setTimeout(r, 100));
        const seat = seatControl.current;
        const views = seatControl.views;
        if (!seat || !views) throw new Error('the 3D view did not open (this computer may not have WebGL)');
        if (op === 'views.save') {
          const saved = await views.save(typeof args.name === 'string' && args.name.trim() ? args.name.trim() : undefined);
          if (!saved) throw new Error('the view was not saved (a plan keeps at most 50 views)');
          return { view: { id: saved.id, name: saved.name, fromSeat: saved.seatId ?? null } };
        }
        const view = parseSavedView(args.view);
        if (!view) throw new Error('that saved view is damaged');
        seat.goToView(view);
        return { view: { id: view.id, name: view.name }, ...seat.report() };
      }
      case 'floors.switch': {
        // Show and edit another floor (the floor stack does the same).
        if (!scene) throw new Error('no plan is open');
        await switchFloor(args.floor as string | number);
        const next = await refreshFloors();
        return { active: next.floors.find((f) => f.id === next.active)?.name ?? null };
      }
      case 'walk.set': {
        // Walk mode in the 3D view (walk-view.ts): stand at eye height, walk,
        // climb the stairs and ride the elevators between floors.
        if (!scene) throw new Error('no plan is open');
        const action = String(args.action ?? 'status');
        const report = () => {
          const w = seatControl.walk;
          if (!w) return { walking: false, view3d: false };
          const r = w.report() as Record<string, unknown>;
          return { ...r, x: Number(r.x) / walkMetres, y: walkPlanY(Number(r.z)), z: undefined };
        };
        const turning = typeof args.turnRightDeg === 'number' || typeof args.turnUpDeg === 'number';
        if ((action === 'status' && !(turning && seatControl.walk?.active)) || (action === 'stop' && !seatControl.walk?.active)) return report();
        if (action === 'stop') {
          seatControl.walk?.exitRequest?.();
          return report();
        }
        setPlanView('3d');
        const started = Date.now();
        while (!(seatControl.walk && seatControl.current?.ready()) && Date.now() - started < 20000)
          await new Promise((r) => setTimeout(r, 100));
        const walk = seatControl.walk;
        if (!walk || !seatControl.current?.ready()) throw new Error('the 3D view did not open (this computer may not have WebGL)');
        if (seatControl.current?.seated) seatControl.current.exit();
        const floorKey = args.floor as string | number | undefined;
        const info = floorsInfo;
        const floor = floorKey == null ? undefined : (findFloor(info.floors, floorKey) ?? undefined);
        if (floorKey != null && !floor) throw new Error(`no floor called ${String(floorKey)}`);
        if (!walk.active) walk.enter(floor?.id ?? info.active ?? null);
        if (action === 'start' && typeof args.x === 'number' && typeof args.y === 'number') {
          if (!walk.placeAt(args.x * walkMetres, walkWorldZ(args.y), floor?.id)) throw new Error('there is no floor to stand on there');
        }
        if (action === 'walk_to') {
          if (typeof args.x !== 'number' || typeof args.y !== 'number') throw new Error('walk_to needs xFt and yFt');
          const there = walk.walkTo(args.x * walkMetres, walkWorldZ(args.y));
          const r = report();
          return { ...r, arrived: there, ...(there ? {} : { note: 'stopped short: a wall, a drop or the edge of a floor is in the way' }) };
        }
        if (action === 'ride') {
          if (!floor) throw new Error('ride needs a floor');
          if (!walk.rideTo(floor.id)) throw new Error('stand inside an elevator that stops at that floor first');
          const t0 = Date.now();
          await new Promise((r) => setTimeout(r, 50));
          while (walk.riding && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
        }
        const right = typeof args.turnRightDeg === 'number' ? args.turnRightDeg : 0;
        const up = typeof args.turnUpDeg === 'number' ? args.turnUpDeg : 0;
        if (right || up) walk.turnBy((right * Math.PI) / 180, (up * Math.PI) / 180);
        return report();
      }
      case 'trace.set': {
        // A floor plan picture or PDF to trace over (trace_image).
        if (!doc) throw new Error('no plan is open');
        if (args.remove === true) {
          await commitPlanBackground(null, 'Trace image removed');
          return { removed: true };
        }
        const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
        let next = planBackground;
        const box = doc.scene.roomExtent ?? doc.scene.extent ?? null;
        if (args.bytes) {
          const name = typeof args.name === 'string' ? args.name : 'floor plan';
          const ext = name.toLowerCase().split('.').pop() ?? '';
          const type =
            ext === 'pdf' ? 'application/pdf'
              : ext === 'svg' ? 'image/svg+xml'
                : ext === 'png' ? 'image/png'
                  : ext === 'webp' ? 'image/webp'
                    : 'image/jpeg';
          const file = new File([args.bytes as Uint8Array<ArrayBuffer>], name, { type });
          const prepared = await prepareBackgroundFile(file);
          next = traceBackground(prepared, box, {
            widthPlan: num(args.width),
            left: num(args.left),
            top: num(args.top),
            locked: false,
          });
        } else if (!next) {
          throw new Error('no trace image yet: give path');
        } else if (num(args.width) || num(args.left) != null || num(args.top) != null) {
          const width = num(args.width) ?? next.width;
          const height = next.width > 0 ? (width * next.height) / next.width : next.height;
          const left = num(args.left) ?? next.x;
          const top = num(args.top) ?? next.y + next.height;
          next = { ...next, x: left, y: top - height, width, height };
        }
        const scale = args.scale as { a?: { x: number; y: number }; b?: { x: number; y: number }; length?: number } | undefined;
        if (scale?.a && scale.b && num(scale.length)) {
          const scaled = scaleBackgroundToSegment(next, scale.a, scale.b, scale.length!);
          if ('error' in scaled) throw new Error(scaled.error);
          next = scaled;
        }
        const opacity = num(args.opacity);
        if (opacity != null) next = { ...next, opacity: Math.min(1, Math.max(0.05, opacity)) };
        if (typeof args.visible === 'boolean') next = { ...next, visible: args.visible };
        if (typeof args.includeInExport === 'boolean') next = { ...next, includeInExport: args.includeInExport };
        next = { ...next, locked: typeof args.locked === 'boolean' ? args.locked : true };
        await commitPlanBackground(next, args.bytes ? 'Trace image added' : 'Trace image updated');
        return {
          name: next.name,
          x: next.x,
          y: next.y,
          width: next.width,
          height: next.height,
          opacity: next.opacity,
          locked: next.locked,
          visible: next.visible,
          includeInExport: next.includeInExport,
        };
      }
      case 'seat.views':
        return seatViews();
      case 'seat.set': {
        // Seat view in the 3D view (seat-view.ts): sit in a chair and look
        // from it, with distances to the screens, the stage and selected items.
        if (!scene) throw new Error('no plan is open');
        const action = String(args.action ?? 'status');
        const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
        if (action === 'status' || action === 'exit' || (action === 'clear' && !seatControl.current)) {
          const open = seatControl.current;
          if (action === 'exit') open?.exit();
          return open ? { ...open.report(), editing: seatControl.edit?.get() ?? false } : { mode: 'off', view3d: false };
        }
        setPlanView('3d');
        const started = Date.now();
        while (!seatControl.current?.ready() && Date.now() - started < 20000) await new Promise((r) => setTimeout(r, 100));
        const seat = seatControl.current;
        if (!seat) throw new Error('the 3D view did not open (this computer may not have WebGL)');
        if (typeof args.distances === 'boolean') seat.setDistances(args.distances);
        if (args.show && typeof args.show === 'object') {
          const show = args.show as Record<string, unknown>;
          seat.setShow({
            ...(typeof show.screens === 'boolean' ? { screens: show.screens } : {}),
            ...(typeof show.stage === 'boolean' ? { stage: show.stage } : {}),
            ...(typeof show.selected === 'boolean' ? { selected: show.selected } : {}),
          });
        }
        if (typeof args.ratings === 'boolean') seat.setRatings(args.ratings);
        if (typeof args.edit === 'boolean') {
          if (!seatControl.edit) throw new Error('this plan is read-only, so items cannot be moved');
          seatControl.edit.set(args.edit);
        }
        if (typeof args.textTool === 'boolean') seat.setTexting(args.textTool);
        if (action === 'rate') seat.setRatings(true);
        else if (action === 'worst' && !seat.sitWorst()) throw new Error('no seat could be rated: add a screen or a stage');
        if (action === 'measure') {
          const pair = idsOf(args.ids);
          const pts = Array.isArray(args.points) ? (args.points as Array<{ x: number; y: number }>) : [];
          if (pair.length === 2) {
            if (seat.measureObjects(pair[0]!, pair[1]!) == null) throw new Error('one of those objects is not in the 3D view');
          } else if (pts.length === 2) seat.measurePlanPoints(pts[0]!, pts[1]!);
          else throw new Error('measure needs two object ids or two points');
        } else if (action === 'clear') seat.clearMeasurements();
        if (action === 'sit') {
          const found = seat.sitBy({ id: num(args.id), number: num(args.seat), x: num(args.x), y: num(args.y) });
          if (!found) throw new Error('no chair there: give a chair id, a seat number from 1, or a point near a chair');
        } else if (action === 'next') seat.step(1);
        else if (action === 'previous') seat.step(-1);
        else if (action === 'pick') seat.enter([]);
        if (num(args.turnRightDeg) || num(args.turnUpDeg)) seat.turn(num(args.turnRightDeg) ?? 0, num(args.turnUpDeg) ?? 0);
        // Edit was just set: read what the bridge asked for, not the last render.
        return { ...seat.report(), editing: typeof args.edit === 'boolean' ? args.edit && !!seatControl.edit : (seatControl.edit?.get() ?? false) };
      }
      default:
        throw new Error(`the window does not know "${op}"`);
    }
  };
  const agentDocWaiting = useRef<{ doc: Doc; opened: boolean } | null>(null);
  const showAgentDocRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    return api.onAgentUiRequest(({ id, op, args }) => {
      void (async () => {
        try {
          // On screen before the assistant's next question: a picture asked for
          // right after an edit showed the plan as it was before it.
          showAgentDocRef.current();
          const result = await agentUiRef.current(op, args ?? {});
          api.agentUiReply(id, { ok: true, result });
        } catch (error) {
          api.agentUiReply(id, { ok: false, reason: error instanceof Error ? error.message : String(error) });
        }
      })();
    });
  }, []);

  // The user's own AI assistant (Settings → AI assistants) drew something. The
  // main process already applied it through the normal edit path; show it.
  // A busy assistant edits faster than a big plan redraws, so edits that came
  // in while the window was drawing are skipped for the newest.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const waiting = agentDocWaiting.current;
      agentDocWaiting.current = null;
      if (!waiting) return;
      flushSync(() => {
        if (waiting.opened) {
          adopt(waiting.doc);
          return;
        }
        // An edit of the user's own may have been drawn while this one waited.
        setDoc((now) => (now && now.path === waiting.doc.path && now.revision > waiting.doc.revision ? now : waiting.doc));
        setSelectedIds([]);
        setSelection(null);
      });
    };
    showAgentDocRef.current = show;
    const stop = api.onAgentDoc(({ doc: next, opened }) => {
      if (!next) return;
      agentDocWaiting.current = { doc: next as Doc, opened: opened || !!agentDocWaiting.current?.opened };
      timer ??= setTimeout(show, 0);
    });
    return () => {
      stop();
      show();
    };
  }, [adopt]);

  // The page was reloaded with a plan open: main still has it, unsaved work and
  // Undo included, so it comes back instead of Home.
  // Side by side closed: that window's plan is a tab here now.
  useEffect(
    () =>
      api.onPlanTabAdded((path) => {
        const name = path.split(/[\\/]/).pop() ?? path;
        setPlanTabs((current) =>
          current.some((tab) => tab.path === path) ? current : [...current, { path, name, dirty: false, editable: true }],
        );
      }),
    [],
  );
  useEffect(() => api.onPlanResumed((resumed) => adopt(resumed as Doc)), [adopt]);

  useEffect(() => {
    return api.onMenu((command, arg) => {
      const mapped = MENU_TO_COMMAND[command];
      if (mapped?.startsWith('edit.')) {
        // The Edit menu follows the same rules as the keys: a field keeps its
        // own text editing, a dialog has the keyboard, and only the page in
        // view changes.
        const field = document.activeElement as HTMLElement | null;
        if (isTypingTarget(field)) {
          if (mapped === 'edit.cut' || mapped === 'edit.delete') return;
          if ((mapped === 'edit.undo' || mapped === 'edit.redo') && fieldHasUncommittedTyping(field)) {
            document.execCommand(mapped === 'edit.undo' ? 'undo' : 'redo');
            return;
          }
        }
        const steps = mapped === 'edit.undo' || mapped === 'edit.redo';
        if (openModal() && !(mapped === 'edit.select-all' && isTypingTarget(field))) return;
        if (view !== 'plan' && !(view === 'gear' && steps) && !(mapped === 'edit.select-all' && isTypingTarget(field))) return;
      }
      // "Save changes?" has to be answered before anything else.
      if (discardPrompt) return;
      if (mapped) {
        runCommand(mapped);
        return;
      }
      if (command === 'menu:open-path' && arg) void openAnyPath(arg);
      else if (command === 'menu:note' && arg) notify(arg);
      else if (command === 'menu:insert-leaf' && arg) {
        if (chrome === 'present') showStatus(PRESENTING, 2500);
        else armInsertLeaf(arg);
      }
    });
  }, [runCommand, openAnyPath, armInsertLeaf, view, chrome, showStatus, discardPrompt]);

  return (
    <div
      style={shellVars}
      className={`app${chrome !== 'normal' && doc && view === 'plan' ? ` is-chrome-${chrome}` : ''}`}
      data-platform={api.platform}
      data-fullscreen={fullScreen || undefined}
      data-plan-tabs={tabsShown || undefined}
      data-theme={darkMode ? 'dark' : 'light'}
      data-density={density}
      aria-busy={busy}
      onPointerOver={handleAppPointerOver}
      onPointerOut={handleAppPointerOut}
      onPointerDownCapture={clearHoverTip}
      onFocusCapture={handleAppFocus}
      onBlurCapture={handleAppBlur}
    >
      {discardPrompt && (
        <div className="discard-prompt-backdrop" role="presentation">
          <section
            className="discard-prompt"
            role="dialog"
            aria-modal="true"
            aria-labelledby="discard-prompt-title"
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              answerDiscard('cancel');
            }}
          >
            <small>Unsaved work</small>
            <strong id="discard-prompt-title">Save changes to {discardPrompt.work}?</strong>
            <p>Save keeps your latest work. Discarding removes the unsaved edits for good.</p>
            <div className="discard-prompt-actions">
              <button type="button" onClick={() => answerDiscard('cancel')}>
                Cancel
              </button>
              <button
                type="button"
                className="discard-prompt-danger"
                onClick={() => answerDiscard('discard')}
              >
                Discard changes
              </button>
              <button
                type="button"
                className="btn-primary"
                autoFocus
                onClick={() => answerDiscard('save')}
              >
                Save changes
              </button>
            </div>
          </section>
        </div>
      )}

      <UpdateProgressCard subscribe={api.onUpdateProgress} onRestart={() => void api.restartToUpdate?.()} />
      <ControlSurfaceOffer />
      <RenameNotice />
      <WhatsNewBanner onLearnMore={() => setChangelogOpen(true)} />
      <ChangelogDialog open={changelogOpen} version={appVersion} onClose={closeChangelog} />
      <UpdateOfferDialog />
      <GuidePanel
        open={guideOpen}
        tab={guideTab}
        onTab={setGuideTab}
        onClose={() => setGuideOpen(false)}
        context={guideContext}
        onRunCommand={(id) => {
          // Chairs and tables opens under the Guide; the Guide makes room.
          if (id === 'seating.planner') setGuideOpen(false);
          runCommand(id);
        }}
        notify={(message) => showStatus(message, 8000)}
        platform={api.platform}
        onConnectAi={() => {
          setSettingsSection('ai');
          setSettingsOpen(true);
        }}
      />
      {askOpen && (
        <AskAiPanel
          assistant={assistant}
          situation={askSituation}
          draft={askDraft}
          onDraft={setAskDraft}
          onAsk={sendAsk}
          onUndoAll={undoAssistantRun}
          onOpenSettings={() => {
            setSettingsSection('ai');
            setSettingsOpen(true);
          }}
          onClose={() => setAskOpen(false)}
        />
      )}
      {!askOpen && !settingsOpen && (
        <AssistantPill assistant={assistant} onUndoAll={undoAssistantRun} onOpen={() => openAskAi()} />
      )}
      <CommandPalette
        open={commandPaletteOpen}
        askName={assistant.app ? shortAppName(assistant.app) : 'your AI'}
        onAsk={askFrom}
        catalog={commandCatalog}
        context={commandContext}
        onClose={() => setCommandPaletteOpen(false)}
        platform={api.platform}
        onSearchGear={
          doc && view === 'plan'
            ? (query) => {
                setEquipmentSource('inventory');
                setPaletteQuery(query);
                setShellMode('place');
              }
            : undefined
        }
      />
      {pdfImportOpen && (
        <PdfImportDialog
          units={unitSystem}
          canReplaceRoom={!!doc?.editable}
          openPlanItems={doc?.scene.inventory.reduce((sum, row) => sum + row.count, 0) ?? 0}
          onClose={() => setPdfImportOpen(false)}
          onError={notify}
          onBuilt={(result) => {
            setPdfImportOpen(false);
            if (result.doc) {
              if (result.newPlan) adopt(result.doc as Doc, 'canvas');
              else {
                setDoc(result.doc as Doc);
                // The room is a new one, seldom the size of the last.
                setFitToken((t) => t + 1);
              }
            }
            showStatus(result.notes.join(' '), 8000);
          }}
        />
      )}
      {newPlanOpen && (
        <NewPlanDialog
          units={unitSystem}
          onCancel={() => setNewPlanOpen(false)}
          onError={notify}
          onCreated={(created, options) => {
            setNewPlanOpen(false);
            // The same path an opened plan takes. Tracing an outline and
            // calibrating a background genuinely need the sheet clear, so they
            // still say so; everything else now lets `resolveLanding` read the
            // document, which is the rule every other entry point already
            // obeys — "a room, but empty → place; anything drawn → canvas".
            //
            // This used to force Setup. A quick-start kit lands a finished
            // 120-seat banquet in about a second, and the app answered by
            // covering a third of the window with a checklist whose every item
            // was already ticked, including an "Or build it yourself" section
            // reading done. Landing on the drawing is what the facts say.
            adopt(
              created as Doc,
              options.openBackground || options.startRoomOutline ? 'canvas' : undefined,
            );
            setCustomRoomPrefs(options.customRoom ?? null);
            /*
             * Write the brief before anything else touches the plan. The
             * headcount the user typed picked the room preset a moment ago and
             * used to end there; persisting it here is what makes the seat
             * count checkable for the rest of the plan's life.
             */
            const briefSaved = options.brief ? saveShowBrief(options.brief) : Promise.resolve();
            setStartNewRoomOutline(options.startRoomOutline);
            setAwaitingRoomOutline(options.startRoomOutline);
            if (options.traceImage) {
              // Fitted to the working area first, then scaled from two clicks.
              const created_ = created as Doc;
              const box = created_.scene.roomExtent ?? created_.scene.extent ?? null;
              const guide = options.customRoom;
              const fitBox = guide
                ? {
                    // The working-size guide is centred on the origin.
                    minX: -guide.guideWidth / 2,
                    minY: -guide.guideDepth / 2,
                    maxX: guide.guideWidth / 2,
                    maxY: guide.guideDepth / 2,
                  }
                : box;
              void commitPlanBackground(traceBackground(options.traceImage, fitBox, { locked: false }));
              setTraceSetup(true);
              setBgCalibrateLength('');
              setBgCalibratePoints([]);
              showStatus('Click both ends of a wall you know the length of', 7200);
            } else if (options.openBackground) {
              siteImageRef.current = { width: null };
              setBackgroundOpen(true);
              showStatus(
                'Add your site plan or CAD PDF, set a known width, then click corners to trace the room',
                7200,
              );
            } else if (options.startRoomOutline) {
              // The canvas is already clear; `adopt` was told so. Show setup
              // opens on its own once the room exists.
              showStatus(
                'Click corners to finish the room · Enter closes · Esc cancels · Finish as rectangle on the banner',
                6400,
              );
            } else if (options.applyKitId) {
              // A kit finishes the plan in about a second. Opening the Setup
              // checklist on top of a finished banquet was the app answering
              // completed work with a list of that work — so the drawing is
              // what you land on, and the status line says what happened.
              showStatus('Room ready. Adding the best-fit layout…', 4200);
              // After the brief, never beside it: whichever reply lands last is
              // the plan on screen, and the brief's has no seats in it.
              const kitId = options.applyKitId;
              void briefSaved.finally(() => applyShowKit(kitId, { quiet: true, assumeOpen: true }));
            } else if (options.fillSeats) {
              showStatus('Room ready. Adding the seats…', 4200);
              const { style, seats } = options.fillSeats;
              void briefSaved.finally(async () => {
                const [model, library] = await Promise.all([api.planModel(), api.inventoryList('', null, null)]);
                const start = model?.houseFocus && startingSeating(style, seats, model.houseFocus, library.items);
                if (!start) {
                  notify('Add a chair and a table to the gear library, then use Seating.');
                  return;
                }
                const reply = await api.seatingApply(start.request as never, start.chair, start.table);
                if (!reply.ok || !reply.doc) {
                  notify(reply.reason ?? 'Could not add the seats');
                  return;
                }
                setDoc(reply.doc as Doc);
                setSetupCompleted((current) => ({ ...current, seating: true }));
                showStatus(reply.note ?? 'Seats added', 5000);
              });
            } else {
              // No kit: the room is empty and Setup is a real next step.
              openCreateDialog();
              showStatus('Room ready. Pick a layout or build your own.', 5200);
            }
            setFitToken((t) => t + 1);
            refreshRecent();
          }}
        />
      )}

      {versionsOpen && doc && (
        <VersionsDialog
          editable={doc.editable}
          list={() => api.versionList()}
          onKeep={async (name) => {
            const kept = await api.versionSave(name);
            return kept.ok ? null : kept.reason;
          }}
          onRestore={async (version) => {
            const reply = await api.versionRestore(version.id);
            if (!reply.ok) return reply.reason ?? 'That version could not be brought back.';
            if (reply.doc) setDoc(reply.doc as Doc);
            setSelectedIds([]);
            showStatus(`“${version.name}” is back. Undo returns to what you had.`, 6000);
            return null;
          }}
          when={formatRecentTime}
          onClose={() => setVersionsOpen(false)}
        />
      )}

      {renaming && (
        <RenamePlanDialog
          name={renaming.name}
          onRename={(name) => renamePlan(renaming.path, name)}
          onClose={() => setRenaming(null)}
        />
      )}

      {namingLayout != null && (
        <RenamePlanDialog
          name={namingLayout}
          title="Save this layout"
          action="Save"
          onRename={saveLayoutAs}
          onClose={() => setNamingLayout(null)}
        />
      )}

      {openPlanChooserOpen && (
        <OpenPlanChooser
          recent={recent}
          currentPath={doc?.path}
          busy={busy}
          onClose={() => setOpenPlanChooserOpen(false)}
          onNewPlan={() => {
            setOpenPlanChooserOpen(false);
            void openNewPlanDialog();
          }}
          onBrowse={() => {
            setOpenPlanChooserOpen(false);
            void openFile();
          }}
          onOpenPath={(path) => {
            setOpenPlanChooserOpen(false);
            void load(path);
          }}
          onDuplicatePath={(path) => {
            setOpenPlanChooserOpen(false);
            duplicateRecent(path);
          }}
          onRevealPath={revealPath}
          onForgetPath={forgetRecent}
          onRenamePath={(path, name) => {
            setOpenPlanChooserOpen(false);
            askRename(path, name);
          }}
        />
      )}

      <ShapeEditorWizard
        open={shapeWizardOpen}
        units={unitSystem}
        seed={shapeWizardSeed}
        onClose={() => {
          setShapeWizardOpen(false);
          setShapeWizardSeed(null);
        }}
        onCreated={(id, name) => {
          void inventoryChanged();
          armInventory(id, name);
        }}
        onError={notify}
        onStatus={showStatus}
      />

      {newItemEditor && (
        <InventoryItemEditor
          item={newItemEditor}
          units={unitSystem}
          onClose={() => void closeNewItemEditor(false)}
          onSaved={() => {
            setNewItemProvisional(false);
            inventoryChanged();
            setNewItemEditor(null);
            showStatus('Item saved to inventory', 3500);
          }}
          onError={notify}
          onStatus={showStatus}
        />
      )}

      <BuildLedWallDialog
        open={buildLedWallOpen}
        origin={ledWallOrigin}
        rebuild={ledRebuild}
        roomWidthFt={doc?.scene.roomExtent ? (doc.scene.roomExtent.maxX - doc.scene.roomExtent.minX) / UNITS_PER_FOOT : 0}
        disabled={!doc?.editable}
        onClose={() => {
          setBuildLedWallOpen(false);
          setLedRebuild(null);
        }}
        onBuilt={(next, created) => {
          if (next) setDoc(next as Doc);
          enterMode('inspect');
          setInspectorTab('properties');
          if (created?.length) {
            setSelectedIds(created);
            setSelection(null);
          }
          setFitToken((t) => t + 1);
        }}
        onError={notify}
        onStatus={showStatus}
      />

      <BuildStageDialog
        open={buildStageOpen}
        units={unitSystem}
        origin={stageOrigin}
        rebuild={stageRebuild}
        standingIn={standingIn}
        wanted={
          stageRebuild
            ? null
            : showBrief?.stageRequired
              ? {
                  widthFt: showBrief.stageWidthFt,
                  depthFt: showBrief.stageDepthFt,
                  heightIn: showBrief.stageHeightIn,
                }
              : null
        }
        disabled={!doc?.editable}
        onClose={() => {
          setBuildStageOpen(false);
          setStageRebuild(null);
          setStageRebuildOrigin(null);
        }}
        onBuilt={(next, created) => {
          if (next) setDoc(next as Doc);
          enterMode('inspect');
          setInspectorTab('properties');
          if (created?.length) {
            setSelectedIds(created);
            setSelection(null);
          }
          setSetupCompleted((current) => ({ ...current, stage: true }));
          const wasRebuild = stageRebuild != null;
          setStageRebuild(null);
          setStageRebuildOrigin(null);
          showStatus(
            created?.length
              ? wasRebuild
                ? 'Stage updated'
                : 'Stage built: select a deck to rotate or Repeat, or Insert the next piece'
              : 'Stage built',
          );
          setFitToken((t) => t + 1);
        }}
        onError={notify}
        onStatus={showStatus}
      />

      {seatingOpen && doc && (
        <div
          className="seating-window-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOverlay('seating');
          }}
        >
          <section
            className="seating-window"
            role="dialog"
            aria-modal="false"
            aria-labelledby="seating-window-title"
          >
            <header className="seating-window-header">
              <span className="seating-window-mark" aria-hidden>
                <IconChair size={20} />
              </span>
              <span className="seating-window-title">
                <strong id="seating-window-title">Chairs and tables</strong>
              </span>
              {!doc.editable && <span className="inspector-access is-readonly">Read only</span>}
              <button
                type="button"
                className="seating-window-close"
                onClick={() => closeOverlay('seating')}
                aria-label="Close seating planner"
                title="Close seating planner (Esc)"
              >
                ×
              </button>
            </header>
            <div className="seating-window-body">
              <RoomPanel
                // Each floor has its own seating: another floor is read afresh.
                key={floorsInfo.active ?? 'one-floor'}
                mode="seating"
                unitSystem={unitSystem}
                doc={doc}
                onDoc={setDoc}
                onStatus={showStatus}
                onError={notify}
                inventoryVersion={inventoryVersion}
                drawingRoomOutline={isPressed(tool, roomOutlineChoice)}
                onDrawRoomOutline={() => {
                  closeOverlay('seating');
                  setShellMode('setup');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
                  if (refusal) notify(refusal);
                  else setSelectedIds([]);
                }}
                onRoomAuthored={async () => {
                  const persisted = await persistNewRoomOutlineIfNeeded();
                  if (persisted.doc) {
                    setDoc(persisted.doc);
                    showStatus('Room saved');
                  } else if (persisted.failed) {
                    notify(persisted.failed);
                  }
                }}
                onSeatingApplied={() =>
                  setSetupCompleted((current) => ({ ...current, seating: true }))
                }
                onSelect={(ids) => {
                  setSelectedIds(ids);
                  setSelection(null);
                }}
                showSightlineMarkers={showSightlineMarkers}
                gradeSeats={gradeSeats}
                onShowSightlineMarkersChange={(next) => {
                  setShowSightlineMarkers(next);
                  void api
                    .settingsPatch({ drawing: { showSightlineMarkers: next } })
                    .catch(() => undefined);
                }}
                planPath={doc.path}
                seatingStampArmed={
                  tool.tool.kind === 'stamp' && tool.tool.stamp.what === 'seating'
                }
                onDoneSeatingStamp={cancelPlacement}
                onSoloSeatingBank={(ids) => {
                  setSelectedIds(ids);
                  setIsolationFocusIds(ids);
                  showStatus('Showing only this section. Press Esc to show everything.', 3500);
                }}
                onSaveSeatingVariant={saveSeatingLayoutVariant}
                layoutVariants={seatingLayoutVariants}
                layoutVariantsBusy={kitsBusy}
                onApplyLayoutVariant={(kitId) => void applySeatingLayoutVariant(kitId)}
                onPlaceSingleFurniture={(prefer = 'chairs') => {
                  closeOverlay('seating');
                  setShellMode('place');
                  setEquipmentSource('inventory');
                  setAddCategory('furniture');
                  setPaletteQuery(prefer === 'tables' ? 'table' : 'chair');
                  showStatus(
                    prefer === 'tables'
                      ? 'Choose one table in Add gear. Seating is for full layouts.'
                      : 'Choose one chair in Add gear. Seating is for full layouts.',
                    4000,
                  );
                }}
                onInventoryChanged={inventoryChanged}
                onArmSeatingStamp={(request) => {
                  const useGrid =
                    request.kind === 'round' &&
                    (request.gridColumns ?? 0) >= 1 &&
                    (request.gridRows ?? 0) >= 1 &&
                    (request.gridColumns ?? 0) * (request.gridRows ?? 0) >= 2;
                  const anglePart = request.angle ? ` @ ${request.angle > 0 ? '+' : ''}${request.angle}°` : '';
                  const description = useGrid
                    ? `${request.gridColumns}×${request.gridRows} ${request.table} (${request.seats} seats)`
                    : request.kind === 'round'
                      ? `${request.table} with ${request.seats} seats`
                      : `${request.rows} × ${request.perRow} ${request.kind === 'theatre' ? 'theater' : 'classroom'}${anglePart}`;
                  const { refusal } = dispatchTool({
                    type: 'pick',
                    choice: {
                      kind: 'stamp',
                      stamp: {
                        what: 'seating',
                        description,
                        request: {
                          kind: request.kind,
                          faceFront: true,
                          chair: request.chair,
                          table: request.table,
                          seats: request.seats,
                          rows: request.rows,
                          perRow: request.perRow,
                          angle: request.angle,
                          seatSpacing: request.seatSpacing,
                          rowSpacing: request.rowSpacing,
                          rowLengths: request.rowLengths,
                          gridColumns: request.gridColumns,
                          gridRows: request.gridRows,
                          tableSpacingX: request.tableSpacingX,
                          tableSpacingY: request.tableSpacingY,
                        },
                      },
                    },
                  });
                  if (refusal) notify(refusal);
                  else {
                    // Placement happens on the canvas, so reveal it as soon as
                    // the stamp tool is armed. Keeping the modal open made the
                    // primary instruction impossible to follow.
                    closeOverlay('seating');
                    showStatus(
                      useGrid
                        ? 'Click the plan to stamp the table grid · Esc ends'
                        : 'Click the plan to stamp · change settings and click again · Esc ends',
                      4200,
                    );
                  }
                }}
              />
            </div>
          </section>
        </div>
      )}

      {settingsOpen && (
        <SettingsDialog
          appPreferences={{
            appearance,
            density,
            showTooltips,
            railOpen,
            inspectorOpen,
            toolDockOpen,
            toolDockCompact,
            toolDockSide,
            uiScale,
            graphics: graphicsChoice,
          }}
          uiZoom={uiZoom}
          onAppPreferences={(change) => {
            if (change.uiScale != null) setUiScale(change.uiScale);
            if (change.graphics != null) setGraphicsSetting(change.graphics);
            if (change.appearance) setAppearance(change.appearance);
            if (change.density) setDensity(change.density);
            if (change.showTooltips != null) setShowTooltips(change.showTooltips);
            // Settings toggles a panel by asking for its mode, so a preference
            // cannot put the workspace into a shape the mode strip can't reach.
            // Only one is open at a time, so they are read together: a closed one
            // must not shut the one that was asked for.
            if (change.railOpen != null || change.inspectorOpen != null || change.toolDockOpen != null) {
              enterMode(change.railOpen ? 'place' : change.inspectorOpen ? 'inspect' : change.toolDockOpen ? 'draw' : 'canvas');
            }
            if (change.toolDockCompact != null) setToolDockCompact(change.toolDockCompact);
            if (change.toolDockSide) setToolDockSide(change.toolDockSide);
          }}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsSection(undefined);
            setSettingsVersion((v) => v + 1);
          }}
          onError={notify}
          initialSection={settingsSection}
        />
      )}

      {backgroundOpen && doc && (
        <BackgroundImageDialog
          background={planBackground}
          extent={doc.scene.roomExtent ?? doc.scene.extent}
          units={unitSystem}
          onPreview={setPlanBackground}
          onCommit={(background, message) => {
            const site = siteImageRef.current;
            if (site && background && site.width == null) site.width = background.width;
            void commitPlanBackground(background, message);
          }}
          onError={notify}
          onClose={() => {
            setBackgroundOpen(false);
            const site = siteImageRef.current;
            siteImageRef.current = null;
            if (!site || !planBackground || planBackground.width !== site.width) return;
            setTraceSetup(true);
            setBgCalibrateLength('');
            setBgCalibratePoints([]);
            showStatus('Click both ends of a wall you know the length of', 7200);
          }}
          onStartTwoPointScale={() => {
            if (!planBackground) {
              notify('Add a site plan first');
              return;
            }
            if (planBackground.locked) {
              notify('Unlock the background placement first');
              return;
            }
            siteImageRef.current = null;
            setBackgroundOpen(false);
            setBgCalibratePoints([]);
            showStatus('Click two ends of a known wall on the site plan', 6000);
          }}
        />
      )}

      {planFolderWorkspaceOpen && planFolders && (
        <PlanFolderWorkspace
          state={planFolders}
          initialFolderId={selectedPlanFolderId}
          currentPath={doc?.path}
          onState={acceptPlanFolderState}
          onOpenPlan={(path) => void load(path)}
          onClose={() => setPlanFolderWorkspaceOpen(false)}
          onError={notify}
          onStatus={showStatus}
        />
      )}

      {shortcutsOpen && (
        <div className="sheet-backdrop" onClick={() => setShortcutsOpen(false)} role="presentation">
          <div
            className="sheet shortcuts-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            onClick={(e) => e.stopPropagation()}
          >
            <SheetHeader
              eyebrow="Reference"
              title="Keyboard shortcuts"
              subtitle="Commands available in the current workspace"
              titleId="shortcuts-title"
              mark={<IconHelp size={18} />}
              onClose={() => setShortcutsOpen(false)}
            />
            <div className="shortcuts-body">
              {shortcutCheatSheet(api.platform).map((group) => (
                <section key={group.section}>
                  <h3>{group.section}</h3>
                  <dl>
                    {group.rows.map((row) => (
                      <div key={`${group.section}-${row.title}-${row.keys.join('+')}`}>
                        <dt>
                          {row.keys.map((key) => (
                            <kbd key={key}>{key}</kbd>
                          ))}
                        </dt>
                        <dd>{row.title}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
            <div className="sheet-actions">
              <button type="button" className="btn-primary" onClick={() => setShortcutsOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {api.platform === 'darwin' && <div className="rs-strip" aria-hidden />}
      <header className={`rs-top${view === 'plan' && doc ? ' is-over-plan' : ''}`}>
        {tabsShown && (
          <PlanTabs
            tabs={planTabs.map((tab) => ({ path: tab.path, title: planTitle(tab.name), active: tab.path === activePlanPath, dirty: tab.dirty }))}
            busy={busy}
            menu={toolbarMenu?.kind === 'open' || toolbarMenu?.kind === 'beside' || toolbarMenu?.kind === 'tab' ? toolbarMenu.kind : null}
            onShow={(path) => void switchPlanTab(path)}
            onClose={(path) => void closePlanTab(path)}
            onMove={movePlanTab}
            onTabMenu={(path, tab) => toggleToolbarMenu('tab', tab, path)}
            onOpenMenu={(button) => toggleToolbarMenu('open', button)}
            onSideBySide={(button) => {
              const others = planTabs.filter((tab) => tab.path !== activePlanPath);
              if (others.length === 1) void putTabBeside(others[0]!.path);
              else toggleToolbarMenu('beside', button);
            }}
          />
        )}
        <div className="rs-top-row">
          <StepTiles
            active={activeStep}
            disabled={doc ? undefined : { room: true, seating: true, cables: true, check: true, paperwork: true }}
            badge={doc ? { check: planCheck.rows.length } : undefined}
            bad={{ check: planCheck.rows.some((row) => row.bad) }}
            onPick={pickStep}
          />
          <div className="rs-title rs-bar" role="toolbar" aria-label="Plan">
            {view === 'plan' && !doc ? (
              <span className="rs-brand">
                <BrandTile size={16} />
                VenueDraft
              </span>
            ) : (
              <button
                type="button"
                className={`rs-name${toolbarMenu?.kind === 'plan' ? ' is-on' : ''}`}
                aria-label={planTabs.length > 1 && view === 'plan' ? `${titleText}, ${planTabs.length} plans open, plan menu` : `${titleText}, plan menu`}
                aria-haspopup="menu"
                aria-expanded={toolbarMenu?.kind === 'plan'}
                // Shown when the name is cut short.
                data-tooltip={tabsShown ? 'Save, open and switch plans' : titleText}
                onClick={(event) => toggleToolbarMenu('plan', event.currentTarget)}
              >
                {/* The tab above already says which plan this is. */}
                <strong>{tabsShown ? 'File' : titleText}</strong>
                <IconChevronDown size={11} />
              </button>
            )}
            {view === 'plan' && doc && !tabsShown && (
              <button
                type="button"
                className={`rs-icon${toolbarMenu?.kind === 'open' ? ' is-on' : ''}`}
                aria-label="Open another plan"
                aria-haspopup="menu"
                aria-expanded={toolbarMenu?.kind === 'open'}
                data-tooltip="Open another plan, in a tab or side by side"
                onClick={(event) => toggleToolbarMenu('open', event.currentTarget)}
              >
                <IconPlus size={15} />
              </button>
            )}
            {view === 'plan' && doc && (
              <>
                {!doc.editable ? (
                  <span className="rs-state" title="This file does not reproduce byte for byte, so it cannot be saved">
                    <IconLock size={12} />
                    Read only
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`rs-state${planEdited ? ' is-edited' : ''}`}
                    disabled={!planEdited}
                    aria-label={planEdited ? 'Save plan' : 'Saved'}
                    data-tooltip={planEdited ? `Save plan (${shortcut('S')})` : undefined}
                    onClick={() => save(false)}
                  >
                    <span className="rs-dot" aria-hidden />
                    {planEdited ? 'Save' : 'Saved'}
                  </button>
                )}
                <button
                  type="button"
                  className="rs-icon"
                  onClick={undo}
                  disabled={!doc.canUndo}
                  data-tooltip={`Undo (${shortcut('Z')})`}
                  aria-label="Undo plan edit"
                >
                  <IconUndo />
                </button>
                <button
                  type="button"
                  className="rs-icon"
                  onClick={redo}
                  disabled={!doc.canRedo}
                  data-tooltip={`Redo (${shortcut('Z', true)})`}
                  aria-label="Redo plan edit"
                >
                  <IconRedo />
                </button>
              </>
            )}
            {view === 'inventory' && (
              <span className="rs-state" role="status">
                <span className="rs-dot" aria-hidden />
                Saves by itself
              </span>
            )}
            {view === 'gear' && (
              <button
                type="button"
                className={`rs-state${gear?.dirty ? ' is-edited' : ''}`}
                onClick={() => saveGear(false)}
                disabled={!gear?.dirty}
                aria-label={gear?.dirty ? 'Save gear list' : 'Saved'}
                data-tooltip={gear?.dirty ? `Save gear list (${shortcut('S')})` : undefined}
              >
                <span className="rs-dot" aria-hidden />
                {gear?.dirty ? 'Save' : 'Saved'}
              </button>
            )}
            {(doc || view !== 'plan') && (
              <div className="rs-modes" role="group" aria-label="Workspace">
                <button type="button" aria-pressed={view === 'plan'} className={view === 'plan' ? 'is-on' : ''} onClick={() => showWorkspace('plan')}>
                  Plan
                </button>
                <button
                  type="button"
                  disabled={!doc}
                  data-tooltip={
                    roomApp.state === 'ready'
                      ? `Open this show in the Room App (${hint('view.present') ?? 'F'} presents here)`
                      : `Show the room with no panels (${hint('view.present') ?? 'F'})`
                  }
                  onClick={() => {
                    showWorkspace('plan');
                    if (roomApp.state === 'ready') void openInRoomApp();
                    else runCommand('view.present');
                  }}
                >
                  Present
                </button>
              </div>
            )}
            {view === 'plan' && doc && (
              <button
                type="button"
                className={`rs-icon${inspectorShown ? ' is-on' : ''}`}
                aria-label={inspectorShown ? 'Hide inspector' : 'Show inspector'}
                aria-pressed={inspectorShown}
                data-tooltip={inspectorShown ? 'Hide the side panel' : 'Show the side panel'}
                onClick={() => {
                  if (calculatorOpen) {
                    closeOverlay('calculator');
                  } else if (inspectorShown) {
                    setRightPanel(false);
                    if (workspace.mode === 'inspect') runCommand('mode.none');
                  } else {
                    setRightPanel(true);
                  }
                }}
              >
                <IconSidebarRight size={16} />
              </button>
            )}
            <button
              type="button"
              className={`rs-icon gp-guide-launcher${guideSeen ? '' : ' has-dot'}${toolbarMenu?.kind === 'app' ? ' is-on' : ''}`}
              aria-label={guideSeen ? 'Menu' : 'Menu, new: take the tour'}
              aria-haspopup="menu"
              aria-expanded={toolbarMenu?.kind === 'app'}
              data-tooltip="Settings, your AI, help and tours"
              onClick={(event) => toggleToolbarMenu('app', event.currentTarget)}
            >
              <IconTiles />
            </button>
          </div>
        </div>
        {(doc || view !== 'plan') && (
          <div className={`rs-options-row${viewportWidth - canvasInsets.right < 700 ? ' is-tight' : ''}`}>
            {view === 'plan' && quickbarVisible ? (
              <div className="toolbar rs-context">
            {(
            <div className={`ribbon-quickbar${textEditingId != null ? ' is-text-editing' : ''}${wallEditLive && textEditingId == null ? ' is-room-layout' : ''}${wallEditLive && selectedIds.length > 0 && textEditingId == null ? ' is-shared-context' : ''}`}>
            {textEditingId != null ? (
              <div className="text-context-toolbar" aria-label="Quick text formatting">
                <span className="text-context-mode"><IconText size={14} /><b>Editing text</b></span>
                <textarea
                  className="text-context-content"
                  value={labelDraft}
                  maxLength={254}
                  rows={1}
                  onChange={(event) => setLabelDraft(event.target.value)}
                  onBlur={() => void commitTextEditing(false)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      void commitTextEditing(true);
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelTextEditing();
                    }
                  }}
                  aria-label="Text content"
                />
                <label className="text-context-size">
                  <span>Size</span>
                  <input
                    type="number"
                    min={4}
                    max={144}
                    step={1}
                    value={textSizeDraft}
                    onChange={(event) => setTextSizeDraft(event.target.value)}
                    onBlur={() => {
                      const size = Number(textSizeDraft);
                      if (size >= 4 && size <= 144) void applyTextStyle({ size });
                      else notify('Text size must be between 4 and 144 points');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                    }}
                    aria-label="Text size in points"
                  />
                  <span>pt</span>
                </label>
                <div className="text-context-styles" role="group" aria-label="Text style">
                  <button className={textStyleDraft.bold ? 'is-on' : ''} onClick={() => void applyTextStyle({ bold: !textStyleDraft.bold })} aria-pressed={textStyleDraft.bold} title="Bold"><b>B</b></button>
                  <button className={textStyleDraft.italic ? 'is-on' : ''} onClick={() => void applyTextStyle({ italic: !textStyleDraft.italic })} aria-pressed={textStyleDraft.italic} title="Italic"><i>I</i></button>
                  <button className={textStyleDraft.underline ? 'is-on' : ''} onClick={() => void applyTextStyle({ underline: !textStyleDraft.underline })} aria-pressed={textStyleDraft.underline} title="Underline"><u>U</u></button>
                </div>
                <input
                  className="text-context-colour"
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(colorDraft) ? colorDraft : '#242424'}
                  onChange={(event) => {
                    const hex = event.target.value;
                    setColorDraft(hex);
                    void applyColor(hex);
                  }}
                  aria-label="Text color"
                  title="Text color"
                />
                <button className="text-context-advanced" onClick={() => { enterMode('inspect'); setInspectorTab('properties'); }}>
                  Advanced…
                </button>
                <span className="spacer" />
                <button onClick={cancelTextEditing}>Cancel</button>
                <button className="primary" onClick={() => void commitTextEditing(true)}>Done</button>
              </div>
            ) : (
              <>
            {selectedIds.length > 0 && (
            <div className="seg object-tools" aria-label="Arrange and transform">
              {/* Rotate, flip, align, distribute, order, group, duplicate and
                  delete all act ON a selection. Select all, Open properties and
                  Paste used to sit in front of them so that the row was never
                  empty — which meant the row was never meaningful either: six
                  unlabelled icons, a layer strip, a Show grid checkbox that
                  duplicated the Grid button one row above it, and an
                  "Advanced…" link, all held at full width whether or not
                  anything was selected.
                  Those five have gone to the places they belong (Paste to the
                  history group, the layer strip to Inspect, which already lists
                  every layer by name and count, Show grid to the Grid button it
                  duplicated, Advanced and the two exports to the More menu),
                  and what is left is genuinely contextual: the row appears with
                  the selection it acts on and reads as an answer to "what can I
                  do with this?" */}
              <span
                className="object-tools-count"
                aria-live="polite"
                title={selectedIds.length === 1 && selection ? selection.name ?? selection.kindWord ?? itemKind(selection.cls) : undefined}
              >
                {selectedIds.length === 1 && selection
                  ? selection.name ?? selection.kindWord ?? itemKind(selection.cls)
                  : `${selectedIds.length} selected`}
              </span>
              {/* Every group has a word on it, so the bar reads left to right
                  without hovering: Turn, Flip, Colour, Arrange, then the two
                  actions. Exact numbers live in the Properties panel. */}
              <div className="object-tools-group" role="group" aria-label="Turn">
                <span className="object-tools-caption" aria-hidden>Turn</span>
                <button
                  className="icon-btn"
                  onClick={(event) => void rotateSelection(event.shiftKey ? -15 : -90)}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip="Turn left 90° ([). Shift-click: 15°"
                  aria-label="Rotate anticlockwise"
                >
                  <IconRotateLeft />
                </button>
                <button
                  className="icon-btn"
                  onClick={(event) => void rotateSelection(event.shiftKey ? 15 : 90)}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip="Turn right 90° (]). Shift-click: 15°"
                  aria-label="Rotate clockwise"
                >
                  <IconRotateRight />
                </button>
                {selectedIds.length === 1 && selection && canTransformSelection && selection.angleDegrees != null && (
                  <div className="object-tools-angle" {...draftEscape} data-tooltip="Type an angle and press Enter, or drag the ° sign">
                    <input
                      className="num"
                      value={angleAbsoluteDraft}
                      data-draft="angle"
                      onChange={(event) => setAngleAbsoluteDraft(event.target.value)}
                      disabled={!doc?.editable}
                      onBlur={() => void commitSelectionAngle()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void commitSelectionAngle();
                      }}
                      aria-label="Rotation degrees"
                      inputMode="decimal"
                    />
                    <ScrubLabel
                      disabled={!doc?.editable}
                      pixelsPerUnit={3}
                      onDelta={(d) => {
                        beginTransformScrub();
                        setAngleAbsoluteDraft((prev) => {
                          const base = Number(prev);
                          const start = Number.isFinite(base) ? base : selection.angleDegrees ?? 0;
                          const next = String(Math.round((start + d) * 10) / 10);
                          angleAbsoluteDraftRef.current = next;
                          return next;
                        });
                        scrubRotatePending.current += d;
                        queueScrubCommit(flushScrubRotate);
                      }}
                      onScrubEnd={() => endTransformScrub(() => void flushScrubRotate())}
                    >
                      °
                    </ScrubLabel>
                  </div>
                )}
              </div>
              <div className="object-tools-group" role="group" aria-label="Flip">
                <span className="object-tools-caption" aria-hidden>Flip</span>
                <button
                  className="icon-btn"
                  onClick={(e) => void flipSelection('horizontal', e.altKey)}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip="Flip left to right"
                  aria-label="Flip horizontal"
                >
                  <IconFlipHorizontal />
                </button>
                <button
                  className="icon-btn"
                  onClick={(e) => void flipSelection('vertical', e.altKey)}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip="Flip top to bottom"
                  aria-label="Flip vertical"
                >
                  <IconFlipVertical />
                </button>
              </div>
              <label className="object-tools-group object-tools-colour">
                <span className="object-tools-caption">Color</span>
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(colorDraft) ? colorDraft : '#000000'}
                  onChange={(event) => {
                    const hex = event.target.value;
                    setColorDraft(hex);
                    void applyColor(hex);
                  }}
                  disabled={!doc?.editable}
                  aria-label={selection?.cls === 'RVLabel' ? 'Text color' : 'Line color'}
                />
              </label>
              <div className="object-tools-group">
                <Select
                  className="object-tools-arrange"
                  value=""
                  disabled={!doc?.editable}
                  aria-label="Arrange"
                  data-tooltip="Order, group, align and distribute"
                  onChange={(event) => {
                    const action = event.target.value;
                    if (action === 'front') void reorderSelection('bring-to-front');
                    else if (action === 'back') void reorderSelection('send-to-back');
                    else if (action === 'group') void groupPlanSelection();
                    else if (action === 'ungroup') void ungroupPlanSelection();
                    else if (action) void arrangeSelection(action as ArrangeMode);
                  }}
                >
                  <option value="" disabled>
                    Arrange
                  </option>
                  <optgroup label="Order">
                    <option value="front">Bring to front</option>
                    <option value="back">Send to back</option>
                  </optgroup>
                  <optgroup label="Group">
                    <option value="group" disabled={selectedIds.length < 2}>Group</option>
                    <option value="ungroup">Ungroup</option>
                  </optgroup>
                  <optgroup label={selectedIds.length < 2 ? 'Align (select 2 or more)' : 'Align'}>
                    <option value="align-left" disabled={selectedIds.length < 2}>Align left</option>
                    <option value="align-center" disabled={selectedIds.length < 2}>Align center</option>
                    <option value="align-right" disabled={selectedIds.length < 2}>Align right</option>
                    <option value="align-top" disabled={selectedIds.length < 2}>Align top</option>
                    <option value="align-middle" disabled={selectedIds.length < 2}>Align middle</option>
                    <option value="align-bottom" disabled={selectedIds.length < 2}>Align bottom</option>
                  </optgroup>
                  <optgroup label={selectedIds.length < 3 ? 'Distribute (select 3 or more)' : 'Distribute'}>
                    <option value="distribute-horizontal" disabled={selectedIds.length < 3}>Space evenly across</option>
                    <option value="distribute-vertical" disabled={selectedIds.length < 3}>Space evenly down</option>
                  </optgroup>
                </Select>
              </div>
              <div className="object-tools-group object-tools-actions">
                <button
                  className="object-tools-text-btn"
                  onClick={duplicateSelection}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip={`Duplicate (${shortcut('D')})`}
                  aria-label="Duplicate"
                >
                  <IconDuplicate size={14} />
                  <span>Duplicate</span>
                </button>
                {calculatorScreen && (
                  <button
                    type="button"
                    className="object-tools-text-btn"
                    disabled={!doc?.editable}
                    onClick={() => runCommand('calc.lens')}
                    data-tooltip="Pick a lens and place the projector"
                  >
                    <IconProjector size={14} />
                    <span>Projector</span>
                  </button>
                )}
                <button
                  className="object-tools-text-btn is-danger"
                  onClick={() => void deleteSelection()}
                  disabled={!doc?.editable || !selectedIds.length}
                  data-tooltip="Delete (Backspace)"
                  aria-label="Delete"
                >
                  <IconTrash size={14} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
            )}
            {wallEditLive && (
              <WallEditToolbar
                compact={!refineRoomOpen}
                focus={refineRoomOpen ? roomWorkspaceFocus : 'walls'}
                onFocus={(focus) => {
                  if (focus === 'room') {
                    openRoomEditWorkspace('room');
                    return;
                  }
                  if (refineRoomOpen) {
                    setRoomWorkspaceFocus('walls');
                    return;
                  }
                  openOverlay('wall-edit');
                  setRoomWorkspaceFocus('walls');
                }}
                gesture={wallEditGesture}
                onGesture={setWallEditGesture}
                wallLabel={
                  wallPickIndex != null
                    ? `Wall ${wallPickIndex + 1}`
                    : wallEdit?.selected != null
                      ? `Wall ${wallEdit.selected + 1}`
                      : null
                }
                wallLength={(() => {
                  const index = wallPickIndex ?? wallEdit?.selected ?? null;
                  const wall =
                    index != null ? wallEdit?.walls.find((entry) => entry.index === index) : null;
                  return wall?.length ?? null;
                })()}
                units={unitSystem}
                curved={(() => {
                  const index = wallPickIndex ?? wallEdit?.selected ?? null;
                  const wall =
                    index != null ? wallEdit?.walls.find((entry) => entry.index === index) : null;
                  return Boolean(wall?.curved);
                })()}
                onSetLength={(length) => {
                  const index = wallPickIndex ?? wallEdit?.selected;
                  if (index == null) return;
                  void (async () => {
                    const reply = await api.roomWallLength(index, length);
                    if (!reply.ok) {
                      notify(reply.reason ?? 'That wall could not be changed');
                      return;
                    }
                    if (reply.doc) setDoc(reply.doc as Doc);
                    showStatus(`Wall ${index + 1} is ${formatLength(length, unitSystem)}`);
                  })();
                }}
                onRemoveCorner={() => {
                  const index = wallPickIndex ?? wallEdit?.selected;
                  if (index == null) return;
                  void (async () => {
                    const reply = await api.roomCornerRemove(index);
                    if (!reply.ok) {
                      notify(reply.reason ?? 'Corner could not be removed');
                      return;
                    }
                    if (reply.doc) setDoc(reply.doc as Doc);
                    showStatus(`Corner ${index + 1} removed`);
                  })();
                }}
                editable={Boolean(doc?.editable)}
                onNudgeIn={() => wallActionsRef.current.nudge(-1)}
                onNudgeOut={() => wallActionsRef.current.nudge(1)}
                onStraighten={() => {
                  const index = wallPickIndex ?? wallEdit?.selected;
                  if (index == null) return;
                  void (async () => {
                    const reply = await api.roomCurve(index, 0);
                    if (!reply.ok) {
                      notify(reply.reason ?? 'That wall could not be straightened');
                      return;
                    }
                    if (reply.doc) setDoc(reply.doc as Doc);
                    showStatus(`Wall ${index + 1} straightened`);
                  })();
                }}
                onAddCorner={() => {
                  const index = wallPickIndex ?? wallEdit?.selected;
                  if (index == null) return;
                  void (async () => {
                    const reply = await api.roomCornerAdd(index);
                    if (!reply.ok) {
                      notify(reply.reason ?? 'Corner could not be added');
                      return;
                    }
                    if (reply.doc) setDoc(reply.doc as Doc);
                    // Pick the new corner, so Remove corner takes the same one out.
                    setWallPickIndex(index + 1);
                    showStatus(`Corner added on wall ${index + 1}`);
                  })();
                }}
                onRoundCorner={(radius) => {
                  const index = wallPickIndex ?? wallEdit?.selected;
                  if (index == null) return;
                  void (async () => {
                    const reply = await api.roomCornerRound(index, radius);
                    if (!reply.ok) {
                      notify(reply.reason ?? 'Corner could not be rounded');
                      return;
                    }
                    if (reply.doc) setDoc(reply.doc as Doc);
                    showStatus(`Corner on wall ${index + 1} rounded`);
                  })();
                }}
                onDone={() => {
                  if (refineRoomOpen) {
                    closeRoomWorkspace();
                    closeOverlay('wall-edit');
                    showStatus('Room layout workspace closed');
                    return;
                  }
                  closeOverlay('wall-edit');
                  setWallPickIndex(null);
                  showStatus('Wall edit off');
                }}
              />
            )}
              </>
            )}
            </div>
            )}
              </div>
            ) : view === 'plan' && tool.tool.kind === 'stamp' ? (
              <div className="toolbar rs-context">
              <div className="tool-options rs-bar" role="group" aria-label="Placing">
                <span className="tool-options-label">Rotation</span>
                <button
                  type="button"
                  className="tool-options-chip is-mono"
                  onClick={() => turnWhilePlacing(15)}
                  data-tooltip="Turn the next copy 15° (R). Shift+R turns back, [ ] turns 90°"
                >
                  {placeTurn}°
                </button>
              </div>
              </div>
            ) : (
              <OptionRow label={stepTitle} options={stepView.options} />
            )}
          </div>
        )}
      </header>

      {hoverTip && (
        <div
          className={`app-hover-tip is-${hoverTip.placement}`}
          role="tooltip"
          style={{ left: hoverTip.left, top: hoverTip.top }}
          ref={(el) => {
            // Centered on its control, but never past the window's edge.
            if (!el) return;
            const half = el.offsetWidth / 2 + 8;
            const left = Math.max(half, Math.min(window.innerWidth - half, hoverTip.left));
            el.style.left = `${left}px`;
            el.style.setProperty('--tip-arrow', `${hoverTip.left - left}px`);
          }}
        >
          {hoverTip.text}
        </div>
      )}

      <div
        className={`body${
          (railOpen || view === 'inventory') && !seatFullBleed && !welcomeMode && !refineRoomOpen ? '' : ' is-rail-hidden'
        }${
          inspectorShown && !welcomeMode && !refineRoomOpen ? '' : ' is-inspector-hidden'
        }${createDialogOpen && doc && !welcomeMode ? ' is-create-open' : ''}${welcomeMode ? ' is-welcome' : ''}${calculatorOpen ? ' is-calculator-open' : ''}${
          refineRoomOpen ? ' is-refine-open' : ''
        }${planDock ? ' is-plan-dock' : ''}${planDock && !dockOpen ? ' is-dock-closed' : ''}${
          planDock && leftShown ? ` is-left-open${drawSide !== 'left' ? ' is-draw-apart' : ''}` : ''
        }${planDock && inspectorShown ? ' is-right-open' : ''}${stackColumns ? ' is-columns-stacked' : ''}`}
        style={
          planDock
            ? ({
                '--dock-w': `${Math.round(dockWidth)}px`,
                '--inspector-w': `${rightWidth}px`,
              } as CSSProperties)
            : undefined
        }
      >
        {planDock && dockOpen && (
          <button
            ref={dockResizeRef}
            type="button"
            className={`dock-resize${dockResizing ? ' is-dragging' : ''}`}
            aria-label="Resize panel"
            data-tooltip="Drag to resize · arrow keys adjust"
            onPointerDown={beginDockResize}
            onKeyDown={(event) => {
              // The drag is a pointer gesture, so the width needs a keyboard
              // route too or the panel size is mouse-only.
              const step = event.shiftKey ? 32 : 8;
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                setDockWidth((w) => Math.min(DOCK_MAX_WIDTH, w + step));
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                setDockWidth((w) => Math.max(DOCK_MIN_WIDTH, w - step));
              }
            }}
          />
        )}
        {view === 'plan' && doc && (
          <div className="rs-bottom">
          <div className="rs-view rs-bar" role="region" aria-label="View">
            {/* First, so Top, Front, Side and 3D stay under the pointer in every view. */}
            <div className="rs-view-modes" role="radiogroup" aria-label="Top, front, side, or 3D view">
              {(['top', 'front', 'side', '3d'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={planView === id}
                  className={planView === id ? 'is-on' : ''}
                  data-no-tooltip
                  onClick={() => {
                    setPlanView(id);
                    showStatus(`${planViewLabel(id)} view`, 2200);
                  }}
                >
                  {planViewLabel(id)}
                </button>
              ))}
            </div>
            <div ref={setZoomSlot} className="rs-view-slot" />
          </div>
          <EditorToolRail
            workspaces={[
              {
                id: 'layouts',
                more: true,
                group: 'Plan',
                label: 'Show Setup',
                icon: <IconGrid size={17} />,
                active: workspace.mode === 'setup',
                // Reachable without a room: the brief is what you write BEFORE
                // there is anything to draw, and gating it behind a room is
                // what made the headcount a throwaway value in New Plan.
                disabled: false,
                onClick: () => runCommand(workspace.mode === 'setup' ? 'mode.none' : 'mode.setup'),
              },
              {
                id: 'room-workspace',
                group: 'Plan',
                label: 'Room',
                icon: <IconRoomOutline size={17} />,
                active: workspace.mode === 'room-layout' || wallsEditArmed,
                disabled: !doc.editable,
                onClick: startRoom,
                secondary: doc.hasRoom
                  ? {
                      label: 'Room layout',
                      onClick: () => openRoomEditWorkspace('room'),
                    }
                  : undefined,
              },
              {
                id: 'stage-workspace',
                group: 'Plan',
                label: 'Stage',
                icon: <IconStageDeck size={17} />,
                active: buildStageOpen,
                disabled: !doc.editable || !doc.hasRoom,
                onClick: () => setBuildStageOpen(true),
              },
              {
                id: 'seating-workspace',
                group: 'Plan',
                label: 'Seating',
                icon: <IconChair size={17} />,
                active: seatingOpen,
                disabled: !doc.editable || !doc.hasRoom,
                onClick: () => openOverlay('seating'),
              },
              {
                id: 'assets',
                group: 'Library',
                label: 'Add gear',
                icon: <IconPlus size={17} />,
                active: workspace.mode === 'place',
                disabled: !doc.editable,
                onClick: () => runCommand(workspace.mode === 'place' ? 'mode.none' : 'mode.place'),
              },
              {
                id: 'files',
                more: true,
                group: 'Library',
                label: 'Files',
                icon: <IconFolder size={17} />,
                active: workspace.mode === 'browse',
                onClick: () => runCommand(workspace.mode === 'browse' ? 'mode.none' : 'mode.browse'),
              },
              {
                id: 'draw',
                more: true,
                group: 'More',
                label: 'All tools',
                icon: <IconDrawLine size={17} />,
                active: workspace.mode === 'draw',
                disabled: !doc.editable,
                onClick: () => runCommand(workspace.mode === 'draw' ? 'mode.none' : 'mode.draw'),
              },
              {
                id: 'calculator',
                more: true,
                group: 'More',
                label: 'Calculate',
                icon: <IconCalculator size={17} />,
                active: calculatorOpen,
                onClick: () => calculatorOpen ? closeOverlay('calculator') : openOverlay('calculator'),
              },
            ]}
            tools={[
              {
                id: 'select',
                label: 'Select / move',
                shortcut: 'V',
                icon: <IconPointer size={16} />,
                active: !texting3d && isPressed(tool, SELECT),
                onClick: () => {
                  enterMode('canvas');
                  setLastCommandId('tool.select');
                  dispatchTool({ type: 'pick', choice: SELECT });
                },
              },
              {
                id: 'direct-select',
                more: true,
                label: 'Edit points',
                shortcut: 'A',
                icon: <IconDirectSelect size={16} />,
                active: isPressed(tool, DIRECT_SELECT),
                onClick: () => {
                  if (workspace.mode !== 'draw' && workspace.mode !== 'inspect') enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'pick', choice: DIRECT_SELECT });
                  if (refusal) notify(refusal);
                },
              },
              {
                id: 'hand',
                more: true,
                label: 'Pan canvas',
                shortcut: 'H',
                icon: <IconHand size={16} />,
                active: isPressed(tool, HAND),
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: HAND });
                  if (refusal) notify(refusal);
                },
              },
              {
                id: 'measure',
                label: 'Measure',
                shortcut: 'M',
                icon: <IconRuler size={16} />,
                active: isPressed(tool, MEASURE),
                onClick: () => {
                  if (workspace.mode !== 'draw' && workspace.mode !== 'inspect') enterMode('canvas');
                  toggleMeasure();
                },
              },
              ...(
                [
                  ['line', 'Line', 'L', IconDrawLine],
                  ['rect', 'Rectangle', 'R', IconDrawRect],
                  ['ellipse', 'Ellipse', 'E', IconDrawEllipse],
                ] as const
              ).map(([shape, label, key, Icon]) => ({
                id: shape,
                more: shape === 'ellipse',
                group: 'Draw',
                label,
                shortcut: key,
                icon: <Icon size={16} />,
                active: isPressed(tool, drawChoice(shape)),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: drawChoice(shape) });
                  if (refusal) notify(refusal);
                },
              })),
              {
                id: 'arc',
                more: true,
                label: 'Arc',
                icon: <IconDrawArc size={16} />,
                active: isPressed(tool, arcChoice),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: arcChoice });
                  if (refusal) notify(refusal);
                },
              },
              {
                id: 'add-text',
                label: 'Add text',
                shortcut: 'T',
                icon: <IconText size={16} />,
                active: texting3d || isPressed(tool, labelChoice(annotationDraft.trim() || 'Text')),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  setLastCommandId('tool.text');
                  activateTextTool();
                },
              },
              {
                id: 'dimension',
                group: 'Draw',
                label: 'Dimension',
                shortcut: 'D',
                icon: <IconDimension size={16} />,
                active: isPressed(tool, DIMENSION),
                disabled: !canCreateDimension,
                onClick: () => {
                  enterMode('canvas');
                  setLastCommandId('tool.dimension');
                  toggleDimension();
                },
              },
              {
                id: 'power-cable',
                more: true,
                group: 'Systems',
                label: 'Power run',
                icon: <IconCablePower size={16} />,
                active: isPressed(tool, powerCableChoice),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: powerCableChoice });
                  if (refusal) notify(refusal);
                },
              },
              {
                id: 'signal-cable',
                more: true,
                label: 'Signal run',
                icon: <IconCableSignal size={16} />,
                active: isPressed(tool, signalCableChoice),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'toggle', choice: signalCableChoice });
                  if (refusal) notify(refusal);
                },
              },
              {
                id: 'cable-mode',
                more: true,
                label: 'Cable mode',
                icon: <IconCableSignal size={16} />,
                active: cableMode,
                onClick: () => runCommand('view.cable-mode'),
              },
              {
                id: 'av-pair',
                more: true,
                label: 'Projector + screen',
                icon: <IconStar size={16} />,
                active: isPressed(tool, avPairChoice),
                disabled: !doc.editable,
                onClick: () => {
                  enterMode('canvas');
                  const { refusal } = dispatchTool({ type: 'pick', choice: avPairChoice });
                  if (refusal) notify(refusal);
                  else showStatus('Click where the screen should sit; projector and throw follow', 5000);
                },
              },
            ].filter((entry) => planView === 'top' || !(planView === '3d' ? FLAT_ONLY_TOOLS : TOP_ONLY_TOOLS).has(entry.id))}
          />
          <div className="rs-show rs-bar" role="region" aria-label="On the plan">
            <button
              type="button"
              className={snapStep > 0 || objectSnap ? 'is-on' : ''}
              aria-haspopup="menu"
              aria-expanded={toolbarMenu?.kind === 'snap'}
              data-tooltip="Snap to the grid and to other items (S)"
              onClick={(event) => toggleToolbarMenu('snap', event.currentTarget)}
            >
              Snap
            </button>
            <button
              type="button"
              className={workTab === 'panes' && inspectorShown && isLayersOpen(panelLayout) ? 'is-on' : ''}
              data-tooltip="Show, hide and lock parts of the plan"
              onClick={toggleLayers}
            >
              Layers
            </button>
            <button
              type="button"
              aria-label="View options"
              aria-haspopup="menu"
              aria-expanded={toolbarMenu?.kind === 'view'}
              data-tooltip="Grid, floors, sheet color and turning the view"
              onClick={(event) => toggleToolbarMenu('view', event.currentTarget)}
            >
              View
            </button>
          </div>
          {askBox}
          </div>
        )}
        {cableDockShown && doc && (
          <div className="rs-cables">
            <CablePanel
            units={unitSystem}
            onHeight={setCableDockHeight}
            report={patchReport}
            editable={doc.editable}
            activeId={activePatchId}
            selectedId={selectedIds.length === 1 ? selectedIds[0]! : null}
            onActive={(id, row) => {
              setActivePatchId(id);
              // Show the user both ends of the cable on the plan.
              const ids = [row?.fromId, row?.toId].filter((v): v is number => typeof v === 'number');
              if (ids.length && planView === 'top') {
                keepStep.current = true;
                setSelectionScope(null);
                setSelectedIds(ids);
              }
            }}
            onReport={(report, next) => {
              setPatchReport(report);
              if (next) setDoc(next as Doc);
            }}
            onPickRun={(id) => {
              keepStep.current = true;
              setActivePatchId(null);
              setSelectionScope(null);
              setSelectedIds([id]);
            }}
            onStatus={(message) => showStatus(message, 3000)}
            onError={notify}
            onExportPullSheet={() => void exportPullSheet()}
            onClose={() => {
              cablesByStep.current = false;
              setCableMode(false);
              setActivePatchId(null);
            }}
          />
          </div>
        )}
        {view !== 'plan' && <div className="rs-bottom is-ask-only">{askBox}</div>}
        <aside className="rail" aria-hidden={!(railOpen || view === 'inventory') || refineRoomOpen}>
          {planDock && (
            <div className="panel-tabs-row">
              <div className="panel-tabs" role="tablist" aria-label="Library">
              {(
                [
                  ['gear', 'Gear', 'Your inventory and stock gear, by category'],
                  ['lists', 'Lists', 'Gear lists from jobs'],
                  ['pull', 'Pull sheet', 'What this plan needs against stock'],
                  ['files', 'Files', 'Recent plans, collections and folders'],
                ] as const
              ).map(([id, label, tip]) => {
                const selected =
                  id === 'files'
                    ? workspace.mode !== 'place'
                    : workspace.mode === 'place' &&
                      equipmentSource === (id === 'gear' ? 'inventory' : id === 'lists' ? 'gear' : 'plan');
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-tooltip={tip}
                    onClick={() => {
                      if (id === 'files') {
                        enterMode('browse');
                        return;
                      }
                      setEquipmentSource(id === 'gear' ? 'inventory' : id === 'lists' ? 'gear' : 'plan');
                      enterMode('place');
                    }}
                  >
                    {label}
                  </button>
                );
              })}
              </div>
              <button
                type="button"
                className="panel-tabs-close"
                aria-label="Hide library"
                data-tooltip="Close"
                onClick={() => runCommand('mode.none')}
              >
                <IconClose size={12} />
              </button>
            </div>
          )}
          <div className="dock-body">
          {view === 'inventory' ? (
            <>
              <div className="search">
                <IconSearch size={13} />
                <input
                  aria-label="Search inventory"
                  placeholder="Search inventory…"
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                />
              </div>
              <div className="seg seg-wide">
                <button
                  className={libGrouping === 'category' ? 'is-on' : ''}
                  aria-pressed={libGrouping === 'category'}
                  onClick={() => {
                    setLibGrouping('category');
                    setLibDept(null);
                  }}
                >
                  Category
                </button>
                <button
                  className={libGrouping === 'department' ? 'is-on' : ''}
                  aria-pressed={libGrouping === 'department'}
                  onClick={() => {
                    setLibGrouping('department');
                    setLibCategory(null);
                  }}
                >
                  Department
                </button>
              </div>

              <ul className="file-list">
                <li>
                  <button
                    className={libDept === null && libCategory === null ? 'active' : ''}
                    onClick={() => {
                      setLibDept(null);
                      setLibCategory(null);
                    }}
                  >
                    <span className="fname">All items</span>
                    <span className="num" style={{ color: 'var(--ink-3)' }}>{inventory?.total ?? 0}</span>
                  </button>
                </li>

                {libGrouping === 'department'
                  ? (inventory?.departmentGroups ?? []).map((group) => (
                      <li key={group.group} className="rail-group">
                        <span className="rail-group-title">{group.group}</span>
                        <ul>
                          {group.departments.map((d) => (
                            <li key={d.name}>
                              <button className={libDept === d.name ? 'active' : ''} onClick={() => setLibDept(d.name)}>
                                <span className="fname">{d.name}</span>
                                <span className="num" style={{ color: 'var(--ink-3)' }}>{d.count}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))
                  : inventory?.groups.map((group) => (
                      <li key={group.layer} className="rail-group">
                        <span className="rail-group-title">{group.label}</span>
                        <ul>
                          {group.categories.map((c) => (
                            <li key={c.id}>
                              <button
                                className={libCategory === c.id ? 'active' : ''}
                                onClick={() => setLibCategory(libCategory === c.id ? null : c.id)}
                              >
                                <span className="fname">{c.label}</span>
                                <span className="num" style={{ color: 'var(--ink-3)' }}>{c.count}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
              </ul>
            </>
          ) : view === 'gear' ? (
            <>
              <div className="search">
                <IconSearch size={13} />
                <input
                  aria-label="Search gear list"
                  placeholder="Search gear…"
                  value={gearQuery}
                  onChange={(e) => setGearQuery(e.target.value)}
                />
              </div>
              {gear ? (
                <ul className="file-list">
                  {sortByGearGroup(gear.lists[gearIndex]?.departments ?? [], (d) => departmentGroup(d.name)).map((d) => (
                    <li key={d.id}>
                      <button
                        onClick={() => {
                          const el = document.getElementById(`dept-${d.id}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                      >
                        <span className="fname">{d.name}</span>
                        <span className="num" style={{ color: 'var(--ink-3)' }}>
                          {d.items.filter((i) => !i.note).length}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="file-list">
                  <li className="empty">
                    Import a gear list PDF from your rental system, or open one you have already saved.
                  </li>
                  <li style={{ padding: '8px 2px', display: 'grid', gap: 6 }}>
                    <button className="btn-outline" onClick={importGear} style={{ justifyContent: 'center' }}>
                      Import PDF…
                    </button>
                    <button className="btn-outline" onClick={openGear} style={{ justifyContent: 'center' }}>
                      Open gear list…
                    </button>
                    <button className="btn-outline" onClick={() => void newGear()} style={{ justifyContent: 'center' }}>
                      New blank list…
                    </button>
                  </li>
                </ul>
              )}
            </>
          ) : (
            <>
              {/* Four tabs in a 2x2 grid used to sit here, costing two rows
                  before the rail showed anything. They were also two different
                  kinds of control wearing one costume: "Equipment" called
                  `enterMode('place')` — it was the Place button from the mode
                  strip — while the other three pick a source WITHIN Browse.
                  `railSource === 'equipment'` is exactly `mode === 'place'`, so
                  the rail now shows the three real sources, on one row, only in
                  the mode they belong to. Switching between equipment and plans
                  is what the mode strip is for. */}
              {planRailSource !== 'equipment' && (
              <nav className="rail-source-tabs" aria-label="Plan browser source">
                <button
                  className={planRailSource === 'recent' ? 'active' : ''}
                  onClick={() => dispatchWorkspace({ type: 'browse-source', source: 'recent' })}
                  aria-pressed={planRailSource === 'recent'}
                >
                  Recent
                </button>
                <button
                  className={planRailSource === 'collections' ? 'active' : ''}
                  onClick={() => dispatchWorkspace({ type: 'browse-source', source: 'collections' })}
                  aria-pressed={planRailSource === 'collections'}
                  title="Organize plans without moving their files"
                >
                  Folders
                </button>
                <button
                  className={planRailSource === 'folder' ? 'active' : ''}
                  onClick={() => {
                    if (folder) dispatchWorkspace({ type: 'browse-source', source: 'folder' });
                    else void openFolder();
                  }}
                  aria-pressed={planRailSource === 'folder'}
                >
                  Browse
                </button>
              </nav>
              )}

              {planRailSource === 'collections' ? (
                <section className="plan-folders-panel" aria-label="Organized plan folders">
                  <div className="plan-folder-heading">
                    <nav className="plan-folder-breadcrumbs" aria-label="Plan folder location">
                      <button
                        className={!selectedPlanFolder ? 'current' : ''}
                        onClick={() => {
                          setSelectedPlanFolderId(null);
                          setPlanFolderEditor(null);
                        }}
                      >
                        Plan folders
                      </button>
                      {planFolderBreadcrumbs.map((crumb) => (
                        <span className="plan-folder-crumb" key={crumb.id}>
                          <span aria-hidden="true">›</span>
                          <button
                            className={crumb.id === selectedPlanFolder?.id ? 'current' : ''}
                            onClick={() => {
                              setSelectedPlanFolderId(crumb.id);
                              setPlanFolderEditor(null);
                            }}
                          >
                            {crumb.name}
                          </button>
                        </span>
                      ))}
                    </nav>
                    <button
                      className="icon-btn"
                      onClick={() => {
                        setPlanFolderDraft('');
                        setPlanFolderEditor({ kind: 'create' });
                      }}
                      title={selectedPlanFolder ? 'Create subfolder' : 'Create plan folder'}
                      aria-label={selectedPlanFolder ? 'Create subfolder' : 'Create plan folder'}
                      disabled={busy}
                    >
                      <IconPlus size={14} />
                    </button>
                  </div>

                  <p className="plan-folder-note">
                    {selectedPlanFolder
                      ? selectedPlanFolder.description || 'Plans stay in their original locations. A plan can be filed in more than one folder.'
                      : 'Organize by client, venue, quarter, or year without moving the original files.'}
                  </p>

                  <button
                    type="button"
                    className="plan-folder-workspace-launch"
                    onClick={() => setPlanFolderWorkspaceOpen(true)}
                    disabled={!planFolders || busy}
                  >
                    <span className="plan-folder-workspace-launch-icon"><IconFolder size={15} /></span>
                    <span>
                      <strong>Open Folder Workspace</strong>
                      <small>Virtual folders: search, notes, status; files stay on disk</small>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </button>

                  {planFolders?.notice && (
                    <div className="plan-folder-warning" role="status">
                      <IconWarning size={13} />
                      <span>{planFolders.notice}</span>
                    </div>
                  )}

                  {planFolderEditor && (
                    <form className="plan-folder-editor" onSubmit={submitPlanFolder}>
                      <label htmlFor="plan-folder-name">
                        {planFolderEditor.kind === 'rename'
                          ? 'Rename folder'
                          : selectedPlanFolder
                            ? `New folder inside ${selectedPlanFolder.name}`
                            : 'New top-level folder'}
                      </label>
                      <input
                        id="plan-folder-name"
                        autoFocus
                        maxLength={80}
                        placeholder={
                          selectedPlanFolder ? 'Example: Q1 or Main Ballroom' : 'Example: 2026 or Acme Events'
                        }
                        value={planFolderDraft}
                        onChange={(event) => setPlanFolderDraft(event.target.value)}
                      />
                      <span className="plan-folder-editor-actions">
                        <button
                          className="btn-primary"
                          type="submit"
                          disabled={!planFolderDraft.trim() || busy}
                        >
                          {planFolderEditor.kind === 'rename' ? 'Rename' : 'Create'}
                        </button>
                        <button
                          className="btn-outline"
                          type="button"
                          onClick={() => {
                            setPlanFolderEditor(null);
                            setPlanFolderDraft('');
                          }}
                          disabled={busy}
                        >
                          Cancel
                        </button>
                      </span>
                    </form>
                  )}

                  {selectedPlanFolder && (
                    <>
                      <div className="plan-folder-actions">
                        <button className="btn-outline" onClick={addPlansToSelectedFolder} disabled={busy}>
                          <IconPlus size={13} />
                          Add plans…
                        </button>
                        <button
                          className="btn-outline"
                          onClick={addCurrentPlanToSelectedFolder}
                          disabled={!doc || busy}
                          title={doc ? `Add ${doc.name}` : 'Open a plan first'}
                        >
                          <IconFile size={13} />
                          Add open plan
                        </button>
                      </div>
                      <div className="plan-folder-manage">
                        <button
                          className="link-btn"
                          onClick={() => {
                            setPlanFolderDraft(selectedPlanFolder.name);
                            setPlanFolderEditor({
                              kind: 'rename',
                              folderId: selectedPlanFolder.id,
                            });
                          }}
                          disabled={busy}
                        >
                          <IconEdit size={12} />
                          Rename
                        </button>
                        <button className="link-btn is-danger" onClick={deletePlanFolder} disabled={busy}>
                          <IconTrash size={12} />
                          Remove
                        </button>
                      </div>
                    </>
                  )}

                  <div className="plan-folder-content">
                    <div className="section-title">
                      <span>{selectedPlanFolder ? 'Subfolders' : 'Folders'}</span>
                      {visiblePlanFolders.length > 0 && <span className="num">{visiblePlanFolders.length}</span>}
                    </div>
                    <ul className="file-list plan-folder-list">
                      {visiblePlanFolders.map((candidate) => {
                        const childCount =
                          planFolders?.folders.filter((folder) => folder.parentId === candidate.id).length ?? 0;
                        const planCount =
                          planFolders?.plans.filter((plan) => plan.folderId === candidate.id).length ?? 0;
                        return (
                          <li key={candidate.id}>
                            <button
                              className="plan-folder-entry"
                              onClick={() => {
                                setSelectedPlanFolderId(candidate.id);
                                setPlanFolderEditor(null);
                              }}
                              title={`Open ${candidate.name}`}
                            >
                              <span
                                className="plan-folder-entry-colour"
                                style={{ background: candidate.color ?? 'var(--ink-3)' }}
                                aria-hidden="true"
                              />
                              <IconFolder size={15} />
                              <span className="plan-folder-copy">
                                <span className="fname">{candidate.name}</span>
                                <span className="plan-folder-meta">
                                  {childCount
                                    ? `${childCount} subfolder${childCount === 1 ? '' : 's'}`
                                    : `${planCount} plan${planCount === 1 ? '' : 's'}`}
                                  {childCount > 0 && planCount > 0
                                    ? ` · ${planCount} plan${planCount === 1 ? '' : 's'}`
                                    : ''}
                                </span>
                              </span>
                              {candidate.favorite && <span className="plan-folder-favorite" title="Favorite folder"><IconStar size={12} filled /></span>}
                              <span className="plan-folder-chevron" aria-hidden="true">›</span>
                            </button>
                          </li>
                        );
                      })}
                      {visiblePlanFolders.length === 0 && (
                        <li className="empty">
                          {selectedPlanFolder
                            ? 'No subfolders here. Use + to create one.'
                            : 'No folders yet. Create one for a client, venue, quarter, or year.'}
                        </li>
                      )}
                    </ul>

                    {selectedPlanFolder && (
                      <>
                        <div className="section-title plan-folder-plans-title">
                          <span>Plans</span>
                          {visibleFolderPlans.length > 0 && <span className="num">{visibleFolderPlans.length}</span>}
                        </div>
                        <ul className="file-list plan-folder-plan-list">
                          {visibleFolderPlans.map((plan) => (
                            <li className={`plan-folder-plan${plan.missing ? ' is-missing' : ''}`} key={plan.path}>
                              <FileRow
                                path={plan.path}
                                name={plan.name}
                                extension={plan.extension}
                                size={plan.missing ? undefined : plan.size}
                                active={doc?.path === plan.path}
                                unavailable={plan.missing}
                                disabled={busy}
                                badge={
                                  <span className={`plan-folder-status is-${plan.status}`}>
                                    {plan.status === 'review'
                                      ? 'In review'
                                      : plan.status[0].toUpperCase() + plan.status.slice(1)}
                                  </span>
                                }
                                detail={plan.missing ? plan.unavailableMessage ?? 'Original file missing' : plan.sourceFolder}
                                title={
                                  plan.missing
                                    ? `${plan.unavailableMessage ?? 'Original file not found'}:\n${plan.path}`
                                    : `${plan.path}\n${formatBytes(plan.size)}`
                                }
                                onOpen={() => void load(plan.path)}
                                onReveal={plan.missing ? undefined : () => revealPath(plan.path)}
                                actions={[
                                  { id: 'duplicate', label: 'Start from this (open a copy)', disabled: plan.missing, onSelect: () => duplicateRecent(plan.path) },
                                  { id: 'rename', label: 'Rename…', disabled: plan.missing, onSelect: () => askRename(plan.path, plan.name) },
                                  {
                                    id: 'remove-from-folder',
                                    label: `Remove from ${selectedPlanFolder.name}`,
                                    danger: true,
                                    disabled: busy,
                                    onSelect: () => void removePlanFromSelectedFolder(plan.path),
                                  },
                                ]}
                                trailing={
                                  <>
                                    {plan.starred && <span className="plan-folder-plan-star" title="Starred"><IconStar size={12} filled /></span>}
                                    <button
                                      className="plan-folder-remove-plan"
                                      onClick={() => void removePlanFromSelectedFolder(plan.path)}
                                      title="Remove from this folder (does not delete the file)"
                                      aria-label={`Remove ${plan.name} from ${selectedPlanFolder.name}`}
                                      disabled={busy}
                                    >
                                      <IconTrash size={12} />
                                    </button>
                                  </>
                                }
                              />
                            </li>
                          ))}
                          {visibleFolderPlans.length === 0 && (
                            <li className="empty">No plans filed here yet. Add files or the plan currently open.</li>
                          )}
                        </ul>
                      </>
                    )}
                  </div>
                </section>
              ) : planRailSource === 'folder' && folder ? (
                <>
                  <div className="folder-context">
                    <span className="folder-name" title={folder}>{folder.split(/[\\/]/).pop() || folder}</span>
                    <button
                      className="link-btn"
                      onClick={() => {
                        void api
                          .listDirectory(folder)
                          .then((list) => {
                            setEntries(list);
                            setFolderUnavailable(null);
                          })
                          .catch((err) => notify(err instanceof Error ? err.message : String(err)));
                      }}
                    >
                      Refresh
                    </button>
                    <button className="link-btn" onClick={openFolder}>Change…</button>
                  </div>
                  <div className="search">
                    <IconSearch size={13} />
                    <input
                      aria-label="Filter plans in folder"
                      placeholder="Filter plans…"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                  </div>
                  <ul className="file-list">
                    {filtered.map((entry) => (
                      <li key={entry.path}>
                        <FileRow
                          path={entry.path}
                          name={entry.name}
                          extension={entry.extension}
                          size={entry.size}
                          active={doc?.path === entry.path}
                          onOpen={() => void load(entry.path)}
                          onReveal={() => revealPath(entry.path)}
                          actions={[
                            { id: 'duplicate', label: 'Start from this (open a copy)', onSelect: () => duplicateRecent(entry.path) },
                            ...(isPlanFile(entry.extension) ? [{ id: 'rename', label: 'Rename…', onSelect: () => askRename(entry.path, entry.name) }] : []),
                          ]}
                        />
                      </li>
                    ))}
                    {filtered.length === 0 && (
                      <li className="empty">{folderUnavailable ?? 'No plans match that filter.'}</li>
                    )}
                  </ul>
                </>
              ) : planRailSource === 'folder' ? (
                <div className="rail-empty-action">
                  <p className="empty">Choose a folder to browse its plans. Recent plans remain available in the Recent tab.</p>
                  <button className="btn-outline" onClick={openFolder}>
                    <IconFolder size={14} />
                    Choose folder…
                  </button>
                </div>
              ) : planRailSource === 'equipment' ? (
                <div className="equipment-panel">
                  <div className="equipment-source-tabs" role="tablist" aria-label="Gear source">
                    <button
                      type="button"
                      role="tab"
                      className={equipmentSource === 'inventory' ? 'active' : ''}
                      aria-selected={equipmentSource === 'inventory'}
                      onClick={() => setEquipmentSource('inventory')}
                      title={`Inventory (${inventory?.total ?? 0})`}
                    >
                      <span className="tab-label">Inventory</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className={equipmentSource === 'gear' ? 'active' : ''}
                      aria-selected={equipmentSource === 'gear'}
                      onClick={() => setEquipmentSource('gear')}
                      title={gear ? `Gear list (${gear.totals[gearIndex]?.pieces ?? 0})` : 'Gear list'}
                    >
                      <span className="tab-label">Gear list</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className={equipmentSource === 'plan' ? 'active' : ''}
                      aria-selected={equipmentSource === 'plan'}
                      onClick={() => setEquipmentSource('plan')}
                      title={`Pull sheet: what this plan needs against stock (${inventoryTotal.toLocaleString()})`}
                    >
                      <span className="tab-label">Pull sheet</span>
                    </button>
                  </div>
                  {/* Shown while something is actually armed, not always. This
                      explains what the NEXT click will do; with nothing armed
                      the next click does nothing, so the note was 50px of the
                      rail teaching a rule that wasn't in force — every session,
                      long after the gesture was learned. */}
                  {(armedInventoryId || armedGearDescription) && equipmentSource !== 'inventory' && (
                    <div className="equipment-gesture-hint" role="note">
                      <span><strong>Click</strong> to place &middot; <strong>drag</strong> a placed piece to adjust</span>
                      <span>Stays armed &middot; <kbd>Esc</kbd> ends</span>
                    </div>
                  )}
                  {equipmentSource === 'inventory' ? (
                    <AddPanel
                      items={addPanelItems}
                      recentNames={recentInventory.map((row) => row.name)}
                      planView={planView === '3d' ? 'top' : planView}
                      query={paletteQuery}
                      onQuery={setPaletteQuery}
                      focusSearch={addSearchFocus}
                      onSearchFocused={() => setAddSearchFocus(0)}
                      category={addCategory}
                      onCategory={setAddCategory}
                      editable={!!doc?.editable}
                      onPlaceInventory={(id, name) => armInventory(id, name)}
                      onPlaceStock={armInsertLeaf}
                      armedInventoryId={armedInventoryId}
                      armedStockName={armedGearDescription}
                      onCreateItem={() => void openNewItemDialog()}
                      onManageInventory={() => setView('inventory')}
                      units={unitSystem}
                    />
                  ) : equipmentSource === 'gear' ? (
                    <GearPalette
                      lists={gear?.lists ?? []}
                      activeIndex={gearIndex}
                      query={gearQuery}
                      onQuery={setGearQuery}
                      canPlace={!!doc?.editable}
                      armedDescription={armedGearDescription}
                      onPlace={armGear}
                      onManage={() => showWorkspace('gear')}
                    />
                  ) : (
                    <div className="plan-items-palette">
                      <div className="section-title">
                        <span>Pull sheet · live from this plan</span>
                        <span className="num">{inventoryTotal.toLocaleString()}</span>
                      </div>
                      {allocationSummary && (
                        <div className="pull-sheet-summary" role="status">
                          {(
                            [
                              ['short', allocationSummary.short, `${allocationSummary.short} short`, 'Kinds of gear you own too few of', 'is-short'],
                              ['ok', allocationSummary.ok, `${allocationSummary.ok} covered`, 'Kinds of gear you own enough of', ''],
                              [
                                'untracked',
                                allocationSummary.untracked,
                                `${allocationSummary.untracked} no stock count`,
                                'On the plan, but Inventory has no count for them',
                                'is-untracked',
                              ],
                            ] as const
                          ).map(([id, count, label, tip, tone]) =>
                            count > 0 ? (
                              <button
                                key={id}
                                type="button"
                                className={`pull-chip ${tone}`}
                                aria-pressed={activePullFilter === id}
                                title={activePullFilter === id ? 'Show the whole list' : `${tip}. Click to show only these.`}
                                onClick={() => setPullFilter(activePullFilter === id ? null : id)}
                              >
                                {label}
                              </button>
                            ) : id === 'short' ? (
                              <span key={id} className="pull-chip is-ok">Nothing short</span>
                            ) : null,
                          )}
                        </div>
                      )}
                      <div className="search inv-search">
                        <IconSearch size={13} />
                        <input
                          aria-label="Search items in this plan"
                          placeholder="Search placed items…"
                          value={invQuery}
                          onChange={(event) => setInvQuery(event.target.value)}
                        />
                      </div>
                      {(doc?.scene.inventory.length ?? 0) > 0 ? (
                        <ul className="inventory">
                          {pullRows.map(({ line, heading, placeable, ...item }) => (
                              <li key={item.name}>
                                {heading && <div className="pull-drawn-only">On the plan, not pulled</div>}
                                <button
                                  className={placeable ? 'inv-add' : 'inv-add is-cable'}
                                  disabled={!doc?.editable || !placeable}
                                  draggable={!!doc?.editable && placeable}
                                  title={
                                    !placeable
                                      ? `${item.name}, from the cable list`
                                      : doc?.editable
                                        ? `Place another ${item.name}`
                                        : 'This plan is read-only'
                                  }
                                  onClick={() => armGear(item.name)}
                                  onDragStart={(event) => {
                                    event.dataTransfer.effectAllowed = 'copy';
                                    event.dataTransfer.setData('application/x-groundplan-gear', item.name);
                                    event.dataTransfer.setData('application/x-groundplan-label', item.name);
                                    event.dataTransfer.setData('text/plain', item.name);
                                  }}
                                >
                                  <span className="iname">
                                    {item.name}
                                    {item.category && <em className="icat">{item.category}</em>}
                                  </span>
                                  {(() => {
                                    if (!line) {
                                      return <span className="icount num">{item.count}</span>;
                                    }
                                    return (
                                      <span
                                        className={`icount num pull-need is-${line.state}`}
                                        title={
                                          line.owned == null
                                            ? `Need ${item.count} · no stock count recorded`
                                            : line.shortfall > 0
                                              ? `Need ${item.count} · own ${line.owned} · ${line.shortfall} short`
                                              : `Need ${item.count} · own ${line.owned}`
                                        }
                                      >
                                        {item.count}
                                        <small>/{line.owned ?? '?'}</small>
                                        {line.shortfall > 0 && <em>−{line.shortfall}</em>}
                                      </span>
                                    );
                                  })()}
                                  {placeable && <IconPlus size={12} className="inv-plus" />}
                                </button>
                              </li>
                            ))}
                        </ul>
                      ) : (
                        <div className="layer-no-results">
                          <strong>No placed items yet</strong>
                          <span>Drag gear from the library onto the plan.</span>
                        </div>
                      )}
                      <div className="plan-items-exports">
                        <button
                          type="button"
                          onClick={async () => {
                            const saved = await api.scheduleExport(true);
                            if (saved) showStatus(`Exported ${saved.split(/[\\/]/).pop()}`);
                          }}
                        >
                          Counts CSV
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const saved = await api.scheduleExport(false);
                            if (saved) showStatus(`Exported ${saved.split(/[\\/]/).pop()}`);
                          }}
                        >
                          Full schedule
                        </button>
                        <button
                          type="button"
                          className="is-primary"
                          onClick={() => {
                            void (async () => {
                              const owned = (catalogInventory?.items ?? [])
                                .filter((item) => typeof item.quantityOwned === 'number')
                                .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
                              const reply = await api.pullSheetExport(owned);
                              if (reply.cancelled) return;
                              if (reply.ok)
                                showStatus(`Exported pull sheet${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4000);
                              else notify(reply.reason ?? 'Could not export pull sheet');
                            })();
                          }}
                        >
                          Export pull sheet
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <RecoveryPanel
                    entries={recoveries}
                    busy={busy}
                    when={formatRecentTime}
                    onOpen={(entry) => void openRecovery(entry)}
                    onDiscard={(entry) => void dismissRecovery(entry)}
                  />
                  <section className="recent-panel" aria-label="Recent plans">
                    <div className="section-title">
                      <span>Recent plans</span>
                      {recent.length > 0 && <span className="num">{recent.length}</span>}
                    </div>
                    <ul className="file-list recent-list">
                      {recent.map((entry) => (
                        <li key={entry.path}>
                          <FileRow
                            className="recent-file"
                            path={entry.path}
                            name={entry.name}
                            extension={entry.extension}
                            size={entry.unavailable ? undefined : entry.size}
                            detail={entry.unavailable ? entry.unavailableMessage : formatRecentTime(entry.openedAt)}
                            active={doc?.path === entry.path}
                            unavailable={!!entry.unavailable}
                            title={
                              entry.unavailable
                                ? `${entry.unavailableMessage}\n${entry.path}`
                                : `${entry.path}\n${entry.folder} · ${formatBytes(entry.size)} · Opened ${formatRecentTime(entry.openedAt).toLowerCase()}`
                            }
                            onOpen={() => void load(entry.path)}
                            onReveal={() => revealPath(entry.path)}
                            actions={[
                              { id: 'duplicate', label: 'Start from this (open a copy)', disabled: !!entry.unavailable, onSelect: () => duplicateRecent(entry.path) },
                              ...(isPlanFile(entry.extension)
                                ? [{ id: 'rename', label: 'Rename…', disabled: !!entry.unavailable, onSelect: () => askRename(entry.path, entry.name) }]
                                : []),
                              { id: 'forget', label: 'Remove from recent plans', danger: true, onSelect: () => forgetRecent(entry.path) },
                            ]}
                          />
                        </li>
                      ))}
                      {recent.length === 0 && (
                        <li className="empty">Nothing opened yet. Choose a plan or a folder to begin.</li>
                      )}
                    </ul>
                  </section>
                </>
              )}
            </>
          )}
          </div>
        </aside>

        <main
          className={
            `stage is-view-${view}${view === 'plan' && doc?.recovered && !recoveredHidden ? ' has-recovery' : ''}` +
            `${view === 'plan' && doc?.dimensionWarning ? ' has-dimension-warning' : ''}`
          }
        >
          {view === 'plan' && doc && (chrome !== 'normal' || focusLayerId) && (
            <div className="canvas-mode-chips" role="status" aria-live="polite">
              {focusLayerId && (
                <span className="canvas-mode-chip is-focus">
                  <span className="canvas-mode-dot" aria-hidden />
                  Focus: {LAYERS.find((layer) => layer.id === focusLayerId)?.label ?? focusLayerId}
                  <button type="button" onClick={() => runCommand('view.focus-layer-exit')}>
                    Exit
                  </button>
                </span>
              )}
              {chrome !== 'normal' && (
                <span className="canvas-mode-chip">
                  {chrome === 'present' ? 'Presenting' : 'Panels hidden'}
                  <button type="button" onClick={() => setChrome('normal')}>
                    {chrome === 'present' ? 'Esc' : 'Tab'} to show
                  </button>
                </span>
              )}
            </div>
          )}
          {view === 'inventory' ? (
            <InventoryView
              inventory={inventory}
              query={libQuery}
              department={libDept}
              units={unitSystem}
              onChanged={inventoryChanged}
              onRemoved={(name) => setInventoryUndoNotice(`Removed “${name}” from inventory`)}
              canPlace={!!doc?.editable}
              onPlace={(id, name) => {
                armInventory(id, name);
                enterMode('place');
                setEquipmentSource('inventory');
                enterMode('place');
                setView('plan');
              }}
              onError={notify}
              onStatus={showStatus}
              newItemRequest={newAssetRequest}
              onNewItemOpened={clearNewAssetRequest}
              onDrawElevation={(request) => {
                setShapeWizardSeed({
                  baseName: request.baseName,
                  elevationView: request.view,
                  category: request.category as import('../../inventory/classify.js').Category | undefined,
                  planWidth: request.planWidth,
                  planDepth: request.planDepth,
                });
                setShapeWizardOpen(true);
              }}
            />
          ) : view === 'gear' ? (
            gear ? (
              <GearView
                lists={gear.lists}
                totals={gear.totals}
                activeIndex={gearIndex}
                onActiveIndex={setGearIndex}
                query={gearQuery}
                onApplied={(next) => setGear(next as typeof gear)}
                undone={gearUndone}
                onError={notify}
                onStatus={showStatus}
                canPlace={!!doc?.editable}
                notice={gear.notice}
                onInventoryChanged={inventoryChanged}
                onPlace={(description) => {
                  armGear(description);
                  enterMode('place');
                  setEquipmentSource('gear');
                  enterMode('place');
                  setView('plan');
                }}
              />
            ) : (
              <div className="placeholder">
                <BrandTile size={44} className="placeholder-mark" />
                <h1>No gear list open</h1>
                <p>
                  Import a gear list from your rental system, or start a blank one.
                </p>
                <div className="placeholder-actions">
                  <button className="btn-outline" onClick={importGear}>
                    <IconFile />
                    Import PDF…
                  </button>
                  <button className="btn-outline" onClick={openGear}>
                    <IconFolder />
                    Open gear list…
                  </button>
                  <button className="btn-outline" onClick={() => void newGear()}>
                    <IconPlus />
                    New blank list…
                  </button>
                </div>
              </div>
            )
          ) : doc ? (
            <>
            <div className="canvas-with-palette">
              {shellMode === 'place' && (!railOpen || planRailSource !== 'equipment') && (
                <ObjectPalette
                  items={inventoryRows}
                  armedId={armedInventoryId}
                  disabled={!doc.editable}
                  onArm={armInventory}
                  onBrowse={(group) => {
                    setEquipmentSource('inventory');
                    setAddCategory(
                      group === 'tables' || group === 'chairs'
                        ? 'furniture'
                        : group === 'staging'
                          ? 'stage'
                          : group === 'screens' || group === 'projectors' || group === 'av'
                            ? 'production'
                            : group === 'drape'
                              ? 'room'
                              : 'all',
                    );
                    setPaletteQuery(
                      group === 'tables'
                        ? 'table'
                        : group === 'chairs'
                          ? 'chair'
                          : group === 'staging'
                            ? 'stage'
                            : '',
                    );
                    setShellMode('place');
                  }}
                />
              )}
              <div className="plan-canvas-host">
              {(planView === 'top' || planView === '3d') && doc && (
                <FloorsControl
                  info={floorsInfo}
                  units={unitSystem}
                  editable={!!doc.editable}
                  selectionCount={selectedIds.length}
                  open={floorsOpen}
                  onOpenChange={setFloorsOpen}
                  onActive={(id) => void switchFloor(id)}
                  onAdd={() => void editFloor({ op: 'add' })}
                  onUpdate={(id, patch) => void editFloor({ op: 'update', floor: id, ...patch })}
                  onRemove={(id) => void removeFloor(id)}
                  onAddLink={(kind) => void addFloorLink(kind)}
                  onMoveSelection={(id) => void moveSelectionToFloor(id)}
                  onArea={setFloorArea}
                />
              )}
              {placeOnParentId != null && (
                <div className="place-on-banner" role="status">
                  <div className="place-on-banner-visual" aria-hidden>
                    <span className="place-on-layer is-base">Deck</span>
                    <span className="place-on-layer is-next">Next</span>
                  </div>
                  <div className="place-on-banner-copy">
                    <strong>Building on: {placeOnParentName ?? 'selected surface'}</strong>
                    <span>
                      Insert or drop the next piece — it inherits this height and moves with the base.
                      Esc clears.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => {
                      setPlaceOnParentId(null);
                      setPlaceOnParentName(null);
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}
              {doc.editable && quickHudsShown && selectedIds.length === 1 && !selectionIsMarkup && (
                <div className="selection-repeat-hud" role="toolbar" aria-label="Array selection">
                  <span className="selection-repeat-hud-label">Array</span>
                  <div className="seg repeat-dirs" role="group" aria-label="1-row direction">
                    {(
                      [
                        ['left', '←'],
                        ['up', '↑'],
                        ['down', '↓'],
                        ['right', '→'],
                      ] as const
                    ).map(([dir, glyph]) => (
                      <button
                        key={dir}
                        type="button"
                        className={arrayDirection === dir ? 'is-on' : ''}
                        aria-pressed={arrayDirection === dir}
                        aria-label={dir}
                        onClick={() => setArrayDirection(dir)}
                      >
                        {glyph}
                      </button>
                    ))}
                  </div>
                  <label className="array-hud-field">
                    <span>Cols</span>
                    <input
                      className="num"
                      value={arrayColsDraft}
                      onChange={(e) => setArrayColsDraft(e.target.value)}
                      aria-label="Array columns"
                    />
                  </label>
                  <span className="inv-x">×</span>
                  <label className="array-hud-field">
                    <span>Rows</span>
                    <input
                      className="num"
                      value={arrayRowsDraft}
                      onChange={(e) => setArrayRowsDraft(e.target.value)}
                      aria-label="Array rows"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={() => void arraySelectionGrid()}
                    title="Duplicate on a grid: leave gaps blank to use the item size"
                  >
                    {arrayColsDraft || '…'}×{arrayRowsDraft || '…'}
                  </button>
                </div>
              )}
              {doc.editable && quickHudsShown && planView === 'top' && selectedTableIds.length === 1 && (
                <div
                  className="table-quick-hud"
                  role="toolbar"
                  aria-label="Selected table seating"
                  data-table-id={selectedTableIds[0]}
                >
                  <span className="table-quick-hud-label">Table seating</span>
                  <div className="table-quick-count" role="group" aria-label="Chairs around selected table">
                    <button
                      type="button"
                      aria-label="Remove one chair"
                      disabled={Number(tableSeatsDraft) <= 0}
                      onClick={() => nudgeTableSeats(-1)}
                    >
                      −
                    </button>
                    <output aria-live="polite">{tableSeatsDraft || '0'} chairs</output>
                    <button
                      type="button"
                      aria-label="Add one chair"
                      disabled={Number(tableSeatsDraft) >= 24}
                      onClick={() => nudgeTableSeats(1)}
                    >
                      +
                    </button>
                  </div>
                  <label className="table-quick-gap">
                    <span>Gap</span>
                    <input
                      value={tableChairGapDraft}
                      onChange={(event) => setTableChairGapDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void applyTableSeats();
                      }}
                      aria-label="Chair gap around selected table"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={() => void applyTableSeats()}
                  >
                    Redistribute
                  </button>
                </div>
              )}
              {planView === '3d' && doc ? (
                <Suspense fallback={<div className="plan-3d" aria-busy="true" />}>
                  <Plan3DView
                    zoomSlot={zoomSlot}
                    planName={doc.name}
                    insets={canvasInsets}
                    spot={doc ? viewSpotFor(doc.path) : undefined}
                    fitToken={fitToken}
                    viewRotation={viewRotation}
                    selectionBar={chrome === 'normal'}
                    placing={placing3d}
                    onPlaceAt={(x, y) => {
                      const { effect, refusal } = dispatchTool({ type: 'click', at: { x, y } });
                      void applyToolEffect(effect, refusal);
                    }}
                    onNotice={notify}
                    onTexting={setTexting3d}
                    lookOnly={chrome === 'present'}
                    scene={doc.scene}
                    ceiling={roomCeilingHeight}
                    paper={paper}
                    selectedIds={selectedIds}
                    onSelect={setSelectedIds}
                    onSeated={setSeated3d}
                    units={unitSystem}
                    warningIds={spaceWarningIds}
                    hiddenIds={hidden3dIds}
                    editable={doc.editable}
                    snapStep={snapStep}
                    objectSnap={objectSnap}
                    elevations={elevations3d}
                    floors={multiFloor ? floorsInfo : undefined}
                    onFloor={(id) => void switchFloor(id)}
                    aims={aims3d}
                    onArrange={(mode) => void arrangeSelection(mode)}
                    onCable={async (kind, points) => {
                      if (!doc?.editable) return;
                      // A plain name on purpose: a gear name in it ("to Truss") would
                      // make counts and checks read the run as that gear.
                      const base = kind === 'dmx' ? 'DMX' : kind === 'video' ? 'Video' : kind[0]!.toUpperCase() + kind.slice(1);
                      applied(await api.placeCablePath(`${base} run`, points, kind));
                    }}
                    cableRises={cableRises3d}
                    cableTool={isPressed(tool, powerCableChoice) ? 'power' : isPressed(tool, signalCableChoice) ? 'signal' : null}
                    onCableDone={() => {
                      const choice = isPressed(tool, powerCableChoice) ? powerCableChoice : isPressed(tool, signalCableChoice) ? signalCableChoice : null;
                      if (choice) dispatchTool({ type: 'toggle', choice });
                    }}
                    onAim={(ids, target) => aimInThreeD(ids, target)}
                    onMove={(dx, dy) => moveSelection(dx, dy)}
                    onCopy={(dx, dy) => copySelectionBy(dx, dy)}
                    onRotate={(degrees, pivot) =>
                      pivot && selectedIds.length === 1
                        ? rotateSelectionBy(selectedIds[0]!, degrees, pivot)
                        : rotateSelection(degrees)
                    }
                    onShownBack={(ids) => {
                      shownBackRef.current = ids;
                    }}
                    onLift={liftInThreeD}
                    onAddText={async (text, x, y) => {
                      if (!doc?.editable) return;
                      applied(await api.addLabel(text, x, y));
                    }}
                    onDuplicate={() => void duplicateSelection()}
                    onDelete={() => void deleteSelection()}
                    onDropGear={dropGear}
                    onDropItem={dropItem}
                    followIds={followIds}
                    focusRequest={focusRequest}
                    frame={
                      selection && selectedIds.length === 1 && selection.nodeId === selectedIds[0] && selection.widthUnits > 0 && selection.heightUnits > 0
                        ? {
                            id: selection.nodeId,
                            x: selection.x,
                            y: selection.y,
                            width: selection.widthUnits,
                            height: selection.heightUnits,
                            // Plan degrees (counterclockwise); Properties is clockwise.
                            angle: -(selection.angleDegrees ?? 0),
                          }
                        : null
                    }
                    onResize={(id, width, height) => resizeSelectionTo(id, width, height)}
                    onContextMenu={(info) => {
                      // Same rule as the plan: the menu acts on what is highlighted.
                      if (info.nodeId != null && !selectedIds.includes(info.nodeId)) {
                        setSelectedIds([info.nodeId]);
                      }
                      if (info.nodeId == null && selectedIds.length) setSelectedIds([]);
                      setContextMenu({
                        kind: 'plan',
                        at: { x: info.clientX, y: info.clientY },
                        nodeId: info.nodeId,
                        plan: { x: info.planX, y: info.planY },
                        stack: info.stack,
                      });
                    }}
                  />
                </Suspense>
              ) : planView !== 'top' && doc ? (
                <ElevationCanvas
                  insets={canvasInsets}
                  planView={planView as 'front' | 'side'}
                  fitToken={elevationFit}
                  zoomRequest={zoomRequest}
                  zoomSlot={zoomSlot}
                  audience={elevationSide}
                  onMove={doc.editable && !selectedIds.some((id) => lockedObjectIds.has(id)) ? (dx, dy) => void moveSelection(dx, dy) : undefined}
                  snapStep={snapStep}
                  focusRequest={focusRequest}
                  paper={paper}
                  room={
                    doc.scene.roomExtent
                      ? { ...doc.scene.roomExtent, ceiling: roomCeilingHeight }
                      : null
                  }
                  selectedIds={selectedIds}
                  units={unitSystem}
                  onSelect={setSelectedIds}
                  warningIds={spaceWarningIds}
                  floors={multiFloor ? floorsInfo : undefined}
                  inventory={(inventory?.items ?? []).map((item) => ({
                    name: item.name,
                    view: item.view,
                  }))}
                  items={elevationItemsFor(doc.scene, elevationRoom ?? undefined)}
                />
              ) : (
              <PlanCanvas
              insets={canvasInsets}
              zoomSlot={zoomSlot}
              patchLines={patchLines}
              lockedLayers={lockedLayers}
              onLockedClick={showLockedNotice}
              hiddenObjectIds={hiddenObjectIds}
              lockedObjectIds={lockedObjectIds}
              onUnlockLayer={(layer) => {
                setLockedLayers((current) => {
                  const next = new Set(current);
                  next.delete(layer);
                  return next;
                });
                const label = layer.charAt(0).toUpperCase() + layer.slice(1);
                showStatus(`${label} unlocked · lock it again in Layers`);
              }}
              onContextMenu={(info) => {
                // Right-clicking an object that is not in the selection selects
                // it first. Anything else means the menu acts on something the
                // user cannot see highlighted, which is how people delete the
                // wrong thing.
                if (info.nodeId != null && !selectedIds.includes(info.nodeId)) {
                  setSelectedIds([info.nodeId]);
                }
                if (info.nodeId == null && selectedIds.length) setSelectedIds([]);
                setContextMenu({
                  kind: 'plan',
                  at: { x: info.clientX, y: info.clientY },
                  nodeId: info.nodeId,
                  plan: { x: info.planX, y: info.planY },
                  stack: info.stack,
                });
              }}
              scene={doc.scene}
              visibleLayers={visible}
              floorArea={floorArea}
              focusIds={floorFocusIds}
              paper={paper}
              showGrid={showGrid}
              objectSnap={objectSnap}
              wheelPrimary={wheelPrimary}
              wheelInvertZoom={wheelInvertZoom}
              measureColor={measureColor}
              background={planBackground}
              sightlineMarkers={sightlineMarkers}
              fitToken={fitToken}
              spot={doc ? viewSpotFor(doc.path) : undefined}
              onSpot={(at) => saveSpot(doc.path, at)}
              zoomRequest={zoomRequest}
              focusRequest={focusRequest}
              viewRotation={viewRotation}
              onViewRotationChange={(degrees) => turnView(degrees)}
              levelLabels={levelLabels}
              selection={selectedIds}
              onSelect={(ids) => {
                if (
                  textEditingId != null &&
                  (ids.length !== 1 || ids[0] !== textEditingId)
                ) {
                  void commitTextEditing(true);
                }
                setSelectionScope(null);
                setSelectedIds(ids);
                if (ids.length > 1) {
                  showStatus(
                    `${ids.length.toLocaleString()} selected · Align, nudge, or drag together`,
                    2800,
                  );
                }
              }}
              onStackCandidates={(items) => {
                setStackCandidates(items);
                if (items.length < 2) return;
                const ids = items.map((item) => item.id);
                void api.selectionElevations(ids).then((rows) => {
                  const byId = new Map(standingRef.current(rows).map((row) => [row.id, row.elevation]));
                  setStackCandidates((current) => {
                    if (
                      current.length !== items.length ||
                      current.some((item, index) => item.id !== items[index]?.id)
                    ) {
                      return current;
                    }
                    return current.map((item) => ({
                      ...item,
                      elevation: byId.get(item.id) ?? item.elevation,
                    }));
                  });
                });
              }}
              onStackCycle={(message) => showStatus(message, 2800)}
              placeOnParentId={placeOnParentId}
              warningIds={spaceWarningIds}
              placeOnLabel={placeOnParentName}
              stackSet={stackSet}
              showStackPeek={showStackPeek}
              stackPeekItems={stackCandidates.length >= 2 ? stackCandidates : null}
              onMoveSelection={moveSelection}
              followIds={followIds}
              onDragOutOfWindow={dragSelectionOut}
              clientToPlanRef={clientToPlanRef}
              transformTarget={transformTarget}
              onResizeTo={resizeSelectionTo}
              onBoxSelect={boxSelect}
              stampOutline={stampOutline}
              onRotateBy={rotateSelectionBy}
              editable={doc.editable}
              onCursor={setCursor}
              onDropItem={dropItem}
              onDropGear={dropGear}
              snapStep={snapStep}
              units={unitSystem}
              pointerMode={
                bgCalibratePoints || aimPick
                  ? { mode: 'span', snap: 'none', associate: false, preview: 'measure', parity: bgCalibratePoints?.length ? 'end' : 'start' }
                  : pointerMode
              }
              directPaths={
                tool.tool.kind === 'direct-select' ||
                // A straight line has an end to take hold of without Edit points.
                (tool.tool.kind === 'select' && selectedIds.length === 1 && selection?.nodeId === selectedIds[0] && selection.line?.length != null)
                  ? selection?.pointPaths ?? []
                  : []
              }
              onMovePoint={(pathNodeId, pointIndex, x, y) => {
                void moveSelectionPoint(pathNodeId, pointIndex, x, y);
              }}
              textEditor={
                textEditingId != null
                  ? { nodeId: textEditingId, value: labelDraft }
                  : null
              }
              onEditText={startTextEditing}
              onTextEditorChange={setLabelDraft}
              onTextEditorCommit={() => void commitTextEditing(true)}
              onTextEditorBlur={() => void commitTextEditing(false)}
              onTextEditorCancel={cancelTextEditing}
              wallEdit={wallEditLive ? wallEdit : null}
              arcBulge={arcBulge}
              onPickWall={(index) => {
                setWallPickIndex(index);
                if (!refineRoomOpen) {
                  openOverlay('wall-edit');
                  setRoomWorkspaceFocus('walls');
                } else if (roomWorkspaceFocus !== 'walls') {
                  setRoomWorkspaceFocus('walls');
                }
                showStatus(
                  `Wall ${index + 1} selected · drag to ${wallEditGesture}`,
                  3200,
                );
              }}
              onMoveWallCorner={(index, x, y) => {
                void (async () => {
                  const reply = await api.roomCornerMove(index, x, y);
                  if (!reply.ok) {
                    notify(reply.reason ?? 'That corner could not be moved');
                    return;
                  }
                  if (reply.doc) setDoc(reply.doc as Doc);
                  showStatus(`Corner ${index + 1} moved`);
                })();
              }}
              onWallGesture={(index, gesture, amount) => {
                void (async () => {
                  let reply;
                  if (gesture === 'push') {
                    reply = await api.roomWallOffset(index, amount);
                  } else if (gesture === 'length') {
                    const wall = wallEdit?.walls.find((entry) => entry.index === index);
                    if (!wall) {
                      notify('Select a wall first');
                      return;
                    }
                    reply = await api.roomWallLength(index, wall.length + amount);
                  } else {
                    // Curve through the dragged handle so the bow cannot invert.
                    const wall = wallEdit?.walls.find((entry) => entry.index === index);
                    if (!wall) {
                      notify('Select a wall first');
                      return;
                    }
                    const dx = wall.endX - wall.startX;
                    const dy = wall.endY - wall.startY;
                    const chord = Math.hypot(dx, dy) || 1;
                    const nx = dy / chord;
                    const ny = -dx / chord;
                    const midX = (wall.startX + wall.endX) / 2;
                    const midY = (wall.startY + wall.endY) / 2;
                    if (Math.abs(amount) <= 1) {
                      reply = await api.roomCurve(index, 0);
                    } else {
                      reply = await api.roomCurveThrough(index, {
                        x: midX + nx * amount,
                        y: midY + ny * amount,
                      });
                    }
                  }
                  if (!reply.ok) {
                    notify(reply.reason ?? 'That wall could not be changed');
                    return;
                  }
                  if (reply.doc) setDoc(reply.doc as Doc);
                  showStatus(
                    gesture === 'push'
                      ? `Wall ${index + 1} pushed`
                      : gesture === 'length'
                        ? `Wall ${index + 1} length set`
                        : `Wall ${index + 1} curved`,
                  );
                })();
              }}
              spanFrom={
                bgCalibratePoints
                  ? bgCalibratePoints.length === 1
                    ? bgCalibratePoints[0]!
                    : null
                  : tool.tool.kind === 'span'
                    ? tool.tool.from
                    : null
              }
              pathPoints={tool.tool.kind === 'path' ? tool.tool.points : []}
              pathGuide={
                tool.tool.kind === 'path' &&
                tool.tool.path.what === 'room' &&
                customRoomPrefs?.showGuide &&
                // A trace image is the guide once it is there.
                !planBackground?.visible
                  ? { width: customRoomPrefs.guideWidth, depth: customRoomPrefs.guideDepth }
                  : null
              }
              /*
               * The angle lock belongs to the ROOM being traced.
               *
               * It was applied to every path tool, and the path tool draws
               * cable runs too — so after creating a plan with "Draw custom"
               * (which sets ortho), every cable vertex was silently pulled onto
               * the room's ortho axis and landed somewhere other than the
               * cursor. Shift still constrains a cable by hand; a preference
               * chosen for a different drawing no longer does it invisibly.
               */
              pathAngleLock={
                tool.tool.kind === 'path' && tool.tool.path.what === 'room'
                  ? customRoomPrefs?.angleLock ?? 'free'
                  : 'free'
              }
              readout={
                bgCalibratePoints
                  ? bgCalibratePoints.length >= 2
                    ? { points: bgCalibratePoints }
                    : null
                  : tool.readout
              }
              onFinishRun={
                isPressed(tool, powerCableChoice) || isPressed(tool, signalCableChoice) ? finishRoomOutline : undefined
              }
              onFinishMeasure={
                tool.tool.kind === 'span' && tool.tool.span.what === 'measure'
                  ? () => dispatchTool({ type: 'finish' })
                  : undefined
              }
              onCanvasClick={(at) => {
                if (bgCalibratePoints) {
                  if (bgCalibratePoints.length >= 2) return;
                  const next = [...bgCalibratePoints, at];
                  setBgCalibratePoints(next);
                  return;
                }
                if (aimPick) {
                  setAimPick(null);
                  void aimInThreeD(aimPick, { x: at.x, y: at.y });
                  return;
                }
                const { effect, refusal } = dispatchTool({ type: 'click', at });
                void applyToolEffect(effect, refusal);
              }}
              aimLines={aimLines}
              onToggleHand={() => {
                const { refusal } = dispatchTool({ type: 'toggle', choice: HAND });
                if (refusal) notify(refusal);
              }}
            />
              )}
              {collisionPending && (
                <div className="room-outline-banner collision-banner" role="alertdialog" aria-label="Collision">
                  <IconWarning size={16} />
                  <span>
                    <strong>{formatCollisionPrompt(collisionPending.overlaps)}</strong>
                    <small>Red outline items are already occupying that space.</small>
                  </span>
                  <div className="room-outline-banner-actions">
                    <button
                      type="button"
                      className="btn-solid"
                      disabled={!collisionPending.suggested}
                      onClick={() => void collisionPending.retry({ nudge: true })}
                    >
                      Nudge beside
                    </button>
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => void collisionPending.retry({ allowOverlap: true })}
                    >
                      Allow overlap
                    </button>
                    <button
                      type="button"
                      className="link-btn is-danger"
                      onClick={() => setCollisionPending(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {!bgCalibratePoints && ((awaitingRoomOutline && !doc.hasRoom) || isPressed(tool, roomOutlineChoice)) ? (
                <div className="room-outline-banner" role="status">
                  <IconDrawPolygon size={16} />
                  <span>
                    <strong>
                      {isPressed(tool, roomOutlineChoice)
                        ? 'Click corners to finish the room'
                        : 'Room outline still needed'}
                    </strong>
                    <small>
                      {isPressed(tool, roomOutlineChoice)
                        ? 'Click near the start or press Enter · Esc cancels'
                        : 'Draw corners, finish as a rectangle, or discard this empty plan'}
                    </small>
                  </span>
                  <div className="room-outline-banner-actions">
                    {!isPressed(tool, roomOutlineChoice) && (
                      <button
                        type="button"
                        className="btn-solid"
                        onClick={() => {
                          const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
                          if (refusal) notify(refusal);
                          else setSelectedIds([]);
                        }}
                      >
                        Draw outline
                      </button>
                    )}
                    {isPressed(tool, roomOutlineChoice) && (
                      <button type="button" className="btn-solid" onClick={finishRoomOutline}>
                        Finish
                      </button>
                    )}
                    {(awaitingRoomOutline || !doc.hasRoom) && (
                      <button type="button" className="btn-outline" onClick={() => void finishPendingRoomAsRectangle()}>
                        Finish as rectangle
                      </button>
                    )}
                    {awaitingRoomOutline && !doc.hasRoom && (
                      <button type="button" className="link-btn is-danger" onClick={() => void discardEmptyPlan()}>
                        Discard plan
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
              {aimPick && (
                <div className="room-outline-banner" role="status">
                  <IconFit size={16} />
                  <span>
                    <strong>Click where {aimPick.length === 1 ? 'the light' : `the ${aimPick.length} lights`} should point</strong>
                    <small>On a stage it aims at the deck, elsewhere at the floor · Esc cancels</small>
                  </span>
                  <div className="room-outline-banner-actions">
                    <button type="button" className="link-btn is-danger" onClick={() => setAimPick(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {bgCalibratePoints && (
                <div className="room-outline-banner calibrate-banner" role="status">
                  <IconRuler size={16} />
                  <span>
                    <strong>
                      {bgCalibratePoints.length === 0
                        ? 'Scale the image: click one end of a wall you know'
                        : bgCalibratePoints.length === 1
                          ? 'Click the other end'
                          : 'How long is that wall?'}
                    </strong>
                    {bgCalibratePoints.length < 2 && (
                      <small>{traceSetup ? 'Skip if the image is already the right size' : 'Esc cancels'}</small>
                    )}
                  </span>
                  <div className="room-outline-banner-actions">
                    {bgCalibratePoints.length >= 2 && (
                      <form
                        className="calibrate-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          endBackgroundCalibrate(bgCalibrateLength);
                        }}
                      >
                        <input
                          ref={(input) => {
                            // The canvas takes focus on the click that set the
                            // second point, so focus once it has let go.
                            if (input && document.activeElement !== input && !input.dataset.focused) {
                              input.dataset.focused = '1';
                              window.setTimeout(() => input.focus(), 0);
                            }
                          }}
                          className="calibrate-length num"
                          aria-label="Real length"
                          placeholder={unitSystem === 'metric' ? '12 m' : "40'"}
                          value={bgCalibrateLength}
                          onChange={(event) => setBgCalibrateLength(event.target.value)}
                        />
                        <button type="submit" className="btn-solid" disabled={!bgCalibrateLength.trim()}>
                          Apply
                        </button>
                      </form>
                    )}
                    {bgCalibratePoints.length > 0 && (
                      <button type="button" className="btn-outline" onClick={() => setBgCalibratePoints([])}>
                        Redo
                      </button>
                    )}
                    <button
                      type="button"
                      className={traceSetup ? 'btn-outline' : 'link-btn is-danger'}
                      onClick={() => endBackgroundCalibrate(null)}
                    >
                      {traceSetup ? 'Skip' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}
              <WallEditHud
                open={wallEditLive}
                wallLabel={
                  wallPickIndex != null
                    ? `Wall ${wallPickIndex + 1}`
                    : wallEdit?.selected != null
                      ? `Wall ${wallEdit.selected + 1}`
                      : null
                }
                wallLengthText={(() => {
                  const index = wallPickIndex ?? wallEdit?.selected ?? null;
                  const wall =
                    index != null ? wallEdit?.walls.find((entry) => entry.index === index) : null;
                  return wall ? formatLength(wall.length, unitSystem) : null;
                })()}
                curved={(() => {
                  const index = wallPickIndex ?? wallEdit?.selected ?? null;
                  const wall =
                    index != null ? wallEdit?.walls.find((entry) => entry.index === index) : null;
                  return Boolean(wall?.curved);
                })()}
                wallIndex={wallPickIndex ?? wallEdit?.selected ?? null}
                wallCount={wallEdit?.walls.length ?? 0}
                onPrevWall={() => {
                  const walls = wallEdit?.walls ?? [];
                  if (!walls.length) return;
                  const current = wallPickIndex ?? wallEdit?.selected ?? walls[0]!.index;
                  const at = walls.findIndex((wall) => wall.index === current);
                  const prev = walls[(at - 1 + walls.length) % walls.length]!;
                  setWallPickIndex(prev.index);
                }}
                onNextWall={() => {
                  const walls = wallEdit?.walls ?? [];
                  if (!walls.length) return;
                  const current = wallPickIndex ?? wallEdit?.selected ?? walls[0]!.index;
                  const at = walls.findIndex((wall) => wall.index === current);
                  const next = walls[(at + 1) % walls.length]!;
                  setWallPickIndex(next.index);
                }}
              />
              </div>
            </div>
            </>
          ) : (
            <WelcomeHome
              recent={recent}
              folders={planFolders}
              askName={assistant.app ? shortAppName(assistant.app) : null}
              onAsk={askFrom}
              unsaved={
                <RecoveryPanel
                  entries={recoveries}
                  busy={busy}
                  when={formatRecentTime}
                  onOpen={(entry) => void openRecovery(entry)}
                  onDiscard={(entry) => void dismissRecovery(entry)}
                />
              }
              onNewPlan={() => void openNewPlanDialog()}
              onOpenPlan={() => void openFile()}
              onOpenFolder={() => void openFolder()}
              onImportPdf={() => setPdfImportOpen(true)}
              onOpenPath={(path) => void load(path)}
              onDuplicatePath={duplicateRecent}
              onRevealPath={revealPath}
              onForgetPath={forgetRecent}
              onRenamePath={askRename}
              onOpenFolderWorkspace={(folderId) => {
                if (folderId) setSelectedPlanFolderId(folderId);
                setPlanFolderWorkspaceOpen(true);
              }}
              onOpenShortcuts={() => void runCommand('help.shortcuts')}
              onOpenSettings={() => void runCommand('settings.open')}
              onOpenCommandPalette={() => void runCommand('palette.open')}
              onOpenGuide={() => void runCommand('guide.open')}
              onOpenHelp={(anchor) => toggleToolbarMenu('help', anchor)}
              commandPaletteShortcut={shortcut('K')}
            />
          )}
          {view === 'plan' && doc?.recovered && !recoveredHidden && (
            <div className="recovered-plan-banner" role="alert">
              <IconWarning size={14} />
              <span>
                <strong>Recovered unsaved plan.</strong> Review this version, then save it to keep the work.
              </span>
              <button className="btn-outline" onClick={() => void save(true)}>
                Save a copy…
              </button>
              <button className="btn-outline" onClick={() => setRecoveredHidden(true)}>
                Hide
              </button>
            </div>
          )}
          {view === 'plan' && doc?.dimensionWarning && (
            <div className="dimension-warning-banner" role="alert">
              <IconWarning size={14} />
              <span>
                <strong>Dimension links need attention.</strong> {doc.dimensionWarning}
              </span>
            </div>
          )}
          {crewPacketOpen && doc && (
            <CrewPacketDialog
              planName={doc.name}
              cables={crewPacketCables}
              busy={crewPacketBusy}
              onClose={() => setCrewPacketOpen(false)}
              onExport={(sections, company) => void saveCrewPacket(sections, company)}
              onPullSheet={(company) => void savePullSheetPdf(company)}
              loadCompany={loadPaperworkCompany}
            />
          )}

          {roomAppOpen && roomAppPlan && (
            <RoomAppDialog
              plan={roomAppPlan}
              roomApp={roomApp}
              onBusy={setRoomAppBusy}
              onClose={() => setRoomAppOpen(false)}
              onSaved={(path, opened) => {
                setRoomAppOpen(false);
                showStatus(opened ? 'Opened in the Room App' : `Exported ${path.split(/[\\/]/).pop()}`, 5000);
              }}
            />
          )}

          {templatesOpen && (
            <TemplateLibrary
              kits={layoutKits}
              busy={kitsBusy}
              canApply={!!doc?.editable}
              canSave={!!doc}
              onClose={() => setTemplatesOpen(false)}
              onApply={(kitId, includeCables) => {
                void applyShowKit(kitId, { includeCables }).then((ok) => {
                  if (ok) setTemplatesOpen(false);
                });
              }}
              onSave={(name) => {
                void (async () => {
                  const reply = await api.saveOpenPlanAsKit(name);
                  if (!reply.ok) {
                    notify(reply.reason ?? 'Could not save the template');
                    return;
                  }
                  refreshLayoutKits();
                  showStatus(`Saved template “${name}”`, 4000);
                })();
              }}
              onDelete={(kit) => {
                void (async () => {
                  const ok = await api.confirm({
                    title: 'Delete this template?',
                    message: `“${kit.name}” moves to the Trash.`,
                    detail: 'Plans made from it are not changed.',
                    confirmLabel: 'Delete',
                    danger: true,
                  });
                  if (ok !== true) return;
                  const reply = await api.deleteLayoutKit(kit.id);
                  if (!reply.ok) {
                    notify(reply.reason ?? 'Could not delete the template');
                    return;
                  }
                  refreshLayoutKits();
                  showStatus(`Deleted template “${kit.name}”`, 3500);
                })();
              }}
              onImport={() => {
                void (async () => {
                  const reply = await api.importLayoutKit();
                  if (reply.cancelled) return;
                  if (!reply.ok) {
                    notify(reply.reason ?? 'Could not import the template');
                    return;
                  }
                  refreshLayoutKits();
                  showStatus('Template imported', 3500);
                })();
              }}
            />
          )}

          {printOpen && doc && printPreview && (
            <div
              className="print-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget && !printBusy) setPrintOpen(false);
              }}
            >
              <section className="print-dialog" role="dialog" aria-modal="true" aria-labelledby="print-dialog-title">
                <header className="print-dialog-header">
                  <span className="print-dialog-icon" aria-hidden><IconPrint size={18} /></span>
                  <span className="print-dialog-title">
                    <strong id="print-dialog-title">Print plan to PDF</strong>
                    <small title={doc.name}>{planTitle(doc.name)}</small>
                  </span>
                  <button
                    type="button"
                    className="print-close"
                    onClick={() => setPrintOpen(false)}
                    disabled={printBusy}
                    aria-label="Close print setup"
                    title="Close print setup (Esc)"
                  >
                    ×
                  </button>
                </header>

                <div className="print-dialog-body">
                  <section className="print-preview-pane" aria-label="Sheet preview">
                    <div className="print-preview-heading">
                      <span>
                        <strong>Sheet preview</strong>
                        <small>Visible layers · {printPreview.visibleObjects.toLocaleString()} objects</small>
                      </span>
                      <span className="print-preview-sheet-badge">{printPaper} · {printLandscape ? 'Landscape' : 'Portrait'}</span>
                    </div>
                    <PrintSheetPreview sheets={printPreview.sheets} />
                    <div className="print-preview-meta">
                      <span>
                        <small>Room</small>
                        <strong>
                          {formatLength(printSheet?.roomWidth ?? 0, unitSystem)} × {formatLength(printSheet?.roomHeight ?? 0, unitSystem)}
                        </strong>
                      </span>
                      <span>
                        <small>Paper</small>
                        <strong>
                          {printPreview.sheets.layout.pages.length > 1 ? `${printPreview.sheets.layout.pages.length} sheets · ` : ''}
                          {printPreview.paperLabel}
                        </strong>
                      </span>
                    </div>
                    <div
                      className={`print-fit-callout${
                        printScale === 'fit' ? ' is-info' : printPreview.sheets.layout.drawingFits ? ' is-ok' : ' is-warning'
                      }`}
                      role="status"
                    >
                      <span className="print-fit-icon" aria-hidden>
                        {printPreview.sheets.layout.drawingFits ? <IconFit size={15} /> : <IconWarning size={15} />}
                      </span>
                      <span className="print-fit-copy">
                        <strong>
                          {printScale === 'fit'
                            ? 'Fits on one sheet, not to scale'
                            : printPreview.sheets.layout.onePage
                              ? printLargest?.scaleId === printScale
                                ? 'Largest scale that fits'
                                : 'Fits at this scale'
                              : printPreview.sheets.layout.drawingFits
                                ? 'Drawing fits, legend on its own sheet'
                                : `Prints on ${printPreview.sheets.layout.pages.length} sheets`}
                        </strong>
                        <small>
                          {printScale === 'fit'
                            ? 'Overview only. Don’t measure it.'
                            : printPreview.sheets.layout.drawingFits
                              ? 'Measurable. Scale is on the title block.'
                              : 'Nothing is cut off. Joining edges are marked so the sheets can be taped together.'}
                        </small>
                      </span>
                      {printScale !== 'fit' && !(printPreview.sheets.layout.onePage && printLargest?.scaleId === printScale) && (
                        <span className="print-fit-actions">
                          {printLargest ? (
                            <button
                              type="button"
                              onClick={() => {
                                pickPrintSetup({ scale: printLargest.scaleId, landscape: printLargest.landscape }, false);
                              }}
                            >
                              Use largest that fits
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                pickPrintSetup({ scale: 'fit' });
                              }}
                            >
                              Fit to page
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  </section>

                  <section className="print-settings-pane" aria-label="Print settings">
                    <div className="print-settings-section">
                      <div className="print-settings-title">
                        <span className="num">1</span>
                        <span><strong>Sheet</strong></span>
                      </div>
                      <div className="field">
                        <label htmlFor="p-paper">Paper size</label>
                        <Select id="p-paper" value={printPaper} onChange={(event) =>
                            pickPrintSetup(
                              { paper: event.target.value },
                              printSetupFor(localStorage, doc?.path)?.picked ?? false,
                            )
                          }>
                          {Object.entries(PRINT_PAPERS).map(([id, paper]) => (
                            <option value={id} key={id}>{paper.label}</option>
                          ))}
                        </Select>
                      </div>
                      <div className="print-orientation" role="group" aria-label="Page orientation">
                        {([false, true] as const).map((landscape) => (
                          <button
                            type="button"
                            key={String(landscape)}
                            className={printLandscape === landscape ? 'active' : ''}
                            aria-pressed={printLandscape === landscape}
                            onClick={() => {
                              pickPrintSetup({ landscape });
                            }}
                          >
                            <span className={`print-orientation-page${landscape ? ' is-landscape' : ''}`} aria-hidden />
                            <span>{landscape ? 'Landscape' : 'Portrait'}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="print-settings-section">
                      <div className="print-settings-title">
                        <span className="num">2</span>
                        <span><strong>Scale</strong></span>
                      </div>
                      <div className="field">
                        <label htmlFor="p-scale" className="sr-only">Scale</label>
                        <Select
                          id="p-scale"
                          value={printScale}
                          onChange={(event) => {
                            pickPrintSetup({ scale: event.target.value });
                          }}
                        >
                          {PRINT_SCALES.map((scale) => (
                            <option value={scale.id} key={scale.id}>{scale.label}</option>
                          ))}
                        </Select>
                      </div>
                    </div>

                    <div className="print-settings-section">
                      <div className="print-settings-title">
                        <span className="num">3</span>
                        <span><strong>Title block</strong><small>Optional. Kept with this plan; job number comes from Show info.</small></span>
                      </div>
                      <div className="field">
                        <label htmlFor="p-subtitle">Note</label>
                        <input
                          id="p-subtitle"
                          value={printSubtitle}
                          onChange={(event) => typeSheetText({ sheetNote: event.target.value })}
                          placeholder="For approval, for load-in…"
                          maxLength={80}
                        />
                      </div>
                      <div className="print-issue-row">
                        <div className="field">
                          <label htmlFor="p-drawn-by">Drawn by</label>
                          <input
                            id="p-drawn-by"
                            value={printDrawnBy}
                            onChange={(event) => typeSheetText({ drawnBy: event.target.value })}
                            placeholder="Name or company"
                            maxLength={60}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="p-revision">Revision</label>
                          <input
                            id="p-revision"
                            value={printRevision}
                            onChange={(event) => typeSheetText({ revision: event.target.value })}
                            placeholder="A"
                            maxLength={12}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="print-layer-summary">
                      <span className="print-layer-summary-copy">
                        <IconLayers size={14} />
                        <span>
                          <strong>{visible.size} of {LAYERS.length} layers included</strong>
                          <small>{LAYERS.filter((layer) => visible.has(layer.id)).map((layer) => layer.label).join(' · ') || 'No visible layers'}</small>
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintOpen(false);
                          enterMode('inspect');
                          setInspectorTab('layers');
                        }}
                      >
                        Manage
                      </button>
                    </div>
                  </section>
                </div>

                <footer className="print-dialog-footer">
                  {/* The Export button promised DXF and SVG; they lived only in
                      the … menu. The other formats sit here, beside the PDF. */}
                  <div className="print-dialog-formats" role="group" aria-label="Other formats">
                    {visible.size === 0 ? (
                      <span>Show at least one layer before printing.</span>
                    ) : (
                      <>
                        <span>Or save as</span>
                        <button
                          type="button"
                          disabled={printBusy}
                          data-tooltip="CAD drawing for Vectorworks, AutoCAD or Spotlight"
                          onClick={() => {
                            setPrintOpen(false);
                            void exportDxf();
                          }}
                        >
                          DXF…
                        </button>
                        <button
                          type="button"
                          disabled={printBusy}
                          data-tooltip="Vector image for a website, Keynote or Illustrator"
                          onClick={() => {
                            setPrintOpen(false);
                            void exportSvg();
                          }}
                        >
                          SVG…
                        </button>
                        <button
                          type="button"
                          disabled={printBusy}
                          data-tooltip="Plan, Front/Side, signal flow, patch list and pull sheet in one PDF"
                          onClick={() => {
                            setPrintOpen(false);
                            openCrewPacket();
                          }}
                        >
                          Crew packet…
                        </button>
                      </>
                    )}
                  </div>
                  <div>
                    <button type="button" onClick={() => setPrintOpen(false)} disabled={printBusy}>Cancel</button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void printPdf()}
                      disabled={printBusy || visible.size === 0}
                    >
                      <IconPrint size={14} />
                      {printBusy ? 'Preparing PDF…' : 'Save PDF…'}
                    </button>
                  </div>
                </footer>
              </section>
            </div>
          )}
          {toolBannerState && !bgCalibratePoints && !(doc && ((awaitingRoomOutline && !doc.hasRoom) || isPressed(tool, roomOutlineChoice))) && !(planView === '3d' && (isPressed(tool, powerCableChoice) || isPressed(tool, signalCableChoice))) && (
            <div
              className={`arming${tool.tool.kind === 'path' ? ' is-path' : ''}${tool.tool.kind === 'stamp' ? ' is-placing' : ''}${
                tool.tool.kind === 'span' && tool.tool.span.what === 'measure' ? ' is-measure' : ''
              }`}
              role="status"
              aria-live="polite"
            >
              {/* Placing says so in its own words under the name. */}
              {toolBannerState.badge && tool.tool.kind !== 'stamp' && (
                <span
                  className={`tool-state-badge ${
                    toolBannerState.badge.tone === 'temporary' ? 'is-temporary' : 'is-persistent'
                  }`}
                >
                  {toolBannerState.badge.text}
                </span>
              )}
              <span className="tool-state-message">
                {tool.tool.kind === 'stamp' ? null : toolBannerState.message}
                {toolBannerState.emphasis && <strong>{toolBannerState.emphasis}</strong>}
                {tool.tool.kind === 'span' && tool.tool.span.what === 'measure' && hasMeasurement(tool.readout) && (
                  <span className="tool-state-measure" data-testid="measure-total">
                    {measureSegments(tool.readout.points).length > 1
                      ? `${measureSegments(tool.readout.points).length} legs · `
                      : ''}
                    Total <strong>{formatLength(measureTotal(tool.readout.points), unitSystem)}</strong>
                  </span>
                )}
                {tool.tool.kind === 'stamp' && (
                  <small className="tool-state-hint">
                    {placeTurn ? `Turned ${placeTurn}°` : 'Click to place'} · R turns 15° · [ ] 90°
                  </small>
                )}
              </span>
              {toolBannerState.actions.map((action) =>
                action.id === 'save-dimension' ? (
                  <button
                    key={action.id}
                    className="btn-primary"
                    onClick={() => void keepMeasurement()}
                    disabled={!canCreateDimension}
                    title={
                      canCreateDimension
                        ? 'Keep this distance as an object-linked plan dimension'
                        : 'This plan is read-only'
                    }
                  >
                    {action.label}
                  </button>
                ) : action.id === 'finish-measure' ? (
                  <button
                    key={action.id}
                    className="btn-primary"
                    onClick={() => dispatchTool({ type: 'finish' })}
                    title="Stop adding points (Enter, or double-click the last point)"
                  >
                    {action.label}
                  </button>
                ) : action.id === 'finish-room' ? (
                  <button key={action.id} className="btn-primary" onClick={finishRoomOutline}>
                    {action.label}
                  </button>
                ) : action.id === 'finish-place' ? (
                  <button key={action.id} className="btn-primary" onClick={finishPlacement}>
                    {action.label}
                  </button>
                ) : action.id === 'undo-point' ? (
                  <button key={action.id} onClick={() => dispatchTool({ type: 'undo-point' })}>
                    {action.label}
                  </button>
                ) : (
                  <button key={action.id} onClick={cancelPlacement}>
                    {action.label}
                  </button>
                ),
              )}
            </div>
          )}
          {tool.tool.kind === 'path' &&
            tool.tool.path.what === 'arc' &&
            !tool.tool.closing &&
            tool.tool.points.length === 2 && (
              <ArcEntry
                onCancel={() => dispatchTool({ type: 'escape' })}
                key={`${tool.epoch}:${tool.tool.points[0]!.x},${tool.tool.points[0]!.y}:${tool.tool.points[1]!.x},${tool.tool.points[1]!.y}`}
                start={tool.tool.points[0]!}
                end={tool.tool.points[1]!}
                units={unitSystem}
                cursor={cursorStore}
                onPreview={setArcBulge}
                onPlace={(bulge) => {
                  const { effect, refusal } = dispatchTool({ type: 'arc-bulge', bulge });
                  void applyToolEffect(effect, refusal);
                }}
              />
            )}
          {tool.tool.kind === 'span' && tool.tool.span.what === 'draw' && tool.tool.from && (
            <DrawSizeEntry
              key={`${tool.tool.span.shape}:${tool.tool.from.x},${tool.tool.from.y}`}
              shape={tool.tool.span.shape}
              from={tool.tool.from}
              cursor={cursorStore}
              units={unitSystem}
              onPlace={(at) => {
                const { effect, refusal } = dispatchTool({ type: 'click', at });
                void applyToolEffect(effect, refusal);
              }}
              onCancel={() => dispatchTool({ type: 'escape' })}
            />
          )}
          <div className="sr-only" role="status" aria-live="polite">{modeAnnouncement}</div>
          {busy && !messageAbove && <div className="toast" role="status">{busyMessage ?? 'Working…'}</div>}
          {status && !busy && !messageAbove && <div className="toast toast-ok" role="status">{status}</div>}
          {lockedNotice && !error && !saveConflict && (
            <div className="toast toast-ok toast-action" role="status">
              <span>
                {lockedNotice.itemLocked && !lockedLayers.has(lockedNotice.layer)
                  ? 'That item is locked'
                  : `${LAYERS.find((layer) => layer.id === lockedNotice.layer)?.label ?? 'That layer'} is locked`}
              </span>
              <button className="btn-outline" onClick={unlockFromNotice}>
                Unlock
              </button>
              <button onClick={() => setLockedNotice(null)}>Dismiss</button>
            </div>
          )}
          {inventoryUndoNotice && !error && !saveConflict && !lockedNotice && (
            <div className="toast toast-ok toast-action" role="status">
              <span>{inventoryUndoNotice}</span>
              <button className="btn-outline" onClick={() => void restoreInventoryItem()}>
                Undo
              </button>
              <button onClick={() => setInventoryUndoNotice(null)}>Dismiss</button>
            </div>
          )}
          {lightsLeft && !error && !saveConflict && !lockedNotice && !inventoryUndoNotice && (
            <div className="toast toast-ok toast-action" role="status">
              <span>
                {lightsLeft.lights.length === 1
                  ? '1 light that hung on the truss is still on the plan'
                  : `${lightsLeft.lights.length} lights that hung on the truss are still on the plan`}
              </span>
              <button className="btn-outline" onClick={() => void deleteHangingLights()}>
                {lightsLeft.lights.length === 1 ? 'Delete it too' : 'Delete them too'}
              </button>
              <button onClick={() => setHangingLights(null)}>Keep</button>
            </div>
          )}
          {saveConflict && !error && (
            <div className="toast toast-error toast-action" role="alert">
              <IconWarning />
              <span>{saveConflict}</span>
              <button className="btn-outline" onClick={() => void save(true)}>
                Save a copy…
              </button>
              <button onClick={() => setSaveConflict(null)}>Dismiss</button>
            </div>
          )}
          {error && (
            <div className="toast toast-error" role="alert">
              <IconWarning />
              {error}
            </div>
          )}
        </main>

      {doc && (
        <CreateDialog
          open={createDialogOpen}
          docked
          editable={!!doc.editable}
          hasRoom={Boolean(doc.hasRoom)}
          drawingRoomOutline={isPressed(tool, roomOutlineChoice)}
          selectedCount={selectedIds.length}
          roomSizeText={roomSizeText}
          completed={setupState}
          canCreateLabel={canCreateLabel}
          canCreateDimension={canCreateDimension}
          textActive={isPressed(tool, labelChoice(annotationDraft.trim() || 'Text'))}
          annotationDraft={annotationDraft}
          annotationColor={annotationColor}
          platform={api.platform}
          styleHint={annotationStyleHint}
          annotationInputRef={annotationInputRef}
          dimensionActive={isPressed(tool, DIMENSION)}
          onClose={() => enterMode('canvas')}
          onOpenRoom={openRoomPanel}
          onDrawRoomOutline={() => {
            setAwaitingRoomOutline(true);
            const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
            if (refusal) notify(refusal);
            else {
              setSelectedIds([]);
              showStatus(
                planBackground
                  ? 'Trace the room over the site plan. Click each corner, then Enter'
                  : 'Click each room corner on the plan, then press Enter',
                4500,
              );
            }
          }}
          onOpenBackground={() => setBackgroundOpen(true)}
          hasBackground={!!planBackground?.dataUrl}
          onFinishRoomAsRectangle={
            awaitingRoomOutline && !doc.hasRoom ? () => void finishPendingRoomAsRectangle() : undefined
          }
          onDiscardEmptyPlan={
            awaitingRoomOutline && !doc.hasRoom ? () => void discardEmptyPlan() : undefined
          }
          onBuildStage={() => {
            setStageRebuild(null);
            setBuildStageOpen(true);
          }}
          onInsert={() => {
            setShellMode('place');
            showStatus('Place · stamp from inventory or gear', 2800);
          }}
          onRepeat={() => {
            if (selectedIds.length !== 1) {
              showStatus('Select one item first, then Repeat');
              return;
            }
            enterMode('inspect');
            setInspectorTab('properties');
            showStatus('Set direction and count in Properties, then Repeat', 4500);
          }}
          onSeating={() => {
            openOverlay('seating');
          }}
          onPrint={() => {
            setPrintOpen(true);
          }}
          onText={editAnnotationDraft}
          onColor={editAnnotationColor}
          onStartText={armLabel}
          onDoneText={finishTextTool}
          onToggleDimension={() => {
            toggleDimension();
          }}
          onNewShape={openNewShapeDialog}
          onNewItem={() => void openNewItemDialog()}
          kits={layoutKits}
          kitsBusy={kitsBusy}
          appliedKitId={doc.path ? appliedKits[doc.path] : undefined}
          roomWidthFt={
            doc.scene.roomExtent
              ? (doc.scene.roomExtent.maxX - doc.scene.roomExtent.minX) / UNITS_PER_FOOT
              : undefined
          }
          roomDepthFt={
            doc.scene.roomExtent
              ? (doc.scene.roomExtent.maxY - doc.scene.roomExtent.minY) / UNITS_PER_FOOT
              : undefined
          }
          onRefreshKits={refreshLayoutKits}
          onBrowseTemplates={openTemplates}
          onApplyKit={(kitId, parts) => void applyShowKit(kitId, parts)}
          onImportKit={() => {
            void (async () => {
              const reply = await api.importLayoutKit();
              if (reply.cancelled) return;
              if (!reply.ok) {
                notify(reply.reason ?? 'Could not import recipe');
                return;
              }
              refreshLayoutKits();
              showStatus('Layout recipe imported', 3500);
            })();
          }}
          onExportRecipe={() => {
            void (async () => {
              const reply = await api.exportLayoutRecipe();
              if (reply.cancelled) return;
              if (!reply.ok) {
                notify(reply.reason ?? 'Could not export recipe');
                return;
              }
              refreshLayoutKits();
              showStatus(`Exported recipe${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4500);
            })();
          }}
          kitNameSuggestion={planIdentityFields.event.trim() || planIdentityFields.venue.trim() || 'My layout'}
          onSaveAsKit={(name) => {
            void (async () => {
              const trimmed = name.trim();
              if (!trimmed) {
                notify('Enter a layout name');
                return;
              }
              const reply = await api.saveOpenPlanAsKit(trimmed);
              if (!reply.ok) {
                notify(reply.reason ?? 'Could not save the layout');
                return;
              }
              refreshLayoutKits();
              showStatus(`Saved layout “${trimmed}”`, 4000);
            })();
          }}
          onClearSeating={() => {
            void (async () => {
              if (!furnitureCounts.chairs && !furnitureCounts.tables) {
                showStatus('No seating to clear');
                return;
              }
              const ok = await api.confirm({
                title: 'Clear seating?',
                message: `Remove ${furnitureCounts.chairs.toLocaleString()} chairs and ${furnitureCounts.tables.toLocaleString()} tables from this plan?`,
                detail: 'Stage and other gear stay. This can be undone.',
                confirmLabel: 'Clear seating',
                danger: true,
              });
              if (ok !== true) return;
              const reply = await api.clearFurniture('seating');
              if (reply.ok && reply.doc) {
                setDoc(reply.doc as Doc);
                setSelectedIds([]);
                showStatus(reply.text ?? 'Seating cleared', 3500);
              } else {
                notify(reply.reason ?? 'Could not clear seating');
              }
            })();
          }}
          onClearGear={() => {
            void (async () => {
              const ok = await api.confirm({
                title: 'Clear gear?',
                message: 'Remove non-chair / non-table objects from the furniture layer?',
                detail: 'Seating and walls stay. This can be undone.',
                confirmLabel: 'Clear gear',
                danger: true,
              });
              if (ok !== true) return;
              const reply = await api.clearFurniture('gear');
              if (reply.ok && reply.doc) {
                setDoc(reply.doc as Doc);
                setSelectedIds([]);
                showStatus(reply.text ?? 'Gear cleared', 3500);
              } else {
                notify(reply.reason ?? 'Could not clear gear');
              }
            })();
          }}
          onPlaceDoor={() => {
            const match =
              inventoryRows.find((row) => /door.*single|single.*door/i.test(row.name)) ??
              inventoryRows.find((row) => /\bdoor\b/i.test(row.name));
            if (!match) {
              notify('No door found in inventory. Add one under Inventory');
              return;
            }
            armInventory(match.id, match.name);
            showStatus('Click on a wall to set the door in it', 4500);
          }}
          onPlaceOpening={() => {
            const match = inventoryRows.find((row) => /\bopening\b/i.test(row.name));
            if (match) {
              armInventory(match.id, match.name);
            } else {
              // Drawn from its size, like any gear line: a gap in the wall.
              const { refusal } = dispatchTool({
                type: 'pick',
                choice: { kind: 'stamp', stamp: { what: 'gear', description: "Opening 6' x 6\"" } },
              });
              if (refusal) {
                notify(refusal);
                return;
              }
              setSelectedIds([]);
            }
            showStatus('Click a wall to cut the opening into it', 4500);
          }}
          chairCount={furnitureCounts.chairs}
          tableCount={furnitureCounts.tables}
          onExportSchedule={() => {
            void (async () => {
              const saved = await api.scheduleExport(false);
              if (saved) showStatus(`Exported schedule · ${saved.split(/[\\/]/).pop()}`, 4000);
            })();
          }}
          onExportReport={() => {
            void (async () => {
              const owned = (catalogInventory?.items ?? [])
                .filter((item) => typeof item.quantityOwned === 'number')
                .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
              const reply = await api.reportExport({
                units: unitSystem,
                scale: printScale,
                venue: planIdentityFields.venue || undefined,
                event: planIdentityFields.event || undefined,
                client: planIdentityFields.contact || undefined,
                date: planIdentityFields.date || undefined,
                owned,
                seatViews: await seatViews().catch(() => undefined),
              });
              if (reply.cancelled) return;
              if (reply.ok) showStatus(`Exported report${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4000);
              else notify(reply.reason ?? 'Could not export report');
            })();
          }}
          onExportPullSheet={() => {
            void (async () => {
              const owned = (catalogInventory?.items ?? [])
                .filter((item) => typeof item.quantityOwned === 'number')
                .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
              const reply = await api.pullSheetExport(owned);
              if (reply.cancelled) return;
              if (reply.ok) showStatus(`Exported pull sheet${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4000);
              else notify(reply.reason ?? 'Could not export pull sheet');
            })();
          }}
          onExportHangPlot={() => {
            void (async () => {
              const reply = await api.hangPlotExport();
              if (reply.cancelled) return;
              if (reply.ok) showStatus(`Exported hang plot${reply.path ? ` · ${reply.path.split(/[\\/]/).pop()}` : ''}`, 4000);
              else notify(reply.reason ?? 'Could not export hang plot');
            })();
          }}
          allocationSummary={allocationSummary}
          brief={showBrief}
          onSaveBrief={(patch) => void saveShowBrief(patch)}
          onOpenGear={() => runCommand('workspace.gear')}
          hasScreens={screenCount > 0}
          stageSize={drawnStage}
          accessibleSeats={setupState.accessible}
          revision={printRevision}
          drawnBy={printDrawnBy}
          onRevision={(revision) => typeSheetText({ revision })}
          onDrawnBy={(drawnBy) => typeSheetText({ drawnBy })}
          onSheetTextDone={() => void saveSheetText()}
        />
      )}

        {toolDockOpen && doc && (
              <PlanToolDock
                docked
                offsetRight={SHELL_EDGE + (inspectorShown ? rightWidth + SHELL_GAP : 0)}
                compact={toolDockCompact}
                groupLabels={['Navigate', 'Draw', 'Systems', 'Measure']}
                foreground={colorDraft}
                paper={paper}
                side={toolDockSide}
                position={toolDockPosition}
                order={toolDockOrder}
                hidden={toolDockHidden}
                onSide={setToolDockSide}
                onPosition={setToolDockPosition}
                onOrder={setToolDockOrder}
                onHidden={setToolDockHidden}
                onToggleCompact={() => setToolDockCompact((compact) => !compact)}
                onClose={() => enterMode('canvas')}
                onForeground={() => {
                  enterMode('inspect');
                  setInspectorTab('properties');
                }}
                onBackground={() => setPaper((current) => !current)}
                groups={[
                  [
                    {
                      id: 'select',
                      label: 'Select / move',
                      shortcut: 'V',
                      icon: <IconPointer />,
                      active: !texting3d && isPressed(tool, SELECT),
                      disabled: !doc,
                      onClick: () => {
                        setLastCommandId('tool.select');
                        dispatchTool({ type: 'pick', choice: SELECT });
                      },
                    },
                    {
                      id: 'direct-select',
                      label: 'Direct selection / edit points',
                      shortcut: 'A',
                      icon: <IconDirectSelect />,
                      active: isPressed(tool, DIRECT_SELECT),
                      disabled: !doc,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'pick', choice: DIRECT_SELECT });
                        if (refusal) notify(refusal);
                        else {
                          setLastCommandId('mode.inspect');
                          setShellMode('inspect');
                          setInspectorTab('properties');
                        }
                      },
                    },
                    {
                      id: 'hand',
                      label: 'Hand / pan',
                      shortcut: 'H',
                      icon: <IconHand />,
                      active: isPressed(tool, HAND),
                      disabled: !doc,
                      onClick: () => {
                        setLastCommandId('tool.hand');
                        const { refusal } = dispatchTool({ type: 'toggle', choice: HAND });
                        if (refusal) notify(refusal);
                      },
                    },
                  ],
                  [
                    ...(
                      [
                        ['line', 'Line', 'L', IconDrawLine],
                        ['rect', 'Rectangle', 'R', IconDrawRect],
                        ['ellipse', 'Ellipse', 'E', IconDrawEllipse],
                      ] as const
                    ).map(([shape, label, key, Icon]) => ({
                      id: shape,
                      label,
                      shortcut: key,
                      icon: <Icon />,
                      active: isPressed(tool, drawChoice(shape)),
                      disabled: !doc.editable,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'toggle', choice: drawChoice(shape) });
                        if (refusal) notify(refusal);
                      },
                    })),
                    {
                      id: 'arc',
                      label: 'Arc',
                      icon: <IconDrawArc />,
                      active: isPressed(tool, arcChoice),
                      disabled: !doc.editable,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'toggle', choice: arcChoice });
                        if (refusal) notify(refusal);
                      },
                    },
                    {
                      id: 'add-text',
                      label: 'Add text',
                      shortcut: 'T',
                      icon: <IconText />,
                      active: texting3d || isPressed(tool, labelChoice(annotationDraft.trim() || 'Text')),
                      disabled: !doc.editable,
                      onClick: () => {
                        setLastCommandId('tool.text');
                        activateTextTool();
                      },
                    },
                  ],
                  [
                    {
                      id: 'power-cable',
                      label: 'Power run',
                      icon: <IconCablePower />,
                      active: isPressed(tool, powerCableChoice),
                      disabled: !doc.editable,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'toggle', choice: powerCableChoice });
                        if (refusal) notify(refusal);
                      },
                    },
                    {
                      id: 'signal-cable',
                      label: 'Signal run',
                      icon: <IconCableSignal />,
                      active: isPressed(tool, signalCableChoice),
                      disabled: !doc.editable,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'toggle', choice: signalCableChoice });
                        if (refusal) notify(refusal);
                      },
                    },
                    {
                      id: 'cable-mode',
                      label: 'Cable mode',
                      icon: <IconCableSignal />,
                      active: cableMode,
                      onClick: () => runCommand('view.cable-mode'),
                    },
                    {
                      id: 'av-pair',
                      label: 'Projector + screen',
                      icon: <IconStar />,
                      active: isPressed(tool, avPairChoice),
                      disabled: !doc.editable,
                      onClick: () => {
                        const { refusal } = dispatchTool({ type: 'pick', choice: avPairChoice });
                        if (refusal) notify(refusal);
                        else showStatus('Click where the screen should sit; projector and throw follow', 5000);
                      },
                    },
                  ],
                  [
                    {
                      id: 'measure',
                      label: 'Measure',
                      shortcut: 'M',
                      icon: <IconRuler />,
                      active: isPressed(tool, MEASURE),
                      disabled: !doc,
                      onClick: () => {
                        setLastCommandId('tool.measure');
                        toggleMeasure();
                      },
                    },
                    {
                      id: 'dimension',
                      label: 'Dimension',
                      shortcut: 'D',
                      icon: <IconDimension />,
                      active: isPressed(tool, DIMENSION),
                      disabled: !canCreateDimension,
                      onClick: () => {
                        setLastCommandId('tool.dimension');
                        toggleDimension();
                      },
                    },
                    {
                      id: 'space-calculator',
                      label: 'Space calculator',
                      icon: <IconCalculator />,
                      disabled: !doc.hasRoom,
                      onClick: () => runCommand('calc.open'),
                    },
                  ],
                ]}
              />
        )}

        <aside
          ref={inspectorRef}
          className="inspector"
          aria-hidden={!(inspectorShown && !welcomeMode)}
          aria-label="Properties and layers inspector"
          tabIndex={inspectorShown && !welcomeMode ? 0 : -1}
        >
          <div className={`dock-body${view !== 'inventory' && view !== 'gear' && doc ? ' is-paned' : ''}`}>
          {view === 'inventory' ? (
            <>
              <div className="section">
                <div className="section-title">
                  <span>Gear inventory</span>
                </div>
                <dl className="facts">
                  <div>
                    <dt>Items</dt>
                    <dd className="num">{(inventory?.total ?? 0).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>Departments</dt>
                    <dd className="num">{inventory?.departments.length ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Showing</dt>
                    <dd className="num">{(inventory?.items.length ?? 0).toLocaleString()}</dd>
                  </div>
                </dl>
                <p className="hint">
                  Kept for the company, not the job — it builds up as you import gear lists.
                </p>
              </div>

              <div className="section">
                <div className="section-title">
                  <span>Add to inventory</span>
                </div>
                <button
                  className="btn-outline"
                  style={{ width: '100%', justifyContent: 'center' }}
                  disabled={!gear}
                  title={gear ? 'Add every line of the open gear list' : 'Open a gear list first'}
                  onClick={async () => {
                    const reply = await api.inventoryAbsorbGear();
                    if (reply.ok) {
                      inventoryChanged();
                      showStatus(`Added ${reply.added} new, updated ${reply.updated}`);
                    } else if (reply.reason) notify(reply.reason);
                  }}
                >
                  <IconPlus size={14} />
                  Add the open gear list
                </button>
                <button
                  className="btn-outline"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                  title="Write a folder you can put on a USB stick or shared drive for other VenueDraft installs"
                  onClick={async () => {
                    const reply = await api.inventoryExportPack();
                    if (reply.cancelled) return;
                    if (reply.ok) {
                      showStatus(
                        `Exported ${reply.items ?? 0} items to ${reply.path?.split(/[\\/]/).pop() ?? 'folder'}`,
                      );
                    } else if (reply.reason) notify(reply.reason);
                  }}
                >
                  <IconExport size={14} />
                  Export pack for other computers…
                </button>
                <button
                  className="btn-outline"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                  title="Merge an inventory pack from USB or a shared folder into this computer"
                  onClick={async () => {
                    const reply = await api.inventoryImportPack();
                    if (reply.cancelled) return;
                    if (reply.ok) {
                      inventoryChanged();
                      showStatus(`Imported pack: ${reply.added} new, ${reply.updated} updated`);
                    } else if (reply.reason) notify(reply.reason);
                  }}
                >
                  <IconFolder size={14} />
                  Import pack from USB / folder…
                </button>
                <p className="hint">
                  Inventory is stored on this computer. To share it, export a pack and import it on the other machine.
                </p>
              </div>

              <div className="section">
                <div className="section-title">
                  <span>Sizes</span>
                </div>
                <p className="hint">
                  Blue sizes are yours. Others are guessed from the name. Click one to fix it.
                </p>
              </div>
            </>
          ) : view === 'gear' ? (
            gear && gear.lists[gearIndex] ? (
              <GearSummary
                list={gear.lists[gearIndex]}
                totals={gear.totals[gearIndex]}
                listIndex={gearIndex}
                onError={notify}
                hasPlan={!!doc}
                planName={doc?.name}
                planRevision={doc?.revision}
                planPath={doc?.path}
                gearPath={gear.path}
                gearDirty={gear.dirty}
              />
            ) : (
              <div className="section">
                <div className="section-title">
                  <span>No gear list</span>
                </div>
                <p className="hint">Open or import a gear list to see totals here.</p>
              </div>
            )
          ) : doc ? (
            <>
              <div className="inspector-chrome">
                {/* The heading that used to sit here said "Inspector" under a
                    titlebar that now says "Inspect", and repeated the plan's
                    name a third time — the window title and the ribbon both
                    carry it already. At 252px it was also the widest thing in
                    the panel, so the name it repeated was the one piece of
                    text guaranteed to be truncated. The editable badge it
                    carried moved to the titlebar's trailing slot. */}

                {/* Only when it has something to say: a tool at work or a
                    selection. With nothing selected it repeated "Nothing
                    selected" above every tab, Layers and Room included, and
                    the Properties tab already says so in its own words. */}
                {(inspectorShowsTool || (selectedIds.length > 0 && workTab === 'panes')) && (
                <div
                  className={`inspector-context${inspectorShowsTool ? ' is-tool-active' : ''}`}
                  aria-live="polite"
                >
                  <span className="inspector-context-marker" aria-hidden />
                  <span className="inspector-context-copy">
                    <strong>
                      {tool.tool.kind === 'direct-select'
                            ? 'Edit points active'
                          : tool.tool.kind === 'hand'
                            ? 'Hand tool active'
                            : selectedIds.length
                              ? selectionScopeMeta
                                ? `${selectionScopeMeta.label} selected`
                                : `${selectedIds.length.toLocaleString()} selected`
                              : 'Nothing selected'}
                    </strong>
                    <small>
                      {tool.tool.kind === 'direct-select'
                            ? selectedIds.length
                              ? 'Drag blue anchors on the plan or enter exact coordinates below'
                              : 'Select an item to reveal its anchors and Bézier handles'
                          : tool.tool.kind === 'hand'
                            ? 'Drag the plan to pan · press H to finish'
                            : selectedIds.length
                              ? selectionScopeMeta
                                ? `${selectedIds.length.toLocaleString()} objects will change together`
                                : selection?.name ?? (selection ? selection.kindWord ?? itemKind(selection.cls) : undefined) ?? 'Use the controls below to edit the selection'
                              : 'Select a shape on the plan to edit it here'}
                    </small>
                  </span>
                  {(inspectorShowsTool || selectedIds.length > 0) && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        if (!inspectorShowsTool) {
                          setSelectedIds([]);
                          return;
                        }
                        // Leaving the path tool mid-outline must not drop the
                        // New Plan "save once the room exists" promise.
                        dispatchTool({ type: 'pick', choice: SELECT });
                        if (tool.tool.kind === 'select') setSelectedIds([]);
                      }}
                    >
                      {!inspectorShowsTool
                        ? 'Clear'
                        : 'Done'}
                    </button>
                  )}
                </div>
                )}
              </div>
              {renderPaneColumns(
                <StepPanel title={stepTitle} content={stepView}>
                  {step === 'check' && <PlanCheckList check={planCheck} onShow={(row) => (row.step ? goToStep(row.step) : showPlanCheckRow(row))} onFix={(row) => void fixPlanCheckRow(row)} />}
                </StepPanel>,
              )}

              {paneSlots.properties && paneShown('properties') && createPortal(
                <>
              <div
                className={`section selected-item-section${selectedIds.length ? ' has-selection' : ''}`}
                {...draftEscape}
              >
                <InspectorSection
                  title={
                    selectedIds.length > 1
                      ? `Selection (${selectedIds.length})`
                      : selection?.name
                        ? selection.name
                        : 'Selected item'
                  }
                >
                {(() => {
                  // The kind the panel tailors itself to, said as a word, and
                  // not at all when it is the catch-all ("generic").
                  const kind = classifySelectionKind(
                      selectedIds.length
                        ? selectedIds.map((id) => {
                            const prim = doc.scene.primitives.find(
                              (p) => (p.selectId || p.nodeId) === id,
                            );
                            return prim?.owner || prim?.cls || selection?.name || 'Object';
                          })
                        : selection?.name
                          ? [selection.name]
                          : [],
                    );
                  const word = SELECTION_KIND_WORDS[kind];
                  return word ? (
                    <div className="section-title inspector-kind-chip">
                      <span>{word}</span>
                    </div>
                  ) : null;
                })()}

                {selectedIds.length > 0 && (
                  <div className="tool-group isolation-group">
                    <span className="tool-label">Isolation</span>
                    <div className="text-action-row">
                      <button
                        type="button"
                        className="text-action"
                        disabled={!selectedIds.length}
                        onClick={() => {
                          setIsolationFocusIds([...selectedIds]);
                          showStatus('Showing only this. Press Esc to show everything.', 3500);
                        }}
                      >
                        Show only this
                      </button>
                      <button
                        type="button"
                        className="text-action"
                        disabled={isolationFocusIds == null}
                        onClick={() => {
                          setIsolationFocusIds(null);
                          showStatus('Showing everything');
                        }}
                      >
                        Show everything
                      </button>
                    </div>
                    {isolationFocusIds != null && (
                      <p className="hint">
                        Working in {isolationFocusIds.length} object
                        {isolationFocusIds.length === 1 ? '' : 's'} · others dimmed
                      </p>
                    )}
                  </div>
                )}

                {selectedIds.length === 1 && selection?.nodeId === selectedIds[0] && selection.ledWall && (
                  <div className="tool-group stage-ops-group">
                    <span className="tool-label">LED wall</span>
                    <p className="hint">
                      {selection.ledWall.columns} × {selection.ledWall.rows} panels
                      {selection.ledWall.curveDeg ? ` · curved ${selection.ledWall.curveDeg}°` : ''}
                      {selection.ledWall.wings ? ` · 2 wings of ${selection.ledWall.wings.columns} × ${selection.ledWall.wings.rows}` : ''}
                    </p>
                    <div className="text-action-row">
                      <button type="button" className="text-action" disabled={!doc.editable} onClick={editLedWall}>
                        Edit LED wall
                      </button>
                    </div>
                  </div>
                )}

                {selectedIds.length >= 1 &&
                  selectedIds.some((id) => {
                    const prim = doc.scene.primitives.find((p) => (p.selectId || p.nodeId) === id);
                    return /stage|stairs|stair/i.test(prim?.owner || prim?.cls || '') && !FLOOR_STAIR_NAME.test(prim?.owner || '');
                  }) && (
                  <div className="tool-group stage-ops-group">
                    <span className="tool-label">Stage</span>
                    <div className="text-action-row">
                      <button
                        type="button"
                        className="text-action"
                        disabled={!doc.editable}
                        onClick={() => void editStage()}
                      >
                        Edit stage
                      </button>
                      {selectedIds.length === 2 && (
                        <button
                          type="button"
                          className="text-action"
                          disabled={!doc.editable}
                          onClick={() => {
                            void (async () => {
                              const [a, b] = selectedIds;
                              if (a == null || b == null) return;
                              const nameOf = (id: number) => {
                                const prim = doc.scene.primitives.find(
                                  (p) => (p.selectId || p.nodeId) === id,
                                );
                                return prim?.owner || prim?.cls || '';
                              };
                              const aName = nameOf(a);
                              const bName = nameOf(b);
                              const aIsStage = /stage/i.test(aName) && !/stair/i.test(aName);
                              const bIsStage = /stage/i.test(bName) && !/stair/i.test(bName);
                              const aIsStairs = /stair/i.test(aName);
                              const bIsStairs = /stair/i.test(bName);
                              let stageId: number | null = null;
                              let stairsId: number | null = null;
                              if (aIsStage && bIsStairs) {
                                stageId = a;
                                stairsId = b;
                              } else if (bIsStage && aIsStairs) {
                                stageId = b;
                                stairsId = a;
                              }
                              if (stageId == null || stairsId == null) {
                                notify('Select one stage and one stairs piece');
                                return;
                              }
                              const reply = await api.attachStairs(stageId, stairsId);
                              if (!reply.ok) notify(reply.reason ?? 'Could not attach stairs');
                              else {
                                if (reply.doc) setDoc(reply.doc as Doc);
                                showStatus(reply.text ?? 'Stairs attached', 3000);
                              }
                            })();
                          }}
                        >
                          Attach stairs
                        </button>
                      )}
                    </div>
                    <p className="hint">
                      Edit rebuilds from the last build. Attach links unpaired stairs so they move with
                      the deck.
                    </p>
                  </div>
                )}

                {selectedTableIds.length > 0 && (
                  <div className="tool-group table-ops-group">
                    <span className="tool-label">
                      Tables{selectedTableIds.length > 1 ? ` (${selectedTableIds.length})` : ''}
                    </span>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor="table-seats">Chairs per table</label>
                        <input
                          id="table-seats"
                          className="num"
                          type="number"
                          min={0}
                          max={24}
                          value={tableSeatsDraft}
                          data-draft="table-seats"
                          disabled={!doc.editable}
                          onChange={(e) => setTableSeatsDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void applyTableSeats();
                          }}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="table-chair-gap">Chair gap</label>
                        <input
                          id="table-chair-gap"
                          className="num"
                          value={tableChairGapDraft}
                          disabled={!doc.editable}
                          onChange={(e) => setTableChairGapDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void applyTableSeats();
                          }}
                          title="Distance from table edge to chair center"
                        />
                      </div>
                      <div className="field" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={!doc.editable}
                          onClick={() => void applyTableSeats()}
                        >
                          Redistribute
                        </button>
                      </div>
                    </div>
                    {selectedTableIds.length >= 2 && (
                      <div className="field-row" style={{ marginTop: 8 }}>
                        <div className="field">
                          <label htmlFor="table-spacing">Table spacing</label>
                          <input
                            id="table-spacing"
                            className="num"
                            value={tableSpacingDraft}
                            disabled={!doc.editable}
                            onChange={(e) => setTableSpacingDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void applyTableSpacing();
                            }}
                            title="Center-to-center spacing when re-gridding selected tables"
                          />
                        </div>
                        <div className="field" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn-outline"
                            disabled={!doc.editable}
                            onClick={() => void applyTableSpacing()}
                          >
                            Space tables
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="field-row" style={{ marginTop: 8 }} data-escape-leaves>
                      <div className="field">
                        <label htmlFor="table-num-start">Number from</label>
                        <input
                          id="table-num-start"
                          className="num"
                          type="number"
                          min={1}
                          value={tableNumberStartDraft}
                          disabled={!doc.editable}
                          onChange={(e) => setTableNumberStartDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Escape') return;
                            e.stopPropagation();
                            e.currentTarget.blur();
                          }}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="table-num-prefix">Prefix</label>
                        <input
                          id="table-num-prefix"
                          className="num"
                          value={tableNumberPrefixDraft}
                          disabled={!doc.editable}
                          placeholder="VIP-"
                          onChange={(e) => setTableNumberPrefixDraft(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="table-num-suffix">Suffix</label>
                        <input
                          id="table-num-suffix"
                          className="num"
                          value={tableNumberSuffixDraft}
                          disabled={!doc.editable}
                          onChange={(e) => setTableNumberSuffixDraft(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="table-num-pad" title="Zero-pad width (2 → 01, 02)">
                          Digits
                        </label>
                        <input
                          id="table-num-pad"
                          className="num"
                          type="number"
                          min={0}
                          max={6}
                          value={tableNumberPadDraft}
                          disabled={!doc.editable}
                          onChange={(e) => setTableNumberPadDraft(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="table-num-order">Order</label>
                        <Select
                          id="table-num-order"
                          value={tableNumberOrder}
                          disabled={!doc.editable}
                          onChange={(e) =>
                            setTableNumberOrder(
                              e.target.value as
                                | 'left-right'
                                | 'top-bottom'
                                | 'right-left'
                                | 'bottom-top',
                            )
                          }
                        >
                          <option value="left-right">Left → right</option>
                          <option value="top-bottom">Top → bottom</option>
                          <option value="right-left">Right → left</option>
                          <option value="bottom-top">Bottom → top</option>
                        </Select>
                      </div>
                      <div className="field" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={!doc.editable}
                          onClick={() => void applyTableAutoNumber()}
                        >
                          Auto-number
                        </button>
                      </div>
                    </div>
                    <p className="hint">
                      Numbers are editable labels on the plan (e.g. VIP-01). Redistribute replaces
                      chairs around each table.
                    </p>
                  </div>
                )}

                {stackCandidates.length >= 2 && (
                  <div className="tool-group stack-pick-group stack-coach">
                    <span className="tool-label">What you’re pointing at</span>
                    <p className="hint">
                      Items stacked here, smallest first. Alt-click cycles through them.
                    </p>
                    <ol className="stack-pick-list stack-pick-ordered stack-hover-style-list">
                      {stackCandidates.map((item, index) => {
                        const accent = ['#7c5cfc', '#4a9eff', '#e8b84a', '#4fb879'][index % 4];
                        return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={selectedIds.includes(item.id) ? 'is-on' : ''}
                            style={{ ['--stack-accent' as string]: accent }}
                            onClick={() => {
                              setSelectedIds([item.id]);
                              setSelectionScope(null);
                              showStatus(`${index + 1} of ${stackCandidates.length} · ${item.name}`, 2500);
                            }}
                          >
                            <span className="stack-hover-accent" aria-hidden />
                            <span className="stack-hover-body">
                              <span className="stack-hover-label">Layer {index + 1}</span>
                              <strong className="stack-hover-name">{item.name}</strong>
                              <span className="stack-hover-meta">
                                {item.elevation != null && item.elevation > 0
                                  ? formatLength(item.elevation, unitSystem)
                                  : 'On the floor'}
                              </span>
                            </span>
                          </button>
                        </li>
                        );
                      })}
                    </ol>
                    <div className="text-action-row">
                      <button
                        type="button"
                        className="text-action"
                        disabled={!doc.editable || !selectedIds.length}
                        onClick={() => void reorderSelection('bring-to-front')}
                      >
                        Bring to front
                      </button>
                      <button
                        type="button"
                        className="text-action"
                        disabled={!doc.editable || !selectedIds.length}
                        onClick={() => void reorderSelection('send-to-back')}
                      >
                        Send to back
                      </button>
                      <button
                        type="button"
                        className="text-action"
                        disabled={!doc.editable || selectedIds.length < 1}
                        onClick={() => {
                          void (async () => {
                            const reply = (await api.detachStack(selectedIds)) as {
                              ok: boolean;
                              reason?: string;
                              text?: string;
                              doc?: Doc;
                            };
                            if (reply.ok) {
                              if (reply.doc) setDoc(reply.doc as Doc);
                              showStatus(reply.text ?? 'Detached', 3000);
                              setStackSet(null);
                            } else notify(reply.reason ?? 'Could not detach');
                          })();
                        }}
                      >
                        Detach stack
                      </button>
                    </div>
                  </div>
                )}

                {stackSet && stackSet.length >= 2 && (
                  <div className="tool-group stack-coach stack-set-coach">
                    <span className="tool-label">Digital stack (moves as one)</span>
                    <p className="hint">
                      Green outline on the plan. Heights are above the floor — same idea as legs under
                      a deck.
                    </p>
                    <ul className="stack-hierarchy">
                      {[...stackSet]
                        .sort((a, b) => a.elevation - b.elevation || a.name.localeCompare(b.name))
                        .map((item, index) => (
                          <li
                            key={item.id}
                            className={
                              item.kind === 'focus' || selectedIds.includes(item.id) ? 'is-focus' : ''
                            }
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIds([item.id]);
                                setSelectionScope(null);
                              }}
                            >
                              <span className="stack-hierarchy-step">{index + 1}</span>
                              <span className="stack-hierarchy-body">
                                <strong>{item.name}</strong>
                                <small>
                                  {item.elevation > 0
                                    ? `${formatLength(item.elevation, unitSystem)} above floor`
                                    : 'On the floor'}
                                  {item.kind === 'focus' ? ' · selected' : ''}
                                </small>
                              </span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

                {selection && selectedIds.length === 1 && /shape/i.test(selection.cls) && (
                  <div className="tool-group place-on-group stack-coach">
                    <span className="tool-label">Build upward</span>
                    <p className="hint">
                      Stack the next piece on this one (deck → podium → table → mic); they then
                      move and rise together.
                    </p>
                    <button
                      type="button"
                      className={`btn-outline${placeOnParentId === selection.nodeId ? ' is-on' : ''}`}
                      disabled={!doc.editable}
                      aria-pressed={placeOnParentId === selection.nodeId}
                      onClick={() => {
                        if (placeOnParentId === selection.nodeId) {
                          setPlaceOnParentId(null);
                          setPlaceOnParentName(null);
                          showStatus('Place on cleared', 2000);
                          return;
                        }
                        setPlaceOnParentId(selection.nodeId);
                        setPlaceOnParentName(selection.name ?? selection.kindWord ?? itemKind(selection.cls));
                        showStatus(
                          `Place on: ${selection.name ?? 'item'}: insert podium, table, mic…`,
                          4500,
                        );
                      }}
                    >
                      {placeOnParentId === selection.nodeId
                        ? 'Armed: insert the next piece'
                        : 'Place next on this'}
                    </button>
                    {selectedIds.length === 1 && placeOnParentId != null && placeOnParentId !== selection.nodeId && (
                      <button
                        type="button"
                        className="text-action"
                        style={{ marginTop: 8 }}
                        disabled={!doc.editable}
                        onClick={() => {
                          void (async () => {
                            const reply = (await api.attachStack(placeOnParentId, selection.nodeId)) as {
                              ok: boolean;
                              reason?: string;
                              text?: string;
                              doc?: Doc;
                            };
                            if (reply.ok) {
                              if (reply.doc) setDoc(reply.doc as Doc);
                              showStatus(reply.text ?? 'Stacked', 3000);
                              void api.linkedSet([placeOnParentId, selection.nodeId]).then((rows) => {
                                setStackSet(rows.length >= 2 ? rows : null);
                              });
                            } else notify(reply.reason ?? 'Could not stack');
                          })();
                        }}
                      >
                        Attach selection to place-on parent
                      </button>
                    )}
                  </div>
                )}

                {selectedIds.length === 2 && doc.editable && (
                  <div className="tool-group stack-coach">
                    <span className="tool-label">Stack two items</span>
                    <p className="hint">First selected is the base (deck). Second sits on it.</p>
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => {
                        void (async () => {
                          const parent = selectedIds[0]!;
                          const child = selectedIds[1]!;
                          const reply = (await api.attachStack(parent, child)) as {
                            ok: boolean;
                            reason?: string;
                            text?: string;
                            doc?: Doc;
                          };
                          if (reply.ok) {
                            if (reply.doc) setDoc(reply.doc as Doc);
                            showStatus(reply.text ?? 'Stacked', 3000);
                            void api.linkedSet([parent, child]).then((rows) => {
                              setStackSet(rows.length >= 2 ? rows : null);
                            });
                          } else notify(reply.reason ?? 'Could not stack');
                        })();
                      }}
                    >
                      Stack 2nd on 1st
                    </button>
                  </div>
                )}

                {selectionScopeMeta && selectedIds.length > 0 && (
                  <div className="layer-selection-scope-block">
                    <div
                      className="layer-selection-scope"
                      style={{ '--layer-scope-tint': selectionScopeMeta.tint } as React.CSSProperties}
                    >
                      <span className="layer-selection-scope-icon" aria-hidden>
                        <IconLayers size={16} />
                      </span>
                      <span className="layer-selection-scope-copy">
                        <small>{selectionScope?.kind === 'group' ? 'Layer group selected' : 'Whole layer selected'}</small>
                        <strong>{selectionScopeMeta.label}</strong>
                        <span>{selectedIds.length.toLocaleString()} objects · {selectionScopeMeta.description}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectorTab('layers')}
                        title="Return to the layer list"
                      >
                        Layers
                      </button>
                    </div>
                    <div className="layer-selection-scope-toolbar" aria-label="Selected layer controls">
                      <button
                        type="button"
                        onClick={() => setSelectedScopeVisible(!selectionScopeMeta.allVisible)}
                      >
                        {selectionScopeMeta.allVisible ? 'Hide scope' : 'Show scope'}
                      </button>
                      <button type="button" onClick={showOnlySelectedScope}>Show only</button>
                      <button type="button" onClick={() => setSelectedIds([])}>Clear</button>
                    </div>
                  </div>
                )}

                {selectedIds.length === 0 ? (
                  <p className="selected-item-hint">
                    {tool.tool.kind === 'direct-select'
                      ? 'Click a line, wall or shape to edit its points.'
                      : doc.editable
                        ? 'Click an item to edit it.'
                        : 'This plan is read-only. Click an item to inspect it.'}
                  </p>
                ) : selectedIds.length > 1 ? (
                  <>
                    <div className="selection-multi-banner" role="status">
                      <strong>{selectedIds.length.toLocaleString()} objects</strong>
                      <span>Drag together · Shift-click to add · Align below</span>
                    </div>

                    <div className="selection-action-strip" aria-label="Selection actions">
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-left')}
                        disabled={!doc.editable}
                        title="Align left"
                        aria-label="Align left"
                      >
                        <IconAlignLeft size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-center')}
                        disabled={!doc.editable}
                        title="Align center"
                        aria-label="Align center"
                      >
                        <IconAlignCenter size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-right')}
                        disabled={!doc.editable}
                        title="Align right"
                        aria-label="Align right"
                      >
                        <IconAlignRight size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-top')}
                        disabled={!doc.editable}
                        title="Align top"
                        aria-label="Align top"
                      >
                        <IconAlignTop size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-middle')}
                        disabled={!doc.editable}
                        title="Align middle"
                        aria-label="Align middle"
                      >
                        <IconAlignMiddle size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('align-bottom')}
                        disabled={!doc.editable}
                        title="Align bottom"
                        aria-label="Align bottom"
                      >
                        <IconAlignBottom size={15} />
                      </button>
                      <span className="selection-action-strip-rule" aria-hidden />
                      <button
                        type="button"
                        onClick={() => arrangeSelection('distribute-horizontal')}
                        disabled={!doc.editable || selectedIds.length < 3}
                        title="Space evenly across"
                        aria-label="Space evenly across"
                      >
                        <IconDistributeHorizontal size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => arrangeSelection('distribute-vertical')}
                        disabled={!doc.editable || selectedIds.length < 3}
                        title="Space evenly down"
                        aria-label="Space evenly down"
                      >
                        <IconDistributeVertical size={15} />
                      </button>
                      <span className="selection-action-strip-rule" aria-hidden />
                      <button
                        type="button"
                        onClick={() => void copyPlanSelection()}
                        title="Copy selection"
                        aria-label="Copy selection"
                      >
                        <IconCopy size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void pastePlanSelection()}
                        disabled={!doc.editable}
                        title="Paste"
                        aria-label="Paste"
                      >
                        <IconPaste size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void groupPlanSelection()}
                        disabled={!doc.editable || selectedIds.length < 2}
                        title={`Group (${shortcut('G')})`}
                        aria-label="Group"
                      >
                        <IconGroup size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void ungroupPlanSelection()}
                        disabled={!doc.editable || !selectedIds.length}
                        title={`Ungroup (${shortcut('G', true)})`}
                        aria-label="Ungroup"
                      >
                        <IconUngroup size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={duplicateSelection}
                        disabled={!doc.editable}
                        title={`Duplicate (${api.platform === 'darwin' ? '⌘D' : 'Ctrl+D'})`}
                        aria-label="Duplicate"
                      >
                        <IconDuplicate size={15} />
                      </button>
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => void deleteSelection()}
                        disabled={!doc.editable}
                        title="Delete"
                        aria-label="Delete"
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>

                    <div className="tool-group">
                      <span className="tool-label">Height off floor</span>
                      <div className="field-row">
                        <div className="field">
                          <label htmlFor="many-height">Bottom of each</label>
                          <input
                            id="many-height"
                            className="num"
                            value={manyHeightDraft}
                            placeholder="Auto"
                            disabled={!doc.editable}
                            onChange={(e) => setManyHeightDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitManyHeight();
                            }}
                          />
                        </div>
                        <div className="field" style={{ justifyContent: 'flex-end' }}>
                          <button type="button" className="btn-outline" disabled={!doc.editable} onClick={commitManyHeight}>
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                    {aimControls}
                    <div className="tool-group layer-scope-move">
                      <span className="tool-label">Nudge</span>
                      <div className="layer-nudge-control" aria-label="Move selected group">
                        <span />
                        <button type="button" onClick={() => void nudgeOnScreen(0, -1)} disabled={!doc.editable} aria-label="Move up">↑</button>
                        <span />
                        <button type="button" onClick={() => void nudgeOnScreen(-1, 0)} disabled={!doc.editable} aria-label="Move left">←</button>
                        <strong>{formatLength(nudgeStep, unitSystem)}</strong>
                        <button type="button" onClick={() => void nudgeOnScreen(1, 0)} disabled={!doc.editable} aria-label="Move right">→</button>
                        <span />
                        <button type="button" onClick={() => void nudgeOnScreen(0, 1)} disabled={!doc.editable} aria-label="Move down">↓</button>
                        <span />
                      </div>
                      <p className="hint">Arrow keys nudge · Shift fine · Alt 1′</p>
                    </div>
                    {canTransformSelection && (
                      <>
                      <div className="tool-group">
                        <span className="tool-label">Rotate &amp; mirror</span>
                        <div className="text-action-row selection-rotate-row is-pairs">
                          <button type="button" className="text-action" onClick={() => rotateSelection(-90)} disabled={!doc.editable}>
                            Turn group −90°
                          </button>
                          <button type="button" className="text-action" onClick={() => rotateSelection(90)} disabled={!doc.editable}>
                            Turn group +90°
                          </button>
                          <button type="button" className="text-action" title="Mirror the selection. Alt-click mirrors each item where it stands." onClick={(e) => flipSelection('horizontal', e.altKey)} disabled={!doc.editable}>
                            Flip horizontal
                          </button>
                          <button type="button" className="text-action" title="Mirror the selection. Alt-click mirrors each item where it stands." onClick={(e) => flipSelection('vertical', e.altKey)} disabled={!doc.editable}>
                            Flip vertical
                          </button>
                        </div>
                        <SnappySlider
                          label="Turn group by"
                          values={[-180, -90, -45, -30, -15, 15, 30, 45, 90, 180]}
                          defaultValue={15}
                          min={-180}
                          max={180}
                          step={1}
                          suffix="°"
                          compact
                          disabled={!doc.editable}
                          value={Number.isFinite(Number(rotationDraft)) ? Number(rotationDraft) : 15}
                          onChange={(next) => setRotationDraft(String(next))}
                          onChangeEnd={(next) => rotateByDraft(next)}
                        />
                        <p className="hint">
                          Turns the whole bank about its center (positions move). Use this for angled seating wings.
                        </p>
                      </div>
                      <div className="tool-group">
                        <span className="tool-label">
                          Turn each in place
                        </span>
                        <p className="hint">
                          Each item turns on its own spot, a table with its chairs. Good for straightening chairs.
                        </p>
                        <div className="text-action-row selection-rotate-row">
                          <button
                            type="button"
                            className="text-action"
                            disabled={!doc.editable}
                            onClick={() => void orientSelection(0)}
                          >
                            Straighten
                          </button>
                          <button
                            type="button"
                            className="text-action"
                            disabled={!doc.editable}
                            onClick={() => void rotateEachSelection(-15)}
                          >
                            Each −15°
                          </button>
                          <button
                            type="button"
                            className="text-action"
                            disabled={!doc.editable}
                            onClick={() => void rotateEachSelection(15)}
                          >
                            Each +15°
                          </button>
                        </div>
                        <div className="text-angle-presets transform-angle-presets" style={{ marginTop: 6 }}>
                          {[0, 15, 30, 45, 90, -15, -30, -45, -90].map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              disabled={!doc.editable}
                              aria-label={`Turn each to ${deg}°`}
                              title={`Turn each to ${deg}°`}
                              onClick={() => void orientSelection(deg)}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                        <SnappySlider
                          label="Rotate each by"
                          values={[-180, -90, -45, -30, -15, 15, 30, 45, 90, 180]}
                          defaultValue={15}
                          min={-180}
                          max={180}
                          step={1}
                          suffix="°"
                          compact
                          disabled={!doc.editable}
                          value={Number.isFinite(Number(facingDraft)) ? Number(facingDraft) : 15}
                          onChange={(next) => setFacingDraft(String(next))}
                          onChangeEnd={(next) => rotateEachByDraft(next)}
                        />
                      </div>
                      </>
                    )}
                    <div className="tool-group">
                      <span className="tool-label">Distance from wall</span>
                      <div className="field-row">
                        <div className="field">
                          <label htmlFor="wall-setback-multi">Setback</label>
                          <input
                            id="wall-setback-multi"
                            className="num"
                            value={wallSetbackDraft}
                            disabled={!doc.editable}
                            onChange={(e) => setWallSetbackDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void applyWallSetback();
                            }}
                          />
                        </div>
                        <div className="field" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn-outline"
                            disabled={!doc.editable}
                            onClick={() => void applyWallSetback()}
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                      <div className="seg" role="group" aria-label="Setback mode" style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className={wallSetbackMode === 'each' ? 'is-on' : ''}
                          aria-pressed={wallSetbackMode === 'each'}
                          onClick={() => setWallSetbackMode('each')}
                        >
                          Each
                        </button>
                        <button
                          type="button"
                          className={wallSetbackMode === 'group' ? 'is-on' : ''}
                          aria-pressed={wallSetbackMode === 'group'}
                          onClick={() => setWallSetbackMode('group')}
                        >
                          As group
                        </button>
                      </div>
                    </div>
                    {!selectionIsMarkup && (
                    <div className="tool-group repeat-group">
                      <span className="tool-label">Array</span>
                      <p className="hint selection-repeat-hint">
                        Array works on one object. Keep the first selected item, then set columns and rows.
                      </p>
                      <button
                        type="button"
                        className="text-action selection-keep-first"
                        disabled={!doc.editable}
                        onClick={() => {
                          const first = selectedIds[0];
                          if (first == null) return;
                          setSelectedIds([first]);
                          setSelectionScope(null);
                          showStatus('One item kept: set Array columns and rows');
                        }}
                      >
                        Keep first · enable Array
                      </button>
                    </div>
                    )}
                    <div className="tool-group">
                      <span className="tool-label">Order</span>
                      <div className="text-action-row">
                        <button type="button" className="text-action" onClick={() => void reorderSelection('bring-to-front')} disabled={!doc.editable}>
                          Bring to front
                        </button>
                        <button type="button" className="text-action" onClick={() => void reorderSelection('send-to-back')} disabled={!doc.editable}>
                          Send to back
                        </button>
                      </div>
                    </div>
                    <div className="tool-group">
                      <span className="tool-label">Line color</span>
                      <div className="colour-row">
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(colorDraft) ? colorDraft : '#000000'}
                          onChange={(event) => {
                            const hex = event.target.value;
                            setColorDraft(hex);
                            void applyColor(hex);
                          }}
                          aria-label="Line color"
                          disabled={!doc.editable}
                        />
                        <input
                          value={colorDraft}
                          onChange={(event) => setColorDraft(event.target.value)}
                          onBlur={() => void applyColor()}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') void applyColor();
                          }}
                          aria-label="Hex line color"
                          disabled={!doc.editable}
                        />
                        <button onClick={() => void applyColor()} disabled={!doc.editable}>
                          Apply
                        </button>
                      </div>
                    </div>
                    <button type="button" className="link-btn selection-clear-link" onClick={() => setSelectedIds([])}>
                      Clear selection
                    </button>
                  </>
                ) : selection ? (
                  <>
                    {/* The Transform grid below already shows size, centre and
                        angle as editable fields; this read-only list is only
                        for items that can't be transformed. */}
                    {!(canResizeSelection || canPositionSelection) && (
                    <dl className="facts selected-item-facts">
                      {/* A label's name is its text and its angle is Text
                          rotation below; repeating them read as two places
                          to edit the same thing, one of which could not. */}
                      {selection.cls !== 'RVLabel' && (
                        <div>
                          <dt>Name</dt>
                          <dd>{selection.name ?? selection.kindWord ?? itemKind(selection.cls)}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Type</dt>
                        <dd>{selection.kindWord ?? itemKind(selection.cls)}</dd>
                      </div>
                      <div>
                        <dt>{selection.cls === 'RVDimensionLine' ? 'Length' : 'Size'}</dt>
                        <dd className="num">
                          {selection.cls === 'RVDimensionLine'
                            ? formatLength(Math.hypot(selection.widthUnits, selection.heightUnits), unitSystem)
                            : `${formatLength(selection.widthUnits, unitSystem)} × ${formatLength(selection.heightUnits, unitSystem)}`}
                        </dd>
                      </div>
                      <div>
                        <dt>Center</dt>
                        <dd className="num">
                          {formatLength(selection.x, unitSystem)}, {formatLength(selection.y, unitSystem)}
                        </dd>
                      </div>
                      {selection.angleDegrees != null && selection.cls !== 'RVLabel' && (
                        <div>
                          <dt>Rotation</dt>
                          <dd className="num">{selection.angleDegrees}°</dd>
                        </div>
                      )}
                    </dl>
                    )}

                    {tool.tool.kind === 'direct-select' && (
                      <div className="tool-group point-editor-group">
                        <PointEditor
                          paths={selection.pointPaths}
                          units={unitSystem}
                          editable={doc.editable}
                          onMovePoint={moveSelectionPoint}
                          onSetPathKind={setSelectionPathKind}
                          onError={notify}
                        />
                      </div>
                    )}

                    {selection.line && (
                      <LineLook
                        key={`${selection.nodeId}:${selection.line.length}:${selection.line.angleDegrees}:${unitSystem}`}
                        line={selection.line}
                        units={unitSystem}
                        editable={doc.editable}
                        onError={notify}
                        onChange={async (patch) => {
                          applied(
                            (await api.setLineLook(selection.nodeId, patch)) as { ok: boolean; reason?: string; doc?: Doc },
                          );
                        }}
                      />
                    )}

                    {selection.dimension && (
                      <div
                        className="tool-group"
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
                          event.preventDefault();
                          event.target.closest('.field-row, .field:not(.field-row .field)')?.nextElementSibling?.querySelector('button')?.click();
                        }}
                      >
                        <span className="tool-label">Dimension</span>
                        <div className="field-row">
                          <div className="field">
                            <label htmlFor="dim-length">Length</label>
                            <input
                              id="dim-length"
                              data-draft="dim-length"
                              value={dimLengthDraft}
                              disabled={!doc.editable}
                              onChange={(e) => setDimLengthDraft(e.target.value)}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor="dim-angle">Angle °</label>
                            <input
                              id="dim-angle"
                              data-draft="dim-angle"
                              value={dimAngleDraft}
                              disabled={!doc.editable}
                              onChange={(e) => setDimAngleDraft(e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="actions-row">
                          <button
                            type="button"
                            disabled={!doc.editable}
                            onClick={async () => {
                              const length = parseLength(dimLengthDraft, unitSystem);
                              const angle = Number(dimAngleDraft);
                              if (!(length && length > 0) || !Number.isFinite(angle)) {
                                notify('Enter a length and angle');
                                return;
                              }
                              applied(
                                (await api.setDimensionProps(selection.nodeId, length, angle)) as {
                                  ok: boolean;
                                  reason?: string;
                                  doc?: Doc;
                                },
                              );
                            }}
                          >
                            Apply length / angle
                          </button>
                        </div>
                        <div className="field">
                          <label htmlFor="dim-scale">Scale drawing to dimension</label>
                          <input
                            id="dim-scale"
                            value={dimScaleDraft}
                            disabled={!doc.editable}
                            onChange={(e) => setDimScaleDraft(e.target.value)}
                            placeholder="Known real length"
                          />
                        </div>
                        <div className="actions-row">
                          <button
                            type="button"
                            disabled={!doc.editable}
                            title="Uniformly scale the whole plan so this dimension matches the known length"
                            onClick={async () => {
                              const known = parseLength(dimScaleDraft, unitSystem);
                              if (!(known && known > 0)) {
                                notify('Enter the known real length');
                                return;
                              }
                              applied(
                                (await api.scaleToDimension(selection.nodeId, known)) as {
                                  ok: boolean;
                                  reason?: string;
                                  doc?: Doc;
                                },
                              );
                            }}
                          >
                            Scale drawing to dimension
                          </button>
                        </div>
                      </div>
                    )}

                    {selection.canRelabel && (
                      <div className="field">
                        <label htmlFor="label-text">
                          {selection.cls === 'RVLabel' ? 'Text' : 'Name'}
                        </label>
                        {selection.cls === 'RVLabel' ? (
                          <textarea
                            id="label-text"
                            data-draft="label"
                            rows={3}
                            value={labelDraft}
                            onChange={(e) => setLabelDraft(e.target.value)}
                            onBlur={async () => {
                              if (
                                !selection ||
                                selectedId == null ||
                                selection.nodeId !== selectedId ||
                                labelDraft === (selection.text ?? '')
                              ) {
                                return;
                              }
                              applied(
                                (await api.relabel(selection.nodeId, labelDraft)) as {
                                  ok: boolean;
                                  reason?: string;
                                  doc?: Doc;
                                },
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                e.preventDefault();
                                (e.target as HTMLTextAreaElement).blur();
                              }
                            }}
                            disabled={!doc.editable}
                          />
                        ) : (
                          <input
                            id="label-text"
                            data-draft="label"
                            type="text"
                            value={labelDraft}
                            onChange={(e) => setLabelDraft(e.target.value)}
                            onBlur={async () => {
                              if (
                                !selection ||
                                selectedId == null ||
                                selection.nodeId !== selectedId ||
                                labelDraft.trim() === (selection.name ?? '').trim()
                              ) {
                                return;
                              }
                              applied(
                                (await api.relabel(selection.nodeId, labelDraft)) as {
                                  ok: boolean;
                                  reason?: string;
                                  doc?: Doc;
                                },
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            disabled={!doc.editable}
                          />
                        )}
                        <span className="field-help">
                          {selection.cls === 'RVLabel'
                            ? 'Double-click it on the plan to edit it there.'
                            : 'Shown on the plan and in the pull sheet.'}
                        </span>
                      </div>
                    )}

                    {selection.canRelabel && selection.cls !== 'RVLabel' && selection.name && LINE_ARRAY.test(selection.name) && (
                      <div className="field">
                        <label htmlFor="line-array-boxes">Boxes</label>
                        <input
                          // A new name (from here or the Name field) resets the box.
                          key={selection.name}
                          id="line-array-boxes"
                          type="number"
                          min={1}
                          max={MAX_LINE_ARRAY_BOXES}
                          step={1}
                          defaultValue={lineArrayBoxes(selection.name) ?? 6}
                          onBlur={async (e) => {
                            const n = Number(e.target.value);
                            const name = selection.name;
                            if (!name || !Number.isInteger(n) || n < 1 || n > MAX_LINE_ARRAY_BOXES || n === (lineArrayBoxes(name) ?? 6)) return;
                            const next = withLineArrayBoxes(name, n);
                            setLabelDraft(next);
                            applied((await api.relabel(selection.nodeId, next)) as { ok: boolean; reason?: string; doc?: Doc });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          disabled={!doc.editable}
                        />
                        <span className="field-help">Boxes in this hang.</span>
                      </div>
                    )}

                    {selection.cls === 'RVLabel' && selection.textStyle && (
                      <div className="tool-group text-format-inspector">
                        <span className="tool-label">Text formatting</span>
                        <div className="text-format-heading">
                          {textEditingId === selection.nodeId ? (
                            <button className="primary" onClick={() => void commitTextEditing(true)}>Done editing</button>
                          ) : (
                            <button onClick={() => startTextEditing(selection.nodeId)}>Edit on canvas</button>
                          )}
                        </div>
                        <div className="field-row">
                          <div className="field">
                            <label htmlFor="text-font-family">Font</label>
                            <input
                              id="text-font-family"
                              list="text-font-family-options"
                              value={textStyleDraft.family}
                              disabled={!doc.editable}
                              onChange={(event) => setTextStyleDraft((current) => ({ ...current, family: event.target.value }))}
                              onBlur={(event) => void applyTextStyle({ family: event.target.value })}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                              }}
                            />
                            <datalist id="text-font-family-options">
                              {['Arial', 'Helvetica', 'Times New Roman', 'Georgia', 'Courier New', 'Verdana', 'Tahoma'].map((family) => (
                                  <option key={family} value={family}>{family}</option>
                              ))}
                            </datalist>
                          </div>
                          <div className="field text-format-size-field">
                            <label htmlFor="text-font-size">Size</label>
                            <div className="text-format-number">
                              <input
                                id="text-font-size"
                                className="num"
                                type="number"
                                min={4}
                                max={144}
                                step={1}
                                value={textSizeDraft}
                                disabled={!doc.editable}
                                onChange={(event) => setTextSizeDraft(event.target.value)}
                                onBlur={() => {
                                  const size = Number(textSizeDraft);
                                  if (size >= 4 && size <= 144) void applyTextStyle({ size });
                                  else notify('Text size must be between 4 and 144 points');
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                                }}
                              />
                              <span>pt</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-format-toggle-grid" role="group" aria-label="Text styles">
                          <button className={textStyleDraft.bold ? 'is-on' : ''} onClick={() => void applyTextStyle({ bold: !textStyleDraft.bold })} aria-pressed={textStyleDraft.bold}><b>B</b><span>Bold</span></button>
                          <button className={textStyleDraft.italic ? 'is-on' : ''} onClick={() => void applyTextStyle({ italic: !textStyleDraft.italic })} aria-pressed={textStyleDraft.italic}><i>I</i><span>Italic</span></button>
                          <button className={textStyleDraft.underline ? 'is-on' : ''} onClick={() => void applyTextStyle({ underline: !textStyleDraft.underline })} aria-pressed={textStyleDraft.underline}><u>U</u><span>Underline</span></button>
                          <button className={textStyleDraft.strikeOut ? 'is-on' : ''} onClick={() => void applyTextStyle({ strikeOut: !textStyleDraft.strikeOut })} aria-pressed={textStyleDraft.strikeOut}><s>S</s><span>Strike</span></button>
                        </div>
                        <div className="field">
                          <label htmlFor="text-rotation">Text rotation</label>
                          <div className="rotation-row">
                            <input
                              id="text-rotation"
                              className="num"
                              type="number"
                              min={-3600}
                              max={3600}
                              step={5}
                              value={textRotationDraft}
                              disabled={!doc.editable}
                              onChange={(event) => setTextRotationDraft(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') event.currentTarget.blur();
                              }}
                              // Applies on Enter or on leaving the field, like
                              // every other number in this panel; the Apply
                              // button it used to need was the odd one out.
                              onBlur={() => {
                                const angleDegrees = Number(textRotationDraft);
                                if (
                                  Number.isFinite(angleDegrees) &&
                                  angleDegrees !== (selection?.textStyle?.angleDegrees ?? 0)
                                ) {
                                  void applyTextStyle({ angleDegrees });
                                }
                              }}
                            />
                            <span>°</span>
                          </div>
                          <div className="text-angle-presets">
                            {[0, -45, 45, 90].map((angleDegrees) => (
                              <button
                                key={angleDegrees}
                                disabled={!doc.editable}
                                onClick={() => {
                                  setTextRotationDraft(String(angleDegrees));
                                  void applyTextStyle({ angleDegrees });
                                }}
                              >{angleDegrees}°</button>
                            ))}
                          </div>
                        </div>
                        <p className="hint">Double-click text to edit it on the plan. Enter finishes, Shift+Enter starts a new line, Esc cancels.</p>
                      </div>
                    )}

                    {(canResizeSelection || canPositionSelection || canTransformSelection || elevationKey) && (
                      <div className="tool-group transform-panel">
                        <span className="tool-label">Position &amp; size</span>
                        <p className="hint transform-hint">
                          X and Y place its center; W and D are its footprint; Z lifts it off the floor.
                        </p>

                        {(canResizeSelection || canPositionSelection) && (
                          <div className="field">
                            <label htmlFor="drawing-units">Units</label>
                            <Select
                              id="drawing-units"
                              value={unitSystem}
                              onChange={(e) => setDrawingUnits(e.target.value === 'metric' ? 'metric' : 'imperial')}
                              title="How lengths are shown and how bare numbers are read."
                            >
                              <option value="imperial">Feet &amp; inches</option>
                              <option value="metric">Meters &amp; centimeters</option>
                            </Select>
                          </div>
                        )}

                        {canPositionSelection && (
                          <div className="field transform-row">
                            <div className="transform-labels" aria-hidden="true">
                              <ScrubLabel
                                disabled={!doc.editable}
                                pixelsPerUnit={2}
                                onDelta={(d) => {
                                  beginTransformScrub();
                                  const delta = d * UNITS_PER_INCH;
                                  setPositionDraft((c) => {
                                    const base = parseLength(c.x, unitSystem);
                                    if (base == null || !Number.isFinite(base)) return c;
                                    const next = {
                                      ...c,
                                      x: formatLength(Math.max(UNITS_PER_INCH / 4, base + delta), unitSystem),
                                    };
                                    positionDraftRef.current = next;
                                    return next;
                                  });
                                  scrubMovePending.current.dx += delta;
                                  queueScrubCommit(flushScrubMove);
                                }}
                                onScrubEnd={() => endTransformScrub(() => void flushScrubMove())}
                              >
                                X
                              </ScrubLabel>
                              <ScrubLabel
                                disabled={!doc.editable}
                                pixelsPerUnit={2}
                                onDelta={(d) => {
                                  beginTransformScrub();
                                  const delta = d * UNITS_PER_INCH;
                                  setPositionDraft((c) => {
                                    const base = parseLength(c.y, unitSystem);
                                    if (base == null || !Number.isFinite(base)) return c;
                                    const next = {
                                      ...c,
                                      y: formatLength(Math.max(UNITS_PER_INCH / 4, base + delta), unitSystem),
                                    };
                                    positionDraftRef.current = next;
                                    return next;
                                  });
                                  scrubMovePending.current.dy += delta;
                                  queueScrubCommit(flushScrubMove);
                                }}
                                onScrubEnd={() => endTransformScrub(() => void flushScrubMove())}
                              >
                                Y
                              </ScrubLabel>
                            </div>
                            <div className="size-row">
                              <input
                                id="pos-x"
                                data-draft="x"
                                className="num"
                                value={positionDraft.x}
                                onChange={(event) =>
                                  setPositionDraft((current) => ({ ...current, x: event.target.value }))
                                }
                                disabled={!doc.editable}
                                onBlur={() => void commitSelectionPosition()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitSelectionPosition();
                                }}
                                aria-label="Center X"
                                placeholder="X"
                              />
                              <input
                                className="num"
                                value={positionDraft.y}
                                data-draft="y"
                                onChange={(event) =>
                                  setPositionDraft((current) => ({ ...current, y: event.target.value }))
                                }
                                disabled={!doc.editable}
                                onBlur={() => void commitSelectionPosition()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitSelectionPosition();
                                }}
                                aria-label="Center Y"
                                placeholder="Y"
                              />
                            </div>
                          </div>
                        )}

                        {canResizeSelection && (
                          <div className="field transform-row">
                            <div className="transform-labels">
                              <ScrubLabel
                                disabled={!doc.editable}
                                pixelsPerUnit={2}
                                onDelta={(d) => {
                                  beginTransformScrub();
                                  sizeEditedRef.current = 'width';
                                  const delta = d * UNITS_PER_INCH;
                                  setSizeDraft((c) => {
                                    const base = parseLength(c.width, unitSystem);
                                    if (base == null || !Number.isFinite(base)) return c;
                                    const next = {
                                      ...c,
                                      width: formatLength(Math.max(UNITS_PER_INCH / 4, base + delta), unitSystem),
                                    };
                                    sizeDraftRef.current = next;
                                    return next;
                                  });
                                }}
                                onScrubEnd={() => endTransformScrub(() => void commitSelectionSize())}
                              >
                                W
                              </ScrubLabel>
                              <ScrubLabel
                                disabled={!doc.editable}
                                pixelsPerUnit={2}
                                onDelta={(d) => {
                                  beginTransformScrub();
                                  sizeEditedRef.current = 'height';
                                  const delta = d * UNITS_PER_INCH;
                                  setSizeDraft((c) => {
                                    const base = parseLength(c.height, unitSystem);
                                    if (base == null || !Number.isFinite(base)) return c;
                                    const next = {
                                      ...c,
                                      height: formatLength(Math.max(UNITS_PER_INCH / 4, base + delta), unitSystem),
                                    };
                                    sizeDraftRef.current = next;
                                    return next;
                                  });
                                }}
                                onScrubEnd={() => endTransformScrub(() => void commitSelectionSize())}
                              >
                                D
                              </ScrubLabel>
                              <button
                                type="button"
                                className={`transform-lock${sizeAspectLocked ? ' is-on' : ''}`}
                                disabled={!doc.editable}
                                aria-pressed={sizeAspectLocked}
                                title={
                                  sizeAspectLocked
                                    ? 'Proportions locked: unlock to stretch freely'
                                    : 'Lock proportions (keep aspect ratio)'
                                }
                                onClick={() => setSizeAspectLocked((on) => !on)}
                              >
                                {sizeAspectLocked ? 'Locked' : 'Free'}
                              </button>
                            </div>
                            <div className="size-row">
                              <input
                                id="size-w"
                                data-draft="width"
                                className="num"
                                value={sizeDraft.width}
                                onChange={(event) => {
                                  sizeEditedRef.current = 'width';
                                  setSizeDraft((current) => ({ ...current, width: event.target.value }));
                                }}
                                disabled={!doc.editable}
                                onBlur={() => void commitSelectionSize()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitSelectionSize();
                                }}
                                aria-label="Width"
                                placeholder={unitSystem === 'metric' ? '120cm' : "4'"}
                              />
                              <input
                                className="num"
                                value={sizeDraft.height}
                                data-draft="height"
                                onChange={(event) => {
                                  sizeEditedRef.current = 'height';
                                  setSizeDraft((current) => ({ ...current, height: event.target.value }));
                                }}
                                disabled={!doc.editable}
                                onBlur={() => void commitSelectionSize()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitSelectionSize();
                                }}
                                aria-label="Depth"
                                placeholder={unitSystem === 'metric' ? '80cm' : "3'"}
                              />
                            </div>
                          </div>
                        )}

                        {elevationKey && selection && /shape/i.test(selection.cls) && (
                          <div className="field transform-row">
                            <div className="transform-labels">
                              <ScrubLabel
                                disabled={!doc.editable}
                                pixelsPerUnit={2}
                                onDelta={(d) => {
                                  beginTransformScrub();
                                  setElevationDraft((prev) => {
                                    const base = parseLength(prev || "0'", unitSystem);
                                    if (base == null || !Number.isFinite(base)) return prev;
                                    const next = formatLength(
                                      Math.max(0, base + d * UNITS_PER_INCH),
                                      unitSystem,
                                    );
                                    elevationDraftRef.current = next;
                                    return next;
                                  });
                                }}
                                onScrubEnd={() => endTransformScrub(() => void commitElevation())}
                              >
                                Height off floor
                              </ScrubLabel>
                            </div>
                            <div className="size-row">
                              <input
                                id="elev-height"
                                data-draft="elevation"
                                className="num"
                                value={elevationDraft}
                                onChange={(event) => setElevationDraft(event.target.value)}
                                disabled={!doc.editable}
                                placeholder="Auto"
                                title="Hang height above the floor"
                                onBlur={() => void commitElevation()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitElevation();
                                  if (e.key === 'Escape') {
                                    setElevationDraft(elevationShownRef.current);
                                    elevationDraftRef.current = elevationShownRef.current;
                                  }
                                }}
                              />
                            </div>
                            <p className="hint" style={{ marginTop: 4 }}>
                              Above floor — truss, screens, flown gear
                            </p>
                            {/truss/i.test(selection.name ?? '') && (
                              <div className="text-action-row" style={{ marginTop: 6 }}>
                                {[12, 16, 20].map((ft) => (
                                  <button
                                    key={ft}
                                    type="button"
                                    className="text-action"
                                    disabled={!doc.editable}
                                    onClick={() => {
                                      const next = formatLength(ft * UNITS_PER_FOOT, unitSystem);
                                      setElevationDraft(next);
                                      elevationDraftRef.current = next;
                                      void commitElevation();
                                    }}
                                  >
                                    {ft}′
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                      </div>
                    )}

                    {aimControls}

                    {!selectionIsMarkup && (
                    <div className="tool-group repeat-group">
                      <span className="tool-label">Repeat in rows</span>
                      <p className="hint">
                        Copy this item into rows and columns (up to 200). A gap is the clear space between copies.
                      </p>
                      <div className="field-row">
                        <div className="field">
                          <label htmlFor="array-cols">Columns</label>
                          <input
                            id="array-cols"
                            className="num"
                            value={arrayColsDraft}
                            disabled={!doc.editable || selectedIds.length !== 1}
                            onChange={(e) => setArrayColsDraft(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="array-rows">Rows</label>
                          <input
                            id="array-rows"
                            className="num"
                            value={arrayRowsDraft}
                            disabled={!doc.editable || selectedIds.length !== 1}
                            onChange={(e) => setArrayRowsDraft(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="field-row">
                        <div className="field">
                          <label htmlFor="array-gap-x">Gap X</label>
                          <input
                            id="array-gap-x"
                            className="num"
                            value={arrayGapXDraft}
                            placeholder={formatLength(0, unitSystem)}
                            disabled={!doc.editable || selectedIds.length !== 1}
                            onChange={(e) => setArrayGapXDraft(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="array-gap-y">Gap Y</label>
                          <input
                            id="array-gap-y"
                            className="num"
                            value={arrayGapYDraft}
                            placeholder={formatLength(0, unitSystem)}
                            disabled={!doc.editable || selectedIds.length !== 1}
                            onChange={(e) => setArrayGapYDraft(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="repeat-row">
                        <div className="seg repeat-dirs" role="group" aria-label="1-row direction">
                          {(
                            [
                              ['left', '←'],
                              ['up', '↑'],
                              ['down', '↓'],
                              ['right', '→'],
                            ] as const
                          ).map(([dir, glyph]) => (
                            <button
                              key={dir}
                              type="button"
                              className={arrayDirection === dir ? 'is-on' : ''}
                              aria-pressed={arrayDirection === dir}
                              aria-label={dir}
                              disabled={!doc.editable || selectedIds.length !== 1}
                              onClick={() => setArrayDirection(dir)}
                            >
                              {glyph}
                            </button>
                          ))}
                        </div>
                        <button
                          className="btn-solid repeat-go"
                          onClick={() => void arraySelectionGrid()}
                          disabled={!doc.editable || selectedIds.length !== 1}
                          title="Duplicate on a grid: with no gap the copies touch"
                        >
                          {arrayColsDraft || '…'}×{arrayRowsDraft || '…'}
                        </button>
                      </div>
                    </div>
                    )}

                    {!selectionIsMarkup && (
                    <div className="tool-group">
                      <span className="tool-label">Keep off the wall</span>
                      <div className="field-row">
                        <div className="field">
                          <label htmlFor="wall-setback">Setback</label>
                          <input
                            id="wall-setback"
                            className="num"
                            value={wallSetbackDraft}
                            disabled={!doc.editable}
                            onChange={(e) => setWallSetbackDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void applyWallSetback();
                            }}
                            placeholder={unitSystem === 'metric' ? '0.6m' : "2'"}
                          />
                        </div>
                        <div className="field" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn-outline"
                            disabled={!doc.editable || !selectedIds.length}
                            onClick={() => void applyWallSetback()}
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                      <div className="seg" role="group" aria-label="Setback mode" style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className={wallSetbackMode === 'each' ? 'is-on' : ''}
                          aria-pressed={wallSetbackMode === 'each'}
                          disabled={!doc.editable}
                          onClick={() => setWallSetbackMode('each')}
                        >
                          Each
                        </button>
                        <button
                          type="button"
                          className={wallSetbackMode === 'group' ? 'is-on' : ''}
                          aria-pressed={wallSetbackMode === 'group'}
                          disabled={!doc.editable}
                          onClick={() => setWallSetbackMode('group')}
                        >
                          As group
                        </button>
                      </div>
                      <label className="setting-check" style={{ marginTop: 8 }}>
                        <input
                          type="checkbox"
                          checked={wallSetbackFace}
                          disabled={!doc.editable || selectedIds.length !== 1}
                          onChange={(e) => setWallSetbackFace(e.target.checked)}
                        />
                        <span>Face wall (single item)</span>
                      </label>
                      <p className="hint">Moves it this far in from the nearest wall.</p>
                    </div>
                    )}

                    <p className="hint">Drag to move · arrows nudge (Shift fine, Alt 1′) · turn, flip, color and duplicate are in the bar above the plan.</p>
                  </>
                ) : null}
                </InspectorSection>
              </div>

              {selectedIds.length === 0 && (
              <div className="section">
                <div className="section-title">
                  <span>{doc.scene.title ?? 'Plan'}</span>
                </div>
                <dl className="facts">
                  <div>
                    <dt>Room</dt>
                    <dd className="num">
                      {extent
                        ? [extent.maxX - extent.minX, extent.maxY - extent.minY]
                            .map((size) => formatLength(size, unitSystem, unitSystem === 'metric' ? {} : { precision: 0 }))
                            .join(' × ')
                        : '—'}
                    </dd>
                  </div>
                  {furnitureCounts.chairs > 0 && (
                    <div>
                      <dt>Chairs</dt>
                      <dd className="num">{furnitureCounts.chairs.toLocaleString()}</dd>
                    </div>
                  )}
                  {furnitureCounts.tables > 0 && (
                    <div>
                      <dt>Tables</dt>
                      <dd className="num">{furnitureCounts.tables.toLocaleString()}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Drawn shapes</dt>
                    <dd className="num">{doc.scene.primitives.length.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>File</dt>
                    <dd className="num">{formatBytes(doc.byteLength)}</dd>
                  </div>
                </dl>

                {(doc.repaired || doc.warnings > 0 || !doc.editable) && (
                  <div className="notice" style={{ marginTop: 12 }}>
                    <IconWarning size={14} />
                    <div>
                      {doc.repaired && <p>Recovered from a damaged file. Some geometry may be missing.</p>}
                      {doc.warnings > 0 && (
                        <p>
                          {doc.warnings} object{doc.warnings === 1 ? '' : 's'} could not be decoded.
                        </p>
                      )}
                      {!doc.editable && <p>Read-only: this file does not reproduce byte for byte.</p>}
                    </div>
                  </div>
                )}
              </div>
              )}
                </>
              , paneSlots.properties)}

              {paneSlots.room && paneShown('room') && createPortal(
                <div className="section room-inspect-gate">
                  <div className="section-title">
                    <span>Room</span>
                  </div>
                  <p className="room-inspect-gate-lead">
                    {roomSizeText
                      ? `Current room · ${roomSizeText}`
                      : 'Room size appears after the outline is finished.'}
                  </p>
                  <p className="room-inspect-gate-copy">
                    Open room layout to resize or reshape. Edit walls works right on the plan.
                  </p>
                  <div className="show-setup-actions room-inspect-gate-actions">
                    <button
                      type="button"
                      className="btn-solid"
                      disabled={!doc.editable || !doc.hasRoom}
                      onClick={() => openRoomEditWorkspace('room')}
                    >
                      Open room layout
                    </button>
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={!doc.editable || !doc.hasRoom}
                      onClick={() => openRoomEditWorkspace('walls')}
                    >
                      Edit walls
                    </button>
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={!doc.editable}
                      onClick={() => {
                        setShellMode('setup');
                        const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
                        if (refusal) notify(refusal);
                        else setSelectedIds([]);
                      }}
                    >
                      {isPressed(tool, roomOutlineChoice) ? 'Cancel outline' : 'Draw room outline'}
                    </button>
                  </div>
                </div>
              , paneSlots.room)}

              {paneSlots.layers && paneShown('layers') && createPortal(
                <>
              <div className="section layer-manager">
                {/* Two stat tiles used to sit under this heading, in a 60px
                    banner. The first ("5/5 Visible layers") repeated the
                    summary already on this heading's right edge, verbatim; the
                    second ("0 of 0 objects shown") restated a number the group
                    rows below already carry per group. Both are gone; the
                    heading was always saying it. */}
                <div className="section-title">
                  <span>Drawing layers</span>
                  <span className="layer-summary">{visible.size}/{LAYERS.length} visible</span>
                </div>
                <div className="layer-bulk-actions" aria-label="Layer visibility controls">
                  <button type="button" onClick={() => setAllLayersVisible(true)} disabled={!doc}>
                    <IconLayers size={14} />
                    Show all
                  </button>
                  <button type="button" onClick={() => setAllLayersVisible(false)} disabled={!doc || visible.size === 0}>
                    Hide all
                  </button>
                </div>
                <div className="search layer-search">
                  <IconSearch size={13} />
                  <input
                    aria-label="Search layers"
                    placeholder="Find a layer or item…"
                    value={layerQuery}
                    onChange={(event) => setLayerQuery(event.target.value)}
                  />
                </div>
                <div className="layer-groups">
                  {organizedLayers.map((group) => {
                    const groupLayers = LAYERS.filter((layer) => layer.group === group.id);
                    const visibleInGroup = groupLayers.filter((layer) => visible.has(layer.id)).length;
                    const allGroupVisible = visibleInGroup === groupLayers.length;
                    const groupObjectCount = groupLayers.reduce(
                      (total, layer) => total + (layerCounts.get(layer.id) ?? 0),
                      0,
                    );
                    const emptyLayerCount = group.layers.filter(
                      (layer) => (layerCounts.get(layer.id) ?? 0) === 0,
                    ).length;
                    const groupOpen = !!layerQuery.trim() || openLayerGroups.has(group.id);
                    const groupPanelId = `layer-group-${group.id}`;
                    return (
                      <section className={`layer-group${groupOpen ? ' is-open' : ''}`} key={group.id}>
                        <header className="layer-group-heading">
                          <button
                            type="button"
                            className="layer-group-disclosure"
                            aria-expanded={groupOpen}
                            aria-controls={groupPanelId}
                            onClick={() => toggleLayerGroupOpen(group.id)}
                          >
                            <span className="layer-group-chevron" aria-hidden>›</span>
                            <span className="layer-group-copy">
                              <strong>{group.label}</strong>
                              <small>{group.description}</small>
                            </span>
                            <span className="layer-group-count num">
                              {groupLayers.length} layer{groupLayers.length === 1 ? '' : 's'}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="layer-group-select"
                            onClick={() => selectLayerGroup(group.id)}
                            disabled={!doc || groupObjectCount === 0}
                            title={groupObjectCount === 1 ? `Select the object in ${group.label}` : `Select all ${groupObjectCount.toLocaleString()} objects in ${group.label}`}
                          >
                            Select
                            <span className="num">{groupObjectCount.toLocaleString()}</span>
                          </button>
                          <button
                            type="button"
                            className="layer-group-visibility"
                            onClick={() => setLayerGroupVisible(group.id, !allGroupVisible)}
                            title={`${allGroupVisible ? 'Hide' : 'Show'} every layer in ${group.label}`}
                          >
                            {allGroupVisible ? 'Hide' : 'Show'}
                            <span className="num">{visibleInGroup}/{groupLayers.length}</span>
                          </button>
                        </header>
                        <div className="layer-group-panel" id={groupPanelId} hidden={!groupOpen}>
                          <ul className="layers">
                            {group.layers.map((layer) => {
                              const count = layerCounts.get(layer.id) ?? 0;
                              const isVisible = visible.has(layer.id);
                              const query = layerQuery.trim().toLowerCase();
                              // Empty layers took most of the list as dimmed rows. They stay
                              // reachable through the "Show empty layers" toggle below.
                              if (count === 0 && !showEmptyLayers && !query) return null;
                              const items = layerItems.get(layer.id) ?? [];
                              const matchingItems = query
                                ? items.filter((item) => item.searchText.includes(query))
                                : items;
                              const hasItemSearchMatch = !!query && matchingItems.length > 0;
                              const displayedItems = hasItemSearchMatch ? matchingItems : items;
                              const itemsOpen = openItemLayers.has(layer.id) || hasItemSearchMatch;
                              const itemLimit = layerItemLimits[layer.id] ?? 50;
                              const shownItems = displayedItems.slice(0, itemLimit);
                              const itemPanelId = `layer-items-${layer.id}`;
                              return (
                                <li
                                  key={layer.id}
                                  className={`${isVisible ? 'is-visible' : 'is-hidden'}${count === 0 ? ' is-empty' : ''}${itemsOpen ? ' has-items-open' : ''}`}
                                  onContextMenu={(event) => {
                                    if (!doc) return;
                                    // The item rows inside an open layer have their own menu.
                                    if ((event.target as HTMLElement).closest('.layer-item-panel')) return;
                                    event.preventDefault();
                                    setContextMenu({ kind: 'layer', at: { x: event.clientX, y: event.clientY }, layerId: layer.id });
                                  }}
                                >
                                  <div className="layer-row-main">
                                    <button
                                      type="button"
                                      className={`layer-tree-toggle${itemsOpen ? ' is-open' : ''}`}
                                      onClick={() => toggleLayerItemsOpen(layer.id)}
                                      disabled={!doc || items.length === 0}
                                      aria-expanded={itemsOpen}
                                      aria-controls={itemPanelId}
                                      aria-label={`${itemsOpen ? 'Collapse' : 'Expand'} ${layer.label} items`}
                                      title={items.length ? `${items.length.toLocaleString()} items` : 'No items'}
                                    >
                                      <IconChevronDown size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className="layer-eye"
                                      onClick={() => toggleLayer(layer.id)}
                                      aria-pressed={isVisible}
                                      title={`${isVisible ? 'Hide' : 'Show'} ${layer.label}`}
                                      aria-label={`${isVisible ? 'Hide' : 'Show'} ${layer.label}`}
                                    >
                                      <span className="layer-check" aria-hidden>
                                        {isVisible && <IconEye size={14} />}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      className="layer-select-surface"
                                      onClick={() => selectLayer(layer.id)}
                                      disabled={!doc || count === 0}
                                      title={count === 1 ? `Select the object on ${layer.label}` : `Select all ${count.toLocaleString()} objects on ${layer.label}`}
                                    >
                                      <span className="layer-thumbnail" style={{ color: layer.tint }} aria-hidden>
                                        {layer.id === 'measurements' ? (
                                          <IconDimension size={15} />
                                        ) : layer.id === 'annotation' ? (
                                          <IconText size={15} />
                                        ) : layer.id === 'architecture' ? (
                                          <IconDrawPolygon size={15} />
                                        ) : layer.id === 'staging' ? (
                                          <IconDrawRect size={15} />
                                        ) : layer.id === 'seating' ? (
                                          <IconChair size={15} />
                                        ) : (
                                          <IconLayers size={15} />
                                        )}
                                      </span>
                                      <span className="layer-copy">
                                        <strong>{layer.label}</strong>
                                        <small>{layer.description}</small>
                                      </span>
                                      <span className="layer-object-count num" title={`${count} objects`}>{count}</span>
                                    </button>
                                    <button
                                      type="button"
                                      className={`layer-lock${lockedLayers.has(layer.id) ? ' is-on' : ''}`}
                                      onClick={() => toggleLayerLock(layer.id)}
                                      disabled={!doc}
                                      aria-pressed={lockedLayers.has(layer.id)}
                                      title={
                                        lockedLayers.has(layer.id)
                                          ? `Unlock ${layer.label} — it can be selected and moved again`
                                          : `Lock ${layer.label} — still drawn and still snapped to, but not selectable`
                                      }
                                      aria-label={`${lockedLayers.has(layer.id) ? 'Unlock' : 'Lock'} ${layer.label}`}
                                    >
                                      <IconLock size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className={`layer-print${unprintedLayers.has(layer.id) ? '' : ' is-on'}`}
                                      onClick={() => toggleLayerPrinted(layer.id)}
                                      disabled={!doc}
                                      aria-pressed={!unprintedLayers.has(layer.id)}
                                      title={
                                        unprintedLayers.has(layer.id)
                                          ? `${layer.label} is left off printed sheets and exports`
                                          : `${layer.label} is included on printed sheets and exports`
                                      }
                                      aria-label={`${unprintedLayers.has(layer.id) ? 'Include' : 'Leave'} ${layer.label} ${unprintedLayers.has(layer.id) ? 'on' : 'off'} printed sheets`}
                                    >
                                      <IconPrint size={13} />
                                    </button>
                                  </div>
                                  <div className="layer-row-actions">
                                    <button
                                      type="button"
                                      className="layer-items-disclosure"
                                      onClick={() => toggleLayerItemsOpen(layer.id)}
                                      disabled={!doc || items.length === 0}
                                      aria-expanded={itemsOpen}
                                      aria-controls={itemPanelId}
                                    >
                                      <span className="layer-items-chevron" aria-hidden>›</span>
                                      Items
                                      <span className="num">{items.length.toLocaleString()}</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="layer-select"
                                      onClick={() => selectLayer(layer.id)}
                                      disabled={!doc || count === 0}
                                      title={`Select every object on the ${layer.label.toLowerCase()} layer`}
                                    >
                                      Select
                                    </button>
                                    <button
                                      type="button"
                                      className={`layer-only layer-focus${focusLayerId === layer.id ? ' is-on' : ''}`}
                                      onClick={() => focusLayer(layer.id)}
                                      disabled={!doc || count === 0}
                                      aria-pressed={focusLayerId === layer.id}
                                      title={
                                        focusLayerId === layer.id
                                          ? `Leave focus on ${layer.label}`
                                          : `Work on ${layer.label} only; other layers stay visible but dimmed`
                                      }
                                    >
                                      Focus
                                    </button>
                                    <button
                                      type="button"
                                      className="layer-only"
                                      onClick={() => showOnlyLayer(layer.id)}
                                      disabled={!doc || count === 0}
                                      title={`Hide every layer except ${layer.label}`}
                                    >
                                      Only
                                    </button>
                                  </div>
                                  <div className="layer-item-panel" id={itemPanelId} hidden={!itemsOpen}>
                                    <div className="layer-item-panel-heading">
                                      <span>
                                        <strong>{hasItemSearchMatch ? 'Matching items' : 'Every item'}</strong>
                                        <small>Choose a row to go to it</small>
                                      </span>
                                      <span className="num">{displayedItems.length.toLocaleString()}</span>
                                    </div>
                                    <div className="layer-item-list" role="list" aria-label={`Items on ${layer.label}`}>
                                      {shownItems.map((item, index) => (
                                        <div
                                          role="listitem"
                                          key={item.selectId}
                                          className={`layer-tree-item${hiddenObjectIds.has(item.selectId) ? ' is-hidden' : ''}${lockedObjectIds.has(item.selectId) ? ' is-locked' : ''}${selectedIds.includes(item.selectId) ? ' is-selected' : ''}`}
                                        >
                                          <button
                                            type="button"
                                            className={selectedIds.includes(item.selectId) ? 'is-selected' : ''}
                                            onClick={() => selectLayerItem(layer.id, item)}
                                            disabled={hiddenObjectIds.has(item.selectId) || lockedObjectIds.has(item.selectId)}
                                            onContextMenu={(event) => {
                                              event.preventDefault();
                                              if (!selectedIds.includes(item.selectId)) selectLayerItem(layer.id, item);
                                              setContextMenu({
                                                kind: 'plan',
                                                at: { x: event.clientX, y: event.clientY },
                                                nodeId: item.selectId,
                                                plan: { x: item.x ?? 0, y: item.y ?? 0 },
                                                stack: [],
                                              });
                                            }}
                                            aria-current={selectedIds.includes(item.selectId) ? 'true' : undefined}
                                          >
                                            <span className="layer-item-index num">{index + 1}</span>
                                            <span className="layer-item-icon" aria-hidden>
                                              {layerItemIcon(item.kind)}
                                            </span>
                                            <span className="layer-item-copy">
                                              <strong>{item.label}</strong>
                                              <small>
                                                {item.kind}
                                                {item.x !== undefined && item.y !== undefined
                                                  ? ` · ${formatLength(item.x, unitSystem)}, ${formatLength(item.y, unitSystem)}`
                                                  : ''}
                                              </small>
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            className={`layer-item-lock${lockedObjectIds.has(item.selectId) ? ' is-on' : ''}`}
                                            onClick={() => toggleObjectLocked(item.selectId)}
                                            aria-pressed={lockedObjectIds.has(item.selectId)}
                                            aria-label={`${lockedObjectIds.has(item.selectId) ? 'Unlock' : 'Lock'} ${item.label}`}
                                            title={lockedObjectIds.has(item.selectId) ? 'Unlock' : 'Lock: still drawn and snapped to, but not selectable'}
                                          >
                                            <IconLock size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            className={`layer-item-eye${hiddenObjectIds.has(item.selectId) ? ' is-off' : ''}`}
                                            onClick={() => toggleObjectHidden(item.selectId)}
                                            aria-pressed={!hiddenObjectIds.has(item.selectId)}
                                            aria-label={`${hiddenObjectIds.has(item.selectId) ? 'Show' : 'Hide'} ${item.label}`}
                                            title={hiddenObjectIds.has(item.selectId) ? 'Show' : 'Hide'}
                                          >
                                            <IconEye size={12} />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                    {shownItems.length < displayedItems.length && (
                                      <button
                                        type="button"
                                        className="layer-items-more"
                                        onClick={() =>
                                          setLayerItemLimits((current) => ({
                                            ...current,
                                            [layer.id]: Math.min(displayedItems.length, itemLimit + 100),
                                          }))
                                        }
                                      >
                                        Show next {Math.min(100, displayedItems.length - shownItems.length).toLocaleString()}
                                        <span className="num">
                                          {(displayedItems.length - shownItems.length).toLocaleString()} remaining
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                          {!layerQuery.trim() && emptyLayerCount > 0 && (
                            <button
                              type="button"
                              className="layer-empty-toggle"
                              onClick={() => setShowEmptyLayers((value) => !value)}
                            >
                              {showEmptyLayers
                                ? 'Hide empty layers'
                                : `Show ${emptyLayerCount} empty layer${emptyLayerCount === 1 ? '' : 's'}`}
                            </button>
                          )}
                        </div>
                      </section>
                    );
                  })}
                  {organizedLayers.length === 0 && (
                    <div className="layer-no-results">
                      <strong>No matching layers. Clear the search.</strong>
                      <span>Try walls, gear, dimensions or shapes.</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="section background-layer-section is-below-layers">
                <BackgroundLayerPanel
                  background={planBackground}
                  extent={doc.scene.roomExtent ?? doc.scene.extent}
                  units={unitSystem}
                  onPreview={setPlanBackground}
                  onCommit={(background, message) => void commitPlanBackground(background, message)}
                  onError={notify}
                  planHasContent={planHasDrawnContent}
                />
              </div>

                </>
              , paneSlots.layers)}
            </>
          ) : (
            <div className="inspector-empty">
              <span className="inspector-empty-icon" aria-hidden>
                <IconSidebarRight size={22} />
              </span>
              <div>
                <small>Inspector</small>
                <strong>Ready when your plan is</strong>
              </div>
              <p>Open or create a plan to see its properties here.</p>
              <ul>
                <li>Select an object to see exact controls</li>
                <li>Choose a tool to see its active state</li>
                <li>Manage visibility from Layers</li>
              </ul>
            </div>
          )}
          </div>
        </aside>
        {contextMenu && doc && (
          <PlanContextMenu
            at={contextMenu.at}
            onClose={closeContextMenu}
            label={contextMenu.kind === 'layer' ? 'Layer actions' : 'Plan actions'}
            items={
              contextMenu.kind === 'layer'
                ? layerMenuItems(contextMenu.layerId)
                : chrome === 'present'
                  ? // Only what looks at the plan; the rest would be a page of gray rows in front of a client.
                    planMenuItems(contextMenu).filter((entry) => !('label' in entry && entry.disabled) && !PRESENT_HIDES.has(entry.id))
                  : planMenuItems(contextMenu)
            }
          />
        )}
        {paneMenu && (
          <PlanContextMenu
            at={paneMenu.at}
            anchorEl={paneMenu.anchor}
            onClose={() => setPaneMenu(null)}
            label={`${PANE_LABELS[paneMenu.pane]} panel layout`}
            items={paneMenuItems(paneMenu.pane)}
          />
        )}
        {toolbarMenu && (
          <PlanContextMenu
            at={toolbarMenu.at}
            anchorEl={toolbarMenu.anchor}
            onClose={() => setToolbarMenu(null)}
            label={{ view: 'View', help: 'Help', plan: 'Plan', app: 'Menu', snap: 'Snap', open: 'Open another plan', beside: 'Side by side', tab: 'Plan tab' }[toolbarMenu.kind]}
            items={
              toolbarMenu.kind === 'tab'
                ? tabMenuItems(toolbarMenu.path)
                : { view: viewMenuItems, help: helpMenuItems, plan: fileMenuItems, app: appMenuItems, snap: snapMenuItems, open: openMenuItems, beside: besideMenuItems }[toolbarMenu.kind]()
            }
          />
        )}

        <SpaceCalculator
          open={calculatorOpen}
          units={unitSystem}
          roomWidth={doc?.scene.roomExtent ? doc.scene.roomExtent.maxX - doc.scene.roomExtent.minX : undefined}
          roomHeight={doc?.scene.roomExtent ? doc.scene.roomExtent.maxY - doc.scene.roomExtent.minY : undefined}
          onClose={() => closeOverlay('calculator')}
          onPlaceProjector={doc?.editable ? (placement) => void placeProjectionFromCalculator(placement) : undefined}
          placeProjectorHint={calculatorScreenHint}
          lensAsk={lensAsk}
          seatingAsk={seatingAsk}
          roomCeiling={roomCeilingHeight || undefined}
          screenName={calculatorScreen}
          onPopOut={popOutCalculator}
        />
        {doc && wallsEditArmed && !refineRoomOpen && (
          <div className="wall-edit-bridge" hidden aria-hidden>
            <RoomPanel
              mode="room"
              editWallsMode
              unitSystem={unitSystem}
              doc={doc}
              onDoc={setDoc}
              onStatus={showStatus}
              onError={notify}
              onSelect={(ids) => {
                setSelectedIds(ids);
                setSelection(null);
              }}
              drawingRoomOutline={isPressed(tool, roomOutlineChoice)}
              onDrawRoomOutline={() => {
                closeOverlay('wall-edit');
                enterMode('inspect');
                setInspectorTab('room');
                const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
                if (refusal) notify(refusal);
                else setSelectedIds([]);
              }}
              onWallEditChange={setWallEdit}
              wallPickIndex={wallPickIndex}
            onPickWall={setWallPickIndex}
              preferredWallAction={wallEditGesture}
              onPreferredWallActionChange={setWallEditGesture}
            />
          </div>
        )}
        {doc && (
          <RoomRefineWorkspace
            open={refineRoomOpen}
            focus={roomWorkspaceFocus}
            doc={doc}
            onDoc={setDoc}
            onStatus={showStatus}
            onError={notify}
            onSelect={(ids) => {
              setSelectedIds(ids);
              setSelection(null);
            }}
            drawingRoomOutline={isPressed(tool, roomOutlineChoice)}
            onDrawRoomOutline={() => {
              closeRoomWorkspace();
              enterMode('inspect');
              setInspectorTab('room');
              const { refusal } = dispatchTool({ type: 'toggle', choice: roomOutlineChoice });
              if (refusal) notify(refusal);
              else setSelectedIds([]);
            }}
            onRoomAuthored={async () => {
              const persisted = await persistNewRoomOutlineIfNeeded();
              if (persisted.doc) {
                setDoc(persisted.doc);
                showStatus('Room saved');
              } else if (persisted.failed) {
                notify(persisted.failed);
              }
            }}
            onWallEditChange={setWallEdit}
            wallPickIndex={wallPickIndex}
            onPickWall={setWallPickIndex}
            wallEditGesture={wallEditGesture}
            onWallEditGestureChange={setWallEditGesture}
            onClose={() => {
              closeRoomWorkspace();
            }}
          />
        )}
      </div>

      <footer className={`statusbar${welcomeMode ? ' is-welcome-hidden' : ''}`}>
        {view === 'plan' && doc && (
          <CursorReadout store={cursorStore} units={unitSystem} />
        )}
        <span className="status-context" title={view === 'plan' ? doc?.path ?? undefined : gear?.path ?? undefined}>
          {view === 'plan'
            ? doc
              ? toolHintText
              : 'No plan open'
            : view === 'gear'
              ? gear?.path ?? gear?.lists[gearIndex]?.title ?? 'No gear list open'
              : `${inventory?.total ?? 0} gear items · saved automatically`}
        </span>
        <div className="spacer" />
        {view === 'plan' && doc && shellMode !== 'none' && (
          <>
            <span className="num status-mode" title="Active shell mode">
              {shellMode}
            </span>
          </>
        )}
        {lastCommandId && (
          <>
            <span className="num status-command" title="Last command ID">
              {lastCommandId}
            </span>
          </>
        )}
        {/* Shown on the bare canvas too. The counts used to appear only while a
            panel was open, which was fine when a finished plan always landed in
            Setup; now that it lands on the drawing, hiding the headcount is
            hiding it exactly when the drawing is all you are looking at. */}
        {view === 'plan' &&
          doc &&
          (furnitureCounts.chairs > 0 || furnitureCounts.tables > 0) && (
          <>
            <span className="num">
              Chairs: {furnitureCounts.chairs} · Tables: {furnitureCounts.tables}
            </span>
            <span className="status-sep" />
          </>
        )}
        {view === 'plan' && seatingClearances && (
          <>
            <span className="num" title="The clearances the seating on the plan was laid out with">
              Aisles: center {formatLength(seatingClearances.centreAisle, unitSystem)}, sides{' '}
              {formatLength(seatingClearances.side, unitSystem)}, wings{' '}
              {formatLength(seatingClearances.wing, unitSystem)}, front{' '}
              {formatLength(seatingClearances.front, unitSystem)}, back{' '}
              {formatLength(seatingClearances.rear, unitSystem)}
            </span>
            <span className="status-sep" />
          </>
        )}
        {/* Only when gear is missing. Otherwise it is under More and Insert. */}
        {view === 'plan' && doc && missingLibraryItems > 0 && (
          <button
            type="button"
            className="status-reload-gear is-missing"
            onClick={() => runCommand('plan.reload-gear')}
            title={`${missingLibraryItems} ${missingLibraryItems === 1 ? 'item is' : 'items are'} not in any shape library and show as dashed boxes. Click to read the libraries again.`}
          >
            {`${missingLibraryItems} not found · Reload gear`}
          </button>
        )}
        {/* Zoom lives on the floating canvas pill, which shows the same number
            and can change it. A second read-only copy here was chrome. */}
      </footer>
    </div>
  );
}
