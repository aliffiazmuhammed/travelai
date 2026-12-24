import * as React from "react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  /** Short uppercase line above the title, rendered with `.type-eyebrow`. */
  eyebrow?: React.ReactNode;
  /** The page title. A short `<em>` phrase renders in Newsreader italic. */
  title: React.ReactNode;
  /** One or two sentences under the title, rendered with `.type-lead`. */
  lead?: React.ReactNode;
  /** Buttons or links that sit beside the title and wrap below it on phones. */
  actions?: React.ReactNode;
  /** Heading level. Pages own one h1; nested headers can pass h2. */
  as?: "h1" | "h2";
  className?: string;
  titleClassName?: string;
  /** Extra heading attributes, such as an id or tabIndex for focus. */
  headingProps?: Omit<React.HTMLAttributes<HTMLHeadingElement>, "className">;
};

/**
 * The traveller page header: eyebrow, page title, lead and actions, using the
 * type roles in `styles/typography.css`. The ref reaches the heading, so a page
 * can move focus to it after navigation.
 */
export const PageHeader = React.forwardRef<HTMLHeadingElement, PageHeaderProps>(
  function PageHeader(
    {
      eyebrow,
      title,
      lead,
      actions,
      as: Heading = "h1",
      className,
      titleClassName,
      headingProps,
    },
    ref,
  ) {
    return (
      <header
        className={cn(
          "flex flex-wrap items-end justify-between gap-x-6 gap-y-4",
          className,
        )}
      >
        <div className="min-w-0 max-w-3xl flex-1 basis-80">
          {eyebrow && <p className="type-eyebrow break-words">{eyebrow}</p>}
          <Heading
            ref={ref}
            {...headingProps}
            className={cn(
              "type-page-title text-foreground",
              eyebrow && "mt-3",
              titleClassName,
            )}
          >
            {title}
          </Heading>
          {lead && (
            <p className="type-lead mt-4 max-w-2xl text-muted-foreground">
              {lead}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </header>
    );
  },
);
