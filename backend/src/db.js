import pkg from "pg";

const { Pool } = pkg;

// SSL só é ligado quando DATABASE_SSL=true (ex.: banco gerenciado na nuvem).
// Localmente, com Docker, fica desligado.
export function criarPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL não definida. Copie .env.example para backend/.env e preencha.");
  }
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
  });
}
