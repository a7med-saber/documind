import type { Section } from '@prisma/client';

export function formatSections(
  sections: Section[],
  totalPages: number,
): string {
  if (!sections.length) {
    return 'No outline available (use pageRanges).';
  }

  return sections
    .map((section, index) => {
      const startPage = section.dest;
      const nextSection = sections[index + 1];
      const endPage = nextSection
        ? Math.max(startPage, nextSection.dest - 1)
        : totalPages;

      return `- [id: "${section.id}"] ${section.title} (pages ${startPage}–${endPage})`;
    })
    .join('\n');
}

export function formatChunks(
  chunks: Array<{ page: number; content: string }>,
): string {
  return chunks
    .map((chunk) => `[Page ${chunk.page}]\n${chunk.content}`)
    .join('\n\n---\n\n');
}
