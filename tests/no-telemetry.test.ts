import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { isTelemetryDisabled } from '@copilotkit/shared';

it('runs the tests without CopilotKit usage reports, however they are started', () => {
  expect(isTelemetryDisabled()).toBe(true);
});

it('keeps the install counter of a dependency off', () => {
  // @scarf/scarf comes with CopilotKit and reports `npm ci`, unless the root package.json says no.
  const { scarfSettings } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(scarfSettings).toEqual({ enabled: false });
});
