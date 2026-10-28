import React, { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import './PeriodRangeFilter.css';

interface PeriodRangeFilterProps {
  idPrefix: string;
  min: number;
  max: number;
  startYear: number;
  endYear: number;
  onChange: (startYear: number, endYear: number) => void;
}

// Dragging fires many changes; the page (and its requests) gets the last one after a pause.
const COMMIT_DELAY_MS = 350;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

// Compact period picker shared by all sections: a two-thumb slider (step 1 year) with
// "Год начала" / "Год окончания" fields under it. Slider and fields stay in sync both ways,
// and the start year never goes past the end year.
const PeriodRangeFilter: React.FC<PeriodRangeFilterProps> = ({ idPrefix, min, max, startYear, endYear, onChange }) => {
  const { t } = useTranslation();
  const [draftStart, setDraftStart] = useState(startYear);
  const [draftEnd, setDraftEnd] = useState(endYear);
  const [startText, setStartText] = useState(String(startYear));
  const [endText, setEndText] = useState(String(endYear));
  const commitTimer = useRef<number | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setDraftStart(startYear);
    setDraftEnd(endYear);
    setStartText(String(startYear));
    setEndText(String(endYear));
  }, [startYear, endYear]);

  useEffect(() => () => window.clearTimeout(commitTimer.current), []);

  const update = (nextStart: number, nextEnd: number) => {
    setDraftStart(nextStart);
    setDraftEnd(nextEnd);
    setStartText(String(nextStart));
    setEndText(String(nextEnd));
    window.clearTimeout(commitTimer.current);
    commitTimer.current = window.setTimeout(() => {
      if (nextStart !== startYear || nextEnd !== endYear) {
        onChangeRef.current(nextStart, nextEnd);
      }
    }, COMMIT_DELAY_MS);
  };

  const changeStart = (value: number) => update(clamp(value, min, draftEnd), draftEnd);
  const changeEnd = (value: number) => update(draftStart, clamp(value, draftStart, max));

  // A typed year moves its thumb as soon as it is a complete year within the scale;
  // half-typed values ("20") wait, and leaving the field restores the current year.
  const handleTyping = (which: 'start' | 'end', text: string) => {
    if (which === 'start') setStartText(text);
    else setEndText(text);
    const value = Number(text);
    if (/^\d{4}$/.test(text) && value >= min && value <= max) {
      if (which === 'start') changeStart(value);
      else changeEnd(value);
    }
  };

  const total = Math.max(max - min, 1);
  const sliderStyle = {
    '--range-start': `${((draftStart - min) / total) * 100}%`,
    '--range-end': `${((draftEnd - min) / total) * 100}%`,
  } as CSSProperties;

  return (
    <div className="period-filter">
      <div className="period-filter-slider" style={sliderStyle}>
        <div className="period-filter-track" aria-hidden="true" />
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={draftStart}
          aria-label={t('period_filter_start')}
          onChange={(event) => changeStart(Number(event.target.value))}
          // When both thumbs meet at the right end, the start thumb must stay reachable.
          className={`period-filter-thumb${draftStart >= max - (max - min) * 0.05 ? ' is-on-top' : ''}`}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={draftEnd}
          aria-label={t('period_filter_end')}
          onChange={(event) => changeEnd(Number(event.target.value))}
          className="period-filter-thumb"
        />
      </div>

      <div className="period-filter-fields">
        {/* div, not label: page rules for filter labels (uppercase, clipping) must not reach the fields. */}
        <div className="period-filter-field">
          <span id={`${idPrefix}-start-label`}>{t('period_filter_start')}</span>
          <input
            id={`${idPrefix}-start`}
            aria-labelledby={`${idPrefix}-start-label`}
            type="number"
            inputMode="numeric"
            min={min}
            max={draftEnd}
            step={1}
            value={startText}
            onChange={(event) => handleTyping('start', event.target.value)}
            onBlur={() => setStartText(String(draftStart))}
          />
        </div>
        <div className="period-filter-field">
          <span id={`${idPrefix}-end-label`}>{t('period_filter_end')}</span>
          <input
            id={`${idPrefix}-end`}
            aria-labelledby={`${idPrefix}-end-label`}
            type="number"
            inputMode="numeric"
            min={draftStart}
            max={max}
            step={1}
            value={endText}
            onChange={(event) => handleTyping('end', event.target.value)}
            onBlur={() => setEndText(String(draftEnd))}
          />
        </div>
      </div>
    </div>
  );
};

export default PeriodRangeFilter;
