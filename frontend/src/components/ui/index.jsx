import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Inbox, X, Search } from 'lucide-react';

export function Button({ variant = 'primary', size = 'md', icon: Icon, children, className = '', ...props }) {
  const cls = `btn btn-${variant} ${size === 'sm' ? 'btn-sm' : ''} ${className}`;
  return (
    <button className={cls} {...props}>
      {Icon && <Icon size={16} strokeWidth={2.1} />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, variant = 'ghost', ...props }) {
  return (
    <button className={`btn btn-icon btn-${variant}`} {...props}>
      <Icon size={17} strokeWidth={2.1} />
    </button>
  );
}

export function Card({ children, className = '', ...props }) {
  return <div className={`card ${className}`} {...props}>{children}</div>;
}

export function CardHeader({ icon: Icon, title, action }) {
  return (
    <div className="card-header">
      <h3>{Icon && <Icon size={17} strokeWidth={2} />} {title}</h3>
      {action}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, sub, accent = 'rose' }) {
  return (
    <div
      className="stat-card"
      style={{
        '--accent': `var(--color-${accent})`,
        '--accent-soft': `var(--color-${accent}-soft)`,
        '--accent-strong': `var(--color-${accent}-strong)`,
      }}
    >
      <div className="stat-card-icon"><Icon size={17} strokeWidth={2.1} /></div>
      <div className="stat-card-value">{value}</div>
      <div className="stat-card-label">{label}</div>
      {sub && <div className="stat-card-sub">{sub}</div>}
    </div>
  );
}

export function Badge({ tone = 'default', children, dot = false, ...props }) {
  const cls = tone === 'default' ? 'badge' : `badge badge-${tone}`;
  return <span className={cls} {...props}>{dot && <span className="dot" />}{children}</span>;
}

export function Field({ label, children }) {
  return (
    <div className="field">
      {label && <label>{label}</label>}
      {children}
    </div>
  );
}

export function Input(props) {
  return <input className="input" {...props} />;
}

export function Textarea(props) {
  return <textarea className="input" {...props} />;
}

export function Select({ children, ...props }) {
  return <select className="input select" {...props}>{children}</select>;
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…' }) {
  return (
    <div className="search-input">
      <Search size={16} />
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description }) {
  return (
    <div className="empty-state">
      <Icon size={34} strokeWidth={1.5} />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
    </div>
  );
}

export function LoadingRow({ label = 'Cargando…' }) {
  return (
    <div className="loading-row">
      <Loader2 size={18} className="spin" />
      {label}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, width }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={width ? { maxWidth: width } : undefined}>
        <div className="modal-header">
          <h3>{title}</h3>
          <IconButton icon={X} onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

/** Selector de UN producto con buscador — reemplaza un <select> largo por un combo con filtro en vivo.
 * products: [{id, nombre, ...}]; value: id seleccionado o ''; onChange(id) */
export function ProductSearchSelect({ products = [], value, onChange, placeholder = 'Buscar producto…', renderExtra }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [open]);

  useEffect(() => { if (open) { setQ(''); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  const seleccionado = products.find((p) => String(p.id) === String(value));
  const filtrados = products.filter((p) => p.nombre.toLowerCase().includes(q.toLowerCase())).slice(0, 60);

  return (
    <div className="prod-picker" ref={ref}>
      <div className="prod-picker-selected" onClick={() => setOpen((v) => !v)}>
        <span className={seleccionado ? '' : 'prod-picker-placeholder'}>
          {seleccionado ? seleccionado.nombre : placeholder}
        </span>
        <Search size={14} color="var(--color-text-faint)" />
      </div>
      {open && (
        <div className="prod-picker-dropdown">
          <div className="prod-picker-search">
            <Search size={14} color="var(--color-text-faint)" />
            <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escribe para buscar…" />
          </div>
          <div className="prod-picker-list">
            {filtrados.length === 0 && <div className="prod-picker-empty">Sin resultados</div>}
            {filtrados.map((p) => (
              <div
                key={p.id}
                className={`prod-picker-item${String(p.id) === String(value) ? ' selected' : ''}`}
                onClick={() => { onChange(p.id); setOpen(false); }}
              >
                <span>{p.nombre}</span>
                {renderExtra && <span className="text-faint" style={{ fontSize: 11.5 }}>{renderExtra(p)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Selector de VARIOS productos con buscador — checklist filtrable.
 * products: [{id, nombre, ...}]; values: array de ids seleccionados; onToggle(id) */
export function ProductMultiSearchSelect({ products = [], values = [], onToggle, renderExtra }) {
  const [q, setQ] = useState('');
  const filtrados = products.filter((p) => p.nombre.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <div className="search-input" style={{ marginBottom: 8 }}>
        <Search size={15} />
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto…" />
      </div>
      <div className="prod-picker-checklist">
        {filtrados.length === 0 && <div className="prod-picker-empty">Sin resultados</div>}
        {filtrados.map((p) => (
          <label key={p.id} className="flex items-center gap-8" style={{ padding: '6px 4px', fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={values.includes(p.id)} onChange={() => onToggle(p.id)} />
            {p.nombre} {renderExtra && <span className="text-faint">· {renderExtra(p)}</span>}
          </label>
        ))}
      </div>
    </div>
  );
}
