/**
 * The paper, direction and scale picked for each plan, kept on this computer.
 *
 * The print window used to work them out again every time it opened, so a plan
 * set to landscape at 1/4" went back to portrait at 1/8" on the next print.
 * A pick made by hand now stays with its plan. Until there is one, the window
 * opens at the largest scale that fits.
 */
export interface PrintSetup {
  paper: string;
  landscape: boolean;
  scale: string;
  /** Direction or scale was picked by hand. False when only the paper was. */
  picked: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'groundplan:print-setups';
/** Plans remembered, latest last. */
const MOST = 200;

function readAll(store: Store): Record<string, PrintSetup> {
  try {
    const saved = JSON.parse(store.getItem(KEY) ?? '{}') as unknown;
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, PrintSetup>) : {};
  } catch {
    return {};
  }
}

export function printSetupFor(store: Store, path: string | undefined): PrintSetup | null {
  const setup = path ? readAll(store)[path] : undefined;
  return setup && typeof setup.paper === 'string' && typeof setup.scale === 'string' && typeof setup.landscape === 'boolean'
    ? { ...setup, picked: setup.picked === true }
    : null;
}

export function rememberPrintSetup(store: Store, path: string | undefined, setup: PrintSetup): void {
  if (!path) return;
  const { [path]: _, ...rest } = readAll(store);
  const entries = [...Object.entries(rest), [path, setup] as const].slice(-MOST);
  try {
    store.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // A full disk costs the memory, not the print.
  }
}
