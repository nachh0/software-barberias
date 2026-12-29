require('dotenv').config();

const express = require('express');
const path = require('path');
const pool = require('./config/db');
const migrar = require('./database/migrar');
const { requiereDueno, requiereClaveVigente } = require('./middleware/sesion');
const cuentaRoutes = require('./routes/cuenta');
const barberiaRoutes = require('./routes/barberia');
const clientesRoutes = require('./routes/clientes');
const barberosRoutes = require('./routes/barberos');
const serviciosRoutes = require('./routes/servicios');

const app = express();
const PORT = process.env.PORT || 3000;

// Permitir recibir datos JSON
app.use(express.json());

// Permitir recibir datos de formularios
app.use(express.urlencoded({ extended: true }));

// Servir los archivos de la interfaz
app.use(express.static(path.join(__dirname, 'public')));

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

app.use('/api/cuenta', cuentaRoutes);

// Todo lo demás exige dueño con sesión iniciada y clave mensual vigente
const soloDueno = [requiereDueno, requiereClaveVigente];

app.use('/api/barberia', soloDueno, barberiaRoutes);
app.use('/api/clientes', soloDueno, clientesRoutes);
app.use('/api/barberos', soloDueno, barberosRoutes);
app.use('/api/servicios', soloDueno, serviciosRoutes);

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
