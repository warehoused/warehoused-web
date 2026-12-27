import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { motion } from './state/motion';
import { useStore } from './state/store';

// Lets end-to-end tests compare the 3D scene with the panels.
if (import.meta.env.DEV) Object.assign(window, { warehoused: { motion, useStore } });

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><App /></QueryClientProvider>);
