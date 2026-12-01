import { useAuthStore } from '@/stores/auth.store';

export type ObligationStatus = 'PENDING' | 'IN_FILING' | 'ACCEPTED' | 'REJECTED' | 'MANUAL_REQUIRED';
export type FilingStatus =
  | 'READY' | 'PENDING_APPROVAL' | 'QUEUED' | 'UPLOADING' | 'RECEIVED'
  | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'CANCELLED';

export interface Obligation {
  id: string;
  regimeKey: string;
  label: string;
  nombre: string;
  periodo: string;
  dueDate: string | null;
  dueDateKnown: boolean;
  status: ObligationStatus;
  filingId: string | null;
  overdue: boolean;
}

export interface FilingSummary {
  id: string;
  periodo: string;
  tipo: 'NORMAL' | 'RECTIFICATIVA';
  status: FilingStatus;
  regimeKeys: string[];
  labels: string[];
  skipped: { regimeKey: string; reason: string }[] | null;
  zipSha256: string;
  bcraTrackingNumber: string | null;
  bcraCup: string | null;
  bcraLote: string | null;
  failureReason: string | null;
  attempts: number;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  active: boolean;
}

export interface FilingDetail extends FilingSummary {
  detalleXml: string;
  events: { id: string; type: string; message: string | null; data: Record<string, unknown> | null; createdAt: string }[];
  artifacts: { id: string; kind: string; name: string; sizeBytes: number; sha256: string }[];
  declaration: { acceptedAt: string; userEmail: string; text: string } | null;
  declarationText: string | null;
}

export interface Organization {
  id: string;
  razonSocial: string;
  cuit: string;
  codigoSujeto: number | null;
  certificateDate: string | null;
  operationsStartDate: string | null;
  noTariffReason: string | null;
}

export type CredentialsStatus =
  | { configured: false }
  | { configured: true; usernameHint: string; status: 'UNVERIFIED' | 'VERIFIED' | 'INVALID'; lastVerifiedAt: string | null; updatedAt: string };

type Variant = 'default' | 'outline' | 'success' | 'warning' | 'danger' | 'info';

export const FILING_STATUS: Record<FilingStatus, { label: string; variant: Variant }> = {
  READY: { label: 'Lista', variant: 'default' },
  PENDING_APPROVAL: { label: 'Pendiente de aprobación', variant: 'warning' },
  QUEUED: { label: 'Aprobada, para enviar', variant: 'info' },
  UPLOADING: { label: 'Enviando', variant: 'info' },
  RECEIVED: { label: 'Recibida por el BCRA', variant: 'info' },
  ACCEPTED: { label: 'Aceptada', variant: 'success' },
  REJECTED: { label: 'Rechazada', variant: 'danger' },
  FAILED: { label: 'Falló el envío', variant: 'danger' },
  CANCELLED: { label: 'Cancelada', variant: 'default' },
};

export const OBLIGATION_STATUS: Record<ObligationStatus, { label: string; variant: Variant }> = {
  PENDING: { label: 'Pendiente', variant: 'warning' },
  IN_FILING: { label: 'En presentación', variant: 'info' },
  ACCEPTED: { label: 'Aceptada', variant: 'success' },
  REJECTED: { label: 'Rechazada', variant: 'danger' },
  MANUAL_REQUIRED: { label: 'Presentación manual', variant: 'default' },
};

/** Formatea 'YYYY-MM-DD' sin pasar por Date (evita el corrimiento de un día por huso horario). */
export function fmtIso(d: string | null | undefined): string {
  if (!d) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** '2026-08-31' → 'Agosto 2026' */
export function fmtPeriodo(d: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(d);
  if (!m) return d;
  const name = MESES[Number(m[2]) - 1] ?? m[2];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${m[1]}`;
}

/** Mensaje legible de un error de axios/Nest (el `message` puede ser un arreglo de validaciones). */
export function errMsg(e: unknown): string {
  const err = e as { response?: { data?: { message?: string | string[] } }; message?: string };
  const m = err?.response?.data?.message;
  if (Array.isArray(m)) return m.join('. ');
  return m || err?.message || 'Ocurrió un error inesperado';
}

/** Organización y rol del usuario logueado (solo usuarios PSP). */
export function useOrg() {
  const user = useAuthStore((s) => s.user);
  return {
    orgId: user?.organizationId ?? null,
    orgRole: user?.orgRole ?? null,
    isOrgAdmin: user?.orgRole === 'ORG_ADMIN',
    canWrite: user?.orgRole === 'ORG_ADMIN' || user?.orgRole === 'ORG_OPERATOR',
  };
}

/** Ruta de inicio según el tipo de usuario. */
export function homeFor(role?: string | null): string {
  return role === 'PSP_USER' ? '/informativos' : '/dashboard';
}
