# Project HelpDesk

> Sistema web de Help Desk e Gestão de Chamados de TI (ITSM), feito em Node.js com Express, EJS e PostgreSQL. Projeto de estudo, inspirado no GLPI, no Jira Service Management e no ServiceNow.

---

## Sobre o Projeto

O **HelpDesk** gerencia o suporte técnico de uma empresa: o solicitante abre chamados, e a equipe de TI atende, atribui técnicos, muda o status, conversa com o solicitante e acompanha os prazos de SLA. Há também uma base de conhecimento, relatórios de desempenho e um painel de administração.

O projeto está em desenvolvimento. A lista do que já funciona e do que ainda está só na tela está em [Limitações conhecidas](#limitações-conhecidas).

---

## Funcionalidades

| Tela | Rota | O que faz |
|---|---|---|
| Login | `/` | Login por e-mail e senha (hash bcrypt) |
| Dashboard | `/dashboard` | Contagem de chamados por status, gráfico de rosca, chamados por categoria e os 5 mais recentes |
| Chamados | `/chamados` | Lista com filtros simultâneos (status, fila, categoria, prioridade, técnico e busca) e paginação no navegador. `?fila=<id>` abre já filtrada (links do menu lateral) |
| Novo chamado | `/novo-chamado` | Abertura de chamado. O número (`INC-1001`…) vem de uma sequence do banco, e o prazo de SLA vem das horas da categoria |
| Detalhes do chamado | `/chamado/:id` | Comentários (públicos ou notas internas), histórico de alterações, mudança de status e atribuição de técnico |
| Base de conhecimento | `/base-conhecimento` | Artigos publicados, com busca por texto e filtro por categoria |
| Relatórios | `/relatorios` | Total, resolvidos, tempo médio de resolução (TMR), % de SLA cumprido e desempenho por técnico, por período |
| Administração | `/administracao` | Lista de usuários, filas e categorias, e cadastro de usuários |

### Perfis de acesso

Todas as rotas, exceto o login, exigem um usuário logado. O **solicitante só vê os próprios chamados** (na listagem, no dashboard e no detalhe); abrir o chamado de outra pessoa pela URL dá "Chamado não encontrado".

| Ação | Admin | Técnico | Solicitante |
|---|---|---|---|
| Abrir chamado, comentar, ver a base de conhecimento | ✅ | ✅ | ✅ |
| Ver e criar notas internas | ✅ | ✅ | |
| Atribuir técnico | ✅ | ✅ | |
| Mudar o status | ✅ qualquer chamado | Só os chamados em que é o responsável (ou ainda sem responsável) | Cancelar, aceitar ou recusar a solução dos próprios chamados |
| Relatórios | ✅ | ✅ | |
| Administração e cadastro de usuários | ✅ | | |

### Ciclo de vida do chamado

As mudanças de status seguem uma máquina de estados (`lib/transicoes.js`). A tela mostra só as ações que o usuário pode fazer, e o servidor recusa qualquer outra.

```text
ABERTO ──Iniciar atendimento──▶ EM_ANDAMENTO ──Resolver (com solução)──▶ RESOLVIDO ──Aceitar solução──▶ FECHADO
  │  ▲                            │   ▲   │                                │
  │  └──────Devolver à fila───────┘   │   └──Colocar em espera──▶ AGUARDANDO
  │                                   └──────Recusar solução (com justificativa)──┘
  └──Cancelar (com justificativa)──▶ CANCELADO   (também a partir de EM_ANDAMENTO e AGUARDANDO)
```

- **Iniciar atendimento** num chamado sem responsável atribui quem clicou.
- **Resolver**, **Cancelar** e **Recusar solução** pedem um texto, que fica registrado como resposta pública.
- **FECHADO** e **CANCELADO** são estados finais: o chamado vira somente leitura (sem comentários nem reatribuição).
- Cada etapa grava sua data: `primeiro_atendimento_em`, `resolvido_em`, `fechado_em` e `cancelado_em`. Cada recusa da solução soma 1 em `qtd_reaberturas`.
- Chamados cancelados não entram nos relatórios.
- Todo chamado tem **fila e categoria** (obrigatórias também no banco).
- Chamados nunca são apagados (para descartar, use Cancelar). O banco também recusa apagar o histórico e os comentários de um chamado, ou uma fila ou categoria que tenha chamados.

---

## Tecnologias

- **Back-end:** Node.js, [Express 5](https://expressjs.com/), [express-session](https://github.com/expressjs/session) (com as sessões no banco via connect-pg-simple) e [bcryptjs](https://github.com/dcodeIO/bcrypt.js).
- **Banco de dados:** PostgreSQL (hospedado no [Neon](https://neon.tech/)) com o ORM [Prisma](https://www.prisma.io/).
- **Telas:** [EJS](https://ejs.co/) com [express-ejs-layouts](https://github.com/Soarez/express-ejs-layouts) (um layout comum para todas as páginas).
- **Front-end:** HTML semântico, CSS modular (variáveis em `:root`, Grid e Flexbox) e JavaScript puro (sem framework).

---

## Como rodar

### Pré-requisitos

- Node.js 20 ou mais recente.
- Um banco PostgreSQL (o projeto usa o Neon, mas qualquer PostgreSQL funciona).

### Passo a passo

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Crie um arquivo `.env` na raiz do projeto:

   ```env
   DATABASE_URL="postgresql://usuario:senha@host/banco?sslmode=require"
   SESSION_SECRET="um-texto-longo-e-aleatorio"
   # Opcional: fuso usado nas datas e nos períodos dos relatórios (padrão: America/Sao_Paulo)
   FUSO_HORARIO="America/Sao_Paulo"
   ```

   Sem `SESSION_SECRET`, o sistema usa um valor de desenvolvimento e mostra um aviso no terminal.

3. Crie as tabelas no banco (e rode de novo sempre que houver uma migration nova em `prisma/migrations/`):

   ```bash
   npx prisma migrate deploy
   ```

4. (Opcional) Preencha o banco com dados de exemplo: perfis, filas, categorias, usuários, chamados e artigos. Os usuários e a senha de teste estão em `prisma/seed.js`.

   ```bash
   npx prisma db seed
   ```

5. Suba o servidor:

   ```bash
   npm run dev
   ```

   Acesse <http://localhost:3000>. O `npm run dev` reinicia o servidor a cada alteração; use `npm start` para rodar sem isso.

---

## Estrutura de Pastas

```text
Project_HelpDesk/
├── server.js                  # Servidor Express: configuração, sessão e todas as rotas
├── lib/
│   ├── prisma.js              # Instância única do PrismaClient
│   ├── formatadores.js        # Datas, iniciais e rótulos de status/prioridade/perfil usados pelas views
│   └── transicoes.js          # Máquina de estados do chamado: quem pode mudar para qual status
├── prisma/
│   ├── schema.prisma          # Modelo de dados (tabelas, relações e enums)
│   ├── migrations/            # Histórico de alterações do banco
│   └── seed.js                # Dados de exemplo
├── views/                     # Telas EJS
│   ├── layout.ejs             # Layout comum: topo, menu lateral e faixa de erro
│   ├── login.ejs              # Tela de login (não usa o layout)
│   ├── dashboard.ejs
│   ├── chamados.ejs
│   ├── novo-chamado.ejs
│   ├── detalhes-chamado.ejs
│   ├── base-conhecimento.ejs
│   ├── relatorios.ejs
│   └── administracao.ejs
└── public/                    # Arquivos estáticos
    ├── css/                   # base.css (variáveis), layout.css, componentes.css e um CSS por tela
    ├── js/                    # utils.js (funções compartilhadas), layout.js e um script por tela
    └── imagens/               # Logos, favicon e fundo do login
```

---

## Segurança

- Senhas guardadas com hash bcrypt; um novo ID de sessão é gerado a cada login (evita *session fixation*).
- Cookie da sessão `httpOnly` e `sameSite: "lax"`.
- Sessões guardadas no PostgreSQL (tabela `session`, pacote [connect-pg-simple](https://github.com/voxpelli/node-connect-pg-simple)): reiniciar o servidor não desloga ninguém, e as sessões expiradas (8 h) são apagadas a cada 15 minutos.
- **Proteção CSRF:** cada sessão tem um token aleatório, enviado em todo formulário `POST` (campo escondido `_csrf`) e conferido pelo servidor. Se a sessão expirar com a página aberta, o envio é recusado com uma mensagem pedindo para tentar de novo.
- Perfis conferidos no servidor em cada rota restrita (esconder um botão não basta).

---

## Limitações conhecidas

Aparecem na tela marcados como **"em breve"** (desabilitados):

- Anexos, "Ativo relacionado" e abrir chamado em nome de outra pessoa, no novo chamado.
- Login com Active Directory, "Lembrar de mim" e "Esqueci minha senha".
- Busca global no topo e botão "Suporte".
- Editar usuário na Administração.

Regras que ainda estão simplificadas:

- O técnico vê **todos** os chamados (o filtro pelas filas dele virá com as permissões por perfil, na fase 2). O solicitante já vê só os próprios.
- "Aguardando" ainda não pede o motivo da espera, e o SLA não pausa nesse status.
- A solução é registrada como comentário (ainda não é uma entidade própria), e não há fechamento automático.
- Um chamado fechado não pode ser reaberto; se o problema voltar, abre-se um chamado novo.
- O SLA é calculado em horas corridas, a partir das horas da categoria (não considera a prioridade nem o horário comercial).
- O logout é um link (`GET`), então não passa pela proteção CSRF.
- Os perfis são fixos (Admin, Técnico e Solicitante).
