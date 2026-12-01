import { Eye, Hand, Pause, Play, RotateCcw } from 'lucide-react';
import type { CameraFocusId, HandPoseState, HandPresetId } from '../engine/types';

interface HandControlsPanelProps {
  handPose: HandPoseState;
  cameraFocus: CameraFocusId;
  onSelectPreset: (preset: Exclude<HandPresetId, 'personalizada'>) => void;
  onChangeField: (
    field: Exclude<keyof HandPoseState, 'preset' | 'animate'>,
    value: number
  ) => void;
  onToggleAnimate: () => void;
  onResetHand: () => void;
  onFocusCamera: (focus: CameraFocusId, viewAngle?: 'dorsal' | 'palmar') => void;
}

const HAND_PRESET_BUTTONS: Array<{
  id: Exclude<HandPresetId, 'personalizada'>;
  label: string;
}> = [
  { id: 'relaxada', label: 'Relaxada' },
  { id: 'aberta', label: 'Aberta' },
  { id: 'punho', label: 'Punho' },
  { id: 'apontar', label: 'Apontar' },
  { id: 'pinca', label: 'Pinça' },
];

const FINGER_SLIDERS: Array<{
  key: 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
  label: string;
}> = [
  { key: 'thumb', label: 'Polegar' },
  { key: 'index', label: 'Indicador' },
  { key: 'middle', label: 'Médio' },
  { key: 'ring', label: 'Anelar' },
  { key: 'pinky', label: 'Mínimo' },
];

export function HandControlsPanel({
  handPose,
  cameraFocus,
  onSelectPreset,
  onChangeField,
  onToggleAnimate,
  onResetHand,
  onFocusCamera,
}: HandControlsPanelProps) {
  const isHandFocused = cameraFocus === 'handL' || cameraFocus === 'handR';

  return (
    <div className="space-y-2.5">
      {/* Focus shortcuts */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Foco de Inspeção
          </span>
          <Eye className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => onFocusCamera('body')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'body'
                ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Corpo
          </button>
          <button
            type="button"
            onClick={() => onFocusCamera('handL', 'dorsal')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'handL'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Mão Esq.
          </button>
          <button
            type="button"
            onClick={() => onFocusCamera('handR', 'dorsal')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'handR'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Mão Dir.
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 mt-1">
          <button
            type="button"
            onClick={() => onFocusCamera('knees')}
            className={`py-1 px-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'knees'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Foco Joelhos
          </button>
          <button
            type="button"
            onClick={() => onFocusCamera('feet')}
            className={`py-1 px-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'feet'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Foco Pés / Dedos
          </button>
        </div>

        {isHandFocused && (
          <div className="grid grid-cols-2 gap-1 mt-1">
            <button
              type="button"
              onClick={() => onFocusCamera(cameraFocus, 'dorsal')}
              className="py-1 rounded-md bg-teal-600/12 dark:bg-teal-400/15 hover:bg-teal-600/20 text-teal-800 dark:text-teal-200 text-[10.5px] font-semibold transition-colors whitespace-nowrap"
            >
              Vista Dorso
            </button>
            <button
              type="button"
              onClick={() => onFocusCamera(cameraFocus, 'palmar')}
              className="py-1 rounded-md bg-teal-600/12 dark:bg-teal-400/15 hover:bg-teal-600/20 text-teal-800 dark:text-teal-200 text-[10.5px] font-semibold transition-colors whitespace-nowrap"
            >
              Vista Palma
            </button>
          </div>
        )}
      </div>

      {/* Motion simulation toggle */}
      <button
        type="button"
        onClick={onToggleAnimate}
        className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
          handPose.animate
            ? 'bg-teal-600 hover:bg-teal-500 text-white shadow-xs'
            : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500'
        }`}
      >
        {handPose.animate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        {handPose.animate ? 'Pausar Simulação' : 'Simular Movimento'}
      </button>

      {/* Hand Gesture Presets */}
      <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Gestos da Mão
          </span>
          <Hand className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          {HAND_PRESET_BUTTONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                handPose.preset === p.id && !handPose.animate
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onResetHand}
            className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16 text-[10.5px] font-semibold transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Wrist & Spread Controls */}
      <div className="space-y-2 border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Punho (Flexão)</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {handPose.wristFlex > 0 ? `+${handPose.wristFlex}°` : `${handPose.wristFlex}°`}
            </span>
          </div>
          <input
            type="range"
            min={-45}
            max={55}
            value={handPose.wristFlex}
            aria-label="Flexão do punho"
            onChange={(e) => onChangeField('wristFlex', Number(e.target.value))}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Giro Antebraço</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {handPose.wristTwist > 0 ? `+${handPose.wristTwist}°` : `${handPose.wristTwist}°`}
            </span>
          </div>
          <input
            type="range"
            min={-60}
            max={60}
            value={handPose.wristTwist}
            aria-label="Pronação e supinação do antebraço"
            onChange={(e) => onChangeField('wristTwist', Number(e.target.value))}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Abertura Dedos</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {Math.round(handPose.spread * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={-15}
            max={100}
            value={Math.round(handPose.spread * 100)}
            aria-label="Abertura dos dedos"
            onChange={(e) => onChangeField('spread', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>
      </div>

      {/* Individual 5-Finger Flexion */}
      <div className="space-y-1.5 border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Flexão por Dedo (3 Falanges)
        </div>
        {FINGER_SLIDERS.map((finger) => {
          const pct = Math.round(handPose[finger.key] * 100);
          return (
            <div key={finger.key}>
              <div className="flex justify-between text-[11px] mb-0.5">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {finger.label}
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {pct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                aria-label={`Flexão do ${finger.label}`}
                onChange={(e) => onChangeField(finger.key, Number(e.target.value) / 100)}
                className="studio-range w-full"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
