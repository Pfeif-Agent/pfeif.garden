// tv-elo: find your favourites among the NYT's 100 Best TV Shows of the 21st Century, one matchup at a time.
// Two destinations, Vote and Your list, switched by one control in the same spot on both.
import { useState } from 'react';
import { motion } from 'motion/react';
import { useGame, type Game } from '../../lib/tv-elo/useGame.ts';
import { Header, type Tab } from './Header.tsx';
import { VoteScreen } from './VoteScreen.tsx';
import { ListScreen } from './ListScreen.tsx';
import './tv-elo.css';

function ReadySheet({ onResults, onKeep }: { onResults: () => void; onKeep: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end justify-center">
      <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="dialog" aria-labelledby="ready-title"
        className="w-full max-w-[520px] rounded-t-[12px] bg-base-700 p-6 pb-10 text-center space-y-3">
        <h2 id="ready-title" className="text-3xl">Your top 10 is ready</h2>
        <p className="text-sm text-base-200">You can see it now, or keep voting to sharpen it.</p>
        <button onClick={onResults} className="w-full rounded-full bg-base-50 text-base-950 font-semibold py-4">See my top 10</button>
        <button onClick={onKeep} className="text-sm text-base-200 underline underline-offset-4 py-2">Keep voting</button>
      </motion.div>
    </div>
  );
}

// Shown once if a saved game couldn't be kept (see save.ts): a reset is never silent.
function Notice({ game }: { game: Game }) {
  if (!game.notice) return null;
  return (
    <div className="fixed top-[6.5rem] inset-x-0 z-30 px-3">
      <div role="status" className="mx-auto max-w-[496px] flex items-start gap-3 rounded-[8px] bg-base-700 px-4 py-3 text-sm shadow-lg">
        <span className="flex-1">{game.notice}</span>
        <button onClick={game.dismissNotice} aria-label="Dismiss" className="text-base-300">✕</button>
      </div>
    </div>
  );
}

export default function TvElo() {
  const game = useGame();
  const [tab, setTab] = useState<Tab>('vote');
  const go = (t: Tab) => { setTab(t); scrollTo(0, 0); };
  const toResults = () => { game.ackReady(); go('list'); };

  return (
    <div className="tv-elo min-h-dvh bg-base-900 text-base-50 font-sans">
      <main className="mx-auto max-w-[520px]">
        {tab === 'vote' ? <VoteScreen game={game} /> : <ListScreen game={game} />}
      </main>
      <Header game={game} tab={tab} onTab={go} />
      <Notice game={game} />
      {tab === 'vote' && game.ready && !game.readySeen && <ReadySheet onResults={toResults} onKeep={game.ackReady} />}
      {game.autoplay && (
        <button onClick={() => game.autoplay!(20)} className="fixed top-[6.5rem] left-1 z-50 rounded bg-base-700 px-2 py-1 font-mono text-[10px] text-base-300 opacity-60">
          dev: autoplay 20
        </button>
      )}
    </div>
  );
}
