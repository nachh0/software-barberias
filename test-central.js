const centralPool = require("./config/centralDb");

async function probarConexion() {
  try {
    const resultado = await centralPool.query(
      "SELECT current_database() AS base_datos, NOW() AS fecha"
    );

    console.log("Conexión a la base central exitosa");
    console.log("Base de datos:", resultado.rows[0].base_datos);
    console.log("Fecha:", resultado.rows[0].fecha);
  } catch (error) {
    console.error("Error de conexión:", error.message);
  } finally {
    await centralPool.end();
  }
}

probarConexion();