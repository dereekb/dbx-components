import { describe, expect, it } from 'vitest';
import { CliError } from '@dereekb/dbx-cli';
import { MicrosoftGraphError } from '@dereekb/microsoft';
import { assertMsGraphCliPlannerScope, msGraphCliPlannerError, msGraphCliPlannerTaskMatches } from './planner';

function tokenSource(scopes: string[]) {
  return { loadToken: async () => ({ accessToken: 'token', scopes }) } as unknown as Parameters<typeof assertMsGraphCliPlannerScope>[0]['tokenSource'];
}

function graphError(status: number): MicrosoftGraphError {
  return new MicrosoftGraphError({ code: 'Forbidden', message: `graph ${status}` }, { response: { status } } as unknown as ConstructorParameters<typeof MicrosoftGraphError>[1]);
}

describe('msGraphCliPlannerTaskMatches()', () => {
  const open = { percentComplete: 50, planId: 'p1', dueDateTime: '2026-12-05T00:00:00Z' };
  const done = { percentComplete: 100, planId: 'p2' };

  it('filters by status', () => {
    expect(msGraphCliPlannerTaskMatches(open, { status: 'open' })).toBe(true);
    expect(msGraphCliPlannerTaskMatches(done, { status: 'open' })).toBe(false);
    expect(msGraphCliPlannerTaskMatches(done, { status: 'completed' })).toBe(true);
    expect(msGraphCliPlannerTaskMatches(open, { status: 'completed' })).toBe(false);
    expect(msGraphCliPlannerTaskMatches(done, { status: 'all' })).toBe(true);
    expect(msGraphCliPlannerTaskMatches({}, { status: 'open' })).toBe(true);
  });

  it('filters by plan', () => {
    expect(msGraphCliPlannerTaskMatches(open, { planId: 'p1' })).toBe(true);
    expect(msGraphCliPlannerTaskMatches(done, { planId: 'p1' })).toBe(false);
  });

  it('filters by due date and drops undated tasks under a due filter', () => {
    expect(msGraphCliPlannerTaskMatches(open, { dueBefore: new Date('2026-12-06') })).toBe(true);
    expect(msGraphCliPlannerTaskMatches(open, { dueBefore: new Date('2026-12-05') })).toBe(false);
    expect(msGraphCliPlannerTaskMatches(open, { dueAfter: new Date('2026-12-05') })).toBe(true);
    expect(msGraphCliPlannerTaskMatches(open, { dueAfter: new Date('2026-12-06') })).toBe(false);
    expect(msGraphCliPlannerTaskMatches(done, { dueBefore: new Date('2027-01-01') })).toBe(false);
    expect(msGraphCliPlannerTaskMatches(done, {})).toBe(true);
  });
});

describe('assertMsGraphCliPlannerScope()', () => {
  it('refuses a token without a Planner read scope', async () => {
    const error = await assertMsGraphCliPlannerScope({ tokenSource: tokenSource(['User.Read', 'Mail.Read', 'Calendars.Read']) }).catch((e) => e);

    expect(error).toBeInstanceOf(CliError);
    expect((error as CliError).code).toBe('SCOPE_DENIED');
    expect((error as CliError).message).toContain('Tasks.Read');
    expect((error as CliError).suggestion).toContain('Tasks.Read');
    expect((error as CliError).suggestion).toContain('token-source refresh');
  });

  it('passes the accepted scopes and a token that reports none', async () => {
    await expect(assertMsGraphCliPlannerScope({ tokenSource: tokenSource(['Tasks.Read']) })).resolves.toBe(true);
    await expect(assertMsGraphCliPlannerScope({ tokenSource: tokenSource(['Tasks.ReadWrite']) })).resolves.toBe(true);
    await expect(assertMsGraphCliPlannerScope({ tokenSource: tokenSource(['Group.Read.All']) })).resolves.toBe(true);
    await expect(assertMsGraphCliPlannerScope({ tokenSource: tokenSource([]) })).resolves.toBeUndefined();
  });
});

describe('msGraphCliPlannerError()', () => {
  it('maps a 403 with the scope granted to the membership hint', () => {
    const error = msGraphCliPlannerError(graphError(403), true) as CliError;
    expect(error.code).toBe('SCOPE_DENIED');
    expect(error.suggestion).toContain('groups you belong to');
    expect(error.suggestion).toContain('Premium');
    expect(error.suggestion).not.toContain('token-source refresh');
  });

  it('puts the reconnect hint first on a 403 when the scopes are unknown', () => {
    const error = msGraphCliPlannerError(graphError(403), undefined) as CliError;
    expect(error.code).toBe('SCOPE_DENIED');
    expect(error.suggestion?.indexOf('token-source refresh')).toBeLessThan(error.suggestion?.indexOf('groups you belong to') ?? -1);
  });

  it('maps a 404 to NOT_FOUND', () => {
    const error = msGraphCliPlannerError(graphError(404), true) as CliError;
    expect(error.code).toBe('NOT_FOUND');
    expect(error.suggestion).toContain('id');
  });

  it('passes other errors through', () => {
    const other = graphError(500);
    const plain = new Error('boom');
    expect(msGraphCliPlannerError(other, true)).toBe(other);
    expect(msGraphCliPlannerError(plain, true)).toBe(plain);
  });
});
