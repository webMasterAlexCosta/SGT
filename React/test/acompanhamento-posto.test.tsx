import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { AcompanhamentoPosto } from '../src/modules/rh/pages/PaginaFrequencia/components/AcompanhamentoPosto';
import { ServicoFrequencia } from '../src/services/rh/ServicoFrequencia';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('consulta os quatro períodos somente no par selecionado e marca o dia em andamento', async () => {
  vi.setSystemTime(new Date('2026-12-05T02:52:00Z'));
  const totais = { previstos: 3, lancados: 2, pendentes: 1, presencas: 1, parciais: 0, faltas: 1, atestados: 0, minutosFisicos: 480 };
  const servico = vi.spyOn(ServicoFrequencia, 'acompanharPosto').mockResolvedValue({
    inicio: '2026-12-01', fim: '2026-12-04', incluiHoje: true,
    totais, faixas: [{ inicio: '2026-12-04', fim: '2026-12-04', totais }],
  });
  const view = render(<AcompanhamentoPosto lotacaoId="7" jornadaId="8" rotuloPosto="Posto A · Turno 1" />);
  fireEvent.click(screen.getByText('Acompanhamento por período do posto'));
  expect(screen.getByLabelText('Data de referência do posto')).toHaveValue('2026-12-04');
  for (const granularidade of ['SEMANAL', 'MENSAL', 'TRIMESTRAL', 'ANUAL']) {
    fireEvent.change(screen.getByLabelText('Período do posto'), { target: { value: granularidade } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar período' }));
    await screen.findByRole('table', { name: 'Frequência por período do posto' });
    expect(servico.mock.calls.at(-1)?.[0]).toEqual({ granularidade, referencia: '2026-12-04', lotacaoId: '7', jornadaId: '8' });
    expect(screen.getByRole('status')).toHaveTextContent('Acompanhamento provisório');
    expect(screen.getByRole('columnheader', { name: 'Faltas registradas' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Total do período/ })).toHaveTextContent('08:00');
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();
  }
  view.rerender(<AcompanhamentoPosto lotacaoId="7" jornadaId="" rotuloPosto="" />);
  await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
  expect(screen.getByText('Selecione a lotação e o turno nos filtros da frequência.')).toBeInTheDocument();
  expect(servico).toHaveBeenCalledTimes(4);
});
