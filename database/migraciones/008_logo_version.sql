-- Cambia con cada logo nuevo: el navegador guarda el que ya bajó hasta entonces
ALTER TABLE barberias
    ADD COLUMN logo_version INTEGER NOT NULL DEFAULT 0;
