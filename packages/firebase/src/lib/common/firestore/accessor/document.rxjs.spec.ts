import { Subject } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { type DocumentReference, type DocumentSnapshot, type SnapshotMetadata } from '../types';
import { DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT, waitForServerSnapshot, waitForServerSnapshotConfig } from './document.rxjs';

interface TestData {
  readonly value: string;
}

function testSnapshot(data: TestData | undefined, metadata?: SnapshotMetadata): DocumentSnapshot<TestData> {
  return {
    id: 'test',
    ref: {} as DocumentReference<TestData>,
    metadata,
    data: () => data
  };
}

const CACHED: SnapshotMetadata = { fromCache: true, hasPendingWrites: false };
const SERVER: SnapshotMetadata = { fromCache: false, hasPendingWrites: false };

describe('waitForServerSnapshotConfig()', () => {
  it('should return undefined for undefined input', () => {
    expect(waitForServerSnapshotConfig(undefined)).toBeUndefined();
  });

  it('should fill in the default timeout for a hold value', () => {
    expect(waitForServerSnapshotConfig('missing')).toEqual({ hold: 'missing', timeout: DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT });
  });

  it('should keep a configured timeout', () => {
    expect(waitForServerSnapshotConfig({ hold: 'all', timeout: 100 })).toEqual({ hold: 'all', timeout: 100 });
  });
});

describe('waitForServerSnapshot()', () => {
  let source: Subject<DocumentSnapshot<TestData>>;
  let emitted: DocumentSnapshot<TestData>[];

  beforeEach(() => {
    vi.useFakeTimers();
    source = new Subject();
    emitted = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function subscribeTo(input: Parameters<typeof waitForServerSnapshot>[0]) {
    return source.pipe(waitForServerSnapshot<TestData>(input)).subscribe((x) => emitted.push(x));
  }

  it('should pass a server snapshot through immediately', () => {
    subscribeTo('missing');
    const snapshot = testSnapshot(undefined, SERVER);
    source.next(snapshot);
    expect(emitted).toEqual([snapshot]);
  });

  describe("hold 'missing'", () => {
    it('should hold a cached missing snapshot and release on a server snapshot', () => {
      subscribeTo('missing');
      source.next(testSnapshot(undefined, CACHED));
      expect(emitted.length).toBe(0);

      const serverSnapshot = testSnapshot({ value: 'a' }, SERVER);
      source.next(serverSnapshot);
      expect(emitted).toEqual([serverSnapshot]);

      // the held snapshot is never emitted after the release
      vi.advanceTimersByTime(DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT);
      expect(emitted).toEqual([serverSnapshot]);
    });

    it('should pass a cached snapshot that exists', () => {
      subscribeTo('missing');
      const snapshot = testSnapshot({ value: 'a' }, CACHED);
      source.next(snapshot);
      expect(emitted).toEqual([snapshot]);
    });
  });

  describe("hold 'all'", () => {
    it('should hold a cached snapshot that exists', () => {
      subscribeTo('all');
      source.next(testSnapshot({ value: 'a' }, CACHED));
      expect(emitted.length).toBe(0);

      const serverSnapshot = testSnapshot({ value: 'b' }, SERVER);
      source.next(serverSnapshot);
      expect(emitted).toEqual([serverSnapshot]);
    });
  });

  describe('timeout', () => {
    it('should emit the latest held snapshot when the timeout passes', () => {
      subscribeTo({ hold: 'missing', timeout: 100 });
      source.next(testSnapshot(undefined, CACHED));
      const latest = testSnapshot(undefined, CACHED);
      source.next(latest);

      vi.advanceTimersByTime(99);
      expect(emitted.length).toBe(0);

      vi.advanceTimersByTime(1);
      expect(emitted).toEqual([latest]);
    });

    it('should start the timer at the first held snapshot and not restart it', () => {
      subscribeTo({ hold: 'missing', timeout: 100 });
      source.next(testSnapshot(undefined, CACHED));

      vi.advanceTimersByTime(60);
      const second = testSnapshot(undefined, CACHED);
      source.next(second);

      vi.advanceTimersByTime(40);
      expect(emitted).toEqual([second]);
    });

    it('should use the default timeout for a hold value', () => {
      subscribeTo('missing');
      const snapshot = testSnapshot(undefined, CACHED);
      source.next(snapshot);

      vi.advanceTimersByTime(DEFAULT_WAIT_FOR_SERVER_SNAPSHOT_TIMEOUT - 1);
      expect(emitted.length).toBe(0);

      vi.advanceTimersByTime(1);
      expect(emitted).toEqual([snapshot]);
    });
  });

  it('should pass a later cached snapshot after the release', () => {
    subscribeTo('missing');
    const serverSnapshot = testSnapshot({ value: 'a' }, SERVER);
    source.next(serverSnapshot);

    const offlineSnapshot = testSnapshot(undefined, CACHED);
    source.next(offlineSnapshot);
    expect(emitted).toEqual([serverSnapshot, offlineSnapshot]);
  });

  it('should emit a held snapshot when the source completes', () => {
    let completed = false;
    source.pipe(waitForServerSnapshot<TestData>('missing')).subscribe({ next: (x) => emitted.push(x), complete: () => (completed = true) });

    const snapshot = testSnapshot(undefined, CACHED);
    source.next(snapshot);
    source.complete();

    expect(emitted).toEqual([snapshot]);
    expect(completed).toBe(true);
  });

  it('should never hold a snapshot without metadata', () => {
    subscribeTo('all');
    const snapshot = testSnapshot(undefined);
    source.next(snapshot);
    expect(emitted).toEqual([snapshot]);
  });

  it('should forward errors', () => {
    let error: unknown;
    source.pipe(waitForServerSnapshot<TestData>('missing')).subscribe({ error: (e) => (error = e) });

    source.next(testSnapshot(undefined, CACHED));
    const expectedError = new Error('test');
    source.error(expectedError);

    expect(error).toBe(expectedError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('should clear the timer on unsubscribe', () => {
    const subscription = subscribeTo('missing');
    source.next(testSnapshot(undefined, CACHED));
    expect(vi.getTimerCount()).toBe(1);

    subscription.unsubscribe();
    expect(vi.getTimerCount()).toBe(0);
  });
});
