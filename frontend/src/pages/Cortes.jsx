import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, Receipt, TrendingUp, Package2, Search, Eye, DollarSign, ShoppingBag, Scale, PiggyBank, ArrowRight } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, StatCard, Button, IconButton, Input, EmptyState, LoadingRow, Badge, Modal } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { cortesApi, ventasApi, reinversionApi } from '../api/resources.js';
import { money, dateTime, todayISO } from '../utils/format.js';
import { useToast } from '../hooks/useToast.jsx';

const PERIODOS = [
  { key: 'hoy', label: 'Hoy' },
  { key: 'semana', label: 'Esta semana' },
  { key: 'mes', label: 'Este mes' },
  { key: 'personalizado', label: 'Personalizado' },
];

export default function Cortes() {
  const { data, loading, reload } = useFetch(cortesApi.resumen, []);
  const [periodo, setPeriodo] = useState('hoy');
  const [desdePersonal, setDesdePersonal] = useState(todayISO());
  const [hastaPersonal, setHastaPersonal] = useState(todayISO());
  const [rangoPersonal, setRangoPersonal] = useState(null);
  const [ventaDetalle, setVentaDetalle] = useState(null);
  const [consultando, setConsultando] = useState(false);
  const notify = useToast();

  // El corte activo: viene ya calculado del backend para hoy/semana/mes;
  // para "personalizado" se pide aparte solo cuando el usuario da clic en Consultar.
  const corteActivo = periodo === 'personalizado' ? rangoPersonal?.corte : data?.[periodo];
  const rangoActivo = periodo === 'personalizado'
    ? (rangoPersonal ? { desde: rangoPersonal.desde, hasta: rangoPersonal.hasta } : null)
    : (corteActivo ? { desde: corteActivo.desde, hasta: corteActivo.hasta } : null);

  const consultarPersonalizado = async () => {
    if (!desdePersonal || !hastaPersonal) return notify('Elige ambas fechas', 'error');
    // Si las fechas vienen al revés se acomodan solas.
    const [desde, hasta] = desdePersonal <= hastaPersonal ? [desdePersonal, hastaPersonal] : [hastaPersonal, desdePersonal];
    setConsultando(true);
    try {
      const res = await cortesApi.resumen({ desde, hasta });
      setRangoPersonal({ desde, hasta, corte: res.data.rango });
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setConsultando(false);
    }
  };

  const { data: ventasRango, loading: loadingVentas } = useFetch(
    () => (rangoActivo ? cortesApi.ventasDelRango(rangoActivo) : Promise.resolve({ data: [] })),
    [rangoActivo?.desde, rangoActivo?.hasta]
  );
  // Cuánto separar para cada proveedor en el mismo periodo del corte
  const { data: reinversion } = useFetch(
    () => (rangoActivo ? reinversionApi.resumen(rangoActivo) : Promise.resolve({ data: null })),
    [rangoActivo?.desde, rangoActivo?.hasta]
  );
  const { data: topProductos } = useFetch(
    () => (rangoActivo ? cortesApi.topProductos(rangoActivo) : Promise.resolve({ data: [] })),
    [rangoActivo?.desde, rangoActivo?.hasta]
  );
  const { data: detalleVenta, loading: loadingDetalle } = useFetch(
    () => (ventaDetalle ? ventasApi.obtener(ventaDetalle) : Promise.resolve({ data: null })),
    [ventaDetalle]
  );

  const ticketPromedio = corteActivo?.num_ventas > 0 ? corteActivo.total_ventas / corteActivo.num_ventas : 0;
  const margen = corteActivo?.total_ventas > 0 ? (corteActivo.total_ganancia / corteActivo.total_ventas) * 100 : 0;

  return (
    <Layout title="Cortes de caja" subtitle="Resumen de ventas por día, semana o mes">
      <div className="toolbar">
        {PERIODOS.map((p) => (
          <button
            key={p.key}
            className={`pos-chip ${periodo === p.key ? 'active' : ''}`}
            onClick={() => setPeriodo(p.key)}
            style={{ flexShrink: 0 }}
          >
            {p.label}
          </button>
        ))}
        {periodo === 'personalizado' && (
          <>
            <Input type="date" value={desdePersonal} onChange={(e) => setDesdePersonal(e.target.value)} style={{ width: 150 }} />
            <span className="text-muted">a</span>
            <Input type="date" value={hastaPersonal} onChange={(e) => setHastaPersonal(e.target.value)} style={{ width: 150 }} />
            <Button icon={Search} size="sm" onClick={consultarPersonalizado} disabled={consultando}>{consultando ? 'Consultando…' : 'Consultar'}</Button>
          </>
        )}
      </div>

      {loading && <LoadingRow />}

      {periodo === 'personalizado' && !rangoPersonal && (
        <EmptyState icon={Calculator} title="Elige un rango" description="Selecciona las fechas y presiona Consultar." />
      )}

      {corteActivo && (
        <>
          <div className="grid grid-4">
            <StatCard icon={DollarSign} accent="rose" label="Total vendido" value={money(corteActivo.total_ventas)}
              sub={rangoActivo.desde === rangoActivo.hasta ? undefined : `${rangoActivo.desde} a ${rangoActivo.hasta}`} />
            <StatCard icon={TrendingUp} accent="sage" label="Ganancia real" value={money(corteActivo.total_ganancia)}
              sub={`${margen.toFixed(1)}% de margen`} />
            <StatCard icon={ShoppingBag} accent="gold" label="Tickets" value={corteActivo.num_ventas}
              sub={`${corteActivo.total_piezas || 0} piezas${Number(corteActivo.total_gramos) > 0 ? ` · ${Number(corteActivo.total_gramos)}g a granel` : ''}`} />
            <StatCard icon={Receipt} accent="lavender" label="Ticket promedio" value={money(ticketPromedio)}
              sub={corteActivo.total_devoluciones > 0 ? `${money(corteActivo.total_devoluciones)} devuelto en el periodo (ya descontado)` : undefined} />
          </div>

          {reinversion && reinversion.total_reponer > 0 && (
            <Card className="mt-24 card-pad">
              <div className="flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div className="flex items-center gap-12">
                  <div className="stat-card-icon" style={{ background: 'var(--color-sage-soft)', color: 'var(--color-sage-strong)' }}><PiggyBank size={18} /></div>
                  <div>
                    <div className="text-muted" style={{ fontSize: 12.5 }}>Separa para resurtir (a costo de compra)</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, color: 'var(--color-sage-strong)' }}>{money(reinversion.total_reponer)}</div>
                  </div>
                </div>
                <div className="flex gap-8" style={{ flexWrap: 'wrap', flex: 1, justifyContent: 'center' }}>
                  {reinversion.proveedores.filter((p) => p.costo > 0).slice(0, 4).map((p) => (
                    <Badge key={p.proveedor_id} tone="sage">{p.nombre}: {money(p.costo)}</Badge>
                  ))}
                </div>
                <Link to={`/reinversion?desde=${reinversion.desde}&hasta=${reinversion.hasta}`} className="btn btn-secondary btn-sm">Ver desglose por proveedor <ArrowRight size={14} /></Link>
              </div>
            </Card>
          )}

          <div className="grid grid-2 mt-24">
            <Card>
              <CardHeader icon={Receipt} title={`Ventas ${rangoActivo.desde === rangoActivo.hasta ? `del ${rangoActivo.desde}` : `(${rangoActivo.desde} a ${rangoActivo.hasta})`}`} />
              {loadingVentas && <LoadingRow />}
              {!loadingVentas && (!ventasRango || ventasRango.length === 0) && <EmptyState icon={Receipt} title="Sin ventas en este periodo" />}
              {!loadingVentas && ventasRango?.length > 0 && (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Ticket</th><th>Fecha</th><th>Total</th><th>Ganancia</th><th></th></tr></thead>
                    <tbody>
                      {ventasRango.map((v) => (
                        <tr key={v.id}>
                          <td>#{v.id}</td>
                          <td className="text-muted">{dateTime(v.fecha)}</td>
                          <td>{money(v.total)}</td>
                          <td><Badge tone="sage">{money(v.ganancia_real)}</Badge></td>
                          <td><IconButton icon={Eye} onClick={() => setVentaDetalle(v.id)} title="Ver ticket" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader icon={TrendingUp} title="Productos más vendidos" />
              {(!topProductos || topProductos.length === 0) ? <EmptyState icon={Package2} title="Sin datos" /> : (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Producto</th><th>Categoría</th><th>Piezas</th><th>Ingresos</th><th>Ganancia</th></tr></thead>
                    <tbody>
                      {topProductos.map((p, i) => (
                        <tr key={i}>
                          <td>{p.nombre}</td>
                          <td className="text-muted">{p.categoria || '—'}</td>
                          <td>{p.piezas}</td>
                          <td>{money(p.ingresos)}</td>
                          <td><Badge tone="gold">{money(p.ganancia)}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      {/* --- Ticket de venta, mismo formato que el comprobante impreso --- */}
      <Modal open={!!ventaDetalle} onClose={() => setVentaDetalle(null)} title={`Venta #${detalleVenta?.id || ventaDetalle || ''}`} width="640px">
        {loadingDetalle && <LoadingRow />}
        {!loadingDetalle && detalleVenta && (
          <>
            <div className="text-muted" style={{ fontSize: 12.5, marginTop: -6, marginBottom: 4 }}>{dateTime(detalleVenta.fecha)}</div>

            <div className="table-wrap">
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Producto</th><th>Categoría</th><th>Cant.</th>
                    <th>Precio unit.</th><th>Costo unit.</th><th>Subtotal</th><th>Ganancia</th>
                  </tr>
                </thead>
                <tbody>
                  {detalleVenta.lineas.map((l) => {
                    const margenLinea = Number(l.subtotal) > 0 ? (Number(l.ganancia) / Number(l.subtotal)) * 100 : 0;
                    return (
                      <tr key={l.id}>
                        <td style={{ fontWeight: 600 }}>{l.prod_nombre}</td>
                        <td className="text-faint">{l.categoria || '—'}</td>
                        <td>
                          {l.tipo_venta === 'granel'
                            ? <span className="flex items-center" style={{ gap: 4 }}><Scale size={11} />{l.cantidad_gramos}g</span>
                            : l.cantidad}
                          {(Number(l.ya_devuelto) > 0 || Number(l.ya_devuelto_gramos) > 0) && (
                            <div style={{ fontSize: 11, color: 'var(--color-danger-strong)' }}>
                              -{l.tipo_venta === 'granel' ? `${Number(l.ya_devuelto_gramos)}g` : Number(l.ya_devuelto)} devuelto
                            </div>
                          )}
                        </td>
                        <td>{money(l.precio_unitario)}</td>
                        <td style={{ color: 'var(--color-danger-strong)' }}>{money(l.costo_unitario)}</td>
                        <td style={{ fontWeight: 700 }}>{money(l.subtotal)}</td>
                        <td style={{ color: 'var(--color-sage-strong)', fontWeight: 700 }}>
                          {money(l.ganancia)} <span className="text-faint" style={{ fontWeight: 400, fontSize: 11 }}>({margenLinea.toFixed(1)}%)</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex" style={{ justifyContent: 'flex-end', gap: 28, marginTop: 16, fontSize: 15 }}>
              {Number(detalleVenta.total_devuelto) > 0 && (
                <span style={{ color: 'var(--color-danger-strong)' }}>Devuelto: <strong>-{money(detalleVenta.total_devuelto)}</strong></span>
              )}
              <span>TOTAL VENTA: <strong>{money(detalleVenta.total)}</strong></span>
              <span style={{ color: 'var(--color-sage-strong)' }}>Ganancia: <strong>{money(detalleVenta.ganancia_real)}</strong></span>
            </div>
          </>
        )}
      </Modal>
    </Layout>
  );
}
