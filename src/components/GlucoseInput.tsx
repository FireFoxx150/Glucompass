import React, { useEffect, useState } from 'react';
import { formatSensitivity, formatGlucose, fromDisplayGlucose, glucoseUnitLabel, formatNumber, toDisplayGlucose, useUnitPrefs } from '../utils/units';

interface GlucoseInputProps {
  /** Stored value, always mmol/L (or mmol/L per unit of insulin when mode is "perUnit"). */
  valueMmol: number | undefined;
  /** Called only with a valid value, or undefined when the box is emptied. */
  onChangeMmol: (mmol: number | undefined) => void;
  /** "level" is a glucose reading or target; "perUnit" is a correction factor (glucose drop per 1 U). */
  mode: 'level' | 'perUnit';
  /** Accepted range in mmol/L. Anything outside is refused with a message instead of saved. */
  minMmol: number;
  maxMmol: number;
  placeholder?: string;
  className?: string;
  ariaLabel: string;
}

function shown(mmol: number | undefined, mode: 'level' | 'perUnit'): string {
  if (mmol === undefined) return '';
  return mode === 'perUnit' ? formatSensitivity(mmol) : formatGlucose(mmol);
}

/**
 * A glucose box that shows and accepts the chosen unit but stores mmol/L. It keeps what the person is
 * typing, and refuses a value outside the range so a number from the other unit cannot slip through.
 */
export const GlucoseInput: React.FC<GlucoseInputProps> = ({
  valueMmol,
  onChangeMmol,
  mode,
  minMmol,
  maxMmol,
  placeholder,
  className,
  ariaLabel,
}) => {
  const { glucose } = useUnitPrefs();
  const [text, setText] = useState(() => shown(valueMmol, mode));
  const [error, setError] = useState<string | null>(null);

  // Follow outside changes (another patient, a reset, a unit change) without disturbing typing.
  useEffect(() => {
    const typed = Number(text.replace(',', '.'));
    const current = text.trim() === '' ? undefined : fromDisplayGlucose(typed);
    const same =
      current === valueMmol ||
      (current !== undefined && valueMmol !== undefined && shown(current, mode) === shown(valueMmol, mode));
    if (!same) {
      setText(shown(valueMmol, mode));
      setError(null);
    }
  }, [valueMmol, glucose]);

  const commit = (next: string) => {
    setText(next);
    if (next.trim() === '') {
      setError(null);
      onChangeMmol(undefined);
      return;
    }
    const typed = Number(next.trim().replace(',', '.'));
    if (!Number.isFinite(typed)) {
      setError('Enter a number.');
      return;
    }
    const mmol = fromDisplayGlucose(typed);
    if (mmol < minMmol - 1e-9 || mmol > maxMmol + 1e-9) {
      const lo = formatNumber(toDisplayGlucose(minMmol), glucose === 'mg/dL' ? 0 : 1);
      const hi = formatNumber(toDisplayGlucose(maxMmol), glucose === 'mg/dL' ? 0 : 1);
      setError(`Must be ${lo}–${hi} ${glucoseUnitLabel()}${mode === 'perUnit' ? ' per unit' : ''}. Check the unit.`);
      return;
    }
    setError(null);
    onChangeMmol(mmol);
  };

  return (
    <>
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-invalid={error !== null}
        value={text}
        placeholder={placeholder}
        onChange={(e) => commit(e.target.value)}
        className={className}
      />
      {error && (
        <p role="alert" className="mt-1 text-[11px] text-rose-700">
          {error}
        </p>
      )}
    </>
  );
};
