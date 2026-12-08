import React, { useMemo, useState } from 'react';
import { GlucoseInput } from './GlucoseInput';
import { formatGlucose, glucoseUnitLabel, parseGlucoseInput, useUnitPrefs } from '../utils/units';
import { Bell, Calculator, Clock, Plus, Search, Trash2, Utensils } from 'lucide-react';
import type {
  ActiveReminder,
  DiabetesEntry,
  MealContext,
  PatientProfile,
  SavedMeal,
} from '../types/diabetes';
import {
  buildBasalTitrationSummary,
  calculateActiveIob,
  BOLUS_DISCLAIMER,
  calculateBolusSuggestion,
} from '../utils/personalTools';
import { formatTime } from '../utils/ukClinical';

interface PersonalToolsPanelProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
  savedMeals: SavedMeal[];
  reminders: ActiveReminder[];
  onUpdateProfile: (next: PatientProfile) => void;
  onAddEntry: (entry: DiabetesEntry) => void;
  onSaveMeal: (meal: SavedMeal) => void;
  onDeleteMeal: (id: string) => void;
  onStartReminder: (label: string, durationMins: number, kind: ActiveReminder['kind']) => void;
  onDismissReminder: (id: string) => void;
}

export const PersonalToolsPanel: React.FC<PersonalToolsPanelProps> = ({
  entries,
  profile,
  savedMeals,
  reminders,
  onUpdateProfile,
  onAddEntry,
  onSaveMeal,
  onDeleteMeal,
  onStartReminder,
  onDismissReminder,
}) => {
  const unitPrefs = useUnitPrefs();
  const [activeTool, setActiveTool] = useState<'bolus' | 'meals' | 'basal_timers'>('bolus');

  // Bolus calculator state
  const latestBg = useMemo(
    () => entries.find((e) => typeof e.glucoseMmol === 'number')?.glucoseMmol,
    [entries]
  );
  const [bgInput, setBgInput] = useState<string>(
    latestBg !== undefined ? formatGlucose(latestBg) : formatGlucose(6.5)
  );
  const [carbsInput, setCarbsInput] = useState<string>('50');
  const [activityRedPct, setActivityRedPct] = useState<number>(0);
  const [selectedMealNote, setSelectedMealNote] = useState<string>('');
  const [bolusLoggedMsg, setBolusLoggedMsg] = useState<string | null>(null);

  const iobSummary = useMemo(
    () => calculateActiveIob(entries, profile.diaHours ?? 4.0),
    [entries, profile.diaHours]
  );

  const parsedBg = bgInput.trim() ? parseGlucoseInput(bgInput) : null;
  const bolusResult = useMemo(
    () =>
      calculateBolusSuggestion({
        currentBgMmol: parsedBg && 'mmol' in parsedBg ? parsedBg.mmol : undefined,
        carbsGrams: carbsInput ? parseFloat(carbsInput) || 0 : 0,
        icrGramsPerUnit: profile.icrGramsPerUnit,
        isfMmolPerUnit: profile.isfMmolPerUnit,
        targetBgMmol: profile.targetBgMmol ?? 6.0,
        activeIobUnits: iobSummary.totalIobUnits,
        activityReductionPct: activityRedPct,
      }),
    [bgInput, carbsInput, profile, iobSummary.totalIobUnits, activityRedPct, unitPrefs.glucose]
  );

  // Meal library state
  const [mealSearch, setMealSearch] = useState('');
  const [newMealName, setNewMealName] = useState('');
  const [newMealCat, setNewMealCat] = useState<SavedMeal['category']>('Lunch');
  const [newMealCarbs, setNewMealCarbs] = useState('');
  const [newMealFat, setNewMealFat] = useState('');
  const [newMealProtein, setNewMealProtein] = useState('');

  const filteredMeals = useMemo(() => {
    const q = mealSearch.trim().toLowerCase();
    if (!q) return savedMeals;
    return savedMeals.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.notes || '').toLowerCase().includes(q)
    );
  }, [savedMeals, mealSearch]);

  // Basal titration state
  const basalSummary = useMemo(
    () => buildBasalTitrationSummary(entries, profile),
    [entries, profile]
  );

  // Custom timer state
  const [customTimerLabel, setCustomTimerLabel] = useState('Post-meal glucose check');
  const [customTimerMins, setCustomTimerMins] = useState('120');

  const handleLogCalculatedBolus = (startTwoHourTimer: boolean) => {
    const bgVal = parsedBg && 'mmol' in parsedBg ? parsedBg.mmol : undefined;
    const carbsVal = carbsInput ? parseInt(carbsInput, 10) : undefined;
    onAddEntry({
      id: `bolus-calc-${Date.now()}`,
      timestamp: new Date().toISOString(),
      glucoseMmol: bgVal !== undefined ? (unitPrefs.glucose === 'mmol/L' ? Math.round(bgVal * 10) / 10 : bgVal) : undefined,
      bolusUnits: bolusResult.suggestedRoundedUnits > 0 ? bolusResult.suggestedRoundedUnits : undefined,
      bolusName: profile.rapidInsulin.split(' ')[0],
      carbsGrams: carbsVal && carbsVal > 0 ? carbsVal : undefined,
      mealContext: 'pre_meal',
      source: 'manual',
      deviceName: 'Bolus Calculator',
      notes: selectedMealNote
        ? `${selectedMealNote} · Bolus calc (IOB ${iobSummary.totalIobUnits}U)`
        : `Bolus calc (IOB ${iobSummary.totalIobUnits}U)`,
    });
    if (startTwoHourTimer) {
      onStartReminder('2h Post-Meal Check', 120, 'post_meal');
    }
    setBolusLoggedMsg(
      `Logged ${bolusResult.suggestedRoundedUnits.toFixed(1)}U ${profile.rapidInsulin.split(' ')[0]} + ${carbsVal ?? 0}g carbs.${startTwoHourTimer ? ' Started 2h post-meal reminder.' : ''}`
    );
  };

  const handleAddMeal = (e: React.FormEvent) => {
    e.preventDefault();
    const carbs = parseInt(newMealCarbs, 10);
    if (!newMealName.trim() || Number.isNaN(carbs) || carbs <= 0) return;
    const ctx: MealContext = newMealCat === 'Hypo Treatment' ? 'general' : 'pre_meal';
    onSaveMeal({
      id: `meal-${Date.now()}`,
      name: newMealName.trim(),
      category: newMealCat,
      carbsGrams: carbs,
      fatGrams: newMealFat ? parseInt(newMealFat, 10) : undefined,
      proteinGrams: newMealProtein ? parseInt(newMealProtein, 10) : undefined,
      defaultContext: ctx,
    });
    setNewMealName('');
    setNewMealCarbs('');
    setNewMealFat('');
    setNewMealProtein('');
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Personal Diabetes Toolkit
          </h2>
          <p className="text-xs text-slate-500">
            Bolus calculator with Insulin-on-Board, saved UK meal carb library, basal titration tracking &amp; re-test timers
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTool('bolus')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTool === 'bolus'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Bolus &amp; IOB
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('meals')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTool === 'meals'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Utensils className="h-3.5 w-3.5" />
            Meal Library ({savedMeals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('basal_timers')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTool === 'basal_timers'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Basal &amp; Timers
          </button>
        </div>
      </div>

      {/* TAB 1: BOLUS CALCULATOR + IOB */}
      {activeTool === 'bolus' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700">Current BG ({glucoseUnitLabel()})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={bgInput}
                  onChange={(e) => setBgInput(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
                />
                {parsedBg && 'error' in parsedBg && (
                  <p role="alert" className="mt-1 text-[11px] text-rose-700">
                    {parsedBg.error} No dose is suggested until this is fixed.
                  </p>
                )}
              </div>
              <div>
                <label className="block font-medium text-slate-700">Planned Carbs (g)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={carbsInput}
                  onChange={(e) => setCarbsInput(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Activity Adjustment</label>
                <select
                  value={activityRedPct}
                  onChange={(e) => setActivityRedPct(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
                >
                  <option value={0}>None (0%)</option>
                  <option value={15}>Light walk (-15%)</option>
                  <option value={25}>Moderate exercise (-25%)</option>
                  <option value={50}>Vigorous sport (-50%)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Quick-Fill Meal</label>
                <select
                  value=""
                  onChange={(e) => {
                    const m = savedMeals.find((item) => item.id === e.target.value);
                    if (m) {
                      setCarbsInput(String(m.carbsGrams));
                      setSelectedMealNote(m.name);
                    }
                  }}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
                >
                  <option value="">Choose saved meal...</option>
                  {savedMeals.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.carbsGrams}g)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Personal Ratios Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500">ICR (1U per g)</label>
                <input
                  type="number"
                  step="1"
                  min="2"
                  value={profile.icrGramsPerUnit ?? ''}
                  placeholder="Not set"
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      icrGramsPerUnit: Number(e.target.value) || undefined,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">ISF ({glucoseUnitLabel()} per 1U)</label>
                <GlucoseInput
                  ariaLabel={`Correction factor, ${glucoseUnitLabel()} per unit`}
                  mode="perUnit"
                  valueMmol={profile.isfMmolPerUnit}
                  minMmol={0.2}
                  maxMmol={25}
                  placeholder="Not set"
                  onChangeMmol={(v) => onUpdateProfile({ ...profile, isfMmolPerUnit: v })}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">Target BG ({glucoseUnitLabel()})</label>
                <GlucoseInput
                  ariaLabel={`Target blood glucose, ${glucoseUnitLabel()}`}
                  mode="level"
                  valueMmol={profile.targetBgMmol ?? 6.0}
                  minMmol={4.0}
                  maxMmol={10.0}
                  onChangeMmol={(v) => onUpdateProfile({ ...profile, targetBgMmol: v ?? 6.0 })}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500">Active DIA (hours)</label>
                <input
                  type="number"
                  step="0.5"
                  min="2"
                  max="7"
                  value={profile.diaHours ?? 4.0}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      diaHours: Number(e.target.value) || 4.0,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-slate-900"
                />
              </div>
            </div>

            {bolusLoggedMsg && (
              <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                {bolusLoggedMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleLogCalculatedBolus(false)}
                className="rounded-md bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 transition-colors"
              >
                Log {bolusResult.suggestedRoundedUnits.toFixed(1)}U Bolus Now
              </button>
              <button
                type="button"
                onClick={() => handleLogCalculatedBolus(true)}
                className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Log Bolus + Start 2h Post-Meal Timer
              </button>
            </div>
          </div>

          {/* Calculation Breakdown + IOB */}
          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4 lg:col-span-5 space-y-3 text-xs">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-2">
              <span className="font-medium text-slate-700">Suggested Bolus (0.5U step)</span>
              <span className="font-mono text-2xl font-bold text-indigo-700 tabular-nums">
                {bolusResult.suggestedRoundedUnits.toFixed(1)} U
              </span>
            </div>

            <dl className="space-y-1.5 font-mono tabular-nums text-slate-700">
              <div className="flex justify-between">
                <dt className="font-sans text-slate-600">Food / Carb Bolus</dt>
                <dd>+{bolusResult.mealBolusUnits.toFixed(2)} U</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-sans text-slate-600">BG Correction</dt>
                <dd>
                  {bolusResult.correctionBolusUnits >= 0 ? '+' : ''}
                  {bolusResult.correctionBolusUnits.toFixed(2)} U
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-sans text-slate-600">
                  Active Insulin-on-Board ({iobSummary.diaHours}h DIA)
                </dt>
                <dd className="text-teal-700">−{iobSummary.totalIobUnits.toFixed(1)} U</dd>
              </div>
              {activityRedPct > 0 && (
                <div className="flex justify-between">
                  <dt className="font-sans text-slate-600">Exercise Reduction (-{activityRedPct}%)</dt>
                  <dd>−{bolusResult.activityReductionUnits.toFixed(2)} U</dd>
                </div>
              )}
            </dl>

            {bolusResult.warning && (
              <div className="rounded border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-800">
                {bolusResult.warning}
              </div>
            )}

            <p className="text-[10px] text-slate-500">{BOLUS_DISCLAIMER}</p>

            {iobSummary.contributions.length > 0 && (
              <div className="border-t border-slate-200 pt-2">
                <div className="text-[11px] font-medium text-slate-600">
                  Recent Active Boluses Contributing to IOB:
                </div>
                <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-500">
                  {iobSummary.contributions.slice(0, 3).map((c) => (
                    <li key={c.id} className="flex justify-between">
                      <span>
                        {formatTime(c.timestamp)} ({c.minutesAgo}m ago · {c.originalUnits}U)
                      </span>
                      <span>{c.remainingUnits.toFixed(1)}U left</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="border-t border-slate-200 pt-2 text-[11px] text-slate-500">
              Reference calculation only. Always confirm insulin doses using your personal care plan.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: PERSONAL MEAL & CARB LIBRARY */}
      {activeTool === 'meals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={mealSearch}
                onChange={(e) => setMealSearch(e.target.value)}
                placeholder="Search saved meals or carb values..."
                className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddMeal}
            className="grid grid-cols-1 gap-2.5 rounded-md border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-6"
          >
            <input
              type="text"
              placeholder="Meal name (e.g. Tuna Pasta)"
              value={newMealName}
              onChange={(e) => setNewMealName(e.target.value)}
              className="sm:col-span-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900"
            />
            <select
              value={newMealCat}
              onChange={(e) => setNewMealCat(e.target.value as SavedMeal['category'])}
              className="rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
            >
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch">Lunch</option>
              <option value="Dinner">Dinner</option>
              <option value="Snack">Snack</option>
              <option value="Hypo Treatment">Hypo Treatment</option>
            </select>
            <input
              type="number"
              min="1"
              placeholder="Carbs (g)"
              value={newMealCarbs}
              onChange={(e) => setNewMealCarbs(e.target.value)}
              className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-900"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min="0"
                placeholder="Fat g"
                value={newMealFat}
                onChange={(e) => setNewMealFat(e.target.value)}
                className="w-1/2 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-slate-900"
              />
              <input
                type="number"
                min="0"
                placeholder="Prot g"
                value={newMealProtein}
                onChange={(e) => setNewMealProtein(e.target.value)}
                className="w-1/2 rounded border border-slate-200 bg-white px-2 py-1.5 font-mono text-slate-900"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Meal
            </button>
          </form>

          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2 pl-3 pr-3 font-medium">Meal / Food</th>
                  <th className="py-2 px-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium text-right">Carbs (g)</th>
                  <th className="py-2 px-3 font-medium text-right">Fat / Protein</th>
                  <th className="py-2 pl-2 pr-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMeals.map((meal) => (
                  <tr key={meal.id} className="hover:bg-slate-50/70">
                    <td className="py-2 pl-3 pr-3 font-medium text-slate-900">
                      {meal.name}
                      {meal.notes ? (
                        <span className="ml-2 font-normal text-slate-500">· {meal.notes}</span>
                      ) : null}
                    </td>
                    <td className="py-2 px-3 text-slate-600">{meal.category}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                      {meal.carbsGrams} g
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500">
                      {meal.fatGrams !== undefined || meal.proteinGrams !== undefined
                        ? `${meal.fatGrams ?? '—'}g / ${meal.proteinGrams ?? '—'}g`
                        : '—'}
                    </td>
                    <td className="py-2 pl-2 pr-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCarbsInput(String(meal.carbsGrams));
                            setSelectedMealNote(meal.name);
                            setActiveTool('bolus');
                          }}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                        >
                          Use in Bolus Calc
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMeal(meal.id)}
                          aria-label={`Delete ${meal.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BASAL TITRATION & REMINDER TIMERS */}
      {activeTool === 'basal_timers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Basal Titration Tracker */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                7-Day Basal &amp; Fasting Stability Tracker
              </h3>
              <span className="font-mono text-xs text-slate-600">
                3-day fasting avg:{' '}
                <strong>
                  {basalSummary.threeDayFastingMean !== null
                    ? formatGlucose(basalSummary.threeDayFastingMean, true)
                    : '—'}
                </strong>{' '}
                · 7-day avg:{' '}
                <strong>
                  {basalSummary.sevenDayFastingMean !== null
                    ? formatGlucose(basalSummary.sevenDayFastingMean, true)
                    : '—'}
                </strong>
              </span>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700">
              {basalSummary.statusText}
            </div>

            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2 pl-3 pr-2 font-medium">Date</th>
                    <th className="py-2 px-2 font-medium text-right">Fasting BG</th>
                    <th className="py-2 px-2 font-medium text-right">Basal Logged</th>
                    <th className="py-2 pl-2 pr-3 font-medium text-right">Nocturnal Hypos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {basalSummary.days.map((d) => (
                    <tr key={d.dateKey}>
                      <td className="py-1.5 pl-3 pr-2 text-slate-700">{d.ukDate}</td>
                      <td
                        className={`py-1.5 px-2 text-right font-semibold ${
                          d.fastingBgMmol === null
                            ? 'text-slate-400'
                            : d.fastingBgMmol < profile.fastingTargetLow
                              ? 'text-rose-700'
                              : d.fastingBgMmol <= profile.fastingTargetHigh
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                        }`}
                      >
                        {d.fastingBgMmol !== null ? formatGlucose(d.fastingBgMmol, true) : '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right text-teal-700">
                        {d.basalUnits !== null ? `${d.basalUnits.toFixed(1)} U` : '—'}
                      </td>
                      <td className="py-1.5 pl-2 pr-3 text-right">
                        {d.nocturnalHypos > 0 ? (
                          <span className="font-semibold text-rose-700">
                            {d.nocturnalHypos}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Check Reminders & Hypo Follow-up Timers */}
          <div className="space-y-3 lg:col-span-5">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Bell className="h-4 w-4 text-sky-700" />
              Check Reminders &amp; Re-Test Timers
            </h3>
            <p className="text-xs text-slate-500">
              Start an in-app countdown timer for UK hypo 15-minute re-checks, DVLA 45-minute driving waits, or 2-hour post-meal tests.
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => onStartReminder('15-Min Hypo Re-test', 15, 'hypo_retest')}
                className="rounded-md border border-rose-200 bg-rose-50/70 px-3 py-2 text-left font-medium text-rose-900 hover:bg-rose-100/70"
              >
                15m Hypo Re-test
              </button>
              <button
                type="button"
                onClick={() => onStartReminder('45-Min DVLA Driving Wait', 45, 'dvla_retest')}
                className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-left font-medium text-amber-900 hover:bg-amber-100/70"
              >
                45m DVLA Re-test
              </button>
              <button
                type="button"
                onClick={() => onStartReminder('2h Post-Meal Check', 120, 'post_meal')}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left font-medium text-slate-800 hover:bg-slate-50"
              >
                2h Post-Meal Check
              </button>
              <button
                type="button"
                onClick={() => onStartReminder('Evening Basal Reminder', 480, 'basal_dose')}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left font-medium text-slate-800 hover:bg-slate-50"
              >
                8h Basal Dose Check
              </button>
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3 text-xs">
              <input
                type="text"
                value={customTimerLabel}
                onChange={(e) => setCustomTimerLabel(e.target.value)}
                placeholder="Custom reminder label"
                className="flex-1 rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
              />
              <input
                type="number"
                min="1"
                max="1440"
                value={customTimerMins}
                onChange={(e) => setCustomTimerMins(e.target.value)}
                className="w-16 rounded border border-slate-200 px-2 py-1.5 font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  const mins = parseInt(customTimerMins, 10);
                  if (!customTimerLabel.trim() || Number.isNaN(mins) || mins <= 0) return;
                  onStartReminder(customTimerLabel.trim(), mins, 'custom');
                }}
                className="rounded bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
              >
                Start
              </button>
            </div>

            {reminders.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-2 text-xs">
                {reminders.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-1.5"
                  >
                    <span className="font-medium text-slate-800">
                      {r.label} · Due {formatTime(r.dueAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDismissReminder(r.id)}
                      className="text-slate-500 hover:text-rose-700"
                    >
                      Dismiss
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
