export function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
}

/**
 * Convierte lo que regresa el backend a un Date correcto en hora local.
 * Los campos tipo DATE (sin hora, ej. "2026-08-20" o "2026-08-20T00:00:00.000Z")
 * se interpretan como el día calendario indicado, sin restarle horas por zona
 * horaria (evita que se muestren un día antes). Los campos con hora real se
 * parsean normal, ya que sí traen el instante completo.
 */
export function parseDate(d) {
  if (!d) return null;
  if (d instanceof Date) return d;
  const soloFecha = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z?)?$/.test(d);
  if (soloFecha) {
    const [y, m, day] = d.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, day);
  }
  return new Date(d);
}

export function dateShort(d) {
  const parsed = parseDate(d);
  if (!parsed) return '—';
  return parsed.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function dateTime(d) {
  const parsed = parseDate(d);
  if (!parsed) return '—';
  return parsed.toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function todayISO() {
  // Igual que en el backend: nunca toISOString() aquí, salta de día entre
  // las 18:00 y la medianoche en México por ser conversión a UTC.
  return formatISODateLocal(new Date());
}

export function formatISODateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
