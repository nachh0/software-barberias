const MEDIOS = [
    'efectivo', 'transferencia', 'mercado_pago', 'debito', 'credito'
];

exports.medioValido = (medio) => MEDIOS.includes(medio);

// Menos de 1e10 es lo que entra en las columnas de plata
exports.montoValido = (monto, minimo) => typeof monto === 'number' &&
    monto >= minimo && monto < 1e10;
