// Plata y medios de pago, para la agenda y el balance. Usa selector.js
const pesos = new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', trailingZeroDisplay: 'stripIfInteger'
});

const MEDIOS = {
    efectivo: 'Efectivo',
    transferencia: 'Transferencia',
    mercado_pago: 'Mercado Pago',
    debito: 'Débito',
    credito: 'Crédito'
};

const DIBUJOS_MEDIOS = {
    efectivo: 'efectivo',
    transferencia: 'transferencia',
    mercado_pago: 'billetera',
    debito: 'debito',
    credito: 'debito'
};

// Sin uno elegido de antemano, para que no quede el que no era
function mostrarMedios(contenedor, nombre) {
    mostrarOpciones(contenedor, nombre, Object.entries(MEDIOS).map(
        ([valor, texto]) =>
            ({ valor, cara: [icono(DIBUJOS_MEDIOS[valor]), texto] })
    ));
}
