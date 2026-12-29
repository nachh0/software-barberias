# Software para barberías

## Configuración

Crear un archivo `.env` (en Render, las mismas variables van en *Environment*):

```
DATABASE_URL=postgresql://...
SESSION_SECRET=un texto largo y al azar
```

Después, `npm install` y `npm start`. Al iniciar, el servidor aplica solo los
cambios pendientes de `database/migraciones`. Para cambiar la base, agregar un
archivo nuevo numerado; no editar los que ya se aplicaron.

## Barberías y claves mensuales

- `npm run clave` genera una clave que sirve una vez y activa un mes.
- El dueño crea su barbería con esa clave en `/registro.html`.
- Cuando vence, se bloquean el panel y las reservas hasta que el dueño ingresa
  una clave nueva en *Mi barbería*.
- `npm run contrasena -- usuario` genera una contraseña nueva para un dueño que
  la olvidó.

## Pruebas

`npm test`. Las de `test/barberias.test.js` necesitan además una base PostgreSQL
aparte, porque **borran todo su contenido**; sin ella se saltean:

```
TEST_DATABASE_URL=postgresql://... npm test
```
