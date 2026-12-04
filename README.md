# Consórcio App — versão com usuários administrativos, OTP e upload direto ao R2

Aplicação mobile-first para captação de interessados e recebimento privado de documentos.

## Stack

- Frontend: React + TypeScript + Vite + Capacitor
- Backend: Node.js + Express + TypeScript
- Banco: PostgreSQL no Railway
- Arquivos: Cloudflare R2 privado (API S3)
- Autenticação: JWT com sessão persistida no PostgreSQL
- Verificação administrativa: código SMS de uso único via Twilio

## Perfis administrativos

### BOSS — usuário-chefe
- Consulta todas as solicitações, sem limite de data.
- Consulta estatísticas do histórico completo.
- Cria, ativa e bloqueia contas `STAFF`.
- Gerencia os tipos de documentos.
- Acessa detalhes e documentos de todos os clientes.

### STAFF — operador
- Consulta solicitações recebidas nas últimas 168 horas (janela móvel de sete dias).
- Consulta detalhes e documentos somente das solicitações dentro dessa janela.
- Atualiza o status das solicitações dentro da janela.
- Não acessa a gestão de usuários nem a gestão de tipos de documentos.
- Não consegue contornar a restrição alterando a URL ou chamando a API diretamente: a validação é feita no backend.

O primeiro usuário-chefe deve ser criado pelo script inicial ou promovido por `npm run admin:promote-boss`. A migração não promove automaticamente os administradores antigos: eles passam a `STAFF` por segurança.

## Migrações do banco

O `backend/src/db.js` cria as novas tabelas e adiciona colunas com `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. A operação é aditiva e preserva as solicitações, documentos e contas existentes.

Novos elementos:
- `admins.role`, `admins.phone`, `admins.phoneVerifiedAt`, `admins.createdBy`, `admins.mustChangePassword`, `admins.tokenVersion`
- `admin_phone_verifications`
- `admin_sessions`
- `customer_upload_sessions`
- Índices de data, sessão, telefone e auditoria

Ao iniciar a API, `initDb()` executa as migrações automaticamente. Faça backup do PostgreSQL antes do primeiro deploy em produção.

## 1. Backend / Railway

No serviço backend, configure as variáveis abaixo. Use referências do serviço PostgreSQL do mesmo projeto Railway para `DATABASE_URL`.

```env
NODE_ENV=production
PORT=3333
DATABASE_URL=${{Postgres.DATABASE_URL}}
DATABASE_SSL=false
DB_POOL_MAX=10
JWT_SECRET=SEGREDO_ALEATORIO_COM_PELO_MENOS_32_CARACTERES
JWT_SESSION_HOURS=8
CORS_ORIGIN=https://SEU-FRONTEND.vercel.app
MAX_FILE_SIZE_MB=12
UPLOAD_SESSION_MINUTES=30
```

### Cloudflare R2

```env
S3_ENDPOINT=https://ACCOUNT_ID.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=consorcio-documentos
S3_ACCESS_KEY_ID=CHAVE_DE_ACESSO
S3_SECRET_ACCESS_KEY=SEGREDO_DA_CHAVE
S3_FORCE_PATH_STYLE=true
```

O bucket deve permanecer privado. Não habilite acesso público aos documentos.

### SMS / Twilio

Em produção, configure:

```env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=SEU_TOKEN_TWILIO
TWILIO_FROM_NUMBER=+15005550006
```

Use o número de remetente real fornecido pela sua conta Twilio, autorizado para SMS. O exemplo acima não é um número para produção.

O código de verificação:
- Tem seis dígitos.
- Expira em cinco minutos.
- Permite até cinco tentativas por desafio.
- Limita a emissão a três códigos em dez minutos por conta.
- É armazenado como hash, não em texto puro.

Em desenvolvimento, se Twilio não estiver configurado, o código é exibido apenas no log do backend. Em produção, a API bloqueia o login se o SMS não estiver configurado.

### Build e execução

```bash
npm install
npm run build
npm start
```

Root Directory no Railway: `backend`.

Para desenvolvimento:

```bash
npm install
npm run dev
```

## 2. Criar ou promover o usuário-chefe

### Instalação nova

Configure temporariamente `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `ADMIN_PHONE` no ambiente do backend e execute:

```bash
npm run admin:create
```

O script cria o primeiro usuário `BOSS`. Remova as variáveis `ADMIN_PASSWORD` e demais dados temporários após a criação.

### Projeto que já possui administrador

Depois do deploy da migração, abra o shell do serviço backend e execute:

```bash
npm run admin:promote-boss
```

Informe o e-mail da conta existente e o telefone internacional (exemplo `+5583999999999`). O script:
- Promove somente a conta informada para `BOSS`.
- Define o telefone informado.
- Invalida as sessões antigas dessa conta.
- Não apaga nem altera solicitações ou documentos.

Os demais administradores antigos permanecem como `STAFF`. O usuário-chefe cria novas contas pelo painel.

## 3. Criar operadores pelo painel

O usuário-chefe abre a seção **Usuários**, informa nome, e-mail, telefone e senha inicial com pelo menos 12 caracteres.

O novo operador:
1. Recebe suas credenciais pelo canal definido pela empresa.
2. Entra com e-mail e senha.
3. Recebe um código SMS no telefone cadastrado.
4. Confirma o código para concluir o login.
5. É obrigado a trocar a senha inicial.

O telefone é marcado como verificado após a confirmação bem-sucedida do código.

## 4. Upload direto para Cloudflare R2

O fluxo de envio foi alterado para evitar que os arquivos sejam mantidos em memória pelo processo Node.js.

1. O frontend chama `POST /api/public/uploads/prepare`.
2. A API valida dados, documentos obrigatórios, tipos e tamanho e cria uma sessão temporária.
3. A API retorna URLs pré-assinadas de curta duração.
4. O navegador envia cada arquivo diretamente ao R2 usando `PUT`.
5. O frontend chama `POST /api/public/requests/complete`.
6. A API verifica no R2 a existência, o tamanho e o MIME type de cada objeto e só então grava a solicitação e os metadados no PostgreSQL.

A sessão de upload expira em 30 minutos por padrão. Os arquivos aceitos são JPG, PNG, WEBP e PDF, com até 12 MB por arquivo por padrão.

### CORS do bucket R2

Configure uma política CORS no bucket para permitir que o domínio real da aplicação envie `PUT` ao R2. Exemplo (substitua as origens pelos domínios reais):

```json
[
  {
    "AllowedOrigins": [
      "https://SEU-FRONTEND.vercel.app",
      "http://localhost:5173"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Não adicione `*` como origem em produção. O CORS não torna o bucket público; ele apenas controla quais origens de navegador podem fazer as operações permitidas.

## 5. Frontend / Vercel

Root Directory: `frontend`

Build Command:

```bash
npm run build
```

Output Directory: `dist`

Variáveis:

```env
VITE_API_URL=https://SEU-BACKEND.up.railway.app/api
VITE_PRIVACY_VERSION=v1
```

O `frontend/vercel.json` mantém o fallback SPA.

## 6. Dimensionamento inicial recomendado

Para a meta de 1.000 clientes cadastrados, 10 operadores simultâneos e 50 uploads simultâneos:

- Railway Pro como ponto de partida recomendado para produção.
- API: uma réplica inicial, referência de 1 vCPU e 1 GB RAM.
- PostgreSQL: uma instância inicial, referência de 1 vCPU, 1–2 GB RAM e volume de 10 GB.
- Pool da API: `DB_POOL_MAX=10` com uma réplica.
- R2: armazenamento Standard e bucket privado.
- Uploads: navegador diretamente ao R2, sem transportar os arquivos pela API.
- A segunda réplica da API deve ser habilitada após teste de carga; ao habilitá-la, reduza o pool por réplica e reavalie conexões totais do banco.

Essas são configurações iniciais de planejamento, não garantias de capacidade. Confirme CPU, RAM, latência, conexões PostgreSQL e taxa de erros com teste de carga real.

## 7. Backup e segurança

- Faça backup do PostgreSQL antes da primeira migração.
- Configure backups automáticos e mantenha cópia independente.
- Teste a restauração, não apenas a criação do backup.
- Mantenha bucket R2 privado.
- Não coloque segredos no frontend ou no Git.
- Configure Twilio antes de liberar login administrativo em produção.
- Auditoria administrativa registra login, logout, abertura de solicitações, emissão de links de documentos, alterações de status e ações de gestão de usuários.
- Revise LGPD, base legal, aviso de privacidade e prazo de retenção.
- Teste a restrição de 168 horas com contas `BOSS` e `STAFF`.
- Teste se um operador não consegue acessar uma solicitação antiga por URL direta.
- Teste 50 uploads concorrentes com arquivos representativos antes de produção.

## 8. Rotas novas e alteradas

### Autenticação
- `POST /api/admin/login` — e-mail e senha; inicia desafio SMS.
- `POST /api/admin/login/verify-phone` — valida código e cria sessão.
- `POST /api/admin/login/resend-code` — reenvia código.
- `GET /api/admin/me` — perfil e papel atual.
- `POST /api/admin/logout` — revoga a sessão atual.
- `PATCH /api/admin/me/password` — altera senha e encerra sessões anteriores.

### Gestão exclusiva do usuário-chefe
- `GET /api/admin/users`
- `POST /api/admin/users`
- `PATCH /api/admin/users/:id/active`
- `GET/POST /api/admin/document-types`
- `PATCH /api/admin/document-types/:id`

### Solicitações
- `GET /api/admin/dashboard` — estatísticas de acordo com o papel.
- `GET /api/admin/requests` — lista paginada, limite máximo de 50 por página.
- `GET /api/admin/requests/:id` — detalhes e URLs assinadas.
- `PATCH /api/admin/requests/:id/status` — atualização protegida pela janela de acesso.

### Upload público
- `GET /api/public/document-types`
- `POST /api/public/uploads/prepare`
- `POST /api/public/requests/complete`

## 9. Arquivos de ambiente

O arquivo `backend/.env.example` contém apenas nomes de variáveis e exemplos sem credenciais reais. Nunca envie nem publique `backend/.env` ou `frontend/.env`.
