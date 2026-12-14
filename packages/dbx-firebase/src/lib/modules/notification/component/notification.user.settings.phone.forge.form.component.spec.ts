import { describe, expect, it } from 'vitest';
import { dbxFirebaseNotificationUserSettingsPhoneForgeField } from './notification.user.settings.phone.forge.form.component';

describe('dbxFirebaseNotificationUserSettingsPhoneForgeField()', () => {
  it('should use the default label', () => {
    const field = dbxFirebaseNotificationUserSettingsPhoneForgeField() as any;
    expect(field.key).toBe('phoneNumber');
    expect(field.label).toBe('Phone Number for Texts');
  });

  it('should use the configured label', () => {
    const field = dbxFirebaseNotificationUserSettingsPhoneForgeField({ label: 'Mobile number' }) as any;
    expect(field.label).toBe('Mobile number');
  });

  it('should only set the placeholder when one is given', () => {
    const withoutPlaceholder = dbxFirebaseNotificationUserSettingsPhoneForgeField({}) as any;
    const withPlaceholder = dbxFirebaseNotificationUserSettingsPhoneForgeField({ placeholder: '+15555550199' }) as any;

    expect(withoutPlaceholder.placeholder ?? withoutPlaceholder.props?.placeholder).toBeUndefined();
    expect(withPlaceholder.placeholder ?? withPlaceholder.props?.placeholder).toBe('+15555550199');
  });
});
