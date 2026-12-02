import { PricingView, pricingMetadata } from "@/components/seo-pages/PricingView";

// Inglés, estática (sin cookies). La versión en español vive en /es/precios.
export const metadata = pricingMetadata("en");

export default function PricingPage() {
  return <PricingView locale="en" />;
}
