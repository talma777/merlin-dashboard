import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';
import { filingsApi } from './api';

export type ObligationStatus = 'PENDING' | 'IN_FILING' | 'ACCEPTED' | 'REJECTED' | 'MANUAL_REQUIRED';
export type FilingStatus =
  | 'READY' | 'PENDING_APPROVAL' | 'QUEUED' | 'UPLOADING' | 'RECEIVED'
  | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'CANCELLED';

export type FilingChannel = 'MFT' | 'WEB_FORM';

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
  channel: FilingChannel;
  payloadSha256: string;
  payloadFilename: string;
  bcraTrackingNumber: string | null;
  bcraCup: string | null;
  bcraLote: string | null;
  failureReason: string | null;
  attempts: number;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  active: boolean;
  /** Hay un envío automático encolado o en curso: se bloquean los pasos manuales. */
  uploadPending: boolean;
  /** Falló el envío pero el clic de envío se hizo: el BCRA pudo haberlo recibido. */
  ambiguous: boolean;
}

export interface FilingDetail extends FilingSummary {
  /** Solo en el canal MFT; en el formulario web es null. */
  detalleXml: string | null;
  events: { id: string; type: string; message: string | null; data: Record<string, unknown> | null; createdAt: string }[];
  artifacts: { id: string; kind: string; name: string; sizeBytes: number; sha256: string }[];
  declaration: { acceptedAt: string; userEmail: string; text: string } | null;
  declarationText: string | null;
}

/** Respuesta de "Preparar sin movimiento": una presentación por canal (1 o 2 por período). */
export interface PrepareResponse {
  filings: { filing: FilingSummary; declarationVersion: string | number; declarationText: string }[];
  skipped: { regimeKey: string; reason: string }[];
}

export interface Organization {
  id: string;
  razonSocial: string;
  cuit: string;
  pspNumber: number | null;
  codigoSujeto: number | null;
  certificateDate: string | null;
  operationsStartDate: string | null;
  noTariffReason: string | null;
  /** null = pendiente de verificación por el staff de Merlin. */
  verifiedAt: string | null;
  createdAt?: string;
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

export const CHANNEL_LABEL: Record<FilingChannel, string> = {
  MFT: 'Servicio MFT',
  WEB_FORM: 'Formulario web',
};

/** Texto de la opción del desplegable "Régimen" del formulario web de www3 (único régimen que hoy va por ese canal en modo "sin movimiento"). */
export const WEB_FORM_REGIMEN = 'TRANSPARENCIA - COMISIONES TARIFARIO COMPLETO';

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

/** Qué envíos automáticos están habilitados en este entorno (si no, solo modo asistido). */
export function useCapabilities() {
  return useQuery<{ autoUpload: boolean }>({
    queryKey: ['filings-capabilities'],
    queryFn: () => filingsApi.capabilities(),
    staleTime: 5 * 60_000,
  });
}

/** Ruta de inicio según el tipo de usuario. */
export function homeFor(role?: string | null): string {
  return role === 'PSP_USER' ? '/informativos' : '/dashboard';
}
