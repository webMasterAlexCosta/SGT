export function carregarImagemParaRecorte(
  origem: File | string,
  aoCarregar: (imagem: HTMLImageElement) => void,
  aoFalhar: () => void,
): () => void {
  const imagem = new Image();
  const leitor = typeof origem === 'string' ? null : new FileReader();
  let emCurso = true;

  function parar(cancelar: boolean): void {
    emCurso = false;
    imagem.onload = null;
    imagem.onerror = null;
    if (leitor) {
      leitor.onload = null;
      leitor.onerror = null;
      if (leitor.readyState === FileReader.LOADING) leitor.abort();
    }
    if (cancelar) imagem.removeAttribute('src');
  }

  function concluir(carregou: boolean): void {
    if (!emCurso) return;
    parar(!carregou);
    if (carregou) aoCarregar(imagem);
    else aoFalhar();
  }

  imagem.onload = () => concluir(true);
  imagem.onerror = () => concluir(false);
  try {
    if (typeof origem === 'string') {
      imagem.src = origem;
    } else if (leitor) {
      // A CSP do SGT aceita data: para imagens, não URLs locais blob:.
      leitor.onload = () => {
        if (!emCurso) return;
        if (typeof leitor.result === 'string') imagem.src = leitor.result;
        else concluir(false);
      };
      leitor.onerror = () => concluir(false);
      leitor.readAsDataURL(origem);
    }
  } catch (erro) {
    parar(true);
    throw erro;
  }
  return () => { if (emCurso) parar(true); };
}
