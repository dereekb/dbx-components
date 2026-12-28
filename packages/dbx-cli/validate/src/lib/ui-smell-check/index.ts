/**
 * Public exports for the ui-smell-check helpers.
 */

export { UiSmellCode } from './codes.js';
export { UI_SMELLS, detectSmells, detectSmellsDetailed, type SmellMatch, type SmellMatchWithExtras, type SmellInput, type SmellDetector, type ProjectConventions, type DetectSmellsResult } from './smells.js';
export { formatSmellResult, formatBatchSmellResult, type SmellResultFile } from './format.js';
