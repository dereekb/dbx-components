import { type DemoScheduleFunction, runDemoScheduledTasks } from '../function.context';

/**
 * Deletes what editor pages that crashed and servers that died in the middle of an ask left behind.
 */
export const editorTabHourlyUpdateSchedule: DemoScheduleFunction = async (request) => {
  console.log('editorTabHourlyUpdateSchedule - running');

  await runDemoScheduledTasks({
    deleteAllEditorTabsThatAreOver: async () => {
      const deleteAllEditorTabsThatAreOverResult = await request.nest.editorTabServerActions.deleteAllEditorTabsThatAreOver();
      return { deleteAllEditorTabsThatAreOverResult };
    }
  });

  console.log('editorTabHourlyUpdateSchedule - done');
};
