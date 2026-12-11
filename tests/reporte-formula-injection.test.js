import { describe, it, expect } from 'vitest';
import { neutralizarFormulaExcel } from '../utils/reporteVariablesAuditoria.js';

describe('H-05 neutralización de fórmulas en Excel', () => {
  it('prefija con comilla valores que empiezan con = + - @ tab o retorno', () => {
    expect(neutralizarFormulaExcel('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(neutralizarFormulaExcel('+cmd')).toBe("'+cmd");
    expect(neutralizarFormulaExcel('-1+1')).toBe("'-1+1");
    expect(neutralizarFormulaExcel('@foo')).toBe("'@foo");
    expect(neutralizarFormulaExcel('\t=1')).toBe("'\t=1");
    expect(neutralizarFormulaExcel('\r=1')).toBe("'\r=1");
  });

  it('no altera valores normales', () => {
    expect(neutralizarFormulaExcel('Proveedor SAS')).toBe('Proveedor SAS');
    expect(neutralizarFormulaExcel('123')).toBe('123');
    expect(neutralizarFormulaExcel('')).toBe('');
  });
});
