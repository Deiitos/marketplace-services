-- Schema do Marketplace Services (PostgreSQL)
-- Executado automaticamente pelo Docker na primeira subida (veja docker-compose.yml)
-- ou manualmente: psql "$DATABASE_URL" -f database/schema.sql

CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  nome          VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  senhahash     TEXT         NOT NULL,           -- hash bcrypt, nunca a senha pura
  prestador     BOOLEAN      NOT NULL DEFAULT FALSE,
  especialidade VARCHAR(80),
  cidade        VARCHAR(120),
  descricao     TEXT,
  foto          TEXT,
  linkedin      VARCHAR(255),
  instagram     VARCHAR(255),
  facebook      VARCHAR(255),
  avaliacao     NUMERIC(2,1) NOT NULL DEFAULT 0, -- média, recalculada a cada nova avaliação
  criado_em     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS avaliacoes (
  id             SERIAL PRIMARY KEY,
  usuario_id     INTEGER     NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, -- quem foi avaliado
  avaliador_id   INTEGER     NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, -- quem avaliou
  nome_avaliador VARCHAR(120),
  nota           SMALLINT    NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario     TEXT,
  data           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT avaliacao_nao_propria CHECK (usuario_id <> avaliador_id),
  CONSTRAINT uma_avaliacao_por_par UNIQUE (usuario_id, avaliador_id)
);

CREATE INDEX IF NOT EXISTS idx_usuarios_prestador ON usuarios (prestador) WHERE prestador = TRUE;
CREATE INDEX IF NOT EXISTS idx_avaliacoes_usuario ON avaliacoes (usuario_id);
