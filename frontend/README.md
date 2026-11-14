# El Rincón Dulce — Frontend

React + Vite, conectado al backend en `../backend`.

## Arranque

```bash
cd frontend
npm install
cp .env.example .env      # apunta a tu backend, por defecto http://localhost:4000/api
npm run dev
```

Abre `http://localhost:5173`.

## Sistema de diseño

Paleta seria y profesional — rosa mexicano + verde menta como acentos
principales, neutrales fríos, sin emojis — solo iconografía de
[lucide-react](https://lucide.dev).

| Token | Uso |
|---|---|
| `--color-rose` | Acento principal — rosa mexicano (botones primarios, precios) |
| `--color-sage` | Verde menta — estados positivos (stock ok, ganancias) |
| `--color-gold` | Alertas suaves (stock bajo) |
| `--color-lavender` | Gris azulado neutral — etiquetas informativas (categorías) |
| `--color-danger` | Alertas fuertes (agotado, saldo pendiente) |

Los nombres de variable (`rose`, `sage`, `lavender`) quedaron igual que en la
primera versión aunque el color detrás cambió — así todos los componentes
(`Badge`, `StatCard`, etc.) siguen funcionando sin tocarlos uno por uno si
más adelante quieres ajustar tonos.

Tipografía: **Fraunces** (display, encabezados) + **Manrope** (texto, datos).
Todo el sistema vive en `src/styles/tokens.css` y `src/styles/global.css`.

La firma visual del proyecto es el filo festoneado (`.scallop-divider`) bajo
la barra superior — un guiño discreto al empaque de dulces, sin caer en lo
infantil.

## Estructura

```
src/
  api/            Cliente axios + un archivo por recurso del backend
  components/
    layout/        Sidebar, Topbar, Layout
    ui/             Button, Card, Modal, Badge, Input, etc. (design system)
  hooks/            useFetch (carga de datos), useToast (notificaciones)
  pages/            Una página por módulo del sistema
  styles/           tokens.css (paleta/tipografía) + global.css
```

## Páginas

Dashboard · Punto de venta (POS) · Productos · Inventario · Categorías ·
Proveedores · Promociones · Fiados · Devoluciones · Recompras ·
Solicitados · Lista de compras · Cortes de caja · Ganancias

### Notas de funcionalidad

- **Promociones mezcladas**: al crear una promo de tipo "cantidad" o "combo"
  puedes marcar "Mezclar productos" para que la cantidad mínima se cuente
  combinando cualquiera de los productos incluidos (ej. 1 paleta blanca + 1
  azul cuentan como 2 piezas de una promo "2x$3").
- **Alerta de stock tras la venta**: si una venta deja algún producto
  agotado o con menos de 5 piezas, se muestra un aviso inmediato en el POS.
- **Lista de compras en PDF**: el botón "Descargar PDF" genera un documento
  con los filtros aplicados, pensado para llevarlo impreso o en el celular
  sin necesidad de abrir la app (`src/utils/listaComprasPdf.js`, con
  jsPDF + jspdf-autotable).

## Build de producción

```bash
npm run build     # genera dist/
npm run preview   # sirve el build localmente para probarlo
```
