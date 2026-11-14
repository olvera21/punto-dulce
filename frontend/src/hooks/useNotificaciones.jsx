import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { notificacionesApi } from '../api/resources.js';

const NotificacionesContext = createContext(null);

const INTERVALO_MS = 45000; // 45s: suficientemente frecuente sin saturar al backend
const STORAGE_KEY = 'punto-dulce:notif-leidas';

// La clave incluye el TIPO de alerta: si un producto pasa de "stock bajo" a "agotado",
// o de "por caducar" a "caducado", vuelve a contar como notificación nueva.
function claveAlerta(a) {
  if (a.tipo_venta) return `stock:${a.tipo_venta}:${a.id}:${a.tipo_alerta}`;
  return `${a.caducado ? 'caducado' : 'caducar'}:${a.id}`;
}

function leerLeidas() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch (_) {
    return new Set();
  }
}

function guardarLeidas(set) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch (_) { /* localStorage no disponible, se ignora */ }
}

export function NotificacionesProvider({ children }) {
  const [data, setData] = useState({ total: 0, stock_bajo: [], por_caducar: [] });
  const [loading, setLoading] = useState(true);
  const [leidas, setLeidas] = useState(() => leerLeidas());
  const timerRef = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const res = await notificacionesApi.listar();
      setData(res.data);
      // Olvida las "leídas" que ya no existen (la alerta se resolvió). Así, si el
      // problema vuelve a ocurrir después, se avisa otra vez como nueva.
      const vigentes = new Set([...(res.data.stock_bajo || []), ...(res.data.por_caducar || [])].map(claveAlerta));
      setLeidas((prev) => {
        const next = new Set([...prev].filter((k) => vigentes.has(k)));
        if (next.size !== prev.size) guardarLeidas(next);
        return next.size !== prev.size ? next : prev;
      });
    } catch (_) {
      // Si falla el polling (ej. backend caído momentáneamente) no rompemos la UI,
      // simplemente se reintenta en el siguiente ciclo.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
    timerRef.current = setInterval(cargar, INTERVALO_MS);
    return () => clearInterval(timerRef.current);
  }, [cargar]);

  const todasLasClaves = [...(data.stock_bajo || []), ...(data.por_caducar || [])].map(claveAlerta);
  const noLeidas = todasLasClaves.filter((k) => !leidas.has(k));

  const marcarTodasLeidas = useCallback(() => {
    setLeidas((prev) => {
      const next = new Set(prev);
      todasLasClaves.forEach((k) => next.add(k));
      guardarLeidas(next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);


  return (
    <NotificacionesContext.Provider value={{
      ...data,
      total: noLeidas.length,
      totalGeneral: data.total,
      esLeida: (item) => leidas.has(claveAlerta(item)),
      marcarTodasLeidas,
      loading,
      reload: cargar,
    }}>
      {children}
    </NotificacionesContext.Provider>
  );
}

export function useNotificaciones() {
  return useContext(NotificacionesContext);
}
