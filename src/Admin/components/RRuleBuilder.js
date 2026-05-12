import { useState, useEffect, useMemo } from '@wordpress/element';
import {
  SelectControl,
  CheckboxControl,
  TextControl,
  PanelRow,
  Button,
} from '@wordpress/components';
import { __ } from '@wordpress/i18n';

const DAYS = [
  { label: __('Mon', 'agenticdaisy-calendar'), value: 'MO' },
  { label: __('Tue', 'agenticdaisy-calendar'), value: 'TU' },
  { label: __('Wed', 'agenticdaisy-calendar'), value: 'WE' },
  { label: __('Thu', 'agenticdaisy-calendar'), value: 'TH' },
  { label: __('Fri', 'agenticdaisy-calendar'), value: 'FR' },
  { label: __('Sat', 'agenticdaisy-calendar'), value: 'SA' },
  { label: __('Sun', 'agenticdaisy-calendar'), value: 'SU' },
];

const DAY_NAMES = {
  MO: __('Monday', 'agenticdaisy-calendar'),
  TU: __('Tuesday', 'agenticdaisy-calendar'),
  WE: __('Wednesday', 'agenticdaisy-calendar'),
  TH: __('Thursday', 'agenticdaisy-calendar'),
  FR: __('Friday', 'agenticdaisy-calendar'),
  SA: __('Saturday', 'agenticdaisy-calendar'),
  SU: __('Sunday', 'agenticdaisy-calendar'),
};

const ORDINAL_LABELS = {
  '1': __('1st', 'agenticdaisy-calendar'),
  '2': __('2nd', 'agenticdaisy-calendar'),
  '3': __('3rd', 'agenticdaisy-calendar'),
  '4': __('4th', 'agenticdaisy-calendar'),
  '5': __('5th', 'agenticdaisy-calendar'),
  '-1': __('Last', 'agenticdaisy-calendar'),
};

const MONTH_NAMES = [
  __('January', 'agenticdaisy-calendar'),
  __('February', 'agenticdaisy-calendar'),
  __('March', 'agenticdaisy-calendar'),
  __('April', 'agenticdaisy-calendar'),
  __('May', 'agenticdaisy-calendar'),
  __('June', 'agenticdaisy-calendar'),
  __('July', 'agenticdaisy-calendar'),
  __('August', 'agenticdaisy-calendar'),
  __('September', 'agenticdaisy-calendar'),
  __('October', 'agenticdaisy-calendar'),
  __('November', 'agenticdaisy-calendar'),
  __('December', 'agenticdaisy-calendar'),
];

const JS_DAY_TO_RRULE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/**
 * Parse an RRULE string into component parts.
 * Format: KEY=VALUE;KEY=VALUE (no RRULE: prefix expected)
 */
export const parseRRule = (rruleStr) => {
  const result = {
    freq: 'NONE',
    interval: 1,
    byDay: [],
    byMonthDay: '',
    bySetPos: '',
    wkst: '',
    byMonth: [],
    count: '',
    until: '',
    monthlyMode: 'bymonthday',
    byDayOrdinal: '',
    byDayWeekday: '',
  };

  if (!rruleStr || typeof rruleStr !== 'string') return result;

  const clean = rruleStr.replace(/^RRULE:/i, '');
  const parts = clean.split(';');

  for (const part of parts) {
    const [key, val] = part.split('=');
    if (!key || !val) continue;

    switch (key.toUpperCase()) {
      case 'FREQ':
        result.freq = val.toUpperCase();
        break;
      case 'INTERVAL':
        result.interval = parseInt(val, 10) || 1;
        break;
      case 'BYDAY': {
        const dayTokens = val.split(',');
        const plainDays = [];
        for (const token of dayTokens) {
          const match = token.match(/^(-?\d+)?([A-Z]{2})$/); // e.g. "2TU", "-1FR", "MO"
          if (match) {
            if (match[1]) {
              result.byDayOrdinal = match[1];
              result.byDayWeekday = match[2];
              result.monthlyMode = 'byday';
            } else {
              plainDays.push(match[2]);
            }
          }
        }
        result.byDay = plainDays;
        break;
      }
      case 'BYMONTHDAY':
        result.byMonthDay = val;
        result.monthlyMode = 'bymonthday';
        break;
      case 'BYSETPOS':
        result.bySetPos = val;
        break;
      case 'WKST':
        result.wkst = val.toUpperCase();
        break;
      case 'BYMONTH':
        result.byMonth = val.split(',').map(v => parseInt(v, 10));
        break;
      case 'COUNT':
        result.count = parseInt(val, 10) || '';
        break;
      case 'UNTIL': {
        const m = val.match(/^(\d{4})(\d{2})(\d{2})/);
        if (m) {
          result.until = `${m[1]}-${m[2]}-${m[3]}`;
        }
        break;
      }
    }
  }

  // If BYDAY has ordinal, it's monthly-by-weekday mode
  if (result.byDayOrdinal && result.freq === 'MONTHLY') {
    result.monthlyMode = 'byday';
  }

  return result;
};

/**
 * Compute ordinal weekday position for a date.
 * e.g. Feb 18, 2026 (Wednesday) → { ordinal: '3', weekday: 'WE' }
 */
export const getOrdinalWeekday = (dateStr) => {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { ordinal: '1', weekday: 'MO' };
  const dayOfMonth = d.getDate();
  const ordinal = Math.ceil(dayOfMonth / 7);
  const weekday = JS_DAY_TO_RRULE[d.getDay()];
  return { ordinal: String(ordinal), weekday };
};

/**
 * Detect whether parsed state has advanced values that should auto-expand.
 */
export const hasAdvancedValues = (state) => {
  if (state.bySetPos && state.bySetPos !== '') return true;
  if (state.wkst && state.wkst !== '' && state.wkst !== 'MO') return true;
  if (state.byMonth && state.byMonth.length > 0) return true;
  return false;
};

const RRuleBuilder = ({ value, onChange, startDate }) => {
  const [freq, setFreq] = useState('NONE');
  const [interval, setInterval] = useState(1);
  const [count, setCount] = useState('');
  const [until, setUntil] = useState('');
  const [byDay, setByDay] = useState([]);
  const [monthlyMode, setMonthlyMode] = useState('bymonthday');
  const [byMonthDay, setByMonthDay] = useState('');
  const [byDayOrdinal, setByDayOrdinal] = useState('');
  const [byDayWeekday, setByDayWeekday] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [bySetPos, setBySetPos] = useState('');
  const [wkst, setWkst] = useState('');
  const [byMonth, setByMonth] = useState([]);
  const [parsed, setParsed] = useState(false);

  // Parse existing RRULE value on mount / when value changes
  useEffect(() => {
    const state = parseRRule(value);
    setFreq(state.freq);
    setInterval(state.interval);
    setByDay(state.byDay);
    setByMonthDay(state.byMonthDay);
    setByDayOrdinal(state.byDayOrdinal);
    setByDayWeekday(state.byDayWeekday);
    setMonthlyMode(state.monthlyMode);
    setBySetPos(state.bySetPos);
    setWkst(state.wkst);
    setByMonth(state.byMonth);
    setCount(state.count);
    setUntil(state.until);

    if (hasAdvancedValues(state)) {
      setShowAdvanced(true);
    }
    setParsed(true);
  }, [value]);

  const startDateDefaults = useMemo(() => {
    if (!startDate) return { dayOfMonth: '1', ordinal: '1', weekday: 'MO' };
    const d = new Date(startDate);
    if (isNaN(d.getTime())) return { dayOfMonth: '1', ordinal: '1', weekday: 'MO' };
    const ow = getOrdinalWeekday(startDate);
    return {
      dayOfMonth: String(d.getDate()),
      ordinal: ow.ordinal,
      weekday: ow.weekday,
    };
  }, [startDate]);

  const buildRRule = (updates) => {
    const state = {
      freq, interval, count, until, byDay,
      monthlyMode, byMonthDay, byDayOrdinal, byDayWeekday,
      bySetPos, wkst, byMonth,
      ...updates,
    };

    if (state.freq === 'NONE') {
      onChange('');
      return;
    }

    let rrule = `FREQ=${state.freq}`;
    if (state.interval > 1) {
      rrule += `;INTERVAL=${state.interval}`;
    }

    if (state.freq === 'WEEKLY' && state.byDay.length > 0) {
      rrule += `;BYDAY=${state.byDay.join(',')}`;
    }

    if (state.freq === 'MONTHLY') {
      if (state.monthlyMode === 'bymonthday') {
        const md = state.byMonthDay || startDateDefaults.dayOfMonth;
        rrule += `;BYMONTHDAY=${md}`;
      } else if (state.monthlyMode === 'byday') {
        const ord = state.byDayOrdinal || startDateDefaults.ordinal;
        const wd = state.byDayWeekday || startDateDefaults.weekday;
        rrule += `;BYDAY=${ord}${wd}`;
      }
    }

    if (state.bySetPos && state.bySetPos !== '') {
      rrule += `;BYSETPOS=${state.bySetPos}`;
    }

    // Only emit non-default WKST
    if (state.wkst && state.wkst !== '' && state.wkst !== 'MO') {
      rrule += `;WKST=${state.wkst}`;
    }

    if (state.freq === 'YEARLY' && state.byMonth.length > 0) {
      rrule += `;BYMONTH=${state.byMonth.join(',')}`;
    }

    if (state.count) {
      rrule += `;COUNT=${state.count}`;
    } else if (state.until) {
      rrule += `;UNTIL=${state.until.replace(/-/g, '')}T235959Z`;
    }

    onChange(rrule);
  };

  const handleFreqChange = (newFreq) => {
    setFreq(newFreq);
    const updates = { freq: newFreq };
    if (newFreq === 'MONTHLY') {
      if (!byMonthDay) {
        setByMonthDay(startDateDefaults.dayOfMonth);
        updates.byMonthDay = startDateDefaults.dayOfMonth;
      }
      if (!byDayOrdinal) {
        setByDayOrdinal(startDateDefaults.ordinal);
        updates.byDayOrdinal = startDateDefaults.ordinal;
      }
      if (!byDayWeekday) {
        setByDayWeekday(startDateDefaults.weekday);
        updates.byDayWeekday = startDateDefaults.weekday;
      }
    }
    buildRRule(updates);
  };

  const toggleDay = (day) => {
    const newByDay = byDay.includes(day)
      ? byDay.filter(d => d !== day)
      : [...byDay, day];
    setByDay(newByDay);
    buildRRule({ byDay: newByDay });
  };

  const toggleMonth = (month) => {
    const newByMonth = byMonth.includes(month)
      ? byMonth.filter(m => m !== month)
      : [...byMonth, month].sort((a, b) => a - b);
    setByMonth(newByMonth);
    buildRRule({ byMonth: newByMonth });
  };

  const summary = useMemo(() => {
    if (freq === 'NONE') return '';

    const freqLabels = {
      DAILY: __('daily', 'agenticdaisy-calendar'),
      WEEKLY: __('weekly', 'agenticdaisy-calendar'),
      MONTHLY: __('monthly', 'agenticdaisy-calendar'),
      YEARLY: __('yearly', 'agenticdaisy-calendar'),
    };

    let text = __('Repeats', 'agenticdaisy-calendar') + ' ';

    if (interval > 1) {
      const units = {
        DAILY: __('days', 'agenticdaisy-calendar'),
        WEEKLY: __('weeks', 'agenticdaisy-calendar'),
        MONTHLY: __('months', 'agenticdaisy-calendar'),
        YEARLY: __('years', 'agenticdaisy-calendar'),
      };
      text += __('every', 'agenticdaisy-calendar') + ` ${interval} ${units[freq] || freq.toLowerCase()}`;
    } else {
      text += freqLabels[freq] || freq.toLowerCase();
    }

    if (freq === 'WEEKLY' && byDay.length > 0) {
      const dayNames = byDay.map(d => DAY_NAMES[d] || d);
      text += ' ' + __('on', 'agenticdaisy-calendar') + ' ' + dayNames.join(', ');
    }

    if (freq === 'MONTHLY') {
      if (monthlyMode === 'bymonthday') {
        const md = byMonthDay || startDateDefaults.dayOfMonth;
        text += ' ' + __('on day', 'agenticdaisy-calendar') + ` ${md}`;
      } else {
        const ord = byDayOrdinal || startDateDefaults.ordinal;
        const wd = byDayWeekday || startDateDefaults.weekday;
        const ordLabel = ORDINAL_LABELS[ord] || ord;
        const dayLabel = DAY_NAMES[wd] || wd;
        text += ' ' + __('on the', 'agenticdaisy-calendar') + ` ${ordLabel} ${dayLabel}`;
      }
    }

    if (freq === 'YEARLY' && byMonth.length > 0 && byMonth.length < 12) {
      const monthNames = byMonth.map(m => MONTH_NAMES[m - 1] || m);
      text += ' ' + __('in', 'agenticdaisy-calendar') + ' ' + monthNames.join(', ');
    }

    if (count) {
      text += ', ' + count + ' ' + __('times', 'agenticdaisy-calendar');
    } else if (until) {
      const d = new Date(until + 'T00:00:00');
      if (!isNaN(d.getTime())) {
        text += ' ' + __('until', 'agenticdaisy-calendar') + ' ' + d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
      }
    }

    return text;
  }, [freq, interval, byDay, monthlyMode, byMonthDay, byDayOrdinal, byDayWeekday, byMonth, count, until, startDateDefaults]);

  if (!parsed) return null;

  return (
    <div className="webcal-rrule-builder" style={{ marginTop: '15px', border: '1px solid #ddd', padding: '12px', borderRadius: '4px' }}>
      <SelectControl
        label={__('Repeat', 'agenticdaisy-calendar')}
        value={freq}
        options={[
          { label: __('None', 'agenticdaisy-calendar'), value: 'NONE' },
          { label: __('Daily', 'agenticdaisy-calendar'), value: 'DAILY' },
          { label: __('Weekly', 'agenticdaisy-calendar'), value: 'WEEKLY' },
          { label: __('Monthly', 'agenticdaisy-calendar'), value: 'MONTHLY' },
          { label: __('Yearly', 'agenticdaisy-calendar'), value: 'YEARLY' },
        ]}
        onChange={handleFreqChange}
      />

      {freq !== 'NONE' && (
        <>
          <TextControl
            label={__('Every', 'agenticdaisy-calendar')}
            type="number"
            value={interval}
            min="1"
            onChange={(val) => {
              const v = parseInt(val) || 1;
              setInterval(v);
              buildRRule({ interval: v });
            }}
            help={{ DAILY: __('day(s)', 'agenticdaisy-calendar'), WEEKLY: __('week(s)', 'agenticdaisy-calendar'), MONTHLY: __('month(s)', 'agenticdaisy-calendar'), YEARLY: __('year(s)', 'agenticdaisy-calendar') }[freq]}
          />

          {/* Weekly: day checkboxes */}
          {freq === 'WEEKLY' && (
            <div style={{ marginBottom: '15px' }}>
              <label style={{ display: 'block', marginBottom: '5px' }}>{__('On Days', 'agenticdaisy-calendar')}</label>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {DAYS.map(day => (
                  <CheckboxControl
                    key={day.value}
                    label={day.label}
                    checked={byDay.includes(day.value)}
                    onChange={() => toggleDay(day.value)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Monthly: mode selector + inputs */}
          {freq === 'MONTHLY' && (
            <div style={{ marginBottom: '15px', padding: '10px', background: '#f9f9f9', borderRadius: '4px' }}>
              <SelectControl
                label={__('Repeat on', 'agenticdaisy-calendar')}
                value={monthlyMode}
                options={[
                  {
                    label: __('Day of month', 'agenticdaisy-calendar') + ` (${__('e.g.', 'agenticdaisy-calendar')} ${__('day', 'agenticdaisy-calendar')} ${startDateDefaults.dayOfMonth})`,
                    value: 'bymonthday',
                  },
                  {
                    label: __('Day of week', 'agenticdaisy-calendar') + ` (${__('e.g.', 'agenticdaisy-calendar')} ${ORDINAL_LABELS[startDateDefaults.ordinal] || ''} ${DAY_NAMES[startDateDefaults.weekday] || ''})`,
                    value: 'byday',
                  },
                ]}
                onChange={(val) => {
                  setMonthlyMode(val);
                  buildRRule({ monthlyMode: val });
                }}
              />

              {monthlyMode === 'bymonthday' && (
                <TextControl
                  label={__('Day of month', 'agenticdaisy-calendar')}
                  type="number"
                  value={byMonthDay || startDateDefaults.dayOfMonth}
                  min="1"
                  max="31"
                  onChange={(val) => {
                    const v = String(Math.min(31, Math.max(1, parseInt(val) || 1)));
                    setByMonthDay(v);
                    buildRRule({ byMonthDay: v });
                  }}
                />
              )}

              {monthlyMode === 'byday' && (
                <div style={{ display: 'flex', gap: '10px' }}>
                  <SelectControl
                    label={__('Which', 'agenticdaisy-calendar')}
                    value={byDayOrdinal || startDateDefaults.ordinal}
                    options={[
                      { label: __('1st', 'agenticdaisy-calendar'), value: '1' },
                      { label: __('2nd', 'agenticdaisy-calendar'), value: '2' },
                      { label: __('3rd', 'agenticdaisy-calendar'), value: '3' },
                      { label: __('4th', 'agenticdaisy-calendar'), value: '4' },
                      { label: __('5th', 'agenticdaisy-calendar'), value: '5' },
                      { label: __('Last', 'agenticdaisy-calendar'), value: '-1' },
                    ]}
                    onChange={(val) => {
                      setByDayOrdinal(val);
                      buildRRule({ byDayOrdinal: val });
                    }}
                  />
                  <SelectControl
                    label={__('Weekday', 'agenticdaisy-calendar')}
                    value={byDayWeekday || startDateDefaults.weekday}
                    options={DAYS.map(d => ({ label: DAY_NAMES[d.value], value: d.value }))}
                    onChange={(val) => {
                      setByDayWeekday(val);
                      buildRRule({ byDayWeekday: val });
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* End condition */}
          <div style={{ borderTop: '1px solid #eee', paddingTop: '10px' }}>
            <label style={{ display: 'block', marginBottom: '5px' }}>{__('Ends', 'agenticdaisy-calendar')}</label>
            <PanelRow>
              <SelectControl
                value={count ? 'count' : (until ? 'until' : 'never')}
                options={[
                  { label: __('Never', 'agenticdaisy-calendar'), value: 'never' },
                  { label: __('After', 'agenticdaisy-calendar'), value: 'count' },
                  { label: __('On Date', 'agenticdaisy-calendar'), value: 'until' },
                ]}
                onChange={(val) => {
                  if (val === 'never') {
                    setCount('');
                    setUntil('');
                    buildRRule({ count: '', until: '' });
                  } else if (val === 'count') {
                    setCount(10);
                    setUntil('');
                    buildRRule({ count: 10, until: '' });
                  } else {
                    const defaultDate = new Date();
                    defaultDate.setMonth(defaultDate.getMonth() + 3);
                    const dateStr = defaultDate.toISOString().slice(0, 10);
                    setCount('');
                    setUntil(dateStr);
                    buildRRule({ count: '', until: dateStr });
                  }
                }}
              />
              {count !== '' && (
                <TextControl
                  type="number"
                  value={count}
                  onChange={(val) => {
                    setCount(val);
                    buildRRule({ count: val });
                  }}
                  suffix={__('occurrences', 'agenticdaisy-calendar')}
                />
              )}
              {until !== '' && (
                <TextControl
                  type="date"
                  value={until}
                  onChange={(val) => {
                    setUntil(val);
                    buildRRule({ until: val });
                  }}
                />
              )}
            </PanelRow>
          </div>

          {/* Advanced section toggle */}
          <div style={{ marginTop: '10px' }}>
            <Button
              isLink
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="webcal-rrule-advanced-toggle"
            >
              {showAdvanced ? __('Hide advanced options', 'agenticdaisy-calendar') : __('Advanced options', 'agenticdaisy-calendar')}
            </Button>
          </div>

          {/* Advanced options */}
          {showAdvanced && (
            <div style={{ marginTop: '10px', padding: '10px', background: '#f6f7f7', borderRadius: '4px', border: '1px solid #e0e0e0' }}>
              <SelectControl
                label={__('Position in set (BYSETPOS)', 'agenticdaisy-calendar')}
                value={bySetPos}
                options={[
                  { label: __('None', 'agenticdaisy-calendar'), value: '' },
                  { label: __('1st', 'agenticdaisy-calendar'), value: '1' },
                  { label: __('2nd', 'agenticdaisy-calendar'), value: '2' },
                  { label: __('3rd', 'agenticdaisy-calendar'), value: '3' },
                  { label: __('4th', 'agenticdaisy-calendar'), value: '4' },
                  { label: __('5th', 'agenticdaisy-calendar'), value: '5' },
                  { label: __('Last', 'agenticdaisy-calendar'), value: '-1' },
                ]}
                help={__('Filters recurrence set by position. E.g., with BYDAY=FR and BYSETPOS=-1: last Friday of the month.', 'agenticdaisy-calendar')}
                onChange={(val) => {
                  setBySetPos(val);
                  buildRRule({ bySetPos: val });
                }}
              />

              <SelectControl
                label={__('Week start day (WKST)', 'agenticdaisy-calendar')}
                value={wkst || 'MO'}
                options={DAYS.map(d => ({ label: DAY_NAMES[d.value], value: d.value }))}
                help={__('Affects how weekly recurrence counts weeks. Default is Monday.', 'agenticdaisy-calendar')}
                onChange={(val) => {
                  setWkst(val);
                  buildRRule({ wkst: val });
                }}
              />

              {freq === 'YEARLY' && (
                <div style={{ marginTop: '10px' }}>
                  <label style={{ display: 'block', marginBottom: '5px' }}>{__('Restrict to months (BYMONTH)', 'agenticdaisy-calendar')}</label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {MONTH_NAMES.map((name, i) => (
                      <CheckboxControl
                        key={i + 1}
                        label={name.substring(0, 3)}
                        checked={byMonth.includes(i + 1)}
                        onChange={() => toggleMonth(i + 1)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Human-readable summary */}
          {summary && (
            <p className="webcal-rrule-summary" style={{ marginTop: '12px', padding: '8px 10px', background: '#f0f6fc', borderRadius: '4px', fontSize: '13px', color: '#1e1e1e', fontStyle: 'italic' }}>
              {summary}
            </p>
          )}
        </>
      )}
    </div>
  );
};

export default RRuleBuilder;
