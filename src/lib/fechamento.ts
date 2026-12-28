export const LIMITE_JOGOS_FECHAMENTO = 10_000;

export function escolherDezenasPorFrequencia(frequencias: Record<number, number>, quantidade: number) {
  return Object.entries(frequencias)
    .map(([dezena, frequencia]) => ({ dezena: Number(dezena), frequencia }))
    .sort((a, b) => b.frequencia - a.frequencia || a.dezena - b.dezena)
    .slice(0, quantidade)
    .map(({ dezena }) => dezena)
    .sort((a, b) => a - b);
}

export function contarJogosFechamento(total: number, tamanho: number) {
  if (!Number.isInteger(total) || !Number.isInteger(tamanho) || tamanho < 1 || total < tamanho) return 0n;
  const fatores = Math.min(tamanho, total - tamanho);
  let quantidade = 1n;
  for (let i = 1; i <= fatores; i++) {
    quantidade = quantidade * BigInt(total - i + 1) / BigInt(i);
  }
  return quantidade;
}

export function gerarFechamento(dezenas: readonly number[], tamanho: number) {
  const quantidade = contarJogosFechamento(dezenas.length, tamanho);
  if (!quantidade || quantidade > BigInt(LIMITE_JOGOS_FECHAMENTO)) return [];
  const indices = Array.from({ length: tamanho }, (_, i) => i);
  const jogos: { dezenas: number[] }[] = [];
  do {
    jogos.push({ dezenas: indices.map(i => dezenas[i]) });
    let i = tamanho - 1;
    while (i >= 0 && indices[i] === dezenas.length - tamanho + i) i--;
    if (i < 0) break;
    indices[i]++;
    for (let j = i + 1; j < tamanho; j++) indices[j] = indices[j - 1] + 1;
  } while (true);
  return jogos;
}
