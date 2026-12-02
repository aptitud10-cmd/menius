import { FaqView, faqMetadata } from "@/components/faq/FaqView";

// Inglés, estática (sin cookies). La versión en español vive en /es/faq.
export const metadata = faqMetadata("en");

export default function FaqPage() {
  return <FaqView locale="en" />;
}
