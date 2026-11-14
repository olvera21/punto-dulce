import React, { useMemo, useState } from 'react';
import { History, Receipt, Search, Eye, DollarSign, TrendingUp, ShoppingBag, Scale } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, StatCard, Button, IconButton, Input, SearchInput, EmptyState, LoadingRow, Badge, Modal } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { ventasApi } from '../api/resources.js';
import { money, dateTime, todayISO, formatISODateLocal } from '../utils/format.js';

function haceDias(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatISODateLocal(d);
}

export default function HistorialVentas() {
  const [desde, setDesde] = useState(haceDias(30));
  const [hasta, setHasta] = useState(todayISO());
  const [buscar, setBuscar] = useState('');
  const [ventaDetalle, setVentaDetalle] = useState(null);

  const { data: ventas, loading } = useFetch(
    () => ventasApi.listar({ desde, hasta, buscar: buscar || undefined }),
    [desde, hasta, buscar]
  );

  const { data: detalle, loading: loadingDetalle } = useFetch(
    () => (ventaDetalle ? ventasApi.obtener(ventaDetalle) : Promise.resolve({ data: null })),
    [ventaDetalle]
  );

  const totales = useMemo(() => {
    if (!ventas) return { total: 0, ganancia: 0, num: 0 };
    return ventas.reduce(
      (acc, v) => ({
        total: acc.total + Number(v.total),
        ganancia: acc.ganancia + Number(v.ganancia_real),
        num: acc.num + 1,
      }),
      { total: 0, ganancia: 0, num: 0 }
    );
  }, [ventas]);

  return (
    <Layout title="Historial de ventas" subtitle="Todo lo que realmente se vendió, ticket por ticket">
      <div className="grid grid-3">
        <StatCard icon={ShoppingBag} accent="rose" label="Tickets en el rango" value={totales.num} />
        <StatCard icon={DollarSign} accent="gold" label="Total vendido" value={money(totales.total)} />
        <StatCard icon={TrendingUp} accent="sage" label="Ganancia real" value={money(totales.ganancia)} />
      </div>

      <div className="toolbar mt-24">
        <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ width: 155 }} />
        <span className="text-muted">a</span>
        <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ width: 155 }} />
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar por producto vendido…" />
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!ventas || ventas.length === 0) && (
          <EmptyState icon={History} title="Sin ventas en este rango" description="Ajusta las fechas o el buscador." />
        )}
        {!loading && ventas?.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Ticket</th><th>Fecha</th><th>Productos</th><th>Total</th><th>Ganancia</th><th></th></tr></thead>
              <tbody>
                {ventas.map((v) => (
                  <tr key={v.id}>
                    <td>#{v.id}</td>
                    <td className="text-muted">{dateTime(v.fecha)}</td>
                    <td>
                      {v.num_productos} producto(s)
                      {Number(v.total_gramos) > 0 && (
                        <span className="text-faint" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Scale size={11} /> incluye venta a granel
                        </span>
                      )}
                    </td>
                    <td>{money(v.total)}</td>
                    <td><Badge tone="sage">{money(v.ganancia_real)}</Badge></td>
                    <td><IconButton icon={Eye} onClick={() => setVentaDetalle(v.id)} title="Ver detalle" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!ventaDetalle} onClose={() => setVentaDetalle(null)} title={`Detalle de venta #${ventaDetalle || ''}`} width="560px">
        {loadingDetalle && <LoadingRow />}
        {!loadingDetalle && detalle && (
          <>
            <div className="text-muted" style={{ fontSize: 12.5, marginBottom: 4 }}>{dateTime(detalle.fecha)}</div>
            <div className="table-wrap">
              <table className="dtable">
                <thead><tr><th>Producto</th><th>Cant.</th><th>Subtotal</th><th>Ganancia</th></tr></thead>
                <tbody>
                  {detalle.lineas.map((l) => (
                    <tr key={l.id}>
                      <td>{l.prod_nombre}</td>
                      <td>
                        {l.tipo_venta === 'granel' ? `${l.cantidad_gramos}g` : `${l.cantidad} pzas`}
                        {(Number(l.ya_devuelto) > 0 || Number(l.ya_devuelto_gramos) > 0) && (
                          <div style={{ fontSize: 11, color: 'var(--color-danger-strong)' }}>
                            -{l.tipo_venta === 'granel' ? `${Number(l.ya_devuelto_gramos)}g` : `${Number(l.ya_devuelto)} pzas`} devuelto
                          </div>
                        )}
                      </td>
                      <td>{money(l.subtotal)}</td>
                      <td>{money(l.ganancia)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex" style={{ justifyContent: 'flex-end', gap: 24, marginTop: 14, fontSize: 14 }}>
              {Number(detalle.total_devuelto) > 0 && (
                <span style={{ color: 'var(--color-danger-strong)' }}>Devuelto: <strong>-{money(detalle.total_devuelto)}</strong></span>
              )}
              <span>Total: <strong>{money(detalle.total)}</strong></span>
              <span style={{ color: 'var(--color-sage-strong)' }}>Ganancia: <strong>{money(detalle.ganancia_real)}</strong></span>
            </div>
          </>
        )}
      </Modal>
    </Layout>
  );
}
