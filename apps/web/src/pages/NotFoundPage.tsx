import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function supportPath(pathname: string) {
  const segments = pathname.split('/');
  const privateRoute = /^(?:p|r|rt|transfer|rabbits|litters|routes)$/i.test(segments[1] || '');
  return segments.map((segment, index) => {
    if (!segment) return segment;
    let decoded = segment;
    try { decoded = decodeURIComponent(segment); } catch { /* keep malformed input as text */ }
    return (privateRoute && index > 1) || /@|[\\/]/.test(decoded) ||
      /^[A-Za-z0-9_-]{24,}$/.test(decoded) ? '[redacted]' : segment;
  }).join('/');
}

export function NotFoundPage() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const heading = useRef<HTMLHeadingElement>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const safePath = supportPath(pathname);

  useEffect(() => {
    heading.current?.focus();
    setCopyStatus('');
  }, [pathname]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(safePath);
      setCopyStatus('Page path copied.');
    } catch {
      setCopyStatus('Could not copy automatically. Select the page path and copy it manually.');
    }
  }

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center gap-4 px-5 py-12">
      <p className="text-sm font-semibold text-stone-600">RabbitTree</p>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold text-stone-900">Page not found</h1>
      <p className="text-stone-700">This link may be out of date, or the page may have moved. Try starting from one of these pages.</p>
      <nav aria-label="Find your way back" className="flex flex-wrap gap-3">
        <Link className="btn-primary" to="/">{user ? 'Go to dashboard' : 'Go to RabbitTree home'}</Link>
        <Link className="btn-secondary" to="/marketplace">Marketplace</Link>
        <Link className="btn-secondary" to="/help">Help Center</Link>
      </nav>
      <details className="rounded-xl border border-stone-300 bg-white p-4">
        <summary className="cursor-pointer font-semibold">Page path for support</summary>
        <p className="mt-2 text-sm text-stone-700">The original address is unchanged. This copy excludes query details, fragments, and common private link values. Review it before sharing.</p>
        <code className="mt-2 block select-all break-all rounded bg-stone-100 p-2 text-sm">{safePath}</code>
        <button type="button" className="btn-secondary mt-3" onClick={() => void copy()}>Copy page path</button>
        <p role="status" className="mt-2 text-sm">{copyStatus}</p>
      </details>
    </main>
  );
}
