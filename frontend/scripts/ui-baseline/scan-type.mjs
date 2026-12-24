#!/usr/bin/env node
/**
 * Type scanner.
 *
 * 1. Micro-type: counts arbitrary 9–11px utilities in src.
 * 2. Heading roles: counts h1/h2 elements in traveller UI that pick their own
 *    family or size (`font-display`, `text-xl` … `text-7xl`, with or without a
 *    breakpoint prefix) instead of a `type-*` role from styles/typography.css.
 *
 * --check fails when either count is above zero. Admin and agency consoles and
 * the landing page keep their own type and are out of scope; the allow-list
 * names dormant files that no route renders.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sourceRoot = resolve(here, "../../src");
const pattern = /text-\[(?:9|10|11)px\]/g;
const files = [];

const headingScope = [
  /^pages\/admin\//,
  /^pages\/agency\//,
  /^components\/admin\//,
  /^components\/agency\//,
  /^pages\/Landing\.tsx$/,
];
// Dormant agency-era screens with no route in App.tsx. Remove an entry when
// its file is routed again or deleted.
const headingAllowList = new Set([
  "components/Hero.tsx",
  "components/PartnerAccess.tsx",
  "components/directory/LiveProposalDocument.tsx",
  "components/traveller/EnquiryThreadPane.tsx",
  "pages/Agencies.tsx",
  "pages/AgencyApplicationStatus.tsx",
  "pages/AgencyApply.tsx",
  "pages/AgencyProfile.tsx",
  "pages/AgencyVerifyEmail.tsx",
  "pages/ConversationPage.tsx",
  "pages/Enquiries.tsx",
  "pages/EventDetail.tsx",
  "pages/MyProposals.tsx",
  "pages/ProposalShare.tsx",
]);
const rawHeadingType =
  /(?<![\w-])(?:[\w-]+:)*(?:font-display|text-(?:xl|[2-7]xl))(?![\w-])/;

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) walk(path);
    else if (/\.(tsx?|jsx?|css)$/.test(entry)) files.push(path);
  }
}

/** Opening `<h1 …>` / `<h2 …>` tags, skipping `>` inside `{…}` and strings. */
function headingTags(source) {
  const tags = [];
  const opener = /<h[12](?=[\s>])/g;
  for (let match; (match = opener.exec(source)); ) {
    let depth = 0;
    let quote = null;
    let index = match.index + 3;
    for (; index < source.length; index++) {
      const char = source[index];
      if (quote) {
        if (char === quote && source[index - 1] !== "\\") quote = null;
      } else if (char === '"' || char === "'" || char === "`") quote = char;
      else if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0) break;
    }
    const line = source.slice(0, match.index).split("\n").length;
    tags.push({ line, text: source.slice(match.index, index + 1) });
  }
  return tags;
}

walk(sourceRoot);

const counts = [];
const headings = [];
let allowed = 0;
let total = 0;
for (const file of files) {
  const relative = file.slice(sourceRoot.length + 1).replaceAll("\\", "/");
  const source = readFileSync(file, "utf8");
  const matches = source.match(pattern);
  if (matches) {
    total += matches.length;
    counts.push({ file: relative, count: matches.length });
  }
  if (!/\.(tsx|jsx)$/.test(relative)) continue;
  if (headingScope.some((rule) => rule.test(relative))) continue;
  for (const tag of headingTags(source)) {
    if (!rawHeadingType.test(tag.text)) continue;
    if (headingAllowList.has(relative)) allowed++;
    else headings.push({ file: relative, line: tag.line });
  }
}

counts.sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
console.log("Micro-type baseline (text-[9px] | text-[10px] | text-[11px])");
console.log(`Total: ${total} uses across ${counts.length} files\n`);
for (const entry of counts.slice(0, 20)) {
  console.log(`  ${String(entry.count).padStart(3)}  ${entry.file}`);
}
if (counts.length > 20) console.log(`  … ${counts.length - 20} more files`);

console.log(
  "\nHeading roles (h1/h2 with font-display or text-xl…7xl, traveller UI)",
);
console.log(`Total: ${headings.length} headings (${allowed} allow-listed)\n`);
for (const entry of headings.slice(0, 40)) {
  console.log(`  ${entry.file}:${entry.line}`);
}
if (headings.length > 40) console.log(`  … ${headings.length - 40} more`);

if (process.argv.includes("--check")) {
  if (total > 0) {
    console.error(
      "\nMicro-type found. Use the named type scale or an allow-list.",
    );
  }
  if (headings.length > 0) {
    console.error(
      "\nHeadings set their own family or size. Use a type-* role from styles/typography.css or PageHeader.",
    );
  }
  if (total > 0 || headings.length > 0) process.exit(1);
}
