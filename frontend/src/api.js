// Ponto único de comunicação com o backend.
// Todas as páginas importam daqui, em vez de repetir a URL e os cabeçalhos.

export const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "");

const CHAVE_TOKEN = "token";
const CHAVE_USUARIO = "usuario";

export function salvarSessao({ token, usuario }) {
  localStorage.setItem(CHAVE_TOKEN, token);
  localStorage.setItem(CHAVE_USUARIO, JSON.stringify(usuario));
}

export function limparSessao() {
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_USUARIO);
}

export function lerSessao() {
  try {
    const token = localStorage.getItem(CHAVE_TOKEN);
    const usuario = JSON.parse(localStorage.getItem(CHAVE_USUARIO));
    return token && usuario ? { token, usuario } : null;
  } catch {
    return null;
  }
}

// fetch que já envia o token (se houver) e converte JSON.
// Se o servidor responder 401 estando logado, avisa o App para fazer logout.
export async function apiFetch(caminho, { metodo = "GET", corpo } = {}) {
  const sessao = lerSessao();
  const res = await fetch(`${API_BASE_URL}${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}),
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });

  let dados = null;
  try {
    dados = await res.json();
  } catch {
    // resposta sem corpo
  }

  if (res.status === 401 && sessao) {
    window.dispatchEvent(new Event("sessao-expirada"));
  }
  return { ok: res.ok, status: res.status, dados };
}
