import type { Metadata } from "next";
import { cookies } from "next/headers";
import { V2LegalDoc } from "@/components/landing-v2/V2LegalDoc";
import { resolveLandingV2Locale } from "@/lib/landing-v2-copy";
import { accessibilityElement, ACCESSIBILITY_UPDATED as UPDATED } from "@/components/legal/AccessibilityContent";

export const metadata: Metadata = {
  title: "Accessibility Statement",
  description:
    "How MENIUS works to make its website, restaurant menus and ordering pages usable by everyone, and how to report an accessibility barrier.",
  alternates: { canonical: "/accessibility" },
};

const proseClass =
  "prose prose-invert prose-lg max-w-none prose-headings:font-semibold prose-headings:text-white prose-headings:tracking-tight prose-h2:text-xl prose-h2:mt-10 prose-h2:mb-4 prose-p:text-gray-400 prose-p:leading-relaxed prose-p:text-[15px] prose-li:text-gray-400 prose-li:text-[15px] prose-strong:text-white prose-a:text-emerald-400 prose-a:no-underline hover:prose-a:text-emerald-300";

export default async function AccessibilityPage() {
  const cookieStore = await cookies();
  const locale = resolveLandingV2Locale(cookieStore.get("menius_locale")?.value);
  const en = locale === "en";

  return (
    <V2LegalDoc
      locale={locale}
      doc="accessibility"
      title={en ? "Accessibility Statement" : "Declaración de accesibilidad"}
      updated={en ? `Last updated: ${UPDATED.en}` : `Última actualización: ${UPDATED.es}`}
      content={accessibilityElement(locale, proseClass)}
    />
  );
}
