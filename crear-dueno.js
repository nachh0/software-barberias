// Crea un usuario dueño: npm run crear-dueno
const readline = require('readline/promises');
const { Writable } = require('stream');
const pool = require('./config/db');
const {
    ERROR_PASSWORD, passwordValida, hashear
} = require('./utils/password');

let oculto = false;

const rl = readline.createInterface({
    input: process.stdin,
    output: new Writable({
        write(texto, _, listo) {
            if (!oculto) process.stdout.write(texto);
            listo();
        }
    }),
    terminal: true
});

async function preguntarOculto(texto) {
    process.stdout.write(texto);
    oculto = true;
    const respuesta = await rl.question('');
    oculto = false;
    process.stdout.write('\n');
    return respuesta;
}

async function crearDueno() {
    const usuario = (await rl.question('Usuario: ')).trim();
    const password = await preguntarOculto('Contraseña (no se muestra): ');
    const repetida = await preguntarOculto('Repetila: ');

    if (!usuario) throw new Error('El usuario es obligatorio');
    if (password !== repetida) throw new Error('Las contraseñas no coinciden');

    if (!passwordValida(password)) throw new Error(ERROR_PASSWORD);

    await pool.query(
        `INSERT INTO usuarios (nombre_usuario, password_hash, rol)
         VALUES ($1, $2, 'dueno')`,
        [usuario, await hashear(password)]
    );

    console.log(`Dueño "${usuario}" creado`);
}

crearDueno()
    .catch((error) => {
        console.error(
            error.code === '23505' ? 'Ese usuario ya existe' : error.message
        );
        process.exitCode = 1;
    })
    .finally(() => {
        rl.close();
        return pool.end();
    });
