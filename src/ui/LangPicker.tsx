// Selector de idioma de la interfaz (inglés por defecto, español y chino).
import { useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import { getLang, LANGS, onLang, setLang, type Lang } from '../i18n';
import { api } from '../state';

export function LangPicker({ compact = false }: { compact?: boolean }) {
  const [lang, set] = useState<Lang>(getLang());
  useEffect(() => onLang(set), []);
  return (
    <label className="status-pill lang-picker" title="Idioma de la interfaz">
      <Languages size={14} />
      <select
        data-no-i18n
        value={lang}
        onChange={(e) => {
          const l = e.target.value as Lang;
          setLang(l);
          // el servidor lo usa para que Claude responda en este idioma
          api.put('/api/settings', { lang: l }).catch(() => undefined);
        }}
      >
        {LANGS.map((l) => (
          <option key={l.id} value={l.id}>
            {compact ? l.id.toUpperCase() : l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
