import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import type { SpeciesMode } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

type AuthMode = 'register' | 'login' | 'forgot' | 'reset';

export function AuthPage() {
  const { login, register, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const requestedMode = searchParams.get('mode');
  const mode: AuthMode = requestedMode === 'login' || requestedMode === 'forgot' || requestedMode === 'reset'
    ? requestedMode : 'register';
  const fragmentToken = mode === 'reset' ? new URLSearchParams(location.hash.slice(1)).get('token') : null;
  const [activeResetToken, setActiveResetToken] = useState<string | null>(fragmentToken);
  const resetToken = fragmentToken ?? activeResetToken;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [rabbitryName, setRabbitryName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [speciesMode, setSpeciesMode] = useState<SpeciesMode>('rabbits');
  const [error, setError] = useState<{ message: string } | null>(null);
  const [notice, setNotice] = useState('');
  const modeHeading = useRef<HTMLHeadingElement>(null);
  const previousMode = useRef(mode);
  const errorSummary = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  useEffect(() => { if (error) errorSummary.current?.focus(); }, [error]);
  const [submitting, setSubmitting] = useState(false);
  const [seedDemo, setSeedDemo] = useState(false);

  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    modeHeading.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (mode !== 'reset') {
      setActiveResetToken(null);
      return;
    }
    if (!fragmentToken) return;
    setActiveResetToken(fragmentToken);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(null);
    setNotice('');
    // Keep the token only in this mounted reset page, not browser history.
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: location.state });
  }, [mode, fragmentToken, location.pathname, location.search, location.state, navigate]);

  const needsConfirmation = mode === 'register' || mode === 'reset';
  const passwordsMismatch = needsConfirmation && confirmPassword.length > 0 && password !== confirmPassword;
  const missingResetLink = mode === 'reset' && !resetToken;
  const title = { register: 'Start your rabbitry', login: 'Welcome back', forgot: 'Forgot your password?', reset: 'Reset your password' }[mode];
  const description = {
    register: 'Create your RabbitTree workspace.',
    login: 'Sign in to your RabbitTree workspace.',
    forgot: 'Enter the email address you use to sign in.',
    reset: 'Choose a new password for your RabbitTree account.',
  }[mode];

  function changeMode(next: AuthMode) {
    if (next !== 'reset') setActiveResetToken(null);
    setError(null);
    setNotice('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    const params = new URLSearchParams(searchParams);
    params.set('mode', next);
    setSearchParams(params, { replace: true });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current || missingResetLink) return;
    setError(null);
    setNotice('');
    if (needsConfirmation && password !== confirmPassword) {
      setError({ message: 'Passwords do not match. Please re-type your password.' });
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else if (mode === 'forgot') {
        await apiFetch('/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email: email.trim() }) });
        setNotice('If an account uses that address, a reset link will arrive shortly. Check your inbox and spam folder.');
      } else if (mode === 'reset') {
        await apiFetch('/auth/password-reset/complete', { method: 'POST', body: JSON.stringify({ token: resetToken, password }) });
        logout();
        changeMode('login');
        setNotice('Your password has been updated. Sign in with your new password.');
      } else {
        await register({ email: email.trim(), password, ownerName, rabbitryName, prefix, speciesMode, seedDemo });
      }
    } catch (err) {
      setError({ message: err instanceof Error && !(err instanceof TypeError)
        ? err.message : 'Could not reach RabbitTree. Check your connection and try again.' });
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-panel w-full max-w-md">
        <div className="mb-4 flex items-center justify-between text-xs font-semibold text-stone-600">
          <Link to="/home" className="inline-flex items-center gap-1 hover:text-[#1B4332]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to RabbitTree
          </Link>
          <Link to="/help" className="hover:text-[#1B4332]">
            Help Center
          </Link>
        </div>
        <div className="text-center mb-6">
          <img src="/logo.png" alt="RabbitTree" width="112" height="112" className="mx-auto mb-3 rounded-2xl shadow-xs" />
          <h1 ref={modeHeading} tabIndex={-1} className="auth-title rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1B4332]">{title}</h1>
          <p className="text-sm text-stone-600 mt-2">
            {description}
          </p>
        </div>

        <div className="auth-card">
          {(mode === 'register' || mode === 'login') && (
          <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => changeMode('register')}
              disabled={submitting}
              aria-pressed={mode === 'register'}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#1B4332] shadow-xs' : 'text-stone-600'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => changeMode('login')}
              disabled={submitting}
              aria-pressed={mode === 'login'}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#1B4332] shadow-xs' : 'text-stone-600'
              }`}
            >
              Sign In
            </button>
          </div>
          )}

          {error && (
            <div ref={errorSummary} tabIndex={-1} role="alert" className="mb-4 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm focus-visible:ring-2 focus-visible:ring-red-600">
              {error.message}
            </div>
          )}
          {notice && <p role="status" className="mb-4 text-sm text-[#1B4332]">{notice}</p>}
          {missingResetLink && <p className="mb-4 text-sm text-stone-700">This reset link is missing or has already been used. Request a new link to try again.</p>}

          {!missingResetLink && (
          <form onSubmit={handleSubmit} aria-busy={submitting}>
            <fieldset disabled={submitting} className="min-w-0 space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <p id="auth-species-label" className="block text-xs font-semibold text-stone-700 mb-1">What Do You Raise?</p>
                  <div role="group" aria-labelledby="auth-species-label" className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'rabbits', label: '🐇 Rabbits' },
                      { id: 'cavies', label: '🐹 Cavies' },
                      { id: 'both', label: '🐇🐹 Both' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSpeciesMode(opt.id as SpeciesMode)}
                        aria-pressed={speciesMode === opt.id}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          speciesMode === opt.id
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-rabbitry" className="block text-xs font-semibold text-stone-700 mb-1">
                    {speciesMode === 'cavies'
                      ? 'Caviary Name'
                      : speciesMode === 'both'
                        ? 'Rabbitry & Caviary Name'
                        : 'Rabbitry Name'}
                  </label>
                  <input
                    required
                    id="auth-rabbitry"
                    maxLength={120}
                    value={rabbitryName}
                    onChange={(e) => setRabbitryName(e.target.value)}
                    placeholder={
                      speciesMode === 'cavies'
                        ? 'e.g. Sunnyside Caviary'
                        : 'e.g. Meadowbrook Rabbitry'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-owner" className="block text-xs font-semibold text-stone-700 mb-1">Your Name</label>
                    <input
                      required
                      id="auth-owner"
                      maxLength={100}
                      autoComplete="name"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Alex Miller"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-prefix" className="block text-xs font-semibold text-stone-700 mb-1">Pedigree Prefix</label>
                    <input
                      id="auth-prefix"
                      maxLength={40}
                      value={prefix}
                      onChange={(e) => setPrefix(e.target.value)}
                      placeholder="Meadowbrook"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                    />
                  </div>
                </div>
              </>
            )}

            {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-stone-700 mb-1">Email Address</label>
              <input
                id="auth-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@rabbitry.com"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>
            )}

            {mode !== 'forgot' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-stone-700 mb-1">Password</label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'reset' ? 8 : mode === 'register' ? 6 : undefined}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'reset' ? 'At least 8 characters' : mode === 'register' ? 'Minimum 6 characters' : undefined}
                  className="w-full pl-3 pr-10 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            )}

            {needsConfirmation && (
              <div>
                <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-stone-700 mb-1">Confirm Password</label>
                <div className="relative">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'reset' ? 8 : mode === 'register' ? 6 : undefined}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-invalid={passwordsMismatch || undefined}
                    aria-describedby={passwordsMismatch ? 'auth-password-mismatch' : undefined}
                    placeholder="Re-type your password"
                    className={`w-full pl-3 pr-10 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                      passwordsMismatch
                        ? 'border-red-400 bg-red-50/40 focus:ring-red-500'
                        : 'border-stone-300 focus:ring-[#1B4332]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    title={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordsMismatch && (
                  <p id="auth-password-mismatch" className="text-xs text-red-600 font-medium mt-1">Passwords do not match.</p>
                )}
              </div>
            )}

            {mode === 'register' && (
              <label className="flex items-start gap-2 text-sm text-stone-700">
                <input type="checkbox" className="mt-1" checked={seedDemo} onChange={(e) => setSeedDemo(e.target.checked)} />
                <span>Start with a sample herd <span className="block text-xs text-stone-500">Adds example animals and barn records so you can try the tools.</span></span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-semibold text-sm transition cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Please wait...' : { register: 'Launch My Rabbitry', login: 'Sign In', forgot: 'Send reset link', reset: 'Set new password' }[mode]}
            </button>
            </fieldset>
          </form>
          )}
          {mode !== 'register' && (
            <button type="button" disabled={submitting}
              onClick={() => changeMode(mode === 'forgot' ? 'login' : 'forgot')}
              className="mt-4 min-h-11 text-sm font-semibold text-[#1B4332] underline underline-offset-2 disabled:opacity-60"
            >
              {{ login: 'Forgot password?', reset: 'Request a new link', forgot: 'Back to sign in' }[mode]}
            </button>
          )}
        </div>

        <p className="text-center text-xs text-stone-500 mt-5">
          Full Everbreed parity • Pedigrees • Litters • Breed Chains • Finances • QR Cage Cards
        </p>
      </div>
    </div>
  );
}
