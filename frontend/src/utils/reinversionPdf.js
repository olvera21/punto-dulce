import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { money, parseDate } from './format.js';

const NEGOCIO = 'Dulcería Olvera Camacho';
const COLOR_PRIMARIO = [140, 34, 84];
const COLOR_TEXTO = [31, 41, 40];
const COLOR_MUTED = [110, 122, 118];

const fechaLarga = (iso) => parseDate(iso).toLocaleDateString('es-MX', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
const cantidadTxt = (g) => [g.piezas ? `${g.piezas} pzas` : null, g.gramos ? `${g.gramos}g` : null].filter(Boolean).join(' + ') || '—';

/** PDF de "cuánto separar para cada proveedor": una hoja para el sobre/cajón del efectivo. */
export function generarPdfReinversion(data, { conDetalle = true } = {}) {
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
  doc.text('Reinversión por proveedor (dinero a separar para resurtir)', margin, 64);
  doc.setFontSize(9.5);
  const periodo = data.desde === data.hasta ? fechaLarga(data.desde) : `${fechaLarga(data.desde)} al ${fechaLarga(data.hasta)}`;
  doc.text(doc.splitTextToSize(periodo, 260), pageWidth - margin, 46, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLOR_PRIMARIO);
  doc.text(`Total a separar: ${money(data.total_reponer)}`, margin, 92);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(`De ${money(data.total_venta)} vendidos (a precio de venta). Montos a costo de compra, netos de devoluciones.`, margin, 107);

  const conVenta = data.proveedores.filter((p) => p.productos.length > 0);
  const body = [];
  for (const p of conVenta) {
    body.push([{ content: p.nombre, styles: { fontStyle: 'bold' } }, cantidadTxt(p), money(p.venta), { content: money(p.costo), styles: { fontStyle: 'bold' } }]);
    if (conDetalle) {
      for (const pr of p.productos) {
        body.push([{ content: `   ${pr.producto}`, styles: { textColor: COLOR_MUTED } }, cantidadTxt(pr), money(pr.venta), money(pr.costo)]);
      }
    }
  }

  autoTable(doc, {
    startY: 120,
    margin: { left: margin, right: margin },
    head: [['Proveedor / producto', 'Vendido', 'Precio de venta', 'A separar (costo)']],
    body,
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 6, textColor: COLOR_TEXTO, lineColor: [232, 235, 234], lineWidth: 0.5 },
    headStyles: { fillColor: COLOR_PRIMARIO, textColor: 255, fontStyle: 'bold', fontSize: 9 },
    columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    foot: [['Total a separar', '', money(data.total_venta), money(data.total_reponer)]],
    footStyles: { fillColor: [249, 250, 250], textColor: COLOR_TEXTO, fontStyle: 'bold', fontSize: 10.5 },
    didDrawPage: () => {
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(NEGOCIO, margin, doc.internal.pageSize.getHeight() - 24);
    },
  });

  let y = doc.lastAutoTable.finalY + 22;
  const nota = (titulo, grupos) => {
    if (!grupos.length) return;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_TEXTO);
    doc.text(titulo, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    y += 13;
    for (const g of grupos) {
      doc.text(`${g.nombre}: ${money(g.costo)} a costo (${money(g.venta)} vendidos)`, margin + 8, y);
      y += 12;
    }
    y += 8;
  };
  nota('No incluido en el total (sin proveedor asignado):', data.sin_proveedor ? [data.sin_proveedor] : []);
  nota('No incluido en el total (proveedores que no se resurten):', data.excluidos || []);

  doc.save(`reinversion-${data.desde}${data.hasta !== data.desde ? `-a-${data.hasta}` : ''}.pdf`);
}
