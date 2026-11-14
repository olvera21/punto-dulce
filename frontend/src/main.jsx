import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import { NotificacionesProvider } from './hooks/useNotificaciones.jsx';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <NotificacionesProvider>
          <App />
        </NotificacionesProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>
);
