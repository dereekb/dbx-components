import { type TypeformFormResponseAnswer } from '../typeform.type';
import {
  expandTypeformWebhookFormResponse,
  makeTypeformFormResponseAnswerValuePair,
  readTypeformFormResponseAnswerBoolean,
  readTypeformFormResponseAnswerDay,
  readTypeformFormResponseAnswerNumber,
  readTypeformFormResponseAnswerString,
  readTypeformFormResponseAnswerStrings,
  typeformFormResponseAnswerReader
} from './webhook.typeform.form';
import { type TypeformWebhookFormResponse } from './webhook.typeform.type';

// Shaped like real webhook deliveries (2026-12-29): the same keys and field types. The ids, refs and values are made up.
const ZIP_CODE_ANSWER: TypeformFormResponseAnswer = { type: 'text', text: '07206', field: { id: 'zipCode', type: 'short_text', ref: 'zip-code-ref' } };
const PHONE_ANSWER: TypeformFormResponseAnswer = { type: 'phone_number', phone_number: '+12015550123', field: { id: 'phone', type: 'phone_number', ref: 'phone-ref' } };
const EMAIL_ANSWER: TypeformFormResponseAnswer = { type: 'email', email: 'ada@example.com', field: { id: 'email', type: 'email', ref: 'email-ref' } };
const TEXT_CONSENT_ANSWER: TypeformFormResponseAnswer = { type: 'boolean', boolean: true, field: { id: 'textConsent', type: 'legal', ref: 'text-consent-ref' } };
const MOVED_ANSWER: TypeformFormResponseAnswer = { type: 'boolean', boolean: false, field: { id: 'moved', type: 'yes_no', ref: 'moved-ref' } };
const ROLES_ANSWER: TypeformFormResponseAnswer = { type: 'choices', choices: { ids: ['a1', 'a2'], labels: ['*Tutor*', 'Coach'], refs: ['tutor-ref', 'coach-ref'] }, field: { id: 'roles', type: 'multiple_choice', ref: 'roles-ref' } };
const ROLES_WITH_OTHER_ANSWER: TypeformFormResponseAnswer = { type: 'choices', choices: { ids: ['a1', 'a2'], labels: ['Tutor', 'Coach'], refs: ['tutor-ref', 'coach-ref'], other: 'Scout leader' }, field: { id: 'roles', type: 'multiple_choice', ref: 'roles-ref' } };
const AUTHORIZED_ANSWER: TypeformFormResponseAnswer = { type: 'choice', choice: { id: 'b1', label: 'Yes', ref: 'yes-ref' }, field: { id: 'authorized', type: 'dropdown', ref: 'authorized-ref' } };
const OTHER_ANSWER: TypeformFormResponseAnswer = { type: 'choice', choice: { other: 'Somewhere else' }, field: { id: 'city', type: 'multiple_choice', ref: 'city-ref' } };
const BIRTHDAY_ANSWER: TypeformFormResponseAnswer = { type: 'date', date: '1990-01-02', field: { id: 'birthday', type: 'date', ref: 'birthday-ref' } };
const INTEREST_ANSWER: TypeformFormResponseAnswer = { type: 'number', number: 5, field: { id: 'interest', type: 'opinion_scale', ref: 'interest-ref' } };
const RESUME_ANSWER: TypeformFormResponseAnswer = { type: 'file_url', file_url: 'https://api.typeform.com/responses/files/abc123/resume.pdf', field: { id: 'resume', type: 'file_upload', ref: 'resume-ref' } };

/**
 * Typeform added this answer type on 2026-11-30, for file uploads that take several files. The package has no type for it.
 */
const UNKNOWN_ANSWER = { type: 'file_urls', file_urls: ['https://example.com/a.pdf'], field: { id: 'files', type: 'file_upload', ref: 'files-ref' } } as unknown as TypeformFormResponseAnswer;

const ANSWERS = [ZIP_CODE_ANSWER, PHONE_ANSWER, EMAIL_ANSWER, TEXT_CONSENT_ANSWER, MOVED_ANSWER, ROLES_WITH_OTHER_ANSWER, AUTHORIZED_ANSWER, BIRTHDAY_ANSWER, INTEREST_ANSWER, RESUME_ANSWER, UNKNOWN_ANSWER];

function choiceAnswer(label: string): TypeformFormResponseAnswer {
  return { type: 'choice', choice: { id: 'c1', label, ref: 'choice-ref' }, field: { id: 'choice', type: 'multiple_choice', ref: 'choice-field-ref' } };
}

function choicesAnswer(choices: unknown): TypeformFormResponseAnswer {
  return { type: 'choices', choices, field: { id: 'roles', type: 'multiple_choice', ref: 'roles-ref' } } as TypeformFormResponseAnswer;
}

function textAnswer(text: string): TypeformFormResponseAnswer {
  return { type: 'text', text, field: { id: 'text', type: 'short_text', ref: 'text-ref' } };
}

describe('makeTypeformFormResponseAnswerValuePair()', () => {
  it('should read the answer to a legal question as a boolean', () => {
    const { value, valueString } = makeTypeformFormResponseAnswerValuePair(TEXT_CONSENT_ANSWER);
    expect(value).toBe(true);
    expect(valueString).toBe('true');
  });

  it('should join the selected labels of a multi-select answer', () => {
    expect(makeTypeformFormResponseAnswerValuePair(ROLES_ANSWER).valueString).toBe('*Tutor*,Coach');
  });

  it('should keep the selected labels when the respondent also typed an "Other" value', () => {
    expect(makeTypeformFormResponseAnswerValuePair(ROLES_WITH_OTHER_ANSWER).valueString).toBe('Tutor,Coach,Scout leader');
  });

  // Typeform does not document which of these it sends
  it.each([
    ['an empty list of labels', { ids: [], labels: [], refs: [], other: 'Scout leader' }],
    ['null labels', { ids: null, labels: null, refs: null, other: 'Scout leader' }],
    ['no labels', { other: 'Scout leader' }]
  ])('should use the "Other" value alone with %s', (_, choices) => {
    expect(makeTypeformFormResponseAnswerValuePair(choicesAnswer(choices)).valueString).toBe('Scout leader');
    expect(readTypeformFormResponseAnswerStrings(choicesAnswer(choices))).toEqual(['Scout leader']);
  });

  it('should use the label or the "Other" value of a single-select answer', () => {
    expect(makeTypeformFormResponseAnswerValuePair(AUTHORIZED_ANSWER).valueString).toBe('Yes');
    expect(makeTypeformFormResponseAnswerValuePair(OTHER_ANSWER).valueString).toBe('Somewhere else');
  });
});

describe('expandTypeformWebhookFormResponse', () => {
  it('should expand the form response and build the expected question titles', () => {
    const testFieldRef = '123456789';
    const testFieldAnswerValue = 'a';

    const formResponse: TypeformWebhookFormResponse = {
      answers: [
        {
          type: 'text',
          text: testFieldAnswerValue,
          field: {
            type: 'short_text',
            id: 'a',
            ref: testFieldRef
          }
        },
        {
          type: 'text',
          text: 'other',
          field: {
            type: 'short_text',
            id: 'b',
            ref: 'other'
          }
        }
      ],
      definition: {
        title: 'form title',
        fields: [
          {
            title: 'EXPECTED',
            id: 'a',
            type: 'short_text'
          },
          {
            title: `Describe {{field:${testFieldRef}}}?`,
            id: 'b',
            type: 'short_text'
          }
        ],
        id: '',
        endings: [],
        settings: {
          partial_responses_to_all_integrations: false
        }
      },
      form_id: '',
      token: '',
      landed_at: '',
      submitted_at: '',
      hidden: {
        email: 'test@example.com'
      }
    };

    const result = expandTypeformWebhookFormResponse(formResponse);

    expect(result).toBeDefined();
    expect(result.pairs.length).toBe(2);
    expect(result.pairs[0].questionTitle).toBe('EXPECTED');
    expect(result.pairs[0].hadReferenceInTitle).toBe(false);
    expect(result.pairs[1].questionTitle).toBe(`Describe ${testFieldAnswerValue}?`);
    expect(result.pairs[1].hadReferenceInTitle).toBe(true);
  });

  it('should put the labels and the "Other" value in a title that refers to a multi-select answer', () => {
    const { pairs } = expandTypeformWebhookFormResponse({
      answers: [ROLES_WITH_OTHER_ANSWER, textAnswer('Two years')],
      definition: { id: 'form', title: 'Form', endings: [], settings: { partial_responses_to_all_integrations: false }, fields: [{ id: 'text', title: 'How long as {{field:roles-ref}}?', type: 'short_text' }] }
    } as unknown as TypeformWebhookFormResponse);

    expect(pairs[1].questionTitle).toBe('How long as Tutor,Coach,Scout leader?');
  });
});

describe('readTypeformFormResponseAnswerStrings()', () => {
  it('should return every selected label, then the "Other" value', () => {
    expect(readTypeformFormResponseAnswerStrings(ROLES_WITH_OTHER_ANSWER)).toEqual(['Tutor', 'Coach', 'Scout leader']);
  });

  it('should trim the values, drop the blank ones and keep a label with a comma whole', () => {
    expect(readTypeformFormResponseAnswerStrings(choicesAnswer({ ids: [], labels: [' No, not yet ', ' '], refs: [], other: '' }))).toEqual(['No, not yet']);
  });

  it('should return one value for any other answer', () => {
    expect(readTypeformFormResponseAnswerStrings(AUTHORIZED_ANSWER)).toEqual(['Yes']);
    expect(readTypeformFormResponseAnswerStrings(OTHER_ANSWER)).toEqual(['Somewhere else']);
    expect(readTypeformFormResponseAnswerStrings(TEXT_CONSENT_ANSWER)).toEqual(['Yes']);
    expect(readTypeformFormResponseAnswerStrings(ZIP_CODE_ANSWER)).toEqual(['07206']);
  });

  it('should return undefined instead of an empty list', () => {
    expect(readTypeformFormResponseAnswerStrings(undefined)).toBeUndefined();
    expect(readTypeformFormResponseAnswerStrings(null)).toBeUndefined();
    expect(readTypeformFormResponseAnswerStrings(choicesAnswer({ ids: [], labels: [], refs: [] }))).toBeUndefined();
  });
});

describe('readTypeformFormResponseAnswerString()', () => {
  it('should return the trimmed text', () => {
    expect(readTypeformFormResponseAnswerString(textAnswer(' 100 Example St '))).toBe('100 Example St');
    expect(readTypeformFormResponseAnswerString(textAnswer('  '))).toBeUndefined();
  });

  it('should read a boolean as Yes or No and join a multi-select with a comma and a space', () => {
    expect(readTypeformFormResponseAnswerString(TEXT_CONSENT_ANSWER)).toBe('Yes');
    expect(readTypeformFormResponseAnswerString(MOVED_ANSWER)).toBe('No');
    expect(readTypeformFormResponseAnswerString(ROLES_WITH_OTHER_ANSWER)).toBe('Tutor, Coach, Scout leader');
  });

  it('should read the other answer types', () => {
    expect([PHONE_ANSWER, EMAIL_ANSWER, BIRTHDAY_ANSWER, INTEREST_ANSWER, RESUME_ANSWER].map(readTypeformFormResponseAnswerString)).toEqual(['+12015550123', 'ada@example.com', '1990-01-02', '5', 'https://api.typeform.com/responses/files/abc123/resume.pdf']);
  });
});

describe('readTypeformFormResponseAnswerBoolean()', () => {
  it('should return the value of a yes/no or legal answer', () => {
    expect(readTypeformFormResponseAnswerBoolean(TEXT_CONSENT_ANSWER)).toBe(true);
    expect(readTypeformFormResponseAnswerBoolean(MOVED_ANSWER)).toBe(false);
  });

  it.each([
    ['Yes', true],
    ['yes, I am', true],
    ['No', false],
    ['No, not yet', false],
    ['N/A', undefined],
    ['Not sure', undefined],
    ['Maybe', undefined]
  ])('should read the choice "%s" as %s', (label, expected) => {
    expect(readTypeformFormResponseAnswerBoolean(choiceAnswer(label))).toBe(expected);
  });
});

describe('readTypeformFormResponseAnswerNumber()', () => {
  it('should read number answers only', () => {
    expect(readTypeformFormResponseAnswerNumber(INTEREST_ANSWER)).toBe(5);
    expect(readTypeformFormResponseAnswerNumber({ type: 'number', number: 0, field: { id: 'interest', type: 'opinion_scale' } })).toBe(0);
    expect(readTypeformFormResponseAnswerNumber(ZIP_CODE_ANSWER)).toBeUndefined();
  });
});

describe('readTypeformFormResponseAnswerDay()', () => {
  it('should return the day, without a time', () => {
    expect(readTypeformFormResponseAnswerDay(BIRTHDAY_ANSWER)).toBe('1990-01-02');
    expect(readTypeformFormResponseAnswerDay({ type: 'date', date: '1990-01-02T00:00:00Z', field: { id: 'birthday', type: 'date' } })).toBe('1990-01-02');
    expect(readTypeformFormResponseAnswerDay(textAnswer('January 2nd'))).toBeUndefined();
  });
});

describe('typeformFormResponseAnswerReader()', () => {
  const { answerFor, stringFor, stringsFor, booleanFor, numberFor, dayFor } = typeformFormResponseAnswerReader(ANSWERS);

  it('should read each answer by its field id', () => {
    expect(answerFor('zipCode')).toBe(ZIP_CODE_ANSWER);
    expect(stringFor('zipCode')).toBe('07206');
    expect(stringsFor('roles')).toEqual(['Tutor', 'Coach', 'Scout leader']);
    expect(booleanFor('textConsent')).toBe(true);
    expect(booleanFor('authorized')).toBe(true);
    expect(numberFor('interest')).toBe(5);
    expect(dayFor('birthday')).toBe('1990-01-02');
  });

  it.each(['notAnswered', 'files'])('should return undefined for the field %s', (fieldId) => {
    expect([stringFor(fieldId), stringsFor(fieldId), booleanFor(fieldId), numberFor(fieldId), dayFor(fieldId)]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('should treat a missing list of answers as unanswered', () => {
    expect(typeformFormResponseAnswerReader(undefined).stringFor('zipCode')).toBeUndefined();
  });
});
