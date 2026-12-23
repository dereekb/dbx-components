import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { Controller, Get, type INestApplicationContext, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type AuthBlockingEvent, beforeUserCreated } from 'firebase-functions/v2/identity';
import { onObjectFinalized } from 'firebase-functions/v2/storage';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import request from 'supertest';
import { type NestAppPromiseGetter, nestServerInstance } from './app';
import { type BeforeCreateResponse, blockingFunctionHandlerWithNestContextFactory } from './function/v2/blocking';
import { onCallHandlerWithNestApplicationFactory } from './function/v2/call';
import { cloudEventHandlerWithNestContextFactory } from './function/v2/event';
import { onScheduleHandlerWithNestApplicationFactory } from './function/v2/schedule';
import { taskQueueFunctionHandlerWithNestContextFactory } from './function/v2/taskqueue';

const onTestModuleDestroy = vi.fn();

@Injectable()
class TestDestroyService implements OnModuleDestroy {
  onModuleDestroy(): void {
    onTestModuleDestroy();
  }
}

@Controller('ping')
class TestPingController {
  @Get()
  ping(): { readonly ok: boolean } {
    return { ok: true };
  }
}

@Module({ controllers: [TestPingController], providers: [TestDestroyService] })
class TestAppModule {}

describe('nestServerInstance()', () => {
  let firebaseApp: App;
  let createSpy: MockInstance;

  beforeEach(() => {
    // a real app without credentials; nothing here calls Firebase
    firebaseApp = initializeApp({ projectId: 'nest-server-instance-spec' }, 'nest-server-instance-spec');
    createSpy = vi.spyOn(NestFactory, 'create');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    onTestModuleDestroy.mockClear();
    await deleteApp(firebaseApp);
  });

  function makeInstance() {
    return nestServerInstance({ moduleClass: TestAppModule, appCheckEnabled: false });
  }

  describe('in a process that serves requests', () => {
    beforeEach(() => {
      vi.stubEnv('FUNCTIONS_CONTROL_API', undefined);
    });

    it('should create the app without a nest() call, so the express server has its routes', async () => {
      const instance = makeInstance();
      const { server } = instance.initNestServer(firebaseApp);

      expect(createSpy).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => request(server).get('/ping').expect(200, { ok: true }));

      await instance.removeNestServer(firebaseApp);
    });

    it('should close the app when the server is removed', async () => {
      const instance = makeInstance();
      instance.initNestServer(firebaseApp);

      expect(await instance.removeNestServer(firebaseApp)).toBe(true);
      expect(onTestModuleDestroy).toHaveBeenCalledTimes(1);
      expect(await instance.removeNestServer(firebaseApp)).toBe(false);
    });
  });

  describe('during function discovery', () => {
    beforeEach(() => {
      vi.stubEnv('FUNCTIONS_CONTROL_API', 'true');
    });

    it('should return the express server without creating the app', () => {
      const { server } = makeInstance().initNestServer(firebaseApp);

      expect(typeof server).toBe('function'); // all that onRequest({}, server) needs
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('should create the app once when nest() is called', async () => {
      const instance = makeInstance();
      const { server, nest } = instance.initNestServer(firebaseApp);
      const [first, second] = await Promise.all([nest(), nest()]);

      expect(first === second).toBe(true);
      expect(createSpy).toHaveBeenCalledTimes(1);
      await request(server).get('/ping').expect(200, { ok: true });

      await instance.removeNestServer(firebaseApp);
      expect(onTestModuleDestroy).toHaveBeenCalledTimes(1);
    });

    it('should not create an app just to remove the server', async () => {
      const instance = makeInstance();
      const { server } = instance.initNestServer(firebaseApp);

      expect(await instance.removeNestServer(firebaseApp)).toBe(true);
      expect(createSpy).not.toHaveBeenCalled();
      expect(instance.initNestServer(firebaseApp).server === server).toBe(false);
    });

    // Skipping the app is only safe while no function factory needs it to declare its function.
    it('should not need the app to declare functions', () => {
      const nest = vi.fn<NestAppPromiseGetter>();
      const makeNestContext = (x: INestApplicationContext) => x;

      onCallHandlerWithNestApplicationFactory()(() => undefined)(nest);
      onScheduleHandlerWithNestApplicationFactory()({ cron: 5 }, () => undefined)(nest);
      cloudEventHandlerWithNestContextFactory(makeNestContext)((withNest) =>
        onObjectFinalized(
          { bucket: 'test' },
          withNest(() => undefined)
        )
      )(nest);
      blockingFunctionHandlerWithNestContextFactory(makeNestContext)<AuthBlockingEvent, BeforeCreateResponse>((withNest) => beforeUserCreated(withNest(() => undefined)))(nest);
      taskQueueFunctionHandlerWithNestContextFactory(makeNestContext)((withNest) => onTaskDispatched(withNest(() => undefined)))(nest);

      expect(nest).not.toHaveBeenCalled();
    });
  });
});
