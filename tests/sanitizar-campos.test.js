import { describe, it, expect } from 'vitest';
import { sanitizarTextoGeneral, sanitizarDireccion, sanitizarNumero, sanitizarCorreo } from '../utils/sanitizarCampos.js';

describe('sanitización de campos', () => {
  it('conserva ñ y limpia tildes/caracteres especiales', () => {
    expect(sanitizarTextoGeneral('Andrés Peña, S.A.S.')).toBe('Andres Peña S A S');
    expect(sanitizarTextoGeneral('NIÑO/ÑANDÚ (2026)')).toBe('NIÑO ÑANDU 2026');
  });

  it('dirección conserva # y -', () => {
    expect(sanitizarDireccion('Cra. 15 # 4-20, Bogotá')).toBe('Cra 15 # 4-20 Bogota');
  });

  it('correo limpia y normaliza', () => {
    expect(sanitizarCorreo('  José.Pérez@Correo.COM  ')).toBe('jose.perez@correo.com');
  });

  it('número deja solo dígitos', () => {
    expect(sanitizarNumero('NIT 900.123-4')).toBe('9001234');
  });
});
