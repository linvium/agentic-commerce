import { ApiRequestError, callOperation } from '@commerce/api-client';
import {
  discountSettingsUpdate,
  GIFT_CARD_SETTING_FIELDS,
  STORE_CREDIT_SETTING_FIELDS,
  type DiscountSettings,
} from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { can, dashboardContextQuery } from '../../dashboard';
import { useT, type MessageDescriptor } from '../../../shared/i18n';
import {
  SettingsField,
  SettingsForm,
  SettingsNumber,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
  inRange,
  settingsLayoutMessages,
} from '../../../shared/settings';
import { DatePicker, PageHeader, Select, useToast } from '../../../shared/ui';
import { discountSettingsQuery } from '../api/queries';
import { discountSettingsMessages as m } from '../lib/messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** The number settings with their ranges (F13 §5.19). */
const NUMBERS = {
  max_codes_per_checkout: { min: 1, max: 5 },
  voucher_reservation_ttl_minutes: { min: 5, max: 1440 },
  near_miss_max_gap_percent: { min: 1, max: 100 },
  near_miss_max_hints: { min: 0, max: 10 },
  gift_card_expiry_period_value: { min: 1, max: 3650 },
  gift_card_min_expiry_months: { min: 0, max: 120 },
  promotional_gift_card_expiry_months: { min: 1, max: 120 },
  store_credit_default_expiry_months: { min: 1, max: 120 },
  store_credit_refund_expiry_months: { min: 1, max: 120 },
} as const;
type NumberName = keyof typeof NUMBERS;
const isNumber = (name: string): name is NumberName => Object.hasOwn(NUMBERS, name);
/** Empty is an answer: no minimum, no expiry. */
const OPTIONAL: readonly NumberName[] = [
  'gift_card_min_expiry_months',
  'promotional_gift_card_expiry_months',
  'store_credit_default_expiry_months',
  'store_credit_refund_expiry_months',
];
type FlagName =
  | 'release_redemption_on_order_cancel'
  | 'keep_inactive_codes_attached'
  | 'catalogue_price_cache_enabled'
  | 'gift_cards_discountable';
type Expiry = {
  gift_card_expiry_type: DiscountSettings['gift_card_expiry_type'];
  gift_card_expiry_period_unit: NonNullable<DiscountSettings['gift_card_expiry_period_unit']>;
  gift_card_expiry_fixed_date: string;
};
type Values = Record<NumberName, string> & Record<FlagName, boolean> & Expiry;

const EXPIRY_TYPES = ['never', 'period', 'fixed_date'] as const;
const EXPIRY_UNITS = ['day', 'week', 'month', 'year'] as const;
const text = (value: number | null) => (value === null ? '' : String(value));

const valuesOf = (settings: DiscountSettings): Values => ({
  max_codes_per_checkout: String(settings.max_codes_per_checkout),
  voucher_reservation_ttl_minutes: String(settings.voucher_reservation_ttl_minutes),
  near_miss_max_gap_percent: String(settings.near_miss_max_gap_percent),
  near_miss_max_hints: String(settings.near_miss_max_hints),
  release_redemption_on_order_cancel: settings.release_redemption_on_order_cancel,
  keep_inactive_codes_attached: settings.keep_inactive_codes_attached,
  catalogue_price_cache_enabled: settings.catalogue_price_cache_enabled,
  gift_cards_discountable: settings.gift_cards_discountable,
  gift_card_expiry_type: settings.gift_card_expiry_type,
  gift_card_expiry_period_value: text(settings.gift_card_expiry_period_value),
  gift_card_expiry_period_unit: settings.gift_card_expiry_period_unit ?? 'month',
  gift_card_expiry_fixed_date: settings.gift_card_expiry_fixed_date ?? '',
  gift_card_min_expiry_months: text(settings.gift_card_min_expiry_months),
  promotional_gift_card_expiry_months: text(settings.promotional_gift_card_expiry_months),
  store_credit_default_expiry_months: text(settings.store_credit_default_expiry_months),
  store_credit_refund_expiry_months: text(settings.store_credit_refund_expiry_months),
});

/** The kind of expiry is saved with the fields that belong to it, never with those of another kind. */
const EXPIRY_FIELDS: Record<Expiry['gift_card_expiry_type'], readonly (keyof Values)[]> = {
  never: ['gift_card_expiry_type'],
  period: [
    'gift_card_expiry_type',
    'gift_card_expiry_period_value',
    'gift_card_expiry_period_unit',
  ],
  fixed_date: ['gift_card_expiry_type', 'gift_card_expiry_fixed_date'],
};

/** Only what was changed: gift card and store credit fields need permissions of their own. */
function patchOf(values: Values, dirty: readonly string[]) {
  const changed = dirty.filter((name) => !name.startsWith('gift_card_expiry_'));
  const names: readonly string[] =
    changed.length === dirty.length
      ? changed
      : [...changed, ...EXPIRY_FIELDS[values.gift_card_expiry_type]];
  return Object.fromEntries(
    Object.entries(values)
      .filter(([name]) => names.includes(name))
      .map(([name, value]) => [
        name,
        isNumber(name) ? (value === '' ? null : Number(value)) : value,
      ]),
  );
}

/** The discount settings screen (F13 §12.13): of gift cards and store credit, the expiry. */
export function DiscountSettingsPage() {
  const t = useT();
  const { show } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const { data: settings } = useSuspenseQuery(discountSettingsQuery(api, environmentId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const canWrite =
    can(dashboard.permissions, 'discounts:write') && can(dashboard.permissions, 'settings:write');
  const canWriteField = (name: keyof Values) =>
    canWrite &&
    (!(GIFT_CARD_SETTING_FIELDS as readonly string[]).includes(name) ||
      can(dashboard.permissions, 'gift_cards:write')) &&
    (!(STORE_CREDIT_SETTING_FIELDS as readonly string[]).includes(name) ||
      can(dashboard.permissions, 'store_credit:write'));
  const [problem, setProblem] = useState<string | null>(null);
  const { handleSubmit, control, formState, reset } = useForm<Values>({
    defaultValues: valuesOf(settings),
  });
  const { errors, isDirty, isSubmitting, dirtyFields } = formState;
  const expiryType = useWatch({ control, name: 'gift_card_expiry_type' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const saved = await callOperation({ ...api, environmentId }, discountSettingsUpdate, {
        ...patchOf(values, Object.keys(dirtyFields)),
        expected_version: settings.version,
      });
      reset(valuesOf(saved));
      show({ message: t(m.saved) });
      await queryClient.invalidateQueries();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.failed));
    }
  });

  const number = (
    name: NumberName,
    label: MessageDescriptor,
    help?: MessageDescriptor,
    unit?: MessageDescriptor,
  ) => (
    <Controller
      control={control}
      name={name}
      rules={{
        validate: (value) =>
          (value === '' && OPTIONAL.includes(name)) ||
          inRange(value, NUMBERS[name].min, NUMBERS[name].max),
      }}
      render={({ field, fieldState }) => (
        <SettingsNumber
          id={`discount-${name}`}
          label={t(label)}
          {...(help ? { help: t(help) } : {})}
          {...(unit ? { unit: t(unit) } : {})}
          {...NUMBERS[name]}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={!canWriteField(name)}
          invalid={fieldState.invalid}
        />
      )}
    />
  );
  const flag = (name: FlagName, label: MessageDescriptor, help: MessageDescriptor) => (
    <SettingsRow>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <SettingsSwitch
            id={`discount-${name}`}
            label={t(label)}
            help={t(help)}
            checked={field.value}
            disabled={!canWriteField(name)}
            onCheckedChange={field.onChange}
          />
        )}
      />
    </SettingsRow>
  );

  return (
    <>
      <PageHeader title={t(m.title)} />
      <SettingsForm
        dirty={isDirty}
        saving={isSubmitting}
        writable={canWrite}
        error={problem}
        errorCount={Object.keys(errors).length}
        onSubmit={() => void submit()}
        onDiscard={() => {
          reset(valuesOf(settings));
          setProblem(null);
        }}
      >
        <SettingsSection title={t(m.sections.codes)} description={t(m.sections.codesHelp)}>
          <SettingsRow columns={2}>
            {number('max_codes_per_checkout', m.maxCodes, m.maxCodesHelp)}
            {number(
              'voucher_reservation_ttl_minutes',
              m.reservationTtl,
              m.reservationTtlHelp,
              settingsLayoutMessages.minutes,
            )}
          </SettingsRow>
          {flag('keep_inactive_codes_attached', m.keepInactive, m.keepInactiveHelp)}
          {flag('release_redemption_on_order_cancel', m.releaseOnCancel, m.releaseOnCancelHelp)}
        </SettingsSection>
        <SettingsSection title={t(m.sections.hints)} description={t(m.sections.hintsHelp)}>
          <SettingsRow columns={2}>
            {number(
              'near_miss_max_gap_percent',
              m.nearMissGap,
              m.nearMissGapHelp,
              settingsLayoutMessages.percent,
            )}
            {number('near_miss_max_hints', m.nearMissHints, m.nearMissHintsHelp)}
          </SettingsRow>
        </SettingsSection>
        <SettingsSection title={t(m.sections.prices)} description={t(m.sections.pricesHelp)}>
          {flag('catalogue_price_cache_enabled', m.priceCache, m.priceCacheHelp)}
          {flag('gift_cards_discountable', m.giftCardsDiscountable, m.giftCardsDiscountableHelp)}
        </SettingsSection>
        <SettingsSection
          title={t(m.sections.giftCardExpiry)}
          description={t(m.sections.giftCardExpiryHelp)}
        >
          <SettingsRow columns={2}>
            <Controller
              control={control}
              name="gift_card_expiry_type"
              render={({ field }) => (
                <SettingsField id="discount-expiry-type" label={t(m.expiryType)}>
                  {(props) => (
                    <Select
                      {...props}
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={!canWriteField('gift_card_expiry_type')}
                      options={EXPIRY_TYPES.map((value) => ({
                        value,
                        label: t(m.expiryTypes[value]),
                      }))}
                    />
                  )}
                </SettingsField>
              )}
            />
            {expiryType === 'period' ? (
              <div className="grid grid-cols-2 gap-3">
                {number('gift_card_expiry_period_value', m.expiryPeriod)}
                <Controller
                  control={control}
                  name="gift_card_expiry_period_unit"
                  render={({ field }) => (
                    <SettingsField id="discount-expiry-unit" label={t(m.expiryUnit)}>
                      {(props) => (
                        <Select
                          {...props}
                          value={field.value}
                          onValueChange={field.onChange}
                          disabled={!canWriteField('gift_card_expiry_period_unit')}
                          options={EXPIRY_UNITS.map((value) => ({
                            value,
                            label: t(m.expiryUnits[value]),
                          }))}
                        />
                      )}
                    </SettingsField>
                  )}
                />
              </div>
            ) : null}
            {expiryType === 'fixed_date' ? (
              <Controller
                control={control}
                name="gift_card_expiry_fixed_date"
                rules={{ validate: (value) => value !== '' }}
                render={({ field, fieldState }) => (
                  <SettingsField
                    id="discount-expiry-date"
                    label={t(m.expiryDate)}
                    error={fieldState.invalid ? t(m.expiryDateRequired) : undefined}
                  >
                    {(props) => (
                      <DatePicker
                        {...props}
                        value={field.value}
                        onChange={field.onChange}
                        disabled={!canWriteField('gift_card_expiry_fixed_date')}
                      />
                    )}
                  </SettingsField>
                )}
              />
            ) : null}
          </SettingsRow>
          <SettingsRow columns={2}>
            {number(
              'gift_card_min_expiry_months',
              m.minExpiry,
              m.minExpiryHelp,
              m.expiryUnits.month,
            )}
            {number(
              'promotional_gift_card_expiry_months',
              m.promotionalExpiry,
              m.promotionalExpiryHelp,
              m.expiryUnits.month,
            )}
          </SettingsRow>
        </SettingsSection>
        <SettingsSection
          title={t(m.sections.creditExpiry)}
          description={t(m.sections.creditExpiryHelp)}
        >
          <SettingsRow columns={2}>
            {number(
              'store_credit_default_expiry_months',
              m.creditExpiry,
              m.creditExpiryHelp,
              m.expiryUnits.month,
            )}
            {number(
              'store_credit_refund_expiry_months',
              m.refundCreditExpiry,
              m.refundCreditExpiryHelp,
              m.expiryUnits.month,
            )}
          </SettingsRow>
        </SettingsSection>
      </SettingsForm>
    </>
  );
}
