import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgencyTemplate } from '@/types/agency';
import { defaultClientProposalDesign } from './templates';

const brochure: AgencyTemplate = {
  _id: 'brochure',
  name: 'Brochure',
  engine: 'html',
  status: 'active',
  version: 1,
  schemaVersion: 1,
  audience: 'client',
  isDefault: false,
  builtinKey: 'brochure',
  createdAt: '',
  updatedAt: '',
};
const custom: AgencyTemplate = { ...brochure, _id: 'custom', builtinKey: undefined };
const internal: AgencyTemplate = {
  ...brochure,
  _id: 'internal',
  builtinKey: 'internal-summary',
  audience: 'internal',
  isDefault: true,
};

test('the client default takes precedence over a built-in and an internal default', () => {
  const clientDefault = { ...custom, isDefault: true };
  assert.equal(defaultClientProposalDesign([internal, brochure, clientDefault]), clientDefault);
});

test('proposal fallback selects the built-in client design and never selects an internal design', () => {
  assert.equal(defaultClientProposalDesign([internal, custom, brochure]), brochure);
  assert.equal(defaultClientProposalDesign([internal]), undefined);
});
