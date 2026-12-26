import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Mishap } from './ui/Mishap';
import { watchInput } from './ui/motion';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

watchInput();
createRoot(root).render(
  <StrictMode>
    <Mishap>
      <App />
    </Mishap>
  </StrictMode>,
);
