import { definePatchConfig } from 'wisen-ngformpatch';

/** Use it for every form that edits a customer: `trackForm(form, customerPatchConfig)`. */
export const customerPatchConfig = definePatchConfig({
  exclude: ['/id', '/createdAt', '/updatedAt'],
  fields: {
    '/email': { normalize: (value: string) => value.trim().toLowerCase() },
    '/dateOfBirth': {
      normalize: (value: Date | null) => value?.toISOString().slice(0, 10) ?? null,
      restore: (value: string | null) => (value === null ? null : new Date(value)),
    },
    '/creditLimit': { equal: (previous: number, current: number) => Math.abs(previous - current) < 0.01 },
    '/address/location': { atomic: true }, // the backend replaces the location, it does not merge it
  },
  arrays: { '/addresses': { strategy: 'keyed', key: 'id' } },
});
