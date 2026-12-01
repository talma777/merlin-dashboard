import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { filingsApi } from '@/lib/api';
import { Organization, errMsg } from '@/lib/filings';
import { formatDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, Spinner } from '@/components/ui';

/** Solo staff de Merlin: verificar que cada organización es realmente el PSP que dice ser. */
export default function AdminOrgsPage() {
  const role = useAuthStore((s) => s.user?.role);
  const qc = useQueryClient();
  const orgs = useQuery<Organization[]>({ queryKey: ['admin-orgs'], queryFn: () => filingsApi.adminOrgs(), enabled: role === 'ADMIN' });
  const verify = useMutation({
    mutationFn: (orgId: string) => filingsApi.adminVerifyOrg(orgId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-orgs'] }),
  });

  if (role !== 'ADMIN') return <Navigate to="/" replace />;
  if (orgs.isLoading) return <div className="p-10 flex justify-center"><Spinner size="md" /></div>;

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Verificación de organizaciones</h1>
        <p className="text-sm text-slate-400 mt-1">Verificá que quien se registró es realmente el PSP antes de que pueda aprobar y enviar presentaciones.</p>
      </div>
      {orgs.isError && <Alert variant="danger">{errMsg(orgs.error)}</Alert>}
      {verify.isError && <Alert variant="danger">{errMsg(verify.error)}</Alert>}
      <Card>
        <CardHeader><CardTitle>Organizaciones</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y divide-slate-800/60">
            {(orgs.data ?? []).map((o) => (
              <li key={o.id} className="py-2.5 flex items-center gap-3 text-sm">
                <span className="flex-1 min-w-0 truncate text-slate-300">{o.razonSocial}</span>
                <span className="font-mono text-slate-400">{o.cuit}</span>
                <span className="text-xs text-slate-500 w-24">{o.pspNumber ? `PSP ${o.pspNumber}` : 'Sin n.º PSP'}</span>
                {o.verifiedAt ? (
                  <Badge variant="success">Verificada {formatDate(o.verifiedAt, 'long')}</Badge>
                ) : (
                  <>
                    <Badge variant="warning">Pendiente</Badge>
                    <Button size="sm" onClick={() => verify.mutate(o.id)} loading={verify.isPending && verify.variables === o.id}>Verificar</Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {orgs.data?.length === 0 && <p className="text-sm text-slate-400">Todavía no hay organizaciones.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
