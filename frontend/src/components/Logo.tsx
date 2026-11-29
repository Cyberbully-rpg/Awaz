import lockup from "@/assets/awaz-lockup.svg";

/** The primary horizontal lockup, copied unchanged from the Awaz brand kit. */
export function Logo() {
  // At this height the mark is wider than the brand's 72px minimum.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={lockup.src} alt="Awaz आवाज़" width={199} height={56} className="h-14 w-auto" />;
}
