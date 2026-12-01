import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import { filingsApi } from '@/lib/api';
import {
  CHANNEL_LABEL, FILING_STATUS, FilingDetail, FilingSummary, Organization, WEB_FORM_REGIMEN, errMsg, fmtIso, fmtPeriodo, useCapabilities, useOrg,
} from '@/lib/filings';
import { formatDate, formatFileSize } from '@/lib/utils';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Spinner, Textarea } from '@/components/ui';

export default function FilingDetailPage() {
  const { id } = useParams();
  const { orgId, isOrgAdmin, canWrite } = useOrg();
  const qc = useQueryClient();
  const key = ['filing', orgId, id];
  // Tras pedir un envío o una consulta, el worker trabaja de fondo: se refresca cada 3 s por hasta 2 minutos.
  const pollUntil = useRef(0);
  const q = useQuery<FilingDetail>({
    queryKey: key,
    queryFn: () => filingsApi.get(orgId!, id!),
    enabled: !!orgId && !!id,
    refetchInterval: (query) =>
      Date.now() < pollUntil.current || query.state.data?.status === 'UPLOADING' || query.state.data?.uploadPending ? 3000 : false,
  });
  const org = useQuery<Organization>({ queryKey: ['org', orgId], queryFn: () => filingsApi.org(orgId!), enabled: !!orgId });
  const caps = useCapabilities();
  const autoUpload = !!caps.data?.autoUpload;
  // Mientras carga no se bloquea nada: el backend igual rechaza si la organización no está verificada.
  const verified = org.data ? !!org.data.verifiedAt : true;
  // Las demás presentaciones del mismo período (una por canal), del listado.
  const all = useQuery<FilingSummary[]>({ queryKey: ['filings', orgId], queryFn: () => filingsApi.list(orgId!), enabled: !!orgId });
  const [confirmedNotSent, setConfirmedNotSent] = useState(false);
  const [dryRunDone, setDryRunDone] = useState(false);
  // Cada nuevo intento invalida la verificación anterior en el BCRA.
  const attempts = q.data?.attempts;
  useEffect(() => { setConfirmedNotSent(false); }, [attempts]);

  const [accepted, setAccepted] = useState(false);
  const [tracking, setTracking] = useState('');
  const [result, setResult] = useState<'ACCEPTED' | 'REJECTED'>('ACCEPTED');
  const [cup, setCup] = useState('');
  const [lote, setLote] = useState('');
  const [message, setMessage] = useState('');

  const refresh = (data: FilingDetail) => {
    qc.setQueryData(key, data);
    qc.invalidateQueries({ queryKey: ['obligations', orgId] });
    qc.invalidateQueries({ queryKey: ['filings', orgId] });
  };
  const approve = useMutation({ mutationFn: () => filingsApi.approve(orgId!, id!, { packageSha256: q.data!.payloadSha256, declarationAccepted: accepted }), onSuccess: refresh });
  const submission = useMutation({ mutationFn: () => filingsApi.submission(orgId!, id!, tracking.trim() ? { trackingNumber: tracking.trim() } : {}), onSuccess: refresh });
  const confirmSubmission = () => {
    if (window.confirm('¿Confirmás que ya subiste el archivo al BCRA? Esto marca la presentación como recibida.')) submission.mutate();
  };
  const finish = useMutation({
    mutationFn: () => filingsApi.result(orgId!, id!, { result, cup: cup || undefined, lote: lote || undefined, message: message || undefined }),
    onSuccess: refresh,
  });
  const requestUpload = useMutation({
    mutationFn: (dto: { dryRun?: boolean; confirmNotSubmitted?: boolean }) => filingsApi.upload(orgId!, id!, dto),
    onSuccess: (_d, dto) => {
      pollUntil.current = Date.now() + 120_000;
      setDryRunDone(!!dto.dryRun);
      qc.invalidateQueries({ queryKey: key });
    },
  });
  const requestSync = useMutation({
    mutationFn: () => filingsApi.syncStatus(orgId!, id!),
    onSuccess: () => {
      pollUntil.current = Date.now() + 120_000;
      qc.invalidateQueries({ queryKey: key });
    },
  });
  const cancel = useMutation({ mutationFn: (dto: { confirmNotSubmitted?: boolean }) => filingsApi.cancel(orgId!, id!, dto), onSuccess: refresh });
  const download = useMutation({
    mutationFn: () => filingsApi.download(orgId!, id!),
    onSuccess: (d) => window.open(d.url, '_blank', 'noopener'),
  });

  if (q.isLoading) return <div className="p-10 flex justify-center"><Spinner size="md" /></div>;
  if (q.isError || !q.data) return <div className="p-8"><Alert variant="danger">{errMsg(q.error)}</Alert></div>;
  const f = q.data;
  const st = FILING_STATUS[f.status];
  const ambiguous = f.status === 'FAILED' && f.ambiguous;
  const pending = f.uploadPending;
  const isMft = f.channel === 'MFT';
  const others = (all.data ?? []).filter((o) => o.periodo === f.periodo && o.id !== f.id);
  const fileWord = isMft ? 'el ZIP' : 'el PDF';
  const canCancel = canWrite && !pending && !ambiguous && ['PENDING_APPROVAL', 'QUEUED', 'FAILED', 'READY'].includes(f.status);
  const acceptNeedsRef = result === 'ACCEPTED' && !f.bcraTrackingNumber && !cup.trim();

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-6">
      <Link to="/informativos" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200">
        <ArrowLeft className="w-4 h-4" /> Volver
      </Link>

      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Presentación de {fmtPeriodo(f.periodo)}</h1>
          <p className="text-sm text-slate-400 mt-1">{f.labels.join(' · ')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{CHANNEL_LABEL[f.channel]}</Badge>
          <Badge variant={st.variant}>{st.label}</Badge>
        </div>
      </div>

      {others.length > 0 && (
        <Alert variant="info">
          Este período se presenta en {others.length + 1} partes, cada una se aprueba y se envía por separado. Las otras:{' '}
          {others.map((o, i) => (
            <span key={o.id}>
              {i > 0 && ', '}
              <Link to={`/informativos/presentaciones/${o.id}`} className="underline">
                {o.labels.join(' · ')} ({CHANNEL_LABEL[o.channel]}, {FILING_STATUS[o.status].label.toLowerCase()})
              </Link>
            </span>
          ))}
        </Alert>
      )}

      {f.skipped && f.skipped.length > 0 && (
        <Alert variant="warning">
          {f.skipped.map((s) => <p key={s.regimeKey}>{s.reason}</p>)}
        </Alert>
      )}
      {f.failureReason && !ambiguous && <Alert variant="danger">{f.failureReason}</Alert>}
      {!verified && (
        <Alert variant="warning">
          Tu organización está pendiente de verificación por Merlin; hasta entonces no podés aprobar ni enviar.
        </Alert>
      )}

      {/* ── Aprobación ── */}
      {f.status === 'PENDING_APPROVAL' && (
        <Card>
          <CardHeader><CardTitle>Declaración</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <pre className="whitespace-pre-wrap text-sm text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg p-4 font-sans">
              {f.declarationText}
            </pre>
            {isOrgAdmin ? (
              <>
                <label className="flex items-start gap-2 text-sm text-slate-300">
                  <input type="checkbox" className="mt-1" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                  <span>Leí y acepto esta declaración jurada. Autorizo la presentación “sin movimiento”.</span>
                </label>
                {approve.isError && <Alert variant="danger">{errMsg(approve.error)}</Alert>}
                <Button onClick={() => approve.mutate()} disabled={!accepted || !verified} loading={approve.isPending}>Aprobar y declarar</Button>
              </>
            ) : (
              <Alert variant="info">Solo el administrador de la organización puede aprobar la declaración.</Alert>
            )}
            {canWrite && (
              <div className="flex items-center gap-3">
                <Button variant="secondary" onClick={() => download.mutate()} loading={download.isPending}>
                  <Download className="w-4 h-4" /> Ver archivo
                </Button>
                <span className="text-xs text-slate-500">Podés revisar {fileWord} antes de aprobar.</span>
              </div>
            )}
            {download.isError && <Alert variant="danger">{errMsg(download.error)}</Alert>}
          </CardContent>
        </Card>
      )}

      {/* ── Envío al BCRA ── */}
      {(f.status === 'QUEUED' || f.status === 'FAILED') && (
        <Card>
          <CardHeader><CardTitle>Enviar al BCRA</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {pending ? (
              <Alert variant="info">Hay un envío en curso. Merlin lo está cargando en el BCRA; esta pantalla se actualiza sola.</Alert>
            ) : (
              <>
                {ambiguous ? (
                  <Alert variant="warning">
                    <p className="mb-2">
                      <strong>Atención:</strong> el clic de envío se hizo pero no hay confirmación: revisá en el BCRA si figura
                      (en {isMft ? '“Seguimiento de presentaciones”' : '“Consulta de información presentada”'} de www3). No
                      reintentes ni canceles hasta verificarlo, porque podrías presentarla dos veces.
                    </p>
                    {f.failureReason && <p className="mb-2 text-xs opacity-80">{f.failureReason}</p>}
                    <p>
                      Si <strong>sí</strong> figura, tocá “Registrar que SÍ llegó”. Si <strong>no</strong> figura, confirmalo abajo para
                      poder {autoUpload ? 'reintentar o ' : ''}cancelar.
                    </p>
                  </Alert>
                ) : isMft ? (
                  <ol className="list-decimal list-inside text-sm text-slate-300 space-y-1">
                    <li>Descargá el ZIP.</li>
                    <li>Entrá a mft.bcra.gob.ar con el mismo usuario y clave que usás en www3.</li>
                    <li>Tocá “Cargar” y elegí el ZIP (solo se aceptan archivos .zip).</li>
                    <li>
                      El número de seguimiento no aparece en pantalla: te llega por mail al email de la entidad y lo ves en
                      “Seguimiento de presentaciones” de www3. Cuando lo tengas, registralo acá.
                    </li>
                  </ol>
                ) : (
                  <div className="space-y-2">
                    <ol className="list-decimal list-inside text-sm text-slate-300 space-y-1">
                      <li>Descargá el PDF.</li>
                      <li>Entrá a www3.bcra.gob.ar, andá a “Carga de Información” y completá el formulario con estos datos:</li>
                    </ol>
                    <dl className="ml-6 grid grid-cols-[10rem_1fr] gap-y-1 text-sm bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                      <dt className="text-slate-500">Régimen</dt><dd className="text-slate-200">{WEB_FORM_REGIMEN}</dd>
                      <dt className="text-slate-500">Fecha de la información</dt><dd className="text-slate-200">{fmtIso(f.periodo)}</dd>
                      <dt className="text-slate-500">Opera</dt><dd className="text-slate-200">SI</dd>
                      <dt className="text-slate-500">Tipo</dt><dd className="text-slate-200">{f.tipo === 'NORMAL' ? 'Normal' : 'Rectificativa'}</dd>
                      <dt className="text-slate-500">Archivo a adjuntar</dt><dd className="text-slate-200 font-mono">{f.payloadFilename}</dd>
                    </dl>
                    <ol className="list-decimal list-inside text-sm text-slate-300 space-y-1" start={3}>
                      <li>Confirmá el envío y registrá acá el resultado cuando lo veas en “Consulta de información presentada”.</li>
                    </ol>
                  </div>
                )}
                {canWrite && (
                  <div className="flex flex-wrap items-center gap-3">
                    {!ambiguous && (
                      <Button variant="secondary" onClick={() => download.mutate()} loading={download.isPending}>
                        <Download className="w-4 h-4" /> {isMft ? 'Descargar ZIP' : 'Descargar PDF'}
                      </Button>
                    )}
                    {autoUpload && (
                      <>
                        <Button onClick={() => requestUpload.mutate({ confirmNotSubmitted: ambiguous && confirmedNotSent })}
                          disabled={!verified || (ambiguous && !confirmedNotSent)} loading={requestUpload.isPending}>
                          {ambiguous ? 'Reintentar envío con Merlin' : 'Enviar con Merlin'}
                        </Button>
                        {!ambiguous && (
                          <Button variant="outline" onClick={() => requestUpload.mutate({ dryRun: true })} disabled={!verified}>
                            Probar sin enviar
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
                {autoUpload && !ambiguous && canWrite && (
                  <p className="text-xs text-slate-500">
                    {isMft
                      ? '“Probar sin enviar” entra a mft.bcra.gob.ar y llega hasta la pantalla de carga, pero no selecciona el archivo ni envía nada.'
                      : '“Probar sin enviar” completa el formulario web con los datos de la organización, pero no adjunta el archivo ni envía nada.'}
                  </p>
                )}
                {requestUpload.isError && <Alert variant="danger">{errMsg(requestUpload.error)}</Alert>}
                {requestUpload.isSuccess && (
                  <Alert variant="info">
                    {dryRunDone
                      ? isMft
                        ? 'Prueba en curso: Merlin entra al MFT y llega hasta la pantalla de carga, sin seleccionar el archivo ni enviarlo. El resultado aparece en el historial.'
                        : 'Prueba en curso: Merlin completa el formulario web sin adjuntar el archivo ni enviarlo. El resultado aparece en el historial.'
                      : 'Envío en curso: Merlin lo está cargando en www3. Esta pantalla se actualiza sola.'}
                  </Alert>
                )}
                {download.isError && <Alert variant="danger">{errMsg(download.error)}</Alert>}
                {canWrite && (
                  <div className="flex items-end gap-3">
                    <div className="flex-1 space-y-1.5">
                      <Label htmlFor="tracking">Número de seguimiento (si ya lo tenés)</Label>
                      <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} />
                    </div>
                    <Button onClick={confirmSubmission} loading={submission.isPending}>
                      {ambiguous ? 'Registrar que SÍ llegó' : 'Registrar recepción'}
                    </Button>
                  </div>
                )}
                {submission.isError && <Alert variant="danger">{errMsg(submission.error)}</Alert>}
                {ambiguous && canWrite && (
                  <div className="space-y-3 border-t border-slate-800 pt-4">
                    <label className="flex items-start gap-2 text-sm text-slate-300">
                      <input type="checkbox" className="mt-1" checked={confirmedNotSent} onChange={(e) => setConfirmedNotSent(e.target.checked)} />
                      <span>Confirmo que NO figura en el BCRA.</span>
                    </label>
                    {cancel.isError && <Alert variant="danger">{errMsg(cancel.error)}</Alert>}
                    <Button variant="outline" disabled={!confirmedNotSent} loading={cancel.isPending}
                      onClick={() => cancel.mutate({ confirmNotSubmitted: true })}>
                      Cancelar presentación
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Resultado ── */}
      {f.status === 'RECEIVED' && (
        <Card>
          <CardHeader><CardTitle>Resultado del BCRA</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {f.bcraTrackingNumber ? (
              <p className="text-sm text-slate-400">
                Seguimiento {f.bcraTrackingNumber}.{' '}
                {isMft
                  ? `${autoUpload ? 'Podés pedirle a Merlin que consulte el estado en el BCRA, o verlo' : 'Podés verlo'} vos en “Seguimiento de presentaciones” de www3 y registrarlo acá.`
                  : 'El resultado de este envío lo registrás a mano: lo ves en “Consulta de información presentada” de www3.'}
              </p>
            ) : isMft ? (
              <p className="text-sm text-slate-400">
                Archivo subido. El número de seguimiento todavía no figura; te llega por mail o lo ves en Seguimiento de presentaciones.
              </p>
            ) : null}
            {!isMft && !f.bcraTrackingNumber && (
              <p className="text-sm text-slate-400">
                El resultado de este envío lo registrás a mano: lo ves en “Consulta de información presentada” de www3.
              </p>
            )}
            {canWrite && isMft && autoUpload && (
              <div className="flex items-center gap-3">
                <Button variant="secondary" onClick={() => requestSync.mutate()} loading={requestSync.isPending}>
                  Consultar resultado en el BCRA
                </Button>
                {requestSync.isSuccess && <span className="text-xs text-slate-400">Consultando… se actualiza sola.</span>}
              </div>
            )}
            {requestSync.isError && <Alert variant="danger">{errMsg(requestSync.error)}</Alert>}
            {canWrite && (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="result">Resultado</Label>
                    <Select id="result" value={result} onChange={(e) => setResult(e.target.value as 'ACCEPTED' | 'REJECTED')}>
                      <option value="ACCEPTED">Aceptada</option>
                      <option value="REJECTED">Rechazada</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="cup">CUP</Label><Input id="cup" value={cup} onChange={(e) => setCup(e.target.value)} /></div>
                  <div className="space-y-1.5"><Label htmlFor="lote">N.º de lote</Label><Input id="lote" value={lote} onChange={(e) => setLote(e.target.value)} /></div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="message">Detalle (errores informados por el BCRA)</Label>
                  <Textarea id="message" value={message} onChange={(e) => setMessage(e.target.value)} rows={3} />
                </div>
                {finish.isError && <Alert variant="danger">{errMsg(finish.error)}</Alert>}
                {acceptNeedsRef && (
                  <p className="text-xs text-amber-400">Para marcarla como aceptada cargá el CUP, o registrá antes el número de seguimiento.</p>
                )}
                <Button onClick={() => finish.mutate()} disabled={acceptNeedsRef} loading={finish.isPending}>Registrar resultado</Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {(f.bcraTrackingNumber || f.bcraCup || f.bcraLote) && f.status !== 'RECEIVED' && (
        <Card>
          <CardContent className="grid grid-cols-3 gap-4 text-sm py-4">
            <div><p className="text-slate-500 text-xs">Seguimiento</p><p className="text-slate-200">{f.bcraTrackingNumber ?? '—'}</p></div>
            <div><p className="text-slate-500 text-xs">CUP</p><p className="text-slate-200">{f.bcraCup ?? '—'}</p></div>
            <div><p className="text-slate-500 text-xs">Lote</p><p className="text-slate-200">{f.bcraLote ?? '—'}</p></div>
          </CardContent>
        </Card>
      )}

      {canCancel && (
        <div>
          {cancel.isError && <Alert variant="danger" className="mb-3">{errMsg(cancel.error)}</Alert>}
          <Button variant="outline" onClick={() => cancel.mutate({})} loading={cancel.isPending}>Cancelar presentación</Button>
        </div>
      )}

      {f.declaration && (
        <Card>
          <CardHeader><CardTitle>Declaración aceptada</CardTitle></CardHeader>
          <CardContent>
            <p className="text-xs text-slate-500 mb-2">{f.declaration.userEmail} · {formatDate(f.declaration.acceptedAt, 'long')}</p>
            <pre className="whitespace-pre-wrap text-xs text-slate-400 font-sans">{f.declaration.text}</pre>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Archivos</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y divide-slate-800/60 text-sm">
            {f.artifacts.map((a) => (
              <li key={a.id} className="py-2 flex items-center gap-3">
                <span className="flex-1 text-slate-300">{a.name}</span>
                <span className="text-slate-500 text-xs">{formatFileSize(a.sizeBytes)}</span>
                <span className="text-slate-600 text-xs font-mono">{a.sha256.slice(0, 12)}…</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Historial</CardTitle></CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm">
            {f.events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <span className="text-slate-500 text-xs w-36 shrink-0">{formatDate(e.createdAt, 'long')}</span>
                <span className="text-slate-300">{e.message ?? e.type}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
