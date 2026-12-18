export const RESPONSABILIDADES_TRIBUTARIAS_RUT_VALIDAS = new Set([
    '01','02','03','04','05','06','07','08','09','10',
    '13','14','15','16','17','18','19','20','21','22','23','26',
    '32','33','36','39','41','42','45','46','47','48','49','50',
    '51','52','53','54','55','56','58','59','60','61','62','63','64','65','66'
]);

export function normalizarResponsabilidadesTributariasRUT(valor) {
    if (valor === undefined || valor === null || valor === '') {
        return {
            ok: true,
            value: null,
            codigos: []
        }
    }

    const lista = Array.isArray(valor)
        ? valor
        : String(valor).split(',');

    const codigos = [...new Set(
        lista
            .map(v => String(v ?? '').trim())
            .filter(Boolean)
    )];

    const invalidos = codigos.filter(c => !RESPONSABILIDADES_TRIBUTARIAS_RUT_VALIDAS.has(c));
    if (invalidos.length > 0) {
        return {
            ok: false,
            msg: `Responsabilidades tributarias RUT inválidas: ${invalidos.join(', ')}`
        };
    }

    return {
        ok: true,
        codigos,
        value: codigos.join(', ')
    }
}