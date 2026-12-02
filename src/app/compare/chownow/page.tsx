import { CompareView, compareMetadata } from "@/components/seo-pages/CompareView";

// Inglés, estática. La versión en español vive en /es/comparar/chownow.
export const metadata = compareMetadata("en", "chownow");

export default function CompareChowNowPage() {
  return <CompareView locale="en" slug="chownow" />;
}
