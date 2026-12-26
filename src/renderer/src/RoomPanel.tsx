/**
 * The Room tab: the room, what it seats, what is built on it.
 *
 * Everything here is driven by the model in the main process, and the split is
 * deliberate. Solving a seating layout is cheap and changes nothing, so the
 * count updates as the numbers are typed and the user sees what a six-foot
 * cross aisle costs *before* four hundred chairs land on the drawing. Only
 * "Place" mutates anything.
 *
 * Measurements are typed, not spun. People say `40'`, `12' 6"`, `3.6m` — a
 * numeric stepper in tenths of an inch would be useless — so every size field
 * takes text and parses it, and holds its last good value when the text is
 * mid-edit and does not parse yet.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { GRADE_NAMES, type SeatGrade } from './seat-ratings.js';

import type { PlanModelView, SeatingPreview } from '../../main/plan-model.js';
import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import type { NewRoomShape, NewRoomSpec } from '../../format/new-room.js';
import { classify } from '../../inventory/classify.js';
import type { Doc } from './App.js';
import {
  IconDrawEllipse,
  IconDrawPolygon,
  IconEdit,
  IconPlus,
  IconRuler,
  IconTrash,
  IconWarning,
} from './icons.js';
import { SnappySlider } from './SnappySlider.js';
import {
  filterSeatingAssets,
  pickPreferredSeatingName,
  PREFERRED_SEATING_CHAIRS,
  PREFERRED_SEATING_TABLES,
  seatingControls,
  seatingDefaults,
  staggersByDefault,
  tableForStyle,
  tableShapeOf,
  tableSizeFromName,
} from './seating-options.js';
import { loadSeatingSession, onSeatingAsk, saveSeatingSession, takeSeatingAsk } from './seating-session.js';
import type { WallEditSession } from './wall-edit.js';
import { Select } from './ui/Select.js';

const api = window.groundplan;

interface Props {
  /** The plan's units: every size here comes back written out, so a change asks again. */
  unitSystem?: UnitSystem;
  /** Room keeps outline/more; seating and refine are dedicated destinations. */
  mode?: 'room' | 'seating' | 'refine';
  doc: Doc;
  onDoc: (doc: Doc) => void;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
  onSelect: (ids: number[]) => void;
  drawingRoomOutline: boolean;
  onDrawRoomOutline: () => void;
  /** After Draw/Redraw rectangle or circle — New Plan custom may need an immediate save. */
  onRoomAuthored?: () => void | Promise<void>;
  /** Live clearance readouts for the status bar (preview + place). */
  /** Fired after Place / Add seating section succeeds. */
  onSeatingApplied?: () => void;
  /** Live wall-edit overlay for the plan canvas (click wall, drag mid-handle). */
  onWallEditChange?: (session: WallEditSession | null) => void;
  /** External wall pick from the canvas. */
  wallPickIndex?: number | null;
  /** The panel picked a wall, so the bar above the plan speaks about it too. */
  onPickWall?: (index: number) => void;
  /** Ribbon “Edit walls” mode — keeps One wall editing armed. */
  editWallsMode?: boolean;
  /** Room layout workspace focus: walls vs whole-room reshape. */
  workspaceFocus?: 'walls' | 'room';
  /** When Edit walls is on, ribbon Push/Curve/Length drives the panel action. */
  preferredWallAction?: 'push' | 'curve' | 'length';
  onPreferredWallActionChange?: (action: 'push' | 'curve' | 'length') => void;
  /** Colour seats by A/V sightline grade on the plan canvas. */
  showSightlineMarkers?: boolean;
  /** Every seat's grade, by the rules of Rate seats in 3D. */
  gradeSeats?: () => Promise<Array<{ grade: SeatGrade }>>;
  onShowSightlineMarkersChange?: (next: boolean) => void;
  /** Plan path — used to persist seating controls across overlay open/close. */
  planPath?: string | null;
  /** Bumps when the equipment library changes so chair/table pickers refresh. */
  inventoryVersion?: number;
  /** Arm a click-to-stamp seating bank (theatre / round / schoolroom / table grid). */
  onArmSeatingStamp?: (request: {
    kind: 'round' | 'theatre' | 'schoolroom';
    chair: string;
    table?: string;
    seats: number;
    rows: number;
    perRow: number;
    angle?: number;
    seatSpacing?: number;
    rowSpacing?: number;
    rowLengths?: number[];
    gridColumns?: number;
    gridRows?: number;
    tableSpacingX?: number;
    tableSpacingY?: number;
  }) => void;
  seatingStampArmed?: boolean;
  onDoneSeatingStamp?: () => void;
  /** Solo a seating bank (isolation focus). */
  onSoloSeatingBank?: (ids: number[]) => void;
  /** Save current seating as a named layout variant kit. */
  onSaveSeatingVariant?: () => void;
  /** User-saved layout kits with seating (for variant switch). */
  layoutVariants?: Array<{ id: string; name: string; chairs: number; banks: number }>;
  layoutVariantsBusy?: boolean;
  /** Apply a saved variant (seating only; caller snapshots first). */
  onApplyLayoutVariant?: (kitId: string) => void | Promise<void>;
  /** One-piece intent: leave Seating and open Place furniture. */
  onPlaceSingleFurniture?: (prefer?: 'chairs' | 'tables') => void;
  /** After Merge starter so chair/table pickers refresh. */
  onInventoryChanged?: () => void;
}

/**
 * A text field holding a measurement.
 *
 * Keeps the raw text so a half-typed `12'` is not fought with, and reports the
 * parsed value only when there is one.
 */
function useLength(initial: number, units: UnitSystem): {
  text: string;
  setText: (value: string) => void;
  value: number | null;
  /** The text is a measurement. Zero counts — "no centre aisle" is an answer. */
  valid: boolean;
  /** It is also a size, which is what a width or a depth has to be. */
  positive: boolean;
} {
  const [text, setText] = useState(() => formatLength(initial, units));

  // Switching the unit system rewrites the box, which is the whole point of
  // the toggle: the same measurement, said the other way.
  useEffect(() => {
    setText((current) => {
      const parsed = parseLength(current, units === 'metric' ? 'imperial' : 'metric');
      return parsed == null ? current : formatLength(parsed, units);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [units]);

  const value = parseLength(text, units);
  return { text, setText, value, valid: value != null, positive: value != null && value > 0 };
}

/** Styles with a button of their own; the rest are under Custom. */
const STYLE_CHIPS = new Set(['schoolroom', 'theatre', 'banquet', 'hollow-square', 'u-shape', 'conference']);

function LengthField({
  id,
  label,
  hint,
  field,
  units,
  disabled,
  onBlur,
}: {
  id: string;
  label: string;
  /**
   * What this clearance actually is.
   *
   * These are Room Viewer's terms and several are indistinguishable from their
   * label alone — "Front" and "Front wall" are different distances, and so are
   * "Aisle" and "Centre aisle". The model has always documented them; the panel
   * never did, so the first thing an experienced planner asked on opening it
   * was which was which.
   */
  hint?: string;
  field: ReturnType<typeof useLength>;
  units: UnitSystem;
  disabled?: boolean;
  onBlur?: () => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="text"
        value={field.text}
        disabled={disabled}
        placeholder={units === 'metric' ? 'e.g. 120cm' : "e.g. 4' 6\""}
        title={
          units === 'metric'
            ? 'Meters or centimeters (bare number = meters). ft/in suffixes also work.'
            : 'Feet or inches (bare number = feet). cm/m/mm suffixes also work.'
        }
        aria-invalid={field.text.trim() !== '' && !field.valid}
        onChange={(e) => field.setText(e.target.value)}
        onBlur={onBlur}
      />
      {hint ? <small className="field-hint">{hint}</small> : null}
    </div>
  );
}

/** Enter in a box does what the button beside it does. */
function enterApplies(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
  const button = e.currentTarget.querySelector<HTMLButtonElement>('button[data-enter]');
  if (!button || button.disabled) return;
  e.preventDefault();
  button.click();
}

export default function RoomPanel({
  mode = 'room',
  doc,
  onDoc,
  onStatus,
  onError,
  onSelect,
  drawingRoomOutline,
  onDrawRoomOutline,
  onRoomAuthored,
  onSeatingApplied,
  onWallEditChange,
  wallPickIndex = null,
  onPickWall,
  editWallsMode = false,
  workspaceFocus,
  preferredWallAction,
  onPreferredWallActionChange,
  showSightlineMarkers = false,
  gradeSeats,
  onShowSightlineMarkersChange,
  planPath = null,
  inventoryVersion = 0,
  unitSystem,
  onArmSeatingStamp,
  seatingStampArmed = false,
  onDoneSeatingStamp,
  onSoloSeatingBank,
  onSaveSeatingVariant,
  layoutVariants = [],
  layoutVariantsBusy = false,
  onApplyLayoutVariant,
  onPlaceSingleFurniture,
  onInventoryChanged,
}: Props) {
  const [model, setModel] = useState<PlanModelView | null>(null);
  const [busy, setBusy] = useState(false);
  const units: UnitSystem = model?.units ?? 'imperial';

  const refresh = useCallback(async () => {
    setModel(await api.planModel());
  }, []);

  // The model is derived from the document, so it is re-read whenever the
  // document changes rather than kept in step by hand.
  useEffect(() => {
    let cancelled = false;
    void api.planModel().then((next) => {
      if (!cancelled) setModel(next);
    });
    return () => {
      cancelled = true;
    };
  }, [doc.revision, doc.path, unitSystem]);

  /** Runs an edit, folds the new document back in, and reports the outcome. */
  const run = useCallback(
    async (
      what: string,
      call: () => Promise<{ ok: boolean; reason?: string; note?: string; doc?: unknown; created?: number[] }>,
      // Selecting redrawn walls would turn the wall bar into the general one,
      // so an outline edit leaves the selection alone.
      selectCreated = false,
    ) => {
      setBusy(true);
      try {
        const reply = await call();
        if (!reply.ok) {
          onError(reply.reason ?? `${what || 'That'} failed`);
          return false;
        }
        if (reply.doc) onDoc(reply.doc as Doc);
        if (selectCreated && reply.created?.length) onSelect(reply.created);
        onStatus(reply.note ? [what, reply.note].filter(Boolean).join('. ') : what);
        await refresh();
        return true;
      } finally {
        setBusy(false);
      }
    },
    [onDoc, onError, onSelect, onStatus, refresh],
  );

  const room = model?.room ?? null;
  const editable = doc.editable && !busy;

  // ---- Room ---------------------------------------------------------------
  const [roomShape, setRoomShape] = useState<NewRoomShape | 'custom'>('rectangle');
  const width = useLength(40 * 120, units);
  const depth = useLength(30 * 120, units);
  const roomCornerRadius = useLength(4 * 120, units);
  const roomNotchWidth = useLength(20 * 120, units);
  const roomNotchDepth = useLength(15 * 120, units);

  useEffect(() => {
    if (drawingRoomOutline) setRoomShape('custom');
  }, [drawingRoomOutline]);

  const roomSpecReady = (() => {
    if (roomShape === 'custom') return false;
    if (roomShape === 'circle') return width.positive;
    if (roomShape === 'rounded') return width.positive && depth.positive && roomCornerRadius.positive;
    if (roomShape === 'l-shape' || roomShape === 'u-shape') {
      return width.positive && depth.positive && roomNotchWidth.positive && roomNotchDepth.positive;
    }
    return width.positive && depth.positive;
  })();

  const buildRoomSpec = (): NewRoomSpec | null => {
    if (roomShape === 'custom' || !roomSpecReady) return null;
    if (roomShape === 'circle') return { shape: 'circle', diameter: width.value! };
    if (roomShape === 'rounded') {
      return {
        shape: 'rounded',
        width: width.value!,
        depth: depth.value!,
        cornerRadius: roomCornerRadius.value!,
      };
    }
    if (roomShape === 'l-shape' || roomShape === 'u-shape') {
      return {
        shape: roomShape,
        width: width.value!,
        depth: depth.value!,
        notchWidth: roomNotchWidth.value!,
        notchDepth: roomNotchDepth.value!,
      };
    }
    return { shape: roomShape, width: width.value!, depth: depth.value! };
  };

  // ---- Reshape / curve ----------------------------------------------------
  const [outlineMode, setOutlineMode] = useState<'walls' | 'reshape'>('walls');
  const [wallAction, setWallAction] = useState<'move' | 'length' | 'curve' | 'push' | 'round' | 'corners'>('push');
  const wallPush = useLength(2 * 120, units);
  const [reshapeOp, setReshapeOp] = useState<'union' | 'difference'>('union');
  const reshapeX = useLength(0, units);
  const reshapeY = useLength(0, units);
  const reshapeW = useLength(10 * 120, units);
  const reshapeD = useLength(10 * 120, units);
  const [editCorner, setEditCorner] = useState(0);
  const cornerX = useLength(0, units);
  const cornerY = useLength(0, units);
  const cornerRadius = useLength(2 * 120, units);
  const curveRadius = useLength(20 * 120, units);
  const curveSagitta = useLength(5 * 120, units);
  const curveArcLength = useLength(50 * 120, units);
  const [curveAngleText, setCurveAngleText] = useState('90');
  const [curveMethod, setCurveMethod] = useState<'radius' | 'sagitta' | 'angle' | 'arc-length'>('radius');
  const wallLengthField = useLength(40 * 120, units);
  /** False = bow into the room; true = bow outward. */
  const [curveOutward, setCurveOutward] = useState(false);
  const [curveMajor, setCurveMajor] = useState(false);
  const selectedWall = room?.wallDetails?.[editCorner];
  const selectedWallCurved = Boolean(selectedWall?.curved);
  // Corner to corner. `length` runs along the arc, which is longer.
  const selectedWallChord = selectedWall
    ? Math.hypot(selectedWall.endX - selectedWall.startX, selectedWall.endY - selectedWall.startY)
    : 0;
  const curveAngleValue = Number(curveAngleText);
  const curveValueReady =
    curveMethod === 'angle'
      ? Number.isFinite(curveAngleValue) && curveAngleValue > 0 && curveAngleValue < 360
      : curveMethod === 'radius'
        ? curveRadius.positive
        : curveMethod === 'sagitta'
          ? curveSagitta.positive
          : curveArcLength.positive;
  const curveValue =
    curveMethod === 'angle'
      ? curveAngleValue
      : curveMethod === 'radius'
        ? curveRadius.value
        : curveMethod === 'sagitta'
          ? curveSagitta.value
          : curveArcLength.value;
  const selectedCornerCanRound = Boolean(
    room?.wallDetails?.length &&
    !room.wallDetails[editCorner]?.curved &&
    !room.wallDetails[(editCorner - 1 + room.wallDetails.length) % room.wallDetails.length]?.curved
  );
  const canReshapeRect =
    Boolean(room) && room!.axisAligned && room!.curved === 0;

  type RoomPanelTab = 'outline' | 'seating' | 'more';
  const [roomPanelTab, setRoomPanelTab] = useState<RoomPanelTab>(() =>
    mode === 'seating' ? 'seating' : 'outline',
  );

  useEffect(() => {
    setRoomPanelTab(mode === 'seating' ? 'seating' : 'outline');
  }, [mode]);

  // Refine workspace arms wall editing; focus picks walls vs whole-room reshape.
  useEffect(() => {
    if (mode === 'refine') {
      setOutlineMode(workspaceFocus === 'room' ? 'reshape' : 'walls');
      setRoomPanelTab('outline');
    }
  }, [mode, workspaceFocus]);

  // Seed the size fields from the room the plan already has.
  //
  // Without this they sit at the 40 x 30 defaults whatever the plan holds, and
  // the button beside them reads "Redraw room" once a room exists — so on a
  // 245ft hall one click silently resizes it to 40ft. Seeding once per plan
  // makes the control describe the room it will act on, and leaves whatever
  // the user types alone after that.
  //
  // They follow the room: pushing a wall, undoing or redrawing changes it, and
  // a stale size here would put the old room back on the next Redraw. What is
  // typed stays until the room itself changes.
  const roomSizeKey = room && room.width > 0 && room.height > 0 ? `${doc.path}:${room.width}:${room.height}` : '';
  useEffect(() => {
    if (!room || !roomSizeKey) return;
    width.setText(formatLength(room.width, units));
    depth.setText(formatLength(room.height, units));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomSizeKey]);

  const roomShapeKey = room ? `${doc.path}:${room.shape}` : '';
  useEffect(() => {
    if (!room || !roomShapeKey || drawingRoomOutline) return;
    setRoomShape(room.shape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomShapeKey]);

  // "Add area" starts beside the outline rather than at the origin, wherever
  // the outline is now.
  const roomEdgeKey = room ? `${doc.path}:${room.x + room.width}:${room.y}` : '';
  useEffect(() => {
    if (!room || !roomEdgeKey) return;
    reshapeX.setText(formatLength(room.x + room.width, units));
    reshapeY.setText(formatLength(room.y, units));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomEdgeKey]);

  // The wall fields describe the picked wall: they are filled in when another
  // wall is picked and again whenever that wall changes shape, and are left
  // alone otherwise so a number being typed is not wiped.
  const pickedWall = room?.wallDetails?.[editCorner];
  const wallGeometryEpoch = pickedWall
    ? `${editCorner}:${pickedWall.length}:${pickedWall.radius}:${pickedWall.startX}:${pickedWall.startY}`
    : '';
  const seededCorner = useRef(-1);
  useEffect(() => {
    const detail = room?.wallDetails?.[editCorner];
    if (!wallGeometryEpoch || !detail) return;
    const newlyPicked = seededCorner.current !== editCorner;
    seededCorner.current = editCorner;
    cornerX.setText(detail.startXText);
    cornerY.setText(detail.startYText);
    wallLengthField.setText(detail.lengthText);
    if (detail.curved && detail.radius > 0) {
      curveRadius.setText(detail.radiusText);
      if (newlyPicked) setCurveMethod('radius');
    } else if (newlyPicked && detail.length > 0) {
      // Half the wall is a usable starting radius for a gentle bay.
      curveRadius.setText(formatLength(detail.length / 2, units));
      curveSagitta.setText(formatLength(detail.length * 0.12, units));
      curveArcLength.setText(formatLength(detail.length * 1.15, units));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallGeometryEpoch]);

  // The picker here and the bar above the plan speak about the same wall.
  const pickWall = useCallback(
    (index: number) => {
      setEditCorner(index);
      onPickWall?.(index);
    },
    [onPickWall],
  );

  // After reshape, wall count can shrink — keep the picker on a real wall.
  useEffect(() => {
    const count = room?.wallDetails?.length ?? 0;
    if (count === 0) return;
    if (editCorner >= count) pickWall(0);
  }, [room?.wallDetails, editCorner, pickWall]);

  // Canvas picks a wall — sync the inspector picker.
  useEffect(() => {
    if (wallPickIndex == null) return;
    const count = room?.wallDetails?.length ?? 0;
    if (wallPickIndex >= 0 && wallPickIndex < count) setEditCorner(wallPickIndex);
  }, [wallPickIndex, room?.wallDetails?.length]);

  // Ribbon Edit walls (inspector) keeps One wall armed — not the refine dock.
  useEffect(() => {
    if (editWallsMode && mode !== 'refine') setOutlineMode('walls');
  }, [editWallsMode, mode]);

  useEffect(() => {
    if (preferredWallAction) setWallAction(preferredWallAction);
  }, [preferredWallAction]);

  // Publish wall-edit overlay while One wall mode is active (or Edit walls is on).
  useEffect(() => {
    if (!onWallEditChange) return;
    const armed =
      (mode === 'room' && outlineMode === 'walls') ||
      editWallsMode ||
      mode === 'refine';
    if (!armed || !room?.wallDetails?.length) {
      onWallEditChange(null);
      return;
    }
    const gesture =
      wallAction === 'curve' ? 'curve' : wallAction === 'length' ? 'length' : 'push';
    onWallEditChange({
      walls: room.wallDetails.map((wall) => ({
        index: wall.index,
        startX: wall.startX,
        startY: wall.startY,
        endX: wall.endX,
        endY: wall.endY,
        curved: wall.curved,
        bulge: wall.bulge ?? 0,
        length: wall.length,
      })),
      selected: editCorner,
      gesture,
      cornerMarked: wallAction === 'move' || wallAction === 'round' || wallAction === 'corners',
      editable,
    });
    return () => onWallEditChange(null);
  }, [
    onWallEditChange,
    mode,
    outlineMode,
    editWallsMode,
    room?.wallDetails,
    editCorner,
    wallAction,
    editable,
  ]);

  // ---- Event Room Data / seating ------------------------------------------
  type ErdTab = 'seating' | 'spacing' | 'av' | 'design';
  const [erdTab, setErdTab] = useState<ErdTab>('seating');
  const [selectedLayoutVariant, setSelectedLayoutVariant] = useState('');
  const [roomName, setRoomName] = useState('');
  const ceiling = useLength(10 * 120, units);
  const [rvStyle, setRvStyle] = useState<
    'schoolroom' | 'theatre' | 'banquet' | 'hollow-square' | 'u-shape' | 'conference' | 'custom'
  >('theatre');
  const [style, setStyle] = useState('theatre');
  const [chair, setChair] = useState('');
  const [table, setTable] = useState('');
  const [seatsPerTableDraft, setSeatsPerTableDraft] = useState('8');
  const seatsPerTable = (() => {
    const n = Number(seatsPerTableDraft);
    return Number.isFinite(n) ? Math.max(0, Math.min(24, n)) : 0;
  })();
  const [rowsPerBlockDraft, setRowsPerBlockDraft] = useState('');
  const rowsPerBlock = (() => {
    const n = Number(rowsPerBlockDraft);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  })();
  const [optimum, setOptimum] = useState(false);
  const [crescent, setCrescent] = useState(false);
  const [stagger, setStagger] = useState(true);
  /** The style, table or a spacing was changed by hand, so nothing refills it. */
  const [spacingEdited, setSpacingEdited] = useState(false);
  const [splay, setSplay] = useState(0);
  const [sectionCentre, setSectionCentre] = useState(0);
  const [sectionWing, setSectionWing] = useState(0);
  const [seatingPlacementMode, setSeatingPlacementMode] = useState<'replace' | 'add'>('replace');
  const [seatingWorkMode, setSeatingWorkMode] = useState<'fill' | 'stamp' | 'piece'>('fill');
  const [stampKind, setStampKind] = useState<'round' | 'theatre' | 'schoolroom'>('round');
  const [stampRows, setStampRows] = useState(8);
  const [stampPerRow, setStampPerRow] = useState(12);
  const [stampAngle, setStampAngle] = useState(0);
  const [stampCount, setStampCount] = useState(10);
  const [stampGridColumns, setStampGridColumns] = useState(1);
  const [stampGridRows, setStampGridRows] = useState(1);
  const stampTableSpacing = useLength(10 * 120, units);
  const [mergingStarter, setMergingStarter] = useState(false);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [banquetEndChairs, setBanquetEndChairs] = useState(false);
  const [banquetRotate90, setBanquetRotate90] = useState(false);
  const [chairsBothSides, setChairsBothSides] = useState(false);
  const [tablesAcross, setTablesAcross] = useState(0);
  const seatSpacing = useLength(20 * 10, units);
  const rowSpacing = useLength(36 * 10, units);
  const frontClearance = useLength(8 * 120, units);
  const sideClearance = useLength(4 * 120, units);
  const wingClearance = useLength(4 * 120, units);
  const rearClearance = useLength(4 * 120, units);
  const frontWallClearance = useLength(0, units);
  const aisleClearance = useLength(4 * 120, units);
  const centreAisle = useLength(5 * 120, units);
  /** Most seats to place; empty fills the room. */
  const [howMany, setHowMany] = useState('');
  const [preview, setPreview] = useState<SeatingPreview | null>(null);
  /** Seats with a good, fair and poor view. */
  const [seatGrades, setSeatGrades] = useState<number[] | null>(null);
  const [av, setAv] = useState<Awaited<ReturnType<typeof api.avSummary>>>(null);

  const styleInfo = model?.seatingStyles.find((s) => s.id === style);
  const needsTable = styleInfo?.needsTable ?? false;
  const activeNeedsTable =
    seatingWorkMode === 'fill'
      ? needsTable
      : seatingWorkMode === 'stamp'
        ? stampKind !== 'theatre'
        : false;

  const uses = useMemo(
    () => seatingControls(style, { longTable: !!table && tableShapeOf(table) === 'long', wingAngle: splay, crescent, sections: sectionCentre + sectionWing > 0 }),
    [style, table, splay, crescent, sectionCentre, sectionWing],
  );

  // Where the audience looks: a point beyond the front wall, so every seat is
  // turned towards the front of the room rather than towards a spot inside the
  // seating itself.
  const houseX = model?.houseFocus?.x;
  const houseY = model?.houseFocus?.y;
  const focus = useMemo(() => {
    if (houseX != null && houseY != null) return { x: houseX, y: houseY };
    const extent = doc.scene.roomExtent;
    if (!extent) return { x: 0, y: 0 };
    return { x: (extent.minX + extent.maxX) / 2, y: extent.minY - 6 * 120 };
  }, [doc.scene.roomExtent, houseX, houseY]);

  // Where the stage is built: against the inside of the front wall.
  //
  // This used to reuse the seating focus, which sits six feet beyond that wall
  // — so an 8ft stage was drawn with six of its feet outside the room, and its
  // floor came off the seating count in floor the room never had.
  const stageOrigin = useMemo(() => {
    const extent = doc.scene.roomExtent;
    if (!extent) return { x: 0, y: 0 };
    return { x: (extent.minX + extent.maxX) / 2, y: extent.minY };
  }, [doc.scene.roomExtent]);

  // Seed room name / ceiling once per plan open.
  const [metaSeeded, setMetaSeeded] = useState(false);
  useEffect(() => {
    setMetaSeeded(false);
    setSessionHydrated(false);
  }, [doc.path]);
  useEffect(() => {
    if (!room || metaSeeded) return;
    setRoomName(room.name || '');
    if (room.ceilingHeight > 0) ceiling.setText(formatLength(room.ceilingHeight, units));
    setMetaSeeded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, units, metaSeeded]);

  // Prefer companion seating spine (survives reopen); fall back to local session.
  useEffect(() => {
    if (sessionHydrated || mode !== 'seating' || !model) return;

    const spine = model.seatingSpine;
    const snap = spine
      ? null
      : loadSeatingSession(planPath ?? doc.path);

    const applyLength = (
      field: { setText: (v: string) => void },
      value: number | undefined,
    ) => {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        field.setText(formatLength(value, units));
      }
    };

    if (spine) {
      setStyle(spine.style);
      if (
        spine.style === 'schoolroom' ||
        spine.style === 'theatre' ||
        spine.style === 'banquet' ||
        spine.style === 'hollow-square' ||
        spine.style === 'u-shape' ||
        spine.style === 'conference'
      ) {
        setRvStyle(spine.style);
      } else {
        setRvStyle('custom');
      }
      setChair(spine.chairName);
      if (spine.tableName) setTable(spine.tableName);
      if (typeof spine.seatsPerTable === 'number') setSeatsPerTableDraft(String(spine.seatsPerTable));
      setSpacingEdited(true);
      setHowMany(spine.maxSeats ? String(spine.maxSeats) : '');
      if (typeof spine.optimum === 'boolean') setOptimum(spine.optimum);
      if (typeof spine.crescent === 'boolean') setCrescent(spine.crescent);
      if (typeof spine.stagger === 'boolean') setStagger(spine.stagger);
      if (typeof spine.splay === 'number') setSplay(spine.splay);
      if (typeof spine.tablesAcross === 'number') setTablesAcross(spine.tablesAcross);
      if (typeof spine.sectionCentre === 'number') setSectionCentre(spine.sectionCentre);
      if (typeof spine.sectionWing === 'number') setSectionWing(spine.sectionWing);
      if (typeof spine.banquetEndChairs === 'boolean') setBanquetEndChairs(spine.banquetEndChairs);
      if (typeof spine.banquetRotate90 === 'boolean') setBanquetRotate90(spine.banquetRotate90);
      if (typeof spine.chairsBothSides === 'boolean') setChairsBothSides(spine.chairsBothSides);
      if (typeof spine.rowsPerBlock === 'number') {
        setRowsPerBlockDraft(spine.rowsPerBlock > 0 ? String(spine.rowsPerBlock) : '');
      }
      applyLength(seatSpacing, spine.seatSpacing);
      applyLength(rowSpacing, spine.rowSpacing);
      applyLength(frontClearance, spine.front);
      applyLength(sideClearance, spine.side);
      applyLength(wingClearance, spine.wing);
      applyLength(rearClearance, spine.rear);
      applyLength(frontWallClearance, spine.frontWall);
      applyLength(aisleClearance, spine.aisle);
      applyLength(centreAisle, spine.centreAisle);
      setSeatingPlacementMode('replace');
      setSeatingWorkMode('fill');
    } else if (snap) {
      if (snap.howMany) setHowMany(snap.howMany);
      if (snap.style) {
        setStyle(snap.style);
        setRvStyle(STYLE_CHIPS.has(snap.style) ? (snap.style as typeof rvStyle) : 'custom');
      }
      if (snap.chair) setChair(snap.chair);
      if (snap.table) setTable(snap.table);
      if (typeof snap.seatsPerTable === 'number') setSeatsPerTableDraft(String(snap.seatsPerTable));
      if (typeof snap.optimum === 'boolean') setOptimum(snap.optimum);
      if (typeof snap.crescent === 'boolean') setCrescent(snap.crescent);
      if (snap.placementMode) setSeatingPlacementMode(snap.placementMode);
      if (typeof snap.splay === 'number') setSplay(snap.splay);
      if (typeof snap.tablesAcross === 'number') setTablesAcross(snap.tablesAcross);
      if (typeof snap.sectionCentre === 'number') setSectionCentre(snap.sectionCentre);
      if (typeof snap.sectionWing === 'number') setSectionWing(snap.sectionWing);
      if (typeof snap.stagger === 'boolean') setStagger(snap.stagger);
      if (snap.stampMode === 'fill' || snap.stampMode === 'stamp' || snap.stampMode === 'piece') {
        setSeatingWorkMode(snap.stampMode);
      }
      if (snap.stampKind) setStampKind(snap.stampKind);
      if (typeof snap.stampRows === 'number') setStampRows(snap.stampRows);
      if (typeof snap.stampPerRow === 'number') setStampPerRow(snap.stampPerRow);
      if (typeof snap.stampAngle === 'number') setStampAngle(snap.stampAngle);
      if (typeof snap.stampCount === 'number') setStampCount(snap.stampCount);
      if (typeof snap.stampGridColumns === 'number') setStampGridColumns(snap.stampGridColumns);
      if (typeof snap.stampGridRows === 'number') setStampGridRows(snap.stampGridRows);
      if (typeof snap.stampTableSpacing === 'number' && snap.stampTableSpacing > 0) {
        stampTableSpacing.setText(formatLength(snap.stampTableSpacing, units));
      }
    } else {
      // Nothing seated yet: start from the layout the brief asks for. The
      // planner always opened on Theatre, so a banquet brief for 108 guests
      // was offered 482 theatre seats.
      void api
        .showBrief()
        .then((brief) => {
          const wanted =
            brief?.layoutType === 'banquet'
              ? 'banquet'
              : brief?.layoutType === 'classroom'
                ? 'schoolroom'
                : brief?.layoutType === 'theatre'
                  ? 'theatre'
                  : null;
          if (wanted) chooseStyle(wanted);
          // The headcount the plan was made for is the number to seat.
          if (brief?.targetAttendance) setHowMany(String(brief.targetAttendance));
        })
        .catch(() => {});
    }
    setSessionHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once per plan open after model loads
  }, [sessionHydrated, mode, planPath, doc.path, model]);

  // "Seating for 200 guests in rounds", asked in the Guide: start from that.
  useEffect(() => {
    if (!sessionHydrated || mode !== 'seating') return;
    const take = () => {
      const ask = takeSeatingAsk();
      if (!ask) return;
      setSeatingWorkMode('fill');
      if (ask.style) chooseStyle(ask.style);
      if (ask.guests) setHowMany(String(ask.guests));
    };
    take();
    return onSeatingAsk(take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionHydrated, mode]);

  // Persist seating controls while the planner is open.
  useEffect(() => {
    if (!sessionHydrated || mode !== 'seating') return;
    saveSeatingSession(planPath ?? doc.path, {
      howMany,
      style,
      chair,
      table,
      seatsPerTable,
      optimum,
      crescent,
      placementMode: seatingPlacementMode,
      splay,
      tablesAcross,
      sectionCentre,
      sectionWing,
      stagger,
      stampMode: seatingWorkMode,
      stampKind,
      stampRows,
      stampPerRow,
      stampAngle,
      stampCount,
      stampGridColumns,
      stampGridRows,
      stampTableSpacing: stampTableSpacing.value ?? undefined,
    });
  }, [
    sessionHydrated,
    mode,
    planPath,
    doc.path,
    howMany,
    style,
    chair,
    table,
    seatsPerTable,
    optimum,
    crescent,
    seatingPlacementMode,
    splay,
    tablesAcross,
    sectionCentre,
    sectionWing,
    stagger,
    seatingWorkMode,
    stampKind,
    stampRows,
    stampPerRow,
    stampAngle,
    stampCount,
    stampGridColumns,
    stampGridRows,
    stampTableSpacing.value,
  ]);

  const seatingRequest = useMemo(
    () => ({
      style: (crescent && style === 'banquet' ? 'crescent' : style) as never,
      focusX: focus.x,
      focusY: focus.y,
      chairName: chair || undefined,
      tableName: table || undefined,
      seatSpacing: seatSpacing.value ?? undefined,
      rowSpacing: rowSpacing.value ?? undefined,
      front: frontClearance.value ?? undefined,
      side: sideClearance.value ?? undefined,
      wing: wingClearance.value ?? undefined,
      rear: rearClearance.value ?? undefined,
      frontWall: frontWallClearance.value ?? undefined,
      aisle: aisleClearance.value ?? undefined,
      centreAisle: centreAisle.value ?? 0,
      rowsPerBlock,
      stagger: uses.has('stagger') && stagger,
      splay: uses.has('wingAngle') ? splay : 0,
      seatsPerTable: seatsPerTable > 0 ? seatsPerTable : undefined,
      maxSeats: Number(howMany) > 0 ? Math.round(Number(howMany)) : undefined,
      optimum,
      // A setting this style has no use for is not sent, so what is hidden
      // cannot change what is drawn.
      crescent: uses.has('crescent') && crescent,
      banquetEndChairs: uses.has('endChairs') && banquetEndChairs,
      banquetRotate90: uses.has('rotate90') && banquetRotate90,
      chairsBothSides: uses.has('chairsBothSides') && chairsBothSides,
      tablesAcross: uses.has('tablesAcross') && tablesAcross > 0 ? tablesAcross : undefined,
      sectionCentre: uses.has('sections') && sectionCentre > 0 ? sectionCentre : undefined,
      sectionWing: uses.has('sections') && sectionWing > 0 ? sectionWing : undefined,
      append: seatingPlacementMode === 'add',
    }),
    [
      howMany,
      style,
      crescent,
      uses,
      focus.x,
      focus.y,
      chair,
      table,
      seatSpacing.value,
      rowSpacing.value,
      frontClearance.value,
      sideClearance.value,
      wingClearance.value,
      rearClearance.value,
      frontWallClearance.value,
      aisleClearance.value,
      centreAisle.value,
      rowsPerBlock,
      stagger,
      splay,
      seatsPerTable,
      optimum,
      banquetEndChairs,
      banquetRotate90,
      chairsBothSides,
      tablesAcross,
      sectionCentre,
      sectionWing,
      seatingPlacementMode,
    ],
  );

  const badLength = (
    [
      ['Chair center-to-center', seatSpacing],
      ['Row center-to-center', rowSpacing],
      ['Stage to first row', frontClearance],
      ['Rear clearance', rearClearance],
      ['Side aisle width', sideClearance],
      ['Gap between banks', wingClearance],
      ['Wall to stage', frontWallClearance],
      ['Cross-aisle width', aisleClearance],
      ['Center aisle width', centreAisle],
    ] as const
  ).find(([, field]) => !field.valid)?.[0];

  // Live count, settled just after the operator pauses. Keep the previous preview
  // visible while a new solve is in flight so the panel does not flash empty.
  useEffect(() => {
    let cancelled = false;
    if (!room) {
      setPreview(null);
      return;
    }
    // A box that is not a length says so; the count waits for it.
    if (badLength) return;
    const timer = window.setTimeout(() => {
      void api.seatingPreview(seatingRequest).then((result) => {
        if (cancelled) return;
        setPreview(result);
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [room, seatingRequest, badLength]);

  useEffect(() => {
    if (!layoutVariants.length) {
      setSelectedLayoutVariant('');
      return;
    }
    setSelectedLayoutVariant((current) =>
      current && layoutVariants.some((kit) => kit.id === current) ? current : layoutVariants[0]!.id,
    );
  }, [layoutVariants]);

  useEffect(() => {
    if (erdTab !== 'av') return;
    let cancelled = false;
    void api.avSummary().then((result) => {
      if (!cancelled) setAv(result);
    });
    void gradeSeats?.().then((seats) => {
      if (!cancelled) setSeatGrades(GRADE_NAMES.map((_, grade) => seats.filter((seat) => seat.grade === grade).length));
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [erdTab, doc.revision, gradeSeats]);

  const saveRoomMeta = useCallback(async () => {
    const patch: { name?: string; ceilingHeight?: number } = {};
    if (roomName.trim()) patch.name = roomName.trim();
    if (ceiling.value != null && ceiling.value > 0) patch.ceilingHeight = ceiling.value;
    const reply = await api.roomMeta(patch);
    if (!reply.ok) onError(reply.reason ?? 'could not update the room');
    else {
      if (reply.doc) onDoc(reply.doc as Doc);
      onStatus(reply.note ?? 'Room details saved');
      await refresh();
    }
  }, [roomName, ceiling.value, onDoc, onError, onStatus, refresh]);

  // ---- Stage --------------------------------------------------------------
  const stageWidth = useLength(24 * 120, units);
  const stageDepth = useLength(16 * 120, units);
  const stageHeight = useLength(24 * 10, units);

  // Shapes already on the plan are the best chairs and tables to seat with,
  // because they place as the real drawn symbol rather than a box. But a plan
  // that has just been created has none — so on a brand-new room the only
  // thing the chair picker could offer was the stage, and seating could not be
  // placed at all until something had been put on the drawing by hand.
  //
  // The equipment library is the other honest source, so offer it too, keeping
  // the plan's own shapes first and dropping anything already listed there.
  type SeatingShape = { name: string; category?: string | null; view?: string | null; source: 'plan' | 'library'; size?: { width: number; height: number } };
  const planShapes: SeatingShape[] = doc.scene.inventory.map((item) => {
    const inferred = classify(item.name);
    return {
      name: item.name,
      category: item.category ?? inferred.category,
      view: inferred.view,
      source: 'plan',
    };
  });

  const [libraryShapes, setLibraryShapes] = useState<SeatingShape[]>([]);
  useEffect(() => {
    let cancelled = false;
    void api
      .inventoryList('', null, null)
      .then((state) => {
        if (cancelled) return;
        setLibraryShapes(
          state.items.map((item) => ({
            name: item.name,
            category: item.category,
            view: item.view,
            source: 'library' as const,
            size: item.width && item.height ? { width: item.width, height: item.height } : undefined,
          })),
        );
      })
      .catch(() => {
        /* the picker still works from the plan's own shapes */
      });
    return () => {
      cancelled = true;
    };
  }, [inventoryVersion]);
  const onPlan = new Set(planShapes.map((item) => item.name));
  const availableShapes = [
    ...planShapes,
    ...libraryShapes.filter((item) => !onPlan.has(item.name)),
  ].filter((item) => (item.view ?? classify(item.name).view) === 'plan');

  const chairShapes = filterSeatingAssets(availableShapes, 'chair');
  const tableShapes = filterSeatingAssets(availableShapes, 'table');
  const preferredChairName = pickPreferredSeatingName(
    chairShapes.map((c) => c.name),
    PREFERRED_SEATING_CHAIRS,
  );
  const preferredTableName = pickPreferredSeatingName(
    tableShapes.map((t) => t.name),
    PREFERRED_SEATING_TABLES,
  );

  /** Spacing and chairs per table a style starts with, for the table it is set with. */
  const applyDefaults = (nextStyle: string, tableName: string) => {
    const size = tableName ? libraryShapes.find((item) => item.name === tableName)?.size : undefined;
    const start = seatingDefaults(nextStyle, size ?? tableSizeFromName(tableName));
    setSeatsPerTableDraft(String(start.seatsPerTable));
    seatSpacing.setText(formatLength(start.seatSpacing, units));
    rowSpacing.setText(formatLength(start.rowSpacing, units));
    setSpacingEdited(false);
  };
  /** Each style is drawn with its own kind of table and its own spacing. */
  const chooseStyle = (next: string) => {
    const nextTable = tableForStyle(next, table, tableShapes.map((item) => item.name));
    setRvStyle(STYLE_CHIPS.has(next) ? (next as typeof rvStyle) : 'custom');
    setStyle(next);
    if (nextTable !== table) setTable(nextTable);
    setStagger(staggersByDefault(next));
    setSplay(next === 'chevron' ? 30 : 0);
    applyDefaults(next, nextTable);
  };
  const chooseTable = (next: string) => {
    setTable(next);
    if (next && !spacingEdited) applyDefaults(style, next);
  };

  // Prefer hospitality defaults so Place seating is not stuck empty on Windows
  // installs that just received a top-up, and new plans start on banquet stock.
  useEffect(() => {
    if (!chair && preferredChairName) setChair(preferredChairName);
  }, [chair, preferredChairName]);
  useEffect(() => {
    if (!activeNeedsTable) return;
    // A bank of classroom rows needs a long table as much as a classroom does.
    const wanted = seatingWorkMode === 'stamp' ? (stampKind === 'schoolroom' ? 'schoolroom' : 'banquet') : style;
    if (seatingWorkMode === 'stamp' && stampKind === 'round') {
      if (!table && preferredTableName) setTable(preferredTableName);
      return;
    }
    if (!table) setTable(tableForStyle(wanted, '', tableShapes.map((item) => item.name)) || preferredTableName);
    else if (seatingWorkMode === 'stamp' && tableShapeOf(table) !== 'long') {
      setTable(tableForStyle(wanted, table, tableShapes.map((item) => item.name)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names are derived afresh on every render
  }, [activeNeedsTable, table, preferredTableName, seatingWorkMode, stampKind, style, tableShapes.length]);

  const mergeStarterFurniture = async () => {
    setMergingStarter(true);
    try {
      const reply = await api.inventoryMergeStarter();
      if (!reply.ok) {
        onError(reply.reason ?? 'Could not merge starter furniture');
        return;
      }
      onInventoryChanged?.();
      onStatus(
        reply.seeded
          ? `Loaded ${reply.items ?? 0} starter gear items`
          : `Merged ${reply.toppedUp ?? 0} starter shapes into the library`,
      );
    } finally {
      setMergingStarter(false);
    }
  };

  const shapeOptions = (items: SeatingShape[]) => {
    const plan = items.filter((item) => item.source === 'plan');
    const library = items.filter((item) => item.source === 'library');
    return (
      <>
        {plan.length > 0 && (
          <optgroup label="On this plan">
            {plan.map((item) => (
              <option key={`plan:${item.name}`} value={item.name}>{item.name}</option>
            ))}
          </optgroup>
        )}
        {library.length > 0 && (
          <optgroup label="From the gear library">
            {library.map((item) => (
              <option key={`lib:${item.name}`} value={item.name}>{item.name}</option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  const taking = model?.seatingToReplace;
  const replaces = [
    taking?.chairs && `${taking.chairs.toLocaleString()} chair${taking.chairs === 1 ? '' : 's'}`,
    taking?.tables && `${taking.tables.toLocaleString()} table${taking.tables === 1 ? '' : 's'}`,
  ]
    .filter(Boolean)
    .join(' and ');
  /** A length box that marks the spacing as chosen by hand. */
  const edited = (field: ReturnType<typeof useLength>) => ({
    ...field,
    setText: (value: string) => {
      field.setText(value);
      setSpacingEdited(true);
    },
  });

  if (!model) {
    return (
      <div className="section">
        <p className="hint">Open a plan to see its room.</p>
      </div>
    );
  }

  return (
    <>
      {mode === 'room' && (
      <div className="seg tabs room-panel-tabs" role="tablist" aria-label="Room panel">
        {(
          [
            ['outline', 'Outline'],
            ['more', 'More'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={roomPanelTab === id}
            className={roomPanelTab === id ? 'active' : ''}
            onClick={() => setRoomPanelTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {roomPanelTab === 'outline' && (
        <>
      {/* ---------------------------------------------------------------- */}
      <div className="section">
        <div className="section-title">
          <span>Room</span>
          {room && (
            <span className="section-count">
              {room.sizeText}
              {room.curved > 0 ? ` · ${room.curved} curved` : ''}
            </span>
          )}
        </div>

        {room ? (
          <p className="room-summary-line">
            {room.areaText} floor · {room.walls} wall{room.walls === 1 ? '' : 's'}
            {room.ceilingText ? ` · ${room.ceilingText} ceiling` : ''}
            {room.holes > 0 ? ` · ${room.holes} cut-out${room.holes === 1 ? '' : 's'}` : ''}
          </p>
        ) : (
          <p className="hint">No outline yet. Draw one below.</p>
        )}

        <div className="field-row">
          <div className="field">
            <label htmlFor="room-outline-name">Room name</label>
            <input
              id="room-outline-name"
              type="text"
              value={roomName}
              disabled={!editable}
              onChange={(e) => setRoomName(e.target.value)}
              onBlur={() => void saveRoomMeta()}
            />
          </div>
          <LengthField
            id="room-outline-ceiling"
            label="Ceiling height"
            field={ceiling}
            units={units}
            disabled={!editable}
            onBlur={() => void saveRoomMeta()}
          />
        </div>
        <div className="actions-row" style={{ marginBottom: 10 }}>
          <button type="button" className="btn-outline" disabled={!editable} onClick={() => void saveRoomMeta()}>
            Save room
          </button>
        </div>

        {room?.source === 'extent' && (
          <div className="notice" role="status">
            <IconWarning size={14} />
            <span>
              No wall outline could be traced, so this is the extent of the drawing. Treat the area as an
              over-estimate.
            </span>
          </div>
        )}
        {room?.problems.map((problem) => (
          <div className="notice" role="status" key={problem}>
            <IconWarning size={14} />
            <span>{problem}</span>
          </div>
        ))}

        {model.companion.freshness === 'stale' && model.companion.reason && (
          <div className="notice" role="status">
            <IconWarning size={14} />
            <span>{model.companion.reason}</span>
          </div>
        )}

        <div onKeyDown={enterApplies}>
        <div className="field room-shape-select">
          <label htmlFor="room-shape">Shape</label>
          <Select
            id="room-shape"
            value={roomShape}
            disabled={!editable}
            onChange={(e) => {
              const shape = e.target.value as typeof roomShape;
              if (drawingRoomOutline && shape !== 'custom') onDrawRoomOutline();
              setRoomShape(shape);
            }}
          >
            <option value="rectangle">Rectangle</option>
            <option value="rounded">Rounded corners</option>
            <option value="circle">Circle</option>
            <option value="stadium">Stadium</option>
            <option value="l-shape">L-shaped</option>
            <option value="u-shape">U-shaped</option>
            <option value="custom">Draw custom</option>
          </Select>
        </div>

        {roomShape === 'circle' ? (
          <div className="field-row room-shape-fields is-single">
            <LengthField id="room-diameter" label="Diameter" field={width} units={units} disabled={!editable} />
          </div>
        ) : roomShape !== 'custom' ? (
          <div className="field-row room-shape-fields">
            <LengthField id="room-width" label="Width" field={width} units={units} disabled={!editable} />
            <LengthField id="room-depth" label="Depth" field={depth} units={units} disabled={!editable} />
          </div>
        ) : null}
        {roomShape === 'rounded' && (
          <div className="field-row room-shape-fields is-single">
            <LengthField id="room-corner-radius" label="Corner radius" field={roomCornerRadius} units={units} disabled={!editable} />
          </div>
        )}
        {(roomShape === 'l-shape' || roomShape === 'u-shape') && (
          <div className="field-row room-shape-fields">
            <LengthField id="room-notch-width" label="Recess width" field={roomNotchWidth} units={units} disabled={!editable} />
            <LengthField id="room-notch-depth" label="Recess depth" field={roomNotchDepth} units={units} disabled={!editable} />
          </div>
        )}
        {roomShape === 'custom' && (
          <div className={`room-outline-guide${drawingRoomOutline ? ' is-active' : ''}`} role="status">
            <IconDrawPolygon size={18} />
            <span>
              <strong>{drawingRoomOutline ? 'Drawing on the plan' : 'Trace the room on the plan'}</strong>
              <small>
                {drawingRoomOutline
                  ? 'Click corners in order. Click near the start or press Enter to finish.'
                  : 'Three or more corners, then click near the first corner or press Enter.'}
              </small>
            </span>
          </div>
        )}
        <div className="actions-row">
          {roomShape === 'custom' ? (
            <button
              type="button"
              className={drawingRoomOutline ? 'is-on' : ''}
              onClick={onDrawRoomOutline}
              disabled={!editable}
              title={drawingRoomOutline ? 'Cancel the custom room outline' : 'Click each corner on the plan'}
            >
              <IconDrawPolygon size={14} />
              {drawingRoomOutline ? 'Cancel outline' : room ? 'Redraw custom' : 'Draw custom'}
            </button>
          ) : (
            <button
              data-enter
              onClick={() =>
                void (async () => {
                  const spec = buildRoomSpec();
                  if (!spec) return;
                  const ok = await run(
                    room && room.source === 'companion' ? `Redraw ${roomShape}` : `Drew ${roomShape} room`,
                    () => api.roomCreateFromSpec(spec),
                  );
                  if (ok) {
                    await saveRoomMeta();
                    await onRoomAuthored?.();
                  }
                })()
              }
              disabled={!editable || !roomSpecReady}
              title={
                doc.editable
                  ? room
                    ? `Redraw as ${roomShape}`
                    : `Draw a ${roomShape} room`
                  : 'This plan is open read-only'
              }
            >
              {roomShape === 'circle' ? <IconDrawEllipse size={14} /> : <IconPlus size={14} />}
              {room && room.source === 'companion'
                ? `Redraw ${roomShape}`
                : `Draw ${roomShape}`}
            </button>
          )}
          <button
            onClick={() => void run('Room dimensioned', () => api.roomDimension())}
            disabled={!editable || !room}
            title="Add a dimension to every wall"
          >
            <IconRuler size={14} />
            Dimension
          </button>
        </div>
        </div>
      </div>

      {room && (
        <div className="section">
          <div className="section-title">
            <span>Edit walls</span>
            <span className="section-count">{room.walls}</span>
          </div>

          <div className="seg tabs room-outline-modes" role="tablist" aria-label="Wall editing mode">
            <button
              type="button"
              role="tab"
              aria-selected={outlineMode === 'walls'}
              className={outlineMode === 'walls' ? 'active' : ''}
              onClick={() => setOutlineMode('walls')}
              disabled={!editable}
            >
              One wall
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={outlineMode === 'reshape'}
              className={outlineMode === 'reshape' ? 'active' : ''}
              onClick={() => setOutlineMode('reshape')}
              disabled={!editable}
            >
              Add or cut area
            </button>
          </div>

          {outlineMode === 'reshape' ? (
            <div className="room-outline-pane" role="tabpanel" onKeyDown={enterApplies}>
              <p className="hint">
                {canReshapeRect
                  ? 'Add a rectangular bay or cut a rectangular opening from the room.'
                  : room.curved > 0
                    ? 'Straighten curved walls first, then add or cut.'
                    : 'Needs a room whose walls all run straight across or straight up. Use Draw custom above for angled shapes.'}
              </p>
              <div className="seg tabs seat-kinds" role="tablist" aria-label="Reshape operation">
                <button
                  type="button"
                  className={reshapeOp === 'union' ? 'active' : ''}
                  onClick={() => setReshapeOp('union')}
                  disabled={!editable || !canReshapeRect}
                >
                  Open airwall
                </button>
                <button
                  type="button"
                  className={reshapeOp === 'difference' ? 'active' : ''}
                  onClick={() => setReshapeOp('difference')}
                  disabled={!editable || !canReshapeRect}
                >
                  Cut out
                </button>
              </div>
              <p className="hint">
                {reshapeOp === 'union'
                  ? 'Union a rectangle onto the room — opens an airwall between adjoining volumes.'
                  : 'Subtract a rectangle (alcove / opening).'}
              </p>
              <div className="field-row">
                <LengthField id="reshape-x" label="X" field={reshapeX} units={units} disabled={!editable || !canReshapeRect} />
                <LengthField id="reshape-y" label="Y" field={reshapeY} units={units} disabled={!editable || !canReshapeRect} />
              </div>
              <div className="field-row">
                <LengthField id="reshape-w" label="Width" field={reshapeW} units={units} disabled={!editable || !canReshapeRect} />
                <LengthField id="reshape-d" label="Depth" field={reshapeD} units={units} disabled={!editable || !canReshapeRect} />
              </div>
              <div className="actions-row">
                <button
                  type="button"
                  data-enter
                  onClick={() =>
                    void run(reshapeOp === 'union' ? 'Area added' : 'Cut-out applied', () =>
                      api.roomReshape(
                        reshapeOp,
                        reshapeX.value!,
                        reshapeY.value!,
                        reshapeW.value!,
                        reshapeD.value!,
                      ),
                    )
                  }
                  disabled={
                    !editable ||
                    !canReshapeRect ||
                    !reshapeX.valid ||
                    !reshapeY.valid ||
                    !reshapeW.positive ||
                    !reshapeD.positive
                  }
                >
                  <IconPlus size={14} />
                  {reshapeOp === 'union' ? 'Open airwall' : 'Cut from room'}
                </button>
              </div>
            </div>
          ) : (
            <div className="room-outline-pane" role="tabpanel">
              <div className="room-wall-picker">
                <button
                  type="button"
                  className="room-wall-step"
                  aria-label="Previous wall"
                  disabled={!editable || !(room.wallDetails?.length)}
                  onClick={() => {
                    const n = room.wallDetails?.length ?? 0;
                    if (n) pickWall((editCorner - 1 + n) % n);
                  }}
                >
                  ‹
                </button>
                <Select
                  id="outline-line"
                  aria-label="Wall"
                  value={editCorner}
                  onChange={(e) => pickWall(Number(e.target.value))}
                  disabled={!editable || !(room.wallDetails?.length)}
                >
                  {(room.wallDetails ?? []).map((wall) => (
                    <option key={wall.index} value={wall.index}>
                      Wall {wall.index + 1} · {wall.curved && wall.radiusText ? `radius ${wall.radiusText}` : wall.lengthText}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  className="room-wall-step"
                  aria-label="Next wall"
                  disabled={!editable || !(room.wallDetails?.length)}
                  onClick={() => {
                    const n = room.wallDetails?.length ?? 0;
                    if (n) pickWall((editCorner + 1) % n);
                  }}
                >
                  ›
                </button>
              </div>
              <p className="hint room-wall-hint">Click a wall on the plan to pick it, or step through them here.</p>

              <div className="seg tabs wall-action-tabs" role="tablist" aria-label="What to change">
                {(
                  [
                    ['push', 'Push'],
                    ['curve', 'Curve'],
                    ['length', 'Length'],
                    ['move', 'Corner'],
                    ['round', 'Round'],
                    ['corners', 'Split'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={wallAction === id}
                    className={wallAction === id ? 'active' : ''}
                    onClick={() => {
                      setWallAction(id);
                      if (id === 'push' || id === 'curve' || id === 'length') {
                        onPreferredWallActionChange?.(id);
                      }
                    }}
                    disabled={!editable}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {wallAction === 'push' && (
                <div className="room-edit-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Push or pull wall {editCorner + 1}</strong>
                    <small>Positive moves it out and grows the room. Negative moves it in. You can also drag its handle on the plan.</small>
                  </div>
                  <div className="room-edit-inline">
                    <LengthField
                      id="wall-push"
                      label="Distance"
                      field={wallPush}
                      units={units}
                      disabled={!editable || selectedWallCurved}
                    />
                    <button
                      type="button"
                      className="primary"
                      data-enter
                      disabled={!editable || !wallPush.valid || selectedWallCurved || !(wallPush.value !== 0)}
                      onClick={() =>
                        void run('Wall moved', () => api.roomWallOffset(editCorner, wallPush.value!))
                      }
                    >
                      Apply
                    </button>
                  </div>
                  {selectedWallCurved && (
                    <p className="hint">This wall is curved. Straighten it under Curve first.</p>
                  )}
                </div>
              )}

              {wallAction === 'curve' && (
                <div className="room-edit-card is-prominent room-curve-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Curve this wall</strong>
                    <small>
                      {selectedWall
                        ? selectedWallCurved
                          ? `Wall ${editCorner + 1} · ${formatLength(selectedWallChord, units)} corner to corner · ${selectedWall.lengthText} along the curve · radius ${selectedWall.radiusText}`
                          : `Wall ${editCorner + 1} · ${selectedWall.lengthText} corner to corner`
                        : 'Bend the whole wall into a circular arc.'}
                    </small>
                  </div>

                  <div className="seg tabs room-curve-methods" role="radiogroup" aria-label="Define curve by">
                    {(
                      [
                        ['radius', 'Radius'],
                        ['sagitta', 'Bow'],
                        ['angle', 'Angle'],
                        ['arc-length', 'Length'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={curveMethod === id ? 'active' : ''}
                        onClick={() => setCurveMethod(id)}
                        disabled={!editable}
                        title={
                          id === 'radius'
                            ? 'Arc radius to both ends'
                            : id === 'sagitta'
                              ? 'How far the middle of the wall moves'
                              : id === 'angle'
                                ? 'Included angle of the arc'
                                : 'Finished wall length along the curve'
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {curveMethod === 'radius' && (
                    <div className="field-row is-single">
                      <LengthField id="curve-radius" label="Arc radius" field={curveRadius} units={units} disabled={!editable} />
                    </div>
                  )}
                  {curveMethod === 'sagitta' && (
                    <div className="field-row is-single">
                      <LengthField id="curve-sagitta" label="Bow depth at center" field={curveSagitta} units={units} disabled={!editable} />
                    </div>
                  )}
                  {curveMethod === 'angle' && (
                    <div className="field">
                      <label htmlFor="curve-angle">Included angle (degrees)</label>
                      <input
                        id="curve-angle"
                        className="num"
                        type="number"
                        min={1}
                        max={359}
                        step={5}
                        value={curveAngleText}
                        disabled={!editable}
                        onChange={(e) => setCurveAngleText(e.target.value)}
                      />
                    </div>
                  )}
                  {curveMethod === 'arc-length' && (
                    <div className="field-row is-single">
                      <LengthField id="curve-arc-length" label="Finished wall length" field={curveArcLength} units={units} disabled={!editable} />
                    </div>
                  )}

                  {curveMethod === 'radius' && selectedWallChord > 0 && (
                    <div className="room-curve-presets" role="group" aria-label="Radius presets">
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => curveRadius.setText(formatLength(selectedWallChord / 2, units))}
                      >
                        ½ width
                      </button>
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => curveRadius.setText(formatLength(selectedWallChord, units))}
                      >
                        = width
                      </button>
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => curveRadius.setText(formatLength(selectedWallChord * 1.5, units))}
                      >
                        1.5× width
                      </button>
                    </div>
                  )}

                  <div className="field">
                    <label>Direction</label>
                    <div className="seg tabs room-curve-direction" role="radiogroup" aria-label="Curve direction">
                      <button
                        type="button"
                        className={!curveOutward ? 'active' : ''}
                        onClick={() => setCurveOutward(false)}
                        disabled={!editable}
                      >
                        <strong>Into room</strong>
                        <small>Less floor</small>
                      </button>
                      <button
                        type="button"
                        className={curveOutward ? 'active' : ''}
                        onClick={() => setCurveOutward(true)}
                        disabled={!editable}
                      >
                        <strong>Out of room</strong>
                        <small>More floor</small>
                      </button>
                    </div>
                  </div>

                  {curveMethod === 'radius' && (
                    <div className="field">
                      <label>Arc path</label>
                      <div className="seg tabs room-curve-arc" role="radiogroup" aria-label="Minor or major arc">
                        <button
                          type="button"
                          className={!curveMajor ? 'active' : ''}
                          onClick={() => setCurveMajor(false)}
                          disabled={!editable}
                        >
                          Short way
                        </button>
                        <button
                          type="button"
                          className={curveMajor ? 'active' : ''}
                          onClick={() => setCurveMajor(true)}
                          disabled={!editable}
                        >
                          Long way
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="hint room-curve-summary">
                    {curveMethod === 'radius'
                      ? `Radius ${curveRadius.text || '…'} · ${curveOutward ? 'outward' : 'inward'}${curveMajor ? ' · major arc' : ''}`
                      : curveMethod === 'sagitta'
                        ? `Bow ${curveSagitta.text || '…'} at the middle · ${curveOutward ? 'outward' : 'inward'}`
                        : curveMethod === 'angle'
                          ? `${curveAngleText || '…'}° included · ${curveOutward ? 'outward' : 'inward'}`
                          : `Arc length ${curveArcLength.text || '…'} · ${curveOutward ? 'outward' : 'inward'}`}
                  </p>

                  <div className="actions-row room-edit-actions">
                    <button
                      type="button"
                      className="primary"
                      data-enter
                      onClick={() => {
                        if (curveValue == null || !(curveValue > 0)) return;
                        void run('Wall curved', () =>
                          api.roomCurve(editCorner, curveValue, {
                            method: curveMethod,
                            outward: curveOutward,
                            major: curveMethod === 'radius' && curveMajor,
                          }),
                        );
                      }}
                      disabled={!editable || !curveValueReady || !(room.wallDetails?.length)}
                    >
                      Apply curve
                    </button>
                    <button
                      type="button"
                      onClick={() => void run('Wall straightened', () => api.roomCurve(editCorner, 0))}
                      disabled={!editable || !selectedWallCurved}
                      title={selectedWallCurved ? 'Make this wall straight again' : 'Already straight'}
                    >
                      Straighten
                    </button>
                  </div>
                </div>
              )}

              {wallAction === 'length' && (
                <div className="room-edit-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Wall length</strong>
                    <small>Keeps the start corner fixed. Square corners stay square.</small>
                  </div>
                  <div className="field-row is-single">
                    <LengthField
                      id="wall-length"
                      label="Length"
                      field={wallLengthField}
                      units={units}
                      disabled={!editable || selectedWallCurved}
                    />
                  </div>
                  <div className="actions-row room-edit-actions">
                    <button
                      type="button"
                      className="primary"
                      data-enter
                      onClick={() =>
                        void run('Wall length set', () => api.roomWallLength(editCorner, wallLengthField.value!))
                      }
                      disabled={
                        !editable ||
                        selectedWallCurved ||
                        !wallLengthField.positive ||
                        !(room.wallDetails?.length)
                      }
                      title={
                        selectedWallCurved
                          ? 'Straighten this wall before changing its length'
                          : 'Set length from the start corner'
                      }
                    >
                      Set length
                    </button>
                  </div>
                  {selectedWallCurved && (
                    <p className="hint">Straighten the wall first (Curve → Straighten), then set length.</p>
                  )}
                </div>
              )}

              {wallAction === 'move' && (
                <div className="room-edit-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Move corner {editCorner + 1}</strong>
                    <small>The square marked on the plan. Both walls that meet here stretch.</small>
                  </div>
                  <div className="field-row">
                    <LengthField id="corner-x" label="X" field={cornerX} units={units} disabled={!editable} />
                    <LengthField id="corner-y" label="Y" field={cornerY} units={units} disabled={!editable} />
                  </div>
                  <div className="actions-row room-edit-actions">
                    <button
                      type="button"
                      className="primary"
                      data-enter
                      onClick={() => void run('Corner moved', () =>
                        api.roomCornerMove(editCorner, cornerX.value!, cornerY.value!),
                      )}
                      disabled={!editable || !cornerX.valid || !cornerY.valid}
                    >
                      <IconEdit size={13} />
                      Move corner
                    </button>
                  </div>
                </div>
              )}

              {wallAction === 'round' && (
                <div className="room-edit-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Round corner {editCorner + 1}</strong>
                    <small>The square marked on the plan. It becomes a smooth arc of this radius.</small>
                  </div>
                  <div className="field-row is-single">
                    <LengthField id="corner-radius" label="Corner radius" field={cornerRadius} units={units} disabled={!editable} />
                  </div>
                  <div className="actions-row room-edit-actions">
                    <button
                      type="button"
                      className="primary"
                      data-enter
                      onClick={() => void run('Corner rounded', () =>
                        api.roomCornerRound(editCorner, cornerRadius.value!),
                      )}
                      disabled={!editable || !cornerRadius.positive || !selectedCornerCanRound}
                      title={
                        selectedCornerCanRound
                          ? 'Round this corner'
                          : 'Both walls at this corner must be straight'
                      }
                    >
                      Round corner
                    </button>
                    <button
                      type="button"
                      onClick={() => void run('All corners rounded', () =>
                        api.roomCornersRoundAll(cornerRadius.value!),
                      )}
                      disabled={!editable || !cornerRadius.positive || room.curved > 0}
                      title={
                        room.curved > 0
                          ? 'Straighten curved walls before rounding every corner'
                          : 'Round every corner to this radius'
                      }
                    >
                      Round all
                    </button>
                  </div>
                </div>
              )}

              {wallAction === 'corners' && (
                <div className="room-edit-card" onKeyDown={enterApplies}>
                  <div className="room-edit-card-title">
                    <strong>Add or remove a corner</strong>
                    <small>
                      Split wall {editCorner + 1} in half, or remove corner {editCorner + 1}, the square
                      marked on the plan.
                    </small>
                  </div>
                  <div className="actions-row room-edit-actions">
                    <button
                      type="button"
                      onClick={() => void (async () => {
                        const at = editCorner;
                        // The new corner starts the second half, so pick that
                        // half: Remove corner then takes the same one out.
                        if (await run('Corner added', () => api.roomCornerAdd(at))) pickWall(at + 1);
                      })()}
                      disabled={!editable || selectedWallCurved}
                      title={
                        selectedWallCurved
                          ? 'Straighten this curved wall before splitting it'
                          : 'Split this wall at its midpoint'
                      }
                    >
                      <IconPlus size={13} />
                      Split wall
                    </button>
                    <button
                      type="button"
                      onClick={() => void run('Corner removed', () => api.roomCornerRemove(editCorner))}
                      disabled={!editable || room.walls <= 3}
                      title={
                        room.walls <= 3
                          ? 'A room needs at least three corners'
                          : 'Remove this corner'
                      }
                    >
                      <IconTrash size={13} />
                      Remove corner {editCorner + 1}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {roomPanelTab === 'seating' && (
        <>
      <div className="section seating-intent-section" style={{ paddingTop: 0 }}>
        <div className="seating-intent-cards" role="radiogroup" aria-label="Seating intent">
          {(
            [
              {
                id: 'fill' as const,
                title: 'Fill the room',
                blurb: 'Rows sized to the room',
              },
              {
                id: 'stamp' as const,
                title: 'Place a bank',
                blurb: 'One section per click',
              },
              {
                id: 'piece' as const,
                title: 'One piece',
                blurb: 'Single chair or table',
              },
            ]
          ).map((intent) => (
            <button
              key={intent.id}
              type="button"
              role="radio"
              aria-checked={seatingWorkMode === intent.id}
              className={`seating-intent-card${seatingWorkMode === intent.id ? ' is-active' : ''}`}
              onClick={() => setSeatingWorkMode(intent.id)}
              disabled={!editable}
            >
              <strong>{intent.title}</strong>
              <span>{intent.blurb}</span>
            </button>
          ))}
        </div>
      </div>

      {seatingWorkMode === 'piece' && (
        <div className="section">
          <div className="seating-piece-panel">
            <div className="section-title">
              <span>Place one piece</span>
            </div>
            <p className="hint">
              Use Seating for rooms and banks. Place adds one inventory item at a time — same Tables /
              Chairs strip as Insert.
            </p>
            <div className="seating-piece-actions">
              <button
                type="button"
                className="seating-piece-action"
                disabled={!editable || !onPlaceSingleFurniture}
                onClick={() => onPlaceSingleFurniture?.('chairs')}
              >
                <strong>Place a chair</strong>
                <span>Opens Place · Chairs</span>
              </button>
              <button
                type="button"
                className="seating-piece-action"
                disabled={!editable || !onPlaceSingleFurniture}
                onClick={() => onPlaceSingleFurniture?.('tables')}
              >
                <strong>Place a table</strong>
                <span>Opens Place · Tables</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {(seatingWorkMode === 'fill' || seatingWorkMode === 'stamp') && (
        <div className="section seating-furniture-picks">
          <div className="section-title">
            <span>Furniture</span>
            {chair && (
              <span className="section-count seating-furniture-summary" title="Current picks">
                {chair}
                {activeNeedsTable && table
                  ? ` · ${table}`
                  : ''}
              </span>
            )}
          </div>
          {chairShapes.length === 0 ? (
            <div className="seating-empty-callout" role="status">
              <strong>No seating furniture yet</strong>
              <p>
                Add the starter set for banquet chairs, rounds and classroom tables.
              </p>
              <button
                type="button"
                className="btn-primary"
                disabled={!editable || mergingStarter}
                onClick={() => void mergeStarterFurniture()}
              >
                {mergingStarter ? 'Merging…' : 'Merge starter furniture'}
              </button>
            </div>
          ) : (
            <>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="seat-chair-name">Chair</label>
                  <Select
                    id="seat-chair-name"
                    value={chair}
                    onChange={(e) => setChair(e.target.value)}
                    disabled={!editable}
                  >
                    <option value="">{chairShapes.length ? 'Choose a chair…' : 'No chairs in inventory'}</option>
                    {shapeOptions(chairShapes)}
                  </Select>
                </div>
                <div className="field">
                  <label htmlFor="seat-table-name">
                    Table
                    {!activeNeedsTable && (
                      <span className="field-optional"> · not used</span>
                    )}
                  </label>
                  <Select
                    id="seat-table-name"
                    value={table}
                    onChange={(e) => (seatingWorkMode === 'fill' ? chooseTable(e.target.value) : setTable(e.target.value))}
                    disabled={
                      !editable ||
                      !activeNeedsTable
                    }
                  >
                    <option value="">{tableShapes.length ? 'Choose a table…' : 'No tables in inventory'}</option>
                    {shapeOptions(tableShapes)}
                  </Select>
                </div>
              </div>
              {tableShapes.length === 0 && (
                <div className="seating-empty-callout is-soft" role="status">
                  <strong>No tables in the library</strong>
                  <p>Banquet and classroom layouts need a table shape.</p>
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={!editable || mergingStarter}
                    onClick={() => void mergeStarterFurniture()}
                  >
                    {mergingStarter ? 'Merging…' : 'Merge starter furniture'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {seatingWorkMode === 'stamp' && (
        <div className="section">
          <div className="section-title">
            <span>Bank setup</span>
            <span className="section-count">
              {stampKind === 'round'
                ? stampGridColumns * stampGridRows >= 2
                  ? `${stampGridColumns}×${stampGridRows} · ${stampCount}/table`
                  : `1 table · ${stampCount} chairs`
                : `${stampRows}×${stampPerRow}${stampAngle ? ` · ${stampAngle > 0 ? '+' : ''}${stampAngle}°` : ''}`}
            </span>
          </div>
          <p className="hint">
            One click places a bank or table grid. Switch to Fill the room for a whole-floor solve.
          </p>
          <div className="seating-chip-row" role="radiogroup" aria-label="Bank type">
            {(
              [
                ['round', 'Banquet', 'Rounds + chairs'],
                ['theatre', 'Theater', 'Rows of chairs'],
                ['schoolroom', 'Classroom', 'Tables + chairs'],
              ] as const
            ).map(([id, label, blurb]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={stampKind === id}
                className={`seating-chip${stampKind === id ? ' is-active' : ''}`}
                onClick={() => {
                  setStampKind(id);
                  if (id !== 'theatre') setTable(tableForStyle(id === 'round' ? 'banquet' : 'schoolroom', table, tableShapes.map((item) => item.name)));
                }}
                disabled={!editable}
              >
                <strong>{label}</strong>
                <span>{blurb}</span>
              </button>
            ))}
          </div>
          {stampKind === 'round' ? (
            <>
              <div className="field">
                <label htmlFor="stamp-count">Chairs per table</label>
                <input
                  id="stamp-count"
                  className="num"
                  type="number"
                  min={1}
                  max={24}
                  value={stampCount}
                  onChange={(e) => setStampCount(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                  disabled={!editable}
                />
              </div>
              <div className="field-row" style={{ marginTop: 10 }}>
                <div className="field">
                  <label htmlFor="stamp-grid-cols">Columns</label>
                  <input
                    id="stamp-grid-cols"
                    className="num"
                    type="number"
                    min={1}
                    max={40}
                    value={stampGridColumns}
                    onChange={(e) =>
                      setStampGridColumns(Math.max(1, Math.min(40, Number(e.target.value) || 1)))
                    }
                    disabled={!editable}
                    title="1×1 stamps one table. Larger grids place many tables in one click."
                  />
                </div>
                <div className="field">
                  <label htmlFor="stamp-grid-rows">Rows</label>
                  <input
                    id="stamp-grid-rows"
                    className="num"
                    type="number"
                    min={1}
                    max={40}
                    value={stampGridRows}
                    onChange={(e) =>
                      setStampGridRows(Math.max(1, Math.min(40, Number(e.target.value) || 1)))
                    }
                    disabled={!editable}
                  />
                </div>
                <div className="field">
                  <label htmlFor="stamp-table-spacing">Table spacing</label>
                  <input
                    id="stamp-table-spacing"
                    className="num"
                    value={stampTableSpacing.text}
                    onChange={(e) => stampTableSpacing.setText(e.target.value)}
                    disabled={!editable || stampGridColumns * stampGridRows < 2}
                    title="Center-to-center distance between tables"
                  />
                </div>
              </div>
              {stampGridColumns * stampGridRows >= 2 && (
                <p className="hint">
                  Click places a {stampGridColumns}×{stampGridRows} grid of individual tables
                  (grouped with their chairs).
                </p>
              )}
            </>
          ) : (
            <div className="field-row">
              <div className="field">
                <label htmlFor="stamp-rows">Rows</label>
                <input
                  id="stamp-rows"
                  className="num"
                  type="number"
                  min={1}
                  max={60}
                  value={stampRows}
                  onChange={(e) => setStampRows(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                  disabled={!editable}
                />
              </div>
              <div className="field">
                <label htmlFor="stamp-per-row">Seats per row</label>
                <input
                  id="stamp-per-row"
                  className="num"
                  type="number"
                  min={1}
                  max={80}
                  value={stampPerRow}
                  onChange={(e) => setStampPerRow(Math.max(1, Math.min(80, Number(e.target.value) || 1)))}
                  disabled={!editable}
                />
              </div>
              <div className="field">
                <label htmlFor="stamp-angle">Wing angle (°)</label>
                <input
                  id="stamp-angle"
                  className="num"
                  type="number"
                  min={-60}
                  max={60}
                  value={stampAngle}
                  onChange={(e) => setStampAngle(Number(e.target.value) || 0)}
                  disabled={!editable}
                  title="Rotates the stamped bank. Positive turns the bank toward stage left."
                />
              </div>
            </div>
          )}
          <div className="actions-row seating-bank-actions">
            <button
              type="button"
              className="btn-primary seating-place-button"
              disabled={
                !editable ||
                !chair ||
                (stampKind !== 'theatre' && !table) ||
                !onArmSeatingStamp ||
                (stampKind === 'round' &&
                  stampGridColumns * stampGridRows >= 2 &&
                  !stampTableSpacing.positive)
              }
              onClick={() => {
                const useGrid =
                  stampKind === 'round' &&
                  stampGridColumns * stampGridRows >= 2 &&
                  stampTableSpacing.positive;
                onArmSeatingStamp?.({
                  kind: stampKind,
                  chair,
                  table: stampKind === 'theatre' ? undefined : table || undefined,
                  seats: stampCount,
                  rows: stampRows,
                  perRow: stampPerRow,
                  angle: stampAngle || undefined,
                  seatSpacing:
                    stampKind === 'round' ? undefined : stampKind === 'schoolroom' ? 240 : seatSpacing.value || undefined,
                  rowSpacing:
                    stampKind === 'round'
                      ? undefined
                      : (spacingEdited && stampKind === style && rowSpacing.value) || seatingDefaults(stampKind).rowSpacing,
                  gridColumns: useGrid ? stampGridColumns : undefined,
                  gridRows: useGrid ? stampGridRows : undefined,
                  tableSpacingX: useGrid ? stampTableSpacing.value! : undefined,
                  tableSpacingY: useGrid ? stampTableSpacing.value! : undefined,
                });
              }}
            >
              <IconPlus size={14} />
              {seatingStampArmed ? 'Update bank' : 'Place on the plan'}
            </button>
            {seatingStampArmed && onDoneSeatingStamp ? (
              <button type="button" className="btn-outline" onClick={onDoneSeatingStamp}>
                Done placing
              </button>
            ) : null}
          </div>
        </div>
      )}

      {seatingWorkMode === 'fill' && (
      <>
      {/* ---------------------------------------------------------------- */}
      <div className="section">
        <div className="section-title">
          <span>Seating layout</span>
          {preview && (
            <span className="section-count">
              {preview.seats} seat{preview.seats === 1 ? '' : 's'}
              {preview.tables > 0 && `, ${preview.tables} table${preview.tables === 1 ? '' : 's'}`}
            </span>
          )}
        </div>

        <div className="seating-settings-tabs" role="tablist" aria-label="Seating settings">
          {(
            [
              ['seating', 'Layout'],
              ['spacing', 'Spacing'],
              ['av', 'A/V'],
              ['design', 'Advanced'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={erdTab === id}
              className={erdTab === id ? 'active' : ''}
              onClick={() => setErdTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {erdTab === 'seating' && (
          <>
            <div className="field">
              <label htmlFor="seating-how-many">How many seats</label>
              <input
                id="seating-how-many"
                className="num"
                inputMode="numeric"
                placeholder="As many as fit"
                value={howMany}
                disabled={!editable}
                onChange={(e) => setHowMany(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 5))}
              />
            </div>
            <div className="seating-style-label">Style</div>
            <div className="seating-chip-row seating-style-chips" role="radiogroup" aria-label="Seating style">
              {(
                [
                  ['schoolroom', 'Classroom'],
                  ['theatre', 'Theater'],
                  ['banquet', 'Banquet'],
                  ['hollow-square', 'Hollow Square'],
                  ['u-shape', 'U-Shape'],
                  ['conference', 'Conference'],
                  ['custom', 'Custom'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={rvStyle === id}
                  className={`seating-chip is-compact${rvStyle === id ? ' is-active' : ''}`}
                  onClick={() => {
                    if (id === 'custom') setRvStyle('custom');
                    else chooseStyle(id);
                  }}
                  disabled={!editable}
                >
                  <strong>{label}</strong>
                </button>
              ))}
            </div>

            {rvStyle === 'custom' && (
              <div className="field">
                <label htmlFor="seat-style">Layout</label>
                <Select id="seat-style" value={style} onChange={(e) => {
                  chooseStyle(e.target.value);
                  setRvStyle('custom');
                }} disabled={!editable}>
                  {model.seatingStyles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label htmlFor="seats-per-table">{style === 'reception' ? 'Guests per table' : 'Chairs per table'}</label>
                <input
                  id="seats-per-table"
                  type="number"
                  min={0}
                  max={24}
                  value={seatsPerTableDraft}
                  disabled={!editable || !needsTable}
                  onChange={(e) => {
                    setSeatsPerTableDraft(e.target.value);
                    setSpacingEdited(true);
                  }}
                  onBlur={() => {
                    const n = Number(seatsPerTableDraft);
                    if (!Number.isFinite(n)) setSeatsPerTableDraft('0');
                    else setSeatsPerTableDraft(String(Math.max(0, Math.min(24, Math.round(n)))));
                  }}
                />
              </div>
              <div className="field seating-option-checks" style={{ justifyContent: 'center', gap: 8 }}>
                <label
                  className="check"
                  title="Tries every direction and stagger, keeps the one that seats most. Never narrows your spacing."
                >
                  <input
                    type="checkbox"
                    checked={optimum}
                    disabled={!editable}
                    onChange={(e) => setOptimum(e.target.checked)}
                  />
                  Maximize capacity
                </label>
                <small className="field-hint">Tests orientation and stagger without reducing your clearances.</small>
                <label
                  className="check"
                  title="Leaves the stage side of every round open, so nobody is seated with their back to the screen."
                >
                  <input
                    type="checkbox"
                    checked={uses.has('crescent') && crescent}
                    disabled={!editable || !uses.has('crescent')}
                    onChange={(e) => setCrescent(e.target.checked)}
                  />
                  Crescent
                </label>
              </div>
            </div>

            <dl className="prop-grid seating-preview-grid" aria-label="Live seating preview">
              <div>
                <dt>Total seats</dt>
                <dd>{preview?.seats ?? '—'}</dd>
              </div>
              {needsTable && (
              <div>
                <dt>Tables</dt>
                <dd>{preview?.tables ?? '—'}</dd>
              </div>
              )}
              <div>
                <dt>Rows</dt>
                <dd>{preview?.rows ?? '—'}</dd>
              </div>
              {needsTable && (
              <div title="How many tables this room can hold at the current clearances and furniture size">
                <dt>Tables that fit</dt>
                <dd>{preview?.capacity?.maxTables ?? '—'}</dd>
              </div>
              )}
              <div title="How many seats this room can hold at the current clearances and furniture size">
                <dt>Seats that fit</dt>
                <dd>{preview?.capacity?.maxSeats?.toLocaleString() ?? '—'}</dd>
              </div>
            </dl>
          </>
        )}

        {erdTab === 'spacing' && (
          <>
            <p className="hint seating-spacing-intro">
              Wider aisles mean fewer seats. Grayed boxes do nothing in {styleInfo?.label ?? 'this'} seating.
            </p>
            <div className="field-row">
              <LengthField id="seat-spacing" label="Chair center-to-center" hint="Distance from one chair's center to the next across a row." field={edited(seatSpacing)} units={units} disabled={!editable || !uses.has('seatSpacing')} />
              <LengthField
                id="row-spacing"
                label={needsTable && style !== 'schoolroom' ? 'Table center-to-center' : 'Row center-to-center'}
                hint={needsTable ? "Distance from one table's center to the next." : "Distance from one row's chair centers to the next row."}
                field={edited(rowSpacing)}
                units={units}
                disabled={!editable || !uses.has('rowSpacing')}
              />
            </div>
            <div className="field-row">
              <LengthField id="front-clearance" label="Stage to first row" hint="Clear floor between the stage, screen or head table and the first row." field={frontClearance} units={units} disabled={!editable} />
              <LengthField id="rear-clearance" label="Rear clearance" hint="Clear floor behind the last row." field={rearClearance} units={units} disabled={!editable} />
            </div>
            <div className="field-row">
              <LengthField id="side-clearance" label="Side aisle width" hint="Walkway down each side of the seating block." field={sideClearance} units={units} disabled={!editable} />
              <LengthField id="wing-clearance" label="Gap between banks" hint="Clear floor between the center bank and each angled wing." field={wingClearance} units={units} disabled={!editable || !uses.has('wing')} />
            </div>
            <div className="field-row">
              <LengthField id="front-wall" label="Wall to stage" hint="Clear floor between the front wall and the back of the stage." field={frontWallClearance} units={units} disabled={!editable} />
              <LengthField id="aisle-clearance" label="Cross-aisle width" hint="Side-to-side aisle inserted after each row block." field={aisleClearance} units={units} disabled={!editable || !uses.has('crossAisle') || !rowsPerBlock} />
            </div>
            <div className="field-row">
              <LengthField id="centre-aisle" label="Center aisle width" hint="Front-to-back aisle through the middle of the seating. Zero means none." field={centreAisle} units={units} disabled={!editable || !uses.has('centreAisle')} />
              <div className="field">
                <label htmlFor="rows-per-block">Rows between cross aisles</label>
                <input
                  id="rows-per-block"
                  type="number"
                  min={0}
                  max={60}
                  value={rowsPerBlockDraft}
                  placeholder="None"
                  disabled={!editable || !uses.has('crossAisle')}
                  onChange={(e) => setRowsPerBlockDraft(e.target.value)}
                  onBlur={() => {
                    const n = Number(rowsPerBlockDraft);
                    if (!Number.isFinite(n) || rowsPerBlockDraft.trim() === '') setRowsPerBlockDraft('');
                    else setRowsPerBlockDraft(String(Math.max(0, Math.min(60, Math.round(n)))));
                  }}
                />
              </div>
            </div>
          </>
        )}

        {erdTab === 'av' && (
          <>
            {av ? (
              <>
                <dl className="prop-grid">
                  <dt>Screens</dt>
                  <dd>{av.screens}</dd>
                  {seatGrades && GRADE_NAMES.map((name, grade) => (
                    <Fragment key={name}>
                      <dt>{name} view</dt>
                      <dd>{seatGrades[grade]!.toLocaleString('en-US')}</dd>
                    </Fragment>
                  ))}
                  {av.recommendWidthText ? (
                    <>
                      <dt>Recommended width</dt>
                      <dd>{av.recommendWidthText}</dd>
                    </>
                  ) : null}
                </dl>
                {(av.screens ? [] : av.notes).map((note) => (
                  <p className="hint" key={note}>
                    {note}
                  </p>
                ))}
                {onShowSightlineMarkersChange && (
                  <label className="check" style={{ marginTop: 10 }}>
                    <input
                      type="checkbox"
                      checked={showSightlineMarkers}
                      onChange={(event) => onShowSightlineMarkersChange(event.target.checked)}
                    />
                    Color seats by sightline grade
                  </label>
                )}
                <p className="field-hint">
                  Graded as Rate seats does in 3D: how far, how far to the side, and what is in the way of the screens, or of the stage when there are none.
                </p>
              </>
            ) : (
              <p className="hint">Loading A/V summary…</p>
            )}
          </>
        )}

        {erdTab === 'design' && (
          <>
            <div className="room-slider-stack">
              <p className="field-hint" style={{ margin: '0 0 8px' }}>
                Wing angle turns the side banks toward the stage. Zero is one straight block. Grayed
                settings do nothing in {styleInfo?.label ?? 'this'} seating.
              </p>
              <SnappySlider
                label="Wing angle"
                values={[0, 15, 30, 45, 60]}
                defaultValue={0}
                min={0}
                max={60}
                step={1}
                suffix="°"
                compact
                disabled={!editable || !uses.has('wingAngle')}
                value={splay}
                onChange={(next) => setSplay(Math.max(0, Math.min(60, next)))}
              />
              <SnappySlider
                label="Tables across"
                values={[0, 4, 8, 12, 20, 40]}
                defaultValue={0}
                min={0}
                max={40}
                step={1}
                compact
                disabled={!editable || !uses.has('tablesAcross')}
                value={tablesAcross}
                onChange={(next) => setTablesAcross(Math.max(0, next))}
              />
              <SnappySlider
                label="Section center"
                values={[0, 4, 8, 12, 20, 40]}
                defaultValue={0}
                min={0}
                max={40}
                step={1}
                compact
                disabled={!editable || !uses.has('sections')}
                value={sectionCentre}
                onChange={(next) => setSectionCentre(Math.max(0, next))}
              />
              <SnappySlider
                label="Section wing"
                values={[0, 4, 8, 12, 20, 40]}
                defaultValue={0}
                min={0}
                max={40}
                step={1}
                compact
                disabled={!editable || !uses.has('sections')}
                value={sectionWing}
                onChange={(next) => setSectionWing(Math.max(0, next))}
              />
            </div>
            <label className="check">
              <input type="checkbox" checked={uses.has('stagger') && stagger} disabled={!editable || !uses.has('stagger')} onChange={(e) => setStagger(e.target.checked)} />
              Stagger alternate rows
            </label>
            {uses.has('endChairs') && (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={banquetEndChairs}
                    disabled={!editable}
                    onChange={(e) => setBanquetEndChairs(e.target.checked)}
                  />
                  Chairs at the table ends
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={banquetRotate90}
                    disabled={!editable}
                    onChange={(e) => setBanquetRotate90(e.target.checked)}
                  />
                  Turn tables 90°
                </label>
              </>
            )}
            {uses.has('chairsBothSides') && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={chairsBothSides}
                  disabled={!editable}
                  onChange={(e) => setChairsBothSides(e.target.checked)}
                />
                Chairs on both sides
              </label>
            )}
            {uses.has('sections') && (
              <p className="hint">
                Section center and Section wing set how many {style === 'schoolroom' ? 'tables' : 'chairs'} across each bank holds.
                Zero lets the room decide.
              </p>
            )}
          </>
        )}

        {preview?.notes.filter((note) => !/fell outside the usable floor/.test(note)).map((note) => (
          <p className="hint" key={note}>
            {note}
          </p>
        ))}
        {needsTable && !howMany && preview?.capacity?.summary && (
          <p className="hint seating-capacity-estimate" role="status">
            {preview.capacity.summary}
          </p>
        )}

      {(model?.seatingBanks?.length ?? 0) > 0 ||
      layoutVariants.length > 0 ||
      onSaveSeatingVariant ? (
        <div className="section">
          <div className="section-title">
            <span>Layout variants</span>
            {layoutVariants.length > 0 && (
              <span className="section-count">{layoutVariants.length}</span>
            )}
          </div>
          {(model?.seatingBanks?.length ?? 0) > 0 && (
            <>
              <p className="hint">Show only this dims the rest so you can edit one section.</p>
              <ul className="stack-pick-list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {model!.seatingBanks.map((bank) => (
                  <li key={bank.id} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ flex: 1 }}>{bank.label}</strong>
                    <span className="hint" style={{ whiteSpace: 'nowrap' }}>
                      {[bank.chairs && `${bank.chairs.toLocaleString()} chairs`, bank.tables && `${bank.tables.toLocaleString()} tables`]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => {
                        onSelect(bank.ids);
                        onSoloSeatingBank?.(bank.ids);
                      }}
                    >
                      Show only this
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {layoutVariants.length > 0 && (
            <>
              <p className="hint">
                Switch to a saved seating layout. A version is saved first, so you can go back.
              </p>
              <div className="field">
                <label htmlFor="layout-variant-select">Saved variant</label>
                <Select
                  id="layout-variant-select"
                  value={selectedLayoutVariant}
                  disabled={!editable || layoutVariantsBusy}
                  onChange={(e) => setSelectedLayoutVariant(e.target.value)}
                >
                  {layoutVariants.map((kit) => (
                    <option key={kit.id} value={kit.id}>
                      {kit.name} · {kit.chairs.toLocaleString()} chairs
                    </option>
                  ))}
                </Select>
              </div>
              <div className="actions-row">
                <button
                  type="button"
                  className="btn-outline"
                  disabled={!editable || !selectedLayoutVariant || layoutVariantsBusy}
                  onClick={() => selectedLayoutVariant && onApplyLayoutVariant?.(selectedLayoutVariant)}
                >
                  {layoutVariantsBusy ? 'Applying…' : 'Apply variant'}
                </button>
              </div>
            </>
          )}
          {onSaveSeatingVariant && (
            <div className="actions-row" style={{ marginTop: 8 }}>
              <button type="button" className="btn-outline" disabled={!editable} onClick={onSaveSeatingVariant}>
                Save as layout variant
              </button>
            </div>
          )}
        </div>
      ) : null}
        <div className="seating-place-footer">
          <div className="seating-placement-mode">
            <span>When placing</span>
            <div className="seg tabs" role="radiogroup" aria-label="Seating placement mode">
              <button
                type="button"
                role="radio"
                aria-checked={seatingPlacementMode === 'replace'}
                className={seatingPlacementMode === 'replace' ? 'active' : ''}
                onClick={() => setSeatingPlacementMode('replace')}
                disabled={!editable}
              >
                Replace layout
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={seatingPlacementMode === 'add'}
                className={seatingPlacementMode === 'add' ? 'active' : ''}
                onClick={() => setSeatingPlacementMode('add')}
                disabled={!editable}
              >
                Add section
              </button>
            </div>
          </div>

          <div className="actions-row">
            <button
              className="btn-primary seating-place-button"
              onClick={() =>
                void run('', () => api.seatingApply(seatingRequest, chair, table || undefined), false).then((ok) => {
                  if (ok) onSeatingApplied?.();
                })
              }
              disabled={!editable || !room || !chair || (needsTable && !table) || !!badLength || !(preview?.seats || preview?.tables)}
              title={
                !room
                  ? 'Draw a room first'
                  : !chair
                    ? 'Choose a chair to place'
                    : badLength
                      ? `${badLength} is not a length`
                      : seatingPlacementMode === 'add'
                        ? 'Add this as another seating section'
                        : `Place this layout${replaces ? ` instead of ${replaces}` : ''}`
              }
            >
              <IconPlus size={14} />
              {seatingPlacementMode === 'add'
                ? 'Add seating section'
                : model.seatingSpine || model.seatingStatus
                  ? 'Update placed seating'
                  : 'Place seating'}
              {!badLength && (preview?.seats || preview?.tables) ? (
                <span className="seating-place-button-count">{(preview.seats || preview.tables).toLocaleString()}</span>
              ) : null}
            </button>
          </div>
          <p className="hint">
            {badLength
              ? `Fix “${badLength}” on the Spacing tab: that is not a length.`
              : seatingPlacementMode === 'add'
                ? 'Adds a section in the open floor and keeps what is there.'
                : replaces
                  ? `Replaces the ${replaces} on ${(model.seatingSpine ? 'the plan from this panel' : 'the plan')}. Other tables and gear stay.`
                  : 'Seats blocked by walls, columns or gear are left out of the count.'}
          </p>
        </div>
      </div>
        </>
      )}
      </>
      )}

      {roomPanelTab === 'more' && (
        <>
      {room && (
        <div className="section">
          <div className="section-title">
            <span>Capacity</span>
          </div>
          <table className="capacity-table">
            <thead>
              <tr>
                <th>Layout</th>
                <th>People</th>
                <th>Each</th>
              </tr>
            </thead>
            <tbody>
              {room.capacities.map((c) => (
                <tr key={c.layout}>
                  <td>{c.layout}</td>
                  <td>{c.low === c.high ? c.low : `${c.low}–${c.high}`}</td>
                  <td>{c.squareFeetEach} sq ft</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            Estimated from usable floor area — not an occupancy figure.
          </p>
        </div>
      )}

      {/* ---------------------------------------------------------------- */}
      <div className="section">
        <div className="section-title">
          <span>Stage</span>
        </div>
        <div className="field-row">
          <LengthField id="stage-width" label="Width" field={stageWidth} units={units} disabled={!editable} />
          <LengthField id="stage-depth" label="Depth" field={stageDepth} units={units} disabled={!editable} />
        </div>
        <LengthField id="stage-height" label="Deck height" field={stageHeight} units={units} disabled={!editable} />

        <div className="actions-row">
          <button
            onClick={() =>
              void run('Stage added', () =>
                api.stageAdd(
                  stageOrigin.x - (stageWidth.value ?? 0) / 2,
                  stageOrigin.y,
                  stageWidth.value!,
                  stageDepth.value!,
                  stageHeight.value!,
                ),
                true,
              )
            }
            disabled={!editable || !stageWidth.positive || !stageDepth.positive}
            title="Build a stage from stock decks"
          >
            <IconPlus size={14} />
            Add stage
          </button>
        </div>

        {model.stage && (
          <>
            <table className="capacity-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                </tr>
              </thead>
              <tbody>
                {model.stage.buildList.map((line) => (
                  <tr key={line.item}>
                    <td>
                      {line.item}
                      {line.detail && <span className="muted"> — {line.detail}</span>}
                    </td>
                    <td>{line.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {model.stage.warnings.map((warning) => (
              <div className="notice" role="status" key={warning}>
                <IconWarning size={14} />
                <span>{warning}</span>
              </div>
            ))}
          </>
        )}
        <p className="hint">
          The stage is one item showing every deck. Seats aren't counted on it.
        </p>
      </div>

      {/* ---------------------------------------------------------------- */}
      <div className="section">
        <div className="section-title">
          <span>Report</span>
        </div>
        <p className="hint">
          The room, its capacity, the seating, the stage build list and the legend, as one document.
        </p>
        <div className="actions-row">
          <button
            onClick={async () => {
              const reply = await api.reportExport({
                units,
                scale: '1/8" = 1\'',
                seating: room ? seatingRequest : undefined,
              });
              if (reply.cancelled) return;
              if (!reply.ok) onError(reply.reason ?? 'the report could not be written');
              else onStatus(`Report saved to ${reply.path}`);
            }}
            disabled={busy}
          >
            Export report…
          </button>
        </div>
      </div>
        </>
      )}
    </>
  );
}
