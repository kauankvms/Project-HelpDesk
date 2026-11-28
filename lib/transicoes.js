// ==========================================================
// MÁQUINA DE ESTADOS DO CHAMADO
// ==========================================================
// Regra completa na modelagem: "Regras de Negócio/Status do Chamado" (vault).
// A tela de detalhes e a rota de status usam as MESMAS funções daqui:
// assim um botão só aparece se o servidor também aceitar a ação.
//
// Quem pode fazer cada transição ("quem"):
// - "atendente":   admin, ou técnico responsável, ou qualquer técnico se o chamado ainda não tem responsável
// - "responsavel": admin, ou o técnico responsável pelo chamado
// - "solicitante": a pessoa que abriu o chamado (o solicitante)
// - "admin":       só administradores
//
// "texto" indica que a ação pede um texto obrigatório, gravado como comentário público:
// - "solucao":       como o problema foi resolvido (até a fase 2, quando virá a entidade Solução)
// - "justificativa": por que o chamado foi cancelado ou por que a solução foi recusada

const ESTADOS_FINAIS = ["FECHADO", "CANCELADO"];

const TRANSICOES = [
  { de: "ABERTO", para: "EM_ANDAMENTO", quem: ["atendente"], rotulo: "Iniciar atendimento" },
  { de: "ABERTO", para: "AGUARDANDO", quem: ["atendente"], rotulo: "Colocar em espera" },
  { de: "ABERTO", para: "CANCELADO", quem: ["atendente", "solicitante"], rotulo: "Cancelar chamado", texto: "justificativa", perigo: true },

  { de: "EM_ANDAMENTO", para: "RESOLVIDO", quem: ["responsavel"], rotulo: "Resolver chamado", texto: "solucao", principal: true },
  { de: "EM_ANDAMENTO", para: "AGUARDANDO", quem: ["responsavel"], rotulo: "Colocar em espera" },
  { de: "EM_ANDAMENTO", para: "ABERTO", quem: ["responsavel"], rotulo: "Devolver à fila" },
  { de: "EM_ANDAMENTO", para: "CANCELADO", quem: ["responsavel"], rotulo: "Cancelar chamado", texto: "justificativa", perigo: true },

  { de: "AGUARDANDO", para: "EM_ANDAMENTO", quem: ["responsavel"], rotulo: "Retomar atendimento" },
  { de: "AGUARDANDO", para: "RESOLVIDO", quem: ["responsavel"], rotulo: "Resolver chamado", texto: "solucao", principal: true },
  { de: "AGUARDANDO", para: "CANCELADO", quem: ["responsavel", "solicitante"], rotulo: "Cancelar chamado", texto: "justificativa", perigo: true },

  { de: "RESOLVIDO", para: "FECHADO", quem: ["solicitante", "admin"], rotulo: "Fechar chamado", rotuloSolicitante: "Aceitar solução e fechar", principal: true },
  { de: "RESOLVIDO", para: "EM_ANDAMENTO", quem: ["solicitante"], rotulo: "Recusar solução", texto: "justificativa", perigo: true },
  // FECHADO e CANCELADO não têm saída. Reabrir um chamado fechado (com aprovação) é da fase 2.
];

// Papéis que o usuário tem neste chamado específico
function papeisNoChamado(chamado, usuario) {
  if (!usuario) return [];
  const ehAdmin = usuario.perfil === "ADMIN";
  const ehTecnico = usuario.perfil === "TECNICO";
  const ehResponsavel = chamado.tecnicoId === usuario.id;
  const semResponsavel = chamado.tecnicoId === null || chamado.tecnicoId === undefined;

  const papeis = [];
  if (ehAdmin) papeis.push("admin", "responsavel", "atendente");
  if (ehTecnico && ehResponsavel) papeis.push("responsavel", "atendente");
  if (ehTecnico && semResponsavel) papeis.push("atendente");
  if (chamado.solicitanteId === usuario.id) papeis.push("solicitante");
  return papeis;
}

// Ações (transições) que o usuário pode fazer agora, já com o rótulo certo para ele
function acoesDisponiveis(chamado, usuario) {
  const papeis = papeisNoChamado(chamado, usuario);
  return TRANSICOES.filter(
    (t) => t.de === chamado.status && t.quem.some((papel) => papeis.includes(papel)),
  ).map((t) => {
    // O solicitante vê "Aceitar solução e fechar"; o admin vê "Fechar chamado"
    const comoSolicitante =
      t.rotuloSolicitante && !papeis.includes("admin") && papeis.includes("solicitante");
    return { ...t, rotulo: comoSolicitante ? t.rotuloSolicitante : t.rotulo };
  });
}

// Confere se o usuário pode levar o chamado para "novoStatus".
// Devolve { permitida: true, transicao } ou { permitida: false, motivo }.
function validarTransicao(chamado, novoStatus, usuario) {
  if (ESTADOS_FINAIS.includes(chamado.status)) {
    return { permitida: false, motivo: "Este chamado já foi encerrado e não pode mais mudar de status." };
  }
  const existe = TRANSICOES.some((t) => t.de === chamado.status && t.para === novoStatus);
  if (!existe) {
    return { permitida: false, motivo: "Essa mudança de status não é permitida." };
  }
  const transicao = acoesDisponiveis(chamado, usuario).find((t) => t.para === novoStatus);
  if (!transicao) {
    return { permitida: false, motivo: "Você não tem permissão para fazer essa mudança neste chamado." };
  }
  return { permitida: true, transicao };
}

function ehEstadoFinal(status) {
  return ESTADOS_FINAIS.includes(status);
}

module.exports = {
  TRANSICOES,
  acoesDisponiveis,
  validarTransicao,
  ehEstadoFinal,
};
