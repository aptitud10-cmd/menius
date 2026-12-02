import { CompareView, compareMetadata } from "@/components/seo-pages/CompareView";

// Español, estática. La versión en inglés vive en /compare/owner-com.
export const metadata = compareMetadata("es", "owner-com");

export default function CompararOwnerComPage() {
  return <CompareView locale="es" slug="owner-com" />;
}
