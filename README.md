# Punto Dulce — punto de venta

Sistema de punto de venta con **backend Node.js + Express + SQL Server** (`backend/`) y
**frontend React + Vite** (`frontend/`). Funciona de dos formas con el mismo código:

| Modo | Cómo corre | Base de datos |
|---|---|---|
| Web (como siempre) | `backend` y `frontend` por separado | la de `backend/.env` |
| Escritorio | un solo programa (Electron) con el backend por dentro | la que se configura en el programa |

Los dos modos usan la **misma base `PuntoDulceDB`**: el escritorio no copia, migra ni modifica datos.

## Programa de escritorio

### Requisitos
- Node.js 20 o superior.
- SQL Server con autenticación de SQL Server (usuario y contraseña) y TCP/IP habilitado.

### Comandos (desde la raíz del proyecto)

```bash
npm run instalar   # instala dependencias de la raíz, backend y frontend
npm run dev        # escritorio en desarrollo (recarga en caliente)
npm start          # compila las pantallas y abre el programa
npm test           # pruebas automáticas (no necesitan SQL Server ni tocan tus datos)
npm run dist       # genera el instalador release/PuntoDulce-Setup-<versión>.exe
npm run icono      # regenera build/icon.png a partir de build/icon.svg
```

> Si `npm run dev` o `npm start` no abre la ventana desde la terminal de VS Code, es por la
> variable `ELECTRON_RUN_AS_NODE`; `scripts/electron.js` ya la quita, así que usa siempre estos scripts.

### Conexión a SQL Server
- La primera vez que se abre aparece la ventana **Conexión a SQL Server**. En desarrollo se llena
  sola con los datos de `backend/.env`.
- **Probar conexión** confirma que la base sea la del punto de venta (muestra cuántos productos tiene).
- **Guardar y abrir** guarda la conexión y reinicia el programa con ella.
- Para cambiarla después: menú **Programa → Conexión a la base de datos…** (si el menú está oculto, presiona `Alt`).
- Si SQL Server no responde al abrir, el programa muestra esa misma ventana con el error en vez de cerrarse.
- Si SQL Server está en otra computadora de la red, pon su IP en *Servidor* y abre el puerto 1433 en su firewall.
- Para una instancia con nombre (ej. `SQLEXPRESS`), escríbela en *Instancia*; necesita el servicio SQL Server Browser activo.

### Dónde guarda sus archivos (`%APPDATA%\Punto Dulce`)
- `conexion.json`: datos de conexión. La contraseña va cifrada con tu cuenta de Windows.
- `uploads\`: imágenes de productos. Al abrir se copian las que trae el instalador y falten.
  Si tienes imágenes más recientes en otra carpeta `backend/uploads`, cópialas aquí.
- `logs\errores.log`: bitácora de errores.

Nada de esto se borra al desinstalar o al instalar una versión nueva encima.

### Seguridad
El backend dentro del programa solo escucha en `127.0.0.1` y exige un token secreto que se genera
en cada arranque: otros programas o páginas web de la computadora no pueden usar la API.

## Versión web

Sigue igual que antes: ver `INSTALAR.md`, `backend/README.md` y `frontend/README.md`.
