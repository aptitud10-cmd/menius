import { CompareView, compareMetadata } from "@/components/seo-pages/CompareView";

// Inglés, estática. La versión en español vive en /es/comparar/owner-com.
export const metadata = compareMetadata("en", "owner-com");

export default function CompareOwnerComPage() {
  return <CompareView locale="en" slug="owner-com" />;
}
