import React, { useRef, useState } from 'react';
import { Package, Plus, Pencil, Trash2, ImagePlus, PackagePlus, Scale, Boxes } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Select, SearchInput, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { useNotificaciones } from '../hooks/useNotificaciones.jsx';
import { productosApi, categoriasApi, proveedoresApi, uploadsApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, parseDate } from '../utils/format.js';
import { IMG_BASE } from '../api/client.js';
import { useSearchParams } from 'react-router-dom';

const ESTADOS = [
  { value: '', label: 'Todos los estados' },
  { value: 'agotado', label: 'Agotados' },
  { value: 'bajo', label: 'Stock bajo' },
  { value: 'ok', label: 'Stock saludable' },
  { value: 'caduca', label: 'Por caducar (30 días)' },
];

const emptyForm = {
  nombre: '', categoria_id: '', proveedor_id: '', tipo_venta: 'pieza',
  precio_compra_paquete: '', piezas_por_paquete: '', precio_venta_pieza: '',
  gramaje_paquete: '', precio_venta_granel_100g: '',
  fecha_caducidad: '', stock_inicial: 0, stock_inicial_gramos: 0,
  stock_minimo: '', stock_minimo_gramos: '', imagen: '',
};

export default function Productos() {
  const [buscar, setBuscar] = useState('');
  // Permite abrir la lista ya filtrada, ej. desde Categorías: /productos?categoria_id=12
  const [searchParams] = useSearchParams();
  const [categoria_id, setCategoriaId] = useState(searchParams.get('categoria_id') || '');
  const [estado, setEstado] = useState('');
  const { data, loading, reload } = useFetch(() => productosApi.listar({ buscar, categoria_id, estado }), [buscar, categoria_id, estado]);
  const { data: categorias } = useFetch(categoriasApi.listar, []);
  const { data: proveedores } = useFetch(() => proveedoresApi.listar(), []);
  const notify = useToast();
  const notif = useNotificaciones();

  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [entradaModal, setEntradaModal] = useState(null); // producto seleccionado
  const fileRef = useRef(null);

  const abrirNuevo = () => setModal({ ...emptyForm });
  const abrirEditar = (p) => setModal({
    ...p,
    fecha_caducidad: p.fecha_caducidad ? p.fecha_caducidad.slice(0, 10) : '',
    stock_minimo: p.stock_minimo ?? '',
    stock_minimo_gramos: p.stock_minimo_gramos ?? '',
  });

  const subirImagen = async (file) => {
    setSubiendo(true);
    try {
      const res = await uploadsApi.subirImagen(file);
      setModal((m) => ({ ...m, imagen: res.data.filename }));
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubiendo(false);
    }
  };

  const esGranel = modal?.tipo_venta === 'granel';

  const guardar = async () => {
    if (!modal.nombre?.trim()) return notify('El nombre es obligatorio', 'error');
    if (!modal.proveedor_id) return notify('Elige el proveedor del producto (se usa para calcular cuánto separar para resurtir)', 'error');
    if (!modal.precio_compra_paquete) return notify('Indica el precio de compra del paquete', 'error');
    if (esGranel) {
      if (!modal.gramaje_paquete || !modal.precio_venta_granel_100g) {
        return notify('Completa el gramaje del paquete y el precio por cada 100g', 'error');
      }
    } else if (!modal.piezas_por_paquete || !modal.precio_venta_pieza) {
      return notify('Completa piezas por paquete y precio de venta', 'error');
    }

    setSaving(true);
    try {
      const payload = {
        ...modal,
        categoria_id: modal.categoria_id || null,
        proveedor_id: modal.proveedor_id || null,
        fecha_caducidad: modal.fecha_caducidad || null,
        stock_minimo: modal.stock_minimo === '' ? null : Number(modal.stock_minimo),
        stock_minimo_gramos: modal.stock_minimo_gramos === '' ? null : Number(modal.stock_minimo_gramos),
      };
      if (modal.id) await productosApi.actualizar(modal.id, payload);
      else await productosApi.crear(payload);
      notify(modal.id ? 'Producto actualizado' : 'Producto creado');
      setModal(null);
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (p) => {
    if (!confirm(`¿Dar de baja "${p.nombre}"?`)) return;
    try {
      await productosApi.eliminar(p.id);
      notify('Producto dado de baja');
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const guardarEntradaPieza = async (paquetes, precio, notas) => {
    try {
      await productosApi.agregarEntrada(entradaModal.id, { paquetes_comprados: Number(paquetes), precio_compra_paquete: precio ? Number(precio) : undefined, notas });
      notify('Stock actualizado');
      setEntradaModal(null);
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const guardarEntradaGranel = async (gramos, precio, notas) => {
    try {
      await productosApi.agregarEntrada(entradaModal.id, { gramos_comprados: Number(gramos), precio_compra_paquete: precio ? Number(precio) : undefined, notas });
      notify('Stock actualizado');
      setEntradaModal(null);
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <Layout title="Productos" subtitle="Catálogo completo de tu tienda">
      <div className="toolbar">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar producto…" />
        <Select value={categoria_id} onChange={(e) => setCategoriaId(e.target.value)} style={{ width: 180 }}>
          <option value="">Todas las categorías</option>
          {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </Select>
        <Select value={estado} onChange={(e) => setEstado(e.target.value)} style={{ width: 190 }}>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </Select>
        <Button icon={Plus} onClick={abrirNuevo}>Nuevo producto</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && (!data || data.length === 0) && (
          <EmptyState icon={Package} title="No hay productos" description="Ajusta los filtros o registra un nuevo producto." />
        )}
        {!loading && data && data.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th></th><th>Producto</th><th>Categoría</th><th>Precio venta</th><th>Stock</th><th>Caducidad</th><th></th></tr></thead>
              <tbody>
                {data.map((p) => {
                  const bajo = p.tipo_venta === 'granel'
                    ? p.stock_gramos <= (p.stock_minimo_gramos ?? 200)
                    : p.stock_piezas <= (p.stock_minimo ?? 5);
                  const agotado = p.tipo_venta === 'granel' ? p.stock_gramos <= 0 : p.stock_piezas === 0;
                  return (
                    <tr key={p.id}>
                      <td>
                        {p.imagen ? (
                          <img src={`${IMG_BASE}/uploads/${p.imagen}`} alt="" style={{ width: 36, height: 36, borderRadius: 9, objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: 36, height: 36, borderRadius: 9, background: 'var(--color-surface-sunken)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Package size={16} color="var(--color-text-faint)" />
                          </div>
                        )}
                      </td>
                      <td>
                        {p.nombre}
                        <div className="text-muted" style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                          {p.tipo_venta === 'granel' && <Scale size={11} />}
                          {p.prov_nombre || <Badge tone="danger" title="Asígnale proveedor para que cuente en Reinversión">Sin proveedor</Badge>}
                          {p.tipo_venta === 'granel' && <Badge tone="lav">Granel</Badge>}
                        </div>
                      </td>
                      <td>{p.cat_nombre ? <Badge tone="lav">{p.cat_nombre}</Badge> : <span className="text-faint">—</span>}</td>
                      <td>{p.tipo_venta === 'granel' ? `${money(p.precio_venta_granel_100g)} / 100g` : money(p.precio_venta_pieza)}</td>
                      <td>
                        {p.tipo_venta === 'granel'
                          ? (agotado ? <Badge tone="danger">Agotado</Badge> : bajo ? <Badge tone="gold">{p.stock_gramos}g</Badge> : <Badge tone="sage">{p.stock_gramos}g</Badge>)
                          : (agotado ? <Badge tone="danger">Agotado</Badge> : bajo ? <Badge tone="gold">{p.stock_piezas} pzas</Badge> : <Badge tone="sage">{p.stock_piezas} pzas</Badge>)}
                      </td>
                      <td className="text-muted">
                        {p.fecha_caducidad ? parseDate(p.fecha_caducidad).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                      </td>
                      <td>
                        <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                          <IconButton icon={PackagePlus} onClick={() => setEntradaModal(p)} title="Agregar stock" />
                          <IconButton icon={Pencil} onClick={() => abrirEditar(p)} />
                          <IconButton icon={Trash2} onClick={() => eliminar(p)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* --- Alta / edición --- */}
      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.id ? 'Editar producto' : 'Nuevo producto'}
        width="640px"
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <div className="flex gap-16 items-center">
              {modal.imagen ? (
                <img src={`${IMG_BASE}/uploads/${modal.imagen}`} alt="" style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }} />
              ) : (
                <div style={{ width: 64, height: 64, borderRadius: 12, background: 'var(--color-surface-sunken)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Package size={22} color="var(--color-text-faint)" />
                </div>
              )}
              <div>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && subirImagen(e.target.files[0])} />
                <Button size="sm" variant="secondary" icon={ImagePlus} onClick={() => fileRef.current.click()} disabled={subiendo}>
                  {subiendo ? 'Subiendo…' : 'Subir imagen'}
                </Button>
              </div>
            </div>

            <Field label="Nombre"><Input value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></Field>

            <div className="grid grid-2">
              <Field label="Categoría">
                <Select value={modal.categoria_id || ''} onChange={(e) => setModal({ ...modal, categoria_id: e.target.value })}>
                  <option value="">Sin categoría</option>
                  {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </Select>
              </Field>
              <Field label="Proveedor *">
                <Select value={modal.proveedor_id || ''} onChange={(e) => setModal({ ...modal, proveedor_id: e.target.value })}
                  style={!modal.proveedor_id ? { borderColor: 'var(--color-danger)' } : undefined}>
                  <option value="">— Elige el proveedor —</option>
                  {proveedores?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </Select>
              </Field>
            </div>

            {!modal.id && (
              <Field label="Tipo de venta">
                <div className="grid grid-2">
                  <button
                    type="button"
                    className="card card-pad"
                    onClick={() => setModal({ ...modal, tipo_venta: 'pieza' })}
                    style={{ borderColor: !esGranel ? 'var(--color-rose-strong)' : undefined, cursor: 'pointer', textAlign: 'left' }}
                  >
                    <Boxes size={17} color="var(--color-rose-strong)" />
                    <div style={{ marginTop: 6, fontWeight: 700, fontSize: 13 }}>Por pieza</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>Se vende y se cuenta por unidad</div>
                  </button>
                  <button
                    type="button"
                    className="card card-pad"
                    onClick={() => setModal({ ...modal, tipo_venta: 'granel' })}
                    style={{ borderColor: esGranel ? 'var(--color-rose-strong)' : undefined, cursor: 'pointer', textAlign: 'left' }}
                  >
                    <Scale size={17} color="var(--color-lavender-strong)" />
                    <div style={{ marginTop: 6, fontWeight: 700, fontSize: 13 }}>A granel</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>Se vende por peso (gramos)</div>
                  </button>
                </div>
              </Field>
            )}

            {esGranel ? (
              <>
                <div className="grid grid-3">
                  <Field label="Costo del paquete/bolsa"><Input type="number" step="0.01" value={modal.precio_compra_paquete} onChange={(e) => setModal({ ...modal, precio_compra_paquete: e.target.value })} /></Field>
                  <Field label="Gramaje del paquete (g)"><Input type="number" step="0.01" value={modal.gramaje_paquete} onChange={(e) => setModal({ ...modal, gramaje_paquete: e.target.value })} /></Field>
                  <Field label="Precio de venta / 100g"><Input type="number" step="0.01" value={modal.precio_venta_granel_100g} onChange={(e) => setModal({ ...modal, precio_venta_granel_100g: e.target.value })} /></Field>
                </div>
                <div className="grid grid-2">
                  {!modal.id && <Field label="Stock inicial (gramos)"><Input type="number" value={modal.stock_inicial_gramos} onChange={(e) => setModal({ ...modal, stock_inicial_gramos: e.target.value })} /></Field>}
                  <Field label="Umbral de alerta (g, opcional)"><Input type="number" placeholder="Default: 200g" value={modal.stock_minimo_gramos} onChange={(e) => setModal({ ...modal, stock_minimo_gramos: e.target.value })} /></Field>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-3">
                  <Field label="Precio compra (paquete)"><Input type="number" step="0.01" value={modal.precio_compra_paquete} onChange={(e) => setModal({ ...modal, precio_compra_paquete: e.target.value })} /></Field>
                  <Field label="Piezas por paquete"><Input type="number" value={modal.piezas_por_paquete} onChange={(e) => setModal({ ...modal, piezas_por_paquete: e.target.value })} /></Field>
                  <Field label="Precio venta (pieza)"><Input type="number" step="0.01" value={modal.precio_venta_pieza} onChange={(e) => setModal({ ...modal, precio_venta_pieza: e.target.value })} /></Field>
                </div>
                <div className="grid grid-2">
                  {!modal.id && <Field label="Stock inicial (piezas)"><Input type="number" value={modal.stock_inicial} onChange={(e) => setModal({ ...modal, stock_inicial: e.target.value })} /></Field>}
                  <Field label="Umbral de alerta (pzas, opcional)"><Input type="number" placeholder="Default: 5" value={modal.stock_minimo} onChange={(e) => setModal({ ...modal, stock_minimo: e.target.value })} /></Field>
                </div>
              </>
            )}

            <CostoUnitarioInfo producto={modal} />


            <Field label="Fecha de caducidad (opcional)"><Input type="date" value={modal.fecha_caducidad} onChange={(e) => setModal({ ...modal, fecha_caducidad: e.target.value })} /></Field>
          </>
        )}
      </Modal>

      {/* --- Agregar entrada de stock --- */}
      {entradaModal?.tipo_venta === 'granel'
        ? <EntradaGranelModal producto={entradaModal} onClose={() => setEntradaModal(null)} onGuardar={guardarEntradaGranel} />
        : <EntradaPiezaModal producto={entradaModal} onClose={() => setEntradaModal(null)} onGuardar={guardarEntradaPieza} />}
    </Layout>
  );
}

function EntradaPiezaModal({ producto, onClose, onGuardar }) {
  const [paquetes, setPaquetes] = useState('');
  const [precio, setPrecio] = useState('');
  const [notas, setNotas] = useState('');

  React.useEffect(() => {
    if (producto) { setPaquetes(''); setPrecio(producto.precio_compra_paquete || ''); setNotas(''); }
  }, [producto]);

  if (!producto || producto.tipo_venta === 'granel') return null;
  const piezasNuevas = paquetes ? Number(paquetes) * producto.piezas_por_paquete : 0;

  return (
    <Modal
      open={!!producto}
      onClose={onClose}
      title={`Agregar stock · ${producto.nombre}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => onGuardar(paquetes, precio, notas)} disabled={!paquetes}>Registrar entrada</Button>
      </>}
    >
      <div className="grid grid-2">
        <Field label="Paquetes comprados"><Input type="number" value={paquetes} onChange={(e) => setPaquetes(e.target.value)} autoFocus /></Field>
        <Field label="Precio por paquete"><Input type="number" step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} /></Field>
      </div>
      {paquetes > 0 && (
        <div className="flex items-center gap-8" style={{ fontSize: 13, color: 'var(--color-sage-strong)' }}>
          <PackagePlus size={15} /> Se agregarán {piezasNuevas} piezas al stock ({producto.stock_piezas} → {producto.stock_piezas + piezasNuevas})
        </div>
      )}
      <Field label="Notas (opcional)"><Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Compra en Distribuidor González" /></Field>
    </Modal>
  );
}

function EntradaGranelModal({ producto, onClose, onGuardar }) {
  const [gramos, setGramos] = useState('');
  const [precio, setPrecio] = useState('');
  const [notas, setNotas] = useState('');

  React.useEffect(() => {
    if (producto) { setGramos(''); setPrecio(producto.precio_compra_paquete || ''); setNotas(''); }
  }, [producto]);

  if (!producto || producto.tipo_venta !== 'granel') return null;

  return (
    <Modal
      open={!!producto}
      onClose={onClose}
      title={`Agregar stock · ${producto.nombre}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => onGuardar(gramos, precio, notas)} disabled={!gramos}>Registrar entrada</Button>
      </>}
    >
      <div className="grid grid-2">
        <Field label="Gramos comprados"><Input type="number" step="0.01" value={gramos} onChange={(e) => setGramos(e.target.value)} autoFocus /></Field>
        <Field label="Costo de esta compra"><Input type="number" step="0.01" value={precio} onChange={(e) => setPrecio(e.target.value)} /></Field>
      </div>
      {gramos > 0 && (
        <div className="flex items-center gap-8" style={{ fontSize: 13, color: 'var(--color-sage-strong)' }}>
          <Scale size={15} /> Se agregarán {gramos}g al stock ({producto.stock_gramos}g → {Number(producto.stock_gramos) + Number(gramos)}g)
        </div>
      )}
      <Field label="Notas (opcional)"><Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. Compra en Distribuidor González" /></Field>
    </Modal>
  );
}

/** Muestra el costo de compra por pieza (o por 100g) y el margen, calculados en vivo. */
function CostoUnitarioInfo({ producto: p }) {
  const esGranel = p.tipo_venta === 'granel';
  const compra = Number(p.precio_compra_paquete);
  const unidades = Number(esGranel ? p.gramaje_paquete : p.piezas_por_paquete);
  const venta = Number(esGranel ? p.precio_venta_granel_100g : p.precio_venta_pieza);
  if (!(compra > 0) || !(unidades > 0)) return null;
  const costo = esGranel ? (compra / unidades) * 100 : compra / unidades;
  const margen = venta > 0 ? ((venta - costo) / venta) * 100 : null;
  const pierde = venta > 0 && venta < costo;
  return (
    <div className="flex items-center gap-8" style={{
      fontSize: 12.5, padding: '8px 12px', borderRadius: 'var(--radius-sm)',
      background: pierde ? 'var(--color-danger-soft)' : 'var(--color-surface-sunken)',
      color: pierde ? 'var(--color-danger-strong)' : 'var(--color-text-muted)',
    }}>
      <span>Costo de compra: <strong>{money(costo)}</strong>{esGranel ? ' por 100g' : ' por pieza'}</span>
      {margen != null && <span>· Ganancia: <strong>{money(venta - costo)}</strong> ({margen.toFixed(0)}%)</span>}
      {pierde && <span>· ¡Se vende por debajo del costo!</span>}
    </div>
  );
}
