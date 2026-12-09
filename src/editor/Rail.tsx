import { AudioLines, Contrast, Film, History, Move, Palette, ScrollText, Sparkles, Type, WandSparkles } from 'lucide-react';
import { set, useEditor, type LeftTab } from '../state';

const ITEMS: { id: LeftTab; label: string; Icon: typeof Film }[] = [
  { id: 'media', label: 'Medios', Icon: Film },
  { id: 'transcript', label: 'Texto', Icon: ScrollText },
  { id: 'text', label: 'Títulos', Icon: Type },
  { id: 'generate', label: 'Generar', Icon: Sparkles },
  { id: 'styles', label: 'Estilos', Icon: Palette },
  { id: 'audio', label: 'Audio', Icon: AudioLines },
  { id: 'effects', label: 'Efectos', Icon: WandSparkles },
  { id: 'color', label: 'Color', Icon: Contrast },
  { id: 'motion', label: 'Movimiento', Icon: Move },
];

export function Rail() {
  const tab = useEditor((s) => s.leftTab);
  return (
    <nav className="area-rail rail">
      {ITEMS.map(({ id, label, Icon }) => (
        <button key={id} className={`rail-btn ${tab === id ? 'on' : ''}`} onClick={() => set({ leftTab: id })} title={label}>
          <Icon size={19} strokeWidth={1.6} />
          {label}
        </button>
      ))}
      <span style={{ flex: 1 }} />
      <button className={`rail-btn ${tab === 'history' ? 'on' : ''}`} onClick={() => set({ leftTab: 'history' })} title="Historial">
        <History size={19} strokeWidth={1.6} />
        Historial
      </button>
    </nav>
  );
}
