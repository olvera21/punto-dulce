import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { money, formatISODateLocal } from './format.js';

const NEGOCIO = 'Dulcería Olvera Camacho';

// Colores del PDF (mismos tonos que la app: rosa mexicano + verde menta)
const COLOR_PRIMARIO = [140, 34, 84];   // rosa mexicano, versión sobria
const COLOR_TEXTO = [31, 41, 40];
const COLOR_MUTED = [110, 122, 118];
const COLOR_DANGER = [163, 44, 39];
const COLOR_GOLD = [143, 106, 31];

export function generarPdfListaCompras(productos, filtrosTexto = []) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  // --- Encabezado ---
  doc.setFillColor(...COLOR_PRIMARIO);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...COLOR_TEXTO);
  doc.text(NEGOCIO, margin, 46);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Lista de compras', margin, 64);

  const fecha = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' });
  doc.setFontSize(9.5);
  doc.text(`Generado el ${fecha}`, pageWidth - margin, 46, { align: 'right' });
  doc.text(`${productos.length} producto(s)`, pageWidth - margin, 60, { align: 'right' });

  let cursorY = 82;
  if (filtrosTexto.length > 0) {
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`Filtros aplicados: ${filtrosTexto.join(' · ')}`, margin, cursorY);
    cursorY += 14;
  }

  doc.setDrawColor(225, 227, 226);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 16;

  // --- Tabla ---
  const filas = productos.map((p) => {
    const estado = p.stock_piezas === 0 ? 'Agotado' : p.stock_piezas < 5 ? 'Stock bajo' : 'OK';
    return [p.nombre, p.cat_nombre || '—', p.prov_nombre || '—', `${p.stock_piezas} pzas`, estado, money(p.precio_compra_paquete)];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [['Producto', 'Categoría', 'Proveedor', 'Stock', 'Estado', 'Costo/paquete']],
    body: filas,
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 7, textColor: COLOR_TEXTO, lineColor: [232, 235, 234], lineWidth: 0.5 },
    headStyles: { fillColor: COLOR_PRIMARIO, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    alternateRowStyles: { fillColor: [249, 250, 250] },
    columnStyles: {
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 4) {
        const valor = data.cell.raw;
        if (valor === 'Agotado') { data.cell.styles.textColor = COLOR_DANGER; data.cell.styles.fontStyle = 'bold'; }
        else if (valor === 'Stock bajo') { data.cell.styles.textColor = COLOR_GOLD; data.cell.styles.fontStyle = 'bold'; }
      }
    },
    didDrawPage: () => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(
        `Página ${doc.internal.getCurrentPageInfo().pageNumber} de ${pageCount}`,
        pageWidth - margin, doc.internal.pageSize.getHeight() - 24, { align: 'right' }
      );
      doc.text(NEGOCIO, margin, doc.internal.pageSize.getHeight() - 24);
    },
  });

  const nombreArchivo = `lista-compras-${formatISODateLocal(new Date())}.pdf`;
  doc.save(nombreArchivo);
}
