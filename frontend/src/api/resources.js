import { api } from './client';

export const dashboardApi = {
  resumen: () => api.get('/dashboard'),
};

export const notificacionesApi = {
  listar: () => api.get('/notificaciones'),
};

export const categoriasApi = {
  listar: () => api.get('/categorias'),
  crear: (data) => api.post('/categorias', data),
  actualizar: (id, data) => api.put(`/categorias/${id}`, data),
  eliminar: (id) => api.delete(`/categorias/${id}`),
};

export const proveedoresApi = {
  listar: (params) => api.get('/proveedores', { params }),
  obtener: (id) => api.get(`/proveedores/${id}`),
  crear: (data) => api.post('/proveedores', data),
  actualizar: (id, data) => api.put(`/proveedores/${id}`, data),
  eliminar: (id) => api.delete(`/proveedores/${id}`),
};

export const productosApi = {
  listar: (params) => api.get('/productos', { params }),
  obtener: (id) => api.get(`/productos/${id}`),
  crear: (data) => api.post('/productos', data),
  actualizar: (id, data) => api.put(`/productos/${id}`, data),
  agregarEntrada: (id, data) => api.patch(`/productos/${id}/entrada`, data),
  eliminar: (id) => api.delete(`/productos/${id}`),
};

export const inventarioApi = {
  listar: (params) => api.get('/inventario', { params }),
  ajustar: (id, data) => api.patch(`/inventario/${id}`, data),
};

export const ventasApi = {
  posData: () => api.get('/ventas/pos-data'),
  listar: (params) => api.get('/ventas', { params }),
  obtener: (id) => api.get(`/ventas/${id}`),
  crear: (data) => api.post('/ventas', data),
};

export const devolucionesApi = {
  listar: () => api.get('/devoluciones'),
  buscarVenta: (ventaId) => api.get(`/devoluciones/venta/${ventaId}`),
  crear: (data) => api.post('/devoluciones', data),
};

export const deudoresApi = {
  listar: () => api.get('/deudores'),
  obtener: (id) => api.get(`/deudores/${id}`),
  crear: (data) => api.post('/deudores', data),
  actualizar: (id, data) => api.put(`/deudores/${id}`, data),
  eliminar: (id) => api.delete(`/deudores/${id}`),
  registrarPago: (id, data) => api.post(`/deudores/${id}/pagos`, data),
};

export const promocionesApi = {
  listar: () => api.get('/promociones'),
  obtener: (id) => api.get(`/promociones/${id}`),
  productosDisponibles: () => api.get('/promociones/productos-disponibles'),
  crear: (data) => api.post('/promociones', data),
  actualizar: (id, data) => api.put(`/promociones/${id}`, data),
  cambiarEstado: (id, activa) => api.patch(`/promociones/${id}/estado`, { activa }),
  eliminar: (id) => api.delete(`/promociones/${id}`),
};

export const recomprasApi = {
  listar: () => api.get('/recompras'),
  formData: () => api.get('/recompras/form-data'),
  sugeridos: (params) => api.get('/recompras/sugeridos', { params }),
  ultima: (params) => api.get('/recompras/ultima', { params }),
  obtener: (id) => api.get(`/recompras/${id}`),
  crear: (data) => api.post('/recompras', data),
};

export const solicitadosApi = {
  listar: (params) => api.get('/solicitados', { params }),
  crear: (data) => api.post('/solicitados', data),
  actualizar: (id, data) => api.put(`/solicitados/${id}`, data),
  marcarSurtido: (id) => api.patch(`/solicitados/${id}/surtir`),
  eliminar: (id) => api.delete(`/solicitados/${id}`),
};

export const cortesApi = {
  resumen: (params) => api.get('/cortes', { params }),
  ventasDelRango: (params) => api.get('/cortes/ventas', { params }),
  topProductos: (params) => api.get('/cortes/top-productos', { params }),
  detalleVenta: (id) => api.get(`/cortes/venta/${id}`),
};

export const reinversionApi = {
  resumen: (params) => api.get('/reinversion', { params }),
};

export const gananciasApi = {
  resumen: () => api.get('/ganancias'),
};

export const listaComprasApi = {
  listar: () => api.get('/lista-compras'),
};

export const uploadsApi = {
  subirImagen: (file) => {
    const fd = new FormData();
    fd.append('imagen', file);
    return api.post('/uploads/imagen', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};
