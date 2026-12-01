/**
 * Testimonios de la landing. Solo clientes REALES, con su permiso.
 * Vacío = la sección no se muestra (ni título ni espacio).
 * Se llena cuando Buccaneer (u otro cliente) tenga pedidos reales.
 * (No confundir con social-proof.ts: umbrales de badges del menú público.)
 */
export interface Testimonial {
  quote: string;
  name: string;
  /** "Owner", "Dueño", "General manager"… */
  role: string;
  restaurant: string;
  /** Logo en /public, p. ej. '/landing/proof/buccaneer.png'. */
  logoSrc?: string;
  /** Tienda o sitio del restaurante. */
  href?: string;
}

/** De 1 a 3 testimonios. */
export const LANDING_TESTIMONIALS: Testimonial[] = [];
