import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { money, parseDate, formatISODateLocal } from './format.js';

const NEGOCIO = 'Dulcería Olvera Camacho';

const COLOR_PRIMARIO = [140, 34, 84];
const COLOR_TEXTO = [31, 41, 40];
const COLOR_MUTED = [110, 122, 118];

export function generarPdfRecompra(recompra) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  doc.setFillColor(...COLOR_PRIMARIO);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...COLOR_TEXTO);
  doc.text(NEGOCIO, margin, 46);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(`Comprobante de recompra #${recompra.id}`, margin, 64);

  const fecha = parseDate(recompra.fecha).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' });
  doc.setFontSize(9.5);
  doc.text(`Fecha: ${fecha}`, pageWidth - margin, 46, { align: 'right' });
  doc.text(`Proveedor: ${recompra.prov_nombre || 'Sin proveedor específico'}`, pageWidth - margin, 60, { align: 'right' });

  let cursorY = 82;
  doc.setDrawColor(225, 227, 226);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 16;

  const filas = recompra.detalle.map((d) => [
    d.prod_nombre,
    d.paquetes,
    money(d.precio_compra_paquete),
    d.piezas_agregadas != null ? `${d.piezas_agregadas} pzas` : (d.gramos_agregados != null ? `${d.gramos_agregados}g` : '—'),
    money(Number(d.paquetes) * Number(d.precio_compra_paquete)),
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [['Producto', 'Paquetes', 'Precio/paquete', 'Agregado a stock', 'Subtotal']],
    body: filas,
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 7, textColor: COLOR_TEXTO, lineColor: [232, 235, 234], lineWidth: 0.5 },
    headStyles: { fillColor: COLOR_PRIMARIO, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    alternateRowStyles: { fillColor: [249, 250, 250] },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'center' },
      4: { halign: 'right' },
    },
    foot: [['', '', '', 'Total', money(recompra.total_invertido)]],
    footStyles: { fillColor: [249, 250, 250], textColor: COLOR_TEXTO, fontStyle: 'bold', fontSize: 10.5 },
    didDrawPage: () => {
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(NEGOCIO, margin, doc.internal.pageSize.getHeight() - 24);
    },
  });

  let finalY = doc.lastAutoTable.finalY + 20;
  if (recompra.notas) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_TEXTO);
    doc.text('Notas:', margin, finalY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(doc.splitTextToSize(recompra.notas, pageWidth - margin * 2), margin, finalY + 14);
  }

  doc.save(`recompra-${recompra.id}-${formatISODateLocal(parseDate(recompra.fecha))}.pdf`);
}
