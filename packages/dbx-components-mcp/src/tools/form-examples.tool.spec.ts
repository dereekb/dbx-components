import { describe, expect, it } from 'vitest';
import { runFormExamples } from './form-examples.tool.js';
import { EXAMPLE_PATTERNS } from './data/patterns/form-patterns.js';

function firstText(result: ReturnType<typeof runFormExamples>): string {
  expect(result.content.length).toBeGreaterThan(0);
  const first = result.content[0];
  expect(first.type).toBe('text');
  return first.text;
}

describe('dbx_form_examples', () => {
  it('rejects missing pattern via arktype', () => {
    const result = runFormExamples({});
    expect(result.isError).toBe(true);
    expect(firstText(result)).toMatch(/Invalid arguments/);
  });

  it('renders the pattern catalog for "list"', () => {
    const text = firstText(runFormExamples({ pattern: 'list' }));
    expect(text).toMatch(/# Form example patterns/);
    for (const pattern of EXAMPLE_PATTERNS) {
      expect(text).toContain(pattern.slug);
    }
  });

  it('returns the full snippet by default', () => {
    const text = firstText(runFormExamples({ pattern: 'contact-form' }));
    expect(text).toMatch(/# Contact form/);
    expect(text).toMatch(/\*\*depth:\*\* `full`/);
    expect(text).toMatch(/dbxForgeNameField/);
    expect(text).toMatch(/ContactFormValue/);
  });

  it('types every full snippet as a plain, imported FormConfig', () => {
    // The first type parameter of FormConfig is the list of fields, so FormConfig<Value> does not compile.
    for (const { slug } of EXAMPLE_PATTERNS) {
      const text = firstText(runFormExamples({ pattern: slug, depth: 'full' }));
      expect(text, slug).toMatch(/import \{ type FormConfig \} from '@ng-forge\/dynamic-forms';/);
      expect(text, slug).not.toMatch(/FormConfig</);
    }
  });

  it('returns the minimal snippet when requested', () => {
    const text = firstText(runFormExamples({ pattern: 'contact-form', depth: 'minimal' }));
    expect(text).toMatch(/\*\*depth:\*\* `minimal`/);
    expect(text).not.toMatch(/ContactFormValue/);
    expect(text).toMatch(/dbxForgeNameField/);
    expect(text).toMatch(/dbx_form_examples pattern="contact-form" depth="full"/);
  });

  it('surfaces notes in full depth when present', () => {
    const text = firstText(runFormExamples({ pattern: 'sign-up-form', depth: 'full' }));
    expect(text).toMatch(/## Notes/);
  });

  it('falls back gracefully on unknown pattern', () => {
    const text = firstText(runFormExamples({ pattern: 'not-a-real-pattern' }));
    expect(text).toMatch(/No example pattern matched/);
    expect(text).toMatch(/Available patterns:/);
  });
});
