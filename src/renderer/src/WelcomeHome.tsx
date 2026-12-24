import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

import { MAX_ASK } from '../../agent/ask.js';
import type { PlanPreview } from '../../format/plan-preview.js';
import type { PlanFolderState, RecentFile } from '../../main/index.js';
import {
  IconCopy,
  IconFile,
  IconFolder,
  IconHelp,
  IconPointer,
  IconLayers,
  IconPlus,
  IconSearch,
  IconSettings,
  IconStar,
  Mark,
  BrandTile,
} from './icons.js';
import { isPlanFile, planTitle } from './plan-title.js';
import { Sparkle } from './ai/Sparkle.js';
import { FileMoreButton, fileKind, fileMenu, formatFileSize } from './ui/FileRow.js';

interface Props {
  /** The connected AI app's name, or null before one is connected. */
  askName: string | null;
  onAsk: (text: string) => void;
  recent: RecentFile[];
  folders: PlanFolderState | null;
  onNewPlan: () => void;
  onOpenPlan: () => void;
  onOpenFolder: () => void;
  /** Build plan from PDF. */
  onImportPdf?: () => void;
  onOpenPath: (path: string) => void;
  onDuplicatePath?: (path: string) => void;
  onRevealPath?: (path: string) => void;
  onForgetPath?: (path: string) => void;
  onRenamePath?: (path: string, name: string) => void;
  /** Work that was never saved, when there is some. */
  unsaved?: ReactNode;
  onOpenFolderWorkspace: (folderId?: string) => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
  onOpenCommandPalette?: () => void;
  /** Opens the step-by-step drawing guide. */
  onOpenGuide?: () => void;
  /** Opens the Help menu under the given button. */
  onOpenHelp?: (anchor: HTMLElement) => void;
  commandPaletteShortcut?: string;
}

/** One at a time: reading several big plans at once would hold the window up. */
let previewQueue: Promise<unknown> = Promise.resolve();

/** The plan itself, small. Empty paper until it is read, or when it can't be. */
function PlanPicture({ entry }: { entry: RecentFile }) {
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const { path, modified, unavailable } = entry;
  useEffect(() => {
    let live = true;
    setPreview(null);
    if (!unavailable) {
      previewQueue = previewQueue.then(async () => {
        if (!live) return;
        const next = await window.groundplan.recentPreview(path).catch(() => null);
        if (live) setPreview(next);
      });
    }
    return () => {
      live = false;
    };
  }, [path, modified, unavailable]);
  return (
    <span className="welcome-plan-preview" aria-hidden="true">
      {preview && (
        <svg viewBox={`0 0 ${preview.width} ${preview.height}`}>
          <path className="is-items" d={preview.items} />
          <path d={preview.room} />
        </svg>
      )}
    </span>
  );
}

function openedLabel(timestamp: number): string {
  if (!timestamp) return 'Previously opened';
  const difference = Date.now() - timestamp;
  if (difference < 60_000) return 'Just now';
  if (difference < 3_600_000) return `${Math.max(1, Math.round(difference / 60_000))} min ago`;
  if (difference < 86_400_000) return `${Math.max(1, Math.round(difference / 3_600_000))} hr ago`;
  if (difference < 604_800_000) return `${Math.max(1, Math.round(difference / 86_400_000))} days ago`;
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function folderTrail(folders: PlanFolderState['folders'], folder: PlanFolderState['folders'][number]): string {
  const names = [folder.name];
  let parentId = folder.parentId;
  while (parentId) {
    const parent = folders.find((candidate) => candidate.id === parentId);
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.parentId;
  }
  return names.join(' / ');
}

export default function WelcomeHome({
  askName,
  onAsk,
  recent,
  folders,
  onNewPlan,
  onOpenPlan,
  onOpenFolder,
  onImportPdf,
  onOpenPath,
  onDuplicatePath,
  onRevealPath,
  onForgetPath,
  onRenamePath,
  unsaved,
  onOpenFolderWorkspace,
  onOpenShortcuts,
  onOpenSettings,
  onOpenCommandPalette,
  onOpenGuide,
  onOpenHelp,
  commandPaletteShortcut = '⌘K',
}: Props) {
  /* Nothing opened yet: show three clear ways in instead of tips and empty lists. */
  const firstRun = recent.length === 0;
  const hasFolders = !!folders?.folders.length;
  const [ask, setAsk] = useState('');
  const [query, setQuery] = useState('');
  const [showAllRecent, setShowAllRecent] = useState(false);

  const matchingRecent = useMemo(() => {
    const text = query.trim().toLowerCase();
    const found = text
      ? recent.filter((entry) => `${entry.name} ${entry.folder} ${entry.extension}`.toLowerCase().includes(text))
      : recent;
    return found.slice(0, showAllRecent || text ? 24 : 8);
  }, [query, recent, showAllRecent]);

  const featuredFolders = useMemo(() => {
    if (!folders) return [];
    return [...folders.folders]
      .sort(
        (a, b) =>
          Number(!!b.favorite) - Number(!!a.favorite) ||
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 6);
  }, [folders]);

  return (
    <div className="welcome-home">
      <aside className="welcome-nav" aria-label="Home actions">
        <div className="welcome-nav-brand"><BrandTile size={26} /><span><strong>VenueDraft</strong><small>Production planning</small></span></div>
        <button className="welcome-new" onClick={onNewPlan}><IconPlus size={16} /> New plan</button>
        <button onClick={onOpenPlan}><IconFile size={15} /> Open plan</button>
        <button onClick={onOpenFolder}><IconFolder size={15} /> Browse a folder</button>
        {onImportPdf ? <button onClick={onImportPdf}><IconLayers size={15} /> Build from a PDF</button> : null}
        {onOpenCommandPalette ? (
          <button onClick={onOpenCommandPalette} data-tooltip={`Commands (${commandPaletteShortcut})`} aria-keyshortcuts={commandPaletteShortcut}><IconSearch size={15} /> Commands</button>
        ) : null}
        <div className="welcome-nav-rule" />
        <button className="is-current"><Mark size={15} /> Home</button>
        <button onClick={() => onOpenFolderWorkspace()}><IconLayers size={15} /> Plan folders</button>
        <div className="welcome-nav-spacer" />
        {onOpenHelp ? (
          <button onClick={(event) => onOpenHelp(event.currentTarget)} aria-haspopup="menu"><IconHelp size={15} /> Help</button>
        ) : (
          <>
            {onOpenGuide && <button onClick={onOpenGuide}><IconPointer size={15} /> Take the tour</button>}
            <button onClick={onOpenShortcuts}><IconHelp size={15} /> Keyboard shortcuts</button>
          </>
        )}
        <button onClick={onOpenSettings}><IconSettings size={15} /> Settings</button>
        <p>Room Viewer plans open as they are. Nothing is converted.</p>
      </aside>

      <div className="welcome-content">
        <header className="welcome-heading">
          {firstRun ? (
            <span><small>Welcome to VenueDraft</small><h1>Let's make your first plan</h1></span>
          ) : (
            <span><small>Welcome back</small><h1>What are you planning today?</h1></span>
          )}
          {!firstRun && <div className="welcome-global-search"><IconSearch size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a recent show…" aria-label="Find a recent show" /></div>}
        </header>

        <form
          className="welcome-ask"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ask.trim()) return;
            onAsk(ask.trim());
            setAsk('');
          }}
        >
          <Sparkle size={18} />
          <input
            value={ask}
            maxLength={MAX_ASK}
            onChange={(event) => setAsk(event.target.value)}
            placeholder="Describe a show: ballroom, 300 theater, stage and two screens"
            aria-label="Describe a show for your AI to draw"
          />
          <button type="submit" className="btn-primary" disabled={!ask.trim()}>
            {askName ? `Ask ${askName}` : 'Ask your AI'}
          </button>
        </form>

        {unsaved}

        {firstRun && (
          <section className="welcome-start" aria-label="Get started">
            <button className="welcome-start-card" onClick={onOpenPlan}>
              <span className="welcome-start-icon" aria-hidden="true"><IconFile size={22} /></span>
              <strong>Open a Room Viewer plan</strong>
              <small>Your .rv4 files open as they are.</small>
            </button>
            <button className="welcome-start-card is-primary" onClick={onNewPlan}>
              <span className="welcome-start-icon" aria-hidden="true"><IconPlus size={22} /></span>
              <strong>Start a new plan</strong>
              <small>Pick a room size and a layout comes with it.</small>
            </button>
            {onOpenGuide && (
              <button className="welcome-start-card" onClick={onOpenGuide}>
                <span className="welcome-start-icon" aria-hidden="true"><IconPointer size={22} /></span>
                <strong>Take the tour</strong>
                <small>Draw a sectioned ballroom in 8 short steps.</small>
              </button>
            )}
          </section>
        )}

        {!firstRun && (
        <section className="welcome-section welcome-recents">
          <header><span><h2>Recent shows</h2><small>Continue where you left off</small></span>{recent.length > 8 && <button onClick={() => setShowAllRecent((all) => !all)}>{showAllRecent ? 'Show less' : `View all ${recent.length}`}</button>}</header>
          <div className="welcome-recent-grid">
            {matchingRecent.map((entry) => (
              <div className="welcome-recent-card-wrap" key={entry.path}>
                <button
                  className={`welcome-recent-card${entry.unavailable ? ' is-unavailable' : ''}`}
                  onClick={() => onOpenPath(entry.path)}
                  disabled={!!entry.unavailable}
                  title={entry.unavailableMessage ? `${entry.unavailableMessage}\n${entry.path}` : entry.path}
                >
                  <PlanPicture entry={entry} />
                  <span className="welcome-card-copy"><strong>{planTitle(entry.name)}</strong><small>{fileKind(entry.extension).label}{entry.size ? ` · ${formatFileSize(entry.size)}` : ''} · {entry.folder}</small><small>{entry.unavailable ? entry.unavailableMessage : openedLabel(entry.openedAt)}</small></span>
                </button>
                <FileMoreButton
                  name={planTitle(entry.name)}
                  items={fileMenu({
                    path: entry.path,
                    onOpen: () => onOpenPath(entry.path),
                    openDisabled: !!entry.unavailable,
                    unavailable: !!entry.unavailable,
                    onReveal: onRevealPath && !entry.unavailable ? () => onRevealPath(entry.path) : undefined,
                    actions: [
                      ...(onDuplicatePath && !entry.unavailable
                        ? [{ id: 'duplicate', label: 'Start from this (open a copy)', onSelect: () => onDuplicatePath(entry.path) }]
                        : []),
                      ...(onRenamePath && !entry.unavailable && isPlanFile(entry.extension)
                        ? [{ id: 'rename', label: 'Rename…', onSelect: () => onRenamePath(entry.path, entry.name) }]
                        : []),
                      ...(onForgetPath ? [{ id: 'forget', label: 'Remove from recent shows', danger: true, onSelect: () => onForgetPath(entry.path) }] : []),
                    ],
                  })}
                />
                {onDuplicatePath && !entry.unavailable ? (
                  <button
                    type="button"
                    className="welcome-recent-duplicate"
                    title="Duplicate this plan and open the copy"
                    onClick={() => onDuplicatePath(entry.path)}
                  >
                    <IconCopy size={13} /> Start from this
                  </button>
                ) : null}
              </div>
            ))}
            {!matchingRecent.length && (
              <button className="welcome-empty-card" onClick={query ? () => setQuery('') : onNewPlan}>
                <IconPlus size={24} />
                <strong>{query ? 'No matching recent shows' : 'Create your first plan'}</strong>
                <small>{query ? 'Clear the search and try again.' : 'New plan builds the room first, then stage, seating, and print.'}</small>
              </button>
            )}
          </div>
        </section>
        )}

        {(!firstRun || hasFolders) && (
        <section className="welcome-section welcome-folders">
          <header><span><h2>Plan folders</h2><small>Group plans without moving the files.</small></span><button onClick={() => onOpenFolderWorkspace()}>Organize folders</button></header>
          <div className="welcome-folder-grid">
            {featuredFolders.map((folder) => {
              const planCount = folders?.plans.filter((plan) => plan.folderId === folder.id).length ?? 0;
              const childCount = folders?.folders.filter((candidate) => candidate.parentId === folder.id).length ?? 0;
              return (
                <button key={folder.id} onClick={() => onOpenFolderWorkspace(folder.id)} title={folderTrail(folders!.folders, folder)}>
                  <span className="welcome-folder-icon" style={{ '--folder-colour': folder.color ?? '#757575' } as CSSProperties}><IconFolder size={17} /></span>
                  <span><strong>{folder.name}</strong><small>{planCount} plan{planCount === 1 ? '' : 's'}{childCount ? ` · ${childCount} subfolder${childCount === 1 ? '' : 's'}` : ''}</small></span>
                  {folder.favorite && <b title="Favorite"><IconStar size={12} filled /></b>}
                </button>
              );
            })}
            {!featuredFolders.length && (
              <button className="welcome-create-folder" onClick={() => onOpenFolderWorkspace()}><IconPlus size={15} /><span><strong>Create your first folder</strong><small>Organize plans without moving the original files.</small></span></button>
            )}
          </div>
        </section>
        )}
      </div>
    </div>
  );
}
