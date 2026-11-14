import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tags, Plus, Pencil, Trash2, Layers, PackageX, RefreshCw, Package } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Select, SearchInput, EmptyState, LoadingRow, Badge, StatCard } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { categoriasApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';

// Paleta amplia y bien distinguible entre sí (antes solo había 6 tonos muy parecidos).
const COLORES = [
  '#e74c3c', '#e67e22', '#f39c12', '#f1c40f', '#2ecc71', '#27ae60',
  '#1abc9c', '#00bcd4', '#3498db', '#2c6fbb', '#9b59b6', '#8e44ad',
  '#e91e63', '#C89AA1', '#9FB596', '#C9A968', '#ABA0CC', '#795548',
  '#34495e', '#6c757d',
];

const ORDENES = [
  { value: 'nombre', label: 'Nombre (A-Z)' },
  { value: 'productos', label: 'Más productos' },
  { value: 'agotados', label: 'Más agotados' },
];

export default function Categorias() {
  const { data, loading, reload } = useFetch(categoriasApi.listar, []);
  const notify = useToast();
  const [modal, setModal] = useState(null); // null | {} | {id,...}
  const [saving, setSaving] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [orden, setOrden] = useState('nombre');

  const lista = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const filtradas = (data || []).filter((c) => !q || c.nombre.toLowerCase().includes(q));
    const cmp = {
      nombre: (a, b) => a.nombre.localeCompare(b.nombre),
      productos: (a, b) => b.num_productos - a.num_productos || a.nombre.localeCompare(b.nombre),
      agotados: (a, b) => b.agotados - a.agotados || a.nombre.localeCompare(b.nombre),
    }[orden];
    return [...filtradas].sort(cmp);
  }, [data, buscar, orden]);

  const resumen = useMemo(() => ({
    total: data?.length || 0,
    vacias: (data || []).filter((c) => c.num_productos === 0).length,
    conAgotados: (data || []).filter((c) => c.agotados > 0).length,
  }), [data]);

  const abrirNueva = () => setModal({ nombre: '', color: COLORES[(data?.length || 0) % COLORES.length] });
  const abrirEditar = (c) => setModal({ ...c });

  const guardar = async () => {
    const nombre = modal.nombre?.trim();
    if (!nombre) return notify('El nombre es obligatorio', 'error');
    const repetida = (data || []).find((c) => c.nombre.trim().toLowerCase() === nombre.toLowerCase() && c.id !== modal.id);
    if (repetida && !confirm(`Ya existe una categoría llamada "${repetida.nombre}". ¿Guardar de todos modos?`)) return;
    setSaving(true);
    try {
      const payload = { nombre, color: modal.color };
      if (modal.id) await categoriasApi.actualizar(modal.id, payload);
      else await categoriasApi.crear(payload);
      notify(modal.id ? 'Categoría actualizada' : 'Categoría creada');
      setModal(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (c) => {
    if (c.num_productos > 0) return notify(`"${c.nombre}" tiene ${c.num_productos} producto(s) activos: muévelos a otra categoría antes de eliminarla`, 'error');
    if (!confirm(`¿Eliminar la categoría "${c.nombre}"?`)) return;
    try {
      await categoriasApi.eliminar(c.id);
      notify('Categoría eliminada');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <Layout title="Categorías" subtitle="Organiza tu catálogo de productos">
      {data && (
        <div className="grid grid-3">
          <StatCard icon={Tags} accent="lavender" label="Categorías" value={resumen.total} />
          <StatCard icon={PackageX} accent="danger" label="Con productos agotados" value={resumen.conAgotados}
            sub="Ordena por «Más agotados» para resurtirlas" />
          <StatCard icon={Layers} accent="gold" label="Sin productos activos" value={resumen.vacias}
            sub={resumen.vacias > 0 ? 'Puedes eliminarlas si ya no las usas' : undefined} />
        </div>
      )}

      <div className="toolbar mt-24">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar categoría…" />
        <Select value={orden} onChange={(e) => setOrden(e.target.value)} style={{ width: 170 }}>
          {ORDENES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <div style={{ flex: 1 }} />
        <Button icon={Plus} onClick={abrirNueva}>Nueva categoría</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && lista.length === 0 && (
          <EmptyState icon={Tags} title={buscar ? 'Ninguna categoría coincide' : 'Sin categorías'}
            description={buscar ? 'Prueba con otro nombre.' : 'Crea tu primera categoría para organizar los productos.'} />
        )}
        {!loading && lista.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Categoría</th><th>Productos activos</th><th>Agotados</th><th></th></tr></thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex items-center gap-12">
                        <span style={{ width: 14, height: 14, borderRadius: 5, background: c.color, display: 'inline-block', flexShrink: 0 }} />
                        <span style={{ fontWeight: 600 }}>{c.nombre}</span>
                      </div>
                    </td>
                    <td className="text-muted">
                      {c.num_productos > 0
                        ? <Link to={`/productos?categoria_id=${c.id}`} title="Ver sus productos"><Layers size={13} style={{ verticalAlign: -2, marginRight: 4 }} />{c.num_productos}</Link>
                        : <span className="text-faint">0</span>}
                    </td>
                    <td>{c.agotados > 0 ? <Badge tone="danger">{c.agotados} agotado(s)</Badge> : <span className="text-faint">—</span>}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        {c.num_productos > 0 && (
                          <>
                            <Link to={`/productos?categoria_id=${c.id}`} className="btn btn-ghost btn-sm" title="Ver productos"><Package size={14} /></Link>
                            <Link to={`/recompras?categoria=${c.id}`} className="btn btn-ghost btn-sm" title="Resurtir esta categoría"><RefreshCw size={14} /> Resurtir</Link>
                          </>
                        )}
                        <IconButton icon={Pencil} onClick={() => abrirEditar(c)} title="Editar" />
                        <IconButton icon={Trash2} onClick={() => eliminar(c)} title="Eliminar" />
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
        title={modal?.id ? 'Editar categoría' : 'Nueva categoría'}
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <Field label="Nombre">
              <Input value={modal.nombre} maxLength={100} autoFocus onChange={(e) => setModal({ ...modal, nombre: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && guardar()} placeholder="Ej. Barcel, Dulces, Bebidas" />
            </Field>
            <Field label="Color (así se verá en el punto de venta)">
              <div className="color-swatches">
                {COLORES.map((c) => (
                  <button key={c} type="button" title={c} onClick={() => setModal({ ...modal, color: c })}
                    className={`color-swatch ${modal.color?.toLowerCase() === c.toLowerCase() ? 'active' : ''}`} style={{ background: c }} />
                ))}
                <label className="color-swatch" title="Elegir otro color"
                  style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)', position: 'relative', overflow: 'hidden' }}>
                  <input type="color" value={modal.color || '#6c757d'} onChange={(e) => setModal({ ...modal, color: e.target.value })}
                    style={{ opacity: 0, position: 'absolute', inset: 0, cursor: 'pointer' }} />
                </label>
              </div>
            </Field>
            <div className="flex items-center gap-8" style={{ fontSize: 12.5 }}>
              <span className="text-muted">Vista previa:</span>
              <span className="cat-preview">
                <span className="pos-chip-dot" style={{ background: modal.color }} />
                {modal.nombre?.trim() || 'Nombre de la categoría'}
              </span>
            </div>
          </>
        )}
      </Modal>
    </Layout>
  );
}
