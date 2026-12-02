import { PricingView, pricingMetadata } from "@/components/seo-pages/PricingView";

// Español, estática (sin cookies). La versión en inglés vive en /pricing.
export const metadata = pricingMetadata("es");

export default function PreciosPage() {
  return <PricingView locale="es" />;
}
