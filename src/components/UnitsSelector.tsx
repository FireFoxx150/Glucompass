import React from 'react';
import type { GlucoseUnit, Hba1cUnit, UnitPrefs, WeightUnit } from '../utils/units';
import { setUnitPrefs, useUnitPrefs } from '../utils/units';

interface UnitsSelectorProps {
  /** Shown instead of the saved choice until the user confirms, e.g. a suggestion from their region. */
  suggestion?: Omit<UnitPrefs, 'chosen'>;
}

const selectClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900';

/** Three independent unit choices. Stored data never changes; only what is shown, typed and exported. */
export const UnitsSelector: React.FC<UnitsSelectorProps> = ({ suggestion }) => {
  const saved = useUnitPrefs();
  const shown = saved.chosen || !suggestion ? saved : { ...saved, ...suggestion };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <label className="text-xs font-medium text-slate-700">
        Blood glucose
        <select
          className={selectClass}
          value={shown.glucose}
          onChange={(e) => setUnitPrefs({ ...shown, glucose: e.target.value as GlucoseUnit, chosen: true })}
        >
          <option value="mmol/L">mmol/L</option>
          <option value="mg/dL">mg/dL</option>
        </select>
      </label>
      <label className="text-xs font-medium text-slate-700">
        HbA1c
        <select
          className={selectClass}
          value={shown.hba1c}
          onChange={(e) => setUnitPrefs({ ...shown, hba1c: e.target.value as Hba1cUnit, chosen: true })}
        >
          <option value="mmol/mol">mmol/mol</option>
          <option value="%">%</option>
        </select>
      </label>
      <label className="text-xs font-medium text-slate-700">
        Weight
        <select
          className={selectClass}
          value={shown.weight}
          onChange={(e) => setUnitPrefs({ ...shown, weight: e.target.value as WeightUnit, chosen: true })}
        >
          <option value="kg">kg</option>
          <option value="lb">lb</option>
        </select>
      </label>
    </div>
  );
};
