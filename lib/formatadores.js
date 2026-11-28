// ==========================================================
// FORMATADORES E RÓTULOS USADOS PELAS TELAS (VIEWS EJS)
// ==========================================================
// Registrados em app.locals (server.js), ficam disponíveis em todas as views.
// Antes, cada view tinha a sua própria cópia destas funções.

// Texto e classe CSS de cada status do chamado (badges)
const ROTULOS_STATUS = {
  ABERTO: { texto: "Aberto", classe: "status-aberto" },
  EM_ANDAMENTO: { texto: "Em Andamento", classe: "status-andamento" },
  AGUARDANDO: { texto: "Aguardando", classe: "status-aguardando" },
  RESOLVIDO: { texto: "Resolvido", classe: "status-resolvido" },
  FECHADO: { texto: "Fechado", classe: "status-fechado" },
  CANCELADO: { texto: "Cancelado", classe: "status-cancelado" },
};

// Texto e classe CSS de cada prioridade
const ROTULOS_PRIORIDADE = {
  BAIXA: { texto: "Baixa", classe: "prioridade-baixa" },
  MEDIA: { texto: "Média", classe: "prioridade-media" },
  ALTA: { texto: "Alta", classe: "prioridade-alta" },
  CRITICA: { texto: "Crítica", classe: "prioridade-critica" },
};

// Texto e classe CSS de cada perfil de usuário
const ROTULOS_PERFIL = {
  ADMIN: { texto: "Administrador", classe: "perfil-admin" },
  TECNICO: { texto: "Técnico", classe: "perfil-analista" },
  SOLICITANTE: { texto: "Solicitante", classe: "perfil-solicitante" },
};

function infoStatus(status) {
  return ROTULOS_STATUS[status] || { texto: status, classe: "status-aberto" };
}

function infoPrioridade(prioridade) {
  return (
    ROTULOS_PRIORIDADE[prioridade] || {
      texto: prioridade,
      classe: "prioridade-media",
    }
  );
}

function infoPerfil(perfil) {
  return (
    ROTULOS_PERFIL[perfil] || { texto: perfil, classe: "perfil-solicitante" }
  );
}

const doisDigitos = (numero) => String(numero).padStart(2, "0");

// "27/11/2026"
function formatarData(data) {
  if (!data) return "-";
  const d = new Date(data);
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// "27/11/2026 14:05" (ou "27/11/2026 às 14:05" com separador " às ")
function formatarDataHora(data, separador = " ") {
  if (!data) return "-";
  const d = new Date(data);
  return `${formatarData(d)}${separador}${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

// "Carlos Silva" → "CS"; "Ana" → "AN"
function obterIniciais(nome) {
  if (!nome) return "--";
  const partes = nome.trim().split(/\s+/);
  if (partes.length === 1) return partes[0].substring(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

// "Acessos e Permissões" → "acessos-e-permissoes" (usado em classes CSS e filtros)
function criarSlug(texto) {
  return (texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-");
}

module.exports = {
  infoStatus,
  infoPrioridade,
  infoPerfil,
  formatarData,
  formatarDataHora,
  obterIniciais,
  criarSlug,
};
