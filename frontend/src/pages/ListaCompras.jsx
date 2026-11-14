import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBasket, FileDown, RefreshCw } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, SearchInput, Select, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { listaComprasApi, proveedoresApi } from '../api/resources.js';
import { money } from '../utils/format.js';
import { generarPdfListaCompras } from '../utils/listaComprasPdf.js';

const UMBRAL_DEFAULT = 5;

const ESTADOS = [
  { value: '', label: 'Todos los estados' },
  { value: 'agotado', label: 'Agotados' },
  { value: 'bajo', label: 'Stock bajo' },
  { value: 'ok', label: 'Stock saludable' },
];

export default function ListaCompras() {
  const { data, loading } = useFetch(listaComprasApi.listar, []);
  const { data: proveedores } = useFetch(() => proveedoresApi.listar(), []);
  const [buscar, setBuscar] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [proveedorId, setProveedorId] = useState('');
  const [estado, setEstado] = useState('');

  const productos = useMemo(() => {
    if (!data) return [];
    return data.productos.filter((p) => {
      const okBusca = p.nombre.toLowerCase().includes(buscar.toLowerCase());
      const okCat = !categoriaId || String(p.categoria_id) === String(categoriaId);
      const okProv = !proveedorId || String(p.proveedor_id) === String(proveedorId);
      // Mismo umbral que Inventario y Notificaciones: el stock mínimo del producto (default 5)
      const umbral = p.stock_minimo ?? UMBRAL_DEFAULT;
      const okEstado = !estado
        || (estado === 'agotado' && p.stock_piezas <= 0)
        || (estado === 'bajo' && p.stock_piezas > 0 && p.stock_piezas <= umbral)
        || (estado === 'ok' && p.stock_piezas > umbral);
      return okBusca && okCat && okProv && okEstado;
    });
  }, [data, buscar, categoriaId, proveedorId, estado, proveedores]);

  const descargarPdf = () => {
    const filtrosTexto = [
      categoriaId && data.categorias.find((c) => c.id === Number(categoriaId))?.nombre,
      proveedorId && proveedores?.find((p) => p.id === Number(proveedorId))?.nombre,
      estado && ESTADOS.find((e) => e.value === estado)?.label,
    ].filter(Boolean);
    generarPdfListaCompras(productos, filtrosTexto);
  };

  return (
    <Layout title="Lista de compras" subtitle="Productos ordenados por menor existencia, para planear tu próxima compra">
      <div className="toolbar">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar producto…" />
        <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} style={{ width: 180 }}>
          <option value="">Todas las categorías</option>
          {data?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </Select>
        <Select value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} style={{ width: 190 }}>
          <option value="">Todos los proveedores</option>
          {proveedores?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </Select>
        <Select value={estado} onChange={(e) => setEstado(e.target.value)} style={{ width: 190 }}>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </Select>
        <Button icon={FileDown} variant="secondary" onClick={descargarPdf} disabled={productos.length === 0}>
          Descargar PDF
        </Button>
        <Link
          className="btn btn-primary"
          to={proveedorId ? `/recompras?proveedor=${proveedorId}` : categoriaId ? `/recompras?categoria=${categoriaId}` : '/recompras?sugeridos=1'}
          title="Abre una recompra ya llena con lo que falta (del proveedor o categoría filtrados)"
        >
          <RefreshCw size={15} /> Resurtir
        </Link>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && productos.length === 0 && <EmptyState icon={ShoppingBasket} title="Sin productos" description="Ajusta los filtros para ver resultados." />}
        {!loading && productos.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Producto</th><th>Categoría</th><th>Proveedor</th><th>Stock actual</th><th>Costo por paquete</th></tr></thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id}>
                    <td>{p.nombre}</td>
                    <td>{p.cat_nombre ? <Badge tone="lav">{p.cat_nombre}</Badge> : '—'}</td>
                    <td className="text-muted">{p.prov_nombre || '—'}</td>
                    <td>
                      {p.stock_piezas <= 0 ? <Badge tone="danger">Agotado</Badge>
                        : p.stock_piezas <= (p.stock_minimo ?? UMBRAL_DEFAULT) ? <Badge tone="gold">{p.stock_piezas} pzas</Badge>
                        : <Badge tone="sage">{p.stock_piezas} pzas</Badge>}
                    </td>
                    <td>{money(p.precio_compra_paquete)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Layout>
  );
}
