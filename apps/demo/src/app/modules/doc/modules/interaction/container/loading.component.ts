import { Component, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DbxContentLayoutModule, DbxLabelBlockComponent, DbxLoadingModule, DbxLoadingProgressComponent, DbxColorDirective, DbxErrorReloadComponent } from '@dereekb/dbx-web';
import { readableError, type ReadableError } from '@dereekb/util';
import { loadingTimeoutError, type WorkUsingObservable } from '@dereekb/rxjs';
import { delay, interval, map, of, shareReplay } from 'rxjs';

import { DocFeatureLayoutComponent } from '../../shared/component/feature.layout.component';
import { DocFeatureExampleComponent } from '../../shared/component/feature.example.component';
import { DEMO_WORKING_INCREASE_OBSERVABLE } from '../../shared/progress';
import { MatButtonModule } from '@angular/material/button';
import { cleanSubscription } from '@dereekb/dbx-core';

const TEST_ERROR_CODE = 'A_VERY_LONG_TEST_ERROR_CODE_USED_FOR_REFERENCE';

@Component({
  templateUrl: './loading.component.html',
  imports: [DbxLoadingModule, DbxContentLayoutModule, MatButtonModule, DbxLabelBlockComponent, DbxLoadingProgressComponent, DocFeatureLayoutComponent, DocFeatureExampleComponent, DbxColorDirective, DbxErrorReloadComponent]
})
export class DocInteractionLoadingComponent {
  private readonly _workingIncreaseSub = cleanSubscription();

  readonly workingPercentSignal = signal(0);

  readonly diameter = 32;

  readonly loading$ = interval(1000, undefined).pipe(
    map((x) => Boolean(x % 2)),
    shareReplay(1)
  );

  readonly loadingSignal = toSignal(this.loading$);

  readonly blankReadableError: ReadableError = {};

  readonly readableErrorWithoutCode: ReadableError = { message: 'This is an error without an error code.' };

  readonly readableError: ReadableError = readableError(TEST_ERROR_CODE, 'This is the example error message.');

  readonly loadingTimeoutError: ReadableError = loadingTimeoutError();

  readonly handleReload: WorkUsingObservable = () => of(true).pipe(delay(1000));

  constructor() {
    this._workingIncreaseSub.subscription = DEMO_WORKING_INCREASE_OBSERVABLE.subscribe((x) => this.workingPercentSignal.set(x));
  }
}
