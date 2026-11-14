import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Bell, PackageX, AlertTriangle, CalendarClock, CheckCheck } from 'lucide-react';
import { useNotificaciones } from '../../hooks/useNotificaciones.jsx';
import { parseDate } from '../../utils/format.js';

export default function Topbar({ title, subtitle }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const fecha = now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  const hora = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          <h1>{title}</h1>
          {subtitle && <span>{subtitle}</span>}
        </div>
        <div className="flex items-center gap-16">
          <NotificacionesBell />
          <div className="topbar-clock">
            <div style={{ textTransform: 'capitalize' }}>{fecha}</div>
            <div>{hora}</div>
          </div>
        </div>
      </header>
      <div className="scallop-divider" />
    </>
  );
}

function NotificacionesBell() {
  const notif = useNotificaciones();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!abierto) return;
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false); };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [abierto]);

  const total = notif?.total || 0;
  const totalGeneral = notif?.totalGeneral || 0;

  return (
    <div className="notif-wrap" ref={ref}>
      <button className="notif-bell" onClick={() => setAbierto((v) => !v)} title="Notificaciones">
        <Bell size={18} strokeWidth={2} />
        {total > 0 && <span className="notif-badge">{total > 99 ? '99+' : total}</span>}
      </button>

      {abierto && (
        <div className="notif-panel">
          <div className="notif-panel-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Notificaciones</span>
            {totalGeneral > 0 && (
              <button
                type="button"
                onClick={() => notif.marcarTodasLeidas()}
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: 'var(--color-rose-strong)', background: 'none', border: 'none', cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }}
              >
                <CheckCheck size={13} /> Marcar todas leídas
              </button>
            )}
          </div>

          {totalGeneral === 0 && (
            <div className="notif-empty">Todo en orden, sin alertas por ahora.</div>
          )}

          {notif?.stock_bajo?.length > 0 && (
            <div className="notif-group">
              <div className="notif-group-label">Stock</div>
              {notif.stock_bajo.map((a) => (
                <NavLink key={`${a.tipo_venta}-${a.id}`} to="/inventario" className="notif-item" onClick={() => setAbierto(false)} style={{ opacity: notif.esLeida(a) ? 0.5 : 1 }}>
                  {a.tipo_alerta === 'agotado'
                    ? <PackageX size={15} color="var(--color-danger-strong)" />
                    : <AlertTriangle size={15} color="var(--color-gold-strong)" />}
                  <div className="notif-item-text">
                    <div className="notif-item-name">{a.nombre}</div>
                    <div className="notif-item-sub">
                      {a.tipo_alerta === 'agotado' ? 'Agotado' : `Quedan ${a.stock}${a.tipo_venta === 'granel' ? 'g' : ' pzas'}`}
                    </div>
                  </div>
                </NavLink>
              ))}
            </div>
          )}

          {notif?.por_caducar?.length > 0 && (
            <div className="notif-group">
              <div className="notif-group-label">Caducidad (caducados y próximos 7 días)</div>
              {notif.por_caducar.map((p) => (
                <NavLink key={p.id} to="/productos" className="notif-item" onClick={() => setAbierto(false)} style={{ opacity: notif.esLeida(p) ? 0.5 : 1 }}>
                  <CalendarClock size={15} color={p.caducado ? 'var(--color-danger-strong)' : 'var(--color-lavender-strong)'} />
                  <div className="notif-item-text">
                    <div className="notif-item-name">{p.nombre}</div>
                    <div className="notif-item-sub">
                      {p.caducado ? 'Caducó el' : 'Caduca'} {parseDate(p.fecha_caducidad).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: p.caducado ? 'numeric' : undefined })}
                    </div>
                  </div>
                </NavLink>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
