# Comparativo técnico — Consórcio App

Base comparada: `consorcio-app.zip` enviado nesta conversa.
Objetivo: adicionar perfis BOSS/STAFF, autenticação administrativa por SMS, janela de acesso de 168 horas e upload direto ao Cloudflare R2.

## Resultado da comparação

- **15 arquivos existentes modificados**
- **3 arquivos novos**
- Nenhum arquivo funcional do projeto foi removido.
- Nenhuma dependência npm nova foi adicionada.
- `package-lock.json` foi preservado porque não houve inclusão de pacotes.
- Os arquivos `.env` não fazem parte dos pacotes de atualização.

## Arquivos novos

| Caminho | Finalidade |
|---|---|
| `backend/.env.example` | Modelo das variáveis de ambiente necessárias, sem segredos |
| `backend/src/lib/sms.ts` | Envio de OTP via SMS usando a API Twilio |
| `backend/src/promote-boss.js` | Promove uma conta administrativa existente para BOSS com confirmação de telefone |

## Arquivos modificados

### Backend

| Caminho | Alteração |
|---|---|
| `backend/package.json` | Adiciona o comando `admin:promote-boss` |
| `backend/src/create-admin.js` | Criação inicial de conta BOSS com telefone |
| `backend/src/db.js` | Migrações aditivas, sessões, OTP, sessões de upload, índices e lock de migração |
| `backend/src/lib/env.ts` | Variáveis de pool, sessão, upload e Twilio |
| `backend/src/lib/storage.ts` | URLs pré-assinadas de PUT, verificação HEAD e links privados GET |
| `backend/src/middleware/auth.ts` | Validação JWT + sessão no PostgreSQL, conta ativa, versão do token e BOSS/STAFF |
| `backend/src/routes/admin.ts` | OTP, sessão, troca de senha, gestão de usuários e regras de acesso por papel |
| `backend/src/routes/public.ts` | Substitui upload multipart em memória por preparação e conclusão de upload direto ao R2 |
| `backend/src/scripts/create-admin.ts` | Alinha o script TypeScript à criação inicial de BOSS |
| `backend/src/server.ts` | Limites de requisições separados para login e verificação |

### Frontend

| Caminho | Alteração |
|---|---|
| `frontend/src/pages/AdminLogin.tsx` | Login em duas etapas: senha e código SMS |
| `frontend/src/pages/AdminDashboard.tsx` | Painel por papel, usuários, bloqueio, troca de senha e paginação |
| `frontend/src/pages/Simulation.tsx` | Envio dos arquivos diretamente ao R2 por URL assinada |
| `frontend/src/styles.css` | Estilos para gestão de usuários, avisos de escopo, paginação e OTP |

### Documentação

| Caminho | Alteração |
|---|---|
| `README.md` | Documenta perfis, migração, Twilio, R2 CORS, implantação e rotas |

## Mudanças no banco de dados

A integração inicial de SMS foi implementada com Twilio porque é necessário um provedor de envio para entregar o código ao telefone. Se você já utiliza outro provedor de SMS, a camada `backend/src/lib/sms.ts` pode ser adaptada sem alterar o fluxo de login.

A migração automática mantém as tabelas de clientes e documentos e adiciona:

### Colunas novas em `admins`

- `role`: `BOSS` ou `STAFF` (contas antigas recebem `STAFF` por padrão).
- `phone`: telefone administrativo em formato internacional.
- `phoneVerifiedAt`: data da primeira confirmação por SMS.
- `createdBy`: administrador que criou a conta.
- `mustChangePassword`: obriga troca da senha inicial.
- `tokenVersion`: invalida tokens e sessões anteriores.

### Tabelas novas

- `admin_phone_verifications`: hash do código, expiração e tentativas.
- `admin_sessions`: sessões revogáveis e expiração.
- `customer_upload_sessions`: dados temporários do envio direto ao R2.

A inicialização usa `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS` e lock transacional para serializar o bootstrap. Mesmo assim, faça backup do PostgreSQL antes do primeiro deploy.

## Regras de acesso

| Ação | BOSS | STAFF |
|---|---:|---:|
| Ver solicitações de qualquer data | Sim | Não |
| Ver solicitações dos últimos 168 h | Sim | Sim |
| Ver detalhes/documentos dos últimos 168 h | Sim | Sim |
| Ver detalhes/documentos mais antigos | Sim | Não |
| Atualizar status dentro da janela | Sim | Sim |
| Criar/bloquear usuários | Sim | Não |
| Gerenciar tipos de documentos | Sim | Não |
| Ver estatísticas do histórico completo | Sim | Não |

A janela STAFF é calculada no banco com `NOW() - INTERVAL '168 hours'`. A mesma condição é aplicada na listagem, estatísticas, detalhes e atualização de status. O frontend não é a barreira de segurança.

## Rotas adicionadas/alteradas

### Login e sessão
- `POST /api/admin/login`
- `POST /api/admin/login/verify-phone`
- `POST /api/admin/login/resend-code`
- `GET /api/admin/me`
- `POST /api/admin/logout`
- `PATCH /api/admin/me/password`

### Gestão BOSS
- `GET /api/admin/users`
- `POST /api/admin/users`
- `PATCH /api/admin/users/:id/active`

### Solicitações
- `GET /api/admin/dashboard`
- `GET /api/admin/requests` (agora paginada; limite máximo de 50)
- `GET /api/admin/requests/:id`
- `PATCH /api/admin/requests/:id/status`

### Upload público
- `GET /api/public/document-types`
- `POST /api/public/uploads/prepare`
- `POST /api/public/requests/complete`

## Configuração obrigatória antes da produção

1. Fazer backup do PostgreSQL.
2. Configurar `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` e `TWILIO_FROM_NUMBER` no Railway.
3. Configurar o R2 privado e sua política CORS para o domínio real da Vercel permitir `PUT`.
4. Configurar `DB_POOL_MAX=10` para a primeira réplica.
5. Fazer deploy do backend e deixar `initDb()` aplicar a migração.
6. Promover a conta existente escolhida:
   `cd backend && npm run admin:promote-boss`
7. Informar e confirmar o telefone do BOSS no script.
8. Testar o login com SMS, criação de operador, troca obrigatória de senha e bloqueio.
9. Testar que STAFF não consegue abrir solicitação com mais de 168 horas por chamada direta à API.
10. Testar uploads reais antes de receber documentação de clientes.

## Variáveis novas/importantes

- `DB_POOL_MAX=10`
- `JWT_SESSION_HOURS=8`
- `UPLOAD_SESSION_MINUTES=30`
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER`

`MAX_FILE_SIZE_MB=12` continua controlando o limite por arquivo. O `backend/.env.example` mostra o conjunto completo.

## Validação executada

- Backend: `npm run build` — **aprovado**.
- Frontend TypeScript: `tsc -b` — **aprovado**.
- Vite bundle: não foi possível concluir neste ambiente porque o `node_modules` que veio dentro do ZIP não contém o pacote opcional nativo `@rollup/rollup-linux-x64-gnu`. O `package-lock.json` original contém a referência a esse pacote; uma instalação limpa (`npm ci`) no ambiente de deploy deve instalá-lo. O bundle deve ser confirmado no deploy Vercel antes de produção.

## Atenção a segredos

O ZIP original continha `backend/.env` preenchido com valores de configuração sensíveis, incluindo URL de banco, segredo JWT e senha de administrador. Esses arquivos foram excluídos dos pacotes gerados. Se esses valores forem credenciais reais de produção, faça rotação da senha do banco, do `JWT_SECRET` e da senha administrativa, e atualize as variáveis no Railway. Nunca substitua seu `.env` local pelo `.env.example`; copie apenas os nomes/valores necessários manualmente.
