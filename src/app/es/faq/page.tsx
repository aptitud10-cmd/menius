import { FaqView, faqMetadata } from "@/components/faq/FaqView";

// Español, estática (sin cookies). La versión en inglés vive en /faq.
export const metadata = faqMetadata("es");

export default function FaqPageEs() {
  return <FaqView locale="es" />;
}
