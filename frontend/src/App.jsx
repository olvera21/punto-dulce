import React from 'react';
import { Routes, Route } from 'react-router-dom';

import Dashboard from './pages/Dashboard.jsx';
import Ventas from './pages/Ventas.jsx';
import Productos from './pages/Productos.jsx';
import Inventario from './pages/Inventario.jsx';
import Categorias from './pages/Categorias.jsx';
import Proveedores from './pages/Proveedores.jsx';
import Promociones from './pages/Promociones.jsx';
import Deudores from './pages/Deudores.jsx';
import Devoluciones from './pages/Devoluciones.jsx';
import Recompras from './pages/Recompras.jsx';
import Solicitados from './pages/Solicitados.jsx';
import ListaCompras from './pages/ListaCompras.jsx';
import Cortes from './pages/Cortes.jsx';
import HistorialVentas from './pages/HistorialVentas.jsx';
import Ganancias from './pages/Ganancias.jsx';
import Reinversion from './pages/Reinversion.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/ventas" element={<Ventas />} />
      <Route path="/productos" element={<Productos />} />
      <Route path="/inventario" element={<Inventario />} />
      <Route path="/categorias" element={<Categorias />} />
      <Route path="/proveedores" element={<Proveedores />} />
      <Route path="/promociones" element={<Promociones />} />
      <Route path="/deudores" element={<Deudores />} />
      <Route path="/devoluciones" element={<Devoluciones />} />
      <Route path="/recompras" element={<Recompras />} />
      <Route path="/solicitados" element={<Solicitados />} />
      <Route path="/lista-compras" element={<ListaCompras />} />
      <Route path="/cortes" element={<Cortes />} />
      <Route path="/historial-ventas" element={<HistorialVentas />} />
      <Route path="/ganancias" element={<Ganancias />} />
      <Route path="/reinversion" element={<Reinversion />} />
    </Routes>
  );
}
