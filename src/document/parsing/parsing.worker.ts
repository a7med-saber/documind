import { Buffer } from 'node:buffer';
import { parsePdf } from './pdf-parser';

process.env.ORT_DYLIB_PATH =
  require.resolve('onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1');
export default async function parsingWorker({
  buffer,
}: {
  buffer: ArrayBuffer;
}) {
  return parsePdf(Buffer.from(buffer));
}
