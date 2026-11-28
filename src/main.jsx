import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { watchTableLabels } from './lib/tableLabels';
import { purgeLegacy } from './lib/portal';

purgeLegacy(); // hapus sisa data login lama (nama + tanggal lahir anak) dari perangkat
createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

watchTableLabels();
