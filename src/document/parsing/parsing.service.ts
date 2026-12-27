import { Inject, Injectable } from '@nestjs/common';
import Piscina from 'piscina';

export interface Section {
  title: string;
  dest: number;
  children: Section[];
}

export interface ParsedPdf {
  pages: {
    number: number;
    content: string;
  }[];
  outline: Section[];
}

@Injectable()
export class ParsingService {
  constructor(
    @Inject('PISCINA_POOL')
    private readonly piscina: Piscina,
  ) {}

  parsePdf(buffer: Buffer): Promise<ParsedPdf> {
    return this.piscina.run(
      { buffer: buffer.buffer as ArrayBuffer },
      { transferList: [buffer.buffer as ArrayBuffer] },
    );
  }
}
