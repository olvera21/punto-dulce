import React from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, BarChart, Bar } from 'recharts';
import { TrendingUp, DollarSign, PiggyBank, Boxes, Truck, Award } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, StatCard, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { gananciasApi } from '../api/resources.js';
import { money, parseDate } from '../utils/format.js';

function TooltipBox({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--color-text)', color: '#fff', padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>
      <div>{parseDate(label).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })}</div>
      {payload.map((p) => <div key={p.dataKey}>{p.name}: {money(p.value)}</div>)}
    </div>
  );
}

export default function Ganancias() {
  const { data, loading } = useFetch(gananciasApi.resumen, []);

  return (
    <Layout title="Ganancias" subtitle="Rentabilidad del negocio a fondo">
      {loading && <LoadingRow />}
      {data && (
        <>
          <div className="grid grid-4">
            <StatCard icon={DollarSign} accent="rose" label="Ganancia de hoy" value={money(data.resumen.gan_hoy)} sub={`Ventas: ${money(data.resumen.ventas_hoy)}`} />
            <StatCard icon={TrendingUp} accent="sage" label="Ganancia del mes" value={money(data.resumen.gan_mes)} sub={`Ventas: ${money(data.resumen.ventas_mes)}`} />
            <StatCard icon={PiggyBank} accent="gold" label="Ganancia histórica" value={money(data.resumen.gan_total)} sub={`${data.resumen.dias_operando} días operando`} />
            <StatCard icon={Boxes} accent="lavender" label="Ganancia potencial en stock" value={money(data.resumen.gan_potencial)} sub={`Inversión: ${money(data.resumen.inversion_inventario)}`} />
          </div>

          <Card className="mt-24">
            <CardHeader icon={TrendingUp} title="Ganancia diaria (últimos 30 días)" />
            <div className="card-pad" style={{ height: 260 }}>
              {data.ganancia_diaria.length === 0 ? <EmptyState icon={TrendingUp} title="Aún no hay historial" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.ganancia_diaria}>
                    <defs>
                      <linearGradient id="ganFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--color-rose)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--color-rose)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-soft)" vertical={false} />
                    <XAxis dataKey="dia" tickFormatter={(d) => parseDate(d).getDate()} stroke="var(--color-text-faint)" fontSize={11} />
                    <YAxis stroke="var(--color-text-faint)" fontSize={11} width={70} tickFormatter={(v) => money(v)} />
                    <Tooltip content={<TooltipBox />} />
                    <Area type="monotone" dataKey="ganancia" name="Ganancia" stroke="var(--color-rose-strong)" strokeWidth={2} fill="url(#ganFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          <div className="grid grid-2 mt-24">
            <Card>
              <CardHeader icon={Truck} title="Ganancia por proveedor" />
              {data.por_proveedor.length === 0 ? <EmptyState icon={Truck} title="Sin datos" /> : (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Proveedor</th><th>Ganancia realizada</th><th>Inversión en stock</th></tr></thead>
                    <tbody>
                      {data.por_proveedor.map((p, i) => (
                        <tr key={i}><td>{p.proveedor}</td><td><Badge tone="sage">{money(p.ganancia_realizada)}</Badge></td><td className="text-muted">{money(p.inversion_stock)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader icon={Award} title="Productos más rentables" />
              {data.top_ganancia.length === 0 ? <EmptyState icon={Award} title="Sin historial de ventas" /> : (
                <div className="table-wrap">
                  <table className="dtable">
                    <thead><tr><th>Producto</th><th>Piezas</th><th>Ganancia</th></tr></thead>
                    <tbody>
                      {data.top_ganancia.slice(0, 8).map((p, i) => (
                        <tr key={i}><td>{p.nombre}</td><td>{p.piezas_vendidas}</td><td><Badge tone="gold">{money(p.ganancia)}</Badge></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card className="mt-24">
            <CardHeader icon={Boxes} title="Ganancia por categoría" />
            <div className="card-pad" style={{ height: 240 }}>
              {data.por_categoria.length === 0 ? <EmptyState icon={Boxes} title="Sin datos" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.por_categoria}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-soft)" vertical={false} />
                    <XAxis dataKey="nombre" stroke="var(--color-text-faint)" fontSize={11} />
                    <YAxis stroke="var(--color-text-faint)" fontSize={11} width={70} tickFormatter={(v) => money(v)} />
                    <Tooltip content={<TooltipBox />} />
                    <Bar dataKey="ganancia" name="Ganancia" fill="var(--color-sage)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </>
      )}
    </Layout>
  );
}
