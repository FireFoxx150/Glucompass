import React, { useEffect } from 'react';
import { Accessibility, Monitor, Moon, RotateCcw, Sun, X } from 'lucide-react';
import type {
  AccessibilityPrefs,
  FontScale,
  ThemeMode,
} from '../utils/accessibility';
import { getDefaultAccessibilityPrefs } from '../utils/accessibility';
import { UnitsSelector } from './UnitsSelector';

interface AccessibilityModalProps {
  prefs: AccessibilityPrefs;
  onChange: (next: AccessibilityPrefs) => void;
  onClose: () => void;
}

export const AccessibilityModal: React.FC<AccessibilityModalProps> = ({
  prefs,
  onChange,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
    { id: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
  ];

  const fontOptions: Array<{ id: FontScale; label: string; hint: string }> = [
    { id: 'standard', label: 'Standard', hint: '100%' },
    { id: 'large', label: 'Large', hint: '112%' },
    { id: 'xlarge', label: 'Extra Large', hint: '125%' },
  ];

  const toggleOption = (
    key: 'highContrast' | 'colorblindSafe' | 'enhancedFocus' | 'reducedMotion'
  ) => {
    onChange({ ...prefs, [key]: !prefs[key] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a11y-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Accessibility className="h-4 w-4 text-sky-700" />
            <div>
              <h2 id="a11y-modal-title" className="text-base font-semibold text-slate-900">
                Display Theme &amp; Accessibility Options
              </h2>
              <p className="text-xs text-slate-500">
                Saved locally on this device · GP PDF prints remain light paper format
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close display and accessibility options"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-xs">
          {/* Units */}
          <div>
            <div className="font-semibold text-slate-800">Units</div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Changes what is shown, typed and exported. Your saved readings are not altered.
            </p>
            <div className="mt-2">
              <UnitsSelector />
            </div>
          </div>

          {/* Colour Theme */}
          <div>
            <div className="font-semibold text-slate-800">Colour Theme</div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Switch between clinical daylight, low-glare dark mode, or OS system setting.
            </p>
            <div
              role="radiogroup"
              aria-label="Colour theme"
              className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-100 p-1"
            >
              {themeOptions.map((opt) => {
                const active = prefs.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange({ ...prefs, theme: opt.id })}
                    className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 font-medium transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Text Scale */}
          <div>
            <div className="font-semibold text-slate-800">Text &amp; UI Scale</div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Scales readings, tables, and controls proportionally across all views.
            </p>
            <div
              role="radiogroup"
              aria-label="Text size scale"
              className="mt-2 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-100 p-1"
            >
              {fontOptions.map((opt) => {
                const active = prefs.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChange({ ...prefs, fontScale: opt.id })}
                    className={`flex flex-col items-center justify-center rounded py-1.5 font-medium transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono text-[10px] text-slate-500">{opt.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accessibility Toggles */}
          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <div className="font-semibold text-slate-800">Visual &amp; Navigation Accessibility</div>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-slate-200 p-3 hover:bg-slate-50">
              <div>
                <div className="font-medium text-slate-900">High Contrast Mode</div>
                <div className="text-[11px] text-slate-500">
                  Increases border weight, foreground contrast, and metric legibility.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.highContrast}
                onChange={() => toggleOption('highContrast')}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-slate-200 p-3 hover:bg-slate-50">
              <div>
                <div className="font-medium text-slate-900">
                  Colorblind-Safe Glucose Palette
                </div>
                <div className="text-[11px] text-slate-500">
                  Replaces red/green range indicators with blue, amber, and vermilion tones.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.colorblindSafe}
                onChange={() => toggleOption('colorblindSafe')}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-slate-200 p-3 hover:bg-slate-50">
              <div>
                <div className="font-medium text-slate-900">
                  Enhanced Keyboard Focus Rings
                </div>
                <div className="text-[11px] text-slate-500">
                  Displays high-visibility outlines when tabbing through controls and forms.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.enhancedFocus}
                onChange={() => toggleOption('enhancedFocus')}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-slate-200 p-3 hover:bg-slate-50">
              <div>
                <div className="font-medium text-slate-900">Reduce Motion</div>
                <div className="text-[11px] text-slate-500">
                  Disables UI transitions and smooth scrolling animations.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.reducedMotion}
                onChange={() => toggleOption('reducedMotion')}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
            </label>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <button
            type="button"
            onClick={() => onChange(getDefaultAccessibilityPrefs())}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-sky-700 px-4 py-1.5 font-medium text-white hover:bg-sky-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
