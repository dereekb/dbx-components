import { expectFail, itShouldFail } from '@dereekb/util/test';
import {
  type NotificationTemplateTypeInfo,
  type NotificationTemplateTypeInfoGroup,
  notificationTemplateTypeInfoRecord,
  appNotificationTemplateTypeInfoRecordService,
  notificationTemplateTypeInfoUserConfigurableDeliveryMethods,
  notificationTemplateTypeInfoForcedDeliveryMethods,
  notificationTemplateTypeInfoDeliveryMethods,
  DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS,
  notificationTemplateTypeInfoSendsPush,
  notificationTemplateTypeInfoSendsText
} from './notification.details';
import { NotificationDeliveryMethod } from './notification.config';
import { firestoreModelIdentity, firestoreModelKey } from '../../common';

describe('notificationTemplateTypeInfoRecord()', () => {
  itShouldFail('should throw an error if a detail with a duplicate type is provided', () => {
    const detail: NotificationTemplateTypeInfo = {
      type: 'test',
      name: 'test',
      description: 'test',
      notificationModelIdentity: firestoreModelIdentity('test')
    };

    void expectFail(() => notificationTemplateTypeInfoRecord([detail, detail]));
  });

  it('should name the duplicate type', () => {
    const detail: NotificationTemplateTypeInfo = {
      type: 'test',
      name: 'test',
      description: 'test',
      notificationModelIdentity: firestoreModelIdentity('test')
    };

    expect(() => notificationTemplateTypeInfoRecord([detail, detail])).toThrow('duplicate NotificationTemplateType in record: test');
  });

  describe('forcedDeliveryMethods', () => {
    const baseDetail: NotificationTemplateTypeInfo = {
      type: 'forced',
      name: 'forced',
      description: 'forced',
      notificationModelIdentity: firestoreModelIdentity('test')
    };

    it('should allow forcing email', () => {
      const record = notificationTemplateTypeInfoRecord([{ ...baseDetail, forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] }]);
      expect(record['forced'].forcedDeliveryMethods).toEqual([NotificationDeliveryMethod.EMAIL]);
    });

    itShouldFail('should throw an error if texts are forced', () => {
      void expectFail(() => notificationTemplateTypeInfoRecord([{ ...baseDetail, forcedDeliveryMethods: [NotificationDeliveryMethod.TEXT] }]));
    });

    itShouldFail('should throw an error if a method is forced on a type with onlySendToExplicitlyEnabledRecipients', () => {
      void expectFail(() => notificationTemplateTypeInfoRecord([{ ...baseDetail, onlySendToExplicitlyEnabledRecipients: true, forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] }]));
    });

    itShouldFail('should throw an error from the record service if texts are forced', () => {
      void expectFail(() => appNotificationTemplateTypeInfoRecordService({ forced: { ...baseDetail, forcedDeliveryMethods: [NotificationDeliveryMethod.TEXT] } }));
    });

    itShouldFail('should throw an error from the record service if a method is forced on a type with onlySendToExplicitlyEnabledRecipients', () => {
      void expectFail(() => appNotificationTemplateTypeInfoRecordService({ forced: { ...baseDetail, onlySendToExplicitlyEnabledRecipients: true, forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] } }));
    });
  });

  describe('onlyTextExplicitlyEnabledRecipients', () => {
    const baseDetail: NotificationTemplateTypeInfo = {
      type: 'texts',
      name: 'texts',
      description: 'texts',
      notificationModelIdentity: firestoreModelIdentity('test')
    };

    itShouldFail('should throw an error if it is false on a type that does not list TEXT', () => {
      void expectFail(() => notificationTemplateTypeInfoRecord([{ ...baseDetail, onlyTextExplicitlyEnabledRecipients: false }]));
    });

    itShouldFail('should throw an error from the record service if it is false on a type that does not list TEXT', () => {
      void expectFail(() => appNotificationTemplateTypeInfoRecordService({ texts: { ...baseDetail, onlyTextExplicitlyEnabledRecipients: false } }));
    });

    it('should name the type when it is false on a type that does not list TEXT', () => {
      expect(() => notificationTemplateTypeInfoRecord([{ ...baseDetail, onlyTextExplicitlyEnabledRecipients: false }])).toThrow('NotificationTemplateType "texts" sets onlyTextExplicitlyEnabledRecipients to false');
    });

    it('should allow false on a type that lists TEXT', () => {
      const record = notificationTemplateTypeInfoRecord([{ ...baseDetail, onlyTextExplicitlyEnabledRecipients: false, userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT] }]);
      expect(record['texts'].onlyTextExplicitlyEnabledRecipients).toBe(false);
    });

    it('should allow true or unset on a type that does not list TEXT', () => {
      expect(() => notificationTemplateTypeInfoRecord([{ ...baseDetail, onlyTextExplicitlyEnabledRecipients: true }])).not.toThrow();
      expect(() => notificationTemplateTypeInfoRecord([baseDetail])).not.toThrow();
    });
  });
});

const testIdentityA = firestoreModelIdentity('a');
const testIdentityATarget = firestoreModelIdentity('atar');
const testIdentityAlternative = firestoreModelIdentity('ab');
const testIdentityAlternativeTarget = firestoreModelIdentity('abtar');

describe('appNotificationTemplateTypeInfoRecordService()', () => {
  describe('alternative model types', () => {
    const record = notificationTemplateTypeInfoRecord([
      {
        type: 'aonlynotarget',
        name: 'aonly no target',
        description: 'aonly no target',
        notificationModelIdentity: testIdentityA
      },
      {
        type: 'aonly',
        name: 'aonly',
        description: 'aonly',
        notificationModelIdentity: testIdentityA,
        targetModelIdentity: testIdentityATarget
      },
      {
        type: 'alt',
        name: 'test alternative',
        description: 'test alternative',
        notificationModelIdentity: testIdentityA,
        targetModelIdentity: testIdentityATarget,
        alternativeModelIdentities: [
          {
            altNotificationModelIdentity: testIdentityAlternative,
            altTargetModelIdentity: testIdentityAlternativeTarget
          }
        ]
      },
      {
        type: 'altb',
        name: 'test alternative no target',
        description: 'test alternative',
        notificationModelIdentity: testIdentityA,
        alternativeModelIdentities: [
          {
            altNotificationModelIdentity: testIdentityAlternative
          }
        ]
      },
      {
        type: 'altnoalttarget',
        name: 'test alternative with no alt target',
        description: 'test alternative with no alt target',
        notificationModelIdentity: testIdentityA,
        targetModelIdentity: testIdentityATarget,
        alternativeModelIdentities: [
          {
            altNotificationModelIdentity: testIdentityAlternative
          }
        ]
      }
    ]);

    it('should register the alternative model types along with the notification type', () => {
      const service = appNotificationTemplateTypeInfoRecordService(record);

      const allIdentities = service.getAllNotificationModelIdentityValues();
      expect(allIdentities).toContain(testIdentityAlternative);

      const notificationModelIdentities = service.getAllNotificationModelIdentityValues();
      expect(notificationModelIdentities).toContain(testIdentityA);
      expect(notificationModelIdentities).not.toContain(testIdentityATarget);
      expect(notificationModelIdentities).toContain(testIdentityAlternative);
      expect(notificationModelIdentities).not.toContain(testIdentityAlternativeTarget);

      const typesForTargetModel = service.getTemplateTypesForTargetModel(firestoreModelKey(testIdentityAlternativeTarget, '0'));
      expect(typesForTargetModel).toHaveLength(1);
    });

    it('should use the default target model type for alternative types with no alternative target type', () => {
      const service = appNotificationTemplateTypeInfoRecordService(record);

      const allIdentities = service.getAllNotificationModelIdentityValues();
      expect(allIdentities).toContain(testIdentityAlternative);

      const typesForTargetModel = service.getTemplateTypeInfosForTargetModelIdentity(testIdentityATarget);
      expect(typesForTargetModel).toHaveLength(4);
    });
  });
});

describe('notificationTemplateTypeInfoUserConfigurableDeliveryMethods()', () => {
  it('should return the default methods when none are configured', () => {
    const result = notificationTemplateTypeInfoUserConfigurableDeliveryMethods({});

    expect(result).toBe(DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS);
    expect(result).toEqual([NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.NOTIFICATION_SUMMARY]);
    expect(result).not.toContain(NotificationDeliveryMethod.PUSH);
  });

  it('should return the configured methods', () => {
    expect(notificationTemplateTypeInfoUserConfigurableDeliveryMethods({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toEqual([NotificationDeliveryMethod.EMAIL]);
  });

  it('should return no methods when the type forces a method and configures none', () => {
    expect(notificationTemplateTypeInfoUserConfigurableDeliveryMethods({ forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toEqual([]);
  });

  it('should return the configured methods when the type also forces a method', () => {
    expect(notificationTemplateTypeInfoUserConfigurableDeliveryMethods({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.NOTIFICATION_SUMMARY], forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toEqual([NotificationDeliveryMethod.NOTIFICATION_SUMMARY]);
  });

  it('should return the default methods when the forced list is empty', () => {
    expect(notificationTemplateTypeInfoUserConfigurableDeliveryMethods({ forcedDeliveryMethods: [] })).toBe(DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS);
  });
});

describe('notificationTemplateTypeInfoForcedDeliveryMethods()', () => {
  it('should return an empty array when none are forced', () => {
    expect(notificationTemplateTypeInfoForcedDeliveryMethods({})).toEqual([]);
  });

  it('should return the forced methods in canonical order without duplicates', () => {
    expect(notificationTemplateTypeInfoForcedDeliveryMethods({ forcedDeliveryMethods: [NotificationDeliveryMethod.NOTIFICATION_SUMMARY, NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.EMAIL] })).toEqual([NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.NOTIFICATION_SUMMARY]);
  });

  it('should drop texts', () => {
    expect(notificationTemplateTypeInfoForcedDeliveryMethods({ forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.TEXT] })).toEqual([NotificationDeliveryMethod.EMAIL]);
  });
});

describe('notificationTemplateTypeInfoDeliveryMethods()', () => {
  it('should return the union of the user-configurable and forced methods', () => {
    expect(notificationTemplateTypeInfoDeliveryMethods({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.TEXT], forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toEqual([NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.TEXT]);
  });

  it('should return the default methods when none are configured or forced', () => {
    expect(notificationTemplateTypeInfoDeliveryMethods({})).toEqual(DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS);
  });

  it('should return only the forced methods when the type configures none', () => {
    expect(notificationTemplateTypeInfoDeliveryMethods({ forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toEqual([NotificationDeliveryMethod.EMAIL]);
  });
});

describe('appNotificationTemplateTypeInfoRecordService() groups', () => {
  const groupA: NotificationTemplateTypeInfoGroup = { key: 'a', name: 'Group A', sortOrder: 0 };

  function makeInfo(type: string, extra?: Partial<NotificationTemplateTypeInfo>): NotificationTemplateTypeInfo {
    return { type, name: type, description: type, notificationModelIdentity: testIdentityA, ...extra };
  }

  it('should keep the group, hidden and method metadata on the type info', () => {
    const service = appNotificationTemplateTypeInfoRecordService(notificationTemplateTypeInfoRecord([makeInfo('x', { group: groupA, sortOrder: 1, userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL] }), makeInfo('y', { group: groupA, hideFromUserSettings: true })]));

    const [x, y] = service.getAllKnownTemplateTypeInfo();

    expect(x.group).toBe(groupA);
    expect(x.sortOrder).toBe(1);
    expect(x.userConfigurableDeliveryMethods).toEqual([NotificationDeliveryMethod.EMAIL]);
    expect(y.group).toBe(groupA);
    expect(y.hideFromUserSettings).toBe(true);
  });

  it('should allow equal group definitions that share a key', () => {
    expect(() => appNotificationTemplateTypeInfoRecordService(notificationTemplateTypeInfoRecord([makeInfo('x', { group: groupA }), makeInfo('y', { group: { ...groupA } })]))).not.toThrow();
  });

  it('should throw if two groups that share a key have different definitions', () => {
    expect(() => appNotificationTemplateTypeInfoRecordService(notificationTemplateTypeInfoRecord([makeInfo('x', { group: groupA }), makeInfo('y', { group: { ...groupA, name: 'Other' } })]))).toThrow();
  });
});

describe('notificationTemplateTypeInfoSendsText()', () => {
  it('should be true when the user-configurable methods list TEXT', () => {
    expect(notificationTemplateTypeInfoSendsText({ userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT] })).toBe(true);
    expect(notificationTemplateTypeInfoSendsText({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.TEXT], forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toBe(true);
  });

  it('should be false for the default delivery methods', () => {
    expect(notificationTemplateTypeInfoSendsText({})).toBe(false);
  });

  it('should be false when TEXT is only forced, since texts cannot be forced', () => {
    expect(notificationTemplateTypeInfoSendsText({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL], forcedDeliveryMethods: [NotificationDeliveryMethod.TEXT] })).toBe(false);
  });

  it('should be false for an unknown template type', () => {
    expect(notificationTemplateTypeInfoSendsText(undefined)).toBe(false);
  });
});

describe('notificationTemplateTypeInfoSendsPush()', () => {
  it('should be true when the user-configurable or forced methods list PUSH', () => {
    expect(notificationTemplateTypeInfoSendsPush({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.PUSH] })).toBe(true);
    expect(notificationTemplateTypeInfoSendsPush({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL], forcedDeliveryMethods: [NotificationDeliveryMethod.PUSH] })).toBe(true);
  });

  it('should be false when PUSH is not listed, or by default', () => {
    expect(notificationTemplateTypeInfoSendsPush({ userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL] })).toBe(false);
    expect(notificationTemplateTypeInfoSendsPush({})).toBe(false);
    expect(notificationTemplateTypeInfoSendsPush(undefined)).toBe(false);
  });
});
