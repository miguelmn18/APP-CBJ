# Consórcio App — primeira versão (Railway + db.js)

Aplicação mobile-first para captação de interessados e recebimento seguro de documentos.

## Stack
- Frontend: React + TypeScript + Vite + Capacitor (Android/iOS)
- Backend: Node.js + Express + TypeScript
- Banco: PostgreSQL no Railway, com inicialização automática por `backend/src/db.js`
- Arquivos: armazenamento privado compatível com S3 (Cloudflare R2 recomendado)
- Autenticação administrativa: JWT

## Inicialização automática do banco
Ao iniciar a API (`npm start` ou `npm run dev`), o backend chama `initDb()` antes de abrir a porta HTTP. O `db.js` cria, de forma idempotente (`CREATE TABLE IF NOT EXISTS`), as tabelas, chaves estrangeiras e índices e insere os quatro tipos iniciais de documentos sem duplicá-los. Não é necessário executar Prisma, migrations ou criar tabelas manualmente.

Tabelas criadas: `admins`, `customer_requests`, `document_types`, `customer_documents` e `admin_audit_logs`.

## 1. Railway
1. No projeto Railway, adicione um serviço PostgreSQL.
2. No serviço backend, configure `DATABASE_URL` como referência à variável `DATABASE_URL` do serviço PostgreSQL (Railway: Variables → Add Reference). Use a URL privada/interna quando os serviços estiverem no mesmo projeto.
3. Configure também:
   - `NODE_ENV=production`
   - `JWT_SECRET`: segredo aleatório forte com pelo menos 32 caracteres.
   - `CORS_ORIGIN`: domínio final da Vercel.
   - `MAX_FILE_SIZE_MB=12`
   - `S3_ENDPOINT`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` para armazenamento privado dos documentos.
4. Configure o serviço backend para usar a pasta `backend` como Root Directory (ou ajuste o comando de build/start para essa pasta, conforme a configuração do monorepo).
5. Build Command: `npm install && npm run build`
6. Start Command: `npm start`

O backend inicializa as tabelas automaticamente em cada inicialização. A inicialização é idempotente, mas deve haver apenas uma instância executando o bootstrap simultaneamente durante o primeiro deploy.

## 2. Desenvolvimento
Requer Node.js 20+.

Na pasta `backend`, instale dependências:
```bash
npm install
```
Crie `.env` a partir de `.env.example` e configure `DATABASE_URL` apontando para um PostgreSQL acessível. Não use literalmente o texto `${{Postgres.DATABASE_URL}}` no `.env` local; essa é uma sintaxe de referência do Railway, não uma URL PostgreSQL.
```bash
npm run dev
```
API: `http://localhost:3333`; saúde: `http://localhost:3333/health`.

Para executar o bootstrap manualmente:
```bash
npm run db:init
```

Crie o primeiro administrador:
```bash
npm run admin:create
```
O comando inicializa/verifica as tabelas e solicita nome, e-mail e senha (mínimo 12 caracteres). Não exponha credenciais no terminal compartilhado.

## 3. Vercel
- Root Directory: `frontend`
- Build Command: `npm run build`
- Output Directory: `dist`
- Variável `VITE_API_URL=https://SEU-BACKEND.up.railway.app/api`

O `frontend/vercel.json` contém fallback SPA.

## 4. Armazenamento privado
O bucket S3/R2 deve permanecer privado. A API gera URLs assinadas de curta duração para o administrador visualizar documentos. Não coloque documentos pessoais no frontend nem em bucket público.

## 5. Aplicativo Android/iOS
No frontend:
```bash
npm install
npm run build
npx cap sync
npx cap add android
npx cap add ios
```
`cap add ios` e a compilação/publicação iOS exigem macOS com Xcode. Configure `appId` e `appName` em `capacitor.config.ts`.

## Fluxo previsto
1. Página inicial e explicação da simulação.
2. Coleta de nome, telefone e aceite do aviso de privacidade.
3. Upload dos documentos ativos/obrigatórios configurados no sistema.
4. Confirmação de recebimento e prazo operacional de até 48 horas.
5. Login administrativo, painel, consulta de solicitações, status e visualização protegida dos documentos.
6. Cadastro e edição de tipos de documentos pelo administrador.

## Segurança e produção
- Use HTTPS e segredos fortes; nunca publique `.env`.
- Configure R2/S3 privado antes de aceitar documentos reais.
- Faça backup e teste restauração do PostgreSQL.
- Revise aviso de privacidade, base legal, retenção e acesso aos documentos conforme LGPD.
- O sistema é um starter técnico e precisa de testes funcionais e revisão de segurança antes de receber dados reais.
