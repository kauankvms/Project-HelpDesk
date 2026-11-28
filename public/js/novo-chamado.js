// =========================================================
// NOVO CHAMADO - INTERATIVIDADE DO FORMULÁRIO
// =========================================================

document.addEventListener("DOMContentLoaded", () => {
  const selectCategoria = document.getElementById("categoria");
  const slaTempo = document.getElementById("sla-tempo");

  const inputAnexos = document.getElementById("input-anexos");
  const listaArquivos = document.getElementById("lista-arquivos");
  const areaUpload = document.getElementById("area-upload");

  let arquivosSelecionados = [];

  // 1. Previsão de SLA: o servidor calcula o prazo pelas horas da categoria (data-sla)
  selectCategoria.addEventListener("change", () => {
    const opcao = selectCategoria.options[selectCategoria.selectedIndex];
    const horas = Number(opcao?.dataset.sla);
    slaTempo.textContent = horas
      ? `${horas} ${horas === 1 ? "hora" : "horas"}`
      : "Selecione uma categoria";
  });

  // 2. Manipulação de Anexos
  inputAnexos.addEventListener("change", (e) => {
    adicionarArquivos(Array.from(e.target.files));
    inputAnexos.value = "";
  });

  // Drag and drop visual
  areaUpload.addEventListener("dragover", (e) => {
    e.preventDefault();
    areaUpload.classList.add("drag-over");
  });

  areaUpload.addEventListener("dragleave", () => {
    areaUpload.classList.remove("drag-over");
  });

  areaUpload.addEventListener("drop", (e) => {
    e.preventDefault();
    areaUpload.classList.remove("drag-over");
    if (e.dataTransfer.files.length > 0) {
      adicionarArquivos(Array.from(e.dataTransfer.files));
    }
  });

  function adicionarArquivos(novosArquivos) {
    // Enquanto o envio de anexos não existir no servidor, a área fica desabilitada
    // (o "disabled" do input não bloqueia o arrastar e soltar, por isso a checagem aqui)
    if (inputAnexos.disabled) return;
    arquivosSelecionados = [...arquivosSelecionados, ...novosArquivos];
    renderizarListaArquivos();
  }

  function renderizarListaArquivos() {
    listaArquivos.innerHTML = "";

    arquivosSelecionados.forEach((arquivo, index) => {
      const li = document.createElement("li");
      li.className = "item-arquivo";

      const tamanhoFormatado =
        (arquivo.size / (1024 * 1024)).toFixed(2) + " MB";

      li.innerHTML = `
                <span class="nome-arquivo">
                  ${arquivo.name} (${tamanhoFormatado})
                </span>
                <button type="button" class="btn-remover-arquivo" data-index="${index}">Remover</button>
            `;

      listaArquivos.appendChild(li);
    });

    // Event Listener para botões de remover
    const botoesRemover = listaArquivos.querySelectorAll(
      ".btn-remover-arquivo",
    );
    botoesRemover.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const idx = Number(e.target.dataset.index);
        arquivosSelecionados.splice(idx, 1);
        renderizarListaArquivos();
      });
    });
  }
});
