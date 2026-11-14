require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');

const routes = require('./routes');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { getPool } = require('./config/db');

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '2mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Imágenes de productos servidas como archivos estáticos
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/health', (req, res) => res.json({ ok: true, service: 'punto-dulce-backend' }));

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 4000;

// Verifica la conexión a SQL Server al arrancar, pero no tumba el proceso
// si falla -- así puedes levantar el server y corregir el .env sin reiniciar.
getPool().catch(() => {
  console.warn('⚠️  El servidor sigue arriba, pero sin conexión a la base de datos todavía.');
});

app.listen(PORT, () => {
  console.log(`Punto Dulce API escuchando en http://localhost:${PORT}`);
});
