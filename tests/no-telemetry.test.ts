import { expect, it } from 'vitest';
import { isTelemetryDisabled } from '@copilotkit/shared';

it('runs the tests without CopilotKit usage reports, however they are started', () => {
  expect(isTelemetryDisabled()).toBe(true);
});
