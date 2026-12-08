import type { ReactNode } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  baixarConferenciaHTML, type BolaoParaDownload, type ParteDownload,
} from "@/lib/bolao-downloads";
import { formatBRL } from "@/lib/credits-config";

type Participante = {
  nome_completo: string;
  quantidade_cotas: number;
  codigo_referencia: string;
  comprovante: { valor: number; metodo: string | null; confirmadoEm: string | null };
};

const horario = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Fortaleza",
});

export function ComprovanteCota({ participante, bolao, partes, children }: {
  participante: Participante;
  bolao: BolaoParaDownload;
  partes: ParteDownload[];
  children: ReactNode;
}) {
  const { comprovante } = participante;
  const concursos = bolao.is_combo
    ? partes.filter((parte) => parte.concurso).map((parte) => `${parte.nome} ${parte.concurso}`).join(" · ")
    : bolao.concurso_numero;
  const detalhes = [
    ["Participante", participante.nome_completo],
    ["Quantidade de cotas", participante.quantidade_cotas],
    ...(concursos ? [[bolao.is_combo ? "Concursos" : "Concurso", concursos]] : []),
    ["Valor total", formatBRL(comprovante.valor)],
    ["Confirmação (horário de Brasília)", comprovante.confirmadoEm
      ? horario.format(new Date(comprovante.confirmadoEm))
      : "Data e hora não registradas"],
    ...(comprovante.metodo ? [["Forma de pagamento", comprovante.metodo]] : []),
    ["Código da cota", participante.codigo_referencia],
  ];

  async function baixarPDF() {
    try {
      const { baixarJogosBolaoPDF } = await import("@/lib/pdf-export");
      baixarJogosBolaoPDF(bolao, partes);
    } catch {
      toast.error("Não foi possível baixar o PDF dos jogos.");
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Comprovante de pagamento da cota</DialogTitle>
          <DialogDescription>{bolao.nome}</DialogDescription>
        </DialogHeader>
        <Badge className="w-fit">Pagamento confirmado</Badge>
        <dl className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2">
          {detalhes.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt className="text-muted-foreground">{rotulo}</dt>
              <dd className="break-words font-semibold">{valor}</dd>
            </div>
          ))}
        </dl>
        {partes.length ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={baixarPDF}>
              <Download className="mr-2 h-4 w-4" />Baixar jogos em PDF
            </Button>
            <Button type="button" variant="outline" onClick={() => baixarConferenciaHTML(bolao, partes)}>
              <Download className="mr-2 h-4 w-4" />Baixar conferência em HTML
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Os jogos deste bolão ainda não estão disponíveis para baixar.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
