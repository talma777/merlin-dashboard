import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { filingsApi } from '@/lib/api';
import { CredentialsStatus, Organization, errMsg, fmtIso, useOrg } from '@/lib/filings';
import { formatDate } from '@/lib/utils';
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Spinner, Textarea } from '@/components/ui';

/** Formulario de datos de la entidad. Se inicializa desde props: el padre no renderiza hasta tener los datos cargados. */
function EntityDataCard({ org, orgId, isOrgAdmin }: { org: Organization; orgId: string; isOrgAdmin: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    certificateDate: org.certificateDate ?? '',
    operationsStartDate: org.operationsStartDate ?? '',
    pspNumber: org.pspNumber?.toString() ?? '',
    codigoSujeto: org.codigoSujeto?.toString() ?? '',
    noTariffReason: org.noTariffReason ?? '',
  });
  const save = useMutation({
    mutationFn: () => {
      const dto: Record<string, unknown> = {};
      if (form.certificateDate) dto.certificateDate = form.certificateDate;
      if (form.operationsStartDate) dto.operationsStartDate = form.operationsStartDate;
      if (form.pspNumber) dto.pspNumber = Number(form.pspNumber);
      if (form.codigoSujeto) dto.codigoSujeto = Number(form.codigoSujeto);
      if (form.noTariffReason.trim()) dto.noTariffReason = form.noTariffReason.trim();
      return filingsApi.updateOrg(orgId, dto);
    },
    onSuccess: (d) => { qc.setQueryData(['org', orgId], d); qc.invalidateQueries({ queryKey: ['obligations', orgId] }); },
  });

  return (
      <Card>
        <CardHeader><CardTitle>Datos de la entidad</CardTitle></CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="certificateDate">Fecha del certificado de inscripción (Registro de PSP)</Label>
                <Input id="certificateDate" type="date" value={form.certificateDate} disabled={!isOrgAdmin}
                  onChange={(e) => setForm({ ...form, certificateDate: e.target.value })} />
                <p className="text-xs text-slate-500">Define el primer período exigible.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="operationsStartDate">Inicio de operaciones</Label>
                <Input id="operationsStartDate" type="date" value={form.operationsStartDate} disabled={!isOrgAdmin}
                  onChange={(e) => setForm({ ...form, operationsStartDate: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pspNumber">Número de inscripción en el Registro de PSP (el que figura en tu certificado, por ej. 34752)</Label>
              <Input id="pspNumber" inputMode="numeric" value={form.pspNumber} disabled={!isOrgAdmin}
                onChange={(e) => setForm({ ...form, pspNumber: e.target.value.replace(/\D/g, '') })} />
              <p className="text-xs text-slate-500">Es obligatorio para presentar por el formulario web (tarifario 26.7 y 79.1).</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="codigoSujeto">Código de sujeto (opcional)</Label>
              <Input id="codigoSujeto" inputMode="numeric" value={form.codigoSujeto} disabled={!isOrgAdmin}
                onChange={(e) => setForm({ ...form, codigoSujeto: e.target.value.replace(/\D/g, '') })} />
              <p className="text-xs text-slate-500">Solo si estás inscripto en más de un registro del BCRA y te autenticás con CUIT.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="noTariffReason">Motivo por el que no hay tarifas (para el tarifario 26.7)</Label>
              <Textarea id="noTariffReason" rows={3} value={form.noTariffReason} disabled={!isOrgAdmin}
                placeholder="Si lo dejás vacío se usa un texto estándar."
                onChange={(e) => setForm({ ...form, noTariffReason: e.target.value })} />
            </div>
            {save.isError && <Alert variant="danger">{errMsg(save.error)}</Alert>}
            {save.isSuccess && <Alert variant="success">Datos guardados.</Alert>}
            {isOrgAdmin && <Button type="submit" loading={save.isPending}>Guardar</Button>}
            {org.certificateDate && <p className="text-xs text-slate-500">Certificado: {fmtIso(org.certificateDate)}</p>}
          </form>
        </CardContent>
      </Card>
  );
}

export default function OrgSettingsPage() {
  const { orgId, isOrgAdmin } = useOrg();
  const qc = useQueryClient();
  const org = useQuery<Organization>({ queryKey: ['org', orgId], queryFn: () => filingsApi.org(orgId!), enabled: !!orgId });
  const creds = useQuery<CredentialsStatus>({
    queryKey: ['credentials', orgId], queryFn: () => filingsApi.credentials(orgId!), enabled: !!orgId && isOrgAdmin,
  });

  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const saveCreds = useMutation({
    mutationFn: () => filingsApi.setCredentials(orgId!, { username: user, password: pass }),
    onSuccess: (d) => { qc.setQueryData(['credentials', orgId], d); setUser(''); setPass(''); },
  });
  const delCreds = useMutation({
    mutationFn: () => filingsApi.deleteCredentials(orgId!),
    onSuccess: () => qc.setQueryData(['credentials', orgId], { configured: false }),
  });

  if (org.isLoading) return <div className="p-10 flex justify-center"><Spinner size="md" /></div>;
  if (!org.data) return <div className="p-8"><Alert variant="danger">{errMsg(org.error)}</Alert></div>;

  return (
    <div className="p-8 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Configuración</h1>
        <p className="text-sm text-slate-400 mt-1">{org.data.razonSocial} · CUIT {org.data.cuit}</p>
      </div>

      <EntityDataCard org={org.data} orgId={orgId!} isOrgAdmin={isOrgAdmin} />

      {isOrgAdmin && (
        <Card>
          <CardHeader><CardTitle>Credenciales de www3.bcra.gob.ar</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="info">
              Se guardan cifradas y no se vuelven a mostrar. Se usarán únicamente para presentar los regímenes informativos
              de tu entidad.
            </Alert>
            {creds.data?.configured ? (
              <div className="flex items-center justify-between text-sm">
                <div className="text-slate-300">
                  Usuario <span className="font-mono">{creds.data.usernameHint}</span>{' '}
                  <Badge variant={creds.data.status === 'VERIFIED' ? 'success' : creds.data.status === 'INVALID' ? 'danger' : 'warning'}>
                    {creds.data.status === 'VERIFIED' ? 'Verificadas' : creds.data.status === 'INVALID' ? 'Inválidas' : 'Sin verificar'}
                  </Badge>
                  <span className="text-xs text-slate-500 ml-2">actualizadas {formatDate(creds.data.updatedAt, 'long')}</span>
                </div>
                <Button variant="outline" size="sm" onClick={() => delCreds.mutate()} loading={delCreds.isPending}>Eliminar</Button>
              </div>
            ) : (
              <p className="text-sm text-slate-400">No hay credenciales cargadas.</p>
            )}
            <form className="grid grid-cols-2 gap-4" autoComplete="off" onSubmit={(e) => { e.preventDefault(); saveCreds.mutate(); }}>
              <div className="space-y-1.5">
                <Label htmlFor="w3user">Usuario</Label>
                <Input id="w3user" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="w3pass">Contraseña</Label>
                <Input id="w3pass" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" required />
              </div>
              <div className="col-span-2">
                {saveCreds.isError && <Alert variant="danger" className="mb-3">{errMsg(saveCreds.error)}</Alert>}
                <Button type="submit" loading={saveCreds.isPending}>{creds.data?.configured ? 'Reemplazar credenciales' : 'Guardar credenciales'}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
