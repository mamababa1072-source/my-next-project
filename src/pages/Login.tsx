import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { post, type User } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { ErrorBox } from '../components/ui';

export default function Login({ adminArea = false }: { adminArea?: boolean }) {
  const { t, setUser, notify, locale, currency } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = params.get('next') || (location.state as any)?.from || (adminArea ? '/admin' : '/account');
  usePageTitle(t('login'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await post<{ user: User }>('/auth/login', { email: email.trim(), password });
      setUser(res.user);
      notify(t('loginOk'));
      if (adminArea && res.user.role !== 'admin') { setError(t('adminNeeded')); return; }
      navigate(next.startsWith('/') ? next : '/account', { replace: true });
    } catch (err: any) { setError(err?.message || t('errorGeneric')); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="glass-gold rounded-2xl p-6 md:p-8 space-y-5">
        <div className="text-center space-y-1">
          <div className="text-3xl">🔐</div>
          <h1 className="font-display text-2xl font-black text-golden">{adminArea ? t('adminLoginTitle') : t('login')}</h1>
          <p className="text-xs text-[#a8a291]">{t('loginSubtitle')}</p>
        </div>
        {error && <ErrorBox message={error} />}
        <form onSubmit={submit} className="space-y-3">
          <div><label className="lbl">{t('emailLabel')}</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="input" autoComplete="email" placeholder="you@example.com" /></div>
          <div><label className="lbl">{t('password')}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="input" autoComplete="current-password" /></div>
          <button type="submit" disabled={busy} className="btn btn-gold btn-lg w-full">{busy ? t('loading') : t('login')}</button>
        </form>
        <div className="text-center text-sm text-[#a8a291]">{t('newHere')} <Link to={`/register?next=${encodeURIComponent(next)}`} className="text-[#F5D76E] font-semibold hover:underline">{t('register')}</Link></div>
        <div className="text-center"><Link to="/track" className="text-xs text-[#a8a291] hover:text-[#F5D76E] underline">{t('trackOrder')}</Link></div>
      </div>
    </div>
  );
}
