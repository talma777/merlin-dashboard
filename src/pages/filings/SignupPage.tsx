import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { authApi, filingsApi } from '@/lib/api';
import { errMsg } from '@/lib/filings';
import { useAuthStore } from '@/stores/auth.store';
import { Alert, Button, Input, Label } from '@/components/ui';

export default function SignupPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [form, setForm] = useState({ razonSocial: '', cuit: '', fullName: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await filingsApi.signup({ ...form, cuit: form.cuit.replace(/\D/g, '') });
      const { accessToken, refreshToken, user } = await authApi.login(form.email, form.password);
      setAuth(user, accessToken, refreshToken);
      navigate('/informativos/configuracion');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
      <div className="w-full max-w-[460px]">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center border border-white/10">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">Merlin</span>
        </div>

        <div className="glass p-8 rounded-3xl shadow-2xl shadow-black/50">
          <h1 className="text-2xl font-bold text-white mb-1 tracking-tight">Registrá tu PSP</h1>
          <p className="text-slate-400 text-sm mb-6">
            Creá la cuenta de tu proveedor de servicios de pago para presentar los regímenes informativos ante el BCRA.
          </p>

          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="razonSocial">Razón social</Label>
              <Input id="razonSocial" value={form.razonSocial} onChange={set('razonSocial')} required maxLength={255} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cuit">CUIT</Label>
              <Input id="cuit" value={form.cuit} onChange={set('cuit')} placeholder="30-12345678-9" required inputMode="numeric" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fullName">Tu nombre</Label>
              <Input id="fullName" value={form.fullName} onChange={set('fullName')} required maxLength={255} autoComplete="name" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Contraseña (mínimo 12 caracteres)</Label>
              <Input id="password" type="password" value={form.password} onChange={set('password')} required minLength={12} autoComplete="new-password" />
            </div>

            {error && <Alert variant="danger">{error}</Alert>}

            <Button type="submit" size="lg" className="w-full" loading={loading}>Crear cuenta</Button>
          </form>

          <p className="text-sm text-slate-500 mt-6 text-center">
            ¿Ya tenés cuenta? <Link to="/login" className="text-blue-400 hover:text-blue-300">Iniciá sesión</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
