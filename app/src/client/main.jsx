import React from 'react';
import { createRoot } from 'react-dom/client';
import ClientApp from './ClientApp.jsx';
import './client.css';

createRoot(document.getElementById('client-root')).render(<ClientApp />);
