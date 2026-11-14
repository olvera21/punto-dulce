import React, { useState } from 'react';
import { Undo2, Search, ReceiptText } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, CardHeader, Button, Input, Field, EmptyState, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { useNotificaciones } from '../hooks/useNotificaciones.jsx';
import { devolucionesApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, dateTime } from '../utils/format.js';

const esGranel = (l) => l.tipo_venta === 'granel';
const unidad = (l) => (esGranel(l) ? 'g' : ' pzas');

export default function Devoluciones() {
  const [ventaId, setVentaId] = useState('');
  const [buscando, setBuscando] = useState(null); // {venta, lineas}
  const [cantidades, setCantidades] = useState({});
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const notify = useToast();
  const notif = useNotificaciones();

  const { data: historial, reload: reloadHistorial } = useFetch(devolucionesApi.listar, []);

  const buscar = async () => {
    const id = Number(ventaId);
    if (!Number.isInteger(id) || id <= 0) return notify('Escribe un número de venta válido', 'error');
    try {
      const res = await devolucionesApi.buscarVenta(id);
      setBuscando(res.data);
      setCantidades({});
    } catch (err) {
      notify(err.message, 'error');
      setBuscando(null);
    }
  };

  const cambiarCantidad = (l, valor) => {
    if (valor === '') return setCantidades({ ...cantidades, [l.id]: '' });
    let n = Number(valor);
    if (!Number.isFinite(n)) return;
    n = esGranel(l) ? Math.round(n * 100) / 100 : Math.floor(n);
    setCantidades({ ...cantidades, [l.id]: Math.min(Number(l.disponible), Math.max(0, n)) });
  };

  const procesar = async () => {
    const lineasPorId = new Map(buscando.lineas.map((l) => [l.id, l]));
    const items = Object.entries(cantidades)
      .filter(([, v]) => Number(v) > 0)
      .map(([id, v]) => {
        const l = lineasPorId.get(Number(id));
        return esGranel(l)
          ? { detalle_venta_id: Number(id), gramos: Number(v) }
          : { detalle_venta_id: Number(id), cantidad: Number(v) };
      });
    if (items.length === 0) return notify('Indica cuántas piezas o gramos devolver', 'error');
    setEnviando(true);
    try {
      const res = await devolucionesApi.crear({ venta_id: buscando.venta.id, motivo: motivo || 'Sin especificar', items });
      notify(`Devolución registrada por ${money(res.data.total_devuelto)}`);
      setBuscando(null); setVentaId(''); setMotivo(''); setCantidades({});
      reloadHistorial();
      notif?.reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Layout title="Devoluciones" subtitle="Regresa productos de una venta ya realizada">
      <Card className="card-pad">
        <div className="flex gap-8" style={{ maxWidth: 380 }}>
          <Input type="number" min="1" placeholder="Número de venta (#)" value={ventaId} onChange={(e) => setVentaId(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscar()} />
          <Button icon={Search} onClick={buscar}>Buscar</Button>
        </div>
      </Card>

      {buscando && (
        <Card className="mt-24">
          <CardHeader icon={ReceiptText} title={`Venta #${buscando.venta.id} · ${dateTime(buscando.venta.fecha)} · ${money(buscando.venta.total)}`} />
          {buscando.lineas.length === 0 ? (
            <EmptyState icon={Undo2} title="Nada por devolver" description="Todo lo de esta venta ya fue devuelto." />
          ) : (
            <>
              <div className="table-wrap">
                <table className="dtable">
                  <thead><tr><th>Producto</th><th>Vendido</th><th>Ya devuelto</th><th>Devolver ahora</th></tr></thead>
                  <tbody>
                    {buscando.lineas.map((l) => (
                      <tr key={l.id}>
                        <td>{l.prod_nombre}</td>
                        <td>{esGranel(l) ? Number(l.cantidad_gramos) : l.cantidad}{unidad(l)}</td>
                        <td className="text-muted">{esGranel(l) ? Number(l.ya_devuelto_gramos) : l.ya_devuelto}{unidad(l)}</td>
                        <td>
                          <div className="flex items-center gap-8">
                            <Input type="number" min="0" max={l.disponible} step={esGranel(l) ? '0.01' : '1'} style={{ width: 90 }}
                              value={cantidades[l.id] ?? ''}
                              onChange={(e) => cambiarCantidad(l, e.target.value)} />
                            <span className="text-faint" style={{ fontSize: 12 }}>máx. {l.disponible}{unidad(l)}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-pad" style={{ paddingTop: 4 }}>
                <div className="grid grid-2">
                  <Field label="Motivo"><Input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. Producto caducado" /></Field>
                  <div style={{ display: 'flex', alignItems: 'end' }}>
                    <Button onClick={procesar} disabled={enviando} className="w-full">{enviando ? 'Procesando…' : 'Registrar devolución'}</Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      <Card className="mt-24">
        <CardHeader icon={Undo2} title="Historial de devoluciones" />
        {(!historial || historial.length === 0) ? (
          <EmptyState icon={Undo2} title="Sin devoluciones registradas" />
        ) : (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Venta</th><th>Fecha</th><th>Motivo</th><th>Total devuelto</th></tr></thead>
              <tbody>
                {historial.map((d) => (
                  <tr key={d.id}>
                    <td>#{d.venta_id}</td>
                    <td className="text-muted">{dateTime(d.fecha)}</td>
                    <td>{d.motivo}</td>
                    <td><Badge tone="danger">{money(d.total_devuelto)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Layout>
  );
}
