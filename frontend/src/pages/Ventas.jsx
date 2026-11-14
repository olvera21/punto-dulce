import React, { useMemo, useState } from 'react';
import { ShoppingCart, Search, Minus, Plus, Trash2, Package, Wallet, DollarSign, Sparkles, CheckCircle2, AlertTriangle, PackageX, Scale, Pencil, LayoutGrid } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Button, IconButton, Modal, Field, Input, Select, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { useNotificaciones } from '../hooks/useNotificaciones.jsx';
import { ventasApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money } from '../utils/format.js';
import { IMG_BASE } from '../api/client.js';

function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

function costoUnitarioPieza(producto) {
  return producto.piezas_por_paquete > 0 ? Number(producto.precio_compra_paquete) / Number(producto.piezas_por_paquete) : 0;
}

/** Igual que el backend (pricing.service.js): la promo solo aplica si abarata. */
function aplicarPromoIndividual(promo, producto, cantidad) {
  const precio = Number(producto.precio_venta_pieza);
  const normal = round2(cantidad * precio);
  const cmin = Number(promo.cantidad_minima), cpromo = Number(promo.cantidad_promo);
  const ppromo = Number(promo.precio_promo), dpct = Number(promo.descuento_pct);
  let res = null;
  if ((promo.tipo === 'cantidad' || promo.tipo === 'combo') && cantidad >= cmin && cpromo > 0 && ppromo > 0) {
    const g = Math.floor(cantidad / cpromo), r = cantidad % cpromo;
    res = { subtotal: round2(g * ppromo + r * precio), promoTxt: `${cpromo} x $${ppromo}` };
  } else if (promo.tipo === 'descuento_pct' && cantidad >= cmin && dpct > 0) {
    res = { subtotal: round2(cantidad * precio * (1 - Math.min(dpct, 100) / 100)), promoTxt: `-${dpct}%` };
  } else if (promo.tipo === 'precio_especial' && cantidad >= cmin && ppromo > 0) {
    res = { subtotal: round2(cantidad * ppromo), promoTxt: `$${ppromo}/pza` };
  }
  return res && res.subtotal < normal ? res : null;
}

/** Calcula el carrito completo (misma lógica que el backend) para que la vista previa
 *  del POS refleje correctamente las promociones mezcladas entre distintos productos.
 *  Los productos a granel se cobran siempre a su precio por 100g, sin promociones. */
function calcularCarritoPreview(carrito, promociones) {
  const carritoPieza = carrito.filter((i) => i.producto.tipo_venta !== 'granel');
  const carritoGranel = carrito.filter((i) => i.producto.tipo_venta === 'granel');

  const restante = new Map(carritoPieza.map((i) => [i.producto.id, { producto: i.producto, cantidad: i.cantidad }]));
  const resultado = new Map(carritoPieza.map((i) => [i.producto.id, { subtotal: 0, promoTxt: null }]));
  const promosOrdenadas = [...(promociones || [])].sort((a, b) => a.id - b.id);

  for (const promo of promosOrdenadas) {
    const involucrados = [...restante.values()].filter((r) => r.cantidad > 0 && promo.producto_ids.includes(r.producto.id));
    if (involucrados.length === 0) continue;

    if (promo.mezcla_productos && (promo.tipo === 'cantidad' || promo.tipo === 'combo')) {
      const cpromo = Number(promo.cantidad_promo), ppromo = Number(promo.precio_promo);
      const totalQty = involucrados.reduce((s, r) => s + r.cantidad, 0);
      if (totalQty < Number(promo.cantidad_minima) || cpromo <= 0 || ppromo <= 0) continue;
      const grupos = Math.floor(totalQty / cpromo);
      if (grupos === 0) continue;
      // Primero los más caros (lo que más conviene al cliente), igual que el backend.
      const ordenados = [...involucrados].sort((a, b) =>
        Number(b.producto.precio_venta_pieza) - Number(a.producto.precio_venta_pieza) || a.producto.id - b.producto.id);
      let porAsignar = grupos * cpromo;
      const asignacion = [];
      for (const r of ordenados) {
        if (porAsignar <= 0) break;
        const asignadas = Math.min(r.cantidad, porAsignar);
        if (asignadas <= 0) continue;
        asignacion.push({ r, asignadas });
        porAsignar -= asignadas;
      }
      const totalPromo = round2(grupos * ppromo);
      const totalNormal = round2(asignacion.reduce((s, a) => s + a.asignadas * Number(a.r.producto.precio_venta_pieza), 0));
      if (totalPromo >= totalNormal) continue;
      const etiqueta = `mezcla ${cpromo} x $${ppromo}`;
      let acumulado = 0;
      asignacion.forEach(({ r, asignadas }, idx) => {
        const sub = idx === asignacion.length - 1 ? round2(totalPromo - acumulado) : round2(asignadas * (ppromo / cpromo));
        acumulado = round2(acumulado + sub);
        const acc = resultado.get(r.producto.id);
        acc.subtotal = round2(acc.subtotal + sub);
        acc.promoTxt = etiqueta;
        r.cantidad -= asignadas;
      });
    } else {
      for (const r of involucrados) {
        const aplicado = aplicarPromoIndividual(promo, r.producto, r.cantidad);
        if (aplicado) {
          const acc = resultado.get(r.producto.id);
          acc.subtotal = round2(acc.subtotal + aplicado.subtotal);
          acc.promoTxt = aplicado.promoTxt;
          r.cantidad = 0;
        }
      }
    }
  }

  for (const r of restante.values()) {
    if (r.cantidad > 0) {
      const acc = resultado.get(r.producto.id);
      acc.subtotal = round2(acc.subtotal + r.cantidad * Number(r.producto.precio_venta_pieza));
    }
  }

  const lineasPieza = carritoPieza.map((i) => ({ ...i, ...resultado.get(i.producto.id) }));
  const lineasGranel = carritoGranel.map((i) => ({
    ...i,
    subtotal: round2((Number(i.gramos) / 100) * Number(i.producto.precio_venta_granel_100g)),
    promoTxt: null,
  }));

  return [...lineasPieza, ...lineasGranel];
}

export default function Ventas() {
  const { data, loading, reload } = useFetch(ventasApi.posData, []);
  const notify = useToast();
  const notif = useNotificaciones();

  const [busqueda, setBusqueda] = useState('');
  const [catActiva, setCatActiva] = useState('todas');
  const [carrito, setCarrito] = useState([]); // [{producto, cantidad}] o [{producto, gramos}]
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  // Resultado de la última venta: total, cuánto pagó, cambio y alertas de stock.
  const [resultado, setResultado] = useState(null);
  const [granelModal, setGranelModal] = useState(null); // producto a granel seleccionado para pesar

  const productosFiltrados = useMemo(() => {
    if (!data) return [];
    return data.productos.filter((p) => {
      const okCat = catActiva === 'todas' || p.cat_id === catActiva;
      const okBusca = p.nombre.toLowerCase().includes(busqueda.toLowerCase());
      return okCat && okBusca;
    });
  }, [data, catActiva, busqueda]);

  const agregar = (producto) => {
    if (producto.tipo_venta === 'granel') {
      setGranelModal(producto);
      return;
    }
    setCarrito((prev) => {
      const existe = prev.find((i) => i.producto.id === producto.id);
      if (existe) {
        if (existe.cantidad >= producto.stock_piezas) { notify('No hay más stock disponible', 'error'); return prev; }
        return prev.map((i) => (i.producto.id === producto.id ? { ...i, cantidad: i.cantidad + 1 } : i));
      }
      return [...prev, { producto, cantidad: 1 }];
    });
  };

  const confirmarGranel = (producto, gramos) => {
    const g = Number(gramos);
    if (!g || g <= 0) return;
    if (g > producto.stock_gramos) { notify(`Solo hay ${producto.stock_gramos}g disponibles`, 'error'); return; }
    setCarrito((prev) => {
      const existe = prev.find((i) => i.producto.id === producto.id);
      if (existe) return prev.map((i) => (i.producto.id === producto.id ? { ...i, gramos: g } : i));
      return [...prev, { producto, gramos: g }];
    });
    setGranelModal(null);
  };

  const cambiarCantidad = (id, delta) => {
    setCarrito((prev) => prev
      .map((i) => (i.producto.id === id && i.producto.tipo_venta !== 'granel'
        ? { ...i, cantidad: Math.min(i.producto.stock_piezas, Math.max(1, i.cantidad + delta)) }
        : i)));
  };

  const quitar = (id) => setCarrito((prev) => prev.filter((i) => i.producto.id !== id));

  const lineas = useMemo(() => calcularCarritoPreview(carrito, data?.promociones), [carrito, data]);
  const total = lineas.reduce((s, l) => s + l.subtotal, 0);

  const finalizarVenta = async (payload, { recibido } = {}) => {
    try {
      const res = await ventasApi.crear({
        items: carrito.map((i) => (i.producto.tipo_venta === 'granel'
          ? { producto_id: i.producto.id, gramos: i.gramos }
          : { producto_id: i.producto.id, cantidad: i.cantidad })),
        ...payload,
      });
      // El cambio se calcula sobre el total que cobró el servidor (es el real).
      const totalReal = Number(res.data.total);
      const pagoCon = res.data.tipo_pago === 'ahora' && recibido > 0 ? recibido : null;
      setResultado({
        ...res.data,
        recibido: pagoCon,
        cambio: pagoCon != null ? round2(pagoCon - totalReal) : null,
      });
      setCarrito([]);
      setCheckoutOpen(false);
      reload();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
      // Si falló por stock (otra venta se adelantó), refresca el catálogo para ver el stock real.
      reload();
    }
  };

  return (
    <Layout title="Punto de venta" subtitle="Toca un producto para agregarlo al carrito">
      {loading && <LoadingRow label="Cargando catálogo…" />}
      {!loading && data && (
        <div className="pos-layout">
          <div className="pos-catalog">
            <div className="search-input" style={{ marginBottom: 14 }}>
              <Search size={16} />
              <input className="input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar producto…" />
            </div>

            <CategoriasPos
              categorias={data.categorias}
              activa={catActiva}
              onChange={setCatActiva}
              totalProductos={data.productos.length}
            />

            {productosFiltrados.length === 0 ? (
              <div>
                <EmptyState icon={Package} title="Sin productos" description="No hay productos con stock que coincidan con la búsqueda." />
                {catActiva !== 'todas' && busqueda && (
                  <div style={{ textAlign: 'center' }}>
                    <Button size="sm" variant="secondary" onClick={() => setCatActiva('todas')}>Buscar "{busqueda}" en todas las categorías</Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="pos-grid">
                {productosFiltrados.map((p) => (
                  <button key={p.id} className="pos-tile" onClick={() => agregar(p)} style={{ "--cat-color": p.cat_color || "transparent" }} title={p.cat_nombre || ""}>
                    <div className="pos-tile-img">
                      {p.imagen ? <img src={`${IMG_BASE}/uploads/${p.imagen}`} alt="" /> : (p.tipo_venta === 'granel' ? <Scale size={22} /> : <Package size={22} />)}
                    </div>
                    <div className="pos-tile-name">{p.nombre}</div>
                    <div className="pos-tile-meta">
                      {p.tipo_venta === 'granel' ? (
                        <>
                          <span className="pos-tile-price">{money(p.precio_venta_granel_100g)}/100g</span>
                          <span className="text-faint" style={{ fontSize: 11 }}>{p.stock_gramos}g</span>
                        </>
                      ) : (
                        <>
                          <span className="pos-tile-price">{money(p.precio_venta_pieza)}</span>
                          <span className="text-faint" style={{ fontSize: 11 }}>{p.stock_piezas} pzas</span>
                        </>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <aside className="cart-panel">
            <div className="card-header">
              <h3><ShoppingCart size={17} /> Carrito</h3>
              {carrito.length > 0 && <span className="text-muted" style={{ fontSize: 12.5 }}>{carrito.length} producto(s)</span>}
            </div>
            <div className="cart-items">
              {carrito.length === 0 ? (
                <EmptyState icon={ShoppingCart} title="Carrito vacío" description="Agrega productos desde el catálogo." />
              ) : (
                lineas.map((l) => (
                  <div className="cart-item" key={l.producto.id}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cart-item-name">{l.producto.nombre}</div>
                      <div className="cart-item-sub">
                        {money(l.subtotal)}
                        {l.producto.tipo_venta === 'granel' && <span className="text-faint"> · {l.gramos}g</span>}
                        {l.promoTxt && <span style={{ color: 'var(--color-sage-strong)', fontWeight: 700 }}> · promo {l.promoTxt}</span>}
                      </div>
                    </div>
                    {l.producto.tipo_venta === 'granel' ? (
                      <IconButton icon={Pencil} onClick={() => setGranelModal(l.producto)} title="Editar gramos" />
                    ) : (
                      <div className="qty-control">
                        <button className="qty-btn" onClick={() => cambiarCantidad(l.producto.id, -1)}><Minus size={13} /></button>
                        <span style={{ minWidth: 18, textAlign: 'center', fontSize: 13, fontWeight: 700 }}>{l.cantidad}</span>
                        <button className="qty-btn" onClick={() => cambiarCantidad(l.producto.id, 1)}><Plus size={13} /></button>
                      </div>
                    )}
                    <IconButton icon={Trash2} onClick={() => quitar(l.producto.id)} />
                  </div>
                ))
              )}
            </div>
            <div className="cart-summary">
              <div className="cart-summary-total"><span>Total</span><span>{money(total)}</span></div>
              <Button className="w-full mt-24" disabled={carrito.length === 0} onClick={() => setCheckoutOpen(true)} icon={CheckCircle2}>
                Cobrar
              </Button>
            </div>
          </aside>
        </div>
      )}

      <GranelPesoModal
        producto={granelModal}
        valorActual={carrito.find((i) => i.producto.id === granelModal?.id)?.gramos}
        onClose={() => setGranelModal(null)}
        onConfirmar={confirmarGranel}
      />

      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        total={total}
        deudores={data?.deudores || []}
        onConfirm={finalizarVenta}
      />

      <ResultadoVentaModal resultado={resultado} onClose={() => setResultado(null)} />
    </Layout>
  );
}

/**
 * Barra de categorías del punto de venta. Con muchas categorías (decenas de marcas)
 * una sola fila era incómoda: aquí se muestran solo las más vendidas y el resto se
 * busca en un panel con buscador. La categoría elegida siempre queda visible.
 */
const CATEGORIAS_VISIBLES = 8;

function CategoriasPos({ categorias, activa, onChange, totalProductos }) {
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState('');

  const ordenadas = useMemo(() => [...categorias].sort((a, b) =>
    Number(b.vendidos_30d) - Number(a.vendidos_30d)
    || Number(b.num_productos) - Number(a.num_productos)
    || a.nombre.localeCompare(b.nombre)), [categorias]);

  const visibles = useMemo(() => {
    const top = ordenadas.slice(0, CATEGORIAS_VISIBLES);
    const elegida = ordenadas.find((c) => c.id === activa);
    return elegida && !top.includes(elegida) ? [elegida, ...top.slice(0, CATEGORIAS_VISIBLES - 1)] : top;
  }, [ordenadas, activa]);

  const enPanel = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    return [...categorias]
      .filter((c) => !q || c.nombre.toLowerCase().includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [categorias, filtro]);

  const elegir = (id) => { onChange(id); setAbierto(false); setFiltro(''); };
  const restantes = categorias.length - visibles.length;

  const Chip = ({ c }) => (
    <button
      type="button"
      className={`pos-chip ${activa === c.id ? 'active' : ''}`}
      onClick={() => elegir(c.id)}
      title={`${c.num_productos} producto(s) con stock`}
    >
      <span className="pos-chip-dot" style={{ background: c.color || 'var(--color-text-faint)' }} />
      {c.nombre}
      <span className="pos-chip-count">{c.num_productos}</span>
    </button>
  );

  return (
    <div className="pos-cats">
      <div className="pos-categories">
        <button type="button" className={`pos-chip ${activa === 'todas' ? 'active' : ''}`} onClick={() => elegir('todas')}>
          Todas <span className="pos-chip-count">{totalProductos}</span>
        </button>
        {visibles.map((c) => <Chip key={c.id} c={c} />)}
        {restantes > 0 && (
          <button type="button" className={`pos-chip pos-chip-more ${abierto ? 'active' : ''}`} onClick={() => setAbierto((v) => !v)}>
            <LayoutGrid size={13} /> {abierto ? 'Cerrar' : `Más categorías (${restantes})`}
          </button>
        )}
      </div>

      {abierto && (
        <div className="pos-cats-panel">
          <div className="search-input" style={{ marginBottom: 10 }}>
            <Search size={15} />
            <input className="input" autoFocus value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder={`Buscar entre ${categorias.length} categorías…`} />
          </div>
          <div className="pos-cats-grid">
            {enPanel.map((c) => <Chip key={c.id} c={c} />)}
            {enPanel.length === 0 && <span className="text-faint" style={{ fontSize: 12.5 }}>Ninguna categoría coincide.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Pantalla final de la venta: lo importante para el cajero es el CAMBIO a entregar. */
function ResultadoVentaModal({ resultado, onClose }) {
  if (!resultado) return null;
  const esFiado = resultado.tipo_pago === 'fiado';
  const alertas = resultado.alertas_stock || [];

  return (
    <Modal
      open={!!resultado}
      onClose={onClose}
      title={esFiado ? 'Fiado registrado' : `Venta #${resultado.venta_id} registrada`}
      footer={<Button onClick={onClose} autoFocus>Listo, siguiente venta</Button>}
    >
      {esFiado ? (
        <div className="cambio-box cambio-box-neutral">
          <div className="cambio-label">Quedó a deber</div>
          <div className="cambio-monto">{money(resultado.total)}</div>
        </div>
      ) : resultado.cambio != null ? (
        <>
          <div className="cambio-resumen">
            <div><span>Total</span><strong>{money(resultado.total)}</strong></div>
            <div><span>Pagó con</span><strong>{money(resultado.recibido)}</strong></div>
          </div>
          <div className="cambio-box">
            <div className="cambio-label">Cambio a entregar</div>
            <div className="cambio-monto">{money(resultado.cambio)}</div>
          </div>
        </>
      ) : (
        <div className="cambio-box cambio-box-neutral">
          <div className="cambio-label">Total cobrado (pago exacto)</div>
          <div className="cambio-monto">{money(resultado.total)}</div>
        </div>
      )}

      {alertas.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div className="flex items-center gap-8" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 4 }}>
            <AlertTriangle size={14} /> Quedaron con poco inventario — considera resurtirlos:
          </div>
          {alertas.map((a) => (
            <div key={a.producto_id} className="flex items-center justify-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--color-border-soft)' }}>
              <div className="flex items-center gap-8">
                {a.tipo === 'agotado' ? <PackageX size={15} color="var(--color-danger-strong)" /> : <AlertTriangle size={15} color="var(--color-gold-strong)" />}
                <span style={{ fontSize: 13, fontWeight: 600 }}>{a.nombre}</span>
              </div>
              {a.tipo === 'agotado' ? <span className="badge badge-danger">Agotado</span> : <span className="badge badge-gold">{a.stock_restante} restantes</span>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function GranelPesoModal({ producto, valorActual, onClose, onConfirmar }) {
  const [gramos, setGramos] = useState('');

  React.useEffect(() => { setGramos(valorActual ? String(valorActual) : ''); }, [producto, valorActual]);

  if (!producto) return null;
  const g = Number(gramos) || 0;
  const subtotal = round2((g / 100) * Number(producto.precio_venta_granel_100g));
  const excede = g > producto.stock_gramos;

  return (
    <Modal
      open={!!producto}
      onClose={onClose}
      title={`Pesar · ${producto.nombre}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => onConfirmar(producto, gramos)} disabled={!g || excede}>Agregar al carrito</Button>
      </>}
    >
      <Field label="Gramos">
        <Input type="number" step="1" value={gramos} onChange={(e) => setGramos(e.target.value)} autoFocus placeholder="Ej. 250" />
      </Field>
      <div className="flex items-center gap-8" style={{ fontSize: 13, color: excede ? 'var(--color-danger-strong)' : 'var(--color-text-muted)' }}>
        <Scale size={15} />
        {excede
          ? `Solo hay ${producto.stock_gramos}g disponibles`
          : `${money(producto.precio_venta_granel_100g)} por 100g · disponible: ${producto.stock_gramos}g`}
      </div>
      {g > 0 && !excede && (
        <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>Subtotal: {money(subtotal)}</div>
      )}
    </Modal>
  );
}

/**
 * Billetes/montos más probables con los que paga el cliente: los billetes mexicanos
 * que cubren el total, más el siguiente múltiplo de 10/50 por encima. Ej. total $37:
 * $40, $50, $100, $200.
 */
function sugerirBilletes(total) {
  if (!(total > 0)) return [];
  const opciones = new Set();
  const redondeos = [5, 10, 50, 100];
  for (const r of redondeos) {
    const v = Math.ceil(total / r) * r;
    if (v > total) opciones.add(v);
  }
  for (const b of [20, 50, 100, 200, 500, 1000]) if (b > total) opciones.add(b);
  return [...opciones].sort((a, b) => a - b).slice(0, 5);
}

function CheckoutModal({ open, onClose, total, deudores, onConfirm }) {
  const [tipo, setTipo] = useState('ahora');
  const [deudorId, setDeudorId] = useState('');
  const [nombreNuevo, setNombreNuevo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [recibido, setRecibido] = useState(''); // con cuánto paga el cliente

  React.useEffect(() => { if (open) { setTipo('ahora'); setDeudorId(''); setNombreNuevo(''); setTelefono(''); setRecibido(''); } }, [open]);

  const totalR = round2(total);
  const recibidoNum = recibido === '' ? null : round2(Number(recibido));
  const cambio = recibidoNum != null && Number.isFinite(recibidoNum) ? round2(recibidoNum - totalR) : null;
  const faltaDinero = tipo === 'ahora' && cambio != null && cambio < 0;
  const billetes = sugerirBilletes(totalR);

  const confirmar = async () => {
    if (faltaDinero || enviando) return;
    setEnviando(true);
    const payload = { tipo_pago: tipo };
    if (tipo === 'fiado') {
      if (deudorId) payload.deudor_id = Number(deudorId);
      else { payload.deudor_nombre = nombreNuevo; payload.deudor_telefono = telefono; }
    }
    await onConfirm(payload, { recibido: tipo === 'ahora' ? recibidoNum : null });
    setEnviando(false);
  };

  const puedeConfirmar = (tipo === 'ahora' && !faltaDinero) || (tipo === 'fiado' && (deudorId || nombreNuevo.trim()));

  return (
    <Modal open={open} onClose={onClose} title="Cerrar venta" footer={
      <>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={confirmar} disabled={!puedeConfirmar || enviando}>{enviando ? 'Procesando…' : `Confirmar ${money(total)}`}</Button>
      </>
    }>
      <div className="grid grid-2">
        <button
          type="button"
          className="card card-pad"
          onClick={() => setTipo('ahora')}
          style={{ borderColor: tipo === 'ahora' ? 'var(--color-rose-strong)' : undefined, cursor: 'pointer', textAlign: 'left' }}
        >
          <DollarSign size={18} color="var(--color-rose-strong)" />
          <div style={{ marginTop: 8, fontWeight: 700, fontSize: 13.5 }}>Pago de contado</div>
          <div className="text-muted" style={{ fontSize: 12 }}>Se cobra ahora mismo</div>
        </button>
        <button
          type="button"
          className="card card-pad"
          onClick={() => setTipo('fiado')}
          style={{ borderColor: tipo === 'fiado' ? 'var(--color-rose-strong)' : undefined, cursor: 'pointer', textAlign: 'left' }}
        >
          <Wallet size={18} color="var(--color-gold-strong)" />
          <div style={{ marginTop: 8, fontWeight: 700, fontSize: 13.5 }}>Fiado</div>
          <div className="text-muted" style={{ fontSize: 12 }}>Se queda a deber</div>
        </button>
      </div>

      {tipo === 'ahora' && (
        <div className="pago-box">
          <div className="pago-total"><span>Total a cobrar</span><strong>{money(totalR)}</strong></div>
          <Field label="Paga con">
            <Input
              type="number" min="0" step="0.5" inputMode="decimal" autoFocus
              value={recibido}
              onChange={(e) => setRecibido(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && puedeConfirmar) confirmar(); }}
              placeholder="Ej. 100 (déjalo vacío si paga exacto)"
              style={{ fontSize: 18, fontWeight: 700 }}
            />
          </Field>
          <div className="billetes">
            <button type="button" className="billete" onClick={() => setRecibido(String(totalR))}>Exacto</button>
            {billetes.map((b) => (
              <button type="button" key={b} className={`billete ${recibidoNum === b ? 'active' : ''}`} onClick={() => setRecibido(String(b))}>{money(b)}</button>
            ))}
          </div>
          {cambio != null && (
            <div className={`cambio-box ${faltaDinero ? 'cambio-box-error' : ''}`}>
              <div className="cambio-label">{faltaDinero ? 'Falta' : 'Cambio a entregar'}</div>
              <div className="cambio-monto">{money(Math.abs(cambio))}</div>
            </div>
          )}
        </div>
      )}

      {tipo === 'fiado' && (
        <>
          <Field label="Cliente existente">
            <Select value={deudorId} onChange={(e) => { setDeudorId(e.target.value); setNombreNuevo(''); }}>
              <option value="">— Elegir cliente —</option>
              {deudores.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </Select>
          </Field>
          <div className="text-faint" style={{ fontSize: 12, textAlign: 'center' }}>o registra uno nuevo</div>
          <div className="grid grid-2">
            <Field label="Nombre"><Input value={nombreNuevo} onChange={(e) => { setNombreNuevo(e.target.value); setDeudorId(''); }} /></Field>
            <Field label="Teléfono (opcional)"><Input value={telefono} onChange={(e) => setTelefono(e.target.value)} /></Field>
          </div>
        </>
      )}
    </Modal>
  );
}
