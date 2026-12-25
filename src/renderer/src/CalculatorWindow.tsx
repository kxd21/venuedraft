import { useEffect, useState } from 'react';

import type { UnitSystem } from '../../format/units.js';
import { forgetKept, unpackKept } from './calculators/kept.js';
import SpaceCalculator from './SpaceCalculator.js';

/**
 * The calculator as the whole page of its own window, so it can sit beside a
 * plan (or on another screen) while the person keeps drawing.
 *
 * It never changes a plan itself. The plan window passes the units, the room,
 * the theme and what was typed in the page's address when it pops the
 * calculator out, and again when it is popped out from a different plan. Place
 * projector goes back to that plan window, which does the placing.
 */
interface CalculatorSetup {
  units: UnitSystem;
  roomWidth?: number;
  roomHeight?: number;
  roomCeiling?: number;
  /** The plan it came from can be edited, so a projector can be placed on it. */
  canPlace: boolean;
  theme: 'dark' | 'light';
  /** Bumps when a new room arrives, so the calculator starts from it. */
  key: number;
}

/** Takes over what was typed in the panel, or lets a new room fill its own sizes. */
function takeKept(query: string): void {
  const typed = new URLSearchParams(query).get('kept');
  if (typed) unpackKept(typed);
  else forgetKept('width', 'depth');
}

function parseSetup(query: string, key: number): CalculatorSetup {
  const params = new URLSearchParams(query);
  const number = (name: string) => {
    const value = Number(params.get(name));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  return {
    units: params.get('units') === 'metric' ? 'metric' : 'imperial',
    roomWidth: number('w'),
    roomHeight: number('h'),
    roomCeiling: number('c'),
    canPlace: params.get('place') === '1',
    theme: params.get('theme') === 'light' ? 'light' : 'dark',
    key,
  };
}

export function CalculatorWindow({ initialQuery }: { initialQuery: string }) {
  const [setup, setSetup] = useState(() => {
    takeKept(initialQuery);
    return parseSetup(initialQuery, 0);
  });

  useEffect(
    () =>
      window.groundplan.onCalculatorUpdate((query: string) => {
        takeKept(query);
        setSetup((current) => parseSetup(query, current.key + 1));
      }),
    [],
  );

  useEffect(() => {
    document.title = 'Calculator — VenueDraft';
    // While this window is in front, a Stream Deck shows its number pad.
    window.groundplan.reportControlContext('numbers');
  }, []);

  return (
    <div
      className="app calculator-window"
      data-platform={window.groundplan.platform}
      data-theme={setup.theme}
    >
      <SpaceCalculator
        key={setup.key}
        open
        standalone
        units={setup.units}
        roomWidth={setup.roomWidth}
        roomHeight={setup.roomHeight}
        roomCeiling={setup.roomCeiling}
        onPlaceProjector={setup.canPlace ? (placement) => window.groundplan.placeProjectionInPlan(placement) : undefined}
        placeProjectorHint="Goes on the plan this window came from, in front of the screen selected there, or with a new screen."
        onClose={() => window.close()}
      />
    </div>
  );
}
