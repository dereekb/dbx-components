import { type ISO8601DayString, type Maybe, asNonEmptyArray, filterEmptyArrayValues, filterMaybeArrayValues, ISO8601_DAY_STRING_START_REGEX, joinStringsWithCommas, stringToBoolean } from '@dereekb/util';
import { type TypeformFormMultipleChoicesAnswer, type TypeformFormResponseAnswer, type TypeformFormResponseDefinitionField, type TypeformFormResponseDefinitionFieldId } from '../typeform.type';
import { type TypeformWebhookFormResponse } from './webhook.typeform.type';
import { findTypeformTemplateRefsInString } from '../typeform.util';

export interface TypeformFormResponseAnswerValuePair<T = unknown> {
  /**
   * The answer as retrieved from the form response.
   */
  readonly answer: TypeformFormResponseAnswer;
  /**
   * Answer value as was retrieved
   */
  readonly value: T;
  /**
   * Answer value as a string
   */
  readonly valueString: string;
}

export interface TypeformFormQuestionAnswerPair<T = unknown> extends TypeformFormResponseAnswerValuePair<T> {
  /**
   * The expanded question title, which replaces all field references with the field's value.
   *
   * Provided only if the definition field exists.
   */
  readonly questionTitle?: Maybe<string>;
  /**
   * True if the original title had a field reference.
   */
  readonly hadReferenceInTitle: boolean;
  /**
   * Definition field, if it exists.
   */
  readonly definitionField?: TypeformFormResponseDefinitionField | undefined;
}

/**
 * An expanded TypeformWebhookFormResponse, containing the original form response and a list of TypeformFormQuestionAnswerPair.
 */
export interface ExpandedTypeformWebhookFormResponse {
  readonly formResponse: TypeformWebhookFormResponse;
  readonly pairs: TypeformFormQuestionAnswerPair[];
}

/**
 * Creates an ExpandedTypeformWebhookFormResponse from a TypeformWebhookFormResponse.
 *
 * Pairs each answer with its definition field and expands any field reference templates in question titles.
 *
 * @param formResponse - The raw Typeform webhook form response to expand.
 * @returns An ExpandedTypeformWebhookFormResponse with the original response and paired question/answer data.
 */
export function expandTypeformWebhookFormResponse(formResponse: TypeformWebhookFormResponse): ExpandedTypeformWebhookFormResponse {
  const { answers, definition } = formResponse;
  const { fields = [] } = definition;

  const questionFieldMap = new Map<TypeformFormResponseDefinitionFieldId, TypeformFormResponseDefinitionField>(filterMaybeArrayValues(fields.map((x) => (x.id ? [x.id, x] : null))));

  const answerValuePairs = answers.map((answer) => makeTypeformFormResponseAnswerValuePair(answer));
  const answerValueFieldRefMap = new Map<TypeformFormResponseDefinitionFieldId, TypeformFormResponseAnswerValuePair>(filterMaybeArrayValues(answerValuePairs.map((x) => (x.answer.field.ref ? [x.answer.field.ref, x] : null))));

  function expandQuestionTitle(title: Maybe<string>): { questionTitle: Maybe<string>; hadReferenceInTitle: boolean } {
    let result: Maybe<string> = title;
    let hadReferenceInTitle = false;

    if (result) {
      const refsInTitle = findTypeformTemplateRefsInString(result);

      if (refsInTitle.length > 0) {
        hadReferenceInTitle = true;

        refsInTitle.forEach((refInTitle) => {
          const { match, ref } = refInTitle;
          const fullMatch = match;
          const answer = answerValueFieldRefMap.get(ref);
          const answerValue = answer?.valueString;

          const replacedTitle = (result as string).replaceAll(fullMatch, answerValue ?? '');
          result = replacedTitle;
        });
      }
    }

    return {
      questionTitle: result,
      hadReferenceInTitle
    };
  }

  const pairs: TypeformFormQuestionAnswerPair[] = answerValuePairs.map((answerValue) => {
    const definitionField = questionFieldMap.get(answerValue.answer.field.id);
    const { questionTitle, hadReferenceInTitle } = expandQuestionTitle(definitionField?.title);

    const result: TypeformFormQuestionAnswerPair = {
      ...answerValue,
      definitionField,
      questionTitle,
      hadReferenceInTitle
    };

    return result;
  });

  return {
    formResponse,
    pairs
  };
}

/**
 * Creates a TypeformFormResponseAnswerValuePair from a raw TypeformFormResponseAnswer.
 *
 * Extracts the typed value and a string representation based on the answer type.
 *
 * @param answer - The raw Typeform form response answer to convert.
 * @returns A TypeformFormResponseAnswerValuePair containing the answer, its typed value, and a string representation.
 */
export function makeTypeformFormResponseAnswerValuePair(answer: TypeformFormResponseAnswer): TypeformFormResponseAnswerValuePair {
  let value: unknown;
  let valueString: string;

  switch (answer.type) {
    case 'number':
      value = answer.number;
      valueString = answer.number.toString();
      break;
    case 'boolean':
      value = answer.boolean;
      valueString = answer.boolean.toString();
      break;
    case 'email':
      value = answer.email;
      valueString = answer.email;
      break;
    case 'phone_number':
      value = answer.phone_number;
      valueString = answer.phone_number;
      break;
    case 'date':
      value = answer.date;
      valueString = answer.date;
      break;
    case 'payment':
      value = answer.payment;
      valueString = answer.payment.amount.toString();
      break;
    case 'text':
      value = answer.text;
      valueString = answer.text;
      break;
    case 'choices':
      value = answer.choices;
      valueString = joinStringsWithCommas(typeformFormMultipleChoicesAnswerValues(answer));
      break;
    case 'choice':
      value = answer.choice;
      valueString = answer.choice.other ?? answer.choice.label ?? '';
      break;
    case 'url':
      value = answer.url;
      valueString = answer.url;
      break;
    case 'file_url':
      value = answer.file_url;
      valueString = answer.file_url;
      break;
  }

  const result: TypeformFormResponseAnswerValuePair = {
    answer,
    value,
    valueString
  };

  return result;
}

/**
 * Returns the selected labels of a multi-select answer, then the text typed for the "Other" option.
 *
 * Typeform does not document whether it sends the labels when only "Other" is selected, so a missing list is read as empty.
 *
 * @param answer - The multi-select answer.
 * @returns The values as they were sent, in order.
 */
function typeformFormMultipleChoicesAnswerValues(answer: TypeformFormMultipleChoicesAnswer): Maybe<string>[] {
  const { labels, other } = answer.choices;
  return [...filterMaybeArrayValues(labels), other];
}

// MARK: Answer Readers
/**
 * Matches an answer that starts with the word yes, no, true or false. "N/A" and "Not sure" do not match.
 */
const TYPEFORM_YES_NO_ANSWER_START_REGEX = /^(?:yes|no|true|false)\b/i;

/**
 * Reads the answer as a list of strings, for a value that takes several choices.
 *
 * A multi-select answer gives each selected label, then the text typed for the "Other" option. Any other answer gives one string: a boolean answer
 * "Yes" or "No", the rest their {@link TypeformFormResponseAnswerValuePair.valueString}. A label is never split, so one with a comma stays one value.
 *
 * @param answer - The answer, if the question was answered.
 * @returns The trimmed values without the blank ones, or undefined when there are none.
 */
export function readTypeformFormResponseAnswerStrings(answer: Maybe<TypeformFormResponseAnswer>): Maybe<string[]> {
  let values: Maybe<string>[] = [];

  if (answer?.type === 'choices') {
    values = typeformFormMultipleChoicesAnswerValues(answer);
  } else if (answer?.type === 'boolean') {
    values = [answer.boolean ? 'Yes' : 'No'];
  } else if (answer) {
    values = [makeTypeformFormResponseAnswerValuePair(answer).valueString];
  }

  // an answer type this package does not know has no valueString, so it is read as unanswered
  return asNonEmptyArray(filterEmptyArrayValues(values.map((x) => x?.trim())));
}

/**
 * Reads the answer as one trimmed string.
 *
 * Differs from {@link TypeformFormResponseAnswerValuePair.valueString} in two ways: a boolean answer is "Yes" or "No", and the values of a multi-select
 * answer are joined with a comma and a space.
 *
 * @param answer - The answer, if the question was answered.
 * @returns The string, or undefined when there is no answer or it is blank.
 */
export function readTypeformFormResponseAnswerString(answer: Maybe<TypeformFormResponseAnswer>): Maybe<string> {
  return readTypeformFormResponseAnswerStrings(answer)?.join(', ');
}

/**
 * Reads the answer as a boolean.
 *
 * Yes/no and legal answers are booleans already. Any other answer is read by its first word, so the choice "Yes, I am" is true and "No" is false.
 *
 * @param answer - The answer, if the question was answered.
 * @returns The boolean, or undefined when the answer cannot be read as one.
 */
export function readTypeformFormResponseAnswerBoolean(answer: Maybe<TypeformFormResponseAnswer>): Maybe<boolean> {
  return answer?.type === 'boolean' ? answer.boolean : stringToBoolean(readTypeformFormResponseAnswerString(answer)?.match(TYPEFORM_YES_NO_ANSWER_START_REGEX)?.[0]);
}

/**
 * Reads the answer to a number, rating or opinion scale question.
 *
 * @param answer - The answer, if the question was answered.
 * @returns The number, or undefined when the answer is not a number answer. Digits typed into a text question are not read.
 */
export function readTypeformFormResponseAnswerNumber(answer: Maybe<TypeformFormResponseAnswer>): Maybe<number> {
  return answer?.type === 'number' && Number.isFinite(answer.number) ? answer.number : undefined;
}

/**
 * Reads the day of a date answer. A time after the day is dropped.
 *
 * @param answer - The answer, if the question was answered.
 * @returns The day, or undefined when the answer does not start with one.
 */
export function readTypeformFormResponseAnswerDay(answer: Maybe<TypeformFormResponseAnswer>): Maybe<ISO8601DayString> {
  return readTypeformFormResponseAnswerString(answer)?.match(ISO8601_DAY_STRING_START_REGEX)?.[0];
}

/**
 * Reads the answers of one form response by the id of the question's field.
 *
 * Every function returns undefined when the question was not answered. Typeform leaves those questions out of the answers.
 */
export interface TypeformFormResponseAnswerReader {
  /**
   * Returns the answer as it was sent.
   */
  answerFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<TypeformFormResponseAnswer>;
  /**
   * See {@link readTypeformFormResponseAnswerString}.
   */
  stringFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<string>;
  /**
   * See {@link readTypeformFormResponseAnswerStrings}.
   */
  stringsFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<string[]>;
  /**
   * See {@link readTypeformFormResponseAnswerBoolean}.
   */
  booleanFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<boolean>;
  /**
   * See {@link readTypeformFormResponseAnswerNumber}.
   */
  numberFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<number>;
  /**
   * See {@link readTypeformFormResponseAnswerDay}.
   */
  dayFor(fieldId: TypeformFormResponseDefinitionFieldId): Maybe<ISO8601DayString>;
}

/**
 * Creates a {@link TypeformFormResponseAnswerReader} for the answers of a form response.
 *
 * @param answers - The answers of the form response.
 * @returns The reader. Its functions can be destructured.
 *
 * @example
 * ```ts
 * const { stringFor, stringsFor, booleanFor } = typeformFormResponseAnswerReader(formResponse.answers);
 *
 * const city = stringFor('cityFieldId');
 * const subjects = stringsFor('subjectsFieldId');
 * const acceptsTexts = booleanFor('textConsentFieldId');
 * ```
 */
export function typeformFormResponseAnswerReader(answers: Maybe<ReadonlyArray<TypeformFormResponseAnswer>>): TypeformFormResponseAnswerReader {
  const answerFor = (fieldId: TypeformFormResponseDefinitionFieldId) => answers?.find((x) => x.field.id === fieldId);

  return {
    answerFor,
    stringFor: (fieldId) => readTypeformFormResponseAnswerString(answerFor(fieldId)),
    stringsFor: (fieldId) => readTypeformFormResponseAnswerStrings(answerFor(fieldId)),
    booleanFor: (fieldId) => readTypeformFormResponseAnswerBoolean(answerFor(fieldId)),
    numberFor: (fieldId) => readTypeformFormResponseAnswerNumber(answerFor(fieldId)),
    dayFor: (fieldId) => readTypeformFormResponseAnswerDay(answerFor(fieldId))
  };
}
