// Testes de integração: usam um Postgres REAL (não simulado).
// Rodar:  TEST_DATABASE_URL=postgres://usuario:senha@localhost:5432/marketplace_test npm test
// O banco de teste precisa ter o schema aplicado (database/schema.sql).
// ATENÇÃO: as tabelas são esvaziadas a cada execução. Nunca aponte para um banco com dados reais.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pkg from "pg";
import { criarApp } from "../src/app.js";

const URL_TESTE = process.env.TEST_DATABASE_URL;
const opcoes = { skip: URL_TESTE ? false : "defina TEST_DATABASE_URL para rodar" };

process.env.JWT_SECRET = "segredo-de-teste-com-mais-de-16-chars";

let pool;
let servidor;
let base;

async function api(metodo, caminho, corpo, token) {
  const res = await fetch(base + caminho, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* sem corpo */
  }
  return { status: res.status, json };
}

async function criarEntrar(nome, email, prestador = false) {
  await api("POST", "/api/usuarios", { nome, email, senha: "senha-forte-123", prestador, cidade: "Porto Alegre", especialidade: "Eletricista" });
  const { json } = await api("POST", "/api/login", { email, senha: "senha-forte-123" });
  return { token: json.token, id: json.usuario.id };
}

before(async () => {
  if (!URL_TESTE) return;
  pool = new pkg.Pool({ connectionString: URL_TESTE });
  servidor = criarApp(pool, { limitarTentativas: false }).listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  if (servidor) servidor.close();
  if (pool) await pool.end();
});

beforeEach(async () => {
  if (pool) await pool.query("TRUNCATE avaliacoes, usuarios RESTART IDENTITY CASCADE");
});

test("cadastro guarda hash bcrypt e não devolve senha", opcoes, async () => {
  const r = await api("POST", "/api/usuarios", { nome: "Ana", email: "Ana@Teste.com", senha: "senha-forte-123" });
  assert.equal(r.status, 201);
  assert.equal(r.json.senhahash, undefined);
  assert.equal(r.json.senha, undefined);

  const { rows } = await pool.query("SELECT email, senhahash FROM usuarios");
  assert.equal(rows[0].email, "ana@teste.com"); // e-mail normalizado
  assert.match(rows[0].senhahash, /^\$2[aby]\$/); // formato bcrypt
  assert.notEqual(rows[0].senhahash, "senha-forte-123");
});

test("cadastro rejeita senha curta, e-mail ruim e e-mail repetido", opcoes, async () => {
  assert.equal((await api("POST", "/api/usuarios", { nome: "A", email: "a@a.com", senha: "123" })).status, 400);
  assert.equal((await api("POST", "/api/usuarios", { nome: "A", email: "nao-e-email", senha: "senha-forte-123" })).status, 400);
  assert.equal((await api("POST", "/api/usuarios", { nome: "A", email: "a@a.com", senha: "senha-forte-123" })).status, 201);
  assert.equal((await api("POST", "/api/usuarios", { nome: "B", email: "A@a.com", senha: "senha-forte-123" })).status, 409);
});

test("login devolve token e dados sem senha; senha errada dá 401", opcoes, async () => {
  await api("POST", "/api/usuarios", { nome: "Ana", email: "ana@teste.com", senha: "senha-forte-123" });

  const ok = await api("POST", "/api/login", { email: "ana@teste.com", senha: "senha-forte-123" });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.token);
  assert.equal(ok.json.usuario.nome, "Ana");
  assert.equal(ok.json.usuario.senhahash, undefined);

  assert.equal((await api("POST", "/api/login", { email: "ana@teste.com", senha: "errada-errada" })).status, 401);
  assert.equal((await api("POST", "/api/login", { email: "nao@existe.com", senha: "qualquer-coisa" })).status, 401);
});

test("listagem e perfil público não vazam senha nem e-mail", opcoes, async () => {
  const { id } = await criarEntrar("João", "joao@teste.com", true);

  const lista = await api("GET", "/api/prestadores");
  assert.equal(lista.status, 200);
  assert.equal(lista.json.length, 1);
  for (const chave of ["senhahash", "senha", "email"]) assert.equal(lista.json[0][chave], undefined);

  const perfil = await api("GET", `/api/usuario/${id}`);
  assert.equal(perfil.status, 200);
  for (const chave of ["senhahash", "senha", "email"]) assert.equal(perfil.json[chave], undefined);
});

test("filtros de prestadores funcionam e tratam % como texto", opcoes, async () => {
  await criarEntrar("João Eletro", "j@t.com", true);
  await criarEntrar("Maria", "m@t.com", false); // cliente, não aparece
  assert.equal((await api("GET", "/api/prestadores?nome=joão")).json.length, 1);
  assert.equal((await api("GET", "/api/prestadores?nome=zzz")).json.length, 0);
  assert.equal((await api("GET", "/api/prestadores?nome=%25")).json.length, 0); // "%" literal não casa tudo
  assert.equal((await api("GET", "/api/prestadores?avaliacao=abc")).status, 400);
});

test("só o dono edita o próprio perfil", opcoes, async () => {
  const a = await criarEntrar("Ana", "a@t.com", true);
  const b = await criarEntrar("Beto", "b@t.com", true);

  assert.equal((await api("PUT", `/api/usuario/${a.id}`, { nome: "Hack" })).status, 401); // sem login
  assert.equal((await api("PUT", `/api/usuario/${a.id}`, { nome: "Hack" }, b.token)).status, 403); // outro usuário

  const ok = await api("PUT", `/api/usuario/${a.id}`, { descricao: "Faço instalações" }, a.token);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.descricao, "Faço instalações");
  assert.equal(ok.json.nome, "Ana"); // campos não enviados ficam como estavam
});

test("edição ignora campos não permitidos e bloqueia link perigoso", opcoes, async () => {
  const a = await criarEntrar("Ana", "a@t.com", true);

  await api("PUT", `/api/usuario/${a.id}`, { descricao: "ok", avaliacao: 5, prestador: false, senhahash: "x", email: "x@x.com" }, a.token);
  const { rows } = await pool.query("SELECT avaliacao, prestador, email, senhahash FROM usuarios WHERE id = $1", [a.id]);
  assert.equal(Number(rows[0].avaliacao), 0);
  assert.equal(rows[0].prestador, true);
  assert.equal(rows[0].email, "a@t.com");
  assert.match(rows[0].senhahash, /^\$2/);

  const ruim = await api("PUT", `/api/usuario/${a.id}`, { instagram: "javascript:alert(1)" }, a.token);
  assert.equal(ruim.status, 400);
  const bom = await api("PUT", `/api/usuario/${a.id}`, { instagram: "https://instagram.com/ana" }, a.token);
  assert.equal(bom.status, 200);
});

test("avaliação exige login, usa o usuário do token e atualiza a média", opcoes, async () => {
  const prest = await criarEntrar("Prestador", "p@t.com", true);
  const c1 = await criarEntrar("Cliente 1", "c1@t.com");
  const c2 = await criarEntrar("Cliente 2", "c2@t.com");

  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 5 })).status, 401);

  // avaliador_id enviado no corpo é ignorado: vale quem está logado
  const r1 = await api("POST", "/api/avaliacoes", { usuario_id: prest.id, avaliador_id: c2.id, nota: 5, comentario: "Ótimo" }, c1.token);
  assert.equal(r1.status, 201);
  assert.equal(r1.json.nome_avaliador, "Cliente 1");
  assert.equal(r1.json.novaMedia, 5);

  const r2 = await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 4 }, c2.token);
  assert.equal(r2.json.novaMedia, 4.5);

  const lista = await api("GET", "/api/prestadores");
  assert.equal(lista.json[0].avaliacao, 4.5);
  assert.equal((await api("GET", `/api/usuarios/${prest.id}/avaliacoes`)).json.length, 2);
  assert.equal((await api("GET", `/api/usuarios/${prest.id}/avaliacoes/media`)).json.media, 4.5);
});

test("avaliação: sem nota inválida, sem auto-avaliação, sem duplicar", opcoes, async () => {
  const prest = await criarEntrar("Prestador", "p@t.com", true);
  const cli = await criarEntrar("Cliente", "c@t.com");

  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 9 }, cli.token)).status, 400);
  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 3.5 }, cli.token)).status, 400);
  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 5 }, prest.token)).status, 400); // a si mesmo
  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: cli.id, nota: 5 }, prest.token)).status, 404); // cliente não é prestador
  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 5 }, cli.token)).status, 201);
  assert.equal((await api("POST", "/api/avaliacoes", { usuario_id: prest.id, nota: 1 }, cli.token)).status, 409); // duplicada
});

test("token inválido é recusado", opcoes, async () => {
  const r = await api("PUT", "/api/usuario/1", { nome: "X" }, "token.falso.aqui");
  assert.equal(r.status, 401);
});
