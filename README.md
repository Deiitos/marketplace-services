# Marketplace Services

Plataforma para encontrar **prestadores de serviço** (eletricista, encanador, pintor...) e avaliá-los, no estilo GetNinja.
Clientes pesquisam por nome, cidade, especialidade e nota. Prestadores montam um perfil com descrição e redes sociais.

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

## Funcionalidades
- Cadastro e login (senha criptografada com bcrypt, sessão com token JWT)
- Busca de prestadores com filtros (nome, cidade, especialidade, nota mínima)
- Perfil do prestador com descrição, cidade, especialidade e links (LinkedIn, Instagram, Facebook)
- Avaliações de 1 a 5 estrelas com comentário (uma por cliente, não é possível avaliar a si mesmo)
- Cada usuário só edita o próprio perfil

## Tecnologias
| Camada | Stack |
|---|---|
| Frontend | React 18, Vite, Chakra UI, React Router |
| Backend | Node.js, Express 5, `pg`, bcrypt, jsonwebtoken |
| Banco | PostgreSQL 15 |
| Infra | Docker Compose, GitHub Actions (CI) |

## Como rodar localmente

Pré-requisitos: [Node.js 22+](https://nodejs.org) e [Docker Desktop](https://www.docker.com/products/docker-desktop/).

**1. Configurar os segredos**
```bash
cp .env.example .env
```
Abra o `.env` e troque `POSTGRES_PASSWORD` e `JWT_SECRET` (o arquivo explica como gerar um segredo).

**2. Subir banco e API**
```bash
docker compose up --build
```
Na primeira vez o banco é criado e as tabelas vêm de `database/schema.sql`. A API fica em `http://localhost:5000`.

**3. Subir o frontend** (outro terminal)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Abra `http://localhost:5173`.

### Rodar o backend sem Docker
Tenha um PostgreSQL rodando, aplique `database/schema.sql`, copie `backend/.env.example` para `backend/.env`, ajuste e rode:
```bash
cd backend
npm install
npm run dev
```

## Testes
Os testes da API usam um PostgreSQL **de verdade** e esvaziam as tabelas a cada execução. Use um banco só para testes:
```bash
createdb marketplace_test
psql marketplace_test -f database/schema.sql
cd backend
TEST_DATABASE_URL=postgres://usuario:senha@localhost:5432/marketplace_test npm test
```
O GitHub Actions roda esses testes e o build do frontend a cada push e Pull Request (`.github/workflows/ci.yml`).

## Estrutura
```
backend/
  server.js        inicia o servidor (lê configuração e conecta ao banco)
  src/app.js       rotas e regras da API
  src/auth.js      criação e verificação do token de login
  src/db.js        conexão com o PostgreSQL
  test/            testes de integração
frontend/src/
  api.js           comunicação com o backend (URL, token, erros)
  Pages/           telas (Login, Cadastro, Prestadores, Perfil, PerfilPrestador)
  Layouts/         barra superior
database/schema.sql  tabelas do banco
docker-compose.yml   banco + API
```

## API
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/api/usuarios` | público | cadastro |
| POST | `/api/login` | público | devolve `{ token, usuario }` |
| GET | `/api/prestadores` | público | lista com filtros `nome`, `cidade`, `especialidade`, `avaliacao` |
| GET | `/api/usuario/:id` | público | perfil público |
| PUT | `/api/usuario/:id` | login, só o dono | edita o perfil |
| POST | `/api/avaliacoes` | login | cria avaliação |
| GET | `/api/usuarios/:id/avaliacoes` | público | lista avaliações |
| GET | `/api/usuarios/:id/avaliacoes/media` | público | média |

Rotas com login esperam o cabeçalho `Authorization: Bearer <token>`.

## Segurança
- Senhas guardadas com bcrypt. A API nunca devolve senha nem e-mail em rotas públicas.
- Segredos ficam em arquivos `.env` fora do Git (veja `.gitignore`). Só os `.env.example` são versionados.
- Limite de tentativas de login/cadastro e CORS restrito aos endereços de `CORS_ORIGIN`.
- Links de redes sociais aceitam apenas `http://` e `https://`.

## Próximos passos
- Categorias de serviço em grupos e subcategorias, com mais de uma por prestador
- Rotas do frontend com React Router (hoje a navegação é por estado)
- Publicar a aplicação e colocar o link aqui
