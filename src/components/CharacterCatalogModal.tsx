import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Search,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  filterCatalogItems,
  type CatalogCharacterItem,
  type CatalogFilterId,
  type CatalogLaunchAction,
  type SavedCharacterEntry,
} from '../engine/characterCatalog';

export interface CharacterCatalogModalProps {
  open: boolean;
  items: CatalogCharacterItem[];
  activeItemId: string | null;
  initialFilter?: CatalogFilterId;
  darkBg?: boolean;
  onClose: () => void;
  onSelectCharacter: (item: CatalogCharacterItem, overrideAction?: CatalogLaunchAction) => void;
  onDeleteSavedCharacter?: (entry: SavedCharacterEntry) => void;
}

const FILTER_TABS: Array<{ id: CatalogFilterId; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'procedural_360', label: 'Pintura 3D' },
  { id: 'sdf_3d', label: 'Engine SDF 3D' },
  { id: 'studio_base', label: 'Showroom Base' },
  { id: 'wip', label: 'Inacabados / Ref.' },
  { id: 'mini_engines', label: 'Mini Engines' },
  { id: 'imported', label: 'Importados / Salvos' },
];

export const CharacterCatalogModal: React.FC<CharacterCatalogModalProps> = ({
  open,
  items,
  activeItemId,
  initialFilter = 'all',
  darkBg = false,
  onClose,
  onSelectCharacter,
  onDeleteSavedCharacter,
}) => {
  const [filter, setFilter] = useState<CatalogFilterId>(initialFilter);
  const [query, setQuery] = useState('');
  const [expandedHowId, setExpandedHowId] = useState<string | null>('anime_casual_pose_v_360');
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (open) {
      setFilter(initialFilter);
    }
  }, [open, initialFilter]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const counts = useMemo(() => {
    return {
      all: items.length,
      wip: items.filter((i) => i.status === 'wip').length,
      procedural_360: items.filter((i) => i.engineId === 'procedural_360').length,
      sdf_3d: items.filter((i) => i.engineId === 'sdf_3d').length,
      studio_base: items.filter((i) => i.engineId === 'studio_base').length,
      mini_engines: items.filter(
        (i) =>
          i.engineId === 'engine_0_3d' ||
          i.engineId === 'pure_procedural' ||
          i.engineId === 'pixel_art' ||
          i.engineId === 'v2_lab'
      ).length,
      imported: items.filter((i) => i.engineId === 'imported' || Boolean(i.savedEntry)).length,
    };
  }, [items]);

  const filteredItems = useMemo(
    () => filterCatalogItems(items, filter, query),
    [items, filter, query]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Catálogo de Personagens e Origens"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-slate-950/65"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-[1160px] max-h-[88vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
          darkBg
            ? 'bg-[#0b1523] border-slate-700/80 text-slate-100'
            : 'bg-[#faf8f4] border-slate-900/12 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b ${
            darkBg ? 'border-white/10 bg-[#0e1a2b]' : 'border-slate-900/10 bg-white'
          }`}
        >
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Gaveta & Catálogo de Personagens (Legacy ≤ Procedural V2)
            </h2>
            <p className="text-xs opacity-75 mt-0.5">
              Todas as criações até Procedural V2 estão arquivadas como Legacy por engine (PipelinePintura3D, Engine SDF 3D, Gerador e Showroom Base).
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <label className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 opacity-55 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar nome, engine ou nota..."
                className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  darkBg
                    ? 'bg-[#09121e] border-slate-700 text-slate-100 placeholder:text-slate-500'
                    : 'bg-slate-50 border-slate-900/15 text-slate-900 placeholder:text-slate-400'
                }`}
              />
            </label>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar catálogo de personagens"
              className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer transition-colors shrink-0 ${
                darkBg
                  ? 'border-slate-700 text-slate-300 hover:bg-white/10 hover:text-white'
                  : 'border-slate-900/12 text-slate-600 hover:bg-slate-900/8 hover:text-slate-950'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Segmented Filter Tabs */}
        <div
          className={`px-5 py-2.5 border-b flex items-center gap-1.5 overflow-x-auto ${
            darkBg ? 'border-white/10 bg-[#0b1523]' : 'border-slate-900/10 bg-[#f5f2eb]'
          }`}
        >
          {FILTER_TABS.map((t) => {
            const active = filter === t.id;
            const count = counts[t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                  active
                    ? 'bg-sky-600 text-white shadow-xs'
                    : darkBg
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-900/8'
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Grid Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredItems.length === 0 ? (
            <div
              className={`rounded-xl border p-10 text-center text-sm ${
                darkBg ? 'border-white/10 text-slate-400' : 'border-slate-900/10 text-slate-500'
              }`}
            >
              Nenhuma personagem encontrada para este filtro.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const isActive = activeItemId === item.id;
                const isHowOpen = expandedHowId === item.id;
                const hasPreview = Boolean(item.previewImg) && !brokenImgIds[item.id];

                return (
                  <article
                    key={item.id}
                    className={`flex flex-col rounded-xl border overflow-hidden transition-colors ${
                      isActive
                        ? darkBg
                          ? 'bg-[#102035] border-sky-500/70'
                          : 'bg-white border-sky-600'
                        : darkBg
                          ? 'bg-[#0f1b2c] border-slate-700/70 hover:border-slate-500/80'
                          : 'bg-white border-slate-900/12 hover:border-slate-900/25'
                    }`}
                  >
                    {/* Preview Media Header */}
                    <div
                      className={`relative aspect-[16/10] w-full overflow-hidden border-b flex items-center justify-center ${
                        darkBg
                          ? 'bg-[#08101b] border-white/10'
                          : 'bg-[#f3efe7] border-slate-900/10'
                      }`}
                    >
                      {hasPreview && item.previewImg ? (
                        <img
                          src={item.previewImg}
                          alt={`Prévia de ${item.name}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImgIds((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                          <span
                            className={`text-lg font-extrabold tracking-tight font-mono ${
                              darkBg ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {item.fallbackTag}
                          </span>
                          <span className="text-[11px] opacity-65">
                            {item.engineLabel}
                          </span>
                        </div>
                      )}

                      {item.savedEntry && onDeleteSavedCharacter && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSavedCharacter(item.savedEntry!);
                          }}
                          aria-label={`Remover ${item.name} do projeto`}
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/75 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Card Content */}
                    <div className="flex-1 flex flex-col p-4 gap-2.5">
                      {/* Clean unboxed status kicker (zero pills) */}
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span
                          className={
                            item.status === 'wip'
                              ? darkBg
                                ? 'text-amber-300'
                                : 'text-amber-700'
                              : item.status === 'study'
                                ? darkBg
                                  ? 'text-sky-300'
                                  : 'text-sky-700'
                                : darkBg
                                  ? 'text-emerald-300'
                                  : 'text-emerald-700'
                          }
                        >
                          {item.statusLabel}
                        </span>
                        {isActive && (
                          <span className="text-sky-600 dark:text-sky-400 font-bold">
                            Ativa agora
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-bold leading-snug">{item.name}</h3>
                        <p className="text-[11.5px] opacity-75 mt-1 leading-relaxed">
                          <span>{item.originLabel}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-semibold">{item.engineLabel}</span>
                        </p>
                        <p className="text-[11px] font-mono tabular-nums opacity-65 mt-0.5">
                          {item.polyStats}
                          {item.customizableInShowroom ? ' · Customizável no Showroom' : ''}
                        </p>
                      </div>

                      {/* Pending / Unfinished Note */}
                      {item.todoNote && (
                        <div
                          className={`rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed ${
                            darkBg
                              ? 'bg-amber-500/10 border-amber-400/25 text-amber-100'
                              : 'bg-amber-50 border-amber-900/15 text-amber-950'
                          }`}
                        >
                          <span className="font-bold">Nota pendente: </span>
                          {item.todoNote}
                        </div>
                      )}

                      {/* Internal "How it was made" Disclosure */}
                      <div
                        className={`rounded-lg border ${
                          darkBg ? 'border-white/10 bg-white/[0.03]' : 'border-slate-900/10 bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHowId((prev) => (prev === item.id ? null : item.id))
                          }
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer text-left"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 opacity-70" />
                            Como foi feita (interno)
                          </span>
                          {isHowOpen ? (
                            <ChevronUp className="w-3.5 h-3.5 opacity-70 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
                          )}
                        </button>
                        {isHowOpen && (
                          <div
                            className={`px-2.5 pb-2.5 pt-1 text-[11px] leading-relaxed border-t space-y-1.5 ${
                              darkBg
                                ? 'border-white/10 text-slate-300'
                                : 'border-slate-900/8 text-slate-700'
                            }`}
                          >
                            <p>{item.howItWasMade}</p>
                            {item.stepsSummary.length > 0 && (
                              <ul className="list-disc pl-4 space-y-0.5 opacity-90">
                                {item.stepsSummary.map((st, idx) => (
                                  <li key={idx}>{st}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Primary + Secondary Actions */}
                      <div className="mt-auto pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectCharacter(item)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </button>

                        {item.secondaryHairActionLabel && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectCharacter(item, {
                                kind: 'procedural_360',
                                presetFocus: 'face',
                                parkHairAside: true,
                                showLandmarks: true,
                              })
                            }
                            className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                              darkBg
                                ? 'border-amber-400/35 text-amber-200 hover:bg-amber-500/15'
                                : 'border-amber-700/25 text-amber-900 hover:bg-amber-500/10'
                            }`}
                          >
                            <Scissors className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.secondaryHairActionLabel}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
