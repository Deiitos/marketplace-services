import express from "express";
import cors from "cors";
import bcrypt from "bcrypt";
import { rateLimit } from "express-rate-limit";
import { assinarToken, exigirLogin } from "./auth.js";

const CUSTO_BCRYPT = 10;
// Hash falso usado quando o e-mail não existe: faz o login levar o mesmo tempo
// com e sem usuário, para ninguém descobrir quais e-mails estão cadastrados.
const HASH_FALSO = bcrypt.hashSync("senha-falsa-para-igualar-tempo", CUSTO_BCRYPT);

// Colunas que podem ser vistas por qualquer pessoa. NUNCA inclui senhahash nem email.
const COLUNAS_PUBLICAS =
  "id, nome, cidade, especialidade, descricao, foto, linkedin, instagram, facebook, avaliacao, prestador";

// Campos que o próprio usuário pode editar no perfil (lista de permitidos).
const CAMPOS_EDITAVEIS = [
  "nome",
  "cidade",
  "especialidade",
  "descricao",
  "foto",
  "linkedin",
  "instagram",
  "facebook",
];

const LIMITE_FOTO = 2_000_000; // ~2 MB em texto (a foto é guardada como data URL)
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publico(linha) {
  return { ...linha, avaliacao: Number(linha.avaliacao ?? 0) };
}

function textoOuNulo(valor, max) {
  if (valor === undefined || valor === null) return null;
  const texto = String(valor).trim();
  if (texto === "") return null;
  return texto.slice(0, max);
}

// Aceita só links http(s). Bloqueia "javascript:..." que executaria código ao clicar.
function linkValido(valor) {
  if (valor === null) return true;
  try {
    const url = new URL(valor);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function fotoValida(valor) {
  if (valor === null) return true;
  if (valor.length > LIMITE_FOTO) return false;
  return /^data:image\/(png|jpe?g|webp|gif);base64,/.test(valor) || linkValido(valor);
}

function idValido(texto) {
  const n = Number(texto);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function criarApp(pool, { limitarTentativas = true } = {}) {
  const app = express();
  app.disable("x-powered-by");

  const origens = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(cors({ origin: origens }));
  app.use(express.json({ limit: "3mb" }));

  // Limita tentativas de login/cadastro por IP (freia força bruta).
  const limitador = limitarTentativas
    ? rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: "Muitas tentativas. Aguarde alguns minutos." },
      })
    : (_req, _res, next) => next();

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  // --------------------------
  // Cadastro de usuário
  // --------------------------
  app.post("/api/usuarios", limitador, async (req, res) => {
    const { nome, email, senha, prestador, especialidade, cidade } = req.body ?? {};

    if (!nome || !email || !senha) {
      return res.status(400).json({ error: "Dados insuficientes para cadastro" });
    }
    if (!EMAIL_REGEX.test(String(email))) {
      return res.status(400).json({ error: "E-mail inválido" });
    }
    if (typeof senha !== "string" || senha.length < 8) {
      return res.status(400).json({ error: "A senha precisa ter pelo menos 8 caracteres" });
    }
    if (senha.length > 72) {
      // bcrypt só considera os 72 primeiros bytes
      return res.status(400).json({ error: "A senha pode ter no máximo 72 caracteres" });
    }

    try {
      const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT);
      const result = await pool.query(
        `INSERT INTO usuarios (nome, email, senhahash, prestador, especialidade, cidade)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${COLUNAS_PUBLICAS}`,
        [
          String(nome).trim().slice(0, 120),
          String(email).trim().toLowerCase(),
          senhaHash,
          prestador === true,
          textoOuNulo(especialidade, 80),
          textoOuNulo(cidade, 120),
        ]
      );
      res.status(201).json(publico(result.rows[0]));
    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({ error: "Este e-mail já está cadastrado" });
      }
      console.error("Erro ao criar usuário:", error);
      res.status(500).json({ error: "Erro ao criar usuário" });
    }
  });

  // --------------------------
  // Login: devolve um token + dados públicos (sem senha)
  // --------------------------
  app.post("/api/login", limitador, async (req, res) => {
    const { email, senha } = req.body ?? {};

    if (!email || !senha || typeof senha !== "string") {
      return res.status(400).json({ error: "Email e senha são obrigatórios" });
    }

    try {
      const result = await pool.query(
        `SELECT ${COLUNAS_PUBLICAS}, email, senhahash FROM usuarios WHERE email = $1`,
        [String(email).trim().toLowerCase()]
      );
      const linha = result.rows[0];
      const senhaOk = await bcrypt.compare(senha, linha ? linha.senhahash : HASH_FALSO);

      if (!linha || !senhaOk) {
        return res.status(401).json({ message: "Email ou senha inválidos", error: "Email ou senha inválidos" });
      }

      const { senhahash: _descartado, ...usuario } = linha;
      res.json({ token: assinarToken(usuario), usuario: publico(usuario) });
    } catch (error) {
      console.error("Erro ao realizar login:", error);
      res.status(500).json({ message: "Erro interno ao realizar login", error: "Erro interno ao realizar login" });
    }
  });

  // --------------------------
  // Listar prestadores (público)
  // --------------------------
  app.get("/api/prestadores", async (req, res) => {
    const { nome, cidade, especialidade, avaliacao } = req.query;
    const escapar = (t) => String(t).trim().replace(/[\\%_]/g, "\\$&");
    const vazio = (v) => v === undefined || String(v).trim() === "";
    const minimo = vazio(avaliacao) ? null : Number(avaliacao);

    if (minimo !== null && !Number.isFinite(minimo)) {
      return res.status(400).json({ error: "Filtro de avaliação inválido" });
    }

    try {
      const result = await pool.query(
        `SELECT ${COLUNAS_PUBLICAS}
         FROM usuarios
         WHERE prestador = true
           AND ($1::VARCHAR IS NULL OR nome ILIKE '%' || $1::VARCHAR || '%')
           AND ($2::VARCHAR IS NULL OR cidade ILIKE '%' || $2::VARCHAR || '%')
           AND ($3::VARCHAR IS NULL OR especialidade = $3::VARCHAR)
           AND ($4::REAL IS NULL OR avaliacao >= $4::REAL)
         ORDER BY avaliacao DESC, nome ASC`,
        [
          vazio(nome) ? null : escapar(nome),
          vazio(cidade) ? null : escapar(cidade),
          vazio(especialidade) ? null : String(especialidade).trim(),
          minimo,
        ]
      );
      res.json(result.rows.map(publico));
    } catch (error) {
      console.error("Erro ao buscar prestadores:", error);
      res.status(500).json({ error: "Erro ao buscar prestadores" });
    }
  });

  // --------------------------
  // Perfil público de um usuário
  // --------------------------
  app.get("/api/usuario/:id", async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });

    try {
      const result = await pool.query(`SELECT ${COLUNAS_PUBLICAS} FROM usuarios WHERE id = $1`, [id]);
      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Usuário não encontrado" });
      }
      res.json(publico(result.rows[0]));
    } catch (error) {
      console.error("Erro ao buscar usuário:", error);
      res.status(500).json({ error: "Erro ao buscar usuário" });
    }
  });

  // --------------------------
  // Atualizar perfil (só o próprio dono)
  // --------------------------
  app.put("/api/usuario/:id", exigirLogin, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });
    if (id !== req.user.id) {
      return res.status(403).json({ error: "Você só pode editar o seu próprio perfil" });
    }

    const corpo = req.body ?? {};
    const sets = [];
    const valores = [];

    for (const campo of CAMPOS_EDITAVEIS) {
      if (!(campo in corpo)) continue;
      const limite = campo === "descricao" ? 2000 : campo === "foto" ? LIMITE_FOTO : 255;
      const valor = textoOuNulo(corpo[campo], limite);

      if (campo === "nome" && !valor) {
        return res.status(400).json({ error: "O nome não pode ficar vazio" });
      }
      if (["linkedin", "instagram", "facebook"].includes(campo) && !linkValido(valor)) {
        return res.status(400).json({ error: `Link inválido em ${campo}. Use http:// ou https://` });
      }
      if (campo === "foto" && !fotoValida(valor)) {
        return res.status(400).json({ error: "Foto inválida ou grande demais" });
      }
      valores.push(valor);
      sets.push(`${campo} = $${valores.length}`);
    }

    if (sets.length === 0) {
      return res.status(400).json({ error: "Nenhum campo para atualizar" });
    }

    try {
      valores.push(id);
      const result = await pool.query(
        `UPDATE usuarios SET ${sets.join(", ")} WHERE id = $${valores.length} RETURNING ${COLUNAS_PUBLICAS}`,
        valores
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Usuário não encontrado para atualizar" });
      }
      res.json(publico(result.rows[0]));
    } catch (error) {
      console.error("Erro ao atualizar perfil:", error);
      res.status(500).json({ error: "Erro ao atualizar perfil" });
    }
  });

  // --------------------------
  // Nova avaliação (quem avalia vem do token, não do corpo da requisição)
  // --------------------------
  app.post("/api/avaliacoes", exigirLogin, async (req, res) => {
    const usuarioId = idValido(req.body?.usuario_id);
    const nota = Number(req.body?.nota);
    const comentario = textoOuNulo(req.body?.comentario, 1000);

    if (!usuarioId || !Number.isInteger(nota) || nota < 1 || nota > 5) {
      return res.status(400).json({ error: "Informe o prestador e uma nota inteira de 1 a 5" });
    }
    if (usuarioId === req.user.id) {
      return res.status(400).json({ error: "Você não pode avaliar a si mesmo" });
    }

    const cliente = await pool.connect();
    try {
      const alvo = await cliente.query("SELECT id FROM usuarios WHERE id = $1 AND prestador = true", [usuarioId]);
      if (alvo.rows.length === 0) {
        return res.status(404).json({ error: "Prestador não encontrado" });
      }

      // Tudo ou nada: inserir a avaliação e atualizar a média na mesma transação.
      await cliente.query("BEGIN");
      const autor = await cliente.query("SELECT nome FROM usuarios WHERE id = $1", [req.user.id]);
      const inserida = await cliente.query(
        `INSERT INTO avaliacoes (usuario_id, avaliador_id, nome_avaliador, nota, comentario)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, usuario_id, nome_avaliador, nota, comentario, data`,
        [usuarioId, req.user.id, autor.rows[0]?.nome || "Anônimo", nota, comentario]
      );
      const media = await cliente.query(
        `UPDATE usuarios
         SET avaliacao = (SELECT ROUND(AVG(nota), 1) FROM avaliacoes WHERE usuario_id = $1)
         WHERE id = $1
         RETURNING avaliacao`,
        [usuarioId]
      );
      await cliente.query("COMMIT");

      res.status(201).json({ ...inserida.rows[0], novaMedia: Number(media.rows[0].avaliacao) });
    } catch (error) {
      await cliente.query("ROLLBACK").catch(() => {});
      if (error.code === "23505") {
        return res.status(409).json({ error: "Você já avaliou este prestador" });
      }
      console.error("Erro ao salvar avaliação:", error);
      res.status(500).json({ error: "Erro ao salvar avaliação" });
    } finally {
      cliente.release();
    }
  });

  // --------------------------
  // Avaliações de um usuário (público)
  // --------------------------
  app.get("/api/usuarios/:id/avaliacoes", async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });

    try {
      const result = await pool.query(
        `SELECT id, usuario_id, nome_avaliador, nota, comentario, data
         FROM avaliacoes WHERE usuario_id = $1 ORDER BY data DESC`,
        [id]
      );
      res.json(result.rows);
    } catch (error) {
      console.error("Erro ao buscar avaliações:", error);
      res.status(500).json({ error: "Erro ao buscar avaliações" });
    }
  });

  // --------------------------
  // Média de avaliações
  // --------------------------
  app.get("/api/usuarios/:id/avaliacoes/media", async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });

    try {
      const result = await pool.query(
        "SELECT COALESCE(ROUND(AVG(nota), 1), 0) AS media FROM avaliacoes WHERE usuario_id = $1",
        [id]
      );
      res.json({ media: Number(result.rows[0].media) });
    } catch (error) {
      console.error("Erro ao buscar média:", error);
      res.status(500).json({ error: "Erro ao buscar média" });
    }
  });

  // JSON quebrado ou grande demais vira resposta clara em vez de erro 500 com detalhes
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Dados grandes demais" });
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "JSON inválido" });
    console.error(err);
    res.status(500).json({ error: "Erro interno" });
  });

  return app;
}
