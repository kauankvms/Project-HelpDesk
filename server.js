// Carrega as variáveis do arquivo .env (DATABASE_URL, SESSION_SECRET) antes de tudo
require("dotenv").config();

// Fuso horário do sistema. Vale para formatar datas e para os limites de "hoje" e "este mês"
// nos relatórios, mesmo num servidor configurado em UTC. Pode ser trocado com FUSO_HORARIO no .env.
process.env.TZ = process.env.FUSO_HORARIO || "America/Sao_Paulo";

const crypto = require("crypto");
const express = require("express");
const expressLayouts = require("express-ejs-layouts");
const path = require("path");
const prisma = require("./lib/prisma");
const formatadores = require("./lib/formatadores");
const {
  acoesDisponiveis,
  validarTransicao,
  ehEstadoFinal,
} = require("./lib/transicoes");
const {
  registrarAuditoria,
  registrarAuditoriaSemBloquear,
} = require("./lib/auditoria");
const { limparCacheConfiguracoes } = require("./lib/configuracoes");
const bcrypt = require("bcryptjs");
const session = require("express-session");
// Store que guarda as sessões na tabela "session" do PostgreSQL (migration sessoes_no_banco)
const PgSessionStore = require("connect-pg-simple")(session);

const app = express();
const PORT = 3000;

// ==========================================
// CONSTANTES E FUNÇÕES AUXILIARES
// ==========================================

// Perfis que fazem parte da equipe de atendimento (atendem chamados e veem notas internas)
const PERFIS_EQUIPE = ["ADMIN", "TECNICO"];

// Status válidos do chamado e o texto amigável usado no histórico
const NOMES_STATUS = {
  ABERTO: "Aberto",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO: "Aguardando",
  RESOLVIDO: "Resolvido",
  FECHADO: "Fechado",
  CANCELADO: "Cancelado",
};

// Texto gravado no histórico quando alguém adiciona uma nota interna.
// Também é usado para esconder esses registros de quem não é da equipe.
const ACAO_NOTA_INTERNA = "Adicionou uma nota interna";

function ehEquipe(usuario) {
  return Boolean(usuario) && PERFIS_EQUIPE.includes(usuario.perfil);
}

// Filtro (where do Prisma) com os chamados que o usuário pode ver.
// Usado em TODA consulta de chamados que um solicitante alcança: listagem, dashboard,
// detalhe, comentário e status. Ver "Visibilidade e Escopo" no vault.
// - Solicitante: só os chamados que ele abriu.
// - Equipe (admin e técnico): todos. O filtro por fila do técnico virá com o RBAC (fase 2).
function filtroChamadosVisiveis(usuario) {
  if (ehEquipe(usuario)) return {};
  return { solicitanteId: usuario.id };
}

// Converte um valor vindo de formulário/URL em inteiro positivo, ou null se for inválido
function paraIdValido(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

// Aceita apenas datas no formato AAAA-MM-DD que existam de fato
function ehDataValida(texto) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(texto || "") &&
    !Number.isNaN(new Date(`${texto}T00:00:00`).getTime())
  );
}

// Classifica o SLA de um chamado no momento "agora":
// "cumprido" ou "violado" quando já dá para saber; null quando ainda está dentro do prazo.
// Chamados cancelados não entram na conta do SLA.
function avaliarSla(chamado, agora) {
  if (!chamado.slaVencimento || chamado.status === "CANCELADO") return null;
  const limite = new Date(chamado.slaVencimento);
  const encerrado =
    chamado.status === "RESOLVIDO" || chamado.status === "FECHADO";

  if (encerrado) {
    const momentoResolucao = chamado.resolvidoEm
      ? new Date(chamado.resolvidoEm)
      : new Date(chamado.atualizadoEm);
    return momentoResolucao > limite ? "violado" : "cumprido";
  }
  return agora > limite ? "violado" : null;
}

// Monta o conic-gradient do gráfico de rosca.
// "fatias" é uma lista de { quantidade, cor } na ordem em que devem aparecer.
function montarGradienteRosca(fatias) {
  const total = fatias.reduce((soma, fatia) => soma + fatia.quantidade, 0);
  if (total === 0) return "conic-gradient(#e2e8f0 0% 100%)";

  let inicio = 0;
  const partes = fatias.map((fatia, indice) => {
    const ultimaFatia = indice === fatias.length - 1;
    const fim = ultimaFatia
      ? 100
      : inicio + Math.round((fatia.quantidade / total) * 100);
    const parte = `${fatia.cor} ${inicio}% ${fim}%`;
    inicio = fim;
    return parte;
  });
  return `conic-gradient(${partes.join(", ")})`;
}

// Usuários ativos que podem ser atribuídos a um chamado
function buscarTecnicosAtivos() {
  return prisma.usuario.findMany({
    where: { ativo: true, perfil: { nome: { in: PERFIS_EQUIPE } } },
    orderBy: { nome: "asc" },
  });
}

// Configuração do EJS e do Layout Mestre
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(expressLayouts);
app.set("layout", "layout"); //Usa views/layout.ejs por padrão

// Funções de formatação (datas, iniciais, rótulos de status...) disponíveis em todas as views
Object.assign(app.locals, formatadores);

// Disponibiliza arquivos estáticos (CSS, JS, Imagens da pasta public)
app.use(express.static(path.join(__dirname, "public")));

// Para receber dados enviados por formulários (POST)
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Configuração da Sessão de Usuário
// O segredo deve vir do .env (SESSION_SECRET). O valor fixo abaixo serve só para desenvolvimento.
if (!process.env.SESSION_SECRET) {
  console.warn(
    "⚠️ SESSION_SECRET não definido no .env. Usando o segredo de desenvolvimento.",
  );
}
// Onde as sessões ficam guardadas:
// - com DATABASE_URL (sempre, no uso normal): na tabela "session" do PostgreSQL,
//   então reiniciar o servidor não desloga ninguém;
// - sem DATABASE_URL (só nos testes com banco simulado): na memória do processo.
let storeSessao;
if (process.env.DATABASE_URL) {
  storeSessao = new PgSessionStore({
    conString: process.env.DATABASE_URL,
    tableName: "session",
    createTableIfMissing: false, // a tabela vem da migration, não é criada pelo pacote
    pruneSessionInterval: 60 * 15, // a cada 15 minutos apaga as sessões expiradas
    errorLog: (...detalhes) =>
      console.error("Erro na store de sessões:", ...detalhes),
  });
} else {
  console.warn(
    "⚠️ DATABASE_URL não definido: as sessões ficam na memória (uso só em testes).",
  );
}

app.use(
  session({
    store: storeSessao, // undefined = memória (padrão do express-session)
    secret: process.env.SESSION_SECRET || "helpdesk-segredo-desenvolvimento",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 8 }, // Sessão válida por 8 horas
  }),
);

// Disponibiliza para todas as telas o usuário logado e a mensagem de erro da URL (?erro=...)
app.use((req, res, next) => {
  res.locals.usuarioLogado = req.session.usuario || null;
  res.locals.mensagemErro =
    typeof req.query.erro === "string" ? req.query.erro : null;
  next();
});

// ==========================================
// PROTEÇÃO CSRF (token por sessão)
// ==========================================
// Cada sessão recebe um token aleatório. Todo formulário POST envia esse token
// no campo escondido "_csrf", e o servidor confere se ele é igual ao da sessão.
// Um site malicioso consegue fazer o navegador enviar o cookie da sessão,
// mas não consegue ler o token, então o pedido dele é recusado.
app.use((req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;
  next();
});

function tokenCsrfValido(tokenEnviado, tokenSessao) {
  if (typeof tokenEnviado !== "string" || typeof tokenSessao !== "string") {
    return false;
  }
  const enviado = Buffer.from(tokenEnviado);
  const esperado = Buffer.from(tokenSessao);
  // timingSafeEqual compara sem "vazar" pelo tempo de resposta quantos caracteres acertaram
  return (
    enviado.length === esperado.length &&
    crypto.timingSafeEqual(enviado, esperado)
  );
}

app.use((req, res, next) => {
  if (req.method !== "POST") return next();
  if (tokenCsrfValido(req.body?._csrf, req.session.csrfToken)) return next();

  console.warn(`⚠️ Token CSRF inválido em POST ${req.path}`);
  // Também acontece quando a sessão expira com a página aberta (ou o servidor reinicia)
  const destino = req.session.usuario ? "/dashboard" : "/";
  return res.redirect(
    `${destino}?erro=Sua sessão expirou ou o formulário é inválido. Tente novamente.`,
  );
});

// ==========================================
// ROTAS DO SISTEMA
// ==========================================

// ==========================================
// AUTENTICAÇÃO: TELA DE LOGIN (GET)
// ==========================================
app.get("/", (req, res) => {
  // Se já estiver logado, redireciona direto para o Dashboard
  if (req.session.usuario) {
    return res.redirect("/dashboard");
  }

  const erro = req.query.erro || null;
  res.render("login", { layout: false, title: "Login - Help Desk", erro });
});

// ==========================================
// AUTENTICAÇÃO: PROCESSAR LOGIN (POST)
// ==========================================
app.post("/login", async (req, res) => {
  try {
    const { email, senha } = req.body;

    if (!email || !senha) {
      return res.redirect("/?erro=Preencha todos os campos.");
    }

    const emailFormatado = email.trim().toLowerCase();

    // 1. Busca o usuário no banco pelo e-mail
    const usuarioEncontrado = await prisma.usuario.findUnique({
      where: { email: emailFormatado },
      include: { perfil: true },
    });

    if (!usuarioEncontrado || !usuarioEncontrado.ativo) {
      await registrarAuditoriaSemBloquear({
        req,
        usuarioId: usuarioEncontrado?.id ?? null,
        acao: "auth.login_falhou",
        entidade: "usuario",
        entidadeId: usuarioEncontrado?.id ?? null,
        depois: {
          email: emailFormatado,
          motivo: usuarioEncontrado ? "usuario_inativo" : "email_inexistente",
        },
      });
      return res.redirect("/?erro=Usuário ou senha inválidos.");
    }

    // 2. Compara a senha digitada com o hash criptografado no banco
    const senhaValida = await bcrypt.compare(senha, usuarioEncontrado.senha);

    if (!senhaValida) {
      await registrarAuditoriaSemBloquear({
        req,
        usuarioId: usuarioEncontrado.id,
        acao: "auth.login_falhou",
        entidade: "usuario",
        entidadeId: usuarioEncontrado.id,
        depois: { email: emailFormatado, motivo: "senha_incorreta" },
      });
      return res.redirect("/?erro=Usuário ou senha inválidos.");
    }

    // 3. Gera um novo ID de sessão (evita session fixation) e salva os dados do usuário nela
    req.session.regenerate((erroSessao) => {
      if (erroSessao) {
        console.error("Erro ao criar a sessão do login:", erroSessao);
        return res.redirect("/?erro=Erro interno ao tentar fazer login.");
      }

      req.session.usuario = {
        id: usuarioEncontrado.id,
        nome: usuarioEncontrado.nome,
        email: usuarioEncontrado.email,
        cargo: usuarioEncontrado.cargo,
        perfil: usuarioEncontrado.perfil.nome, // 'ADMIN', 'TECNICO' ou 'SOLICITANTE'
      };

      console.log(
        `🔑 Login bem-sucedido: ${usuarioEncontrado.nome} (${usuarioEncontrado.email})`,
      );
      registrarAuditoriaSemBloquear({
        req,
        usuarioId: usuarioEncontrado.id,
        acao: "auth.login",
        entidade: "usuario",
        entidadeId: usuarioEncontrado.id,
      });
      req.session.save(() => res.redirect("/dashboard"));
    });
  } catch (error) {
    console.error("Erro no processamento do login:", error);
    res.redirect("/?erro=Erro interno ao tentar fazer login.");
  }
});

// ==========================================
// AUTENTICAÇÃO: SAIR DO SISTEMA (LOGOUT)
// ==========================================
app.get("/logout", async (req, res) => {
  const usuarioId = req.session.usuario?.id;

  if (usuarioId) {
    await registrarAuditoriaSemBloquear({
      req,
      usuarioId,
      acao: "auth.logout",
      entidade: "usuario",
      entidadeId: usuarioId,
    });
  }

  req.session.destroy(() => {
    res.redirect("/");
  });
});

// ==========================================
// MIDDLEWARE DE PROTEÇÃO DE ROTAS (AUTH GUARD)
// ==========================================
// A partir deste ponto, todas as rotas exigem usuário autenticado
app.use((req, res, next) => {
  if (req.session && req.session.usuario) {
    return next(); // Usuário autenticado, pode prosseguir
  }
  // Bloqueia e redireciona para a tela de login
  return res.redirect("/?erro=Faça login para acessar o sistema.");
});

// Filas ativas para o menu lateral do layout (só nas telas, isto é, pedidos GET)
app.use(async (req, res, next) => {
  if (req.method !== "GET") return next();
  try {
    res.locals.filasMenu = await prisma.fila.findMany({
      where: { ativo: true },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    });
  } catch (error) {
    // O menu não pode derrubar a tela: sem as filas, ele só fica vazio
    console.error("Erro ao carregar as filas do menu:", error);
    res.locals.filasMenu = [];
  }
  next();
});

// -------------------------------------------------
// Middleware de controle de papéis (RBAC)
// -------------------------------------------------
function exigirPerfil(...roles) {
  return (req, res, next) => {
    const usuario = req.session.usuario;
    if (!usuario) {
      // Não deveria acontecer (o auth guard já protege), mas garante
      return res.redirect("/?erro=Faça login para acessar o sistema.");
    }
    if (roles.includes(usuario.perfil)) {
      return next(); // papel permitido
    }
    // Papel não autorizado: volta ao Dashboard com a mensagem.
    // (Mandar para "/" perderia a mensagem, porque "/" redireciona quem já está logado.)
    return res.redirect(
      "/dashboard?erro=Acesso negado: seu perfil não tem permissão para esta área.",
    );
  };
}

// Dashboard
app.get("/dashboard", async (req, res) => {
  try {
    // Solicitante vê no dashboard só os números dos próprios chamados
    const visiveis = filtroChamadosVisiveis(req.session.usuario);

    // 1. Contagens de KPIs por status (uma única consulta agrupada)
    const contagemPorStatus = await prisma.chamado.groupBy({
      by: ["status"],
      where: visiveis,
      _count: { _all: true },
    });
    const quantidadeDoStatus = (status) =>
      contagemPorStatus.find((grupo) => grupo.status === status)?._count._all ||
      0;

    const kpis = {
      abertos: quantidadeDoStatus("ABERTO"),
      emAndamento: quantidadeDoStatus("EM_ANDAMENTO"),
      aguardando: quantidadeDoStatus("AGUARDANDO"),
      resolvidos: quantidadeDoStatus("RESOLVIDO"),
      fechados: quantidadeDoStatus("FECHADO"),
      cancelados: quantidadeDoStatus("CANCELADO"),
    };
    kpis.total =
      kpis.abertos +
      kpis.emAndamento +
      kpis.aguardando +
      kpis.resolvidos +
      kpis.fechados +
      kpis.cancelados;

    const gradienteRosca = montarGradienteRosca([
      { quantidade: kpis.abertos, cor: "var(--cor-status-aberto)" },
      { quantidade: kpis.emAndamento, cor: "var(--cor-status-em-andamento)" },
      { quantidade: kpis.aguardando, cor: "var(--cor-status-aguardando)" },
      { quantidade: kpis.resolvidos, cor: "var(--cor-status-resolvido)" },
      { quantidade: kpis.fechados, cor: "var(--cor-status-fechado)" },
      { quantidade: kpis.cancelados, cor: "var(--cor-status-cancelado)" },
    ]);

    // 2. Chamados agrupados por Categoria (contando só os chamados visíveis)
    const categorias = await prisma.categoria.findMany({
      where: { ativo: true },
      include: {
        _count: {
          select: { chamados: { where: visiveis } },
        },
      },
      orderBy: { nome: "asc" },
    });
    // 3. Últimos 5 chamados recentes
    const chamadosRecentes = await prisma.chamado.findMany({
      where: visiveis,
      take: 5,
      orderBy: { criadoEm: "desc" },
      include: {
        solicitante: true,
        fila: true,
        categoria: true,
      },
    });
    // 4. Data e hora formatadas para a saudação
    const agora = new Date();
    const opcoesData = { day: "numeric", month: "long", year: "numeric" };
    const dataExtenso = agora.toLocaleDateString("pt-BR", opcoesData);
    const diaSemana = agora.toLocaleDateString("pt-BR", { weekday: "long" });
    const diaCapitalizado =
      diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1);
    const horaFormatada = agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const dataHoraExtenso = `${diaCapitalizado}, ${horaFormatada}`;
    res.render("dashboard", {
      title: "Dashboard",
      paginaAtiva: "dashboard",
      caminho: ["Dashboard"],
      kpis,
      gradienteRosca,
      categorias,
      chamadosRecentes,
      dataExtenso,
      dataHoraExtenso,
    });
  } catch (error) {
    console.error("Erro ao carregar Dashboard:", error);
    res.status(500).send("Erro interno ao carregar o Dashboard.");
  }
});

// Listagem de Chamados
app.get("/chamados", async (req, res) => {
  try {
    const chamados = await prisma.chamado.findMany({
      // Solicitante vê só os próprios chamados
      where: filtroChamadosVisiveis(req.session.usuario),
      include: {
        solicitante: true,
        tecnico: true,
        fila: true,
        categoria: true,
      },
      orderBy: { criadoEm: "desc" },
    });
    const filas = await prisma.fila.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });
    const categorias = await prisma.categoria.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });
    // Técnicos para o filtro da listagem
    const tecnicos = await buscarTecnicosAtivos();
    // ?fila=<id> (links do menu lateral) já abre a lista filtrada por essa fila
    const filaSelecionada = paraIdValido(req.query.fila);
    res.render("chamados", {
      title: "Chamados",
      paginaAtiva: "chamados",
      caminho: ["Chamados", "Todos os Chamados"],
      chamados,
      filas,
      categorias,
      tecnicos,
      filaSelecionada,
    });
  } catch (error) {
    console.error("Erro ao listar chamados:", error);
    res.status(500).send("Erro interno ao carregar chamados.");
  }
});

// Novo Chamado
// ==========================================
// ROTA 1: EXIBE A TELA DE NOVO CHAMADO (GET)
// ==========================================
app.get("/novo-chamado", async (req, res) => {
  try {
    const filas = await prisma.fila.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });

    const categorias = await prisma.categoria.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });

    res.render("novo-chamado", {
      title: "Novo Chamado",
      paginaAtiva: "novo-chamado",
      filas,
      categorias,
    });
  } catch (error) {
    console.error("Erro ao carregar dados para novo chamado:", error);
    res.status(500).send("Erro interno ao carregar a página.");
  }
});

// =======================================================
// ROTA 2: RECEBE O FORMULÁRIO E SALVA NO BANCO (POST)
// =======================================================
app.post("/novo-chamado", async (req, res) => {
  try {
    const { titulo, descricao, prioridade, categoriaId, filaId } = req.body;

    // 1. Valida os campos obrigatórios (o "required" do HTML pode ser contornado)
    const tituloLimpo = typeof titulo === "string" ? titulo.trim() : "";
    const descricaoLimpa =
      typeof descricao === "string" ? descricao.trim() : "";
    const idCategoria = paraIdValido(categoriaId);
    const idFila = paraIdValido(filaId);

    // Fila e categoria são obrigatórias também no banco (migration integridade_chamados)
    if (!tituloLimpo || !descricaoLimpa || !idCategoria || !idFila) {
      return res.redirect(
        "/novo-chamado?erro=Preencha o título, a descrição, a fila e a categoria.",
      );
    }

    // Mapeia os valores do HTML ("alta", "critica", etc.) para o Enum do PostgreSQL
    const mapaPrioridade = {
      baixa: "BAIXA",
      media: "MEDIA",
      alta: "ALTA",
      critica: "CRITICA",
    };
    const prioridadeValida =
      mapaPrioridade[prioridade?.toLowerCase()] || "MEDIA";

    // 2. Confere se a categoria e a fila existem e estão ativas
    const categoria = await prisma.categoria.findFirst({
      where: { id: idCategoria, ativo: true },
    });
    if (!categoria) {
      return res.redirect("/novo-chamado?erro=Categoria inválida.");
    }
    const fila = await prisma.fila.findFirst({
      where: { id: idFila, ativo: true },
    });
    if (!fila) {
      return res.redirect("/novo-chamado?erro=Fila de atendimento inválida.");
    }

    // 3. O prazo de SLA vem das horas definidas na categoria (horas corridas)
    const slaVencimento = new Date(
      Date.now() + categoria.slaHoras * 60 * 60 * 1000,
    );

    // 4. Pega o próximo número da sequence do banco (ex: INC-1003).
    // A sequence nunca repete um valor, mesmo com dois chamados criados ao mesmo tempo.
    // Se a gravação falhar, o número fica "pulado": é o comportamento esperado de uma sequence.
    const [{ proximo }] =
      await prisma.$queryRaw`SELECT nextval('chamado_numero_seq')::int AS proximo`;
    const proximoNumero = `INC-${proximo}`;

    // 5. O solicitante é o usuário logado
    const solicitanteId = req.session.usuario.id;

    // 6. Grava o chamado e o primeiro registro de histórico
    const novoChamado = await prisma.chamado.create({
      data: {
        numero: proximoNumero,
        titulo: tituloLimpo,
        descricao: descricaoLimpa,
        prioridade: prioridadeValida,
        status: "ABERTO",
        categoriaId: idCategoria,
        filaId: idFila,
        solicitanteId: solicitanteId,
        slaVencimento,
        historicos: {
          create: {
            acao: "Chamado criado com status Aberto",
            campo: "status",
            valorNovo: "Aberto",
            usuarioId: solicitanteId,
          },
        },
      },
    });

    console.log(`✅ Chamado ${novoChamado.numero} gravado com sucesso!`);

    // Redireciona o usuário para a página de listagem de chamados
    res.redirect("/chamados");
  } catch (error) {
    console.error("Erro ao salvar chamado no banco:", error);
    res.status(500).send("Erro interno ao salvar o chamado.");
  }
});

// Detalhes de um Chamado
app.get(["/detalhes-chamado", "/chamado/:id"], async (req, res) => {
  try {
    const usuarioEhEquipe = ehEquipe(req.session.usuario);

    // Quem não é da equipe não vê notas internas nem o registro delas no histórico
    const includeChamado = {
      solicitante: true,
      tecnico: true,
      fila: true,
      categoria: true,
      comentarios: {
        where: usuarioEhEquipe ? undefined : { ehInterno: false },
        include: { autor: true },
        orderBy: { criadoEm: "asc" },
      },
      historicos: {
        where: usuarioEhEquipe
          ? undefined
          : { NOT: { acao: ACAO_NOTA_INTERNA } },
        include: { usuario: true },
        orderBy: { criadoEm: "desc" },
      },
    };

    let chamado = null;

    // Chamados que este usuário pode ver (solicitante: só os próprios)
    const visiveis = filtroChamadosVisiveis(req.session.usuario);

    if (req.params.id !== undefined) {
      // /chamado/:id — o chamado precisa existir E ser visível para o usuário.
      // Chamado de outra pessoa recebe a mesma mensagem de "não encontrado":
      // assim o solicitante nem descobre se aquele número existe.
      const idChamado = paraIdValido(req.params.id);
      if (idChamado) {
        chamado = await prisma.chamado.findFirst({
          where: { id: idChamado, ...visiveis },
          include: includeChamado,
        });
      }
      if (!chamado) {
        return res.redirect("/chamados?erro=Chamado não encontrado.");
      }
    } else {
      // /detalhes-chamado (rota antiga, sem ID): abre o chamado visível criado mais recentemente
      chamado = await prisma.chamado.findFirst({
        where: visiveis,
        orderBy: { criadoEm: "desc" },
        include: includeChamado,
      });
      if (!chamado) {
        return res.redirect("/chamados");
      }
    }

    // Técnicos e admins disponíveis para atribuição
    const tecnicos = await buscarTecnicosAtivos();

    res.render("detalhes-chamado", {
      title: `Chamado #${chamado.numero}`,
      paginaAtiva: "chamados",
      caminho: ["Chamados", `#${chamado.numero}`],
      chamado,
      tecnicos,
      usuarioEhEquipe,
      // Só as mudanças de status que este usuário pode fazer agora (máquina de estados)
      acoesStatus: acoesDisponiveis(chamado, req.session.usuario),
      // Fechado e Cancelado são somente leitura: sem comentários nem reatribuição
      chamadoEncerrado: ehEstadoFinal(chamado.status),
    });
  } catch (error) {
    console.error("Erro ao carregar detalhes do chamado:", error);
    res.status(500).send("Erro interno ao carregar detalhes do chamado.");
  }
});

// =======================================================
// ROTA: ADICIONAR COMENTÁRIO AO CHAMADO (POST)
// =======================================================
app.post("/chamado/:id/comentario", async (req, res) => {
  try {
    const chamadoId = paraIdValido(req.params.id);
    const { conteudo, tipoComentario } = req.body;

    if (!chamadoId) {
      return res.redirect("/chamados?erro=Chamado não encontrado.");
    }
    if (typeof conteudo !== "string" || !conteudo.trim()) {
      return res.redirect(`/chamado/${chamadoId}`);
    }

    // Só comenta em chamado que pode ver (solicitante: só nos próprios)
    const chamadoExiste = await prisma.chamado.findFirst({
      where: { id: chamadoId, ...filtroChamadosVisiveis(req.session.usuario) },
      select: { id: true, status: true },
    });
    if (!chamadoExiste) {
      return res.redirect("/chamados?erro=Chamado não encontrado.");
    }
    if (ehEstadoFinal(chamadoExiste.status)) {
      return res.redirect(
        `/chamado/${chamadoId}?erro=Este chamado já foi encerrado e não aceita novos comentários.`,
      );
    }

    // Pega o ID do usuário atualmente logado
    const autorId = req.session.usuario.id;

    // Só a equipe de atendimento pode registrar notas internas
    const ehInterno =
      tipoComentario === "interno" && ehEquipe(req.session.usuario);

    // Grava o comentário e o registro no histórico juntos (ou nenhum dos dois)
    await prisma.$transaction([
      prisma.comentario.create({
        data: {
          conteudo: conteudo.trim(),
          ehInterno,
          chamadoId,
          autorId,
        },
      }),
      prisma.historico.create({
        data: {
          acao: ehInterno ? ACAO_NOTA_INTERNA : "Enviou uma resposta pública",
          campo: "comentario",
          chamadoId,
          usuarioId: autorId,
        },
      }),
    ]);

    console.log(`💬 Novo comentário gravado no chamado #${chamadoId}`);
    res.redirect(`/chamado/${chamadoId}`);
  } catch (error) {
    console.error("Erro ao salvar comentário:", error);
    res.status(500).send("Erro interno ao salvar comentário.");
  }
});

// =======================================================
// ROTA: ATRIBUIR TÉCNICO AO CHAMADO (POST)
// =======================================================
app.post(
  "/chamado/:id/atribuir",
  exigirPerfil(...PERFIS_EQUIPE),
  async (req, res) => {
    try {
      const chamadoId = paraIdValido(req.params.id);
      if (!chamadoId) {
        return res.redirect("/chamados?erro=Chamado não encontrado.");
      }

      const { tecnicoId } = req.body;
      const novoTecnicoId = tecnicoId ? paraIdValido(tecnicoId) : null;

      const chamadoAtual = await prisma.chamado.findUnique({
        where: { id: chamadoId },
        include: { tecnico: true },
      });

      if (!chamadoAtual) {
        return res.redirect("/chamados?erro=Chamado não encontrado.");
      }
      if (ehEstadoFinal(chamadoAtual.status)) {
        return res.redirect(
          `/chamado/${chamadoId}?erro=Este chamado já foi encerrado e não pode ser reatribuído.`,
        );
      }

      // O técnico escolhido precisa existir, estar ativo e ser da equipe
      let nomeNovoTecnico = "Não atribuído";
      if (tecnicoId) {
        const tecnico = novoTecnicoId
          ? await prisma.usuario.findFirst({
              where: {
                id: novoTecnicoId,
                ativo: true,
                perfil: { nome: { in: PERFIS_EQUIPE } },
              },
            })
          : null;
        if (!tecnico) {
          return res.redirect(`/chamado/${chamadoId}?erro=Técnico inválido.`);
        }
        nomeNovoTecnico = tecnico.nome;
      }

      const autorId = req.session.usuario.id;

      // Atualiza o chamado e registra no histórico juntos (ou nenhum dos dois)
      await prisma.$transaction([
        prisma.chamado.update({
          where: { id: chamadoId },
          data: { tecnicoId: novoTecnicoId },
        }),
        prisma.historico.create({
          data: {
            acao: novoTecnicoId
              ? `Atribuiu o chamado para o técnico ${nomeNovoTecnico}`
              : "Removeu a atribuição do chamado",
            campo: "tecnico",
            valorAntigo: chamadoAtual.tecnico
              ? chamadoAtual.tecnico.nome
              : "Não atribuído",
            valorNovo: nomeNovoTecnico,
            chamadoId,
            usuarioId: autorId,
          },
        }),
      ]);

      console.log(
        `👤 Chamado #${chamadoId} atribuído para: ${nomeNovoTecnico}`,
      );
      res.redirect(`/chamado/${chamadoId}`);
    } catch (error) {
      console.error("Erro ao atribuir técnico:", error);
      res.status(500).send("Erro interno ao atribuir técnico.");
    }
  },
);

// =======================================================
// ROTA: ATUALIZAR STATUS DO CHAMADO (POST)
// =======================================================
// Quem pode fazer cada mudança é decidido pela máquina de estados (lib/transicoes.js):
// equipe, admin e também o solicitante (cancelar, aceitar ou recusar a solução).
// Prefixo do comentário público criado quando a transição pede um texto
const PREFIXO_TEXTO_TRANSICAO = {
  RESOLVIDO: "Solução",
  CANCELADO: "Motivo do cancelamento",
  EM_ANDAMENTO: "Motivo da recusa da solução", // única transição com texto que vai para Em andamento
};

app.post("/chamado/:id/status", async (req, res) => {
  try {
    const chamadoId = paraIdValido(req.params.id);
    if (!chamadoId) {
      return res.redirect("/chamados?erro=Chamado não encontrado.");
    }

    const { novoStatus } = req.body;
    if (!NOMES_STATUS[novoStatus]) {
      return res.redirect(`/chamado/${chamadoId}?erro=Status inválido.`);
    }

    // Chamado de outra pessoa é tratado como inexistente para o solicitante
    const chamadoAtual = await prisma.chamado.findFirst({
      where: { id: chamadoId, ...filtroChamadosVisiveis(req.session.usuario) },
    });

    if (!chamadoAtual) {
      return res.redirect("/chamados?erro=Chamado não encontrado.");
    }

    // 1. A máquina de estados decide se esta pessoa pode fazer esta mudança agora
    const usuario = req.session.usuario;
    const validacao = validarTransicao(chamadoAtual, novoStatus, usuario);
    if (!validacao.permitida) {
      return res.redirect(
        `/chamado/${chamadoId}?erro=${encodeURIComponent(validacao.motivo)}`,
      );
    }
    const { transicao } = validacao;

    // 2. Ações como Resolver, Cancelar e Recusar solução exigem um texto
    const texto =
      typeof req.body.texto === "string" ? req.body.texto.trim() : "";
    if (transicao.texto && !texto) {
      const pedido =
        transicao.texto === "solucao"
          ? "Descreva como o problema foi resolvido."
          : "Informe a justificativa.";
      return res.redirect(
        `/chamado/${chamadoId}?erro=${encodeURIComponent(pedido)}`,
      );
    }

    // 3. Efeitos de cada transição (ver "Status do Chamado" no vault)
    const agora = new Date();
    const dadosAtualizados = { status: novoStatus };
    const historicosExtras = [];

    if (novoStatus === "EM_ANDAMENTO") {
      if (!chamadoAtual.primeiroAtendimentoEm) {
        dadosAtualizados.primeiroAtendimentoEm = agora;
      }
      // "Iniciar atendimento" sem responsável: quem iniciou assume o chamado
      if (chamadoAtual.status === "ABERTO" && !chamadoAtual.tecnicoId) {
        dadosAtualizados.tecnicoId = usuario.id;
        historicosExtras.push({
          acao: `${usuario.nome} assumiu o chamado`,
          campo: "tecnico",
          valorAntigo: "Não atribuído",
          valorNovo: usuario.nome,
        });
      }
      // Solução recusada: volta ao atendimento e conta como reabertura
      if (chamadoAtual.status === "RESOLVIDO") {
        dadosAtualizados.resolvidoEm = null;
        dadosAtualizados.qtdReaberturas = { increment: 1 };
      }
    }
    if (novoStatus === "ABERTO") {
      // "Devolver à fila": o chamado fica sem responsável
      dadosAtualizados.tecnicoId = null;
    }
    if (novoStatus === "RESOLVIDO") dadosAtualizados.resolvidoEm = agora;
    if (novoStatus === "FECHADO") dadosAtualizados.fechadoEm = agora;
    if (novoStatus === "CANCELADO") dadosAtualizados.canceladoEm = agora;

    // 4. Grava tudo junto (ou nada): chamado, histórico e o comentário com o texto
    const statusAntigoTexto = NOMES_STATUS[chamadoAtual.status];
    const statusNovoTexto = NOMES_STATUS[novoStatus];
    const operacoes = [
      prisma.chamado.update({
        where: { id: chamadoId },
        data: dadosAtualizados,
      }),
      prisma.historico.create({
        data: {
          acao: `Status alterado de ${statusAntigoTexto} para ${statusNovoTexto}`,
          campo: "status",
          valorAntigo: statusAntigoTexto,
          valorNovo: statusNovoTexto,
          chamadoId,
          usuarioId: usuario.id,
        },
      }),
      ...historicosExtras.map((historico) =>
        prisma.historico.create({
          data: { ...historico, chamadoId, usuarioId: usuario.id },
        }),
      ),
    ];
    if (transicao.texto) {
      operacoes.push(
        prisma.comentario.create({
          data: {
            conteudo: `${PREFIXO_TEXTO_TRANSICAO[novoStatus]}: ${texto}`,
            ehInterno: false,
            chamadoId,
            autorId: usuario.id,
          },
        }),
      );
    }
    await prisma.$transaction(operacoes);

    console.log(
      `🔄 Status do chamado #${chamadoId} alterado para: ${statusNovoTexto}`,
    );
    res.redirect(`/chamado/${chamadoId}`);
  } catch (error) {
    console.error("Erro ao atualizar status:", error);
    res.status(500).send("Erro interno ao atualizar status.");
  }
});

// Base de Conhecimento
app.get("/base-conhecimento", async (req, res) => {
  try {
    const artigos = await prisma.artigo.findMany({
      where: { publicado: true },
      include: {
        categoria: true,
        autor: true,
      },
      orderBy: { criadoEm: "desc" },
    });
    const categorias = await prisma.categoria.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });
    res.render("base-conhecimento", {
      title: "Base de conhecimento",
      paginaAtiva: "base-conhecimento",
      caminho: ["Base de conhecimento"],
      artigos,
      categorias,
    });
  } catch (error) {
    console.error("Erro ao carregar base de conhecimento:", error);
    res.status(500).send("Erro interno ao carregar a Base de Conhecimento.");
  }
});

// ==========================================
// RELATÓRIOS E INDICADORES DE DESEMPENHO (GET)
// ==========================================
app.get("/relatorios", exigirPerfil(...PERFIS_EQUIPE), async (req, res) => {
  try {
    const periodo = req.query.periodo || "semana";
    const dataInicioQuery = req.query.inicio;
    const dataFimQuery = req.query.fim;

    const agora = new Date();
    let dataFiltroInicio = null;
    let dataFiltroFim = null;

    if (dataInicioQuery && dataFimQuery) {
      // Período personalizado: as duas datas precisam ser válidas e em ordem
      if (
        !ehDataValida(dataInicioQuery) ||
        !ehDataValida(dataFimQuery) ||
        dataInicioQuery > dataFimQuery
      ) {
        return res.redirect("/relatorios?erro=Período personalizado inválido.");
      }
      dataFiltroInicio = new Date(`${dataInicioQuery}T00:00:00`);
      dataFiltroFim = new Date(`${dataFimQuery}T23:59:59`);
    } else if (periodo === "hoje") {
      dataFiltroInicio = new Date(agora);
      dataFiltroInicio.setHours(0, 0, 0, 0);
      dataFiltroFim = new Date(agora);
      dataFiltroFim.setHours(23, 59, 59, 999);
    } else if (periodo === "mes") {
      dataFiltroInicio = new Date(
        agora.getFullYear(),
        agora.getMonth(),
        1,
        0,
        0,
        0,
      );
      dataFiltroFim = new Date(
        agora.getFullYear(),
        agora.getMonth() + 1,
        0,
        23,
        59,
        59,
        999,
      );
    } else {
      // Padrão: "semana" = últimos 7 dias, contando hoje (hoje e os 6 dias anteriores)
      dataFiltroInicio = new Date(agora);
      dataFiltroInicio.setDate(dataFiltroInicio.getDate() - 6);
      dataFiltroInicio.setHours(0, 0, 0, 0);
      dataFiltroFim = new Date(agora);
      dataFiltroFim.setHours(23, 59, 59, 999);
    }

    // 1. Busca os chamados do intervalo selecionado.
    // Cancelados não entram nos indicadores (ver "Relatórios e Indicadores" no vault).
    const whereChamados = { status: { not: "CANCELADO" } };
    if (dataFiltroInicio && dataFiltroFim) {
      whereChamados.criadoEm = {
        gte: dataFiltroInicio,
        lte: dataFiltroFim,
      };
    }

    const chamados = await prisma.chamado.findMany({
      where: whereChamados,
      include: {
        categoria: true,
        tecnico: true,
      },
    });

    // 2. Cálculo dos KPIs Principais
    const totalChamados = chamados.length;
    const resolvidos = chamados.filter(
      (c) => c.status === "RESOLVIDO" || c.status === "FECHADO",
    );
    const totalResolvidos = resolvidos.length;

    // Tempo Médio de Resolução (TMR)
    let somaMinutosResolucao = 0;
    resolvidos.forEach((c) => {
      const fim = c.resolvidoEm
        ? new Date(c.resolvidoEm)
        : new Date(c.atualizadoEm);
      const diffMs = fim - new Date(c.criadoEm);
      somaMinutosResolucao += Math.max(0, Math.floor(diffMs / (1000 * 60)));
    });

    let tmrFormatado = "—";
    if (totalResolvidos > 0) {
      const mediaMinutos = Math.round(somaMinutosResolucao / totalResolvidos);
      const horas = Math.floor(mediaMinutos / 60);
      const minutos = mediaMinutos % 60;
      tmrFormatado = horas > 0 ? `${horas}h ${minutos}m` : `${minutos}m`;
    }

    // SLA Cumprido vs Violado (chamados ainda dentro do prazo não entram na conta)
    let slaViolado = 0;
    let slaCumpridoQtd = 0;

    chamados.forEach((c) => {
      const situacaoSla = avaliarSla(c, agora);
      if (situacaoSla === "violado") slaViolado++;
      if (situacaoSla === "cumprido") slaCumpridoQtd++;
    });

    const totalComAnaliseSla = slaCumpridoQtd + slaViolado;
    const slaPercentual =
      totalComAnaliseSla > 0
        ? Math.round((slaCumpridoQtd / totalComAnaliseSla) * 100)
        : null; // Sem chamados para medir: mostra "—" em vez de 100%

    // 3. Distribuição por Status (para o gráfico Rosca). FECHADO é contado junto com RESOLVIDO.
    const contagemStatus = {
      ABERTO: 0,
      EM_ANDAMENTO: 0,
      AGUARDANDO: 0,
      RESOLVIDO: 0,
    };

    chamados.forEach((c) => {
      if (c.status === "FECHADO") contagemStatus.RESOLVIDO++;
      else if (contagemStatus[c.status] !== undefined)
        contagemStatus[c.status]++;
    });

    // Calcula o gradiente da rosca direto no backend (à prova de quebras no EJS)
    const gradienteRosca = montarGradienteRosca([
      { quantidade: contagemStatus.ABERTO, cor: "var(--cor-status-aberto)" },
      {
        quantidade: contagemStatus.EM_ANDAMENTO,
        cor: "var(--cor-status-em-andamento)",
      },
      {
        quantidade: contagemStatus.AGUARDANDO,
        cor: "var(--cor-status-aguardando)",
      },
      {
        quantidade: contagemStatus.RESOLVIDO,
        cor: "var(--cor-status-resolvido)",
      },
    ]);

    // 4. Distribuição por Categoria (para o gráfico de barras)
    const todasCategorias = await prisma.categoria.findMany({
      where: { ativo: true },
      orderBy: { nome: "asc" },
    });

    const coresBarras = [
      "var(--cor-azul-principal)",
      "var(--cor-laranja)",
      "var(--cor-verde)",
      "var(--cor-status-aberto)",
      "var(--cor-cinza-outros)",
    ];

    const contagemPorCategoria = todasCategorias.map((cat, idx) => {
      const totalCat = chamados.filter((c) => c.categoriaId === cat.id).length;
      return {
        id: cat.id,
        nome: cat.nome,
        total: totalCat,
        cor: coresBarras[idx % coresBarras.length],
        percentual:
          totalChamados > 0 ? Math.round((totalCat / totalChamados) * 100) : 0,
      };
    });

    // 5. Desempenho por Técnico
    const tecnicos = await buscarTecnicosAtivos();

    const desempenhoTecnicos = tecnicos.map((tec) => {
      const atribuidos = chamados.filter((c) => c.tecnicoId === tec.id);
      const resolvidosTecnico = atribuidos.filter(
        (c) => c.status === "RESOLVIDO" || c.status === "FECHADO",
      );
      const emAberto = atribuidos.filter(
        (c) => c.status !== "RESOLVIDO" && c.status !== "FECHADO",
      );

      let somaMinutosTecnico = 0;
      resolvidosTecnico.forEach((c) => {
        const fim = c.resolvidoEm
          ? new Date(c.resolvidoEm)
          : new Date(c.atualizadoEm);
        somaMinutosTecnico += Math.max(
          0,
          Math.floor((fim - new Date(c.criadoEm)) / (1000 * 60)),
        );
      });

      let tmrTecnico = "—";
      if (resolvidosTecnico.length > 0) {
        const mediaMinutos = Math.round(
          somaMinutosTecnico / resolvidosTecnico.length,
        );
        const horas = Math.floor(mediaMinutos / 60);
        const minutos = mediaMinutos % 60;
        tmrTecnico = horas > 0 ? `${horas}h ${minutos}m` : `${minutos}m`;
      }

      // Mesma regra do SLA geral: só conta chamados cumpridos ou violados
      let slaCumpridoTec = 0;
      let totalSlaTec = 0;
      atribuidos.forEach((c) => {
        const situacaoSla = avaliarSla(c, agora);
        if (situacaoSla) totalSlaTec++;
        if (situacaoSla === "cumprido") slaCumpridoTec++;
      });

      const slaPercentualTec =
        totalSlaTec > 0
          ? Math.round((slaCumpridoTec / totalSlaTec) * 100)
          : null;

      return {
        id: tec.id,
        nome: tec.nome,
        iniciais: formatadores.obterIniciais(tec.nome),
        totalAtribuidos: atribuidos.length,
        totalResolvidos: resolvidosTecnico.length,
        totalAberto: emAberto.length,
        tmr: tmrTecnico,
        sla: slaPercentualTec,
      };
    });

    res.render("relatorios", {
      title: "Relatórios",
      paginaAtiva: "relatorios",
      caminho: ["Relatórios", "Desempenho"],
      periodoAtivo: periodo,
      dataInicio: dataInicioQuery || "",
      dataFim: dataFimQuery || "",
      kpis: {
        total: totalChamados,
        resolvidos: totalResolvidos,
        tmr: tmrFormatado,
        sla: slaPercentual === null ? "—" : `${slaPercentual}%`,
        violado: slaViolado,
      },
      gradienteRosca,
      statusData: contagemStatus,
      categoriasData: contagemPorCategoria,
      tecnicosData: desempenhoTecnicos,
    });
  } catch (error) {
    console.error("Erro ao carregar relatórios:", error);
    res.status(500).send("Erro interno ao carregar relatórios.");
  }
});

// ==========================================
// PAINEL DE ADMINISTRAÇÃO (GET - CARREGA A TELA)
// ==========================================
app.get("/administracao", exigirPerfil("ADMIN"), async (req, res) => {
  try {
    const usuarios = await prisma.usuario.findMany({
      include: { perfil: true },
      orderBy: { nome: "asc" },
    });

    // A tela só mostra quantos técnicos e chamados cada fila tem
    const filas = await prisma.fila.findMany({
      include: {
        _count: { select: { chamados: true, usuarios: true } },
      },
      orderBy: { nome: "asc" },
    });

    const categorias = await prisma.categoria.findMany({
      include: {
        _count: { select: { chamados: true } },
      },
      orderBy: { nome: "asc" },
    });

    const perfis = await prisma.perfil.findMany({
      orderBy: { nome: "asc" },
    });

    const configuracoes = await prisma.configuracao.findMany({
      include: { atualizadoPor: { select: { nome: true } } },
      orderBy: { chave: "asc" },
    });

    res.render("administracao", {
      title: "Administração",
      paginaAtiva: "administracao",
      caminho: ["Administração"],
      usuarios,
      filas,
      categorias,
      perfis,
      configuracoes,
    });
  } catch (error) {
    console.error("Erro ao carregar administração:", error);
    res.status(500).send("Erro interno ao carregar painel de administração.");
  }
});

// =======================================================
// CADASTRAR NOVO USUÁRIO PELO MODAL (POST - SALVA NO BANCO)
// =======================================================
// Só ADMIN: a mesma regra da tela de Administração. Sem isso, um técnico
// conseguiria criar um usuário ADMIN mandando o formulário direto para esta rota.
app.post("/administracao/usuarios", exigirPerfil("ADMIN"), async (req, res) => {
  try {
    const { nome, email, perfilNome, cargo } = req.body;

    if (!nome || !email) {
      console.warn("⚠️ Nome ou e-mail não preenchidos.");
      return res.redirect("/administracao");
    }

    const emailFormatado = email.trim().toLowerCase();

    // 1. Verifica se o e-mail já existe no banco
    const usuarioExistente = await prisma.usuario.findUnique({
      where: { email: emailFormatado },
    });

    if (usuarioExistente) {
      console.warn(
        `⚠️ O e-mail ${emailFormatado} já está cadastrado no sistema!`,
      );
      return res.redirect("/administracao");
    }

    // 2. Busca o perfil correspondente (ADMIN, TECNICO ou SOLICITANTE)
    let perfil = null;
    if (perfilNome) {
      perfil = await prisma.perfil.findUnique({
        where: { nome: perfilNome.toUpperCase() },
      });
    }

    if (!perfil) {
      perfil = await prisma.perfil.findFirst({
        where: { nome: "SOLICITANTE" },
      });
    }

    // 3. Gera a senha criptografada padrão inicial (123456)
    const senhaHash = await bcrypt.hash("123456", 10);

    // Cria o usuário e o registro de auditoria juntos: ou os dois, ou nenhum
    const novoUsuario = await prisma.$transaction(async (tx) => {
      const criado = await tx.usuario.create({
        data: {
          nome: nome.trim(),
          email: emailFormatado,
          senha: senhaHash,
          cargo: cargo ? cargo.trim() : null,
          perfilId: perfil.id,
        },
      });

      await registrarAuditoria(
        {
          req,
          acao: "usuario.criado",
          entidade: "usuario",
          entidadeId: criado.id,
          depois: {
            nome: criado.nome,
            email: criado.email,
            cargo: criado.cargo,
            perfil: perfil.nome,
          },
        },
        tx,
      );

      return criado;
    });

    console.log(
      `Usuário ${novoUsuario.nome} (${novoUsuario.email}) cadastrado com sucesso!`,
    );
    res.redirect("/administracao");
  } catch (error) {
    console.error("Erro detalhado ao cadastrar usuário:", error);
    res.redirect("/administracao");
  }
});

// =======================================================
// ALTERAR UMA CONFIGURAÇÃO DO SISTEMA (POST - SALVA NO BANCO)
// =======================================================
// Só ADMIN por enquanto. Com o RBAC (item 3), vira a permissão "admin.configuracoes".
app.post(
  "/administracao/configuracoes/:chave",
  exigirPerfil("ADMIN"),
  async (req, res) => {
    const { chave } = req.params;
    const valorNovo = String(req.body.valor ?? "").trim();

    // Volta para a aba de configurações, com uma mensagem de erro se houver
    const voltar = (erro) =>
      res.redirect(
        `/administracao${erro ? `?erro=${encodeURIComponent(erro)}` : ""}#configuracoes`,
      );

    try {
      const atual = await prisma.configuracao.findUnique({ where: { chave } });
      if (!atual) return voltar("Configuração não encontrada.");

      // O valor tem que combinar com o tipo de configuração
      if (atual.tipo === "INTEIRO" && !/^[1-9]\d*$/.test(valorNovo)) {
        return voltar(
          `"${chave}" precisa ser um número inteiro maior que zero.`,
        );
      }
      if (atual.tipo === "BOOLEANO" && !["true", "false"].includes(valorNovo)) {
        return voltar(`"${chave}" precisa ser "true" ou "false".`);
      }

      // Nada mudou: não grava nem audita
      if (valorNovo === atual.valor) return voltar();

      // A alteração e a auditoria gravam juntas: ou as duas, ou nenhuma
      await prisma.$transaction(async (tx) => {
        await tx.configuracao.update({
          where: { chave },
          data: { valor: valorNovo, atualizadoPorId: req.session.usuario.id },
        });

        await registrarAuditoria(
          {
            req,
            acao: "configuracao.alterada",
            entidade: "configuracao",
            // A chave é texto e o entidade_id da auditoria é número: ela vai no dados
            antes: { chave, valor: atual.valor },
            depois: { chave, valor: valorNovo },
          },
          tx,
        );
      });

      // Sem isso, este servidor usaria o valor antigo por até 1 minuto
      limparCacheConfiguracoes();

      voltar();
    } catch (error) {
      console.error(`Erro ao alterar a configuração ${chave}:`, error);
      voltar("Erro ao salvar a configuração.");
    }
  },
);

// Inicia o servidor
app.listen(PORT, () => {
  console.log(`Servidor HelpDesk rodando em http://localhost:${PORT}`);
});
