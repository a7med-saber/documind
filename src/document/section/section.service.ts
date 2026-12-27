import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { LlmService } from 'src/llm/llm.service';
import { SectionRepository } from './section.repository';
import { ParsedPdf, Section } from 'src/document/parsing/parsing.service';
import { SECTION_EXTRACTION_PROMPT } from 'src/llm/prompts/section-extraction.prompt';

type PreparedSection = Prisma.SectionCreateManyInput & { id: string };

@Injectable()
export class SectionService {
  private readonly logger = new Logger(SectionService.name);

  constructor(
    private readonly llmService: LlmService,
    private readonly sectionRepository: SectionRepository,
  ) {}

  prepare(documentId: string, sections: Section[]) {
    return this.flattenSections(sections, documentId);
  }

  createMany(data: Prisma.SectionCreateManyInput[]) {
    return this.sectionRepository.createMany(data);
  }

  findAll(documentId: string) {
    return this.sectionRepository.findAll(documentId);
  }

  deleteAll(documentId: string) {
    return this.sectionRepository.deleteAll(documentId);
  }

  async extract(parsedPdf: ParsedPdf) {
    if (parsedPdf.outline.length > 0) {
      return parsedPdf.outline;
    }

    const firstPagesText = parsedPdf.pages
      .slice(0, 10)
      .map((p) => p.content)
      .join('\n\n');

    return this.extractFromLlm(firstPagesText);
  }

  private flattenSections(
    sections: Section[],
    documentId: string,
  ): PreparedSection[] {
    const result: PreparedSection[] = [];

    const visit = (sections: Section[], parentId: string | null) => {
      for (const section of sections) {
        const id = crypto.randomUUID();

        result.push({
          id,
          title: section.title,
          dest: section.dest,
          documentId,
          parentId,
        });

        visit(section.children, id);
      }
    };

    visit(sections, null);

    return result;
  }

  private async extractFromLlm(firstPagesText: string) {
    try {
      const response = await this.llmService.generate({
        system: SECTION_EXTRACTION_PROMPT,
        history: [
          {
            role: 'user',
            parts: [
              {
                text: firstPagesText,
              },
            ],
          },
        ],
        temperature: 0,
      });

      const clean = response.text?.replace(/```json|```/g, '').trim();

      if (!clean) {
        return [];
      }

      const parsed = JSON.parse(clean) as ParsedPdf['outline'];

      return parsed;
    } catch {
      this.logger.warn(
        'LLM section extraction failed; continuing without inferred sections',
      );
      return [];
    }
  }
}
