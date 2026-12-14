import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronsDown,
  Layers,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { INPUT } from '@tetris-arena/engine';

interface TouchControlsProps {
  onHoldStart: (bit: number) => void;
  onHoldEnd: (bit: number) => void;
  onTap: (bit: number) => void;
}

export function TouchControls({
  onHoldStart,
  onHoldEnd,
  onTap,
}: TouchControlsProps) {
  const holdButtonProps = (bit: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onHoldStart(bit);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onHoldEnd(bit);
    },
    onPointerLeave: () => onHoldEnd(bit),
    onPointerCancel: () => onHoldEnd(bit),
  });

  const tapButtonProps = (bit: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onTap(bit);
    },
  });

  const baseBtn =
    'flex h-12 w-12 items-center justify-center rounded-md border border-[#00F0FF]/35 bg-[#0A0E1A] text-[#00F0FF] active:scale-95 active:bg-[#00F0FF]/20 touch-none select-none';

  return (
    <div className="mt-4 flex w-full max-w-md items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#090B12]/90 px-4 py-3 lg:hidden">
      {/* Left Cluster: Movement + Soft Drop */}
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Move Left" className={baseBtn} {...holdButtonProps(INPUT.LEFT)}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Soft Drop" className={baseBtn} {...holdButtonProps(INPUT.SOFT_DROP)}>
          <ArrowDown className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Move Right" className={baseBtn} {...holdButtonProps(INPUT.RIGHT)}>
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>

      {/* Right Cluster: Hold, Rotate CCW/CW, Hard Drop */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Hold Piece"
          className="flex h-12 w-12 items-center justify-center rounded-md border border-[#B026FF]/45 bg-[#0A0E1A] text-[#B026FF] active:scale-95 active:bg-[#B026FF]/20 touch-none select-none"
          {...tapButtonProps(INPUT.HOLD)}
        >
          <Layers className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Rotate Counter-Clockwise" className={baseBtn} {...tapButtonProps(INPUT.ROTATE_CCW)}>
          <RotateCcw className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Rotate Clockwise" className={baseBtn} {...tapButtonProps(INPUT.ROTATE_CW)}>
          <RotateCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Hard Drop"
          className="flex h-12 w-12 items-center justify-center rounded-md border border-[#FF006E]/55 bg-[#FF006E]/15 text-[#FF006E] active:scale-95 active:bg-[#FF006E]/30 touch-none select-none"
          {...tapButtonProps(INPUT.HARD_DROP)}
        >
          <ChevronsDown className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}