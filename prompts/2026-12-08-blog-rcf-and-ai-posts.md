# 2026-12-08: Blog posts "What Is The Resonance Core Framework™?" and "How AI Helped Me Build The Resonance Core Framework™"

## Prompt (summary)

Terence supplied two Markdown drafts and two header images (images made with Microsoft Copilot; the post text is his own). Asked for:

- Both posts ready for the blog: "What Is The RCF?" publishing 2026-12-08, the AI post publishing Friday 2026-12-11.
- Content validation and proofreading, with a list of suggested edits.
- SEO and AI-crawler frontmatter (seo fields, structuredSummary, keyInsights, faq) and `public/llms.txt` entries.
- Two branches off `develop`, one per post. Content only, no release.
- WebP images where that is smaller.

## What was done

- Mechanical fixes only in the body (typos, reversed Markdown links, broken italics, missing line breaks). Voice, claims and construct questions are listed in each PR for Terence to decide.
- `generatedWithAI` left unset: the text is not AI-written. Each post ends with a one-line image credit to Microsoft Copilot.
- The AI-post image is converted to WebP (380 KB to 177 KB). The RCF-post image stays JPG because WebP came out larger.
