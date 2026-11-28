// =========================================================
// PAINEL DE ADMINISTRAÇÃO — ABAS, FILTROS E MODAL
// =========================================================

document.addEventListener("DOMContentLoaded", () => {
  // 1. Controle de Abas (função em utils.js)
  ativarAbas();

  // 2. Filtros de Usuários (Busca e Perfil)
  const inputBusca = document.getElementById("busca-usuario");
  const selectPerfil = document.getElementById("filtro-perfil-admin");
  const linhasUsuarios = document.querySelectorAll("#tabela-usuarios tbody tr");


  function filtrarUsuarios() {
    const termo = normalizarTexto(inputBusca ? inputBusca.value : "");
    const perfilFiltro = selectPerfil ? selectPerfil.value : "";

    linhasUsuarios.forEach((linha) => {
      const colunas = linha.querySelectorAll("td");
      if (colunas.length < 3) return;

      const nome = normalizarTexto(colunas[0].textContent);
      const email = normalizarTexto(colunas[1].textContent);
      const perfil = colunas[2].textContent.trim();

      const bateBusca = !termo || nome.includes(termo) || email.includes(termo);
      const batePerfil = !perfilFiltro || perfil === perfilFiltro;

      linha.style.display = bateBusca && batePerfil ? "" : "none";
    });
  }

  if (inputBusca) inputBusca.addEventListener("input", filtrarUsuarios);
  if (selectPerfil) selectPerfil.addEventListener("change", filtrarUsuarios);

  // 3. Modal de Novo Usuário
  const modal = document.getElementById("modal-usuario");
  const btnAbrirModal = document.getElementById("btn-abrir-modal-usuario");
  const btnFecharModal = document.getElementById("btn-fechar-modal");
  const btnCancelarModal = document.getElementById("btn-cancelar-modal");

  function abrirModal() {
    if (modal) modal.hidden = false;
  }

  function fecharModal() {
    if (modal) modal.hidden = true;
  }

  if (btnAbrirModal) btnAbrirModal.addEventListener("click", abrirModal);
  if (btnFecharModal) btnFecharModal.addEventListener("click", fecharModal);
  if (btnCancelarModal) btnCancelarModal.addEventListener("click", fecharModal);

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) fecharModal();
    });
  }
});
