import React, { useEffect, useRef, useState } from 'react';
import { Download, Ruler } from 'lucide-react';
import {
  paintAnimeCasual2DPortrait,
  paintAnimeCasual2DReferenceSheet,
  paintAnimeFaceOnly2DStudy,
} from '../engine/animeCasual2dPainter';

interface AnimeCasual2DCanvasProps {
  mode: 'faceOnly' | 'turnaround' | 'portrait';
}

export const AnimeCasual2DCanvas: React.FC<AnimeCasual2DCanvasProps> = ({ mode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showGuides, setShowGuides] = useState(mode === 'turnaround');

  useEffect(() => {
    setShowGuides(mode === 'turnaround');
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (mode === 'faceOnly') {
      paintAnimeFaceOnly2DStudy(canvas, showGuides);
    } else if (mode === 'turnaround') {
      paintAnimeCasual2DReferenceSheet(canvas, showGuides);
    } else {
      paintAnimeCasual2DPortrait(canvas);
    }
  }, [mode, showGuides]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download =
      mode === 'faceOnly'
        ? 'anime_rosto_planar_pescoco_2d.png'
        : mode === 'turnaround'
          ? 'anime_casual_moletom_turnaround_2d.png'
          : 'anime_casual_moletom_rosto_2d.png';
    a.click();
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[10px] font-medium text-sky-200/80">
          Pintado direto em Canvas 2D (código puro)
        </span>
        <div className="flex items-center gap-1">
          {(mode === 'turnaround' || mode === 'faceOnly') && (
            <button
              type="button"
              onClick={() => setShowGuides((v) => !v)}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                showGuides
                  ? 'bg-sky-600/80 text-white'
                  : 'bg-white/10 text-slate-300 hover:bg-white/15'
              }`}
            >
              <Ruler className="w-3 h-3" />
              {mode === 'faceOnly' ? 'Planos' : 'Guias'}
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 text-[10px] font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            PNG
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="w-full max-h-[380px] h-auto block rounded-lg object-contain mx-auto bg-[#0d1f30]"
      />
    </div>
  );
};
