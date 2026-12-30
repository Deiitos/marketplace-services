import dotenv from "dotenv";
import { criarPool } from "./src/db.js";
import { criarApp } from "./src/app.js";

dotenv.config();

// Falha cedo e com mensagem clara se faltar configuração
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error("❌ Defina JWT_SECRET (mínimo 16 caracteres) no arquivo backend/.env");
  process.exit(1);
}

const pool = criarPool();

pool
  .connect()
  .then((c) => {
    c.release();
    console.log("✅ Conectado ao banco de dados PostgreSQL");
  })
  .catch((err) => console.error("❌ Erro ao conectar ao banco:", err.message));

const PORT = process.env.PORT || 5000;
criarApp(pool).listen(PORT, () => {
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
});
