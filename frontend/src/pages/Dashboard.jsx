import React from 'react';
import { Link } from 'react-router-dom';
import {
  DollarSign, TrendingUp, Package, AlertTriangle, CalendarClock,
  Layers, ArrowRight, ShoppingCart, Sparkles,
} from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, StatCard, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { dashboardApi } from '../api/resources.js';
import { money, dateTime } from '../utils/format.js';

export default function Dashboard() {
  const { data, loading, error } = useFetch(dashboardApi.resumen, []);

  return (
    <Layout title="Panel general" subtitle="Resumen de la operación de hoy">
      {loading && <LoadingRow label="Cargando panel…" />}
      {error && <EmptyState icon={AlertTriangle} title="No se pudo cargar el panel" description={error} />}

      {data && (
        <>
          <div className="grid grid-4">
            <StatCard icon={DollarSign} accent="rose" label="Ventas de hoy"
              value={money(data.ventas_hoy.total)} sub={`${data.ventas_hoy.num} ticket(s)`} />
            <StatCard icon={TrendingUp} accent="sage" label="Ganancia de hoy"
              value={money(data.ventas_hoy.ganancia)} sub={`Últimos 7 días: ${money(data.ventas_semana)}`} />
            <StatCard icon={Package} accent="gold" label="Valor del inventario"
              value={money(data.valor_inv)} sub={`Potencial: ${money(data.ganancia_potencial)}`} />
            <StatCard icon={AlertTriangle} accent="danger" label="Productos con poco stock"
              value={data.poco_stock} sub={`${data.por_caducar} por caducar en 30 días${data.caducados > 0 ? ` · ${data.caducados} ya caducados` : ''}`} />
          </div>

          <div className="grid grid-2 mt-24">
            <Card>
              <CardHeader icon={ShoppingCart} title="Últimas ventas"
                action={<Link to="/cortes" className="btn btn-ghost btn-sm">Ver cortes <ArrowRight size={14} /></Link>} />
              {data.ultimas_ventas.length === 0 ? (
                <EmptyState icon={ShoppingCart} title="Aún no hay ventas" description="Registra tu primera venta desde el punto de venta." />
              ) : (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Ticket</th><th>Fecha</th><th>Productos</th><th>Total</th><th>Ganancia</th></tr></thead>
                    <tbody>
                      {data.ultimas_ventas.map((v) => (
                        <tr key={v.id}>
                          <td>#{v.id}</td>
                          <td className="text-muted">{dateTime(v.fecha)}</td>
                          <td>{v.num_productos}</td>
                          <td>{money(v.total)}</td>
                          <td><Badge tone="sage">{money(v.ganancia_total)}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader icon={Sparkles} title="Productos más vendidos" />
              {data.top_productos.length === 0 ? (
                <EmptyState icon={Layers} title="Sin historial todavía" />
              ) : (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Producto</th><th>Piezas vendidas</th><th>Ganancia</th></tr></thead>
                    <tbody>
                      {data.top_productos.map((p, i) => (
                        <tr key={i}>
                          <td>{p.nombre}</td>
                          <td>{p.total_vendido}{Number(p.total_vendido_gramos) > 0 ? ` · ${Number(p.total_vendido_gramos)}g` : ''}</td>
                          <td><Badge tone="gold">{money(p.ganancia)}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-3 mt-24">
            <Card className="card-pad">
              <div className="flex items-center gap-12">
                <div className="stat-card-icon" style={{ background: 'var(--color-lavender-soft)', color: 'var(--color-lavender-strong)' }}>
                  <Layers size={17} />
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>{data.total_productos}</div>
                  <div className="text-muted" style={{ fontSize: 12.5 }}>Productos activos</div>
                </div>
              </div>
            </Card>
            <Card className="card-pad">
              <div className="flex items-center gap-12">
                <div className="stat-card-icon" style={{ background: 'var(--color-danger-soft)', color: 'var(--color-danger-strong)' }}>
                  <CalendarClock size={17} />
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>{data.por_caducar}</div>
                  <div className="text-muted" style={{ fontSize: 12.5 }}>
                    Caducan en 30 días{data.caducados > 0 && <span style={{ color: 'var(--color-danger-strong)' }}> · {data.caducados} ya caducados</span>}
                  </div>
                </div>
              </div>
            </Card>
            <Card className="card-pad">
              <div className="flex items-center gap-12">
                <div className="stat-card-icon" style={{ background: 'var(--color-sage-soft)', color: 'var(--color-sage-strong)' }}>
                  <TrendingUp size={17} />
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>{money(data.ventas_semana)}</div>
                  <div className="text-muted" style={{ fontSize: 12.5 }}>Ventas últimos 7 días</div>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
    </Layout>
  );
}
