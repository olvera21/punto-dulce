// Proceso principal: lee la conexión a SQL Server, arranca el backend dentro del
// programa (solo en 127.0.0.1, con un token por arranque) y muestra la ventana.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');

const NOMBRE = 'Punto Dulce';

// Carpeta de datos fija (conexión, imágenes, bitácora), aunque cambie la versión del programa
app.setPath('userData', process.env.POS_DATA_DIR || path.join(app.getPath('appData'), NOMBRE));

const conexion = require('./conexion');

// En desarrollo las pantallas vienen de Vite (npm run dev); en producción, de frontend/dist
const DEV_URL = process.env.VITE_DEV_SERVER || null;
const DEV_API_PORT = 3918;
const ICONO = path.join(__dirname, '..', 'build', 'icon.png');

let ventana = null;
let ventanaConexion = null;
let servidor = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = ventana || ventanaConexion;
    if (!w) return;
    if (w.isMinimized()) w.restore();
    w.focus();
  });
  app.whenReady().then(inicio).catch((err) => {
    console.error('Error al iniciar:', err);
    dialog.showErrorBox(`${NOMBRE} no pudo iniciar`, String(err?.message || err));
    app.quit();
  });
}

// ---------- Bitácora de errores ----------

function iniciarBitacora() {
  const dir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const archivo = path.join(dir, 'errores.log');
  try {
    if (fs.existsSync(archivo) && fs.statSync(archivo).size > 5 * 1024 * 1024) fs.renameSync(archivo, `${archivo}.1`);
  } catch { /* si no se puede rotar, se sigue escribiendo */ }
  const original = console.error.bind(console);
  console.error = (...args) => {
    original(...args);
    const linea = args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    try { fs.appendFileSync(archivo, `[${new Date().toISOString()}] ${linea}\n`); } catch { /* sin bitácora */ }
  };
}

// ---------- Imágenes de productos ----------

// Instalado, el programa no puede escribir en su propia carpeta: las imágenes viven en
// %APPDATA%\Punto Dulce\uploads. Al abrir se copian las que trae el instalador y falten.
function prepararImagenes() {
  if (!app.isPackaged) return; // en desarrollo se usa backend/uploads, igual que la versión web
  const destino = path.join(app.getPath('userData'), 'uploads');
  fs.mkdirSync(destino, { recursive: true });
  const origen = path.join(process.resourcesPath, 'uploads');
  if (fs.existsSync(origen)) {
    for (const nombre of fs.readdirSync(origen)) {
      const d = path.join(destino, nombre);
      if (!fs.existsSync(d)) {
        try { fs.copyFileSync(path.join(origen, nombre), d); } catch (err) { console.error('No se copió la imagen', nombre, err.message); }
      }
    }
  }
  process.env.POS_UPLOADS_DIR = destino;
}

// ---------- Arranque ----------

async function inicio() {
  iniciarBitacora();
  registrarIpcConexion();
  prepararImagenes();
  process.env.NODE_ENV = app.isPackaged ? 'production' : 'development';

  const c = await conexion.leer();
  if (!c) return abrirConexion({ primeraVez: true });

  conexion.aplicarAlEntorno(c);
  const prueba = await conexion.probar(c);
  if (!prueba.ok) return abrirConexion({ error: prueba.error });

  await abrirPrograma();
}

async function abrirPrograma() {
  const { crearApp, TOKEN_HEADER } = require('../backend/src/app');
  const { getPool } = require('../backend/src/config/db');
  await getPool();

  const token = crypto.randomBytes(32).toString('hex');
  const expressApp = crearApp({
    token,
    distDir: path.join(__dirname, '..', 'frontend', 'dist'),
    logs: !app.isPackaged,
  });
  const port = await new Promise((resolve, reject) => {
    servidor = expressApp.listen(DEV_URL ? DEV_API_PORT : 0, '127.0.0.1', () => resolve(servidor.address().port));
    servidor.on('error', reject);
  });

  const origen = `http://127.0.0.1:${port}`;
  const origenes = [origen, DEV_URL].filter(Boolean);
  const esPropia = (url) => origenes.some((o) => url === o || url.startsWith(`${o}/`));

  // El token se agrega a cada petición de la app hacia su propio servidor
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    if (esPropia(details.url)) details.requestHeaders[TOKEN_HEADER] = token;
    callback({ requestHeaders: details.requestHeaders });
  });

  Menu.setApplicationMenu(crearMenu());

  ventana = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: NOMBRE,
    icon: ICONO,
    backgroundColor: '#F6F8F7',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  ventana.once('ready-to-show', () => {
    ventana.maximize();
    ventana.show();
  });

  // Enlaces externos, en el navegador; nunca se navega fuera del programa
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && !esPropia(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  ventana.webContents.on('will-navigate', (e, url) => {
    if (!esPropia(url)) e.preventDefault();
  });
  ventana.on('closed', () => { ventana = null; });

  await ventana.loadURL(DEV_URL || origen);
}

function crearMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Programa',
      submenu: [
        { label: 'Conexión a la base de datos…', click: () => abrirConexion({}) },
        { label: 'Abrir carpeta de datos', click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        { role: 'reload', label: 'Recargar' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Herramientas de desarrollo' }]),
        { type: 'separator' },
        { role: 'quit', label: 'Salir' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'zoomIn', label: 'Acercar' },
        { role: 'zoomOut', label: 'Alejar' },
        { role: 'resetZoom', label: 'Tamaño normal' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
      ],
    },
  ]);
}

// ---------- Ventana de conexión ----------

// true mientras se guarda una conexión nueva: cerrar la ventana de conexión no debe cerrar el programa
let cambiandoConexion = false;

function abrirConexion({ primeraVez = false, error = null }) {
  if (ventanaConexion) return ventanaConexion.focus();
  ventanaConexion = new BrowserWindow({
    width: 560,
    height: 700,
    resizable: false,
    parent: ventana || undefined,
    modal: !!ventana,
    title: `${NOMBRE} · Conexión a SQL Server`,
    icon: ICONO,
    backgroundColor: '#F6F8F7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload-conexion.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  ventanaConexion.setMenu(null);
  ventanaConexion.on('closed', () => {
    ventanaConexion = null;
    if (!ventana && !cambiandoConexion) app.quit(); // sin conexión no hay programa que mostrar
  });
  ventanaConexion.loadFile(path.join(__dirname, 'conexion.html'), {
    query: { primeraVez: primeraVez ? '1' : '0', error: error || '' },
  });
}

function registrarIpcConexion() {
  ipcMain.handle('conexion:cargar', async () => (await conexion.leer()) || conexion.sugerida());
  ipcMain.handle('conexion:probar', (e, datos) => conexion.probar(datos || {}));
  ipcMain.handle('conexion:guardar', async (e, datos) => {
    const prueba = await conexion.probar(datos || {});
    if (!prueba.ok) return prueba;
    const c = await conexion.guardar(datos);
    conexion.aplicarAlEntorno(c);
    // Se aplica sin reiniciar el programa (un reinicio cerraría también Vite en npm run dev)
    setTimeout(() => usarConexionNueva().catch((err) => {
      console.error('No se pudo abrir con la conexión nueva:', err);
      dialog.showErrorBox(`${NOMBRE} no pudo iniciar`, String(err?.message || err));
      app.quit();
    }), 600);
    return prueba;
  });
}

async function usarConexionNueva() {
  cambiandoConexion = true;
  try {
    if (ventana) {
      // El programa ya estaba abierto: se reconecta el pool y se recargan las pantallas
      await require('../backend/src/config/db').reconectar();
      ventana.webContents.reload();
    } else {
      await abrirPrograma();
    }
    // La ventana de conexión se cierra hasta que el programa ya está abierto
    ventanaConexion?.close();
  } finally {
    cambiandoConexion = false;
  }
}

app.on('window-all-closed', () => {
  if (!cambiandoConexion) app.quit();
});

app.on('will-quit', () => {
  servidor?.close();
});
