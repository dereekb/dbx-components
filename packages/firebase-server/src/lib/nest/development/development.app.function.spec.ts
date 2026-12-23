import { type OnCallDevelopmentParams, SCHEDULED_FUNCTION_DEV_FUNCTION_SPECIFIER, ScheduledFunctionDevelopmentFunctionTypeEnum } from '@dereekb/firebase';
import { type Maybe } from '@dereekb/util';
import { type INestApplicationContext } from '@nestjs/common';
import { type CallableRequest } from 'firebase-functions/v2/https';
import { type NestApplicationScheduleConfiguredFunctionMap } from '../function/schedule';
import { onCallHandlerWithNestApplicationFactory, onCallHandlerWithNestContextFactory } from '../function/v2/call';
import { type AbstractFirebaseNestContext } from '../nest.provider';
import { firebaseServerDevFunctions, type FirebaseServerDevFunctionsConfig } from './development.app.function';

type TestNestContext = AbstractFirebaseNestContext<any, any>;
type TestConfig = FirebaseServerDevFunctionsConfig<TestNestContext, NestApplicationScheduleConfiguredFunctionMap>;

const SIGNED_IN = { uid: 'test-user', token: {} } as CallableRequest['auth'];
const LIST_SCHEDULES: OnCallDevelopmentParams = { specifier: SCHEDULED_FUNCTION_DEV_FUNCTION_SPECIFIER, data: { type: ScheduledFunctionDevelopmentFunctionTypeEnum.LIST } };
const RUN_SCHEDULE: OnCallDevelopmentParams = { specifier: SCHEDULED_FUNCTION_DEV_FUNCTION_SPECIFIER, data: { type: ScheduledFunctionDevelopmentFunctionTypeEnum.RUN, run: 'exampleSchedule' } };
const CALL_EXAMPLE: OnCallDevelopmentParams = { specifier: 'example', data: {} };

describe('firebaseServerDevFunctions()', () => {
  const runSchedule = vi.fn();
  const example = vi.fn(() => 'example');

  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Builds the `dev` function and returns a function that calls it. Pass `null` auth for a signed-out caller.
   *
   * @param config - Overrides for the enabled default config.
   * @returns A function that calls `dev`.
   */
  function makeDevCaller(config: Partial<TestConfig> = {}) {
    const { dev } = firebaseServerDevFunctions<TestNestContext, NestApplicationScheduleConfiguredFunctionMap>({
      enabled: true,
      nest: () => Promise.resolve({} as INestApplicationContext),
      developerFunctionsMap: { example },
      onCallFactory: onCallHandlerWithNestContextFactory(onCallHandlerWithNestApplicationFactory(), (nest) => nest as unknown as TestNestContext),
      allScheduledFunctions: { exampleSchedule: { _runNow: runSchedule, _schedule: {} } },
      ...config
    });

    return async (data: OnCallDevelopmentParams, auth: Maybe<CallableRequest['auth']> = SIGNED_IN) => dev.run({ data, auth } as CallableRequest<OnCallDevelopmentParams>);
  }

  describe('enabled', () => {
    it('should list and run the scheduled functions for a signed-in caller', async () => {
      const callDev = makeDevCaller();

      expect(await callDev(LIST_SCHEDULES)).toEqual({ type: 'list', list: [{ name: 'exampleSchedule' }] });
      expect(await callDev(RUN_SCHEDULE)).toEqual({ type: 'run', success: true });
      expect(runSchedule).toHaveBeenCalledTimes(1);
    });

    it('should refuse a signed-out caller', async () => {
      await expect(makeDevCaller()(RUN_SCHEDULE, null)).rejects.toMatchObject({ code: 'unauthenticated' });
      expect(runSchedule).not.toHaveBeenCalled();
    });
  });

  describe('disabled', () => {
    it('should answer unavailable and run nothing for a signed-in caller', async () => {
      const callDev = makeDevCaller({ enabled: false });

      await expect(callDev(LIST_SCHEDULES)).rejects.toMatchObject({ code: 'unavailable' });
      await expect(callDev(RUN_SCHEDULE)).rejects.toMatchObject({ code: 'unavailable' });
      await expect(callDev(CALL_EXAMPLE)).rejects.toMatchObject({ code: 'unavailable' });
      expect(runSchedule).not.toHaveBeenCalled();
      expect(example).not.toHaveBeenCalled();
    });
  });

  describe('disableDevelopmentScheduleFunction', () => {
    it('should leave out the schedule runner and keep the developer functions when true', async () => {
      const callDev = makeDevCaller({ disableDevelopmentScheduleFunction: true });

      await expect(callDev(RUN_SCHEDULE)).rejects.toMatchObject({ code: 'invalid-argument' });
      expect(runSchedule).not.toHaveBeenCalled();
      expect(await callDev(CALL_EXAMPLE)).toBe('example');
    });

    it('should keep the schedule runner when false', async () => {
      expect(await makeDevCaller({ disableDevelopmentScheduleFunction: false })(RUN_SCHEDULE)).toEqual({ type: 'run', success: true });
    });
  });
});
