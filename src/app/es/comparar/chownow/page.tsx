import { CompareView, compareMetadata } from "@/components/seo-pages/CompareView";

// Español, estática. La versión en inglés vive en /compare/chownow.
export const metadata = compareMetadata("es", "chownow");

export default function CompararChowNowPage() {
  return <CompareView locale="es" slug="chownow" />;
}
