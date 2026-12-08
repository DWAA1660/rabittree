import { localDateKey, stopEtaOutsideRoute } from '@rabbittree/shared';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoDate(year: number, monthIdx: number, day: number): string {
  const m = String(monthIdx + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + month + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}

function formatFriendlyDate(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return '';
  const dt = new Date(p.year, p.month, p.day);
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()];
  return `${dow}, ${SHORT_MONTHS[p.month]} ${p.day}, ${p.year}`;
}

function buildMonthGrid(year: number, month: number): Array<string | null> {
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(toIsoDate(year, month, d));
  return cells;
}

interface MonthGridProps {
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  hoverDate: string | null;
  minDate?: string;
  maxDate?: string;
  activeField: 'start' | 'end';
  onSelectDate: (iso: string) => void;
  onHoverDate: (iso: string | null) => void;
}

function MonthGrid({
  year,
  month,
  startDate,
  endDate,
  hoverDate,
  minDate,
  maxDate,
  activeField,
  onSelectDate,
  onHoverDate,
}: MonthGridProps) {
  const cells = useMemo(() => buildMonthGrid(year, month), [year, month]);
  const todayIso = localDateKey();

  // Preview range while hovering a candidate return date
  const effectiveEnd =
    activeField === 'end' && !endDate && hoverDate && startDate && hoverDate >= startDate
      ? hoverDate
      : endDate;

  return (
    <div className="min-w-[232px] flex-1">
      <div className="text-center font-bold text-xs text-[#1C241E] mb-2">
        {MONTH_NAMES[month]} {year}
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-stone-400 mb-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-0.5">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {cells.map((iso, i) => {
          if (!iso) return <div key={`blank-${i}`} className="h-8" />;
          const isDisabled = Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate));
          const isStart = Boolean(startDate && iso === startDate);
          const isEnd = Boolean(endDate && iso === endDate);
          const isInRange = Boolean(
            startDate && effectiveEnd && iso > startDate && iso < effectiveEnd
          );
          const isToday = iso === todayIso;
          const dayNum = Number(iso.slice(8, 10));

          return (
            <button
              key={iso}
              type="button"
              disabled={isDisabled}
              onMouseEnter={() => !isDisabled && onHoverDate(iso)}
              onMouseLeave={() => onHoverDate(null)}
              onClick={() => !isDisabled && onSelectDate(iso)}
              className={`h-8 w-full text-xs font-semibold transition flex items-center justify-center relative ${
                isDisabled
                  ? 'text-stone-300 cursor-not-allowed line-through/30'
                  : isStart || isEnd
                    ? 'bg-[#1B4332] text-white rounded-full shadow-2xs cursor-pointer z-10'
                    : isInRange
                      ? 'bg-[#D8F3DC] text-[#1B4332] cursor-pointer'
                      : 'text-[#1C241E] hover:bg-[#EDF6F0] rounded-full cursor-pointer'
              }`}
            >
              <span>{dayNum}</span>
              {isToday && !isStart && !isEnd && (
                <span className="absolute bottom-0.5 w-1 h-1 rounded-full bg-[#1B4332]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface FlightDateRangePickerProps {
  departureDate: string;
  returnDate: string;
  onChange: (next: { departureDate: string; returnDate: string }) => void;
}

export function FlightDateRangePicker({
  departureDate,
  returnDate,
  onChange,
}: FlightDateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [activeField, setActiveField] = useState<'start' | 'end'>('start');
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const initialAnchor = parseIsoParts(departureDate) || {
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    day: 1,
  };
  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  function openFor(field: 'start' | 'end') {
    setActiveField(field);
    // Always jump the calendar to the Departure Date's month when picking Return Date (or when opening Departure)!
    const anchor =
      field === 'end'
        ? parseIsoParts(departureDate) || parseIsoParts(returnDate)
        : parseIsoParts(departureDate);
    if (anchor) {
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
    }
    setOpen(true);
  }

  function shiftMonth(delta: number) {
    const next = addMonths(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  }

  function handleSelectDate(iso: string) {
    if (activeField === 'start') {
      // If existing return date is now before the new departure date, clear return date and ask user to pick return
      const nextReturn = returnDate && returnDate >= iso ? returnDate : '';
      onChange({ departureDate: iso, returnDate: nextReturn });
      setActiveField('end');
      // Keep calendar focused on the start date's month so picking return is instant!
      const p = parseIsoParts(iso);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    } else {
      if (departureDate && iso < departureDate) {
        // Safety guard: return cannot precede departure
        return;
      }
      onChange({ departureDate, returnDate: iso });
      setOpen(false);
    }
  }

  const nextMonth = addMonths(viewYear, viewMonth, 1);
  const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 1 + i);

  // Calculate trip duration badge when round-trip
  const tripDays = useMemo(() => {
    const s = parseIsoParts(departureDate);
    const e = parseIsoParts(returnDate);
    if (!s || !e) return null;
    const diff = Math.round(
      (new Date(e.year, e.month, e.day).getTime() - new Date(s.year, s.month, s.day).getTime()) /
        (1000 * 60 * 60 * 24)
    );
    return diff >= 0 ? diff : null;
  }, [departureDate, returnDate]);

  return (
    <div ref={containerRef} className="relative">
      {/* Airline-Style Departure & Return Selector Boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => openFor('start')}
          className={`text-left px-3 py-2 rounded-xl border transition flex items-center gap-2.5 cursor-pointer ${
            open && activeField === 'start'
              ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20 bg-[#EDF6F0]/40'
              : 'border-stone-300 bg-white hover:border-[#1B4332]'
          }`}
        >
          <Calendar className="w-4 h-4 text-[#1B4332] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500">Departure Date *</div>
            <div className="text-xs font-bold text-[#1C241E] truncate">
              {departureDate ? formatFriendlyDate(departureDate) : 'Select departure'}
            </div>
          </div>
        </button>

        <div
          className={`px-3 py-2 rounded-xl border transition flex items-center gap-2 ${
            open && activeField === 'end'
              ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20 bg-[#EDF6F0]/40'
              : 'border-stone-300 bg-white hover:border-[#1B4332]'
          }`}
        >
          <button
            type="button"
            onClick={() => openFor('end')}
            className="flex-1 text-left flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-[#1B4332] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500 flex items-center gap-1.5">
                <span>Return Date</span>
                {tripDays !== null && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#EDF6F0] text-[#1B4332] text-[9px]">
                    {tripDays === 0 ? 'Same day' : `${tripDays}d trip`}
                  </span>
                )}
              </div>
              <div className={`text-xs truncate ${returnDate ? 'font-bold text-[#1C241E]' : 'text-stone-400 font-medium'}`}>
                {returnDate ? formatFriendlyDate(returnDate) : 'One-way (click to add return)'}
              </div>
            </div>
          </button>
          {returnDate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ departureDate, returnDate: '' });
              }}
              title="Clear return date (One-way)"
              className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Flight-Style Interactive 2-Month Calendar Popover */}
      {open && (
        <div className="mt-2 rounded-2xl border border-[#B7E4C7] bg-white shadow-xl p-3.5 sm:p-4 space-y-3 z-40">
          {/* Mode Indicator + Month/Year Jump Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
            <div className="inline-flex bg-stone-100 rounded-xl p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setActiveField('start')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  activeField === 'start' ? 'bg-[#1B4332] text-white' : 'text-stone-600'
                }`}
              >
                1. Departure
              </button>
              <button
                type="button"
                onClick={() => openFor('end')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  activeField === 'end' ? 'bg-[#1B4332] text-white' : 'text-stone-600'
                }`}
              >
                2. Return (optional)
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-[#1C241E]"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-[#1C241E]"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Side-by-side 2 months on sm+, 1 month on small phones */}
          <div className="flex flex-col sm:flex-row gap-5">
            <MonthGrid
              year={viewYear}
              month={viewMonth}
              startDate={departureDate}
              endDate={returnDate}
              hoverDate={hoverDate}
              minDate={activeField === 'end' ? departureDate : undefined}
              activeField={activeField}
              onSelectDate={handleSelectDate}
              onHoverDate={setHoverDate}
            />
            <div className="hidden sm:block w-px bg-stone-100" />
            <div className="hidden sm:block flex-1">
              <MonthGrid
                year={nextMonth.year}
                month={nextMonth.month}
                startDate={departureDate}
                endDate={returnDate}
                hoverDate={hoverDate}
                minDate={activeField === 'end' ? departureDate : undefined}
                activeField={activeField}
                onSelectDate={handleSelectDate}
                onHoverDate={setHoverDate}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 text-[11px] text-stone-500">
            <span>
              {activeField === 'start'
                ? 'Click a Departure Date — then pick a Return Date or click One-Way.'
                : `Pick a Return Date on or after ${formatFriendlyDate(departureDate)}.`}
            </span>
            <div className="flex items-center gap-2">
              {activeField === 'end' && (
                <button
                  type="button"
                  onClick={() => {
                    onChange({ departureDate, returnDate: '' });
                    setOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 font-semibold text-stone-700 cursor-pointer"
                >
                  One-Way Only
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-lg bg-[#1B4332] text-white font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface FlightDateTimePickerProps {
  value: string; // YYYY-MM-DDTHH:mm
  routeStartDate?: string;
  routeEndDate?: string;
  timeZone?: string | null;
  onChange: (nextIsoDateTime: string) => void;
}

const QUICK_TIMES = [
  { label: '7:00 AM', val: '07:00' },
  { label: '9:00 AM', val: '09:00' },
  { label: '11:00 AM', val: '11:00' },
  { label: '1:00 PM', val: '13:00' },
  { label: '3:00 PM', val: '15:00' },
  { label: '5:00 PM', val: '17:00' },
  { label: '7:00 PM', val: '19:00' },
];

function formatTime12h(hhmm: string): string {
  const m = hhmm.match(/^(\d{2}):(\d{2})/);
  if (!m) return hhmm;
  let h = Number(m[1]);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${min} ${ampm}`;
}

export function FlightDateTimePicker({
  value,
  routeStartDate,
  routeEndDate,
  timeZone,
  onChange,
}: FlightDateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const datePart = value && value.includes('T') ? value.slice(0, 10) : routeStartDate || localDateKey();
  const timePart = value && value.includes('T') ? value.slice(11, 16) : '10:00';

  const anchor = parseIsoParts(datePart) || parseIsoParts(routeStartDate || '') || {
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    day: 1,
  };
  const [viewYear, setViewYear] = useState(anchor.year);
  const [viewMonth, setViewMonth] = useState(anchor.month);

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  function openPicker() {
    const p = parseIsoParts(datePart) || parseIsoParts(routeStartDate || '');
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
    setOpen((v) => !v);
  }

  function shiftMonth(delta: number) {
    const next = addMonths(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  }

  const outOfRange = stopEtaOutsideRoute(`${datePart}T${timePart}`, routeStartDate, routeEndDate);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={openPicker}
        className={`w-full text-left px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-1.5 cursor-pointer ${
          outOfRange
            ? 'border-amber-400 bg-amber-50/40 text-amber-950'
            : 'border-stone-300 bg-white hover:border-[#1B4332] text-[#1C241E]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Clock className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
          <span className="truncate">
            {datePart ? `${formatFriendlyDate(datePart)} • ${formatTime12h(timePart)} (${timeZone || 'time zone not specified'})` : 'Pick Date & Time'}
          </span>
        </span>
      </button>

      {outOfRange && (
        <div role="alert" className="text-xs text-amber-800 font-semibold mt-0.5">
          This ETA is outside the route dates. Pick a date on or after {routeStartDate}{routeEndDate ? ` and on or before ${routeEndDate}` : ''}.
        </div>
      )}

      {open && (
        <div className="mt-1.5 rounded-2xl border border-[#B7E4C7] bg-white shadow-xl p-3 space-y-3 z-40">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1 rounded-lg border border-stone-200 hover:bg-stone-100 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="text-xs font-bold text-[#1C241E]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-lg border border-stone-200 hover:bg-stone-100 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <MonthGrid
            year={viewYear}
            month={viewMonth}
            startDate={datePart}
            endDate=""
            hoverDate={null}
            minDate={routeStartDate || undefined}
            maxDate={routeEndDate || undefined}
            activeField="start"
            onSelectDate={(iso) => onChange(`${iso}T${timePart}`)}
            onHoverDate={() => {}}
          />

          <div className="pt-2 border-t border-stone-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-stone-600">ETA Time</label>
              <input
                type="time"
                value={timePart}
                onChange={(e) => onChange(`${datePart}T${e.target.value || '10:00'}`)}
                className="px-2.5 py-1 rounded-lg border border-stone-300 text-xs font-semibold bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {QUICK_TIMES.map((qt) => (
                <button
                  key={qt.val}
                  type="button"
                  onClick={() => onChange(`${datePart}T${qt.val}`)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                    timePart === qt.val ? 'bg-[#1B4332] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {qt.label}
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-lg bg-[#1B4332] text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
