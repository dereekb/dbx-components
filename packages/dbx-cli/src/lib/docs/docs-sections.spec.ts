import { describe, expect, it } from 'vitest';
import { extractDocsSections, sliceDocsSections } from './docs-sections';

const BODY = ['# Setup', '', 'Hello.', '', '## Install', '', 'Run it.', '', '```sh', '## not a heading', '```', '', '### On a Mac', '', 'Use brew.', '', '#### Old versions', '', 'None.', '', '## Install', '', 'Again.', ''].join('\n');

describe('sliceDocsSections()', () => {
  it('should cut a doc at its sections', () => {
    const { intro, sections } = sliceDocsSections(BODY);
    expect(intro).toBe('# Setup\n\nHello.');
    expect(sections).toEqual([
      { id: 'install', title: 'Install', depth: 2, text: '## Install\n\nRun it.\n\n```sh\n## not a heading\n```\n\n### On a Mac\n\nUse brew.\n\n#### Old versions\n\nNone.', ownText: 'Run it.\n\n```sh\n## not a heading\n```' },
      { id: 'on-a-mac', title: 'On a Mac', depth: 3, text: '### On a Mac\n\nUse brew.\n\n#### Old versions\n\nNone.', ownText: 'Use brew.\n\n#### Old versions\n\nNone.' },
      { id: 'install-2', title: 'Install', depth: 2, text: '## Install\n\nAgain.', ownText: 'Again.' }
    ]);
  });

  it('should have the ids of extractDocsSections()', () => {
    expect(sliceDocsSections(BODY).sections.map(({ id, title, depth }) => ({ id, title, depth }))).toEqual(extractDocsSections(BODY));
  });

  it('should return the whole doc as intro when it has no sections', () => {
    expect(sliceDocsSections('# Setup\n\nHello.\n')).toEqual({ intro: '# Setup\n\nHello.', sections: [] });
  });
});
