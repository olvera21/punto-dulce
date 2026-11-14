import React, { useState } from 'react';
import { Percent, Plus, Pencil, Trash2, Power } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Select, Textarea, EmptyState, LoadingRow, Badge, ProductMultiSearchSelect } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { promocionesApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, parseDate } from '../utils/format.js';

const TIPOS = [
  { value: 'cantidad', label: 'Por cantidad (ej. 3x$10)' },
  { value: 'descuento_pct', label: 'Descuento por porcentaje' },
  { value: 'precio_especial', label: 'Precio especial por pieza' },
  { value: 'combo', label: 'Combo' },
];

const emptyForm = { nombre: '', descripcion: '', tipo: 'cantidad', cantidad_minima: 1, cantidad_promo: 3, precio_promo: 10, descuento_pct: 0, mezcla_productos: false, fecha_inicio: '', fecha_fin: '', notas: '', producto_ids: [] };

export default function Promociones() {
  const { data, loading, reload } = useFetch(promocionesApi.listar, []);
  const { data: productos } = useFetch(promocionesApi.productosDisponibles, []);
  const notify = useToast();
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);

  const abrirNueva = () => setModal({ ...emptyForm });
  const abrirEditar = async (p) => {
    try {
      const res = await promocionesApi.obtener(p.id);
      setModal({ ...res.data, producto_ids: res.data.productos.map((x) => x.producto_id), fecha_inicio: res.data.fecha_inicio?.slice(0, 10) || '', fecha_fin: res.data.fecha_fin?.slice(0, 10) || '' });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const guardar = async () => {
    if (!modal.nombre?.trim()) return notify('El nombre es obligatorio', 'error');
    if (modal.producto_ids.length === 0) return notify('Selecciona al menos un producto', 'error');
    setSaving(true);
    try {
      const payload = { ...modal, fecha_inicio: modal.fecha_inicio || null, fecha_fin: modal.fecha_fin || null };
      if (modal.id) await promocionesApi.actualizar(modal.id, payload);
      else await promocionesApi.crear(payload);
      notify(modal.id ? 'Promoción actualizada' : 'Promoción creada');
      setModal(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActiva = async (p) => {
    try {
      await promocionesApi.cambiarEstado(p.id, !p.activa);
      notify(p.activa ? 'Promoción desactivada' : 'Promoción activada');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const eliminar = async (p) => {
    if (!confirm(`¿Eliminar la promoción "${p.nombre}"?`)) return;
    try {
      await promocionesApi.eliminar(p.id);
      notify('Promoción eliminada');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const toggleProducto = (id) => {
    setModal((m) => ({ ...m, producto_ids: m.producto_ids.includes(id) ? m.producto_ids.filter((x) => x !== id) : [...m.producto_ids, id] }));
  };

  return (
    <Layout title="Promociones" subtitle="Ofertas activas en el punto de venta">
      <div className="page-header"><div /><Button icon={Plus} onClick={abrirNueva}>Nueva promoción</Button></div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!data || data.length === 0) && <EmptyState icon={Percent} title="Sin promociones" description="Crea ofertas por cantidad, descuento o precio especial." />}
        {!loading && data && data.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Promoción</th><th>Tipo</th><th>Productos</th><th>Vigencia</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <td>{p.nombre}</td>
                    <td>
                      <Badge tone="lav">{TIPOS.find((t) => t.value === p.tipo)?.label.split(' ')[0] || p.tipo}</Badge>
                      {p.mezcla_productos && <Badge tone="gold" style={{ marginLeft: 6 }}>mezcla</Badge>}
                    </td>
                    <td className="text-muted" style={{ maxWidth: 220 }}>{p.productos_nombres || '—'}</td>
                    <td className="text-muted" style={{ fontSize: 12 }}>
                      {p.fecha_inicio ? parseDate(p.fecha_inicio).toLocaleDateString('es-MX') : 'Sin inicio'} — {p.fecha_fin ? parseDate(p.fecha_fin).toLocaleDateString('es-MX') : 'Sin fin'}
                    </td>
                    <td>{p.activa ? <Badge tone="sage">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        <IconButton icon={Power} onClick={() => toggleActiva(p)} />
                        <IconButton icon={Pencil} onClick={() => abrirEditar(p)} />
                        <IconButton icon={Trash2} onClick={() => eliminar(p)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.id ? 'Editar promoción' : 'Nueva promoción'}
        width="640px"
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <Field label="Nombre"><Input value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} placeholder="Ej. 3 chicles por $10" /></Field>
            <Field label="Tipo de promoción">
              <Select value={modal.tipo} onChange={(e) => setModal({ ...modal, tipo: e.target.value })}>
                {TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>

            {(modal.tipo === 'cantidad' || modal.tipo === 'combo') && (
              <>
                <div className="grid grid-3">
                  <Field label="Cantidad mínima"><Input type="number" value={modal.cantidad_minima} onChange={(e) => setModal({ ...modal, cantidad_minima: e.target.value })} /></Field>
                  <Field label="Piezas de la promo"><Input type="number" value={modal.cantidad_promo} onChange={(e) => setModal({ ...modal, cantidad_promo: e.target.value })} /></Field>
                  <Field label="Precio de la promo"><Input type="number" step="0.01" value={modal.precio_promo} onChange={(e) => setModal({ ...modal, precio_promo: e.target.value })} /></Field>
                </div>
                <label className="flex items-center gap-8" style={{ fontSize: 13, cursor: 'pointer', padding: '2px 0' }}>
                  <input type="checkbox" checked={!!modal.mezcla_productos} onChange={(e) => setModal({ ...modal, mezcla_productos: e.target.checked })} />
                  <span>
                    Mezclar productos <span className="text-muted">— la cantidad se cuenta combinando cualquiera de los productos seleccionados (ej. 1 paleta blanca + 1 azul = 2 piezas)</span>
                  </span>
                </label>
              </>
            )}
            {modal.tipo === 'descuento_pct' && (
              <div className="grid grid-2">
                <Field label="Cantidad mínima"><Input type="number" value={modal.cantidad_minima} onChange={(e) => setModal({ ...modal, cantidad_minima: e.target.value })} /></Field>
                <Field label="% de descuento"><Input type="number" step="0.01" value={modal.descuento_pct} onChange={(e) => setModal({ ...modal, descuento_pct: e.target.value })} /></Field>
              </div>
            )}
            {modal.tipo === 'precio_especial' && (
              <div className="grid grid-2">
                <Field label="Cantidad mínima"><Input type="number" value={modal.cantidad_minima} onChange={(e) => setModal({ ...modal, cantidad_minima: e.target.value })} /></Field>
                <Field label="Precio especial por pieza"><Input type="number" step="0.01" value={modal.precio_promo} onChange={(e) => setModal({ ...modal, precio_promo: e.target.value })} /></Field>
              </div>
            )}

            <div className="grid grid-2">
              <Field label="Vigencia desde (opcional)"><Input type="date" value={modal.fecha_inicio} onChange={(e) => setModal({ ...modal, fecha_inicio: e.target.value })} /></Field>
              <Field label="Vigencia hasta (opcional)"><Input type="date" value={modal.fecha_fin} onChange={(e) => setModal({ ...modal, fecha_fin: e.target.value })} /></Field>
            </div>

            <Field label={`Productos incluidos (${modal.producto_ids.length} seleccionados)`}>
              <ProductMultiSearchSelect
                products={productos || []}
                values={modal.producto_ids}
                onToggle={toggleProducto}
                renderExtra={(p) => money(p.precio_venta_pieza)}
              />
            </Field>

            <Field label="Notas (opcional)"><Textarea value={modal.notas || ''} onChange={(e) => setModal({ ...modal, notas: e.target.value })} /></Field>
          </>
        )}
      </Modal>
    </Layout>
  );
}
