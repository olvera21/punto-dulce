const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');

const routes = require('./routes');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { UPLOAD_DIR } = require('./middlewares/upload');

const TOKEN_HEADER = 'x-pos-token';

/**
 * Crea la app de Express. La usan los dos modos:
 *  - servidor web normal (src/server.js): sin token y sin pantallas compiladas.
 *  - programa de escritorio (electron/main.js): con un token secreto por arranque
 *    y sirviendo también las pantallas compiladas de frontend/dist.
 */
function crearApp({ token = null, distDir = null, logs = true } = {}) {
  const app = express();
  app.disable('x-powered-by');

  if (!token) app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
  app.use(express.json({ limit: '2mb' }));
  if (logs) app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

  // Imágenes de productos servidas como archivos estáticos
  app.use('/uploads', express.static(UPLOAD_DIR));

  app.get('/health', (req, res) => res.json({ ok: true, service: 'punto-dulce-backend' }));

  // En escritorio solo el propio programa puede usar la API (Electron agrega el token)
  if (token) {
    app.use('/api', (req, res, next) => {
      if (req.get(TOKEN_HEADER) !== token) return res.status(403).json({ ok: false, error: 'Acceso no permitido' });
      next();
    });
  }

  app.use('/api', routes);

  // Pantallas compiladas (solo en escritorio)
  if (distDir) distDir = path.resolve(distDir);
  if (distDir && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false }));
    app.get(/^(?!\/api\/|\/uploads\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { crearApp, TOKEN_HEADER };
