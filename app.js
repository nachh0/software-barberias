require('dotenv').config();

const express = require('express');
const path = require('path');
const pool = require('./config/db');
const migrar = require('./database/migrar');
const clientesRoutes = require('./routes/clientes');
const barberosRoutes = require('./routes/barberos');
const horariosRoutes = require('./routes/horarios');
const serviciosRoutes = require('./routes/servicios');
const turnosRoutes = require('./routes/turnos');
const bloqueosRoutes = require('./routes/bloqueos');
const plantillasRoutes = require('./routes/plantillas');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const authRoutes = require('./routes/auth');
const usuariosRoutes = require('./routes/usuarios');
const barberiaRoutes = require('./routes/barberia');
const balanceRoutes = require('./routes/balance');

const app = express();
const PORT = process.env.PORT || 3000;


// Permitir recibir datos JSON
app.use(express.json());

// Permitir recibir datos de formularios
app.use(express.urlencoded({ extended: true }));

// Render recibe HTTPS en su proxy; sin esto la cookie no se marca como segura
app.set('trust proxy', 1);

// Configurar la sesión
app.use(session({
    name: 'barberia.sid',
    store: new PgSession({ pool }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        sameSite: 'lax',
        secure: 'auto',
        maxAge: 30 * 24 * 60 * 60 * 1000 // 30 días
    }
}));

// La letra no cambia: el navegador la guarda y no vuelve a pedirla
app.use('/fonts', express.static(path.join(__dirname, 'public/fonts'), {
    maxAge: '365d', immutable: true
}));

// Páginas del panel, con su menú
app.use(require('./routes/paginas'));

// Servir los archivos de la interfaz
app.use(express.static(path.join(__dirname, 'public')));

// Generador del código QR, para el panel del dueño
app.get('/js/qrcode.js', (req, res) => {
    res.sendFile(require.resolve('qrcode-generator'));
});

// Link de reservas de cada barbería: /reservas/su-nombre
app.get('/reservas/:slug', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/reservas/index.html'));
});

// Ruta para comprobar la conexión a la base de datos
app.get('/api/estado', async (req, res) => {
    try {
        const resultado = await pool.query(
            'SELECT NOW() AS fecha'
        );

        res.json({
            servidor: 'activo',
            baseDatos: 'conectada',
            fecha: resultado.rows[0].fecha
        });
    } catch (error) {
        console.error('Error de base de datos:', error.message);

        res.status(500).json({
            servidor: 'activo',
            baseDatos: 'desconectada'
        });
    }
});

app.use('/api/clientes', clientesRoutes);
app.use('/api/barberos', barberosRoutes);
app.use('/api/horarios', horariosRoutes);
app.use('/api/bloqueos', bloqueosRoutes);
app.use('/api/plantillas', plantillasRoutes);
app.use('/api/servicios', serviciosRoutes);
app.use('/api/turnos', turnosRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/barberia', barberiaRoutes);
app.use('/api/balance', balanceRoutes);

// Responder los errores no previstos en JSON y sin detalles internos
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error.type === 'entity.too.large') {
        return res.status(413).json({
            error: 'El archivo es muy grande (máximo 1 MB)'
        });
    }

    if (error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({ error: 'Pedido inválido' });
    }

    console.error(error);
    res.status(500).json({ error: 'Ocurrió un error. Probá de nuevo.' });
});

// Iniciar el servidor
async function iniciar() {
    if (!process.env.SESSION_SECRET) {
        throw new Error('falta la variable de entorno SESSION_SECRET');
    }

    await migrar();

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`Servidor activo en el puerto ${PORT}`);
    });
}

if (require.main === module) {
    iniciar().catch((error) => {
        console.error('No se pudo iniciar el servidor:', error.message);
        process.exit(1);
    });
}

module.exports = app;

