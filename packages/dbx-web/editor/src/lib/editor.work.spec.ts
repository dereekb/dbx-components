import { describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';
import { type DbxEditorCommitResult } from './editor.session';
import { dbxEditorRefused } from './editor';
import { dbxEditorWork } from './editor.work';

describe('dbxEditorWork()', () => {
  it('should answer what the editor answered', async () => {
    const work = dbxEditorWork(async (value: string): Promise<DbxEditorCommitResult> => ({ ok: true, touched: [value], isSaved: true }));
    expect(await firstValueFrom(work('a'))).toEqual({ ok: true, touched: ['a'], isSaved: true });
  });

  it('should make an error of a refusal, with its sentence', async () => {
    const work = dbxEditorWork(async (): Promise<DbxEditorCommitResult> => dbxEditorRefused({ code: 'locked', message: 'That cannot be changed here.' }));
    await expect(firstValueFrom(work(undefined))).rejects.toMatchObject({ code: 'locked', message: 'That cannot be changed here.' });
  });

  it('should call the editor once for each time it runs', async () => {
    let count = 0;
    const work = dbxEditorWork(async (): Promise<DbxEditorCommitResult> => {
      count += 1;
      return { ok: true, touched: [], isSaved: false };
    });

    await firstValueFrom(work(undefined));
    expect(count).toBe(1);
  });
});
