import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Truck, Plus, Pencil, Trash2, Phone, User, RefreshCw } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Textarea, Select, SearchInput, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { proveedoresApi, categoriasApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';

export default function Proveedores() {
  const [buscar, setBuscar] = useState('');
  const { data, loading, reload } = useFetch(() => proveedoresApi.listar({ buscar }), [buscar]);
  const { data: categorias } = useFetch(categoriasApi.listar, []);
  const notify = useToast();
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);

  const abrirNuevo = () => setModal({ nombre: '', telefono: '', contacto: '', notas: '', categoria_id: '', incluir_en_reposicion: true });
  const abrirEditar = (p) => setModal({ ...p });

  const guardar = async () => {
    if (!modal.nombre?.trim()) return notify('El nombre es obligatorio', 'error');
    setSaving(true);
    try {
      const payload = { ...modal, categoria_id: modal.categoria_id || null };
      if (modal.id) await proveedoresApi.actualizar(modal.id, payload);
      else await proveedoresApi.crear(payload);
      notify(modal.id ? 'Proveedor actualizado' : 'Proveedor creado');
      setModal(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (p) => {
    if (!confirm(`¿Eliminar al proveedor "${p.nombre}"?`)) return;
    try {
      await proveedoresApi.eliminar(p.id);
      notify('Proveedor eliminado');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <Layout title="Proveedores" subtitle="Contactos y fuentes de tu mercancía">
      <div className="toolbar">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar proveedor…" />
        <Button icon={Plus} onClick={abrirNuevo}>Nuevo proveedor</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!data || data.length === 0) && (
          <EmptyState icon={Truck} title="Sin proveedores" description="Agrega el primero para empezar a registrar recompras." />
        )}
        {!loading && data && data.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Proveedor</th><th>Contacto</th><th>Categoría</th><th>Productos</th><th></th></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="flex items-center gap-8">
                        {p.nombre}
                        {p.incluir_en_reposicion === false && <Badge tone="gold" title="No se suma en Reinversión por proveedor">No se resurte</Badge>}
                      </div>
                      {p.telefono && <div className="text-muted" style={{ fontSize: 12 }}><Phone size={11} style={{ verticalAlign: -1 }} /> {p.telefono}</div>}
                    </td>
                    <td className="text-muted">{p.contacto ? <><User size={12} style={{ verticalAlign: -2 }} /> {p.contacto}</> : '—'}</td>
                    <td>{p.cat_nombre ? <Badge tone="lav">{p.cat_nombre}</Badge> : <span className="text-faint">Sin categoría</span>}</td>
                    <td>{p.num_productos}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        {p.num_productos > 0 && (
                          <Link to={`/recompras?proveedor=${p.id}`} className="btn btn-ghost btn-sm" title="Registrar una recompra con lo que le falta">
                            <RefreshCw size={14} /> Resurtir
                          </Link>
                        )}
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
        title={modal?.id ? 'Editar proveedor' : 'Nuevo proveedor'}
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <Field label="Nombre"><Input value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></Field>
            <div className="grid grid-2">
              <Field label="Teléfono"><Input value={modal.telefono || ''} onChange={(e) => setModal({ ...modal, telefono: e.target.value })} /></Field>
              <Field label="Persona de contacto"><Input value={modal.contacto || ''} onChange={(e) => setModal({ ...modal, contacto: e.target.value })} /></Field>
            </div>
            <Field label="Categoría principal">
              <Select value={modal.categoria_id || ''} onChange={(e) => setModal({ ...modal, categoria_id: e.target.value })}>
                <option value="">Sin categoría</option>
                {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </Select>
            </Field>
            <Field label="Notas"><Textarea value={modal.notas || ''} onChange={(e) => setModal({ ...modal, notas: e.target.value })} placeholder="Días de visita, pedido mínimo, etc." /></Field>
            <label className="checkbox-row">
              <input type="checkbox" checked={modal.incluir_en_reposicion !== false}
                onChange={(e) => setModal({ ...modal, incluir_en_reposicion: e.target.checked })} />
              <span>
                Incluir en <strong>Reinversión por proveedor</strong>
                <span className="text-muted"> — desmárcalo para servicios o cosas que no se resurten (ej. copias, impresiones)</span>
              </span>
            </label>
          </>
        )}
      </Modal>
    </Layout>
  );
}
