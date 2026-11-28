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
| Chamados | `/chamados` | Lista com filtros simultâneos (status, fila, categoria, prioridade, técnico e busca) e paginação no navegador |
| Novo chamado | `/novo-chamado` | Abertura de chamado. O prazo de SLA vem das horas definidas na categoria |
| Detalhes do chamado | `/chamado/:id` | Comentários (públicos ou notas internas), histórico de alterações, mudança de status e atribuição de técnico |
| Base de conhecimento | `/base-conhecimento` | Artigos publicados, com busca por texto e filtro por categoria |
| Relatórios | `/relatorios` | Total, resolvidos, tempo médio de resolução (TMR), % de SLA cumprido e desempenho por técnico, por período |
| Administração | `/administracao` | Lista de usuários, filas e categorias, e cadastro de usuários |

### Perfis de acesso

Todas as rotas, exceto o login, exigem um usuário logado.

| Ação | Admin | Técnico | Solicitante |
|---|---|---|---|
| Abrir chamado, comentar, ver a base de conhecimento | ✅ | ✅ | ✅ |
| Ver e criar notas internas | ✅ | ✅ | |
| Mudar status e atribuir técnico | ✅ | ✅ | |
| Relatórios | ✅ | ✅ | |
| Administração e cadastro de usuários | ✅ | | |

---

## Tecnologias

- **Back-end:** Node.js, [Express 5](https://expressjs.com/), [express-session](https://github.com/expressjs/session) e [bcryptjs](https://github.com/dcodeIO/bcrypt.js).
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
   ```

   Sem `SESSION_SECRET`, o sistema usa um valor de desenvolvimento e mostra um aviso no terminal.

3. Crie as tabelas no banco:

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
│   └── formatadores.js        # Datas, iniciais e rótulos de status/prioridade/perfil usados pelas views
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

## Limitações conhecidas

O que aparece na tela, mas ainda **não funciona**:

- Anexos no novo chamado: a área de upload existe, mas os arquivos não são enviados.
- Campos "Solicitante" e "Ativo relacionado" do novo chamado: as opções são de exemplo e o servidor ignora os valores. O solicitante é sempre o usuário logado.
- Login: "Origem de login (Active Directory)", "Lembrar de mim" e "Esqueci minha senha".
- Busca global no topo, lista de filas no menu lateral e botão "Suporte".
- Editar usuário na Administração.

Regras que ainda estão simplificadas:

- Qualquer usuário logado vê **todos** os chamados (ainda não há filtro por solicitante ou fila).
- O status pode ir de qualquer valor para qualquer outro (ainda não há máquina de estados).
- O SLA é calculado em horas corridas, a partir das horas da categoria (não considera a prioridade nem o horário comercial).
- O número do chamado (`INC-1001`…) é gerado pela contagem de chamados; dois chamados criados no mesmo instante podem colidir.
- A sessão fica na memória do servidor: reiniciar o servidor desloga todo mundo.
- Os perfis são fixos (Admin, Técnico e Solicitante).
