// Your list: the whole pool in your current order. Once the game is Ready, the Reveal (your top 10 as a poster
// wall, compared with the NYT's ranks) sits on top and the full list follows as its own section.
import { useState } from 'react';
import { byRank, type Game, type Row } from '../../lib/tv-elo/useGame.ts';
import { poster } from '../../lib/tv-elo/posters.ts';
import { HEADER_PAD } from './Header.tsx';

const NYT_URL = 'https://www.nytimes.com/interactive/2026/arts/television/best-tv-shows-21st-century.html';
const likely = (r: Row) => (r.lo === r.hi ? `likely #${r.lo}` : `likely #${r.lo}–#${r.hi}`);

// How sure the game is of this show's place: a small bar, full when it's pinned to one spot.
function Sure({ row, className = '' }: { row: Row; className?: string }) {
  return (
    <span className={`inline-block h-1 w-10 rounded-full bg-base-500 overflow-hidden align-middle ${className}`} role="img" aria-label={`${Math.round(row.conf * 100)}% sure of its place`}>
      <span className="block h-full bg-base-100" style={{ width: `${Math.round(row.conf * 100)}%` }} />
    </span>
  );
}

// Pools of 12 or fewer reveal the whole ranked pool; otherwise the top 10.
const small = (game: Game) => game.pool.length <= 12;

function Reveal({ game }: { game: Game }) {
  const first = game.rows[0];
  const rows = small(game) ? game.rows : game.rows.slice(0, 10);
  return (
    <section>
      <div className="p-4 text-center space-y-1">
        <h1 className="text-4xl">{small(game) ? 'Your ranking' : 'Your top 10'}</h1>
        {first && <p className="text-sm text-base-200">Your #1, <b className="text-base-50">{first.show.title}</b>, was the NYT’s #{first.rank}.</p>}
      </div>
      <ol className="[display:grid] grid-cols-2 gap-2 px-3 pb-6">
        {rows.map((row, i) => (
          <li key={row.rank} className="relative rounded-[8px] overflow-hidden bg-base-800">
            <img src={poster(row.rank)} alt={row.show.title} className="w-full aspect-[2/3] object-cover" />
            <span className="absolute top-1.5 left-1.5 size-9 flex items-center justify-center rounded-full bg-warm-400 text-base-950 font-display text-xl font-extrabold">{i + 1}</span>
            <span className="absolute top-1.5 right-1.5 rounded-[4px] bg-black/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">NYT #{row.rank}</span>
            <span className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-center gap-1.5 rounded-[4px] bg-black/70 px-1.5 py-1 font-mono text-[10px]">{likely(row)} <Sure row={row} /></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function WholeList({ game, title }: { game: Game; title: string }) {
  return (
    <section className="bg-base-800 rounded-t-[12px] pt-4">
      <div className="flex items-baseline justify-between px-4 pb-2">
        <h2 className="text-2xl">{title}</h2>
        <span className="font-mono text-[11px] text-base-300">{game.votes.length} votes · {game.pool.length} shows</span>
      </div>
      <ol>
        {game.rows.map((row, i) => (
          <li key={row.rank} className="flex items-center gap-3 px-4 py-2 border-t border-base-700">
            <span className="w-6 text-right font-display text-lg font-bold tabular-nums">{i + 1}</span>
            <img src={poster(row.rank, 'w92')} alt="" className="w-9 aspect-[2/3] rounded-[4px] object-cover bg-base-700" />
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg leading-tight truncate">{row.show.title}</div>
              <div className="flex items-center gap-2 font-mono text-[10px] text-base-300 tabular-nums">{likely(row)} <Sure row={row} /></div>
            </div>
            <span className="rounded-[4px] bg-base-700 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">NYT #{row.rank}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Housekeeping({ game }: { game: Game }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="space-y-4 px-4 pt-4 pb-6">
      <div className="rounded-[8px] bg-base-700">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex justify-between px-4 py-3 text-sm">
          <span>Shows you haven’t seen ({game.removed.length})</span><span aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
        {open && (
          <ul className="px-4 pb-3 space-y-2">
            {game.removed.map((r) => (
              <li key={r} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-base-100">{byRank.get(r)!.title}</span>
                <button onClick={() => game.restore(r)} className="shrink-0 text-xs rounded-full border border-base-500 px-3 py-1">Restore</button>
              </li>
            ))}
            {!game.removed.length && <li className="text-xs text-base-300">None</li>}
          </ul>
        )}
      </div>
      <button
        onClick={() => (confirm ? (game.reset(), setConfirm(false)) : setConfirm(true))}
        className={`block mx-auto text-xs underline underline-offset-4 ${confirm ? 'text-warm-600' : 'text-base-300'}`}
      >
        {confirm ? 'Tap again to erase your votes and start over' : 'Start over'}
      </button>
    </div>
  );
}

// TMDB's terms require its logo (less prominent than the site's branding) and this exact notice.
function Credits() {
  return (
    <footer className="px-4 pt-2 pb-12 text-center space-y-3 text-[11px] text-base-300">
      <p>
        The list: <a href={NYT_URL} className="underline underline-offset-2">The 100 Best TV Shows of the 21st Century</a>, The New York Times.
      </p>
      <a href="https://www.themoviedb.org" className="inline-block" aria-label="TMDB">
        <img src="/tv-elo/tmdb-logo.svg" alt="TMDB" className="h-3 w-auto" />
      </a>
      <p>This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.</p>
    </footer>
  );
}

// Before Ready: the ranked list so far. Once Ready: the Reveal on top, then the whole list as its own section.
export function ListScreen({ game }: { game: Game }) {
  return (
    <div className={`min-h-dvh ${HEADER_PAD}`}>
      {game.ready ? (
        <>
          <Reveal game={game} />
          {!small(game) && <WholeList game={game} title="Your whole list" />}
        </>
      ) : (
        <>
          <p className="px-4 py-4 text-sm text-base-200">Your top 10 unlocks as you vote. Every show needs a few matchups before its place is clear.</p>
          <WholeList game={game} title="Your list so far" />
        </>
      )}
      <div className="bg-base-800">
        <Housekeeping game={game} />
        <Credits />
      </div>
    </div>
  );
}
