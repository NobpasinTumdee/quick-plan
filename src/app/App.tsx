import { useRoute, navigate } from './router';
import { HomePage } from '../ui/home/HomePage';
import { EditorPage } from '../ui/editor/EditorPage';
import { useT } from '../i18n';

function NotFound() {
  const t = useT();
  return (
    <div style={{ padding: 40 }}>
      <h1>{t('notFound.title')}</h1>
      <button className="btn" onClick={() => navigate({ name: 'home' })}>
        {t('notFound.back')}
      </button>
    </div>
  );
}

export function App() {
  const route = useRoute();
  switch (route.name) {
    case 'home':
      return <HomePage />;
    case 'editor':
      return <EditorPage key={route.projectId} projectId={route.projectId} />;
    default:
      return <NotFound />;
  }
}
