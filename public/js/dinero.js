// Plata y medios de pago, para la agenda y el balance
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

// Sin uno elegido de antemano, para que no quede el que no era
function llenarMedios(lista) {
    lista.replaceChildren(new Option('Elegí el medio de pago', ''));
    for (const [valor, nombre] of Object.entries(MEDIOS)) {
        lista.append(new Option(nombre, valor));
    }
}
