import React, { useState } from 'react';
import { ClipboardList, Plus, Pencil, Trash2, CheckCircle2 } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Select, Textarea, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { solicitadosApi, categoriasApi, proveedoresApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { dateShort } from '../utils/format.js';

const PRIORIDAD_TONE = { alta: 'danger', media: 'gold', baja: 'sage' };
const emptyForm = { nombre: '', descripcion: '', cantidad_estimada: 1, prioridad: 'media', categoria_id: '', proveedor_id: '', notas: '' };

export default function Solicitados() {
  const [estado, setEstado] = useState('');
  const { data, loading, reload } = useFetch(() => solicitadosApi.listar(estado ? { estado } : {}), [estado]);
  const { data: categorias } = useFetch(categoriasApi.listar, []);
  const { data: proveedores } = useFetch(() => proveedoresApi.listar(), []);
  const notify = useToast();
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);

  const abrirNueva = () => setModal({ ...emptyForm });
  const abrirEditar = (s) => setModal({ ...s });

  const guardar = async () => {
    if (!modal.nombre?.trim()) return notify('El nombre es obligatorio', 'error');
    setSaving(true);
    try {
      const payload = { ...modal, categoria_id: modal.categoria_id || null, proveedor_id: modal.proveedor_id || null };
      if (modal.id) await solicitadosApi.actualizar(modal.id, payload);
      else await solicitadosApi.crear(payload);
      notify(modal.id ? 'Solicitud actualizada' : 'Solicitud creada');
      setModal(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const surtir = async (s) => {
    try { await solicitadosApi.marcarSurtido(s.id); notify('Marcado como surtido'); reload(); }
    catch (err) { notify(err.message, 'error'); }
  };

  const eliminar = async (s) => {
    if (!confirm(`¿Eliminar la solicitud de "${s.nombre}"?`)) return;
    try { await solicitadosApi.eliminar(s.id); notify('Solicitud eliminada'); reload(); }
    catch (err) { notify(err.message, 'error'); }
  };

  return (
    <Layout title="Productos solicitados" subtitle="Lista de deseos de tus clientes">
      <div className="toolbar">
        <Select value={estado} onChange={(e) => setEstado(e.target.value)} style={{ width: 200 }}>
          <option value="">Todos los estados</option>
          <option value="pendiente">Pendientes</option>
          <option value="surtido">Surtidos</option>
          <option value="cancelado">Cancelados</option>
        </Select>
        <Button icon={Plus} onClick={abrirNueva}>Nueva solicitud</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!data || data.items.length === 0) && <EmptyState icon={ClipboardList} title="Sin solicitudes" />}
        {!loading && data && data.items.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Producto</th><th>Cantidad</th><th>Prioridad</th><th>Estado</th><th>Fecha</th><th></th></tr></thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <td>{s.nombre}<div className="text-muted" style={{ fontSize: 11.5 }}>{s.cat_nombre || 'Sin categoría'}</div></td>
                    <td>{s.cantidad_estimada}</td>
                    <td><Badge tone={PRIORIDAD_TONE[s.prioridad]}>{s.prioridad}</Badge></td>
                    <td><Badge tone={s.estado === 'surtido' ? 'sage' : s.estado === 'cancelado' ? 'danger' : undefined}>{s.estado}</Badge></td>
                    <td className="text-muted">{dateShort(s.fecha_solicitud)}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        {s.estado === 'pendiente' && <IconButton icon={CheckCircle2} onClick={() => surtir(s)} title="Marcar surtido" />}
                        <IconButton icon={Pencil} onClick={() => abrirEditar(s)} />
                        <IconButton icon={Trash2} onClick={() => eliminar(s)} />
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
        title={modal?.id ? 'Editar solicitud' : 'Nueva solicitud'}
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <Field label="Producto"><Input value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></Field>
            <div className="grid grid-2">
              <Field label="Cantidad estimada"><Input type="number" value={modal.cantidad_estimada} onChange={(e) => setModal({ ...modal, cantidad_estimada: e.target.value })} /></Field>
              <Field label="Prioridad">
                <Select value={modal.prioridad} onChange={(e) => setModal({ ...modal, prioridad: e.target.value })}>
                  <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
                </Select>
              </Field>
            </div>
            <div className="grid grid-2">
              <Field label="Categoría">
                <Select value={modal.categoria_id || ''} onChange={(e) => setModal({ ...modal, categoria_id: e.target.value })}>
                  <option value="">Sin categoría</option>
                  {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </Select>
              </Field>
              <Field label="Proveedor sugerido">
                <Select value={modal.proveedor_id || ''} onChange={(e) => setModal({ ...modal, proveedor_id: e.target.value })}>
                  <option value="">Sin proveedor</option>
                  {proveedores?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Notas"><Textarea value={modal.notas || ''} onChange={(e) => setModal({ ...modal, notas: e.target.value })} /></Field>
          </>
        )}
      </Modal>
    </Layout>
  );
}
