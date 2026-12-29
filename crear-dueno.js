// Crea un usuario dueño: npm run crear-dueno
const readline = require('readline/promises');
const { Writable } = require('stream');
const bcrypt = require('bcrypt');
const pool = require('./config/db');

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

    // bcrypt ignora lo que pase de 72 bytes
    if (password.length < 10 || Buffer.byteLength(password) > 72) {
        throw new Error('La contraseña debe tener entre 10 y 72 caracteres');
    }

    await pool.query(
        `INSERT INTO usuarios (nombre_usuario, password_hash, rol)
         VALUES ($1, $2, 'dueno')`,
        [usuario, await bcrypt.hash(password, 12)]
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
