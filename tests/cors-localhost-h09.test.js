import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('H-09 CORS localhost solo fuera de producción', () => {
  it('los orígenes localhost están condicionados por NODE_ENV', () => {
    const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
    expect(src).toContain("process.env.NODE_ENV === 'production'");
    expect(src).toContain("http://localhost:5173");
    expect(src).toContain("http://localhost:3000");
    expect(src).toMatch(/NODE_ENV\s*===\s*'production'\s*\?\s*\[\]/);
  });
});
