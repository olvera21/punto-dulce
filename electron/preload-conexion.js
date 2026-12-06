// Puente seguro para la ventana de conexión: solo expone estas tres acciones.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('conexion', {
  cargar: () => ipcRenderer.invoke('conexion:cargar'),
  probar: (datos) => ipcRenderer.invoke('conexion:probar', datos),
  guardar: (datos) => ipcRenderer.invoke('conexion:guardar', datos),
});
