import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Link2, MapPin } from 'lucide-react';
import { localDateKey, type PublicShowDetail } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { apiFetch, apiUrl, getToken } from '../lib/api';
import { publicUrl } from '../lib/publicUrl';
import { exportFile } from '../lib/fileExport';
import { publicShowCalendar } from '../lib/publicShowCalendar';
import { publicShowPath, publicShowStatus, showRsvpSignInPath } from '../lib/publicShow';

type Rsvp = { status: 'going' | 'interested' | null; bringingCount: number };
type ShowView = { state: 'loading' | 'missing' | 'error' } | { state: 'ready'; show: PublicShowDetail };

function ShowDetail({ showId }: { showId: string }) {
  const { user, loading: authLoading } = useAuth();
  const [view, setView] = useState<ShowView>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const [rsvpRevision, setRsvpRevision] = useState(0);
  const [myRsvp, setMyRsvp] = useState<{ userId: string; value: Rsvp } | null>(null);
  const [lookupError, setLookupError] = useState(false);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [share, setShare] = useState<'closed' | 'copied' | 'manual'>('closed');
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarResult, setCalendarResult] = useState('');
  const [calendarError, setCalendarError] = useState('');
  const canonicalUrl = publicUrl(publicShowPath(showId));
  const rsvpPath = `/shows/upcoming/${encodeURIComponent(showId)}/rsvp`;
  const isPublished = view.state === 'ready';
  const userId = user?.id;
  const currentRsvp = myRsvp?.userId === userId ? myRsvp?.value : undefined;

  useEffect(() => {
    const controller = new AbortController();
    setView({ state: 'loading' });
    void fetch(apiUrl(`/api/v1/public/shows/${encodeURIComponent(showId)}`), {
      signal: controller.signal,
      cache: 'no-store',
    }).then(async (response) => {
      if (response.status === 404) {
        if (!controller.signal.aborted) setView({ state: 'missing' });
        return;
      }
      if (!response.ok) throw new Error('Could not load the public show.');
      const show = await response.json() as PublicShowDetail;
      if (!controller.signal.aborted) setView({ state: 'ready', show });
    }).catch(() => {
      if (!controller.signal.aborted) setView({ state: 'error' });
    });
    return () => controller.abort();
  }, [showId, revision]);

  useEffect(() => {
    if (!isPublished || !userId) return;
    const token = getToken();
    const controller = new AbortController();
    setLookupError(false);
    void fetch(apiUrl(`/api/v1${rsvpPath}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
      cache: 'no-store',
    }).then(async (response) => {
      if (!response.ok) throw new Error('Could not check your RSVP.');
      const value = await response.json() as Rsvp;
      if (!controller.signal.aborted) setMyRsvp({ userId, value });
    }).catch(() => {
      if (!controller.signal.aborted) setLookupError(true);
    });
    return () => controller.abort();
  }, [isPublished, userId, rsvpPath, rsvpRevision]);

  useEffect(() => {
    if (view.state !== 'ready') return;
    const oldTitle = document.title;
    document.title = `${view.show.title} | RabbitTree`;
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = canonicalUrl;
    document.head.append(canonical);
    return () => {
      document.title = oldTitle;
      canonical.remove();
    };
  }, [view, canonicalUrl]);

  async function changeRsvp(status: 'going' | 'interested' | 'none') {
    if (!userId || !currentRsvp || saving) return;
    setActionError('');
    setSaving(true);
    try {
      const result = await apiFetch<Rsvp & { offlineQueued?: boolean }>(`${rsvpPath}?view=public`, {
        method: 'POST',
        body: JSON.stringify({ status, bringingCount: currentRsvp.bringingCount }),
      });
      if (result.offlineQueued) {
        setActionError('Your RSVP has not been sent yet.');
      } else {
        setMyRsvp({ userId, value: result });
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update your RSVP.');
    } finally {
      setSaving(false);
    }
  }

  async function saveCalendar(show: PublicShowDetail) {
    if (calendarBusy) return;
    setCalendarBusy(true);
    setCalendarError('');
    setCalendarResult('');
    try {
      const file = new Blob([publicShowCalendar(show, canonicalUrl)], { type: 'text/calendar;charset=utf-8' });
      const result = await exportFile(file, 'rabbittree-show.ics');
      if (result === 'download-started') setCalendarResult('Calendar download started.');
      else if (result === 'shared') setCalendarResult('Calendar file shared.');
    } catch {
      setCalendarError('Could not prepare this show’s calendar file. Try again.');
    } finally {
      setCalendarBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setShare('copied');
    } catch {
      setShare('manual');
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0]">
      <header className="bg-[#1B4332] px-4 py-3 text-white">
        <nav aria-label="RabbitTree" className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <Link to="/home" className="font-bold">RabbitTree</Link>
          {user && <Link to="/shows" className="text-sm font-semibold underline">Shows &amp; Legs</Link>}
        </nav>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-6">
        {view.state === 'loading' && <p role="status">Loading show details…</p>}
        {view.state === 'missing' && (
          <>
            <h1 className="text-2xl font-bold">Public show not found</h1>
            <p>This show link is unavailable. The host may have removed it or made it community-only.</p>
          </>
        )}
        {view.state === 'error' && (
          <>
            <h1 className="text-2xl font-bold">Could not load this show</h1>
            <button type="button" className="workspace-button" onClick={() => setRevision(value => value + 1)}>Retry</button>
          </>
        )}
        {view.state === 'ready' && (() => {
          const { show } = view;
          const today = localDateKey();
          const status = publicShowStatus(show, today);
          const rsvpClosed = show.cancelled || status === 'Past show';
          return (
            <article className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={`inline-block rounded-full px-2 py-1 text-xs font-bold ${show.cancelled ? 'bg-red-100 text-red-900' : 'bg-[#EDF6F0] text-[#1B4332]'}`}>{status}</p>
                <button className="workspace-button" type="button" onClick={copyLink}><Link2 size={16} aria-hidden="true" /> Copy show link</button>
              </div>
              {share === 'copied' && <p role="status" className="mt-2 text-xs text-[#1B4332]">Show link copied.</p>}
              {share === 'manual' && (
                <label className="mt-2 block text-xs font-semibold">Copy this show link
                  <input className="mt-1 w-full rounded border border-stone-300 p-2" value={canonicalUrl} readOnly
                    onFocus={event => event.currentTarget.select()} />
                </label>
              )}
              <h1 className="mt-3 break-words text-2xl font-extrabold text-[#1C241E] sm:text-3xl">{show.title}</h1>
              {show.clubName && <p className="mt-1 text-sm font-semibold text-stone-600 [overflow-wrap:anywhere]">{show.clubName}</p>}
              <dl className="my-5 grid gap-4 text-sm [overflow-wrap:anywhere] sm:grid-cols-2">
                <div className="space-y-1">
                  <dt className="font-bold"><Calendar size={16} aria-hidden="true" className="mr-1 inline-block" /> Schedule</dt>
                  <dd>Starts <time dateTime={show.startDate}>{show.startDate}</time>{show.startTime ? ` at ${show.startTime}` : ' · start time not posted'}</dd>
                  {(show.endDate || show.endTime) && (
                    <dd>Ends <time dateTime={show.endDate || show.startDate}>{show.endDate || show.startDate}</time>{show.endTime ? ` at ${show.endTime}` : ''}</dd>
                  )}
                  {(show.startTime || show.endTime) && <dd className="text-xs text-stone-600">Times are local to the venue.</dd>}
                </div>
                <div className="space-y-1">
                  <dt className="font-bold"><MapPin size={16} aria-hidden="true" className="mr-1 inline-block" /> Venue</dt>
                  {show.venueName && <dd>{show.venueName}</dd>}
                  {show.address && <dd>{show.address}</dd>}
                  <dd>{show.city}</dd>
                </div>
                <div>
                  <dt className="font-bold">Entry deadline</dt>
                  <dd>{show.entryDeadline ? (
                    <><time dateTime={show.entryDeadline}>{show.entryDeadline}</time>
                      {/^\d{4}-\d{2}-\d{2}$/.test(show.entryDeadline) && show.entryDeadline < today ? ' (passed)' : ''}</>
                  ) : 'Not posted'}</dd>
                </div>
              </dl>
              {!show.cancelled && (
                <section aria-label="Calendar download" className="mb-4 space-y-2">
                  <button className="workspace-button" type="button" disabled={calendarBusy} onClick={() => void saveCalendar(show)}>
                    <Calendar size={16} aria-hidden="true" /> {calendarBusy ? 'Preparing calendar file…' : 'Download calendar event'}
                  </button>
                  {(show.startTime || show.endTime) && <p className="text-xs text-stone-600">No venue time zone was published. The download saves the event as all-day and includes the posted local times in its details.</p>}
                  {calendarResult && <p role="status" className="text-xs text-emerald-800">{calendarResult}</p>}
                  {calendarError && <p role="alert" className="text-xs text-red-800">{calendarError}</p>}
                </section>
              )}
              <section aria-labelledby="show-rsvp" className="space-y-3 border-t border-stone-200 pt-4">
                <h2 id="show-rsvp" className="font-bold">RSVP</h2>
                {rsvpClosed && <p className="text-sm">This show is not accepting new RSVPs.</p>}
                {rsvpClosed && currentRsvp?.status && (
                  <button type="button" className="workspace-button" disabled={saving} onClick={() => changeRsvp('none')}>Remove my RSVP</button>
                )}
                {!rsvpClosed && (authLoading ? <p role="status" className="text-sm">Checking sign-in…</p> : !user ? (
                  <Link className="workspace-button workspace-button-primary" to={showRsvpSignInPath(show.id)}>Sign in to RSVP</Link>
                ) : lookupError ? (
                  <>
                    <p role="alert" className="text-sm">Could not check your RSVP.</p>
                    <button type="button" className="workspace-button" onClick={() => setRsvpRevision(value => value + 1)}>Retry RSVP</button>
                  </>
                ) : !currentRsvp ? <p role="status" className="text-sm">Loading your RSVP…</p> : (
                  <>
                    <p role="status" className="text-sm">
                      {currentRsvp.status === 'going' ? 'You are going.' : currentRsvp.status === 'interested' ? 'You marked yourself interested.' : 'You have not RSVPed.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="workspace-button workspace-button-primary" disabled={saving || currentRsvp.status === 'going'} onClick={() => changeRsvp('going')}>Plan to Go</button>
                      <button type="button" className="workspace-button" disabled={saving || currentRsvp.status === 'interested'} onClick={() => changeRsvp('interested')}>Interested</button>
                      {currentRsvp.status && <button type="button" className="workspace-button" disabled={saving} onClick={() => changeRsvp('none')}>Remove my RSVP</button>}
                    </div>
                    <p className="text-xs text-stone-600">An RSVP doesn’t register your animals with the organizer.</p>
                  </>
                ))}
                {actionError && <p role="alert" className="text-sm text-red-800">{actionError}</p>}
              </section>
            </article>
          );
        })()}
      </main>
    </div>
  );
}

export function PublicShowPage() {
  const { showId = '' } = useParams();
  return <ShowDetail key={showId} showId={showId} />;
}
