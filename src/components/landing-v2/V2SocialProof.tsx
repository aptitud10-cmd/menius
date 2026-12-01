import Image from 'next/image';
import type { LandingV2Copy } from '@/lib/landing-v2-copy';
import { LANDING_TESTIMONIALS, type Testimonial } from '@/lib/landing-testimonials';

/** Testimonios reales (1–3). Sin testimonios no se renderiza nada. */
export function V2SocialProof({ c, items = LANDING_TESTIMONIALS }: { c: LandingV2Copy; items?: Testimonial[] }) {
  const list = items.slice(0, 3);
  if (list.length === 0) return null;
  return (
    <section className="chap tight" aria-labelledby="lv2-proof">
      <div className="wrap">
        <div className="chap-head">
          <span className="stamp label">{c.proof.label}</span>
          <h2 className="h-b" id="lv2-proof">{c.proof.h2}</h2>
        </div>
        <div className="proof">
          {list.map((t) => (
            <figure key={`${t.restaurant}-${t.name}`}>
              <blockquote>
                <p>{t.quote}</p>
              </blockquote>
              <figcaption>
                {t.logoSrc ? <Image src={t.logoSrc} alt="" width={48} height={48} /> : null}
                <span>
                  <b>{t.name}</b>
                  {t.role}, {t.href ? <a className="tlink" href={t.href}>{t.restaurant}</a> : t.restaurant}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
