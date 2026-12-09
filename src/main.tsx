import React from 'react';
import { createRoot } from 'react-dom/client';
import './remotion/fonts';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles.css';
import { App } from './App';
import { getLang, startTranslator } from './i18n';
import { api } from './state';

createRoot(document.getElementById('root')!).render(<App />);
startTranslator();
// el servidor usa el idioma para que Claude responda en él
api.put('/api/settings', { lang: getLang() }).catch(() => undefined);
