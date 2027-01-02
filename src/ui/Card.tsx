import type { ReactNode } from 'react';

export function Card({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const id = `card-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <section className={`dash-card ${className}`} aria-labelledby={id}>
      <h2 className="dash-label" id={id}>
        {label}
      </h2>
      {children}
    </section>
  );
}

export function Big({ value, unit }: { value: string | number; unit: string }) {
  return (
    <p className="dash-big">
      <span>{value}</span>
      <small>{unit}</small>
    </p>
  );
}
