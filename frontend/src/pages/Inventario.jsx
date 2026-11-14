import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, AlertTriangle, DollarSign, TrendingUp, Layers, Pencil, Scale, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, StatCard, Button, IconButton, Modal, Field, Input, Select, SearchInput, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { useNotificaciones } from '../hooks/useNotificaciones.jsx';
import { inventarioApi, categoriasApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money } from '../utils/format.js';

const ESTADOS = [
  { value: '', label: 'Todos' }, { value: 'agotado', label: 'Agotados' },
  { value: 'bajo', label: 'Stock bajo' }, { value: 'ok', label: 'Stock saludable' }, { value: 'caduca', label: 'Por caducar' },
];

export default function Inventario() {
  const [buscar, setBuscar] = useState('');
  const [cat, setCat] = useState('');
  const [estado, setEstado] = useState('');
  const { data, loading, reload } = useFetch(() => inventarioApi.listar({ buscar, cat, estado }), [buscar, cat, estado]);
  const { data: categorias } = useFetch(categoriasApi.listar, []);
  const notify = useToast();
  const notif = useNotificaciones();
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState(false);

  const abrirAjuste = (p) => setModal({
    ...p,
    fecha_caducidad: p.fecha_caducidad ? p.fecha_caducidad.slice(0, 10) : '',
    stock_nuevo: p.stock_piezas,
    stock_nuevo_gramos: p.stock_gramos,
    stock_minimo: p.stock_minimo ?? '',
    stock_minimo_gramos: p.stock_minimo_gramos ?? '',
    motivo: '',
  });

  const esGranel = modal?.tipo_venta === 'granel';

  const guardar = async () => {
    setSaving(true);
    try {
      const payload = esGranel ? {
        stock_nuevo_gramos: Number(modal.stock_nuevo_gramos),
        precio_venta_granel_100g: Number(modal.precio_venta_granel_100g),
        precio_compra_paquete: Number(modal.precio_compra_paquete),
        gramaje_paquete: Number(modal.gramaje_paquete),
        stock_minimo_gramos: modal.stock_minimo_gramos === '' ? null : Number(modal.stock_minimo_gramos),
        fecha_caducidad: modal.fecha_caducidad || null, motivo: modal.motivo,
      } : {
        stock_nuevo: Number(modal.stock_nuevo),
        precio_venta_pieza: Number(modal.precio_venta_pieza),
        precio_compra_paquete: Number(modal.precio_compra_paquete),
        piezas_por_paquete: Number(modal.piezas_por_paquete),
        stock_minimo: modal.stock_minimo === '' ? null : Number(modal.stock_minimo),
        fecha_caducidad: modal.fecha_caducidad || null, motivo: modal.motivo,
      };
      await inventarioApi.ajustar(modal.id, payload);
      notify('Inventario actualizado');
      setModal(null);
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout title="Inventario" subtitle="Control de existencias y valorización">
      {data && (
        <div className="grid grid-4">
          <StatCard icon={Layers} accent="lavender" label="Productos" value={data.totales.total_prods} sub={`${data.totales.total_piezas} pzas · ${data.totales.total_gramos}g a granel`} />
          <StatCard icon={DollarSign} accent="rose" label="Valor a precio venta" value={money(data.totales.valor_venta)} />
          <StatCard icon={Boxes} accent="gold" label="Valor a costo" value={money(data.totales.valor_costo)} />
          <StatCard icon={TrendingUp} accent="sage" label="Ganancia potencial" value={money(data.totales.ganancia_potencial)} />
        </div>
      )}

      {data?.alertas_recompra?.length > 0 && (
        <Card className="mt-24">
          <div className="collapsible-header" onClick={() => setSugerenciasAbiertas((v) => !v)}>
            <CardHeader icon={AlertTriangle} title={`Sugerencias de recompra (${data.alertas_recompra.length})`} />
            <Link to="/recompras?sugeridos=1" className="btn btn-sm btn-secondary" onClick={(e) => e.stopPropagation()}
              title="Abre una recompra ya llena con lo que falta" style={{ marginLeft: 'auto', marginRight: 8 }}>
              <RefreshCw size={14} /> Resurtir lo que falta
            </Link>
            <button className="collapsible-toggle" type="button">
              {sugerenciasAbiertas ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {sugerenciasAbiertas ? 'Ocultar' : 'Ver'}
            </button>
          </div>
          {sugerenciasAbiertas && (
            <div className="card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
              {data.alertas_recompra.map((a) => (
                <Badge key={`${a.tipo_venta}-${a.id}`} tone={a.tipo_alerta === 'agotado' ? 'danger' : 'gold'}>
                  {a.nombre} · {a.tipo_venta === 'granel' ? `${a.stock_gramos}g` : `${a.stock_piezas} pzas`}
                </Badge>
              ))}
            </div>
          )}
        </Card>
      )}

      <div className="toolbar mt-24">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar producto…" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: 180 }}>
          <option value="">Todas las categorías</option>
          {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </Select>
        <Select value={estado} onChange={(e) => setEstado(e.target.value)} style={{ width: 180 }}>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </Select>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!data || data.productos.length === 0) && <EmptyState icon={Boxes} title="Sin productos que mostrar" />}
        {!loading && data && data.productos.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Producto</th><th>Categoría</th><th>Stock</th><th>Costo unitario</th><th>Precio venta</th><th></th></tr></thead>
              <tbody>
                {data.productos.map((p) => {
                  const granel = p.tipo_venta === 'granel';
                  const bajo = granel ? p.stock_gramos <= (p.stock_minimo_gramos ?? 200) : p.stock_piezas <= (p.stock_minimo ?? 5);
                  const agotado = granel ? p.stock_gramos <= 0 : p.stock_piezas === 0;
                  const costoUnitario = granel
                    ? (p.precio_compra_paquete / (p.gramaje_paquete || 1)) * 100
                    : p.precio_compra_paquete / (p.piezas_por_paquete || 1);
                  return (
                    <tr key={p.id}>
                      <td>
                        {p.nombre}
                        <div className="text-muted" style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                          {granel && <Scale size={11} />}
                          {p.prov_nombre || 'Sin proveedor'}
                        </div>
                      </td>
                      <td>{p.cat_nombre ? <Badge tone="lav">{p.cat_nombre}</Badge> : '—'}</td>
                      <td>
                        {agotado ? <Badge tone="danger">Agotado</Badge>
                          : bajo ? <Badge tone="gold">{granel ? `${p.stock_gramos}g` : `${p.stock_piezas} pzas`}</Badge>
                          : <Badge tone="sage">{granel ? `${p.stock_gramos}g` : `${p.stock_piezas} pzas`}</Badge>}
                      </td>
                      <td className="text-muted">{money(costoUnitario)}{granel ? ' /100g' : ''}</td>
                      <td>{granel ? `${money(p.precio_venta_granel_100g)} /100g` : money(p.precio_venta_pieza)}</td>
                      <td><IconButton icon={Pencil} onClick={() => abrirAjuste(p)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={`Ajustar · ${modal?.nombre || ''}`}
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
        </>}
      >
        {modal && (esGranel ? (
          <>
            <div className="grid grid-2">
              <Field label="Stock actual (gramos)"><Input type="number" step="0.01" value={modal.stock_nuevo_gramos} onChange={(e) => setModal({ ...modal, stock_nuevo_gramos: e.target.value })} /></Field>
              <Field label="Gramaje del paquete (g)"><Input type="number" step="0.01" value={modal.gramaje_paquete} onChange={(e) => setModal({ ...modal, gramaje_paquete: e.target.value })} /></Field>
            </div>
            <div className="grid grid-2">
              <Field label="Costo del paquete/bolsa"><Input type="number" step="0.01" value={modal.precio_compra_paquete} onChange={(e) => setModal({ ...modal, precio_compra_paquete: e.target.value })} /></Field>
              <Field label="Precio venta / 100g"><Input type="number" step="0.01" value={modal.precio_venta_granel_100g} onChange={(e) => setModal({ ...modal, precio_venta_granel_100g: e.target.value })} /></Field>
            </div>
            <div className="grid grid-2">
              <Field label="Umbral de alerta (g)"><Input type="number" placeholder="Default: 200" value={modal.stock_minimo_gramos} onChange={(e) => setModal({ ...modal, stock_minimo_gramos: e.target.value })} /></Field>
              <Field label="Fecha de caducidad"><Input type="date" value={modal.fecha_caducidad} onChange={(e) => setModal({ ...modal, fecha_caducidad: e.target.value })} /></Field>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-2">
              <Field label="Stock actual (piezas)"><Input type="number" value={modal.stock_nuevo} onChange={(e) => setModal({ ...modal, stock_nuevo: e.target.value })} /></Field>
              <Field label="Piezas por paquete"><Input type="number" value={modal.piezas_por_paquete} onChange={(e) => setModal({ ...modal, piezas_por_paquete: e.target.value })} /></Field>
            </div>
            <div className="grid grid-2">
              <Field label="Precio compra (paquete)"><Input type="number" step="0.01" value={modal.precio_compra_paquete} onChange={(e) => setModal({ ...modal, precio_compra_paquete: e.target.value })} /></Field>
              <Field label="Precio venta (pieza)"><Input type="number" step="0.01" value={modal.precio_venta_pieza} onChange={(e) => setModal({ ...modal, precio_venta_pieza: e.target.value })} /></Field>
            </div>
            <div className="grid grid-2">
              <Field label="Umbral de alerta (pzas)"><Input type="number" placeholder="Default: 5" value={modal.stock_minimo} onChange={(e) => setModal({ ...modal, stock_minimo: e.target.value })} /></Field>
              <Field label="Fecha de caducidad"><Input type="date" value={modal.fecha_caducidad} onChange={(e) => setModal({ ...modal, fecha_caducidad: e.target.value })} /></Field>
            </div>
          </>
        ))}
        {modal && <Field label="Motivo del ajuste (opcional)"><Input value={modal.motivo} onChange={(e) => setModal({ ...modal, motivo: e.target.value })} placeholder="Ej. Conteo físico, merma, etc." /></Field>}
      </Modal>
    </Layout>
  );
}
