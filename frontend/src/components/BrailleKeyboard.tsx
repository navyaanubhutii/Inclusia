import React from 'react';

interface BrailleKeyboardProps {
  activeKeys: Set<string>;
  onKeyToggle?: (key: string) => void;
}

export const BrailleKeyboard: React.FC<BrailleKeyboardProps> = ({ activeKeys, onKeyToggle }) => {
  const leftHandKeys = [
    { key: 'f', dot: 3, label: 'Dot 3 (F)' },
    { key: 'd', dot: 2, label: 'Dot 2 (D)' },
    { key: 's', dot: 1, label: 'Dot 1 (S)' },
  ];

  const rightHandKeys = [
    { key: 'j', dot: 4, label: 'Dot 4 (J)' },
    { key: 'k', dot: 5, label: 'Dot 5 (K)' },
    { key: 'l', dot: 6, label: 'Dot 6 (L)' },
  ];

  return (
    <div
      className="p-6 bg-ink-900 border-2 border-indigo-500/40 rounded-2xl shadow-inclusia"
      role="region"
      aria-label="Virtual Perkins Braille Keyboard Emulator"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-ink-800">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-400">
            Perkins 6-Dot Braille Emulator
          </h3>
          <p className="text-xs text-ink-400 mt-0.5">
            Press and release chords simultaneously on your physical keyboard (S D F & J K L) or click below.
          </p>
        </div>
        <span className="text-xs font-mono px-2 py-0.5 bg-indigo-950 text-indigo-300 border border-indigo-800 rounded">
          Grade 1 UEB
        </span>
      </div>

      {/* 6-dot physical Perkins layout */}
      <div className="flex justify-center items-center gap-3 sm:gap-6 py-4">
        {/* Left hand: Dots 3, 2, 1 */}
        <div className="flex gap-2 sm:gap-3">
          {leftHandKeys.map(({ key, dot, label }) => {
            const isActive = activeKeys.has(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onKeyToggle?.(key)}
                className={`w-12 h-20 sm:w-16 sm:h-28 rounded-xl font-bold flex flex-col items-center justify-between p-2 sm:p-3 transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/50 scale-95 border-2 border-white'
                    : 'bg-ink-800 text-ink-300 border border-ink-700 hover:border-indigo-400 hover:text-white'
                }`}
                aria-pressed={isActive}
                aria-label={label}
              >
                <span className="text-xs font-mono opacity-60">.{dot}</span>
                <span
                  className={`w-4 h-4 sm:w-6 sm:h-6 rounded-full border-2 ${
                    isActive ? 'bg-white border-white' : 'border-ink-600'
                  }`}
                />
                <span className="font-mono text-sm uppercase">{key}</span>
              </button>
            );
          })}
        </div>

        {/* Center divider: Space key emulator */}
        <div className="px-2 sm:px-4 flex flex-col items-center justify-center">
          <div className="w-1 h-16 bg-ink-800 rounded-full" />
          <span className="text-[10px] font-mono text-ink-500 mt-2 uppercase tracking-widest">
            Space
          </span>
        </div>

        {/* Right hand: Dots 4, 5, 6 */}
        <div className="flex gap-2 sm:gap-3">
          {rightHandKeys.map(({ key, dot, label }) => {
            const isActive = activeKeys.has(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onKeyToggle?.(key)}
                className={`w-12 h-20 sm:w-16 sm:h-28 rounded-xl font-bold flex flex-col items-center justify-between p-2 sm:p-3 transition-all ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-lg shadow-teal-600/50 scale-95 border-2 border-white'
                    : 'bg-ink-800 text-ink-300 border border-ink-700 hover:border-teal-400 hover:text-white'
                }`}
                aria-pressed={isActive}
                aria-label={label}
              >
                <span className="text-xs font-mono opacity-60">.{dot}</span>
                <span
                  className={`w-4 h-4 sm:w-6 sm:h-6 rounded-full border-2 ${
                    isActive ? 'bg-white border-white' : 'border-ink-600'
                  }`}
                />
                <span className="font-mono text-sm uppercase">{key}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-ink-800 flex flex-wrap items-center justify-between text-xs text-ink-400 gap-2">
        <div>
          Key chords: <kbd className="font-mono bg-ink-800 px-1.5 py-0.5 rounded text-ink-200">Space</kbd> for word gap, <kbd className="font-mono bg-ink-800 px-1.5 py-0.5 rounded text-ink-200">Backspace</kbd> to delete, <kbd className="font-mono bg-ink-800 px-1.5 py-0.5 rounded text-ink-200">Enter</kbd> to speak line.
        </div>
        <div className="text-indigo-400 font-semibold">
          No hardware Braille display required
        </div>
      </div>
    </div>
  );
};
