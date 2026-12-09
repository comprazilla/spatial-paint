import React, { useEffect, useRef } from 'react';

export interface FpsCounterBadgeProps {
  darkBg?: boolean;
}

/**
 * Contador de FPS leve (zero re-render React por frame) posicionado no canto inferior direito.
 * Atualiza o texto diretamente via ref a cada ~300ms usando a cadência real do requestAnimationFrame.
 */
export const FpsCounterBadge: React.FC<FpsCounterBadgeProps> = ({ darkBg = false }) => {
  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);
  const msSpanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastSampleMs = performance.now();
    let lastFrameMs = lastSampleMs;
    let worstDt = 0;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = now - lastFrameMs;
      lastFrameMs = now;
      if (dt > worstDt) worstDt = dt;
      frames++;

      const elapsed = now - lastSampleMs;
      if (elapsed >= 320) {
        const fps = Math.min(240, Math.round((frames * 1000) / elapsed));
        const avgMs = Math.round(elapsed / Math.max(1, frames));

        const fpsEl = fpsSpanRef.current;
        if (fpsEl) {
          fpsEl.textContent = `${fps} FPS`;
          if (fps >= 50) {
            fpsEl.style.color = darkBg ? '#34d399' : '#059669';
          } else if (fps >= 30) {
            fpsEl.style.color = darkBg ? '#fbbf24' : '#d97706';
          } else {
            fpsEl.style.color = darkBg ? '#fb7185' : '#e11d48';
          }
        }
        const msEl = msSpanRef.current;
        if (msEl) {
          msEl.textContent = `${avgMs}ms`;
        }

        frames = 0;
        worstDt = 0;
        lastSampleMs = now;
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [darkBg]);

  return (
    <div
      aria-label="Taxa de quadros por segundo"
      className={`fixed bottom-3 right-3 z-40 pointer-events-none select-none inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold shadow-sm ${
        darkBg
          ? 'bg-[#0f1726]/92 border-slate-700/80 text-slate-300'
          : 'bg-white/92 border-slate-300/90 text-slate-600'
      }`}
    >
      <span ref={fpsSpanRef} className="tabular-nums">
        -- FPS
      </span>
      <span className="opacity-40">·</span>
      <span ref={msSpanRef} className="tabular-nums text-[10px] opacity-80">
        --ms
      </span>
    </div>
  );
};
