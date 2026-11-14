import React, { useState } from 'react';
import { Wallet, Plus, Pencil, Trash2, Eye, Receipt, CircleDollarSign, CheckCircle2 } from 'lucide-react';
import Layout from '../components/layout/Layout.jsx';
import { Card, Button, IconButton, Modal, Field, Input, Textarea, SearchInput, EmptyState, LoadingRow, Badge } from '../components/ui/index.jsx';
import { useFetch } from '../hooks/useFetch.js';
import { deudoresApi } from '../api/resources.js';
import { useToast } from '../hooks/useToast.jsx';
import { money, dateTime } from '../utils/format.js';

export default function Deudores() {
  const [buscar, setBuscar] = useState('');
  const { data, loading, reload } = useFetch(deudoresApi.listar, []);
  const notify = useToast();
  const [modal, setModal] = useState(null);
  const [detalleId, setDetalleId] = useState(null);
  const [saving, setSaving] = useState(false);

  const lista = (data || []).filter((d) => d.nombre.toLowerCase().includes(buscar.toLowerCase()));

  const abrirNuevo = () => setModal({ nombre: '', telefono: '', notas: '' });
  const abrirEditar = (d) => setModal({ ...d });

  const guardar = async () => {
    if (!modal.nombre?.trim()) return notify('El nombre es obligatorio', 'error');
    setSaving(true);
    try {
      if (modal.id) await deudoresApi.actualizar(modal.id, modal);
      else await deudoresApi.crear(modal);
      notify(modal.id ? 'Cliente actualizado' : 'Cliente creado');
      setModal(null);
      reload();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (d) => {
    if (!confirm(`¿Eliminar a "${d.nombre}"? Sus deudas abiertas se cancelarán.`)) return;
    try {
      await deudoresApi.eliminar(d.id);
      notify('Cliente eliminado');
      reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <Layout title="Fiados" subtitle="Clientes con saldo pendiente">
      <div className="toolbar">
        <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar cliente…" />
        <Button icon={Plus} onClick={abrirNuevo}>Nuevo cliente</Button>
      </div>

      <Card>
        {loading && <LoadingRow />}
        {!loading && lista.length === 0 && <EmptyState icon={Wallet} title="Sin clientes fiados" description="Se crean automáticamente al vender fiado desde el punto de venta." />}
        {!loading && lista.length > 0 && (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Cliente</th><th>Teléfono</th><th>Deudas</th><th>Saldo pendiente</th><th></th></tr></thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.id}>
                    <td>{d.nombre}</td>
                    <td className="text-muted">{d.telefono || '—'}</td>
                    <td>{d.num_deudas}</td>
                    <td>{d.saldo_total > 0 ? <Badge tone="danger">{money(d.saldo_total)}</Badge> : <Badge tone="sage">Al corriente</Badge>}</td>
                    <td>
                      <div className="flex gap-8" style={{ justifyContent: 'flex-end' }}>
                        <IconButton icon={Eye} onClick={() => setDetalleId(d.id)} />
                        <IconButton icon={Pencil} onClick={() => abrirEditar(d)} />
                        <IconButton icon={Trash2} onClick={() => eliminar(d)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.id ? 'Editar cliente' : 'Nuevo cliente'}
        footer={<>
          <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
          <Button onClick={guardar} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </>}
      >
        {modal && (
          <>
            <Field label="Nombre"><Input value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></Field>
            <Field label="Teléfono"><Input value={modal.telefono || ''} onChange={(e) => setModal({ ...modal, telefono: e.target.value })} /></Field>
            <Field label="Notas"><Textarea value={modal.notas || ''} onChange={(e) => setModal({ ...modal, notas: e.target.value })} /></Field>
          </>
        )}
      </Modal>

      <DetalleDeudorModal id={detalleId} onClose={() => setDetalleId(null)} onCambio={reload} />
    </Layout>
  );
}

function DetalleDeudorModal({ id, onClose, onCambio }) {
  const { data, loading, reload } = useFetch(() => (id ? deudoresApi.obtener(id) : Promise.resolve({ data: null })), [id]);
  const notify = useToast();
  const [pagoDeuda, setPagoDeuda] = useState(null);
  const [monto, setMonto] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (!id) return null;

  const pagar = async () => {
    const m = Number(monto);
    if (!monto || !Number.isFinite(m) || m <= 0) return notify('Indica un monto válido', 'error');
    if (Math.round(m * 100) > Math.round(Number(pagoDeuda.saldo) * 100)) {
      return notify(`El abono no puede ser mayor que el saldo (${money(pagoDeuda.saldo)})`, 'error');
    }
    setEnviando(true);
    try {
      await deudoresApi.registrarPago(id, { deuda_id: pagoDeuda.id, monto: Number(monto) });
      notify('Pago registrado');
      setPagoDeuda(null); setMonto('');
      reload(); onCambio();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal open={!!id} onClose={onClose} title={data ? data.nombre : 'Cliente'} width="620px">
      {loading && <LoadingRow />}
      {data && (
        <>
          {data.deudas.length === 0 && <EmptyState icon={Receipt} title="Sin deudas registradas" />}
          {data.deudas.map((deuda) => (
            <Card key={deuda.id} className="card-pad">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-8">
                    <strong>{money(deuda.total)}</strong>
                    <Badge tone={deuda.estado === 'pagado' ? 'sage' : deuda.estado === 'parcial' ? 'gold' : deuda.estado === 'cancelado' ? 'lav' : 'danger'}>{deuda.estado}</Badge>
                  </div>
                  <div className="text-muted" style={{ fontSize: 12 }}>{dateTime(deuda.fecha)} · Saldo: {money(deuda.saldo)}</div>
                </div>
                {deuda.saldo > 0 && (
                  <Button size="sm" variant="secondary" icon={CircleDollarSign} onClick={() => { setPagoDeuda(deuda); setMonto(''); }}>Abonar</Button>
                )}
              </div>
              {deuda.detalle.length > 0 && (
                <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12.5, color: 'var(--color-text-muted)' }}>
                  {deuda.detalle.map((d) => (
                    <li key={d.id}>
                      {d.cantidad_gramos != null ? `${d.cantidad_gramos}g` : `${d.cantidad} x`} {d.nombre_producto} — {money(d.subtotal)}
                    </li>
                  ))}
                </ul>
              )}
              {deuda.estado === 'pagado' && deuda.venta_id && (
                <div className="flex items-center gap-8" style={{ marginTop: 10, fontSize: 12, color: 'var(--color-sage-strong)' }}>
                  <CheckCircle2 size={14} /> Saldada — se registró como venta #{deuda.venta_id} en el historial
                </div>
              )}
              {deuda.pagos.length > 0 && (
                <div className="mt-24" style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text-faint)', textTransform: 'uppercase' }}>Pagos</div>
                  {deuda.pagos.map((p) => (
                    <div key={p.id} className="flex justify-between" style={{ fontSize: 12.5, padding: '4px 0' }}>
                      <span className="text-muted">{dateTime(p.fecha)}</span>
                      <Badge tone="sage">{money(p.monto)}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </>
      )}

      <Modal
        open={!!pagoDeuda}
        onClose={() => setPagoDeuda(null)}
        title="Registrar abono"
        footer={<>
          <Button variant="secondary" onClick={() => setPagoDeuda(null)}>Cancelar</Button>
          <Button onClick={pagar} disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar abono'}</Button>
        </>}
      >
        {pagoDeuda && (
          <>
            <Field label={`Monto a abonar (saldo: ${money(pagoDeuda.saldo)})`}>
              <Input type="number" step="0.01" min="0.01" max={Number(pagoDeuda.saldo)} autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} />
            </Field>
            <Button size="sm" variant="secondary" onClick={() => setMonto(String(Number(pagoDeuda.saldo)))}>
              Liquidar todo ({money(pagoDeuda.saldo)})
            </Button>
          </>
        )}
      </Modal>
    </Modal>
  );
}
