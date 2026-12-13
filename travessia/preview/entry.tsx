import { createRoot } from 'react-dom/client';
import { RouterRoot } from './shims/expo-router';
import { routes } from './.generated/routes';

const container = document.getElementById('root');
if (container) createRoot(container).render(<RouterRoot routes={routes} />);
