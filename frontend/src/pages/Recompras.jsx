import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  RefreshCw, Plus, Trash2, DollarSign, CalendarDays, Boxes, FileDown, Wand2, ListChecks, History, Minus,
} from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import {
  Card, StatCard, Button, IconButton, Modal, Field, Input, Select, Textarea, EmptyState, LoadingRow, SearchInput, ProductSearchSelect,
} from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { useNotificaciones } from '../hooks/useNotificaciones.jsx';
import { recomprasApi, categoriasApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, dateTime } from '../utils/format.js';
import { generarPdfRecompra } from '../utils/recompraPdf.js';

let siguienteKey = 1;
const nuevaFila = (extra = {}) => ({ key: siguienteKey++, producto_id: '', paquetes: 1, precio_compra_paquete: '', ...extra });

/** Texto corto del stock actual de un producto. */
function stockTxt(p) {
  if (!p) return '';
  return p.tipo_venta === 'granel' ? `${Number(p.stock_gramos)}g` : `${p.stock_piezas} pzas`;
}
function unidadTxt(p) {
  if (!p) return '';
  return p.tipo_venta === 'granel' ? `bolsa de ${Number(p.gramaje_paquete)}g` : `paq. de ${p.piezas_por_paquete}`;
}

export default function Recompras() {
  const { data, loading, reload } = useFetch(recomprasApi.listar, []);
  const { data: formData } = useFetch(recomprasApi.formData, []);
  const { data: categorias } = useFetch(categoriasApi.listar, []);
  const notify = useToast();
  const notif = useNotificaciones();
  const [searchParams, setSearchParams] = useSearchParams();
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [descargandoId, setDescargandoId] = useState(null);

  const productosPorId = useMemo(() => new Map((formData?.productos || []).map((p) => [p.id, p])), [formData]);

  const lista = (data?.recompras || []).filter((r) =>
    !buscar || (r.prov_nombre || 'sin proveedor').toLowerCase().includes(buscar.toLowerCase())
  );

  const descargarPdf = async (id) => {
    setDescargandoId(id);
    try {
      const res = await recomprasApi.obtener(id);
      generarPdfRecompra(res.data);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setDescargandoId(null);
    }
  };

  const abrirNueva = (inicial = {}) => setModal({ proveedor_id: '', categoria_id: '', notas: '', items: [nuevaFila()], ...inicial });

  /** Agrega/actualiza filas a partir de productos sugeridos (sin duplicar productos). */
  const mezclarFilas = (items, nuevas) => {
    const porProducto = new Map(items.filter((i) => i.producto_id).map((i) => [Number(i.producto_id), i]));
    for (const n of nuevas) porProducto.set(Number(n.producto_id), { ...(porProducto.get(Number(n.producto_id)) || nuevaFila()), ...n });
    const resultado = [...porProducto.values()];
    return resultado.length ? resultado : [nuevaFila()];
  };

  /** Carga lo que conviene resurtir del proveedor/categoría elegidos. */
  const cargarSugeridos = async ({ todos = false, proveedor_id, categoria_id } = {}) => {
    const prov = proveedor_id ?? modal?.proveedor_id;
    const cat = categoria_id ?? modal?.categoria_id;
    if (todos && !prov && !cat) return notify('Elige un proveedor o una categoría', 'error');
    setCargando(true);
    try {
      const res = await recomprasApi.sugeridos({ proveedor_id: prov || undefined, categoria_id: cat || undefined, todos: todos ? 1 : undefined });
      const filas = res.data.map((p) => ({
        producto_id: p.id,
        paquetes: p.paquetes_sugeridos,
        precio_compra_paquete: Number(p.precio_compra_paquete),
        info: p,
      }));
      if (filas.length === 0) {
        notify(todos ? 'Ese proveedor/categoría no tiene productos activos' : 'Nada por resurtir: todo tiene stock suficiente', 'success');
        return;
      }
      setModal((m) => ({ ...m, items: mezclarFilas(m.items, filas) }));
      const conPaquetes = filas.filter((f) => f.paquetes > 0).length;
      notify(`${filas.length} producto(s) cargados${todos ? '' : ` · ${conPaquetes} con cantidad sugerida`}`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCargando(false);
    }
  };

  const repetirUltima = async () => {
    setCargando(true);
    try {
      const res = await recomprasApi.ultima({ proveedor_id: modal.proveedor_id || undefined });
      if (!res.data) return notify(modal.proveedor_id ? 'Este proveedor aún no tiene recompras' : 'Aún no hay recompras', 'error');
      const filas = res.data.detalle.map((d) => ({
        producto_id: d.producto_id,
        paquetes: d.paquetes,
        precio_compra_paquete: Number(d.precio_compra_paquete),
      }));
      setModal((m) => ({
        ...m,
        proveedor_id: m.proveedor_id || (res.data.proveedor_id ? String(res.data.proveedor_id) : ''),
        items: mezclarFilas(m.items, filas),
      }));
      notify(`Se copió la recompra del ${dateTime(res.data.fecha)} (${filas.length} productos)`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCargando(false);
    }
  };

  // Abrir directo desde otras pantallas: /recompras?proveedor=5, ?categoria=12 o ?sugeridos=1 (todo lo que falta)
  const abiertoDesdeUrl = useRef(false);
  useEffect(() => {
    if (abiertoDesdeUrl.current || !formData) return;
    const proveedor = searchParams.get('proveedor');
    const categoria = searchParams.get('categoria');
    if (!proveedor && !categoria && !searchParams.get('sugeridos')) return;
    abiertoDesdeUrl.current = true;
    abrirNueva({ proveedor_id: proveedor || '', categoria_id: categoria || '', items: [] });
    cargarSugeridos({ proveedor_id: proveedor || '', categoria_id: categoria || '' });
    setSearchParams({}, { replace: true });
  }, [formData]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizarItem = (key, campo, valor) => {
    setModal((m) => ({
      ...m,
      items: m.items.map((it) => {
        if (it.key !== key) return it;
        const nuevo = { ...it, [campo]: valor };
        if (campo === 'producto_id') {
          const prod = productosPorId.get(Number(valor));
          if (prod) nuevo.precio_compra_paquete = Number(prod.precio_compra_paquete);
          nuevo.info = undefined;
        }
        return nuevo;
      }),
    }));
  };
  const sumarPaquetes = (key, delta) => setModal((m) => ({
    ...m,
    items: m.items.map((it) => (it.key === key ? { ...it, paquetes: Math.max(0, (Number(it.paquetes) || 0) + delta) } : it)),
  }));
  const agregarItem = () => setModal((m) => ({ ...m, items: [...m.items, nuevaFila()] }));
  const quitarItem = (key) => setModal((m) => ({ ...m, items: m.items.filter((i) => i.key !== key) }));
  const quitarSinCantidad = () => setModal((m) => ({ ...m, items: m.items.filter((i) => Number(i.paquetes) > 0) }));

  const filasValidas = (modal?.items || []).filter((i) => i.producto_id && Number(i.paquetes) > 0);
  const totalPreview = filasValidas.reduce((s, i) => s + (Number(i.paquetes) || 0) * (Number(i.precio_compra_paquete) || 0), 0);

  const guardar = async () => {
    if (filasValidas.length === 0) return notify('Agrega al menos un producto con paquetes', 'error');
    for (const i of filasValidas) {
      const nombre = productosPorId.get(Number(i.producto_id))?.nombre || 'Producto';
      if (!Number.isInteger(Number(i.paquetes))) return notify(`${nombre}: los paquetes deben ser un número entero`, 'error');
      if (!(Number(i.precio_compra_paquete) > 0)) return notify(`${nombre}: indica el precio de compra del paquete (mayor a $0)`, 'error');
    }
    setSaving(true);
    try {
      await recomprasApi.crear({
        proveedor_id: modal.proveedor_id || null,
        notas: modal.notas,
        items: filasValidas.map((i) => ({ producto_id: Number(i.producto_id), paquetes: Number(i.paquetes), precio_compra_paquete: Number(i.precio_compra_paquete) })),
      });
      notify(`Recompra registrada: ${filasValidas.length} producto(s) por ${money(totalPreview)}. El stock ya se actualizó.`);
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
    <Layout title="Recompras" subtitle="Resurtido de mercancía a tus proveedores">
      {data && (
        <div className="grid grid-3">
          <StatCard icon={DollarSign} accent="rose" label="Total invertido histórico" value={money(data.resumen.total_invertido)} />
          <StatCard icon={Boxes} accent="sage" label="Recompras registradas" value={data.resumen.total_recompras} />
          <StatCard icon={CalendarDays} accent="gold" label="Invertido este mes" value={money(data.resumen.mes_actual)} />
        </div>
      )}

      <div className="toolbar mt-24">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar por proveedor…" />
        <div style={{ flex: 1 }} />
        <Button icon={Plus} onClick={() => abrirNueva()}>Nueva recompra</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && lista.length === 0 && <EmptyState icon={RefreshCw} title="Sin recompras registradas" />}
        {!loading && lista.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Proveedor</th><th>Fecha</th><th>Productos</th><th>Total invertido</th><th></th></tr></thead>
              <tbody>
                {lista.map((r) => (
                  <tr key={r.id}>
                    <td>{r.prov_nombre || 'Sin proveedor'}</td>
                    <td className="text-muted">{dateTime(r.fecha)}</td>
                    <td>{r.num_productos}</td>
                    <td>{money(r.total_invertido)}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        {r.proveedor_id && (
                          <Button size="sm" variant="ghost" icon={RefreshCw} title="Volver a resurtir a este proveedor"
                            onClick={() => { abrirNueva({ proveedor_id: String(r.proveedor_id), items: [] }); cargarSugeridos({ proveedor_id: r.proveedor_id }); }}>
                            Resurtir
                          </Button>
                        )}
                        <IconButton icon={FileDown} onClick={() => descargarPdf(r.id)} disabled={descargandoId === r.id} title="Descargar comprobante en PDF" />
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
        title="Nueva recompra"
        width="860px"
        footer={<>
          <span className="text-muted" style={{ fontSize: 12.5, marginRight: 'auto' }}>
            {filasValidas.length} producto(s) · los renglones con 0 paquetes no se guardan
          </span>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving || filasValidas.length === 0}>{saving ? 'Guardando…' : `Registrar (${money(totalPreview)})`}</Button>
        </>}
      >
        {modal && formData && (
          <>
            <div className="grid grid-2">
              <Field label="Proveedor">
                <Select value={modal.proveedor_id} onChange={(e) => setModal({ ...modal, proveedor_id: e.target.value })}>
                  <option value="">Sin proveedor específico</option>
                  {formData.proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </Select>
              </Field>
              <Field label="Categoría / sección (opcional)">
                <Select value={modal.categoria_id} onChange={(e) => setModal({ ...modal, categoria_id: e.target.value })}>
                  <option value="">Todas</option>
                  {categorias?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </Select>
              </Field>
            </div>

            {/* Atajos: llenar la recompra en un clic */}
            <div className="flex gap-8" style={{ flexWrap: 'wrap' }}>
              <Button size="sm" icon={Wand2} disabled={cargando} onClick={() => cargarSugeridos()}
                title="Productos agotados o con stock bajo, con los paquetes sugeridos según lo que se vende">
                {cargando ? 'Cargando…' : 'Cargar lo que falta'}
              </Button>
              <Button size="sm" variant="secondary" icon={ListChecks} disabled={cargando || (!modal.proveedor_id && !modal.categoria_id)} onClick={() => cargarSugeridos({ todos: true })}
                title="Todos los productos del proveedor/categoría elegidos">
                Todo su surtido
              </Button>
              <Button size="sm" variant="secondary" icon={History} disabled={cargando} onClick={repetirUltima}
                title="Copia los productos y cantidades de la última recompra (de este proveedor si lo elegiste)">
                Repetir última recompra
              </Button>
              {modal.items.some((i) => i.producto_id && !(Number(i.paquetes) > 0)) && (
                <Button size="sm" variant="ghost" icon={Trash2} onClick={quitarSinCantidad}>Quitar los de 0 paquetes</Button>
              )}
            </div>

            <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
              <table className="dtable">
                <thead>
                  <tr><th style={{ minWidth: 220 }}>Producto</th><th>Hay</th><th>Vendido 7 días</th><th>Paquetes</th><th>Precio/paq.</th><th>Subtotal</th><th></th></tr>
                </thead>
                <tbody>
                  {modal.items.map((item) => {
                    const prod = productosPorId.get(Number(item.producto_id));
                    const info = item.info;
                    const agotado = prod && (prod.tipo_venta === 'granel' ? Number(prod.stock_gramos) <= 0 : prod.stock_piezas <= 0);
                    return (
                      <tr key={item.key}>
                        <td>
                          <ProductSearchSelect
                            products={formData.productos}
                            value={item.producto_id}
                            onChange={(id) => actualizarItem(item.key, 'producto_id', id)}
                            placeholder="Buscar producto…"
                            renderExtra={(p) => stockTxt(p) + (p.tipo_venta === 'granel' ? ' (granel)' : '')}
                          />
                          {prod && <div className="text-faint" style={{ fontSize: 11 }}>{unidadTxt(prod)}</div>}
                        </td>
                        <td style={{ color: agotado ? 'var(--color-danger-strong)' : undefined, fontWeight: agotado ? 700 : 400 }}>
                          {prod ? stockTxt(prod) : '—'}
                        </td>
                        <td className="text-muted">
                          {info ? (info.tipo_venta === 'granel' ? `${Number(info.vendido_7d)}g` : info.vendido_7d) : '—'}
                        </td>
                        <td>
                          <div className="qty-control">
                            <button type="button" className="qty-btn" onClick={() => sumarPaquetes(item.key, -1)}><Minus size={12} /></button>
                            <Input type="number" min="0" step="1" value={item.paquetes}
                              onChange={(e) => actualizarItem(item.key, 'paquetes', e.target.value)} style={{ width: 58, textAlign: 'center', padding: '4px 6px' }} />
                            <button type="button" className="qty-btn" onClick={() => sumarPaquetes(item.key, 1)}><Plus size={12} /></button>
                          </div>
                        </td>
                        <td>
                          <Input type="number" min="0.01" step="0.01" value={item.precio_compra_paquete}
                            onChange={(e) => actualizarItem(item.key, 'precio_compra_paquete', e.target.value)} style={{ width: 90 }} />
                        </td>
                        <td style={{ fontWeight: 700 }}>{money((Number(item.paquetes) || 0) * (Number(item.precio_compra_paquete) || 0))}</td>
                        <td><IconButton icon={Trash2} onClick={() => quitarItem(item.key)} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Button variant="secondary" size="sm" icon={Plus} onClick={agregarItem}>Agregar producto a mano</Button>

            <Field label="Notas (opcional)"><Textarea value={modal.notas} onChange={(e) => setModal({ ...modal, notas: e.target.value })} /></Field>
          </>
        )}
        {modal && !formData && <LoadingRow />}
      </Modal>
    </Layout>
  );
}
