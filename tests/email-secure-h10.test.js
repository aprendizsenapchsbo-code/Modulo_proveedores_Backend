import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('H-10 EMAIL_SECURE se interpreta como boolean real', () => {
  it('no usa OR string que vuelve truthy el valor "false"', () => {
    const src = readFileSync(new URL('../services/emailService.js', import.meta.url), 'utf8');
    expect(src).not.toContain("process.env.EMAIL_SECURE || 'true'");
    expect(src).toContain("process.env.EMAIL_SECURE === 'true'");
  });
});
