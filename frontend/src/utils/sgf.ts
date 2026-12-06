import type { BoardSize, StoneColor } from "../contracts/protocol";

const LETTERS = "ABCDEFGHJKLMNOPQRST";

export function parseSgf(text: string): {
  size: BoardSize;
  komi: number;
  moves: [StoneColor, string][];
} {
  const sizeMatch = text.match(/SZ\[(\d+)\]/i);
  const rawSize = sizeMatch ? Number.parseInt(sizeMatch[1], 10) : 19;
  const size: BoardSize = rawSize === 9 || rawSize === 13 || rawSize === 19 ? rawSize : 19;

  const komiMatch = text.match(/KM\[([+-]?\d+(?:\.\d+)?)\]/i);
  const komi = komiMatch ? Number.parseFloat(komiMatch[1]) : 7.5;

  const moves: [StoneColor, string][] = [];
  const tokenRe = /;\s*(B|W)\[([a-z]{0,2})\]/gi;
  let match: RegExpExecArray | null = tokenRe.exec(text);
  while (match !== null) {
    const color: StoneColor = match[1].toUpperCase() === "B" ? "B" : "W";
    const rawCoord = (match[2] || "").toLowerCase();
    if (!rawCoord || (rawCoord === "tt" && size <= 19)) {
      moves.push([color, "pass"]);
    } else if (rawCoord.length === 2) {
      const col = rawCoord.charCodeAt(0) - 97;
      const row = rawCoord.charCodeAt(1) - 97;
      if (col >= 0 && col < size && row >= 0 && row < size) {
        moves.push([color, `${LETTERS[col]}${size - row}`]);
      }
    }
    match = tokenRe.exec(text);
  }
  return { size, komi: Number.isFinite(komi) ? komi : 7.5, moves };
}

export function buildClientSgf(
  size: BoardSize,
  komi: number,
  moves: [StoneColor, string][]
): string {
  const header = `(;GM[1]FF[4]CA[UTF-8]AP[rogue-go-arena:0.2]SZ[${size}]KM[${komi}]\n`;
  const body = moves
    .map(([c, gtp]) => {
      if (gtp.toLowerCase() === "pass") return `;${c}[]`;
      const col = LETTERS.indexOf(gtp[0].toUpperCase());
      const row = size - Number.parseInt(gtp.slice(1), 10);
      if (col < 0 || row < 0 || col >= size || row >= size) return "";
      const sgfCoord = String.fromCharCode(97 + col) + String.fromCharCode(97 + row);
      return `;${c}[${sgfCoord}]`;
    })
    .filter(Boolean)
    .join("\n");
  return `${header}${body}\n)\n`;
}

export function downloadSgfFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/x-go-sgf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
