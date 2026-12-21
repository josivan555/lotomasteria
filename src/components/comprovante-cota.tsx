import { useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Download } from "lucide-react";
import { toast } from "sonner";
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
  created_at: string | null;
  comprovante: { valor: number; metodo: string | null; confirmadoEm: string | null };
};

const horario = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Fortaleza",
});

export function ComprovanteCota({ participante, bolao, partes, premioPorCota, children }: {
  participante: Participante;
  bolao: BolaoParaDownload;
  partes: ParteDownload[];
  premioPorCota: number | null;
  children: ReactNode;
}) {
  const reciboRef = useRef<HTMLDivElement>(null);
  const [baixandoImagem, setBaixandoImagem] = useState(false);
  const { comprovante, codigo_referencia: codigo } = participante;
  const concursos = bolao.is_combo
    ? partes.filter((parte) => parte.concurso).map((parte) => `${parte.nome} ${parte.concurso}`).join(" · ")
    : bolao.concurso_numero;
  const premioDaCompra = premioPorCota === null ? null : premioPorCota * participante.quantidade_cotas;
  const detalhes = [
    ["Participante", participante.nome_completo],
    ["Quantidade de cotas", participante.quantidade_cotas],
    ...(concursos ? [[bolao.is_combo ? "Concursos" : "Concurso", concursos]] : []),
    ["Valor pago", formatBRL(comprovante.valor)],
    ["Registro da compra ou reserva (horário de Brasília)", participante.created_at
      ? horario.format(new Date(participante.created_at))
      : "Data e hora indisponíveis"],
    ...(comprovante.confirmadoEm ? [[
      "Confirmação do pagamento (horário de Brasília)",
      horario.format(new Date(comprovante.confirmadoEm)),
    ]] : []),
    ...(comprovante.metodo ? [["Forma de pagamento", comprovante.metodo]] : []),
  ];

  async function baixarImagem() {
    const recibo = reciboRef.current;
    if (!recibo || baixandoImagem) return;

    setBaixandoImagem(true);
    try {
      const { toPng } = await import("html-to-image");
      const imagem = await toPng(recibo, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        skipFonts: true,
      });
      const link = document.createElement("a");
      link.href = imagem;
      const referencia = codigo?.replace(/[^a-z0-9_-]/gi, "") || bolao.id.slice(0, 8);
      link.download = `comprovante-${referencia}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      toast.error("Não foi possível baixar a imagem do comprovante.");
    } finally {
      setBaixandoImagem(false);
    }
  }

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
        <DialogHeader className="sr-only">
          <DialogTitle>Comprovante de pagamento da cota</DialogTitle>
          <DialogDescription>{bolao.nome}</DialogDescription>
        </DialogHeader>
        <div
          ref={reciboRef}
          className="rounded-sm border border-[#d1d5db] bg-white p-4 font-mono text-sm text-[#111827] sm:p-6"
        >
          <div className="border-b border-dashed border-[#94a3b8] pb-4 text-center">
            <p className="text-base font-bold">LotoMaster IA</p>
            <p className="mt-1 text-xs font-bold uppercase tracking-wider">Comprovante de pagamento</p>
            <p className="mt-2 break-words">{bolao.nome}</p>
            <p className="mt-2 text-xs font-bold text-[#166534]">Pagamento confirmado</p>
          </div>
          <dl className="space-y-2 py-4">
            {detalhes.map(([rotulo, valor]) => (
              <div key={rotulo} className="grid gap-x-4 sm:grid-cols-[1fr_1fr]">
                <dt className="text-xs text-[#4b5563]">{rotulo}</dt>
                <dd className="break-words font-semibold sm:text-right">{valor}</dd>
              </div>
            ))}
          </dl>
          {premioDaCompra !== null && premioPorCota !== null && (
            <div className="border-t border-dashed border-[#94a3b8] py-3 text-center">
              <p className="text-xs font-bold uppercase tracking-wider">Resultado oficial</p>
              <p className="mt-1 text-xs">Prêmio por cota {formatBRL(premioPorCota)}</p>
              <p className="mt-2 font-bold">Seu prêmio nesta compra</p>
              <p className="text-xl font-bold text-[#166534]">{formatBRL(premioDaCompra)}</p>
            </div>
          )}
          {codigo && (
            <div className="flex flex-col items-center border-t border-dashed border-[#94a3b8] pt-3 text-center">
              <QRCodeSVG
                value={codigo}
                size={152}
                level="M"
                marginSize={4}
                title="QR Code do código da cota"
                role="img"
                aria-label="QR Code do código da cota"
              />
              <p className="text-xs text-[#4b5563]">Código da cota</p>
              <p className="max-w-full break-all font-bold">{codigo}</p>
            </div>
          )}
        </div>
        <Button type="button" onClick={baixarImagem} disabled={baixandoImagem}>
          <Download className="mr-2 h-4 w-4" />
          {baixandoImagem ? "Preparando imagem…" : "Baixar comprovante em PNG"}
        </Button>
        {partes.length ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={baixarPDF}>
              <Download className="mr-2 h-4 w-4" />Baixar jogos em PDF
            </Button>
            <Button type="button" variant="outline" onClick={() => baixarConferenciaHTML(bolao)}>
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
