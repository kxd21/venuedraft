/** Properties for something drawn with the line, rectangle, ellipse or arc tool. */

import { useState } from 'react';

import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import { Select } from './ui/Select.js';

interface Props {
  line: { length: number | null; angleDegrees: number | null; weight: number; dash: number };
  units: UnitSystem;
  editable: boolean;
  onChange: (patch: { length?: number; angleDegrees?: number; weight?: number; dash?: number }) => Promise<void>;
  onError: (message: string) => void;
}

const WEIGHTS = [0, 10, 20, 40, 60, 120];

export default function LineLook({ line, units, editable, onChange, onError }: Props) {
  const lengthText = line.length == null ? '' : formatLength(line.length, units);
  const angleText = line.angleDegrees == null ? '' : String(Math.round(line.angleDegrees * 10) / 10);
  const [length, setLength] = useState(lengthText);
  const [angle, setAngle] = useState(angleText);
  const weight = line.weight > 1 ? line.weight : 0;

  const commit = () => {
    if (length === lengthText && angle === angleText) return;
    const nextLength = parseLength(length, units);
    const nextAngle = Number(angle);
    if (!(nextLength != null && nextLength > 0) || angle.trim() === '' || !Number.isFinite(nextAngle)) {
      onError('Enter a length above zero and an angle in degrees');
      setLength(lengthText);
      setAngle(angleText);
      return;
    }
    // Only what was typed is sent, so the other keeps its full precision.
    void onChange({
      ...(length !== lengthText ? { length: nextLength } : {}),
      ...(angle !== angleText ? { angleDegrees: nextAngle } : {}),
    });
  };
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
  };

  return (
    <div className="tool-group">
      <span className="tool-label">Line</span>
      {line.length != null && (
        <div className="field-row">
          <div className="field">
            <label htmlFor="line-length">Length</label>
            <input
              id="line-length"
              value={length}
              disabled={!editable}
              title="The first end stays where it is"
              onChange={(e) => setLength(e.target.value)}
              onBlur={commit}
              onKeyDown={onEnter}
            />
          </div>
          <div className="field">
            <label htmlFor="line-angle">Angle °</label>
            <input
              id="line-angle"
              value={angle}
              disabled={!editable}
              title="0 runs to the right, 90 runs up the sheet"
              onChange={(e) => setAngle(e.target.value)}
              onBlur={commit}
              onKeyDown={onEnter}
            />
          </div>
        </div>
      )}
      <div className="field-row">
        <div className="field">
          <label htmlFor="line-weight">Thickness</label>
          <Select
            id="line-weight"
            value={weight}
            disabled={!editable}
            onChange={(e) => void onChange({ weight: Number(e.target.value) })}
          >
            {[...new Set([...WEIGHTS, weight])]
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {value === 0 ? 'Hairline' : formatLength(value, units)}
                </option>
              ))}
          </Select>
        </div>
        <div className="field">
          <label htmlFor="line-dash">Style</label>
          <Select
            id="line-dash"
            value={line.dash}
            disabled={!editable}
            onChange={(e) => void onChange({ dash: Number(e.target.value) })}
          >
            <option value={0}>Solid</option>
            <option value={1}>Dashed</option>
            <option value={2}>Dotted</option>
            <option value={3}>Dash dot</option>
            <option value={4}>Dash dot dot</option>
            {line.dash > 4 && <option value={line.dash}>From the file</option>}
          </Select>
        </div>
      </div>
    </div>
  );
}
