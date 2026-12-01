import { Fragment } from 'react';
import type { Rich } from '@/lib/landing-v3-copy';
import { Pct } from './V3Pct';

/** Dibuja un texto del copy con sus marcas (negrita, nowrap, link, salto, %). */
export function V3Rich({ text }: { text: Rich }) {
  return (
    <>
      {text.map((s, i) => {
        if (typeof s === 'string') return <Fragment key={i}>{s}</Fragment>;
        if ('b' in s) return <b key={i}>{s.b}</b>;
        if ('nb' in s) return <span key={i} className="nb">{s.nb}</span>;
        if ('a' in s) return <a key={i} href={s.href}>{s.a}</a>;
        if ('br' in s) return <br key={i} />;
        return (
          <span key={i} className="take nb">
            <Pct />%
          </span>
        );
      })}
    </>
  );
}
