// The matchup screen: two cards with "haven't seen" on each, big vote buttons named for each show at the bottom
// (the thumb lives there), a small skip link, and swiping — the picked card flies off its own side.
// Never show the NYT rank here: knowing the critics' rank sways the pick.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react';
import { byRank, type Game } from '../../lib/tv-elo/useGame.ts';
import type { Side } from '../../lib/tv-elo/game.ts';
import { CARD_SIZES, poster, posterSrcSet, preload } from '../../lib/tv-elo/posters.ts';
import { HEADER_PAD } from './Header.tsx';

const YELLOW = '#f5c200', NEAR_WHITE = '#eeeef6'; // --color-warm-400, --color-base-50 (motion animates literal colours)

function Card({ rank, onUnseen, glow, x, rotate, fade }: { rank: number; onUnseen: () => void; glow: MotionValue<number>; x: MotionValue<number>; rotate: MotionValue<number>; fade: MotionValue<number> }) {
  const show = byRank.get(rank)!;
  return (
    <motion.div style={{ opacity: fade }} className="flex-1 min-w-0 max-w-[240px] max-h-full flex">
      <motion.div
        style={{ x, rotate }}
        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="relative flex-1 min-w-0 aspect-[2/3] max-h-full rounded-[8px] overflow-hidden bg-base-800 shadow-xl"
      >
        <img src={poster(rank)} srcSet={posterSrcSet(rank)} sizes={CARD_SIZES} alt={show.title} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-x-0 bottom-0 p-2 pt-8 bg-gradient-to-t from-black/85 font-mono text-[11px] text-base-100 tabular-nums">
          {show.years}
        </div>
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onUnseen}
          className="absolute z-10 top-2 right-2 rounded-full bg-black/70 backdrop-blur px-3.5 py-2 text-sm font-medium leading-none"
        >
          Haven’t seen
        </button>
        {/* Overlays must not take taps, or they swallow "Haven't seen". */}
        <motion.div style={{ opacity: glow }} className="pointer-events-none absolute inset-0 rounded-[8px] border-4 border-warm-400 bg-warm-400/15" />
      </motion.div>
    </motion.div>
  );
}

function Done({ game }: { game: Game }) {
  return (
    <div className="h-dvh flex items-center justify-center text-center p-8">
      <div>
        <p className="text-lg mb-4">Fewer than two shows left in your pool.</p>
        <button className="rounded-full bg-base-50 text-base-950 font-semibold px-5 py-2" onClick={game.reset}>Start over</button>
      </div>
    </div>
  );
}

export function VoteScreen({ game }: { game: Game }) {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [flash, setFlash] = useState<Side | null>(null);
  // One pan offset; the left card follows it only leftward, the right card only rightward.
  const x = useMotionValue(0);
  const cardX = [useTransform(x, (v) => Math.min(0, v)), useTransform(x, (v) => Math.max(0, v))];
  const cardRot = [useTransform(x, [-300, 0], [-12, 0], { clamp: true }), useTransform(x, [0, 300], [0, 12], { clamp: true })];
  // The card being swiped away from (the loser) fades as the winner leaves.
  const fades = [useTransform(x, [0, 250], [1, 0.1], { clamp: true }), useTransform(x, [-250, 0], [0.1, 1], { clamp: true })];
  const glows = [useTransform(x, [-120, -20], [1, 0]), useTransform(x, [20, 120], [0, 1])];
  const busy = useRef(false);

  // Once this pair is on screen, warm the cache for either possible next pair.
  useEffect(() => {
    if (!game.pair) return;
    const t = setTimeout(() => preload(game.upcoming()), 300);
    return () => clearTimeout(t);
  }, [game.pairId]);

  if (!game.pair) return <Done game={game} />;
  const pair = game.pair;

  // The winner flies off its own side of the screen, then the next pair comes in.
  const vote = async (side: Side) => {
    if (busy.current) return; busy.current = true;
    setFlash(side);
    await animate(x, side === 0 ? -window.innerWidth : window.innerWidth, { duration: 0.25, ease: 'easeIn' });
    game.pick(side); setFlash(null); x.set(0); busy.current = false;
  };
  const unseen = (side: Side) => {
    const title = byRank.get(pair[side])!.title;
    game.unseen(side);
    const id = Date.now();
    setToast({ id, text: `${title} won’t show up in your rankings anymore` });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2600);
  };

  return (
    <div className={`h-dvh flex flex-col px-3 ${HEADER_PAD} pb-6 gap-3 overflow-x-clip`}>
      <motion.div
        onPan={(_, { offset }) => { if (!busy.current) x.set(offset.x); }}
        onPanEnd={(_, { offset, velocity }) => {
          if (busy.current) return;
          if (offset.x < -90 || velocity.x < -500) vote(0);
          else if (offset.x > 90 || velocity.x > 500) vote(1);
          else animate(x, 0, { type: 'spring', stiffness: 500, damping: 35 });
        }}
        className="flex-1 min-h-0 flex items-center justify-center gap-3 touch-none cursor-grab active:cursor-grabbing"
      >
        {pair.map((rank, i) => (
          <Card key={`${rank}-${game.pairId}`} rank={rank} onUnseen={() => unseen(i as Side)} glow={glows[i]} x={cardX[i]} rotate={cardRot[i]} fade={fades[i]} />
        ))}
      </motion.div>

      <div className="relative">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              role="status"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="absolute bottom-full mb-2 inset-x-0 mx-auto w-fit max-w-full rounded-[8px] bg-base-50 text-base-950 text-xs px-3 py-2 shadow-lg text-center"
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
        <button onClick={game.skip} className="block mx-auto mb-4 py-2 text-xs text-base-300 underline underline-offset-4">
          Skip matchup
        </button>
        <div className="flex gap-3">
          {pair.map((rank, i) => (
            <motion.button
              key={i}
              onClick={() => vote(i as Side)}
              animate={{ scale: flash === i ? 0.96 : 1, backgroundColor: flash === i ? YELLOW : NEAR_WHITE }}
              transition={{ duration: 0.12 }}
              className="flex-1 basis-0 min-w-0 min-h-16 rounded-full px-4 py-3 text-base-950 font-display font-semibold text-lg leading-tight text-balance"
            >
              {byRank.get(rank)!.title}
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}
