import { fittingPrintSetup, largestPrintSetup } from '../src/renderer/src/print-fit.js';
import { printSetupFor, rememberPrintSetup } from '../src/renderer/src/print-setup-memory.js';

const scales = [
  { id: '1/16', inchesPerFoot: 1 / 16 },
  { id: '3/32', inchesPerFoot: 3 / 32 },
  { id: '1/8', inchesPerFoot: 1 / 8 },
  { id: '3/16', inchesPerFoot: 3 / 16 },
  { id: '1/4', inchesPerFoot: 1 / 4 },
  { id: 'fit', inchesPerFoot: 0 },
];
const tabloid = 'Tabloid';
const ft = (n: number) => n * 120;
let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok ' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// 60 × 40 ft fits at 1/8 on landscape tabloid (7.5 × 5 in in a 16 × 9.15 frame): kept.
check('a plan that fits keeps the saved choice',
  fittingPrintSetup({ drawing: () => ({ width: ft(60), height: ft(40) }), paper: tabloid, scales, scaleId: '1/8', landscape: true }),
  { scaleId: '1/8', landscape: true });
// The Marriott ballroom with its notes is 137 × 140 ft: 1/8 and 3/32 crop on either sheet,
// 1/16 fits both, and the drawing is a little taller than wide, so portrait.
check('a plan too big for the scale steps down to the largest that fits',
  fittingPrintSetup({ drawing: () => ({ width: ft(137), height: ft(140) }), paper: tabloid, scales, scaleId: '1/8', landscape: true }),
  { scaleId: '1/16', landscape: false });
check('a long narrow room turns the sheet at the same scale',
  fittingPrintSetup({ drawing: () => ({ width: ft(40), height: ft(100) }), paper: tabloid, scales, scaleId: '1/8', landscape: true }),
  { scaleId: '1/8', landscape: false });
check('nothing fixed fits: Fit to page',
  fittingPrintSetup({ drawing: () => ({ width: ft(400), height: ft(400) }), paper: tabloid, scales, scaleId: '1/8', landscape: true }),
  { scaleId: 'fit', landscape: true });
check('Fit to page is left alone',
  fittingPrintSetup({ drawing: () => ({ width: ft(400), height: ft(40) }), paper: tabloid, scales, scaleId: 'fit', landscape: false }),
  { scaleId: 'fit', landscape: false });

// Export opens at the largest scale that fits, so a small room fills its sheet.
// The drawing brings two feet of white on every side, so 60 x 40 is 64 x 44 here.
check('a 60 x 40 ft room opens at 3/16 on landscape tabloid, not the old 1/8',
  largestPrintSetup({ drawing: () => ({ width: ft(64), height: ft(44) }), paper: tabloid, scales, landscape: true }),
  { scaleId: '3/16', landscape: true });
check('a tall room turns the sheet to get the bigger scale',
  largestPrintSetup({ drawing: () => ({ width: ft(40), height: ft(60) }), paper: tabloid, scales, landscape: true }),
  { scaleId: '1/4', landscape: false });
check('the Marriott ballroom gets 1/16 portrait',
  largestPrintSetup({ drawing: () => ({ width: ft(137), height: ft(140) }), paper: tabloid, scales, landscape: true }),
  { scaleId: '1/16', landscape: false });
check('nothing fixed fits: null',
  largestPrintSetup({ drawing: () => ({ width: ft(400), height: ft(400) }), paper: tabloid, scales, landscape: true }),
  null);

// The window opens on what was picked for this plan last time.
{
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  const quarter = { paper: 'Tabloid', landscape: true, scale: '1/4', picked: true };
  check('a plan never set up has nothing kept', printSetupFor(store, '/a.vd'), null);
  rememberPrintSetup(store, '/a.vd', quarter);
  check('landscape at 1/4 stays with the plan', printSetupFor(store, '/a.vd'), quarter);
  check('and not with the next one', printSetupFor(store, '/b.vd'), null);
  for (let i = 0; i < 250; i++) rememberPrintSetup(store, `/${i}.vd`, quarter);
  check('old plans are let go', [printSetupFor(store, '/a.vd'), printSetupFor(store, '/249.vd')], [null, quarter]);
  kept.set('groundplan:print-setups', 'not json');
  check('a damaged store reads as nothing kept', printSetupFor(store, '/249.vd'), null);
}

console.log(failed ? `${failed} failed` : 'all print-fit checks passed');
process.exit(failed ? 1 : 0);
