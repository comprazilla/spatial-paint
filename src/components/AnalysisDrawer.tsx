import { X } from 'lucide-react';
import type { MeshAnalysisReport, MeshQualityMode } from '../engine/types';

interface AnalysisDrawerProps {
  open: boolean;
  onClose: () => void;
  report: MeshAnalysisReport | null;
  meshMode: MeshQualityMode;
  isImported: boolean;
}

export function AnalysisDrawer({
  open,
  onClose,
  report,
  meshMode,
  isImported,
}: AnalysisDrawerProps) {
  if (!open || !report) return null;

  const total = Math.max(1, report.fullVertices);
  const hs = report.handStats;
  const zoneRows = [
    { label: 'Cabeça e Rosto', count: report.zones.headAndFace, note: 'Peso 3.6× na extração' },
    { label: 'Braços e Mãos', count: report.zones.armsAndHands, note: 'Rig geodésico 5 dedos + punho' },
    { label: 'Tronco e Busto', count: report.zones.torsoAndBust, note: 'Peso 1.8× no busto' },
    { label: 'Pelve e Pernas', count: report.zones.pelvisAndLegs, note: 'Isolado das mãos nas ações' },
    { label: 'Pés e Dedos', count: report.zones.feetAndToes, note: 'Peso 2.4× no apoio' },
  ];

  return (
    <aside
      aria-label="Análise estrutural do projeto"
      className="fixed top-16 right-3 bottom-16 z-40 w-[330px] max-w-[calc(100vw-24px)] flex flex-col rounded-xl bg-white/95 dark:bg-[#0b1724]/95 backdrop-blur-md border border-slate-900/12 dark:border-sky-200/15 shadow-xl text-slate-900 dark:text-slate-100 overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-900/10 dark:border-sky-200/12">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Análise Estrutural</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[240px]">
            {report.sourceName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar análise"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-5 text-xs">
        {/* Summary Grid */}
        <section>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Geometria Ativa
          </h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 py-2.5 px-3 rounded-lg bg-slate-900/[0.035] dark:bg-white/[0.04] border border-slate-900/8 dark:border-white/8">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Meia-malha</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {report.halfVertices.toLocaleString('pt-BR')}v
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Malha Espelhada</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {report.fullVertices.toLocaleString('pt-BR')}v
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Faces Ativas</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {report.fullFaces.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Plano de Simetria</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {report.symmetryVertices}v (X=0)
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
            {isImported
              ? 'Malha carregada externamente e normalizada para o espaço Base V2.'
              : meshMode === 'handRefined'
              ? 'Base 1.650v com refinamento Loop manifold nas mãos e punhos (transição sem T-junctions) e rig geodésico anti-quebra.'
              : meshMode === 'subCC'
              ? 'Base estrutural 1.650v com subdivisão Catmull-Clark em todo o corpo + rig geodésico nos dedos.'
              : meshMode === 'raw1100'
              ? 'Base estrutural reduzida 1.100v (meia-malha 1.100v / 2.130 tris) com rig geodésico isolado para mãos e pernas.'
              : meshMode === 'child650'
              ? 'Base estrutural Infantil 650v (meia-malha 650v / 1.253 tris em losangos diagonais, estatura infantil 74% ancorada em Y=-412, tórax e proporção cabeça/corpo juvenil, 0 non-manifold e 100% dos movimentos preservados).'
              : meshMode === 'raw650'
              ? 'Base estrutural leve 650v (meia-malha 650v / 1.253 tris) com rig geodésico isolado para mãos e pernas.'
              : 'Base estrutural nativa 1.650v original com rig geodésico isolado para mãos e pernas.'}
          </p>
        </section>

        {/* Hand Topology & Rig Integrity */}
        <section className="pt-3 border-t border-slate-900/8 dark:border-white/10">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Malha e Rig das Mãos
          </h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 py-2.5 px-3 rounded-lg bg-teal-600/[0.06] dark:bg-teal-400/[0.08] border border-teal-600/15 dark:border-teal-400/20">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Vértices (2 Mãos)</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {hs.handVertices.toLocaleString('pt-BR')}v
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Faces (2 Mãos)</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5">
                {hs.handFaces.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Dedos Riggados</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5 text-teal-700 dark:text-teal-300">
                {hs.fingersRigged}/10 (3 falanges)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Arestas Quebradas</div>
              <div className="font-mono tabular-nums font-semibold text-sm mt-0.5 text-emerald-700 dark:text-emerald-400">
                {hs.nonManifoldEdges} non-manifold
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
            Separação topológica entre braços e pernas + pesos geodésicos por dedo com preservação de volume nas juntas (MCP/PIP/DIP) e torção gradual no antebraço.
          </p>
        </section>

        {/* Bounding Box */}
        <section className="pt-3 border-t border-slate-900/8 dark:border-white/10">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Espaço Normalizado (Base V2)
          </h3>
          <div className="space-y-1.5 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
            <div className="flex justify-between">
              <span className="font-sans text-slate-500 dark:text-slate-400">Altura (Eixo Y)</span>
              <span>
                {report.bounds.minY} → +{report.bounds.maxY} ({report.bounds.height}u)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-slate-500 dark:text-slate-400">Envergadura (Eixo X)</span>
              <span>
                {report.bounds.minX} → +{report.bounds.maxX} ({report.bounds.width}u)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-slate-500 dark:text-slate-400">Profundidade (Eixo Z)</span>
              <span>
                {report.bounds.minZ} → +{report.bounds.maxZ} ({report.bounds.depth}u)
              </span>
            </div>
          </div>
        </section>

        {/* Anatomical Density Breakdown */}
        <section className="pt-3 border-t border-slate-900/8 dark:border-white/10">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
            Distribuição Anatômica de Vértices
          </h3>
          <div className="space-y-2.5">
            {zoneRows.map((z) => {
              const pct = Math.round((z.count / total) * 100);
              return (
                <div key={z.label}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{z.label}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      {z.count.toLocaleString('pt-BR')}v · {pct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-slate-900/8 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 dark:bg-teal-400"
                      style={{ width: `${Math.max(3, pct)}%` }}
                    />
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">{z.note}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Pipeline Summary */}
        <section className="pt-3 border-t border-slate-900/8 dark:border-white/10">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Arquitetura do Motor 2D
          </h3>
          <ol className="space-y-2 text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed list-decimal pl-4">
            <li>
              <span className="font-medium text-slate-800 dark:text-slate-100">Malha Espelhada:</span>{' '}
              Reconstrói a metade direita a partir da meia-malha compacta preservando o eixo X=0.
            </li>
            <li>
              <span className="font-medium text-slate-800 dark:text-slate-100">Deformação em Tempo Real:</span>{' '}
              Aplica 6 morphs gaussianos, respiração senoidal e 5 ciclos de pose procedural.
            </li>
            <li>
              <span className="font-medium text-slate-800 dark:text-slate-100">Render 2D Multi-Pass:</span>{' '}
              Projeção perspectiva + Painter&apos;s Algorithm em 5 camadas offscreen (Máscara, Pele 5 tons, Rim Light, Contorno 8 direções e Composição).
            </li>
            <li>
              <span className="font-medium text-slate-800 dark:text-slate-100">Extrator GLB:</span>{' '}
              Lê binários glTF, solda vértices duplicados e decima com peso anatômico para exportar novos JSON V2.
            </li>
          </ol>
        </section>
      </div>
    </aside>
  );
}
