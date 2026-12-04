import type { PainelExecutivoDTO } from '../../../../contracts/painel-executivo';
import { baixarArquivoXlsx, celulaXlsx, type SpreadsheetSheet, type SpreadsheetWorkbook } from '../../../../core/export/xlsx';
import { colunas, contextoRelatorio, mostrarMedida, notaAbsenteismo, notaCobertura, notaCorte, notaUnidade, secoesDoRelatorio } from './apresentacao';

const titulo = 'SGT | Relatório Consolidado da Presidência';
const nomeBase = (d: PainelExecutivoDTO) => 'SGT-Executivo-' + (d.uf ?? 'Brasil') + '-' + d.periodo.inicio + '-corte-' + d.periodo.dataCorte;
const cabecalhoPlanilha = { font: { bold: true, color: 'FFFFFFFF' }, fillColor: 'FF004B72', alignment: { wrapText: true } };
const tituloPlanilha = { font: { bold: true, color: 'FF004B72', size: 14 } };

export function montarPlanilhaExecutiva(dados: PainelExecutivoDTO): SpreadsheetWorkbook {
  const descricao: SpreadsheetSheet = {
    name: 'Consulta', columns: [{ width: 25 }, { width: 112 }],
    rows: [
      [celulaXlsx(titulo, tituloPlanilha)], ...contextoRelatorio(dados), [],
      ['Como ler', notaUnidade], ['', notaAbsenteismo], ['', notaCobertura], ['', notaCorte],
      ['', 'Exportação informativa do recorte exibido, sem emissão administrativa.'],
    ],
  };
  const secoes: SpreadsheetSheet[] = secoesDoRelatorio(dados).map(secao => ({
    name: secao.titulo, freezeRows: 1,
    columns: [{ width: 24 }, ...colunas.map(() => ({ width: 19 }))],
    rows: [
      { cells: ['Recorte', ...colunas.map(c => c.rotulo)].map(nome => celulaXlsx(nome, cabecalhoPlanilha)), height: 34 },
      ...secao.linhas.map(linha => [linha.rotulo, ...colunas.map(c => {
        const n = linha.valores[c.campo];
        if (n === null) return 'Sem base';
        if (c.formato === 'percentual') return celulaXlsx(n / 100, { numberFormat: '0.00%' });
        if (c.formato === 'horas') return celulaXlsx(n / 1440, { numberFormat: '[h]:mm' });
        return n;
      })]),
    ],
  }));
  return { creator: 'SGT', sheets: [descricao, ...secoes] };
}

export async function criarDocumentoExecutivoPdf(dados: PainelExecutivoDTO) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new JsPDF('landscape', 'mm', 'a4');
  pdf.setProperties({ title: titulo, subject: 'Indicadores agregados', author: 'SGT' });
  pdf.setFont('helvetica', 'bold'); pdf.setTextColor(0, 73, 112); pdf.setFontSize(18);
  pdf.text(titulo, 12, 16);
  pdf.setDrawColor(245, 184, 0); pdf.line(12, 19, 285, 19);
  pdf.setFont('helvetica', 'normal'); pdf.setTextColor(31, 51, 64); pdf.setFontSize(10);
  let y = 25;
  for (const [chave, valor] of contextoRelatorio(dados)) { pdf.text(chave + ': ' + valor, 12, y); y += 5; }
  pdf.setFontSize(8);
  for (const nota of [notaUnidade, notaAbsenteismo, notaCobertura, notaCorte, 'Exportação informativa. Não é uma emissão administrativa.']) {
    const linhas = pdf.splitTextToSize(nota, 267) as string[];
    pdf.text(linhas, 12, y); y += 3.8 * linhas.length + 1;
  }
  for (const secao of secoesDoRelatorio(dados)) {
    if (y > 173) { pdf.addPage(); y = 14; }
    pdf.setFontSize(11); pdf.setFont('helvetica', 'bold'); pdf.text(secao.titulo, 12, y + 3);
    pdf.setFont('helvetica', 'normal');
    autoTable(pdf, {
      startY: y + 5, margin: { left: 12, right: 12, top: 12, bottom: 15 },
      showHead: 'everyPage', theme: 'grid',
      head: [['Recorte', ...colunas.map(c => c.rotulo)]],
      body: secao.linhas.length ? secao.linhas.map(l => [l.rotulo, ...colunas.map(c => mostrarMedida(l.valores[c.campo], c.formato))])
        : [[{ content: 'Sem valores apurados neste recorte.', colSpan: colunas.length + 1 }]],
      styles: { fontSize: 7.3, cellPadding: 1.9, valign: 'middle', overflow: 'linebreak' },
      headStyles: { fillColor: [0, 73, 112] }, alternateRowStyles: { fillColor: [243, 248, 250] },
    });
    y = (pdf.lastAutoTable?.finalY ?? y + 20) + 7;
  }
  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina); pdf.setFontSize(8); pdf.setTextColor(65, 85, 95);
    pdf.text('SGT | Presidência', 12, 203); pdf.text('Página ' + pagina + ' de ' + paginas, 284, 203, { align: 'right' });
  }
  return pdf;
}

export type FormatoExecutivo = 'PDF' | 'XLSX';
/** Não refaz consultas: ambos os formatos usam a mesma resposta exibida. */
export async function baixarExecutivo(formato: FormatoExecutivo, snapshot: PainelExecutivoDTO, vigente: () => boolean) {
  if (!vigente()) return false;
  if (formato === 'PDF') {
    const pdf = await criarDocumentoExecutivoPdf(snapshot);
    if (!vigente()) return false;
    pdf.save(nomeBase(snapshot) + '.pdf');
  } else {
    const planilha = montarPlanilhaExecutiva(snapshot);
    if (!vigente()) return false;
    baixarArquivoXlsx(planilha, nomeBase(snapshot) + '.xlsx');
  }
  return true;
}
