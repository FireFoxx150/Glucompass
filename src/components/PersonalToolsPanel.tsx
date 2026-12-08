import React, { useMemo, useState } from 'react';
import { Bell, Clock, Plus, Search, Trash2, Utensils } from 'lucide-react';
import type { ActiveReminder, MealContext, SavedMeal } from '../types/diabetes';
import { formatTime } from '../utils/ukClinical';

interface PersonalToolsPanelProps {
  savedMeals: SavedMeal[];
  reminders: ActiveReminder[];
  onSaveMeal: (meal: SavedMeal) => void;
  onDeleteMeal: (id: string) => void;
  onStartReminder: (label: string, durationMins: number, kind: ActiveReminder['kind']) => void;
  onDismissReminder: (id: string) => void;
}

export const PersonalToolsPanel: React.FC<PersonalToolsPanelProps> = ({
  savedMeals,
  reminders,
  onSaveMeal,
  onDeleteMeal,
  onStartReminder,
  onDismissReminder,
}) => {
  const [activeTool, setActiveTool] = useState<'meals' | 'timers'>('meals');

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

  // Custom timer state
  const [customTimerLabel, setCustomTimerLabel] = useState('Post-meal glucose check');
  const [customTimerMins, setCustomTimerMins] = useState('120');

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
            Saved UK meal carb library &amp; re-test timers
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1">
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
            onClick={() => setActiveTool('timers')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTool === 'timers'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Re-test Timers
          </button>
        </div>
      </div>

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

      {/* TAB 2: REMINDER TIMERS */}
      {activeTool === 'timers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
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
