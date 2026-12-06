import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { SpeciesMode } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';

export function AuthPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next') || '/';
  const [mode, setMode] = useState<'register' | 'login'>(
    searchParams.get('mode') === 'login' ? 'login' : 'register'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [rabbitryName, setRabbitryName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [speciesMode, setSpeciesMode] = useState<SpeciesMode>('rabbits');
  const [seedDemo, setSeedDemo] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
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
          seedDemo: speciesMode === 'cavies' ? false : seedDemo,
        });
      }
      navigate(nextPath.startsWith('/') ? nextPath : '/', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center justify-between text-xs font-semibold text-stone-600">
          <Link to="/home" className="inline-flex items-center gap-1 hover:text-[#1B4332]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Feature Showcase
          </Link>
          <Link to="/help" className="hover:text-[#1B4332]">
            Help &amp; Guides
          </Link>
        </div>
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#1B4332] text-[#D8F3DC] text-2xl shadow-md mb-3">
            🐇
          </div>
          <h1 className="text-2xl font-bold text-[#1C241E] tracking-tight">RabbitTree</h1>
          <p className="text-sm text-stone-600 mt-1">
            Modern Rabbitry &amp; Caviary Management for Web, iOS &amp; Android
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E2D8] shadow-sm p-6">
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
            <div className="mb-4 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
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
              <label className="block text-xs font-semibold text-stone-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@rabbitry.com"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]"
              />
            </div>

            {mode === 'register' && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedDemo}
                  onChange={(e) => setSeedDemo(e.target.checked)}
                  className="mt-0.5 accent-[#1B4332]"
                />
                <span className="text-xs text-[#1B4332] leading-snug">
                  <strong>Load sample herd data</strong> — includes multi-gen pedigrees, active litters, growth weights, show legs, and finances so you can explore right away.
                </span>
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
