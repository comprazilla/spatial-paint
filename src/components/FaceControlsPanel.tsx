import { Activity, Eye, Layers, RotateCcw, Smile, Sparkles, Wind } from 'lucide-react';
import { EYE_IRIS_COLORS, SKIN_TONES } from '../engine/renderer2d';
import type {
  CameraFocusId,
  EyeColorId,
  FaceExpressionId,
  FacePoseState,
  SkinLayerState,
  SkinStyleId,
  SkinToneId,
} from '../engine/types';

export type FaceModelOption =
  | 'original'
  | 'lowpoly_face'
  | 'anime2k'
  | 'anime2k_paint'
  | 'anime2k_sculpt'
  | 'anime2k_vector';

interface FaceControlsPanelProps {
  facePose: FacePoseState;
  skinLayer: SkinLayerState;
  cameraFocus: CameraFocusId;
  breathEnabled: boolean;
  showRebuildOverlay: boolean;
  faceModelOption?: FaceModelOption;
  showFacePaint3D?: boolean;
  showFace2DOverlay?: boolean;
  onSelectFaceModel?: (option: FaceModelOption) => void;
  onToggleFacePaint3D?: () => void;
  onToggleFace2DOverlay?: () => void;
  onOpenV2Lab?: () => void;
  onSelectExpression: (preset: Exclude<FaceExpressionId, 'personalizada'>) => void;
  onChangeField: (
    field: Exclude<keyof FacePoseState, 'preset' | 'autoBlink'>,
    value: number
  ) => void;
  onChangeSkin: <K extends keyof SkinLayerState>(key: K, value: SkinLayerState[K]) => void;
  onToggleAutoBlink: () => void;
  onToggleBreath: () => void;
  onToggleRebuildOverlay: () => void;
  onResetFace: () => void;
  onFocusCamera: (focus: CameraFocusId, viewAngle?: 'dorsal' | 'palmar') => void;
}

const SKIN_STYLE_BUTTONS: Array<{ id: SkinStyleId; label: string }> = [
  { id: 'pbr', label: 'PBR Real' },
  { id: 'fortiche', label: 'Fortiche' },
  { id: 'humana', label: 'Humana' },
  { id: 'anime', label: 'Anime' },
  { id: 'argila', label: 'Argila' },
  { id: 'zonas', label: 'Zonas' },
  { id: 'normal', label: 'Normal' },
];

const SKIN_TONE_IDS: SkinToneId[] = ['clara', 'dourada', 'oliva', 'bronze', 'ebano'];
const EYE_COLOR_IDS: EyeColorId[] = ['safira', 'esmeralda', 'ambar', 'violeta', 'castanho'];

const EXPRESSION_BUTTONS: Array<{
  id: Exclude<FaceExpressionId, 'personalizada'>;
  label: string;
}> = [
  { id: 'neutra', label: 'Sério / Neutra' },
  { id: 'sorriso', label: 'Sorrir' },
  { id: 'falando', label: 'Falando' },
  { id: 'alegre', label: 'Alegre' },
  { id: 'foco', label: 'Foco' },
  { id: 'surpresa', label: 'Surpresa' },
];

export function FaceControlsPanel({
  facePose,
  skinLayer,
  cameraFocus,
  breathEnabled,
  showRebuildOverlay,
  faceModelOption = 'original',
  showFacePaint3D = true,
  showFace2DOverlay = false,
  onSelectFaceModel,
  onToggleFacePaint3D,
  onToggleFace2DOverlay,
  onOpenV2Lab,
  onSelectExpression,
  onChangeField,
  onChangeSkin,
  onToggleAutoBlink,
  onToggleBreath,
  onToggleRebuildOverlay,
  onResetFace,
  onFocusCamera,
}: FaceControlsPanelProps) {
  const isAnime2K = faceModelOption !== 'original' && faceModelOption !== 'lowpoly_face';
  const isLowPolyFace = faceModelOption === 'lowpoly_face';

  return (
    <div className="space-y-2.5">
      {/* Opções de Rosto / Modelo Anatômico */}
      <div className="p-2.5 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-slate-900/10 dark:border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-teal-500" />
            Opções de Rosto
          </span>
          {onOpenV2Lab && (
            <button
              type="button"
              onClick={onOpenV2Lab}
              className="text-[10px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Abrir Lab 2D V2
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onSelectFaceModel?.('lowpoly_face')}
          className={`w-full py-2 px-2.5 rounded-lg text-[10.5px] font-semibold transition-all text-left flex items-center justify-between cursor-pointer border ${
            isLowPolyFace
              ? 'bg-sky-600 text-white border-transparent shadow-xs'
              : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
          }`}
        >
          <span className="flex flex-col">
            <span className="font-bold">Rosto Low-Poly (Do Zero)</span>
            <span className="text-[9px] opacity-80 font-normal">
              Planar + Pescoço Contínuo (Sem Bola / Sem Cilindro)
            </span>
          </span>
          {isLowPolyFace && <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />}
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSelectFaceModel?.('original')}
            className={`py-2 px-2 rounded-lg text-[10.5px] font-semibold transition-all text-left flex flex-col cursor-pointer border ${
              faceModelOption === 'original'
                ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white border-transparent shadow-xs'
                : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <span className="font-bold flex items-center justify-between">
              Base Original
              {faceModelOption === 'original' && (
                <span className="w-1.5 h-1.5 rounded-full bg-sky-300" />
              )}
            </span>
            <span className="text-[9px] opacity-75 font-normal">Fortiche / Arcane</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectFaceModel?.('anime2k_paint')}
            className={`py-2 px-2 rounded-lg text-[10.5px] font-semibold transition-all text-left flex flex-col cursor-pointer border ${
              faceModelOption === 'anime2k' || faceModelOption === 'anime2k_paint'
                ? 'bg-teal-600 text-white border-transparent shadow-xs'
                : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <span className="font-bold flex items-center justify-between">
              Anime 2K Pintado
              {(faceModelOption === 'anime2k' || faceModelOption === 'anime2k_paint') && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
              )}
            </span>
            <span className="text-[9px] opacity-75 font-normal">Remesh 1650 + 3D UV</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectFaceModel?.('anime2k_sculpt')}
            className={`py-2 px-2 rounded-lg text-[10.5px] font-semibold transition-all text-left flex flex-col cursor-pointer border ${
              faceModelOption === 'anime2k_sculpt'
                ? 'bg-purple-600 text-white border-transparent shadow-xs'
                : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <span className="font-bold flex items-center justify-between">
              Anime 2K Só 3D
              {faceModelOption === 'anime2k_sculpt' && (
                <span className="w-1.5 h-1.5 rounded-full bg-purple-300" />
              )}
            </span>
            <span className="text-[9px] opacity-75 font-normal">Só Escultura (Sem UV)</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectFaceModel?.('anime2k_vector')}
            className={`py-2 px-2 rounded-lg text-[10.5px] font-semibold transition-all text-left flex flex-col cursor-pointer border ${
              faceModelOption === 'anime2k_vector'
                ? 'bg-amber-600 text-white border-transparent shadow-xs'
                : 'bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10'
            }`}
          >
            <span className="font-bold flex items-center justify-between">
              Anime 2K Traço 2D
              {faceModelOption === 'anime2k_vector' && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
              )}
            </span>
            <span className="text-[9px] opacity-75 font-normal">Overlay Vetor 2D</span>
          </button>
        </div>

        {(isAnime2K || isLowPolyFace) && (
          <div className="flex items-center gap-1 pt-1.5 border-t border-slate-900/10 dark:border-white/10">
            {onToggleFacePaint3D && (
              <button
                type="button"
                onClick={onToggleFacePaint3D}
                className={`flex-1 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                  showFacePaint3D
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                }`}
              >
                Pintura 3D {showFacePaint3D ? 'ON' : 'OFF'}
              </button>
            )}
            {isAnime2K && onToggleFace2DOverlay && (
              <button
                type="button"
                onClick={onToggleFace2DOverlay}
                className={`flex-1 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                  showFace2DOverlay
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                }`}
              >
                Traço Vetor {showFace2DOverlay ? 'ON' : 'OFF'}
              </button>
            )}
          </div>
        )}
      </div>
      {/* Camada 1: Wearable Skin Shell (over untouched Camada 0 base mesh) */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Camada 1 · Vestir Pele
          </span>
          <Layers className="w-3.5 h-3.5 text-teal-500" />
        </div>

        <div className="grid grid-cols-4 gap-1 mb-2">
          {SKIN_STYLE_BUTTONS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onChangeSkin('style', st.id)}
              className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                skinLayer.style === st.id
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Subcutaneous Cushion / Layer Offset */}
        <div className="mb-2">
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Volume da Pele
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {Math.round(skinLayer.thickness * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(skinLayer.thickness * 100)}
            aria-label="Espessura e maciez subcutânea da camada de pele"
            onChange={(e) => onChangeSkin('thickness', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>

        {/* Skin Tone + Eye Color Swatches + Freckles */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Tom
            </span>
            <div className="flex items-center gap-1.5">
              {SKIN_TONE_IDS.map((toneId) => {
                const t = SKIN_TONES[toneId];
                const active = skinLayer.skinTone === toneId;
                return (
                  <button
                    key={toneId}
                    type="button"
                    title={t.label}
                    aria-label={`Tom de pele ${t.label}`}
                    onClick={() => onChangeSkin('skinTone', toneId)}
                    style={{ backgroundColor: t.swatch }}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      active
                        ? 'scale-115 ring-2 ring-teal-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 border-white'
                        : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Olhos
            </span>
            <div className="flex items-center gap-1.5">
              {EYE_COLOR_IDS.map((eyeId) => {
                const eColor = EYE_IRIS_COLORS[eyeId];
                const active = skinLayer.eyeColor === eyeId;
                return (
                  <button
                    key={eyeId}
                    type="button"
                    title={eColor.label}
                    aria-label={`Cor dos olhos ${eColor.label}`}
                    onClick={() => onChangeSkin('eyeColor', eyeId)}
                    style={{ backgroundColor: eColor.swatch }}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      active
                        ? 'scale-115 ring-2 ring-teal-500 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 border-white'
                        : 'border-slate-900/25 dark:border-white/25 hover:scale-110'
                    }`}
                  />
                );
              })}
              <button
                type="button"
                onClick={() => onChangeSkin('freckles', !skinLayer.freckles)}
                title="Ativar ou desativar sardas"
                className={`ml-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  skinLayer.freckles
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-900/14 dark:hover:bg-white/16'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5" />
                Sardas
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Inspection Focus Shortcuts */}
      <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Foco de Inspeção
          </span>
          <Eye className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onFocusCamera('face')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'face'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Foco Rosto
          </button>
          <button
            type="button"
            onClick={() => onFocusCamera('body')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'body'
                ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Corpo Inteiro
          </button>
          <button
            type="button"
            onClick={() => onFocusCamera('knees')}
            className={`py-1 px-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              cameraFocus === 'knees'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            Joelhos / Coxas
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
            Pés / Dedos
          </button>
        </div>
      </div>

      {/* Expression Presets */}
      <div className="border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Expressões do Rosto
          </span>
          <Smile className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          {EXPRESSION_BUTTONS.map((expr) => (
            <button
              key={expr.id}
              type="button"
              onClick={() => onSelectExpression(expr.id)}
              className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                facePose.preset === expr.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white'
                  : 'bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16'
              }`}
            >
              {expr.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onResetFace}
            className="inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/14 dark:hover:bg-white/16 text-[10.5px] font-semibold transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Facial Micro-Rebuild Sliders */}
      <div className="space-y-2 border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Sorriso (Bochecha + Boca)
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {Math.round(facePose.smile * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(facePose.smile * 100)}
            aria-label="Intensidade do sorriso"
            onChange={(e) => onChangeField('smile', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Abrir Boca (Mandíbula)
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {Math.round(facePose.mouthOpen * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(facePose.mouthOpen * 100)}
            aria-label="Abertura da boca"
            onChange={(e) => onChangeField('mouthOpen', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Sobrancelhas</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {facePose.brow > 0
                ? `+${Math.round(facePose.brow * 100)}%`
                : `${Math.round(facePose.brow * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            value={Math.round(facePose.brow * 100)}
            aria-label="Altura e arqueamento das sobrancelhas"
            onChange={(e) => onChangeField('brow', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Pálpebras</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {Math.round(facePose.blink * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(facePose.blink * 100)}
            aria-label="Fechamento das pálpebras"
            onChange={(e) => onChangeField('blink', Number(e.target.value) / 100)}
            className="studio-range w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-0.5">
            <span className="font-medium text-slate-700 dark:text-slate-200">Giro Pescoço</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {facePose.headYaw > 0 ? `+${facePose.headYaw}°` : `${facePose.headYaw}°`}
            </span>
          </div>
          <input
            type="range"
            min={-35}
            max={35}
            value={facePose.headYaw}
            aria-label="Giro do pescoço e cabeça"
            onChange={(e) => onChangeField('headYaw', Number(e.target.value))}
            className="studio-range w-full"
          />
        </div>
      </div>

      {/* Micro-Rebuild & Vital Motion Toggles */}
      <div className="space-y-1.5 border-t border-slate-900/10 dark:border-white/10 pt-2.5">
        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Micro Rebuilds Ativos
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={onToggleBreath}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              breathEnabled
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            <Wind className="w-3 h-3" />
            Respirar
          </button>
          <button
            type="button"
            onClick={onToggleAutoBlink}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
              facePose.autoBlink
                ? 'bg-teal-600 text-white'
                : 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/14 dark:hover:bg-white/16'
            }`}
          >
            <Eye className="w-3 h-3" />
            Piscar Auto
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleRebuildOverlay}
          className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
            showRebuildOverlay
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
              : 'bg-slate-900/[0.07] dark:bg-white/[0.09] text-slate-700 dark:text-slate-200 hover:bg-slate-900/14 dark:hover:bg-white/16'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          {showRebuildOverlay ? 'Ocultar Mapa de Rebuild' : 'Ver Micro Rebuild na Malha'}
        </button>
      </div>
    </div>
  );
}
