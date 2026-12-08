import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import type { SpeciesMode } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';

export function AuthPage() {
  const { login, register } = useAuth();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'register' | 'login'>(
    searchParams.get('mode') === 'login' ? 'login' : 'register'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [rabbitryName, setRabbitryName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [speciesMode, setSpeciesMode] = useState<SpeciesMode>('rabbits');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [seedDemo, setSeedDemo] = useState(false);

  const passwordsMismatch =
    mode === 'register' && confirmPassword.length > 0 && password !== confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match. Please re-type your password.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          email,
          password,
          ownerName,
          rabbitryName,
          prefix,
          speciesMode,
          seedDemo,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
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
          <h1 className="auth-title">{mode === 'register' ? 'Start your rabbitry' : 'Welcome back'}</h1>
          <p className="text-sm text-stone-600 mt-2">
            {mode === 'register' ? 'Create your RabbitTree workspace.' : 'Sign in to your RabbitTree workspace.'}
          </p>
        </div>

        <div className="auth-card">
          <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#1B4332] shadow-xs' : 'text-stone-600'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#1B4332] shadow-xs' : 'text-stone-600'
              }`}
            >
              Sign In
            </button>
          </div>

          {error && (
            <div role="alert" className="mb-4 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">What Do You Raise?</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'rabbits', label: '🐇 Rabbits' },
                      { id: 'cavies', label: '🐹 Cavies' },
                      { id: 'both', label: '🐇🐹 Both' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSpeciesMode(opt.id as SpeciesMode)}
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
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    {speciesMode === 'cavies'
                      ? 'Caviary Name'
                      : speciesMode === 'both'
                        ? 'Rabbitry & Caviary Name'
                        : 'Rabbitry Name'}
                  </label>
                  <input
                    required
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
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Your Name</label>
                    <input
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Alex Miller"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">Pedigree Prefix</label>
                    <input
                      value={prefix}
                      onChange={(e) => setPrefix(e.target.value)}
                      placeholder="Meadowbrook"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
                    />
                  </div>
                </div>
              </>
            )}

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

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-stone-700 mb-1">Password</label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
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

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-stone-700 mb-1">Confirm Password</label>
                <div className="relative">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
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
                  <p className="text-xs text-red-600 font-medium mt-1">Passwords do not match.</p>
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
              {submitting ? 'Please wait...' : mode === 'register' ? 'Launch My Rabbitry' : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-stone-500 mt-5">
          Full Everbreed parity • Pedigrees • Litters • Breed Chains • Finances • QR Cage Cards
        </p>
      </div>
    </div>
  );
}
