require('dotenv').config();

const express = require('express');
const path = require('path');
const pool = require('./config/db');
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

// Iniciar el servidor
app.use('/api/clientes', clientesRoutes);
app.use('/api/barberos', barberosRoutes);
app.use('/api/servicios', serviciosRoutes);

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor activo en el puerto ${PORT}`);
});
