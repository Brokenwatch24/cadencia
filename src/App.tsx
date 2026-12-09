import { useEffect, useState } from 'react';
import { Home } from './screens/Home';
import { Editor } from './screens/Editor';
import { SeriesScreen } from './screens/SeriesScreen';
import { Toasts } from './ui/Toasts';

/** Rutas mínimas por hash: #/ (inicio), #/p/<id> (editor) y #/s/<id> (serie). */
function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const m = /^#\/p\/([\w-]+)/.exec(hash);
  if (m) return { name: 'editor' as const, id: m[1] };
  const s = /^#\/s\/([\w-]+)/.exec(hash);
  if (s) return { name: 'series' as const, id: s[1] };
  return { name: 'home' as const };
}

export function App() {
  const route = useRoute();
  return (
    <>
      {route.name === 'editor' ? <Editor key={route.id} projectId={route.id} /> : route.name === 'series' ? <SeriesScreen key={route.id} id={route.id} /> : <Home />}
      <Toasts />
    </>
  );
}
