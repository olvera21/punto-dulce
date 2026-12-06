require('dotenv').config();
const { crearApp } = require('./app');
const { getPool } = require('./config/db');

const app = crearApp();

const PORT = process.env.PORT || 4000;

// Verifica la conexión a SQL Server al arrancar, pero no tumba el proceso
// si falla -- así puedes levantar el server y corregir el .env sin reiniciar.
getPool().catch(() => {
  console.warn('[AVISO] El servidor sigue arriba, pero sin conexión a la base de datos todavía.');
});

app.listen(PORT, () => {
  console.log(`Punto Dulce API escuchando en http://localhost:${PORT}`);
});
