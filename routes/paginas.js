const express = require('express');
const fs = require('fs/promises');
const path = require('path');

const router = express.Router();
const publica = path.join(__dirname, '../public');
const menu = path.join(__dirname, '../vistas/menu.html');

// Páginas del panel del dueño. El menú se escribe una sola vez, en
// vistas/menu.html, y acá se marca la sección abierta
const PAGINAS = {
    '/': 'index.html',
    '/admin/': 'admin/index.html',
    ...Object.fromEntries(
        ['balance', 'barberia', 'barberos', 'horarios', 'servicios']
            .map((nombre) => [`/admin/${nombre}.html`, `admin/${nombre}.html`])
    )
};

// Los archivos con el menú sin poner no se sirven sueltos
router.get('/index.html', (req, res) => res.redirect('/'));
router.get('/admin/index.html', (req, res) => res.redirect('/admin/'));

router.use(async (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) ||
        !Object.hasOwn(PAGINAS, req.path)) return next();

    const [pagina, secciones] = await Promise.all([
        fs.readFile(path.join(publica, PAGINAS[req.path]), 'utf8'),
        fs.readFile(menu, 'utf8')
    ]);
    const enlace = `href="${req.path}"`;

    res.set('Cache-Control', 'public, max-age=0');
    res.type('html').send(pagina.replace('<!-- menu -->',
        () => secciones.replace(enlace, `${enlace} aria-current="page"`)));
});

module.exports = router;
