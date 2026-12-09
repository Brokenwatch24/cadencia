import { CircleAlert, Info } from 'lucide-react';
import { useEditor } from '../state';

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.level}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          {t.level === 'error' ? <CircleAlert size={16} color="var(--coral)" style={{ flexShrink: 0, marginTop: 1 }} /> : <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
