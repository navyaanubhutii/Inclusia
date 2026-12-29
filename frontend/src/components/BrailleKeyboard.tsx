import React from 'react';

interface BrailleKeyboardProps {
  activeKeys: Set<string>;
  onKeyToggle?: (key: string) => void;
  onCommit?: () => void;
}

export const BrailleKeyboard: React.FC<BrailleKeyboardProps> = ({
  activeKeys,
  onKeyToggle,
  onCommit,
}) => {
  // Left hand: Dot 3 (S), Dot 2 (D), Dot 1 (F)
  const leftHandKeys = [
    { key: 's', dot: 3, finger: 'Ring', label: 'Dot 3 (S - Ring Finger)' },
    { key: 'd', dot: 2, finger: 'Middle', label: 'Dot 2 (D - Middle Finger)' },
    { key: 'f', dot: 1, finger: 'Index', label: 'Dot 1 (F - Index Finger)' },
  ];

  // Right hand: Dot 4 (J), Dot 5 (K), Dot 6 (L)
  const rightHandKeys = [
    { key: 'j', dot: 4, finger: 'Index', label: 'Dot 4 (J - Index Finger)' },
    { key: 'k', dot: 5, finger: 'Middle', label: 'Dot 5 (K - Middle Finger)' },
    { key: 'l', dot: 6, finger: 'Ring', label: 'Dot 6 (L - Ring Finger)' },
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
            Focus Braille keyboard input to type with S, D, F, J, K and L, or use the keys below.
          </p>
        </div>
        <span className="text-xs font-mono px-2 py-0.5 bg-indigo-950 text-indigo-300 border border-indigo-800 rounded">
          Grade 1 UEB
        </span>
      </div>

      {/* 6-dot physical Perkins layout */}
      <div className="flex flex-wrap sm:flex-nowrap justify-center items-center gap-2 sm:gap-6 py-4">
        {/* Left hand: Dots 3, 2, 1 */}
        <div className="flex gap-1 sm:gap-3">
          {leftHandKeys.map(({ key, dot, finger, label }) => {
            const isActive = activeKeys.has(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onKeyToggle?.(key)}
                className={`w-10 h-20 sm:w-16 sm:h-28 rounded-xl font-bold flex flex-col items-center justify-between p-2 sm:p-3 transition-all cursor-pointer ${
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
                <div className="text-center">
                  <span className="font-mono text-sm uppercase block">{key}</span>
                  <span className="text-[10px] text-ink-500 hidden sm:block">{finger}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Center: Space Key / Commit Chord */}
        <div className="order-last basis-full sm:order-none sm:basis-auto px-2 sm:px-4 flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={onCommit}
            className="w-16 sm:w-24 h-12 sm:h-16 bg-ink-800 hover:bg-indigo-700 border border-ink-700 hover:border-indigo-400 text-ink-200 hover:text-white rounded-xl flex flex-col items-center justify-center font-mono text-xs uppercase transition-all cursor-pointer shadow"
            aria-label="Commit Chord or Space"
          >
            <span>Space</span>
            <span className="text-[10px] text-ink-400 font-normal">Commit</span>
          </button>
        </div>

        {/* Right hand: Dots 4, 5, 6 */}
        <div className="flex gap-1 sm:gap-3">
          {rightHandKeys.map(({ key, dot, finger, label }) => {
            const isActive = activeKeys.has(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onKeyToggle?.(key)}
                className={`w-10 h-20 sm:w-16 sm:h-28 rounded-xl font-bold flex flex-col items-center justify-between p-2 sm:p-3 transition-all cursor-pointer ${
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
                <div className="text-center">
                  <span className="font-mono text-sm uppercase block">{key}</span>
                  <span className="text-[10px] text-ink-500 hidden sm:block">{finger}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Keyboard Reference Card */}
      <div className="mt-4 pt-4 border-t border-ink-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-ink-300 mb-2">
          Perkins Keyboard Reference
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-ink-400">
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-indigo-300 px-1.5 py-0.5 rounded">S</kbd>
            <span>Dot 3 (Left Ring)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-indigo-300 px-1.5 py-0.5 rounded">D</kbd>
            <span>Dot 2 (Left Mid)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-indigo-300 px-1.5 py-0.5 rounded">F</kbd>
            <span>Dot 1 (Left Index)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-teal-300 px-1.5 py-0.5 rounded">J</kbd>
            <span>Dot 4 (Right Index)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-teal-300 px-1.5 py-0.5 rounded">K</kbd>
            <span>Dot 5 (Right Mid)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-teal-300 px-1.5 py-0.5 rounded">L</kbd>
            <span>Dot 6 (Right Ring)</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-white px-1.5 py-0.5 rounded">Space</kbd>
            <span>Commit chord / Word gap</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-white px-1.5 py-0.5 rounded">Enter</kbd>
            <span>Read all text aloud</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-white px-1.5 py-0.5 rounded">Backspace</kbd>
            <span>Delete last character</span>
          </div>
          <div className="flex items-center justify-between p-1.5 bg-ink-950 rounded border border-ink-800">
            <kbd className="font-mono bg-ink-800 text-amber-300 px-1.5 py-0.5 rounded">Alt + A</kbd>
            <span>Toggle Audio Mode</span>
          </div>
        </div>
      </div>
    </div>
  );
};
