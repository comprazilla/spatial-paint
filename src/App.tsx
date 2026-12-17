import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ExperimentsStage } from './components/ExperimentsStage';

export type SpacePaintedStudyId =
  | 'masculino'
  | 'mecha-industrial'
  | 'mecha-atlas'
  | 'gallery';

interface SpacePaintedStudy {
  id: SpacePaintedStudyId;
  label: string;
  url: string;
}

const SPACE_PAINTED_STUDIES: readonly SpacePaintedStudy[] = [
  { id: 'mecha-industrial', label: 'Industrial', url: '/space-painted/experiments/mechas/' },
  { id: 'mecha-atlas', label: 'Atlas', url: '/space-painted/experiments/mechas/?model=atlas' },
  { id: 'masculino', label: 'Masculino 2.5.3D', url: '/space-painted/experiments/masculino/' },
  { id: 'gallery', label: 'Galeria', url: '/space-painted/' },
];

export default function App() {
  const [activeSpacePainted, setActiveSpacePainted] = useState<SpacePaintedStudyId | null>(null);

  if (!activeSpacePainted) {
    return (
      <ExperimentsStage
        initialCharacter="sora"
        onOpenSpacePainted={(studyId) => {
          const valid = SPACE_PAINTED_STUDIES.find((s) => s.id === studyId);
          if (valid) setActiveSpacePainted(valid.id);
        }}
      />
    );
  }

  const currentStudy =
    SPACE_PAINTED_STUDIES.find((s) => s.id === activeSpacePainted) ?? SPACE_PAINTED_STUDIES[0];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#181820]">
      <iframe
        key={currentStudy.url}
        src={currentStudy.url}
        title={currentStudy.label}
        className="w-full h-full border-0 block"
      />

      <div className="fixed bottom-3 right-3 z-50 flex flex-wrap items-center gap-1.5 max-w-[calc(100vw-24px)] rounded-2xl bg-[#22222ce8] border border-white/15 px-2.5 py-2 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveSpacePainted(null)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-[#f2be96] text-[#251e24] hover:bg-[#ffd2af] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Experiments</span>
        </button>

        {SPACE_PAINTED_STUDIES.map((study) => {
          const active = study.id === currentStudy.id;
          return (
            <button
              key={study.id}
              type="button"
              onClick={() => setActiveSpacePainted(study.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#f2be96] text-[#251e24] border-[#f2be96]'
                  : 'bg-[#343540] text-[#fff4e6] border-white/10 hover:bg-[#424352]'
              }`}
            >
              {study.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
