const prisma = require("./prisma");

// Campos que nunca podem ser gravados na auditoria (regra da nota "Auditoria" no vault)
const CAMPOS_PROIBIDOS = ["senha", "hash", "token", "csrfToken"];

// Devolve uma cópia sem os campos proibidos. Se não houver dados, devolve undefined:
// o Prisma não aceita null num campo Json opcional, mas aceita "não informado".
function limparDados(dados) {
  if (!dados) return undefined;
  const copia = { ...dados };
  for (const campo of CAMPOS_PROIBIDOS) delete copia[campo];
  return copia;
}

// Grava uma linha na auditoria.
// "cliente" é o prisma normal ou o "tx" de uma transação: assim a ação e o registro
// dela podem ser gravados juntos (ou nenhum dos dois).
function registrarAuditoria(
  { req, usuarioId, acao, entidade, entidadeId, antes, depois },
  cliente = prisma,
) {
  return cliente.auditoria.create({
    data: {
      usuarioId: usuarioId ?? req?.session?.usuario?.id ?? null,
      acao,
      entidade: entidade ?? null,
      entidadeId: entidadeId ?? null,
      dadosAntes: limparDados(antes),
      dadosDepois: limparDados(depois),
      ip: req?.ip ?? null,
      userAgent: req?.get("user-agent")?.slice(0, 500) ?? null,
    },
  });
}

// Para ações que não podem falhar por causa da auditoria (login e logout):
// se gravar der erro, avisa no console e segue.
async function registrarAuditoriaSemBloquear(dados) {
  try {
    await registrarAuditoria(dados);
  } catch (erro) {
    console.error(`Erro ao gravar a auditoria (${dados.acao}):`, erro);
  }
}

module.exports = { registrarAuditoria, registrarAuditoriaSemBloquear };
