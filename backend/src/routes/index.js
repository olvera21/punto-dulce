const router = require('express').Router();

router.use('/dashboard', require('./dashboard.routes'));
router.use('/notificaciones', require('./notificaciones.routes'));
router.use('/categorias', require('./categorias.routes'));
router.use('/proveedores', require('./proveedores.routes'));
router.use('/productos', require('./productos.routes'));
router.use('/inventario', require('./inventario.routes'));
router.use('/ventas', require('./ventas.routes'));
router.use('/devoluciones', require('./devoluciones.routes'));
router.use('/deudores', require('./deudores.routes'));
router.use('/promociones', require('./promociones.routes'));
router.use('/recompras', require('./recompras.routes'));
router.use('/solicitados', require('./solicitados.routes'));
router.use('/cortes', require('./cortes.routes'));
router.use('/ganancias', require('./ganancias.routes'));
router.use('/reinversion', require('./reinversion.routes'));
router.use('/lista-compras', require('./listaCompras.routes'));
router.use('/uploads', require('./uploads.routes'));

module.exports = router;
