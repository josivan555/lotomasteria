import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportarJogos } from "@/components/exportar-jogos";
import type { JogoExportavel } from "@/lib/jogos-export";
import type { LoteriaConfig } from "@/lib/loterias-config";
import { contarJogosFechamento, escolherDezenasPorFrequencia, gerarFechamento, LIMITE_JOGOS_FECHAMENTO } from "@/lib/fechamento";

type Props = {
  cfg: LoteriaConfig;
  frequencias: Record<number, number>;
  concursos: number;
  obterComplemento: () => Pick<JogoExportavel, "mes" | "time">;
};

export function FechamentoFrequencia({ cfg, frequencias, concursos, obterComplemento }: Props) {
  const [aberto, setAberto] = useState(false);

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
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
        {aberto && <FormularioFechamento cfg={cfg} frequencias={frequencias} concursos={concursos} obterComplemento={obterComplemento} />}
      </DialogContent>
    </Dialog>
  );
}

function FormularioFechamento({ cfg, frequencias, obterComplemento }: Props) {
  const [quantidade, setQuantidade] = useState(String(Math.max(15, cfg.tamanho)));
  const [jogos, setJogos] = useState<JogoExportavel[]>([]);
  const [erro, setErro] = useState("");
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
          value={quantidade}
          onChange={(e) => {
            setQuantidade(e.target.value);
            setJogos([]);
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
      <Button type="button" disabled={!valido || acimaDoLimite} onClick={() => {
        const complemento = obterComplemento();
        if (cfg.id === "timemania" && !complemento.time) {
          setErro("A base selecionada precisa ter resultados com Time do Coração. Ajuste a base de sorteios e tente novamente.");
          return;
        }
        setErro("");
        setJogos(gerarFechamento(dezenas, cfg.tamanho).map(jogo => ({ ...jogo, ...complemento })));
      }}>
        Gerar fechamento
      </Button>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      {jogos.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Prévia dos {Math.min(jogos.length, 20)} primeiros jogos</p>
            <ExportarJogos cfg={cfg} jogos={jogos} rotulo="Exportar fechamento" />
          </div>
          {jogos[0].mes && <p className="text-sm">Mês de Sorte em todos os jogos {jogos[0].mes}</p>}
          {jogos[0].time && <p className="text-sm">Time do Coração em todos os jogos {jogos[0].time}</p>}
          <ol className="max-h-52 list-decimal space-y-1 overflow-auto pl-6 text-xs">
            {jogos.slice(0, 20).map(jogo => (
              <li key={jogo.dezenas.join(",")} className="font-mono">{formatarDezenas(jogo.dezenas)}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
