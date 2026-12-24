import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/content/support";
import { cn } from "@/lib/utils";

/** A `mailto:` link to the support address. */
const SupportEmailLink = ({ className }: { className?: string }) => (
  <a
    href={SUPPORT_MAILTO}
    className={cn(
      "font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
  >
    {SUPPORT_EMAIL}
  </a>
);

export default SupportEmailLink;
