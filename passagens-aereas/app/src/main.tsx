import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { criarRepositorio } from './dados';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App repo={criarRepositorio()} />
  </StrictMode>,
);
