import React, { useMemo, useState } from 'react';
import { formatGlucose, fromDisplayWeight, glucoseUnitLabel, parseGlucoseInput, toDisplayWeight, weightUnitLabel } from '../utils/units';
import { X } from 'lucide-react';
import type {
  ActiveReminder,
  DiabetesEntry,
  MealContext,
  PatientProfile,
  SavedMeal,
} from '../types/diabetes';
import {
  BOLUS_DISCLAIMER,
  calculateActiveIob,
  calculateBolusSuggestion,
} from '../utils/personalTools';
import { HYPO_LEVEL_1_MMOL } from '../utils/glucoseThresholds';

interface AddEntryModalProps {
  profile: PatientProfile;
  entries: DiabetesEntry[];
  savedMeals: SavedMeal[];
  onClose: () => void;
  onSave: (entry: DiabetesEntry) => void;
  onStartReminder?: (
    label: string,
    durationMins: number,
    kind: ActiveReminder['kind']
  ) => void;
}

export const AddEntryModal: React.FC<AddEntryModalProps> = ({
  profile,
  entries,
  savedMeals,
  onClose,
  onSave,
  onStartReminder,
}) => {
  const nowLocal = new Date();
  const defaultDateTime = new Date(
    nowLocal.getTime() - nowLocal.getTimezoneOffset() * 60000
  )
    .toISOString()
    .slice(0, 16);

  const [dateTime, setDateTime] = useState(defaultDateTime);
  const [glucose, setGlucose] = useState('');
  const [bolus, setBolus] = useState('');
  const [basal, setBasal] = useState('');
  const [carbs, setCarbs] = useState('');
  const [selectedMealId, setSelectedMealId] = useState('');
  const [mealContext, setMealContext] = useState<MealContext>('pre_meal');
  const [preDriveCheck, setPreDriveCheck] = useState(false);

  const [showVitals, setShowVitals] = useState(false);
  const [ketones, setKetones] = useState('');
  const [bpSystolic, setBpSystolic] = useState('');
  const [bpDiastolic, setBpDiastolic] = useState('');
  const [pulseBpm, setPulseBpm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [activityMins, setActivityMins] = useState('');
  const [activityIntensity, setActivityIntensity] = useState<'light' | 'moderate' | 'vigorous'>(
    'moderate'
  );
  const [oralMedName, setOralMedName] = useState('');
  const [oralMedDose, setOralMedDose] = useState('');

  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const iobSummary = useMemo(
    () => calculateActiveIob(entries, profile.diaHours ?? 4.0),
    [entries, profile.diaHours]
  );

  const bolusPreview = useMemo(() => {
    const parsedBg = glucose.trim() ? parseGlucoseInput(glucose) : null;
    const gNum = parsedBg && 'mmol' in parsedBg ? parsedBg.mmol : undefined;
    const carbNum = carbs ? parseInt(carbs, 10) : 0;
    const hasBg = gNum !== undefined;
    const hasCarbs = !Number.isNaN(carbNum) && carbNum > 0;
    if (!hasBg && !hasCarbs) return null;

    return calculateBolusSuggestion({
      currentBgMmol: hasBg ? gNum : undefined,
      carbsGrams: hasCarbs ? carbNum : 0,
      icrGramsPerUnit: profile.icrGramsPerUnit,
      isfMmolPerUnit: profile.isfMmolPerUnit,
      targetBgMmol: profile.targetBgMmol ?? 6.0,
      activeIobUnits: iobSummary.totalIobUnits,
      activityReductionPct: 0,
    });
  }, [glucose, carbs, profile, iobSummary.totalIobUnits]);

  const handleSelectMeal = (mealId: string) => {
    setSelectedMealId(mealId);
    const meal = savedMeals.find((m) => m.id === mealId);
    if (!meal) return;
    setCarbs(String(meal.carbsGrams));
    setMealContext(meal.defaultContext);
    if (!notes.trim()) {
      setNotes(meal.name);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBg = glucose.trim() ? parseGlucoseInput(glucose) : null;
    if (parsedBg && 'error' in parsedBg) {
      setError(parsedBg.error);
      return;
    }
    const gNum = parsedBg ? parsedBg.mmol : undefined;
    const bolNum = bolus ? parseFloat(bolus) : undefined;
    const basNum = basal ? parseFloat(basal) : undefined;
    const carbNum = carbs ? parseInt(carbs, 10) : undefined;
    const ketNum = ketones ? parseFloat(ketones) : undefined;
    const sysNum = bpSystolic ? parseInt(bpSystolic, 10) : undefined;
    const diaNum = bpDiastolic ? parseInt(bpDiastolic, 10) : undefined;
    const pulNum = pulseBpm ? parseInt(pulseBpm, 10) : undefined;
    const wtDisplay = weightKg ? parseFloat(weightKg) : undefined;
    const wtNum = wtDisplay !== undefined && !Number.isNaN(wtDisplay) ? fromDisplayWeight(wtDisplay) : undefined;
    const actNum = activityMins ? parseInt(activityMins, 10) : undefined;

    const hasAny =
      (gNum !== undefined && !Number.isNaN(gNum)) ||
      (bolNum !== undefined && !Number.isNaN(bolNum)) ||
      (basNum !== undefined && !Number.isNaN(basNum)) ||
      (ketNum !== undefined && !Number.isNaN(ketNum)) ||
      (sysNum !== undefined && !Number.isNaN(sysNum)) ||
      (wtNum !== undefined && !Number.isNaN(wtNum)) ||
      (actNum !== undefined && !Number.isNaN(actNum)) ||
      Boolean(oralMedName.trim());

    if (!hasAny) {
      setError('Enter a blood glucose reading, insulin dose, ketone check, or vital metric.');
      return;
    }

    const dt = new Date(dateTime);
    if (Number.isNaN(dt.getTime())) {
      setError('Enter a valid date and time.');
      return;
    }

    // A value typed in mmol/L keeps the 0.1 the user typed; one typed in mg/dL is kept unrounded so it shows as typed.
    const validGlucose =
      gNum !== undefined ? (glucoseUnitLabel() === 'mmol/L' ? Math.round(gNum * 10) / 10 : gNum) : undefined;
    const isDriving = preDriveCheck || mealContext === 'driving';

    onSave({
      id: `manual-${dt.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: dt.toISOString(),
      glucoseMmol: validGlucose,
      bolusUnits:
        bolNum !== undefined && !Number.isNaN(bolNum) ? Math.round(bolNum * 10) / 10 : undefined,
      basalUnits:
        basNum !== undefined && !Number.isNaN(basNum) ? Math.round(basNum * 10) / 10 : undefined,
      bolusName: bolNum ? profile.rapidInsulin.split(' ')[0] : undefined,
      basalName: basNum ? profile.basalInsulin.split(' ')[0] : undefined,
      carbsGrams: carbNum !== undefined && !Number.isNaN(carbNum) ? carbNum : undefined,
      ketonesMmol:
        ketNum !== undefined && !Number.isNaN(ketNum) ? Math.round(ketNum * 10) / 10 : undefined,
      bpSystolic: sysNum !== undefined && !Number.isNaN(sysNum) ? sysNum : undefined,
      bpDiastolic: diaNum !== undefined && !Number.isNaN(diaNum) ? diaNum : undefined,
      pulseBpm: pulNum !== undefined && !Number.isNaN(pulNum) ? pulNum : undefined,
      weightKg:
        wtNum !== undefined && !Number.isNaN(wtNum) ? Math.round(wtNum * 100) / 100 : undefined,
      activityMinutes: actNum !== undefined && !Number.isNaN(actNum) ? actNum : undefined,
      activityIntensity: actNum ? activityIntensity : undefined,
      oralMedName: oralMedName.trim() || undefined,
      oralMedDose: oralMedDose.trim() || undefined,
      preDriveCheck: isDriving || undefined,
      mealContext: preDriveCheck ? 'driving' : mealContext,
      source: 'manual',
      deviceName: 'Manual Diary Entry',
      notes: notes.trim() || undefined,
    });

    if (onStartReminder && validGlucose !== undefined) {
      if (validGlucose < HYPO_LEVEL_1_MMOL) {
        onStartReminder('15-Min Hypo Re-test', 15, 'hypo_retest');
      } else if (isDriving && validGlucose < 5.0) {
        onStartReminder('45-Min DVLA Driving Wait', 45, 'dvla_retest');
      }
    }

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-entry-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 id="add-entry-title" className="text-base font-semibold text-slate-900">
            Log Glucose, Insulin &amp; Personal Vitals
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          {error && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700">Date &amp; Time</label>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 px-3 py-1.5 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700">
                Quick-Fill Saved Meal
              </label>
              <select
                value={selectedMealId}
                onChange={(e) => handleSelectMeal(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="">Select saved meal (optional)…</option>
                {savedMeals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.carbsGrams}g)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700">
                Blood Glucose ({glucoseUnitLabel()})
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={glucoseUnitLabel() === 'mg/dL' ? 'e.g. 115' : 'e.g. 6.4'}
                value={glucose}
                onChange={(e) => setGlucose(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 px-3 py-1.5 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Meal / Event Context</label>
              <select
                value={mealContext}
                onChange={(e) => setMealContext(e.target.value as MealContext)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="fasting">Fasting</option>
                <option value="pre_meal">Pre-meal</option>
                <option value="post_meal">Post-meal</option>
                <option value="bedtime">Bedtime</option>
                <option value="night">Nocturnal</option>
                <option value="exercise">Exercise</option>
                <option value="driving">Pre-Drive (DVLA)</option>
                <option value="general">General</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={preDriveCheck || mealContext === 'driving'}
              onChange={(e) => setPreDriveCheck(e.target.checked)}
              className="rounded border-slate-300"
            />
            Mark as UK DVLA pre-drive check (minimum {formatGlucose(5.0, true)} threshold)
          </label>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700">Bolus (Units)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="150"
                placeholder="0.0"
                value={bolus}
                onChange={(e) => setBolus(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Basal (Units)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="150"
                placeholder="0.0"
                value={basal}
                onChange={(e) => setBasal(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Carbs (g)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="400"
                placeholder="0"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
              />
            </div>
          </div>

          {bolusPreview && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="font-mono text-slate-700">
                Bolus Ref: <strong>{bolusPreview.suggestedRoundedUnits.toFixed(1)}U</strong>{' '}
                <span className="font-sans text-slate-500">
                  (IOB −{iobSummary.totalIobUnits.toFixed(1)}U)
                </span>
              </div>
              {bolusPreview.suggestedRoundedUnits > 0 && (
                <button
                  type="button"
                  onClick={() => setBolus(bolusPreview.suggestedRoundedUnits.toFixed(1))}
                  className="rounded border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                >
                  Apply {bolusPreview.suggestedRoundedUnits.toFixed(1)}U
                </button>
              )}
              {bolusPreview.warning && (
                <div className="w-full rounded border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800">
                  {bolusPreview.warning}
                </div>
              )}
              <p className="w-full text-[10px] text-slate-500">{BOLUS_DISCLAIMER}</p>
            </div>
          )}

          <div className="border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setShowVitals((v) => !v)}
              className="text-xs font-medium text-sky-700 hover:text-sky-800"
            >
              {showVitals
                ? '− Hide Vitals, Ketones, Activity & Oral Meds'
                : '+ Add Ketones, Blood Pressure, Weight, Activity or Oral Meds'}
            </button>

            {showVitals && (
              <div className="mt-3 space-y-3 rounded-md border border-slate-200 bg-slate-50/60 p-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700">
                      Blood Ketones (mmol/L)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="10"
                      placeholder="e.g. 0.4"
                      value={ketones}
                      onChange={(e) => setKetones(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Weight ({weightUnitLabel()})</label>
                    <input
                      type="number"
                      step="0.1"
                      min={toDisplayWeight(20)}
                      max={toDisplayWeight(300)}
                      placeholder={weightUnitLabel() === 'lb' ? 'e.g. 172' : 'e.g. 78.2'}
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700">BP Systolic</label>
                    <input
                      type="number"
                      placeholder="122"
                      value={bpSystolic}
                      onChange={(e) => setBpSystolic(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">BP Diastolic</label>
                    <input
                      type="number"
                      placeholder="78"
                      value={bpDiastolic}
                      onChange={(e) => setBpDiastolic(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Pulse (bpm)</label>
                    <input
                      type="number"
                      placeholder="68"
                      value={pulseBpm}
                      onChange={(e) => setPulseBpm(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700">Activity (mins)</label>
                    <input
                      type="number"
                      placeholder="30"
                      value={activityMins}
                      onChange={(e) => setActivityMins(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Intensity</label>
                    <select
                      value={activityIntensity}
                      onChange={(e) =>
                        setActivityIntensity(
                          e.target.value as 'light' | 'moderate' | 'vigorous'
                        )
                      }
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
                    >
                      <option value="light">Light</option>
                      <option value="moderate">Moderate</option>
                      <option value="vigorous">Vigorous</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700">Oral Medication</label>
                    <input
                      type="text"
                      placeholder="e.g. Metformin SR"
                      value={oralMedName}
                      onChange={(e) => setOralMedName(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Dose</label>
                    <input
                      type="text"
                      placeholder="e.g. 1000 mg"
                      value={oralMedDose}
                      onChange={(e) => setOralMedDose(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700">Personal Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Meal description, sick-day action, site change..."
              className="mt-1 w-full rounded border border-slate-200 px-3 py-1.5 text-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-sky-700 px-4 py-1.5 font-medium text-white hover:bg-sky-800"
            >
              Save Entry
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
