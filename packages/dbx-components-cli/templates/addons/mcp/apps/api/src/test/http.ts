/**
 * Collects the raw response body, so a spec can compare the bytes that were served. Pass it to supertest's `.parse()`.
 *
 * @param res - The in-flight response, read as a stream. Untyped because a new project does not install `@types/supertest`.
 * @param callback - Node-style callback handed the collected body.
 */
export function binaryParser(res: unknown, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  const stream = res as NodeJS.ReadableStream;

  stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
  stream.on('error', (error: Error) => callback(error, Buffer.alloc(0)));
}
