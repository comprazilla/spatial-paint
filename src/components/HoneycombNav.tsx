import React from 'react';
import {
  Activity,
  Footprints,
  Hand,
  Hexagon,
  Move,
  Palette,
  Shirt,
  SlidersHorizontal,
  Smile,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type { IsolationPart } from '../engine/types';

export type HoneycombRootId = 'corpo' | 'estilo' | 'roupas' | 'acoes' | 'estudio';
export type InspectorSectionId =
  | 'rosto'
  | 'maos'
  | 'bracos'
  | 'pernas'
  | 'pes'
  | 'medidas'
  | 'estilo'
  | 'roupas'
  | 'acoes'
  | 'estudio'
  | null;

interface HoneycombNavProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeRoot: HoneycombRootId;
  corpoOpen: boolean;
  isolationPart: IsolationPart;
  activeInspector: InspectorSectionId;
  onSelectRoot: (root: HoneycombRootId) => void;
  onSelectPart: (part: IsolationPart, inspector: InspectorSectionId) => void;
  onSelectMeasures: () => void;
}

// Pointy-top hexagon lattice math (exact edge-to-edge honeycomb interlocking)
const HEX_R = 35;
const HEX_W = Math.sqrt(3) * HEX_R; // ~60.62px
const HEX_H = 2 * HEX_R; // 70px
const HEX_GAP = 4.5;
const STEP_X = HEX_W + HEX_GAP; // ~65.12px
const STEP_Y = 1.5 * HEX_R + HEX_GAP * 0.866; // ~56.4px

function axialToPixel(q: number, r: number): { x: number; y: number } {
  return {
    x: STEP_X * (q + r * 0.5),
    y: STEP_Y * r,
  };
}

// Pointy-top SVG polygon points inside a 100x115.47 viewBox (exact regular hexagon)
const HEX_POINTS = '50,2.5 96.5,29.3 96.5,86.1 50,112.9 3.5,86.1 3.5,29.3';
const HEX_CLIP = 'polygon(50% 2%, 97% 25.5%, 97% 74.5%, 50% 98%, 3% 74.5%, 3% 25.5%)';

interface HexCellProps {
  q: number;
  r: number;
  originX: number;
  originY: number;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  active: boolean;
  accent?: 'teal' | 'amber' | 'sky';
  isSub?: boolean;
  delayMs?: number;
  onClick: () => void;
  title?: string;
}

const HexCell: React.FC<HexCellProps> = ({
  q,
  r,
  originX,
  originY,
  label,
  sublabel,
  icon,
  active,
  accent = 'teal',
  isSub = false,
  delayMs = 0,
  onClick,
  title,
}) => {
  const pos = axialToPixel(q, r);
  const left = originX + pos.x - HEX_W * 0.5;
  const top = originY + pos.y - HEX_H * 0.5;

  const activeStroke =
    accent === 'amber'
      ? 'stroke-amber-500 dark:stroke-amber-400'
      : accent === 'sky'
      ? 'stroke-sky-600 dark:stroke-sky-400'
      : 'stroke-teal-600 dark:stroke-teal-400';

  const activeFill =
    accent === 'amber'
      ? 'fill-amber-600/92 dark:fill-amber-500/24'
      : accent === 'sky'
      ? 'fill-sky-600/92 dark:fill-sky-500/24'
      : 'fill-teal-700/92 dark:fill-teal-500/24';

  const inactiveFill = isSub
    ? 'fill-white/86 dark:fill-[#0b1826]/84 group-hover:fill-white dark:group-hover:fill-[#102438]/94'
    : 'fill-white/92 dark:fill-[#091421]/90 group-hover:fill-white dark:group-hover:fill-[#0f2234]/95';

  const inactiveStroke = isSub
    ? 'stroke-slate-900/14 dark:stroke-sky-200/18 group-hover:stroke-teal-600/60 dark:group-hover:stroke-teal-400/60'
    : 'stroke-slate-900/18 dark:stroke-sky-200/22 group-hover:stroke-slate-900/40 dark:group-hover:stroke-sky-200/45';

  const textClass = active
    ? 'text-white dark:text-white'
    : 'text-slate-700 dark:text-slate-200 group-hover:text-slate-950 dark:group-hover:text-white';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title ?? label}
      style={{
        left: `${left}px`,
        top: `${top}px`,
        width: `${HEX_W}px`,
        height: `${HEX_H}px`,
        clipPath: HEX_CLIP,
        transitionDelay: `${delayMs}ms`,
      }}
      className="group absolute pointer-events-auto flex flex-col items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 transition-transform duration-150 ease-out hover:scale-[1.06] active:scale-[0.97] cursor-pointer"
    >
      <svg
        viewBox="0 0 100 115.47"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full overflow-visible drop-shadow-[0_4px_12px_rgba(3,10,18,0.22)]"
      >
        <polygon
          points={HEX_POINTS}
          strokeWidth={active ? 2.4 : 1.5}
          className={`transition-colors duration-150 ${
            active ? `${activeFill} ${activeStroke}` : `${inactiveFill} ${inactiveStroke}`
          }`}
        />
      </svg>
      <span className={`relative z-10 flex flex-col items-center justify-center gap-0.5 px-1 ${textClass}`}>
        <span className="opacity-95">{icon}</span>
        <span className="text-[10.5px] font-semibold leading-none tracking-tight whitespace-nowrap">
          {label}
        </span>
        {sublabel && (
          <span
            className={`text-[8.5px] leading-none whitespace-nowrap mt-0.5 ${
              active ? 'text-white/85 dark:text-amber-200' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {sublabel}
          </span>
        )}
      </span>
    </button>
  );
};

const PART_SHORT_LABEL: Record<IsolationPart, string> = {
  full: 'Inteiro',
  head: 'Rosto',
  hands: 'Mãos',
  handR: 'Mão Dir.',
  handL: 'Mão Esq.',
  arms: 'Braços',
  legs: 'Pernas',
  feet: 'Pés',
};

export const HoneycombNav: React.FC<HoneycombNavProps> = ({
  collapsed,
  onToggleCollapse,
  activeRoot,
  corpoOpen,
  isolationPart,
  activeInspector,
  onSelectRoot,
  onSelectPart,
  onSelectMeasures,
}) => {
  if (collapsed) {
    return (
      <div className="fixed left-4 top-1/2 -translate-y-1/2 z-20 pointer-events-none">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Abrir menu em colméia"
          style={{
            width: `${HEX_W}px`,
            height: `${HEX_H}px`,
            clipPath: HEX_CLIP,
          }}
          className="group relative pointer-events-auto flex flex-col items-center justify-center focus:outline-none transition-transform duration-150 hover:scale-105 cursor-pointer"
        >
          <svg
            viewBox="0 0 100 115.47"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full drop-shadow-[0_4px_14px_rgba(3,10,18,0.28)]"
          >
            <polygon
              points={HEX_POINTS}
              strokeWidth={1.8}
              className="fill-white/92 dark:fill-[#091421]/92 stroke-teal-600/70 dark:stroke-teal-400/70 group-hover:fill-teal-600 dark:group-hover:fill-teal-500/30 transition-colors"
            />
          </svg>
          <span className="relative z-10 flex flex-col items-center gap-0.5 text-slate-800 dark:text-slate-100 group-hover:text-white">
            <Hexagon className="w-4 h-4" />
            <span className="text-[10px] font-semibold leading-none">Colméia</span>
          </span>
        </button>
      </div>
    );
  }

  // Lattice origin inside container so all root & sub cells fit comfortably with zero clipping
  const originX = 38;
  const originY = 96;
  const isHandsPart =
    isolationPart === 'hands' || isolationPart === 'handR' || isolationPart === 'handL';

  return (
    <nav
      aria-label="Menu espacial em colméia"
      className="fixed left-3 top-1/2 -translate-y-1/2 z-20 pointer-events-none select-none"
      style={{
        width: corpoOpen ? '250px' : '116px',
        height: '324px',
      }}
    >
      {/* Subtle collapse toggle right above the honeycomb */}
      <button
        type="button"
        onClick={onToggleCollapse}
        title="Recolher colméia para tela limpa"
        className="pointer-events-auto absolute -top-2 left-1 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#091421]/80 hover:bg-white dark:hover:bg-[#102438] border border-slate-900/12 dark:border-sky-200/15 transition-colors cursor-pointer"
      >
        <X className="w-3 h-3" />
        Ocultar
      </button>

      {/* LEVEL 1: Root Honeycomb Spine (5 interlocking cells) */}
      <HexCell
        q={1}
        r={-1}
        originX={originX}
        originY={originY}
        label="Estilo"
        icon={<Palette className="w-4 h-4" />}
        active={activeRoot === 'estilo' && activeInspector === 'estilo'}
        accent="teal"
        onClick={() => onSelectRoot('estilo')}
        title="Cabelo, pele, olhos, sardas e paleta de iluminação"
      />

      <HexCell
        q={0}
        r={0}
        originX={originX}
        originY={originY}
        label="Corpo"
        sublabel={PART_SHORT_LABEL[isolationPart]}
        icon={<User className="w-4 h-4" />}
        active={activeRoot === 'corpo' || corpoOpen}
        accent="amber"
        onClick={() => onSelectRoot('corpo')}
        title="Abrir sub-colméia de partes do corpo para isolar detalhes no canvas"
      />

      <HexCell
        q={0}
        r={1}
        originX={originX}
        originY={originY}
        label="Roupas"
        icon={<Shirt className="w-4 h-4" />}
        active={activeRoot === 'roupas' && activeInspector === 'roupas'}
        accent="sky"
        onClick={() => onSelectRoot('roupas')}
        title="Regata, shorts, cores e ajuste de caimento"
      />

      <HexCell
        q={-1}
        r={2}
        originX={originX}
        originY={originY}
        label="Ações"
        icon={<Activity className="w-4 h-4" />}
        active={activeRoot === 'acoes' && activeInspector === 'acoes'}
        accent="teal"
        onClick={() => onSelectRoot('acoes')}
        title="Animações (parada, andar, sentar, pular, deitar) e respiração"
      />

      <HexCell
        q={-1}
        r={3}
        originX={originX}
        originY={originY}
        label="Estúdio"
        icon={<Wrench className="w-4 h-4" />}
        active={activeRoot === 'estudio' && activeInspector === 'estudio'}
        accent="sky"
        onClick={() => onSelectRoot('estudio')}
        title="Malha, luz, contorno, wireframe, importar GLB/JSON e análise"
      />

      {/* LEVEL 2: Blooming Sub-Honeycomb for Corpo (anatomical canvas isolation!) */}
      {corpoOpen && (
        <>
          <HexCell
            q={2}
            r={-1}
            originX={originX}
            originY={originY}
            label="Inteiro"
            icon={<User className="w-3.5 h-3.5" />}
            active={isolationPart === 'full' && activeInspector !== 'medidas'}
            accent="sky"
            isSub
            delayMs={20}
            onClick={() => onSelectPart('full', null)}
            title="Mostrar corpo inteiro com roupas e cabelo"
          />

          <HexCell
            q={1}
            r={0}
            originX={originX}
            originY={originY}
            label="Rosto"
            icon={<Smile className="w-3.5 h-3.5" />}
            active={isolationPart === 'head'}
            accent="amber"
            isSub
            delayMs={40}
            onClick={() => onSelectPart('head', 'rosto')}
            title="Isolar apenas a cabeça e cabelo no canvas"
          />

          <HexCell
            q={1}
            r={1}
            originX={originX}
            originY={originY}
            label="Mãos"
            icon={<Hand className="w-3.5 h-3.5" />}
            active={isHandsPart}
            accent="amber"
            isSub
            delayMs={60}
            onClick={() => onSelectPart(isHandsPart ? isolationPart : 'handR', 'maos')}
            title="Isolar apenas as mãos no canvas para ver dedos, unhas e poses"
          />

          <HexCell
            q={2}
            r={0}
            originX={originX}
            originY={originY}
            label="Braços"
            icon={<Move className="w-3.5 h-3.5" />}
            active={isolationPart === 'arms'}
            accent="amber"
            isSub
            delayMs={80}
            onClick={() => onSelectPart('arms', 'bracos')}
            title="Isolar apenas os braços, cotovelos e antebraços no canvas"
          />

          <HexCell
            q={2}
            r={1}
            originX={originX}
            originY={originY}
            label="Pernas"
            icon={<Activity className="w-3.5 h-3.5" />}
            active={isolationPart === 'legs'}
            accent="amber"
            isSub
            delayMs={100}
            onClick={() => onSelectPart('legs', 'pernas')}
            title="Isolar apenas quadril, coxas, joelhos e panturrilhas no canvas"
          />

          <HexCell
            q={1}
            r={2}
            originX={originX}
            originY={originY}
            label="Pés"
            icon={<Footprints className="w-3.5 h-3.5" />}
            active={isolationPart === 'feet'}
            accent="amber"
            isSub
            delayMs={120}
            onClick={() => onSelectPart('feet', 'pes')}
            title="Isolar apenas tornozelos, pés e dedos no canvas"
          />

          <HexCell
            q={0}
            r={2}
            originX={originX}
            originY={originY}
            label="Medidas"
            icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            active={activeInspector === 'medidas'}
            accent="teal"
            isSub
            delayMs={140}
            onClick={onSelectMeasures}
            title="Ajustar proporções corporais (cabeça, ombros, busto, cintura, quadril, coxas)"
          />
        </>
      )}
    </nav>
  );
};
