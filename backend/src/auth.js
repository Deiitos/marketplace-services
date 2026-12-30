import jwt from "jsonwebtoken";

const EXPIRA_EM = process.env.JWT_EXPIRES_IN || "7d";

function segredo() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error("JWT_SECRET ausente ou curto demais (use pelo menos 16 caracteres).");
  }
  return s;
}

export function assinarToken(usuario) {
  return jwt.sign({ sub: usuario.id, nome: usuario.nome }, segredo(), { expiresIn: EXPIRA_EM });
}

// Exige "Authorization: Bearer <token>" e preenche req.user = { id, nome }
export function exigirLogin(req, res, next) {
  const cabecalho = req.headers.authorization || "";
  const [tipo, token] = cabecalho.split(" ");
  if (tipo !== "Bearer" || !token) {
    return res.status(401).json({ error: "Login necessário" });
  }
  try {
    const dados = jwt.verify(token, segredo());
    req.user = { id: Number(dados.sub), nome: dados.nome };
    next();
  } catch {
    return res.status(401).json({ error: "Sessão inválida ou expirada. Entre novamente." });
  }
}
