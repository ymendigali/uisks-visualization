import { useEffect, useRef, useState } from 'react';

interface AnimatedValueProps {
  // An already formatted value ("17 590", "683,3 млрд. тг"); its first number is animated.
  value: string | number;
  duration?: number;
}

const NUMBER_PATTERN = /-?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?/;

const parse = (text: string) => {
  const match = text.match(NUMBER_PATTERN);
  if (!match || match.index === undefined) {
    return null;
  }
  const raw = match[0].trimEnd();
  const decimalMatch = raw.match(/[.,](\d+)$/);
  const decimals = decimalMatch ? decimalMatch[1].length : 0;
  const number = Number(raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  if (!Number.isFinite(number)) {
    return null;
  }
  return {
    number,
    decimals,
    separator: decimalMatch ? raw[raw.length - decimals - 1] : ',',
    groupSpace: raw.match(/[\s\u00a0\u202f]/)?.[0] ?? '\u00a0',
    prefix: text.slice(0, match.index),
    suffix: text.slice(match.index + raw.length),
  };
};

const format = (value: number, parsed: NonNullable<ReturnType<typeof parse>>) => {
  const [whole, fraction] = Math.abs(value).toFixed(parsed.decimals).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, parsed.groupSpace);
  const sign = value < 0 ? '-' : '';
  return `${parsed.prefix}${sign}${grouped}${fraction ? parsed.separator + fraction : ''}${parsed.suffix}`;
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Counts up from the previously shown number to the new one, keeping the original formatting.
const AnimatedValue = ({ value, duration = 900 }: AnimatedValueProps) => {
  const text = String(value);
  const [display, setDisplay] = useState(text);
  const shownNumber = useRef(0);

  useEffect(() => {
    const parsed = parse(text);
    if (!parsed || prefersReducedMotion()) {
      setDisplay(text);
      if (parsed) shownNumber.current = parsed.number;
      return;
    }
    const from = shownNumber.current;
    const to = parsed.number;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;
      shownNumber.current = current;
      setDisplay(progress < 1 ? format(current, parsed) : text);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [text, duration]);

  return <>{display}</>;
};

export default AnimatedValue;
