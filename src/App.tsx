import { useEffect, useState } from 'react';
import { Home } from './screens/Home';
import { Editor } from './screens/Editor';
import { Toasts } from './ui/Toasts';

/** Rutas mínimas por hash: #/ (inicio) y #/p/<id> (editor). */
function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const m = /^#\/p\/([\w-]+)/.exec(hash);
  return m ? { name: 'editor' as const, id: m[1] } : { name: 'home' as const };
}

export function App() {
  const route = useRoute();
  return (
    <>
      {route.name === 'editor' ? <Editor key={route.id} projectId={route.id} /> : <Home />}
      <Toasts />
    </>
  );
}
