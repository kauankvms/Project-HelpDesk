// Quem recebe cada permissão quando ela é criada (colunas do Catálogo de Permissões, no vault)
const TODOS = ["ADMIN", "SUPERVISOR", "TECNICO", "SOLICITANTE"];
const EQUIPE = ["ADMIN", "SUPERVISOR", "TECNICO"];
const GESTAO = ["ADMIN", "SUPERVISOR"];
const ADMIN = ["ADMIN"];

// Formato de cada linha: [código, nome mostrado na tela, perfis que recebem]
const PERMISSOES_POR_MODULO = {
  Chamados: [
    ["chamado.criar", "Abrir chamado", TODOS],
    [
      "chamado.criar_para_outro",
      "Abrir chamado em nome de outra pessoa",
      EQUIPE,
    ],
    ["chamado.ver_proprios", "Ver os próprios chamados", TODOS],
    ["chamado.ver_fila", "Ver os chamados das suas filas", EQUIPE],
    ["chamado.ver_todos", "Ver todos os chamados", GESTAO],
    ["chamado.atender", "Atender chamados", EQUIPE],
    ["chamado.atribuir_outro", "Atribuir chamado a outra pessoa", GESTAO],
    ["chamado.transferir_fila", "Transferir chamado de fila", EQUIPE],
    ["chamado.ajustar_urgencia_impacto", "Ajustar urgência e impacto", EQUIPE],
    ["chamado.alterar_prioridade", "Sobrescrever prioridade", GESTAO],
    ["chamado.reaplicar_sla", "Reaplicar SLA", GESTAO],
    ["chamado.cancelar", "Cancelar chamados", EQUIPE],
    ["chamado.cancelar_proprio", "Cancelar o próprio chamado", TODOS],
    ["chamado.fechar", "Fechar chamados", GESTAO],
    ["chamado.corrigir_fechado", "Corrigir chamado fechado", GESTAO],
    ["chamado.solicitar_reabertura", "Solicitar reabertura", EQUIPE],
    ["chamado.aprovar_reabertura", "Aprovar reabertura", GESTAO],
    ["chamado.vincular", "Vincular chamados", EQUIPE],
    ["comentario.ver_interno", "Ver comentários internos", EQUIPE],
    ["comentario.criar_interno", "Criar comentários internos", EQUIPE],
  ],
  "Base de Conhecimento": [
    ["artigo.ler", "Ler artigos", TODOS],
    ["artigo.ler_interno", "Ler artigos internos", EQUIPE],
    ["artigo.escrever", "Escrever artigos", EQUIPE],
    ["artigo.publicar", "Publicar artigos", GESTAO],
  ],
  Ativos: [
    ["ativo.ver", "Ver ativos", EQUIPE],
    ["ativo.gerenciar", "Gerenciar ativos", GESTAO],
  ],
  Relatórios: [
    ["relatorio.ver_proprio", "Ver os próprios relatórios", EQUIPE],
    ["relatorio.ver_todos", "Ver todos os relatórios", GESTAO],
  ],
  Administração: [
    ["admin.usuarios", "Gerenciar usuários", ADMIN],
    ["admin.perfis", "Gerenciar perfis e permissões", ADMIN],
    ["admin.filas", "Gerenciar filas", GESTAO],
    ["admin.categorias", "Gerenciar categorias", GESTAO],
    ["admin.sla", "Gerenciar políticas de SLA", ADMIN],
    ["admin.automacoes", "Gerenciar automações", ADMIN],
    ["admin.configuracoes", "Alterar as configurações do sistema", ADMIN],
    ["admin.auditoria", "Consultar a auditoria", ADMIN],
  ],
};

module.exports = { PERMISSOES_POR_MODULO };
