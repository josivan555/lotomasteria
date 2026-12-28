import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Checkbox } from "@/components/ui/checkbox";
import { creditosNecessarios, formatCreditos } from "@/lib/credits-config";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportarJogos } from "@/components/exportar-jogos";
import type { JogoExportavel } from "@/lib/jogos-export";
import type { LoteriaConfig } from "@/lib/loterias-config";
import { contarJogosFechamento, escolherDezenasPorFrequencia, gerarFechamento, LIMITE_JOGOS_FECHAMENTO } from "@/lib/fechamento";

const JOGOS_POR_PAGINA = 20;
// Meus Jogos lista até 300 registros por modalidade.
const LIMITE_SELECAO = 300;

type Props = {
  cfg: LoteriaConfig;
  frequencias: Record<number, number>;
  concursos: number;
  concursoAlvo?: number;
  salvarJogos: (jogos: JogoExportavel[]) => Promise<void>;
  obterComplemento: () => Pick<JogoExportavel, "mes" | "time">;
};

export function FechamentoFrequencia(props: Props) {
  const { cfg, concursos } = props;
  const [aberto, setAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  return (
    <Dialog open={aberto} onOpenChange={(aberto) => { if (!salvando) setAberto(aberto); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">Fechamento por frequência</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Fechamento por frequência · {cfg.nome}</DialogTitle>
          <DialogDescription>
            Escolha quantas dezenas usar. O fechamento completo reúne todas as combinações
            de {cfg.tamanho} dezenas a partir das mais frequentes nos {concursos} concursos da sua análise.
          </DialogDescription>
        </DialogHeader>
        {aberto && <FormularioFechamento {...props} salvando={salvando} setSalvando={setSalvando} />}
      </DialogContent>
    </Dialog>
  );
}

function chaveJogo(jogo: JogoExportavel) {
  return JSON.stringify([jogo.dezenas, jogo.mes, jogo.time]);
}

function FormularioFechamento({
  cfg, frequencias, concursoAlvo, salvarJogos, obterComplemento, salvando, setSalvando,
}: Props & { salvando: boolean; setSalvando: (salvando: boolean) => void }) {
  const [quantidade, setQuantidade] = useState(String(Math.max(15, cfg.tamanho)));
  const [jogos, setJogos] = useState<JogoExportavel[]>([]);
  const [erro, setErro] = useState("");
  const [pagina, setPagina] = useState(0);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [salvos, setSalvos] = useState<Set<string>>(new Set());
  const [totalSalvo, setTotalSalvo] = useState(0);
  const totalPaginas = Math.ceil(jogos.length / JOGOS_POR_PAGINA);
  const jogosDaPagina = jogos.slice(pagina * JOGOS_POR_PAGINA, (pagina + 1) * JOGOS_POR_PAGINA);
  const disponiveis = jogos.filter(jogo => !salvos.has(chaveJogo(jogo)));
  const jogosSelecionados = disponiveis.filter(jogo => selecionados.has(chaveJogo(jogo)));
  const paginaDisponivel = jogosDaPagina.filter(jogo => !salvos.has(chaveJogo(jogo)));
  const faltamNaPagina = paginaDisponivel.filter(jogo => !selecionados.has(chaveJogo(jogo)));
  const paginaMarcada = paginaDisponivel.length > 0 && faltamNaPagina.length === 0;

  async function salvarSelecao() {
    if (salvando || !concursoAlvo || !jogosSelecionados.length || jogosSelecionados.length > LIMITE_SELECAO) return;
    setSalvando(true);
    setErro("");
    setTotalSalvo(0);
    try {
      await salvarJogos(jogosSelecionados);
      setSalvos(anteriores => new Set([...anteriores, ...jogosSelecionados.map(chaveJogo)]));
      setSelecionados(new Set());
      setTotalSalvo(jogosSelecionados.length);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar os jogos.");
    } finally {
      setSalvando(false);
    }
  }
  const total = Number(quantidade);
  const valido = Number.isInteger(total) && total >= cfg.tamanho && total <= cfg.total;
  const combinacoes = valido ? contarJogosFechamento(total, cfg.tamanho) : 0n;
  const acimaDoLimite = combinacoes > BigInt(LIMITE_JOGOS_FECHAMENTO);
  const dezenas = valido ? escolherDezenasPorFrequencia(frequencias, total) : [];
  const formatarDezenas = (numeros: number[]) =>
    numeros.map(n => String(cfg.id === "lotomania" && n === 100 ? 0 : n).padStart(2, "0")).join(" · ");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="dezenas-fechamento">Quantidade de dezenas do fechamento</Label>
        <Input
          id="dezenas-fechamento"
          type="number"
          min={cfg.tamanho}
          max={cfg.total}
          disabled={salvando}
          value={quantidade}
          onChange={(e) => {
            setQuantidade(e.target.value);
            setJogos([]);
            setSelecionados(new Set());
            setTotalSalvo(0);
            setErro("");
          }}
        />
      </div>
      {valido ? (
        <div aria-live="polite" className="space-y-2 rounded-lg border border-border p-3 text-sm">
          <p><strong>Dezenas da base</strong></p>
          <p className="font-mono">{formatarDezenas(dezenas)}</p>
          <p>{combinacoes.toLocaleString("pt-BR")} {combinacoes === 1n ? "jogo" : "jogos"}</p>
          {acimaDoLimite && (
            <p className="text-destructive">Reduza a base para gerar até {LIMITE_JOGOS_FECHAMENTO.toLocaleString("pt-BR")} jogos por fechamento.</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Informe uma quantidade entre {cfg.tamanho} e {cfg.total}.</p>
      )}
      <Button type="button" disabled={salvando || !valido || acimaDoLimite} onClick={() => {
        const complemento = obterComplemento();
        if (cfg.id === "timemania" && !complemento.time) {
          setErro("A base selecionada precisa ter resultados com Time do Coração. Ajuste a base de sorteios e tente novamente.");
          return;
        }
        setErro("");
        setPagina(0);
        setSelecionados(new Set());
        setTotalSalvo(0);
        setJogos(gerarFechamento(dezenas, cfg.tamanho).map(jogo => ({ ...jogo, ...complemento })));
      }}>
        Gerar fechamento
      </Button>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {jogos.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Selecione os jogos para salvar</p>
            <ExportarJogos cfg={cfg} jogos={jogos} rotulo="Exportar fechamento" />
          </div>
          {jogos[0].mes && <p className="text-sm">Mês de Sorte em todos os jogos {jogos[0].mes}</p>}
          {jogos[0].time && <p className="text-sm">Time do Coração em todos os jogos {jogos[0].time}</p>}
          <p className="text-xs text-muted-foreground">
            {jogosSelecionados.length} selecionados · até {LIMITE_SELECAO} por salvamento
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm"
              disabled={salvando || !paginaDisponivel.length || selecionados.size + faltamNaPagina.length > LIMITE_SELECAO}
              onClick={() => {
                const novaSelecao = new Set(selecionados);
                for (const jogo of paginaDisponivel) {
                  if (paginaMarcada) novaSelecao.delete(chaveJogo(jogo));
                  else novaSelecao.add(chaveJogo(jogo));
                }
                setSelecionados(novaSelecao);
              }}>
              {paginaMarcada ? "Desmarcar página" : "Selecionar página"}
            </Button>
            <Button type="button" variant="outline" size="sm"
              disabled={salvando || !disponiveis.length || disponiveis.length > LIMITE_SELECAO}
              onClick={() => setSelecionados(new Set(disponiveis.map(chaveJogo)))}>
              Selecionar todos
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={salvando || !selecionados.size}
              onClick={() => setSelecionados(new Set())}>
              Limpar seleção
            </Button>
          </div>
          <ol start={pagina * JOGOS_POR_PAGINA + 1} className="max-h-52 list-decimal space-y-2 overflow-auto pl-6 text-xs">
            {jogosDaPagina.map(jogo => {
              const chave = chaveJogo(jogo);
              const salvo = salvos.has(chave);
              const marcado = selecionados.has(chave);
              return (
                <li key={chave}>
                  <label className="inline-flex items-start gap-2">
                    <Checkbox checked={marcado || salvo}
                      disabled={salvando || salvo || (!marcado && selecionados.size >= LIMITE_SELECAO)}
                      onCheckedChange={(marcar) => {
                        const novaSelecao = new Set(selecionados);
                        if (marcar === true) novaSelecao.add(chave);
                        else novaSelecao.delete(chave);
                        setSelecionados(novaSelecao);
                      }} />
                    <span className="font-mono">{formatarDezenas(jogo.dezenas)}</span>
                    {salvo && <span className="text-muted-foreground">Salvo</span>}
                  </label>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Button type="button" variant="outline" size="sm" disabled={pagina === 0}
              onClick={() => setPagina(pagina - 1)}>Anterior</Button>
            <span>Página {pagina + 1} de {totalPaginas}</span>
            <Button type="button" variant="outline" size="sm" disabled={pagina + 1 >= totalPaginas}
              onClick={() => setPagina(pagina + 1)}>Próxima</Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {concursoAlvo
              ? `Concurso ${concursoAlvo} · ${formatCreditos(creditosNecessarios(jogosSelecionados.length))} crédito(s) para salvar a seleção`
              : "Aguarde a identificação do próximo concurso para salvar os jogos."}
          </p>
          <Button type="button" disabled={salvando || !concursoAlvo || !jogosSelecionados.length} onClick={salvarSelecao}>
            {salvando ? "Salvando…" : "Salvar selecionados em Meus Jogos"}
          </Button>
          {totalSalvo > 0 && (
            <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
              <span>{totalSalvo} {totalSalvo === 1 ? "jogo salvo" : "jogos salvos"}.</span>
              <Button asChild type="button" variant="link" size="sm">
                <Link to="/l/$loteria/jogos" params={{ loteria: cfg.id }}>Abrir Meus Jogos</Link>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
