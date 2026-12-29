import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { post, type User } from '../lib/api';
import { useApp } from '../lib/state';
import { usePageTitle } from '../components/Layout';
import { ErrorBox } from '../components/ui';

export default function Register() {
  const { t, setUser, notify, locale, currency } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/account';
  usePageTitle(t('register'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) { setError(t('passwordMismatch')); return; }
    setBusy(true);
    try {
      const res = await post<{ user: User }>('/auth/register', { name: name.trim(), email: email.trim(), password, locale, currency });
      setUser(res.user);
      notify(t('accountCreated'));
      navigate(next.startsWith('/') ? next : '/account', { replace: true });
    } catch (err: any) { setError(err?.message || t('errorGeneric')); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="glass-gold rounded-2xl p-6 md:p-8 space-y-5">
        <div className="text-center space-y-1">
          <div className="text-3xl">⚡</div>
          <h1 className="font-display text-2xl font-black text-golden">{t('register')}</h1>
          <p className="text-xs text-[#a8a291]">{t('registerSubtitle')}</p>
        </div>
        {error && <ErrorBox message={error} />}
        <form onSubmit={submit} className="space-y-3">
          <div><label className="lbl">{t('fullName')}</label><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} className="input" autoComplete="name" /></div>
          <div><label className="lbl">{t('emailLabel')}</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="input" autoComplete="email" /></div>
          <div><label className="lbl">{t('password')}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={100} className="input" autoComplete="new-password" /><p className="text-[11px] text-[#8b8574] mt-1">{t('passwordHint')}</p></div>
          <div><label className="lbl">{t('confirmPassword')}</label><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required className="input" autoComplete="new-password" /></div>
          <button type="submit" disabled={busy} className="btn btn-gold btn-lg w-full">{busy ? t('loading') : t('register')}</button>
        </form>
        <div className="text-center text-sm text-[#a8a291]">{t('haveAccount')} <Link to={`/login?next=${encodeURIComponent(next)}`} className="text-[#F5D76E] font-semibold hover:underline">{t('login')}</Link></div>
      </div>
    </div>
  );
}
