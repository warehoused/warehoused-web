import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

/** Average milliseconds between frames above which drawing gets in the way of everything else. */
const SLOW = 120;
/** A computer that draws a frame in this time can draw freely again. */
const QUICK = 30;
const SAMPLES = 8;

/**
 * Without a graphics card one frame of a full building can take a second, and drawing without
 * a break leaves no time for clicks. Then this draws one frame, waits until it is on screen,
 * and rests as long as it took before the next.
 */
export function Pace() {
  const { gl, frameloop, setFrameloop, advance, clock } = useThree(), gaps = useRef<number[]>([]), last = useRef(0);

  useFrame(() => {
    if (frameloop !== 'always') return;
    const now = performance.now(), gap = now - last.current;
    last.current = now;
    // A very long gap means the tab was hidden, not that drawing is slow.
    if (gap > 5000) { gaps.current = []; return; }
    gaps.current.push(gap);
    if (gaps.current.length < SAMPLES) return;
    const average = gaps.current.reduce((a, b) => a + b, 0) / SAMPLES;
    gaps.current = [];
    if (average > SLOW) setFrameloop('never');
  });

  useEffect(() => {
    if (frameloop !== 'never') return;
    const context = gl.getContext() as WebGL2RenderingContext;
    let timer: ReturnType<typeof setTimeout>, quick = 0, from = performance.now();
    const start = clock.elapsedTime, base = from;
    const draw = () => {
      if (document.hidden) { timer = setTimeout(draw, 500); return; }
      from = performance.now();
      advance(start + (from - base) / 1000);
      const drawn = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
      const wait = () => {
        if (drawn && !context.isContextLost() && context.getSyncParameter(drawn, context.SYNC_STATUS) !== context.SIGNALED) { timer = setTimeout(wait, 8); return; }
        context.deleteSync(drawn);
        const cost = performance.now() - from;
        quick = cost < QUICK ? quick + 1 : 0;
        if (quick >= SAMPLES) { last.current = performance.now(); setFrameloop('always'); return; }
        timer = setTimeout(draw, Math.min(1500, Math.max(16, cost)));
      };
      timer = setTimeout(wait, 0);
    };
    draw();
    return () => clearTimeout(timer);
  }, [frameloop, gl, advance, clock, setFrameloop]);
  return null;
}
