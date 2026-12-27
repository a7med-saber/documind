export const SECTION_EXTRACTION_PROMPT = `
Extract the document's table of contents from the provided text.

Return ONLY valid JSON.
Do NOT wrap the response in markdown.
Do NOT include explanations.

Schema:
[
  {
    "title": "Chapter 1",
    "dest": 0,
    "children": []
  }
]

Rules:

- Only extract sections that explicitly appear in the document.
- Each section MUST have:
  - title
  - dest
- "dest" is the zero-based page index of the section.
- The page numbers shown in the table of contents are one-based. Convert them to zero-based by subtracting 1.
  Examples:
  - TOC page 1 → dest = 0
  - TOC page 5 → dest = 4
  - TOC page 12 → dest = 11
- If either the title or page number is missing, skip the section.
- Never guess or infer page numbers.
- Preserve hierarchy exactly as shown.
- Preserve titles exactly as written.
- children must always be an array.
- If no valid structure exists, return [].
`;
