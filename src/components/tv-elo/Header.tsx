// The one navigation element, in the same spot on both screens: breadcrumb, Vote | Your list, and progress.
import type { Game } from '../../lib/tv-elo/useGame.ts';

export type Tab = 'vote' | 'list';

export function Header({ game, tab, onTab }: { game: Game; tab: Tab; onTab: (t: Tab) => void }) {
  const seg = (t: Tab, label: string, badge = false) => (
    <button
      onClick={() => onTab(t)}
      aria-pressed={tab === t}
      className={`flex-1 rounded-full py-2.5 text-sm font-semibold transition-colors ${tab === t ? 'bg-base-50 text-base-950' : 'text-base-200'}`}
    >
      {label}
      {badge && <span className="ml-1.5 rounded-full bg-warm-400 text-base-950 px-1.5 py-0.5 text-[10px] font-bold align-middle">Top 10 ✓</span>}
    </button>
  );
  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-base-900/90 backdrop-blur">
      <div className="mx-auto max-w-[520px] px-3 pt-1.5 pb-2">
        <nav aria-label="Breadcrumb" className="flex gap-1.5 pb-1.5 font-mono text-[11px] tracking-wide text-base-300">
          <a href="/" className="no-underline">pfeif.garden</a>
          <span aria-hidden="true">/</span>
          <a href="/lab" className="no-underline">lab</a>
        </nav>
        <div className="flex items-center gap-2">
          <div className="flex flex-1 rounded-full bg-base-700 p-1">
            {seg('vote', 'Vote')}
            {seg('list', 'Your list', game.ready)}
          </div>
          {/* Whole-list confidence; green once the top 10 is ready (the Reveal is unlocked). */}
          <span
            role="status"
            aria-label={`Your list is ${Math.round(game.progress * 100)}% settled${game.ready ? '; your top 10 is ready' : ''}`}
            className={`shrink-0 rounded-full px-3 py-2.5 font-mono text-xs font-bold tabular-nums transition-colors ${game.ready ? 'bg-emerald-500 text-base-950' : 'bg-warm-400 text-base-950'}`}
          >
            {Math.round(game.progress * 100)}%
          </span>
        </div>
      </div>
    </header>
  );
}

// Space the fixed header takes at the top of each screen.
export const HEADER_PAD = 'pt-[6.25rem]';
