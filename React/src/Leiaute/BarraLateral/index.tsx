import React, { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Clock,
  FileBarChart,
  KeyRound,
  LayoutDashboard,
  MapPin,
  ScrollText,
  Settings2,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";

import Homologacao from "../../core/ui/Homologacao.tsx";
import logoGestaoLocal from "../../assets/logo-siggtrat.png";
import { CONFIG } from "../../core/config";
import { rotuloPerfil } from "../../core/security/roles";
import { ROTA_MANUAL } from "../../modules/manual/acessoManual";
import { formatarGestorEstadual, formatarGestaoLocal } from "../../core/formatters/nomenclaturaGestao.ts";
import { ItemNavegacao } from "./components/ItemNavegacao";
import { SecaoMenu } from "./components/SecaoMenu";
import { SecaoSubMenu } from "./components/SecaoSubMenu";
import { RodapeBarraLateral } from "./components/RodapeBarraLateral";
import estilos from "./index.module.css";

const obterEscopo = (usuario: import("../../contracts/auth").AuthFields | null) => {
  const gestaoLocalBruto = usuario?.gestaoLocal?.label || usuario?.gestaoLocal?.nome || usuario?.gestaoLocalNome;
  const gestorEstadualBruto = usuario?.superintendencia?.label || usuario?.superintendencia?.nome || usuario?.superintendenciaNome;
  const lotacao = (usuario?.lotacao && typeof usuario.lotacao === 'object' ? usuario.lotacao.label || usuario.lotacao.nome : null) || usuario?.lotacaoNome;
  const gestaoLocal = gestaoLocalBruto ? formatarGestaoLocal(gestaoLocalBruto, usuario?.gestaoLocal?.codigo) : "";
  const gestorEstadual = gestorEstadualBruto || usuario?.uf
    ? formatarGestorEstadual(gestorEstadualBruto, usuario?.uf)
    : "";
  if (lotacao && gestaoLocal) return `${gestaoLocal} · ${lotacao}`;
  return gestaoLocal || gestorEstadual || "Abrangência nacional";
};

const BarraLateral = ({
  mobileMenu,
  modoMobile = false,
  onCloseMenu,
  usuario,
  permissoes,
  onNavigate,
  sectionsOpen,
  toggleSection,
}: { mobileMenu?: boolean; modoMobile?: boolean; onCloseMenu: () => void; usuario: import("../../contracts/auth").AuthenticatedUser | null; permissoes: Record<string, boolean>; onNavigate: (id: string) => void; sectionsOpen: Record<string, boolean>; toggleSection: (id: import("../../contracts/navegacao").MenuSectionId) => void }) => {
  const localizacao: import("react-router-dom").Location<unknown> = useLocation();
  const referenciaFechar = useRef<HTMLElementTagNameMap['button'] | null>(null);

  useEffect(() => {
    if (!modoMobile || !mobileMenu) return undefined;
    referenciaFechar.current?.focus?.();
    const fecharComEsc = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onCloseMenu?.();
    };
    document.addEventListener("keydown", fecharComEsc);
    return () => document.removeEventListener("keydown", fecharComEsc);
  }, [modoMobile, mobileMenu, onCloseMenu]);
  const podeVerPessoas = permissoes.pessoasVinculos ?? permissoes.empregados;
  const possuiGestaoOperacional = podeVerPessoas || permissoes.frequencia || permissoes.ajustesFrequencia || permissoes.ocorrencias || permissoes.pendencias;
  const possuiConfiguracoes = permissoes.contratos || permissoes.empresasContratadas || permissoes.historico || permissoes.calendario || permissoes.lotacoesTurnos
    || permissoes.estruturaOrganizacional || permissoes.usuarios || permissoes.auditoria
    || permissoes.catalogosReferencia || permissoes.tiposContratacao || permissoes.configuracoesSistema
    || permissoes.permissoesExcepcionais;

  return (
    <aside
      id="navegacao-principal"
      className={`${estilos.barraLateral} ${mobileMenu ? estilos.barraAberta : estilos.barraFechada}`}
      aria-label="Menu principal"
      aria-hidden={modoMobile && !mobileMenu ? true : undefined}
      inert={modoMobile && !mobileMenu ? true : undefined}
    >
      <div className={estilos.camadaBrilho} aria-hidden="true">
        <div className={`${estilos.feixeBrilho} ${estilos.efeitoBrilho}`} />
      </div>

      {modoMobile && (
        <button
          ref={referenciaFechar}
          type="button"
          className={estilos.botaoFecharMobile}
          onClick={onCloseMenu}
          aria-label="Fechar menu principal"
        >
          <X size={20} aria-hidden="true" />
        </button>
      )}

      <div className={estilos.secaoLogotipo}>
        <div className={estilos.envoltorioLogotipo}>
          <img src={logoGestaoLocal} alt="SGT-GTRAT" width="36" height="36" className={estilos.imagemLogotipo} />
          <span className={estilos.nomeAplicativo}>{CONFIG.APP_NAME}</span>
        </div>
        <Homologacao />
        <div className={estilos.resumoAcesso}>
          <strong>{rotuloPerfil(usuario)}</strong>
          <span>{obterEscopo(usuario)}</span>
        </div>
      </div>

      <nav className={estilos.menuNavegacao} aria-label="Navegação principal">
        {permissoes.executivo && (
          <>
            <ItemNavegacao icone={LayoutDashboard} rotulo="Painel Executivo" id="/painel-executivo" ativo={localizacao.pathname === "/painel-executivo"} aoNavegar={onNavigate} />
            <ItemNavegacao icone={FileBarChart} rotulo="Relatório Consolidado" id="/relatorio-executivo" ativo={localizacao.pathname === "/relatorio-executivo"} aoNavegar={onNavigate} />
          </>
        )}
        {permissoes.painel && (
          <ItemNavegacao
            icone={LayoutDashboard}
            rotulo="Painel gerencial"
            id="/painel"
            ativo={localizacao.pathname === "/painel"}
            aoNavegar={onNavigate}
          />
        )}

        {possuiGestaoOperacional && (
          <SecaoMenu titulo="Gestão de terceirizados" estaAberto={sectionsOpen.rh} aoAlternar={() => toggleSection("rh")}>
            {podeVerPessoas && (
              <ItemNavegacao icone={Users} rotulo={<><span>Pessoas e vínculos</span><span className="somenteLeitorTela">Cadastro de empregados</span></>} id="/pessoas" ativo={["/pessoas", "/empregados"].includes(localizacao.pathname)} aoNavegar={onNavigate} />
            )}
            {permissoes.frequencia && (
              <ItemNavegacao icone={CalendarCheck} rotulo="Frequência diária" id="/frequencia" ativo={localizacao.pathname === "/frequencia"} aoNavegar={onNavigate} />
            )}
            {permissoes.ajustesFrequencia && (
              <ItemNavegacao icone={CalendarClock} rotulo="Exceções e adicionais" id="/frequencia-ajustes" ativo={localizacao.pathname === "/frequencia-ajustes"} aoNavegar={onNavigate} />
            )}
            {permissoes.ocorrencias && (
              <ItemNavegacao icone={AlertTriangle} rotulo="Ocorrências" id="/ocorrencias" ativo={localizacao.pathname === "/ocorrencias"} aoNavegar={onNavigate} />
            )}
            {permissoes.pendencias && (
              <ItemNavegacao icone={ClipboardList} rotulo="Pendências administrativas" id="/pendencias" ativo={localizacao.pathname === "/pendencias"} aoNavegar={onNavigate} />
            )}
          </SecaoMenu>
        )}

        {(permissoes.relatorios || permissoes.relatoriosAdministrativos) && (
          <SecaoMenu titulo="Relatórios gerenciais" estaAberto={sectionsOpen.relatorios} aoAlternar={() => toggleSection("relatorios")}>
            {permissoes.visaoConsolidadaRelatorios && (
              <ItemNavegacao icone={FileBarChart} rotulo="Visão consolidada" id="/relatorios" ativo={localizacao.pathname === "/relatorios"} aoNavegar={onNavigate} />
            )}
            {permissoes.relatorios && <ItemNavegacao icone={FileBarChart} rotulo="Frequência mensal" id="/relatorio-mensal" ativo={localizacao.pathname === "/relatorio-mensal"} aoNavegar={onNavigate} />}
            {permissoes.relatorios && <ItemNavegacao icone={AlertOctagon} rotulo="Absenteísmo" id="/relatorio-absenteismo" ativo={localizacao.pathname === "/relatorio-absenteismo"} aoNavegar={onNavigate} />}
            {permissoes.relatoriosAdministrativos && <ItemNavegacao icone={ScrollText} rotulo="Emissões administrativas" id="/relatorios-administrativos" ativo={localizacao.pathname === "/relatorios-administrativos"} aoNavegar={onNavigate} />}
          </SecaoMenu>
        )}

        {possuiConfiguracoes && (
          <SecaoMenu titulo="Cadastros e configurações" estaAberto={sectionsOpen.config} aoAlternar={() => toggleSection("config")}>
            {permissoes.contratos && (
              <ItemNavegacao icone={ScrollText} rotulo="Contratos e efetivo" id="/contratos" ativo={localizacao.pathname === "/contratos"} aoNavegar={onNavigate} eSubItem />
            )}
            {permissoes.empresasContratadas && (
              <ItemNavegacao icone={Building2} rotulo="Empresas contratadas" id="/empresas-contratadas" ativo={localizacao.pathname === "/empresas-contratadas"} aoNavegar={onNavigate} eSubItem />
            )}
            {permissoes.historico && (
              <ItemNavegacao icone={CalendarClock} rotulo="Histórico e provas" id="/historico" ativo={localizacao.pathname === "/historico"} aoNavegar={onNavigate} eSubItem />
            )}
            {permissoes.estruturaOrganizacional && (
              <ItemNavegacao icone={Building2} rotulo="Estrutura organizacional" id="/estrutura-organizacional" ativo={localizacao.pathname === "/estrutura-organizacional"} aoNavegar={onNavigate} eSubItem />
            )}
            {permissoes.calendario && (
              <ItemNavegacao icone={CalendarCheck} rotulo="Feriados e folgas" id="/calendario-folgas" ativo={localizacao.pathname === "/calendario-folgas"} aoNavegar={onNavigate} eSubItem />
            )}

            {permissoes.lotacoesTurnos && (
              <SecaoSubMenu titulo="Operação da Gestão Local" estaAberto={sectionsOpen.sub_estrutura} aoAlternar={() => toggleSection("sub_estrutura")}>
                <ItemNavegacao icone={MapPin} rotulo="Lotações" id="/lotacoes" ativo={localizacao.pathname === "/lotacoes"} aoNavegar={onNavigate} eSubItem />
                <ItemNavegacao icone={Clock} rotulo="Turnos de trabalho" id="/turnos" ativo={localizacao.pathname === "/turnos"} aoNavegar={onNavigate} eSubItem />
              </SecaoSubMenu>
            )}

            {(permissoes.catalogosReferencia || permissoes.tiposContratacao) && (
              <>
                <SecaoSubMenu titulo="Catálogos operacionais" estaAberto={sectionsOpen.sub_catalogos} aoAlternar={() => toggleSection("sub_catalogos")}>
                  {permissoes.catalogosReferencia && <ItemNavegacao icone={Briefcase} rotulo="Cargos e CBO" id="/cargos" ativo={localizacao.pathname === "/cargos"} aoNavegar={onNavigate} eSubItem />}
                  {permissoes.tiposContratacao && <ItemNavegacao icone={ScrollText} rotulo="Tipos de contratação" id="/tipos-contratacao" ativo={localizacao.pathname === "/tipos-contratacao"} aoNavegar={onNavigate} eSubItem />}
                  {permissoes.catalogosReferencia && <ItemNavegacao icone={Users} rotulo="Status de empregado" id="/status-empregados" ativo={localizacao.pathname === "/status-empregados"} aoNavegar={onNavigate} eSubItem />}
                </SecaoSubMenu>

              </>
            )}

            {(permissoes.usuarios || permissoes.permissoesExcepcionais || permissoes.configuracoesSistema || permissoes.auditoria) && (
              <SecaoSubMenu titulo="Acessos e auditoria" estaAberto={sectionsOpen.sub_sistema} aoAlternar={() => toggleSection("sub_sistema")}>
                {permissoes.usuarios && (
                  <ItemNavegacao icone={ShieldCheck} rotulo="Usuários e acessos" id="/gestao-usuarios" ativo={localizacao.pathname === "/gestao-usuarios"} aoNavegar={onNavigate} eSubItem />
                )}
                {permissoes.permissoesExcepcionais && (
                  <ItemNavegacao icone={KeyRound} rotulo="Permissões excepcionais" id="/permissoes-excepcionais" ativo={localizacao.pathname === "/permissoes-excepcionais"} aoNavegar={onNavigate} eSubItem />
                )}
                {permissoes.configuracoesSistema && (
                  <ItemNavegacao icone={Settings2} rotulo="Configurações do sistema" id="/configuracoes-sistema" ativo={localizacao.pathname === "/configuracoes-sistema"} aoNavegar={onNavigate} eSubItem />
                )}
                {permissoes.auditoria && (
                  <ItemNavegacao icone={ScrollText} rotulo="Logs de auditoria" id="/logs" ativo={localizacao.pathname === "/logs"} aoNavegar={onNavigate} eSubItem />
                )}
              </SecaoSubMenu>
            )}
          </SecaoMenu>
        )}

        <div className={estilos.linhaDivisoria} />
        {permissoes.manual && <ItemNavegacao icone={BookOpen} rotulo="Manual de uso" id={ROTA_MANUAL} ativo={localizacao.pathname === ROTA_MANUAL} aoNavegar={onNavigate} />}
        <ItemNavegacao icone={UserCog} rotulo="Meu perfil" id="/perfil" ativo={localizacao.pathname === "/perfil"} aoNavegar={onNavigate} />
      </nav>

      <RodapeBarraLateral />
    </aside>
  );
};

export default BarraLateral;
