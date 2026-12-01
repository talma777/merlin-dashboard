import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, RefreshCw, FileCheck2 } from 'lucide-react';
import { filingsApi } from '@/lib/api';
import {
  CHANNEL_LABEL, FILING_STATUS, OBLIGATION_STATUS, Obligation, FilingSummary, errMsg, fmtIso, fmtPeriodo, useOrg,
} from '@/lib/filings';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Spinner } from '@/components/ui';

export default function FilingsHomePage() {
  const { orgId, canWrite } = useOrg();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const org = useQuery({ queryKey: ['org', orgId], queryFn: () => filingsApi.org(orgId!), enabled: !!orgId });
  const obligations = useQuery({ queryKey: ['obligations', orgId], queryFn: () => filingsApi.obligations(orgId!), enabled: !!orgId });
  const filings = useQuery<FilingSummary[]>({ queryKey: ['filings', orgId], queryFn: () => filingsApi.list(orgId!), enabled: !!orgId });

  const sync = useMutation({
    mutationFn: () => filingsApi.syncObligations(orgId!),
    onSuccess: (data) => qc.setQueryData(['obligations', orgId], data),
  });
  const prepare = useMutation({
    mutationFn: (periodo: string) => filingsApi.prepare(orgId!, { periodo }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['obligations', orgId] });
      qc.invalidateQueries({ queryKey: ['filings', orgId] });
      navigate(`/informativos/presentaciones/${res.filings[0].filing.id}`);
    },
  });

  const byPeriod = useMemo(() => {
    const map = new Map<string, Obligation[]>();
    for (const o of (obligations.data?.obligations ?? []) as Obligation[]) {
      map.set(o.periodo, [...(map.get(o.periodo) ?? []), o]);
    }
    return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [obligations.data]);

  if (!orgId) return <div className="p-8"><Alert variant="warning">Tu usuario no está asociado a una organización.</Alert></div>;
  if (obligations.isLoading || org.isLoading) return <div className="p-10 flex justify-center"><Spinner size="md" /></div>;

  const unverified = !!org.data && !org.data.verifiedAt;
  const needsCertificate = !org.data?.certificateDate;
  const empty = byPeriod.length === 0;

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Regímenes informativos</h1>
          <p className="text-sm text-slate-400 mt-1">{org.data?.razonSocial} · CUIT {org.data?.cuit}</p>
        </div>
        {canWrite && !needsCertificate && (
          <Button variant="secondary" onClick={() => sync.mutate()} loading={sync.isPending}>
            <RefreshCw className="w-4 h-4" /> Actualizar calendario
          </Button>
        )}
      </div>

      {unverified && (
        <Alert variant="warning">
          Tu organización está pendiente de verificación por Merlin; hasta entonces no podés aprobar ni enviar.
        </Alert>
      )}
      {needsCertificate && (
        <Alert variant="warning">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              Cargá la fecha del certificado de inscripción en el Registro de PSP para calcular los períodos exigibles.{' '}
              <Link to="/informativos/configuracion" className="underline">Ir a configuración</Link>
            </span>
          </div>
        </Alert>
      )}
      {obligations.data && obligations.data.calendarVerified === false && !empty && (
        <Alert variant="warning">
          El calendario de feriados todavía no fue verificado contra el del BCRA: los vencimientos que dependen de días hábiles
          pueden diferir. Confirmá la fecha en el BCRA ante cualquier duda.
        </Alert>
      )}
      {sync.isError && <Alert variant="danger">{errMsg(sync.error)}</Alert>}
      {prepare.isError && <Alert variant="danger">{errMsg(prepare.error)}</Alert>}

      {empty && !needsCertificate && (
        <Card>
          <CardContent>
            <EmptyState
              icon={<CalendarClock />}
              title="Todavía no hay obligaciones calculadas"
              description="Calculá el calendario para ver qué períodos debe presentar tu entidad."
              action={canWrite ? <Button onClick={() => sync.mutate()} loading={sync.isPending}>Calcular calendario</Button> : undefined}
            />
          </CardContent>
        </Card>
      )}

      {byPeriod.map(([periodo, items]) => {
        const pending = items.filter((o) => o.status === 'PENDING');
        const rejected = items.filter((o) => o.status === 'REJECTED');
        const preparable = pending.length + rejected.length;
        const filingIds = [...new Set(items.map((o) => o.filingId).filter(Boolean))] as string[];
        return (
          <Card key={periodo}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{fmtPeriodo(periodo)}</CardTitle>
              <div className="flex items-center gap-2">
                {filingIds.map((id, i) => (
                  <Link key={id} to={`/informativos/presentaciones/${id}`} className="text-xs text-blue-400 hover:text-blue-300">
                    {filingIds.length > 1 ? `Ver presentación ${i + 1}` : 'Ver presentación'}
                  </Link>
                ))}
                {canWrite && preparable > 0 && (
                  <Button size="sm" onClick={() => prepare.mutate(periodo)} loading={prepare.isPending && prepare.variables === periodo}>
                    <FileCheck2 className="w-3.5 h-3.5" /> {pending.length > 0 ? `Preparar sin movimiento (${preparable})` : `Preparar de nuevo (${preparable})`}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-slate-800/60">
                {items.map((o) => (
                  <li key={o.id} className="py-2.5 flex items-center gap-3 text-sm">
                    <span className="w-12 font-mono text-slate-300 shrink-0">{o.label}</span>
                    <span className="flex-1 min-w-0 truncate text-slate-300">{o.nombre}</span>
                    <span className={o.overdue ? 'text-red-400 text-xs' : 'text-slate-500 text-xs'}>
                      {o.dueDateKnown ? `Vence ${fmtIso(o.dueDate)}` : 'Vencimiento a confirmar'}
                      {o.overdue && ' · vencida'}
                    </span>
                    <Badge variant={OBLIGATION_STATUS[o.status].variant}>{OBLIGATION_STATUS[o.status].label}</Badge>
                  </li>
                ))}
              </ul>
              {items.some((o) => o.status === 'MANUAL_REQUIRED') && (
                <p className="text-xs text-slate-500 mt-3">
                  Los regímenes marcados “Presentación manual” no se pueden armar automáticamente todavía (no hay norma que
                  defina cómo informar un período sin movimiento). Consultalo con el BCRA.
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}

      {(filings.data?.length ?? 0) > 0 && (
        <Card>
          <CardHeader><CardTitle>Presentaciones</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-800/60">
              {filings.data!.map((f) => (
                <li key={f.id}>
                  <Link to={`/informativos/presentaciones/${f.id}`} className="py-2.5 flex items-center gap-3 text-sm hover:bg-slate-800/30 -mx-2 px-2 rounded-md">
                    <span className="w-32 text-slate-300">{fmtPeriodo(f.periodo)}</span>
                    <span className="flex-1 min-w-0 truncate text-slate-400">{f.labels.join(' · ')}</span>
                    <Badge variant="outline">{CHANNEL_LABEL[f.channel]}</Badge>
                    <Badge variant={FILING_STATUS[f.status].variant}>{FILING_STATUS[f.status].label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
