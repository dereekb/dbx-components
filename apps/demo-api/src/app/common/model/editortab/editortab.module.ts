import { Module } from '@nestjs/common';
import { appEditorTabModuleMetadata, BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN } from '@dereekb/firebase-server/model';
import { DemoFirebaseServerActionsContext } from '../../firebase/action.context';
import { DemoApiActionModule } from '../../firebase/action.module';

/**
 * Dependencies for the EditorTabModule.
 */
@Module({
  imports: [DemoApiActionModule],
  providers: [
    {
      provide: BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN,
      useExisting: DemoFirebaseServerActionsContext
    }
  ],
  exports: [DemoApiActionModule, BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN]
})
export class EditorTabDependencyModule {}

/**
 * EditorTab model module.
 */
@Module(appEditorTabModuleMetadata({ dependencyModule: EditorTabDependencyModule }))
export class EditorTabModule {}
