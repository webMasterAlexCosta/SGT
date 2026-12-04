export function separarLegendasContiguas(faixa: TextTrack | undefined): void {
  const legendas = Array.from(faixa?.cues ?? []);
  for (const [indice, atual] of legendas.entries()) {
    const anterior = legendas[indice - 1];
    if (anterior && anterior.endTime === atual.startTime) {
      // Versões do Blink incluem o fim da cue (Chromium 40721694).
      // Um milissegundo evita duas instruções no marcador sem mudar o seu tempo.
      const fim = anterior.endTime - 0.001;
      if (fim > anterior.startTime) anterior.endTime = fim;
    }
  }
}

export function acompanharAlternanciaDaLegenda(elemento: HTMLTrackElement | null): (() => void) | undefined {
  if (!elemento || !(elemento.parentElement instanceof HTMLVideoElement)) return;
  const faixas = elemento.parentElement.textTracks;
  if (typeof faixas?.addEventListener !== 'function') return;
  // Se a faixa estiver desativada quando carrega, as cues ficam inacessíveis.
  const ajustar = () => separarLegendasContiguas(elemento.track);
  faixas.addEventListener('change', ajustar);
  return () => faixas.removeEventListener('change', ajustar);
}
