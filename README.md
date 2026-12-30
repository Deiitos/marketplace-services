# Marketplace Services

Plataforma para encontrar **prestadores de serviço** (eletricista, encanador, pintor...) e avaliá-los, no estilo GetNinja.
Clientes pesquisam por nome, cidade, especialidade e nota. Prestadores montam um perfil com descrição e redes sociais.

[![CI](https://github.com/Deiitos/marketplace-services/actions/workflows/ci.yml/badge.svg)](https://github.com/Deiitos/marketplace-services/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-22%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/react-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/postgresql-15-4169E1?logo=postgresql&logoColor=white)

> **Status:** projeto de estudo em desenvolvimento. Ainda não está publicado online; rode localmente seguindo [Como rodar](#como-rodar).

## Índice
- [Funcionalidades](#funcionalidades)
- [Como funciona](#como-funciona)
- [Tecnologias](#tecnologias)
- [Como rodar](#como-rodar)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Testes e CI](#testes-e-ci)
- [API](#api)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Decisões técnicas e segurança](#decisões-técnicas-e-segurança)
- [Problemas comuns](#problemas-comuns)
- [Roadmap](#roadmap)

## Funcionalidades
- **Conta:** cadastro e login, com senha criptografada (bcrypt) e sessão por token (JWT).
- **Busca:** filtros por nome, cidade, especialidade e nota mínima, com os mais bem avaliados primeiro.
- **Perfil do prestador:** descrição, cidade, especialidade e links de LinkedIn, Instagram e Facebook.
- **Avaliações:** notas de 1 a 5 com comentário. Cada cliente avalia um prestador uma única vez e não pode avaliar a si mesmo.
- **Permissões:** cada usuário edita somente o próprio perfil.

## Como funciona

```mermaid
flowchart LR
  A[Navegador<br/>React + Vite] -->|HTTP + token JWT| B[API<br/>Express]
  B -->|SQL| C[(PostgreSQL)]
```

1. O usuário faz login e a API devolve um **token**.
2. O frontend guarda o token e o envia em cada pedido que exige login (`Authorization: Bearer ...`).
3. A API confere o token, aplica as regras e consulta o banco.

## Tecnologias
| Camada | Stack |
|---|---|
| Frontend | React 18, Vite, Chakra UI, React Router |
| Backend | Node.js, Express 5, `pg`, bcrypt, jsonwebtoken, express-rate-limit |
| Banco | PostgreSQL 15 |
| Infra | Docker Compose, GitHub Actions |

## Como rodar

### Pré-requisitos
- [Node.js 22 ou mais novo](https://nodejs.org) (confira com `node -v`)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) aberto e funcionando
- [Git](https://git-scm.com)

### Passo a passo

**1. Baixar o projeto**
```bash
git clone https://github.com/Deiitos/marketplace-services.git
cd marketplace-services
```

**2. Criar o arquivo de configuração**
```bash
cp .env.example .env
```
Abra o `.env` e troque pelo menos `POSTGRES_PASSWORD` e `JWT_SECRET`. Para gerar um segredo forte:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**3. Subir o banco e a API**
```bash
docker compose up --build
```
Na primeira vez o banco é criado e as tabelas vêm de `database/schema.sql`. Quando aparecer `Servidor rodando na porta 5000`, a API está pronta. Para conferir, abra `http://localhost:5000/api/health`.

**4. Subir o frontend** (em outro terminal)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Acesse **http://localhost:5173**, crie uma conta e use o app.

### Rodar o backend sem Docker
Tenha um PostgreSQL rodando, aplique o schema e inicie a API:
```bash
psql "postgres://usuario:senha@localhost:5432/marketplace" -f database/schema.sql
cd backend
cp .env.example .env     # ajuste DATABASE_URL e JWT_SECRET
npm install
npm run dev              # reinicia sozinho ao salvar arquivos
```

### Comandos úteis
| Comando | O que faz |
|---|---|
| `docker compose up --build` | sobe banco e API |
| `docker compose down` | para tudo (mantém os dados) |
| `docker compose down -v` | para tudo **e apaga o banco** (recomeça do zero) |
| `docker compose --profile tools up` | sobe também o pgAdmin em `http://localhost:8080` |
| `npm run lint` / `npm run build` | (na pasta `frontend`) checa o código e gera a versão final |

## Variáveis de ambiente
Nenhum arquivo `.env` vai para o Git. Os modelos estão nos arquivos `.env.example`.

| Variável | Onde | Descrição |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | raiz (Docker) | credenciais do banco criado pelo Docker |
| `JWT_SECRET` | raiz e `backend/` | segredo que assina os tokens (mínimo 16 caracteres). **Sem ele a API não inicia** |
| `JWT_EXPIRES_IN` | `backend/` | validade do login (padrão `7d`) |
| `CORS_ORIGIN` | raiz e `backend/` | endereços do frontend autorizados, separados por vírgula (padrão `http://localhost:5173`) |
| `DATABASE_URL` | `backend/` | conexão com o banco (o Docker monta essa URL sozinho) |
| `DATABASE_SSL` | `backend/` | `true` somente para bancos na nuvem que exigem SSL |
| `PORT` | `backend/` | porta da API (padrão `5000`) |
| `VITE_API_URL` | `frontend/` | endereço da API. Tudo com `VITE_` fica visível no navegador, nunca coloque segredos aqui |

## Testes e CI
Os testes da API usam um PostgreSQL **de verdade** e **esvaziam as tabelas** a cada execução. Use um banco só para testes, nunca o de desenvolvimento:
```bash
createdb marketplace_test
psql marketplace_test -f database/schema.sql
cd backend
TEST_DATABASE_URL=postgres://usuario:senha@localhost:5432/marketplace_test npm test
```
Os testes cobrem cadastro, login, vazamento de dados, permissões de edição e regras de avaliação.

A cada push e Pull Request, o **GitHub Actions** (`.github/workflows/ci.yml`) roda os testes do backend e o lint e build do frontend.

## API
Rotas marcadas com 🔒 exigem o cabeçalho `Authorization: Bearer <token>`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | verifica se a API está no ar |
| POST | `/api/usuarios` | cadastro |
| POST | `/api/login` | devolve `{ token, usuario }` |
| GET | `/api/prestadores` | lista com filtros `nome`, `cidade`, `especialidade`, `avaliacao` |
| GET | `/api/usuario/:id` | perfil público |
| PUT 🔒 | `/api/usuario/:id` | edita o perfil (só o próprio dono) |
| POST 🔒 | `/api/avaliacoes` | cria avaliação `{ usuario_id, nota, comentario }` |
| GET | `/api/usuarios/:id/avaliacoes` | lista as avaliações |
| GET | `/api/usuarios/:id/avaliacoes/media` | média das notas |

**Exemplo com `curl`:**
```bash
# cadastrar
curl -X POST http://localhost:5000/api/usuarios -H "Content-Type: application/json" \
  -d '{"nome":"Ana","email":"ana@exemplo.com","senha":"senha-forte-123","prestador":true,"cidade":"Porto Alegre"}'

# entrar (copie o "token" da resposta)
curl -X POST http://localhost:5000/api/login -H "Content-Type: application/json" \
  -d '{"email":"ana@exemplo.com","senha":"senha-forte-123"}'

# editar o perfil usando o token
curl -X PUT http://localhost:5000/api/usuario/1 -H "Content-Type: application/json" \
  -H "Authorization: Bearer SEU_TOKEN" -d '{"descricao":"Instalações e reparos elétricos"}'
```

**Códigos de resposta:** `400` dados inválidos · `401` sem login ou token inválido · `403` sem permissão · `404` não encontrado · `409` já existe (e-mail repetido ou avaliação duplicada) · `429` muitas tentativas.

## Estrutura de pastas
```
backend/
  server.js          inicia o servidor (lê configuração e conecta ao banco)
  src/app.js         rotas e regras da API
  src/auth.js        criação e verificação do token de login
  src/db.js          conexão com o PostgreSQL
  test/              testes de integração
  Dockerfile
frontend/src/
  api.js             comunicação com o backend (URL, token, erros)
  Pages/             telas: Login, Cadastro, Prestadores, Perfil, PerfilPrestador
  Layouts/           barra superior
database/schema.sql  tabelas do banco
docker-compose.yml   banco + API (+ pgAdmin opcional)
.github/workflows/   CI
```

## Decisões técnicas e segurança
- **Senhas com bcrypt.** O banco guarda só o hash. A API limita a senha a 72 caracteres, que é o que o bcrypt considera.
- **Dados mínimos nas respostas públicas.** As rotas abertas listam colunas específicas, sem senha e sem e-mail.
- **O servidor decide quem é o usuário** pelo token. Campos como "quem está avaliando" nunca vêm do corpo da requisição.
- **Regras também no banco:** `CHECK` na nota (1 a 5), `UNIQUE` por par avaliador/avaliado e proibição de auto-avaliação.
- **Média atualizada em transação:** a avaliação e o novo cálculo da média acontecem juntos ou nenhum acontece.
- **Proteções básicas:** CORS restrito, limite de tentativas em login e cadastro, links de redes sociais só `http://` e `https://`, e tamanho máximo para fotos e textos.
- **Segredos fora do Git:** `.env` está no `.gitignore`.
- **Limitação conhecida:** o token fica no `localStorage` do navegador. É simples, mas um ataque XSS conseguiria lê-lo. Uma evolução é usar cookie `HttpOnly`.

## Problemas comuns
| Sintoma | Causa e solução |
|---|---|
| `Defina JWT_SECRET...` ao iniciar a API | falta o `JWT_SECRET` (mínimo 16 caracteres) no `.env` |
| `defina POSTGRES_PASSWORD no arquivo .env` | o `.env` da raiz não existe. Rode `cp .env.example .env` |
| Frontend mostra "Erro de conexão com o servidor" | a API não está rodando ou o `VITE_API_URL` está errado |
| Erro de CORS no console do navegador | o endereço do frontend não está em `CORS_ORIGIN` |
| `relation "usuarios" does not exist` | as tabelas não foram criadas. Aplique o `database/schema.sql` ou, no Docker, rode `docker compose down -v` e suba de novo |
| Mudei o `schema.sql` e nada mudou no Docker | o Docker só roda o schema na **primeira** criação do banco. Use `docker compose down -v` |
| `port is already allocated` (5432 ou 5000) | outro programa usa a porta. Feche-o ou mude a porta |
| `429 Muitas tentativas` | limite de tentativas de login. Aguarde alguns minutos |

## Roadmap
- [x] Senhas com bcrypt e login com token
- [x] Docker Compose, testes e CI
- [ ] Categorias de serviço em grupos e subcategorias, com mais de uma por prestador
- [ ] Navegação com React Router (hoje é por estado)
- [ ] Upload de foto de perfil
- [ ] Token em cookie `HttpOnly`
- [ ] Publicar online e colocar o link aqui
