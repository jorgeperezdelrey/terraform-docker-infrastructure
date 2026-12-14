-- The API is a non-superuser. Read its bootstrap secret without embedding it in the image.
\set api_password `cat /run/secrets/db-password`
CREATE ROLE board_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'api_password';
\unset api_password
GRANT USAGE, CREATE ON SCHEMA public TO board_api;
SET ROLE board_api;

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasks (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    category VARCHAR(30) NOT NULL DEFAULT 'General',
    priority VARCHAR(10) NOT NULL DEFAULT 'medium',
    CONSTRAINT tasks_status_check CHECK (status IN ('pending', 'in_progress', 'done'))
);

INSERT INTO users (username, email) VALUES
    ('Alba Vega', 'alba@example.test'),
    ('Leo Ruiz', 'leo@example.test'),
    ('Marta Gil', 'marta@example.test'),
    ('Nico Soto', 'nico@example.test')
ON CONFLICT (username) DO NOTHING;

INSERT INTO tasks (title, status, user_id, category, priority)
SELECT example.title, example.status, users.id, example.category, example.priority
FROM (VALUES
    (1, 'Configurar las copias de seguridad', 'pending', 'Marta Gil', 'Datos', 'high'),
    (2, 'Validar el despliegue en staging', 'in_progress', 'Leo Ruiz', 'CI/CD', 'medium'),
    (3, 'Crear la red interna de datos', 'done', 'Alba Vega', 'Redes', 'medium'),
    (4, 'Documentar el flujo de despliegue', 'pending', 'Nico Soto', 'CI/CD', 'medium'),
    (5, 'Optimizar la imagen de producción', 'in_progress', 'Marta Gil', 'Docker', 'high'),
    (6, 'Definir los roles de PostgreSQL', 'done', 'Nico Soto', 'Datos', 'low'),
    (7, 'Revisar permisos del contenedor', 'pending', 'Alba Vega', 'Seguridad', 'high'),
    (8, 'Medir el tiempo de respuesta de la API', 'in_progress', 'Nico Soto', 'API', 'medium'),
    (9, 'Comprobar el proxy inverso', 'done', 'Marta Gil', 'Redes', 'high'),
    (10, 'Añadir un filtro por responsable', 'done', 'Leo Ruiz', 'Frontend', 'medium'),
    (11, 'Verificar la caché de Redis', 'in_progress', 'Alba Vega', 'Datos', 'high'),
    (12, 'Automatizar las pruebas de integración', 'pending', 'Leo Ruiz', 'CI/CD', 'high')
) AS example(position, title, status, username, category, priority)
JOIN users ON users.username = example.username
ORDER BY example.position;
