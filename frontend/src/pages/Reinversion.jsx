import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  PiggyBank, FileDown, ChevronDown, ChevronRight, AlertTriangle, Truck, RefreshCw, Search, Info, Phone,
} from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, Button, Input, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { reinversionApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, todayISO, formatISODateLocal, parseDate } from '../utils/format.js';
import { generarPdfReinversion } from '../utils/reinversionPdf.js';

function diasAtras(n) { const d = new Date(); d.setDate(d.getDate() - n); return formatISODateLocal(d); }
function semanaNegocio() {
  // Igual que Cortes de caja: la semana va de sábado a viernes.
  const hoy = new Date();
  const ini = new Date(hoy); ini.setDate(hoy.getDate() - ((hoy.getDay() + 1) % 7));
  return { desde: formatISODateLocal(ini), hasta: todayISO() };
}

const PERIODOS = [
  { key: 'hoy', label: 'Hoy', rango: () => ({ desde: todayISO(), hasta: todayISO() }) },
  { key: 'ayer', label: 'Ayer', rango: () => ({ desde: diasAtras(1), hasta: diasAtras(1) }) },
  { key: 'semana', label: 'Esta semana', rango: semanaNegocio },
  { key: 'personalizado', label: 'Personalizado' },
];

const cantidadTxt = (g) => [g.piezas ? `${g.piezas} pzas` : null, g.gramos ? `${g.gramos}g` : null].filter(Boolean).join(' + ') || '—';
const fechaTxt = (iso) => parseDate(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Reinversion() {
  const notify = useToast();
  // Se puede abrir con un periodo ya elegido, ej. desde Cortes: /reinversion?desde=2026-11-01&hasta=2026-11-14
  const [searchParams] = useSearchParams();
  const qDesde = searchParams.get('desde');
  const qHasta = searchParams.get('hasta') || qDesde;
  const desdeUrl = qDesde && !(qDesde === todayISO() && qHasta === todayISO());
  const [periodo, setPeriodo] = useState(desdeUrl ? 'personalizado' : 'hoy');
  const [desdeP, setDesdeP] = useState(qDesde || todayISO());
  const [hastaP, setHastaP] = useState(qHasta || todayISO());
  const [rangoP, setRangoP] = useState(desdeUrl ? { desde: qDesde, hasta: qHasta } : null);
  const [abiertos, setAbiertos] = useState(() => new Set());
  const [verSinVentas, setVerSinVentas] = useState(false);
  const [buscar, setBuscar] = useState('');

  const rango = periodo === 'personalizado' ? rangoP : PERIODOS.find((p) => p.key === periodo).rango();
  const { data, loading, error } = useFetch(
    () => (rango ? reinversionApi.resumen(rango) : Promise.resolve({ data: null })),
    [rango?.desde, rango?.hasta]
  );

  const consultar = () => {
    if (!desdeP || !hastaP) return notify('Elige ambas fechas', 'error');
    const [desde, hasta] = desdeP <= hastaP ? [desdeP, hastaP] : [hastaP, desdeP];
    setRangoP({ desde, hasta });
  };

  const toggle = (id) => setAbiertos((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const filas = useMemo(() => {
    if (!data) return [];
    const q = buscar.trim().toLowerCase();
    return data.proveedores
      .filter((p) => verSinVentas || p.productos.length > 0)
      .filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.productos.some((x) => x.producto.toLowerCase().includes(q)));
  }, [data, verSinVentas, buscar]);

  const conVentas = data ? data.proveedores.filter((p) => p.productos.length > 0).length : 0;

  return (
    <Layout title="Reinversión por proveedor" subtitle="Cuánto efectivo separar para resurtir a cada proveedor, sin hacer cuentas a mano">
      <div className="toolbar">
        {PERIODOS.map((p) => (
          <button key={p.key} className={`pos-chip ${periodo === p.key ? 'active' : ''}`} onClick={() => setPeriodo(p.key)} style={{ flexShrink: 0 }}>
            {p.label}
          </button>
        ))}
        {periodo === 'personalizado' && (
          <>
            <Input type="date" value={desdeP} onChange={(e) => setDesdeP(e.target.value)} style={{ width: 150 }} />
            <span className="text-muted">a</span>
            <Input type="date" value={hastaP} onChange={(e) => setHastaP(e.target.value)} style={{ width: 150 }} />
            <Button icon={Search} size="sm" onClick={consultar}>Consultar</Button>
          </>
        )}
        <div style={{ flex: 1 }} />
        <Button icon={FileDown} variant="secondary" disabled={!data || conVentas === 0} onClick={() => generarPdfReinversion(data)}>
          Descargar PDF
        </Button>
      </div>

      {periodo === 'personalizado' && !rangoP && (
        <EmptyState icon={PiggyBank} title="Elige un rango" description="Selecciona las fechas y presiona Consultar." />
      )}
      {loading && rango && <LoadingRow />}
      {error && <EmptyState icon={AlertTriangle} title="No se pudo cargar" description={error} />}

      {data && !loading && (
        <>
          <div className="reinv-total">
            <div>
              <div className="cambio-label">
                Separa para resurtir · {data.desde === data.hasta ? fechaTxt(data.desde) : `${fechaTxt(data.desde)} al ${fechaTxt(data.hasta)}`}
              </div>
              <div className="reinv-total-monto">{money(data.total_reponer)}</div>
              <div className="text-muted" style={{ fontSize: 12.5 }}>
                de {money(data.total_venta)} vendidos · ganancia {money(data.total_venta - data.total_reponer)} · {conVentas} proveedor(es) con ventas
              </div>
            </div>
            <div className="text-muted" style={{ fontSize: 12, maxWidth: 360, display: 'flex', gap: 6 }}>
              <Info size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Se calcula con el <strong>costo de compra</strong> de lo vendido (no el precio de venta), ya descontadas
                las devoluciones. Los fiados cuentan el día en que se liquidan.
              </span>
            </div>
          </div>

          {data.sin_proveedor && (
            <Card className="mt-24 card-pad" style={{ borderColor: 'var(--color-gold)' }}>
              <div className="flex items-center gap-8" style={{ fontWeight: 700, fontSize: 13.5 }}>
                <AlertTriangle size={16} color="var(--color-gold-strong)" />
                {money(data.sin_proveedor.costo)} a costo de productos SIN proveedor (no están sumados arriba)
              </div>
              <div className="text-muted" style={{ fontSize: 12.5, margin: '6px 0' }}>
                Asígnales su proveedor en Productos para que cuenten en el proveedor correcto:
              </div>
              <div className="flex gap-8" style={{ flexWrap: 'wrap' }}>
                {data.sin_proveedor.productos.map((p) => (
                  <Badge key={p.producto_id} tone="gold">{p.producto} · {money(p.costo)}</Badge>
                ))}
              </div>
              <Link to="/productos" className="btn btn-sm btn-secondary" style={{ marginTop: 10 }}>Ir a Productos</Link>
            </Card>
          )}

          <Card className="mt-24">
            <CardHeader icon={Truck} title="Desglose por proveedor" action={
              <div className="flex items-center gap-12">
                <label className="checkbox-row" style={{ fontSize: 12.5 }}>
                  <input type="checkbox" checked={verSinVentas} onChange={(e) => setVerSinVentas(e.target.checked)} />
                  Mostrar proveedores sin ventas
                </label>
              </div>
            } />
            <div className="card-pad" style={{ paddingTop: 0, paddingBottom: 8 }}>
              <div style={{ maxWidth: 320 }}>
                <div className="search-input">
                  <Search size={15} />
                  <input className="input" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar proveedor o producto…" />
                </div>
              </div>
            </div>
            {filas.length === 0 ? (
              <EmptyState icon={PiggyBank} title="Sin ventas en este periodo" description="Cuando vendas, aquí verás cuánto separar para cada proveedor." />
            ) : (
              <div className="table-wrap">
                <table className="dtable">
                  <thead>
                    <tr><th style={{ width: 28 }} /><th>Proveedor</th><th>Vendido</th><th>Precio de venta</th><th>A separar (costo)</th><th>% del total</th><th /></tr>
                  </thead>
                  <tbody>
                    {filas.map((p) => {
                      const abierto = abiertos.has(p.proveedor_id);
                      const pct = data.total_reponer > 0 ? (p.costo / data.total_reponer) * 100 : 0;
                      return (
                        <React.Fragment key={p.proveedor_id}>
                          <tr className="reinv-row" onClick={() => p.productos.length && toggle(p.proveedor_id)}>
                            <td>{p.productos.length > 0 && (abierto ? <ChevronDown size={15} /> : <ChevronRight size={15} />)}</td>
                            <td>
                              <div style={{ fontWeight: 700 }}>{p.nombre}</div>
                              {p.telefono && p.telefono !== 'Sin numero' && (
                                <div className="text-faint" style={{ fontSize: 11.5 }}><Phone size={10} style={{ verticalAlign: -1 }} /> {p.telefono}</div>
                              )}
                            </td>
                            <td className="text-muted">{p.productos.length ? `${cantidadTxt(p)} · ${p.productos.length} producto(s)` : '—'}</td>
                            <td className="text-muted">{money(p.venta)}</td>
                            <td className="reinv-costo" style={{ color: p.costo > 0 ? 'var(--color-sage-strong)' : 'var(--color-text-faint)' }}>{money(p.costo)}</td>
                            <td className="text-muted">{pct > 0 ? `${pct.toFixed(1)}%` : '—'}</td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <Link to={`/recompras?proveedor=${p.proveedor_id}`} className="btn btn-ghost btn-sm" title="Registrar la recompra a este proveedor">
                                <RefreshCw size={13} /> Resurtir
                              </Link>
                            </td>
                          </tr>
                          {abierto && p.productos.map((x) => (
                            <tr key={`${p.proveedor_id}-${x.producto_id}`} className="reinv-sub">
                              <td />
                              <td style={{ paddingLeft: 22 }}>{x.producto}</td>
                              <td>{cantidadTxt(x)}</td>
                              <td>{money(x.venta)}</td>
                              <td style={{ fontWeight: 700 }}>{money(x.costo)}</td>
                              <td className="text-faint">
                                {x.piezas > 0 ? `${money(x.costo / x.piezas)} c/u` : x.gramos > 0 ? `${money((x.costo / x.gramos) * 100)} /100g` : ''}
                              </td>
                              <td />
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td /><td style={{ fontWeight: 800 }}>Total a separar</td><td />
                      <td style={{ fontWeight: 700 }}>{money(data.total_venta)}</td>
                      <td className="reinv-costo" style={{ color: 'var(--color-sage-strong)' }}>{money(data.total_reponer)}</td>
                      <td /><td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>

          {data.excluidos?.length > 0 && (
            <Card className="mt-24 card-pad">
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>No se resurten (no están sumados en el total)</div>
              <div className="text-muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
                Proveedores marcados como "no incluir en reinversión" (ej. copias, servicios). Se cambia en Proveedores.
              </div>
              {data.excluidos.map((g) => (
                <div key={g.proveedor_id} className="flex justify-between" style={{ fontSize: 13, padding: '4px 0' }}>
                  <span>{g.nombre}</span>
                  <span className="text-muted">{money(g.costo)} a costo · {money(g.venta)} vendidos</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </Layout>
  );
}
